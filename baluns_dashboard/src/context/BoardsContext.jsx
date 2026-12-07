
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { COLUMNS } from "../data/columns.js";
import { useAuth } from "../context/AuthContext.jsx";
import { API_BASE_URL } from "../config/env.js";

import { normalizeTask, taskInput, taskRequest } from "../utils/taskApi.js";

const BoardsContext = createContext(null);

const STORAGE_KEY = "baluns_boards";
const COUNTER_KEY = "baluns_task_counter";

const VALID_IDS = COLUMNS.map((c) => c.id);
const FIRST_COLUMN = COLUMNS[0].id;

// -----------------------------------------
// GENERATE UNIQUE INTERNAL ID
// -----------------------------------------

const newId = () =>
  Date.now().toString(36) +
  Math.random().toString(36).slice(2, 5);

// -----------------------------------------
// TASK NUMBER HELPERS
// -----------------------------------------

const validTaskNumber = (value) => {
  const number = Number(value);

  return Number.isSafeInteger(number) && number > 0
    ? number
    : null;
};

const formatTaskNumber = (number) =>
  `#${String(number).padStart(3, "0")}`;

// -----------------------------------------
// LOAD BOARDS + MIGRATE OLD TASKS
// -----------------------------------------

function loadInitialData() {
  let storedBoards = [];
  let storedCounter = 0;

  try {
    const parsed = JSON.parse(
      localStorage.getItem(STORAGE_KEY) || "[]"
    );

    storedBoards = Array.isArray(parsed)
      ? parsed
      : [];

    storedCounter =
      Number(localStorage.getItem(COUNTER_KEY)) || 0;
  } catch (error) {
    console.error("Failed to load boards:", error);
  }

  const usedNumbers = new Set();

  let highestNumber = Math.max(0, storedCounter);

  // First, reserve all valid existing task numbers.
  // This prevents older tasks from taking a newer
  // task's already assigned number.

  storedBoards.forEach((board) => {
    (board.tasks || []).forEach((task) => {
      const number = validTaskNumber(task.taskNumber);

      if (number && !usedNumbers.has(number)) {
        usedNumbers.add(number);
        highestNumber = Math.max(
          highestNumber,
          number
        );
      }
    });
  });

  const assignedNumbers = new Set();

  // Assign numbers to old tasks without one,
  // and repair any duplicate task numbers.

  const boards = storedBoards.map((board) => ({
    ...board,

    tasks: (board.tasks || []).map((task) => {
      let taskNumber = validTaskNumber(
        task.taskNumber
      );

      if (
        !taskNumber ||
        assignedNumbers.has(taskNumber)
      ) {
        highestNumber += 1;
        taskNumber = highestNumber;
      }

      assignedNumbers.add(taskNumber);

      return {
        ...task,

        taskNumber,

        status: VALID_IDS.includes(task.status)
          ? task.status
          : FIRST_COLUMN,
      };
    }),
  }));

  return {
    boards,
    counter: highestNumber,
  };
}

// -----------------------------------------
// BOARDS PROVIDER
// -----------------------------------------

