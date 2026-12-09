
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useAuth } from "../context/AuthContext.jsx";
import { API_BASE_URL } from "../config/env.js";

import { normalizeTask, taskInput, taskRequest } from "../utils/taskApi.js";

const BoardsContext = createContext(null);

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
  const [boardSnapshot, setBoardSnapshot] = useState(null);
  const currentBoards = boardSnapshot && boardSnapshot.token === token &&
    boardSnapshot.usesProjectBoards === usesProjectBoards && !user?.mustChangePassword ? boardSnapshot : null;
  const boardTeams = currentBoards?.boards ?? [];
  const teamBoards = currentBoards?.teamBoards ?? [];
  const [boardTeamsLoading, setBoardTeamsLoading] = useState(false);
  const [boardTeamsError, setBoardTeamsError] = useState("");

  useEffect(() => {
    if (!token || user?.mustChangePassword) {
      setBoardSnapshot(null);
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
          cache: "no-store",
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
          const teams = Array.isArray(result?.boardList) ? result.boardList : result?.data?.boardList;
          const nextTeamBoards = (Array.isArray(teams) ? teams : [])
            .filter((team) => team?._id && team?.teamName)
            .map((team) => ({ id: String(team._id), name: team.teamName, isTeamBoard: true }));
          const nextBoards = usesProjectBoards
            ? boardList.flatMap((entry) => {
                const project = entry?.project ?? entry;
                const projectId = project?.projectId ?? project?._id ?? entry?.projectId ?? entry?._id;
                const code = project?.productCode ?? entry?.productCode ?? project?.projectCode;
                const name = [code, project?.projectName ?? entry?.projectName].filter(Boolean).join(" - ");
                return projectId && name ? [{ id: String(projectId), name, isProjectBoard: true }] : [];
              })
            : nextTeamBoards;
          setBoardSnapshot((current) => current?.token === token &&
            current.usesProjectBoards === usesProjectBoards &&
            JSON.stringify(current.boards) === JSON.stringify(nextBoards) &&
            JSON.stringify(current.teamBoards) === JSON.stringify(nextTeamBoards)
            ? current : { token, usesProjectBoards, boards: nextBoards, teamBoards: nextTeamBoards });
          setBoardTeamsError("");
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setBoardSnapshot(null);
          setBoardTeamsError(error.message || "Unable to load boards.");
        }
      } finally {
        checking = false;
        if (!controller.signal.aborted) setBoardTeamsLoading(false);
      }
    };

    void fetchBoardTeams(true);
    const recheckBoards = () => { void fetchBoardTeams(); };
    const timer = setInterval(recheckBoards, 15000);
    window.addEventListener("focus", recheckBoards);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener("focus", recheckBoards);
    };
  }, [token, user?.mustChangePassword, usesProjectBoards]);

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
  const [pendingMoves, setPendingMoves] = useState(null);
  const moves = pendingMoves?.token === token ? pendingMoves.tasks : null;
  const serverTasks = useMemo(() => (visibleTaskState?.tasks ?? []).map((task) => {
    const status = moves?.[task.id]?.status ?? task.status;
    return status === task.status ? task : { ...task, status };
  }), [visibleTaskState?.tasks, moves]);
  const tasksLoading = Boolean(token && !user?.mustChangePassword && (!visibleTaskState || visibleTaskState.loading));
  const tasksError = visibleTaskState?.error ?? "";

  const getTask = async (boardId, taskId, signal) => {
    const task = normalizeTask(await taskRequest(token, "/" + encodeURIComponent(taskId), { signal }));
    return { ...task, status: moves?.[taskId]?.status ?? task.status };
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

  const boards = boardTeams.filter((board) => Boolean(board.isProjectBoard) === usesProjectBoards).map((serverBoard) => {
    return {
      ...serverBoard,
      tasks: serverBoard.isProjectBoard ? [] : serverTasks.filter((task) => task.boardId === serverBoard.id).map((task) => {
        const comments = commentCache.token === token ? commentCache.tasks[task.id] : undefined;
        return comments ? { ...task, comments } : task;
      }),
    };
  });
  const addTask = (boardId, data) => mutateTask((session) =>
    taskRequest(token, "?boardId=" + encodeURIComponent(boardId), {
      method: "POST", body: taskInput(data), signal: session.signal,
    }), canCreateServerTasks
  );

  const updateTask = (boardId, taskId, changes) => {
    const fields = Object.keys(changes);
    const employeeEditableFields = ["status", "startDate", "employeeId", "assignee", "reporterId", "reporter", "dueDate", "endDate"];
    const canUpdate = isAdmin || Boolean(user && token && fields.length &&
      fields.every((field) => employeeEditableFields.includes(field)));
    return mutateTask(async (session) => {
      const path = "/" + encodeURIComponent(taskId);
      const current = normalizeTask(await taskRequest(token, path, { signal: session.signal }));
      const next = { ...current, ...changes, teamId: current.boardId ?? boardId };
      const result = await taskRequest(token, path, {
        method: "PUT",
        body: { ...taskInput(next), ...(changes.reporterId && { reporterId: changes.reporterId }) },
        signal: session.signal,
      });
      if (changes.reporterId || Object.hasOwn(changes, "employeeId")) {
        const savedTask = result.taskList?.find((task) => String(task._id) === String(taskId));
        const saved = normalizeTask(savedTask ?? await taskRequest(token, path, { signal: session.signal }));
        if (changes.reporterId && String(saved.reporterId) !== String(changes.reporterId)) {
          throw new Error("The server did not save the selected reporter.");
        }
        if (Object.hasOwn(changes, "employeeId") && saved.employeeId !== changes.employeeId) {
          throw new Error("The server did not save the selected assignee.");
        }
      }
      return result;
    }, canUpdate);
  };

  const moveTask = async (boardId, taskId, status) => {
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

  const deleteTask = (_boardId, taskId) => mutateTask((session) =>
    taskRequest(token, "/" + encodeURIComponent(taskId), { method: "DELETE", signal: session.signal })
  );

  return (
    <BoardsContext.Provider
      value={{
        boards,
        usesProjectBoards,
        boardTeams,
        teamBoards,
        boardTeamsLoading,
        boardTeamsError,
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
        rememberTaskComments,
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