export function BoardsProvider({ children }) {
  const { user, token, isAdmin } = useAuth();
  const isEmployee = String(user?.userType ?? user?.role ?? "").trim().toLowerCase() === "employee";
  const canCreateServerTasks = isAdmin || (isEmployee && user?.isReportingManager === true);
  const isReportingManager =
    user?.isReportingManager === true ||
    [user?.role, user?.userType].some(
      (role) => String(role ?? "").trim().toLowerCase().replace(/[\s_-]/g, "") === "reportingmanager"
    );
  const usesProjectBoards = isEmployee && !isAdmin && !isReportingManager;
  const initialData = useRef(null);

  if (initialData.current === null) {
    initialData.current = loadInitialData();
  }

  const [localBoards, setLocalBoards] = useState(
    initialData.current.boards
  );
  const [boardTeams, setBoardTeams] = useState([]);
  const [boardTeamsLoading, setBoardTeamsLoading] = useState(false);
  const [boardTeamsError, setBoardTeamsError] = useState("");

  useEffect(() => {
    if (!token || user?.mustChangePassword) {
      setBoardTeams([]);
      setBoardTeamsLoading(false);
      setBoardTeamsError("");
      return undefined;
    }

    const controller = new AbortController();
    let checking = false;
    const fetchBoardTeams = async (initial = false) => {
      if (checking || (!initial && document.visibilityState === "hidden")) return;
      checking = true;
      if (initial) setBoardTeamsLoading(true);
      try {
        const response = await fetch(`${API_BASE_URL}/v1/board`, {
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(result?.message || `Unable to load boards (${response.status}).`);
        }
        const listKey = usesProjectBoards ? "projectBoardList" : "boardList";
        const boardList = Array.isArray(result?.[listKey]) ? result[listKey] : result?.data?.[listKey];
        if (!Array.isArray(boardList)) {
          throw new Error(`Unable to load boards. The server response did not include a ${listKey} array.`);
        }

        if (!controller.signal.aborted) {
          const nextBoards = usesProjectBoards
            ? boardList.flatMap((entry) => {
                const project = entry?.project ?? entry;
                const projectId = project?.projectId ?? project?._id ?? entry?.projectId ?? entry?._id;
                const code = project?.productCode ?? entry?.productCode ?? project?.projectCode;
                const name = [code, project?.projectName ?? entry?.projectName].filter(Boolean).join(" - ");
                return projectId && name ? [{ id: String(projectId), name, isProjectBoard: true }] : [];
              })
            : boardList
                .filter((team) => team?._id && team?.teamName)
                .map((team) => ({
                  id: String(team._id),
                  name: team.teamName,
                  isTeamBoard: true,
                }));
          setBoardTeams((current) => JSON.stringify(current) === JSON.stringify(nextBoards) ? current : nextBoards);
          setBoardTeamsError("");
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          if (initial) setBoardTeams([]);
          setBoardTeamsError(error.message || "Unable to load boards.");
        }
      } finally {
        checking = false;
        if (!controller.signal.aborted) setBoardTeamsLoading(false);
      }
    };

    void fetchBoardTeams(true);
    const recheckBoards = () => { void fetchBoardTeams(); };
    const timer = isEmployee ? setInterval(recheckBoards, 15000) : undefined;
    if (isEmployee) window.addEventListener("focus", recheckBoards);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", recheckBoards);
    };
  }, [token, user?.mustChangePassword, usesProjectBoards, isEmployee]);

  const [taskScope, setTaskScope] = useState({ token: null, allTasks: null });
  const allTasks = taskScope.token === token ? taskScope.allTasks : null;
  const setAllTasks = (value) => setTaskScope({ token, allTasks: value });
  const taskSession = useRef(null);
  const [taskState, setTaskState] = useState(null);

  const loadTasks = useCallback(async (session) => {
    const revision = ++session.revision;
    const isCurrent = () => taskSession.current === session && session.revision === revision;
    setTaskState({ session, tasks: session.tasks, loading: true, error: "" });
    try {
      const query = session.allTasks === null ? "" : "?allTasks=" + session.allTasks;
      const result = await taskRequest(session.token, query, { signal: session.signal });
      if (!isCurrent()) return;
      const groups = Object.values(result);
      if (!groups.every(Array.isArray)) throw new Error("Invalid task list response.");
      session.tasks = Object.entries(result).flatMap(([group, tasks]) =>
        tasks.map((task) => ({ ...normalizeTask(task), teamName: group.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, (letter) => letter.toUpperCase()) }))
      );
      setTaskState({ session, tasks: session.tasks, loading: false, error: "" });
    } catch (error) {
      if (isCurrent()) setTaskState({ session, tasks: session.tasks, loading: false, error: error.message });
    }
  }, []);

  useEffect(() => {
    if (!token || user?.mustChangePassword) return undefined;
    const controller = new AbortController();
    const session = { token, allTasks, signal: controller.signal, tasks: [], revision: 0, queue: Promise.resolve() };
    taskSession.current = session;
    loadTasks(session);
    const refreshOnFocus = () => { void loadTasks(session); };
    window.addEventListener("focus", refreshOnFocus);
    return () => {
      window.removeEventListener("focus", refreshOnFocus);
      taskSession.current = null;
      controller.abort();
    };
  }, [token, allTasks, user?.mustChangePassword, loadTasks]);

  const visibleTaskState = taskState?.session.token === token && taskState?.session.allTasks === allTasks && !user?.mustChangePassword
    ? taskState : null;
  const startDateKey = user?.id ? "baluns_task_start_dates:" + user.id : null;
  const [savedStartDates, setSavedStartDates] = useState(null);
  const startDates = useMemo(() => {
    if (!startDateKey) return {};
    if (savedStartDates?.key === startDateKey) return savedStartDates.dates;
    try {
      return JSON.parse(localStorage.getItem(startDateKey) || "{}") || {};
    } catch {
      return {};
    }
  }, [savedStartDates, startDateKey]);

  useEffect(() => {
    if (!savedStartDates || savedStartDates.key !== startDateKey) return;
    try {
      localStorage.setItem(startDateKey, JSON.stringify(savedStartDates.dates));
    } catch {
      // The confirmed update remains available in memory for this session.
    }
  }, [savedStartDates, startDateKey]);

  const [pendingMoves, setPendingMoves] = useState(null);
  const moves = pendingMoves?.token === token ? pendingMoves.tasks : null;
  const serverTasks = useMemo(() => (visibleTaskState?.tasks ?? []).map((task) => {
    const status = moves?.[task.id]?.status ?? task.status;
    const startDate = task.startDate || startDates[task.id] || "";
    return status === task.status && startDate === task.startDate ? task : { ...task, status, startDate };
  }), [visibleTaskState?.tasks, startDates, moves]);
  const tasksLoading = Boolean(token && !user?.mustChangePassword && (!visibleTaskState || visibleTaskState.loading));
  const tasksError = visibleTaskState?.error ?? "";

  const getTask = async (boardId, taskId, signal) => {
    if (!boardTeams.some((team) => team.id === boardId) && !serverTasks.some((task) => task.id === taskId)) {
      return localBoards.find((board) => board.id === boardId)?.tasks.find((task) => task.id === taskId);
    }
    const task = normalizeTask(await taskRequest(token, "/" + encodeURIComponent(taskId), { signal }));
    return { ...task, status: moves?.[taskId]?.status ?? task.status, startDate: task.startDate || startDates[taskId] || "" };
  };

  const mutateTask = (mutation, allowed = isAdmin) => {
    const session = taskSession.current;
    if (!allowed) return Promise.reject(new Error("You do not have permission to make this task change."));
    if (!session || session.token !== token) return Promise.reject(new Error("Your session changed. Try again."));
    const operation = session.queue.then(async () => {
      if (session.signal.aborted) throw new Error("Your session changed. Try again.");
      const updated = await mutation(session);
      if (taskSession.current !== session) return updated;
      if (Array.isArray(updated.taskList)) {
        const previous = new Map(session.tasks.map((task) => [task.id, task]));
        session.tasks = updated.taskList.map((raw) => {
          const existing = previous.get(raw._id);
          const task = normalizeTask({ ...raw, taskId: raw.taskTicketId });
          return {
            ...task,
            assignee: task.assignee || (task.employeeId === existing?.employeeId ? existing.assignee : ""),
            reporter: task.reporter || (task.reporterId === existing?.reporterId ? existing?.reporter ?? "" : ""),
            teamName: existing?.teamName,
          };
        });
      }
      await loadTasks(session);
      return updated;
    });
    session.queue = operation.catch(() => {});
    return operation;
  };

  const [commentCache, setCommentCache] = useState({ token: null, tasks: {} });
  const rememberTaskComments = useCallback((taskId, comments) => {
    setCommentCache((previous) => ({ token, tasks: { ...(previous.token === token ? previous.tasks : {}), [taskId]: comments } }));
  }, [token]);

  const serverBoards = boardTeams.filter((board) => Boolean(board.isProjectBoard) === usesProjectBoards).map((serverBoard) => {
    const localBoard = serverBoard.isTeamBoard && localBoards.find((board) => String(board.id) === serverBoard.id);
    return {
      ...localBoard,
      ...serverBoard,
      tasks: serverBoard.isProjectBoard ? [] : serverTasks.filter((task) => task.boardId === serverBoard.id).map((task) => {
        const comments = commentCache.token === token ? commentCache.tasks[task.id] : undefined;
        return comments ? { ...task, comments } : task;
      }),
    };
  });
  const personalBoards = localBoards.filter((board) => !board.isTeamBoard);
  const boards = !usesProjectBoards && (isAdmin || isReportingManager)
    ? [...personalBoards, ...serverBoards]
    : serverBoards;

  const taskCounter = useRef(
    initialData.current.counter
  );

  // -----------------------------------------
// ADD BOARD
// -----------------------------------------

const addBoard = (name) => {
  if (!isAdmin && !isReportingManager) {
    throw new Error("Only administrators and reporting managers can create boards.");
  }

  const board = {
    id: newId(),
    name: name.trim(),
    tasks: [],
  };

  setLocalBoards((previous) => [
    ...previous,
    board,
  ]);

  return board;
};

// -----------------------------------------
// DELETE BOARD - ADMIN ONLY
// -----------------------------------------

const deleteBoard = (boardId) => {
  if (!isAdmin) {
    throw new Error("Only administrators can delete boards.");
  }

  setLocalBoards((previous) =>
    previous.filter((board) => board.id !== boardId)
  );
};

  // -----------------------------------------
  // SAVE DATA TO LOCAL STORAGE
  // -----------------------------------------

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(localBoards)
      );

      localStorage.setItem(
        COUNTER_KEY,
        String(taskCounter.current)
      );
    } catch (error) {
      console.error("Failed to save boards:", error);

      alert(
        "Browser storage is full. Remove some screenshots from tasks."
      );
    }
  }, [localBoards]);

  // -----------------------------------------
  // GET NEXT TASK NUMBER
  // -----------------------------------------

  const getNextTaskNumber = () => {
    taskCounter.current += 1;

    const number = taskCounter.current;

    // Persist immediately so deleting a task
    // does not cause its number to be reused.

    try {
      localStorage.setItem(
        COUNTER_KEY,
        String(number)
      );
    } catch (error) {
      console.error(
        "Failed to save task counter:",
        error
      );
    }

    return number;
  };

  // -----------------------------------------
  // ADD BOARD
  // -----------------------------------------

  

  // -----------------------------------------
  // UPDATE BOARD TASKS
  // -----------------------------------------

  const updateTasks = (boardId, fn) => {
    setLocalBoards((previous) => {
      const current = previous.find((board) => String(board.id) === String(boardId));
      if (current) {
        return previous.map((board) =>
          String(board.id) === String(boardId)
            ? { ...board, tasks: fn(board.tasks || []) }
            : board
        );
      }

      const team = boardTeams.find((board) => board.id === String(boardId));
      if (!team) return previous;
      return [...previous, {
        ...team,
        tasks: fn([]),
      }];
    });
  };

  // -----------------------------------------
  // CREATE TASK
  // -----------------------------------------

  const addTask = (boardId, data) => {
    if (boardTeams.some((team) => team.id === boardId)) {
      return mutateTask((session) =>
        taskRequest(token, "?boardId=" + encodeURIComponent(boardId), {
          method: "POST", body: taskInput(data), signal: session.signal,
        }), canCreateServerTasks
      );
    }
    const taskNumber = getNextTaskNumber();

    const newTask = {
      ...data,

      id: newId(),

      taskNumber,

      status: FIRST_COLUMN,

      comments: [],

      createdBy: user?.name || "Unknown",

      createdAt: new Date().toISOString(),
    };

    updateTasks(boardId, (tasks) => [
      ...tasks,
      newTask,
    ]);

    return newTask;
  };

  // -----------------------------------------
  // UPDATE TASK
  // -----------------------------------------

  const updateTask = (
    boardId,
    taskId,
    changes,
    { serverTask = false } = {}
  ) => {
    if (serverTask || boardTeams.some((team) => team.id === boardId) || serverTasks.some((task) => task.id === taskId)) {
      const fields = Object.keys(changes);
      const canUpdate = isAdmin || Boolean(user && token && fields.length &&
        fields.every((field) => field === "status" || field === "startDate" ||
          (user.isReportingManager === true && changes.reporterId && (field === "reporterId" || field === "reporter"))));
      return mutateTask(async (session) => {
        const path = "/" + encodeURIComponent(taskId);
        const current = normalizeTask(await taskRequest(token, path, { signal: session.signal }));
        const next = { ...current, startDate: current.startDate || startDates[taskId], ...changes, teamId: current.boardId ?? boardId };
        const result = await taskRequest(token, path, {
          method: "PUT",
          body: { ...taskInput(next), ...(changes.reporterId && { reporterId: changes.reporterId }) },
          signal: session.signal,
        });
        if (changes.reporterId) {
          const savedTask = result.taskList?.find((task) => String(task._id) === String(taskId));
          const savedReporter = savedTask
            ? normalizeTask(savedTask)
            : normalizeTask(await taskRequest(token, path, { signal: session.signal }));
          if (String(savedReporter.reporterId) !== String(changes.reporterId)) {
            throw new Error("The server did not save the selected reporter.");
          }
        }
        if (changes.startDate && startDateKey && !session.signal.aborted) {
          setSavedStartDates((previous) => ({
            key: startDateKey,
            dates: { ...(previous?.key === startDateKey ? previous.dates : startDates), [taskId]: changes.startDate },
          }));
        }
        return result;
      }, canUpdate);
    }
    const {
      id: ignoredId,
      taskNumber: ignoredNumber,
      ...safeChanges
    } = changes;

    updateTasks(boardId, (tasks) =>
      tasks.map((task) =>
        task.id === taskId
          ? {
              ...task,
              ...safeChanges,
            }
          : task
      )
    );
  };

  // -----------------------------------------
  // MOVE TASK
  // -----------------------------------------

  const moveTask = async (boardId, taskId, status) => {
    const serverTask = serverTasks.find((task) => task.id === taskId);
    if (!serverTask) return updateTask(boardId, taskId, { status });
    if (!isAdmin) throw new Error("Admin access is required.");

    const move = { status };
    setPendingMoves((previous) => ({
      token,
      tasks: { ...(previous?.token === token ? previous.tasks : {}), [taskId]: move },
    }));

    try {
      return await updateTask(boardId, taskId, { status });
    } finally {
      setPendingMoves((previous) => {
        if (previous?.token !== token || previous.tasks[taskId] !== move) return previous;
        const tasks = { ...previous.tasks };
        delete tasks[taskId];
        return { token, tasks };
      });
    }
  };

  // -----------------------------------------
  // DELETE TASK
  // -----------------------------------------

  const deleteTask = (
    boardId,
    taskId
  ) => {
    if (boardTeams.some((team) => team.id === boardId)) {
      return mutateTask((session) =>
        taskRequest(token, "/" + encodeURIComponent(taskId), { method: "DELETE", signal: session.signal })
      );
    }
    updateTasks(boardId, (tasks) =>
      tasks.filter(
        (task) => task.id !== taskId
      )
    );
  };

  // -----------------------------------------
  // ADD COMMENT
  // -----------------------------------------

  const addComment = (
    boardId,
    taskId,
    comment
  ) => {
    updateTasks(boardId, (tasks) =>
      tasks.map((task) =>
        task.id === taskId
          ? {
              ...task,

              comments: [
                ...(task.comments || []),

                {
                  ...comment,

                  id: newId(),

                  createdAt:
                    new Date().toISOString(),
                },
              ],
            }
          : task
      )
    );
  };

  // -----------------------------------------
  // EDIT COMMENT
  // -----------------------------------------

  const editComment = (
    boardId,
    taskId,
    commentId,
    text
  ) => {
    updateTasks(boardId, (tasks) =>
      tasks.map((task) =>
        task.id === taskId
          ? {
              ...task,

              comments: (
                task.comments || []
              ).map((comment) =>
                comment.id === commentId
                  ? {
                      ...comment,

                      text,

                      editedAt:
                        new Date().toISOString(),
                    }
                  : comment
              ),
            }
          : task
      )
    );
  };

  // -----------------------------------------
  // CONTEXT VALUES
  // -----------------------------------------

  const deleteComment = (boardId, taskId, commentId) => {
    updateTasks(boardId, (tasks) => tasks.map((task) => task.id === taskId
      ? { ...task, comments: (task.comments ?? []).filter((comment) => comment.id !== commentId) }
      : task));
  };

  return (
    <BoardsContext.Provider
      value={{
        boards,
        usesProjectBoards,
        boardTeams,
        boardTeamsLoading,
        boardTeamsError,
        canCreateBoard: isAdmin || isReportingManager,
        addBoard,
        deleteBoard, // Newly added
        addTask,
        getTask,
        tasksLoading,
        tasksError,
        allTasks,
        setAllTasks,
        canWriteServerTasks: isAdmin,
        canCreateServerTasks,
        serverTasks,
        reloadTasks: () => taskSession.current && loadTasks(taskSession.current),
        updateTask,
        moveTask,
        deleteTask,
        addComment,
        rememberTaskComments,
        deleteComment,
        editComment,
        formatTaskNumber,
      }}
    >
      {children}
    </BoardsContext.Provider>
  );
}

// -----------------------------------------
// CUSTOM HOOK
// -----------------------------------------

export const useBoards = () =>
  useContext(BoardsContext);
