import { useEffect, useMemo, useRef, useState } from "react";
import { Search, List, LayoutGrid, X } from "lucide-react";
import { generateDummyEmployees } from "../data/dummyEmployees.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useProjects } from "../context/ProjectsContext.jsx";
import { useBoards } from "../context/BoardsContext.jsx";
import Avatar from "../components/common/Avatar.jsx";
import TaskDetailModal from "../components/boards/TaskDetailModal.jsx";
import TaskCard, { TASK_DRAG_TYPE } from "../components/boards/TaskCard.jsx";
import Dropdown from "../components/common/Dropdown.jsx";
import DatePicker from "../components/common/DatePicker.jsx";
import { formatDate } from "../utils/format.js";

import "../components/boards/KanbanColumn.css";
import "./Tasks.css";

// -----------------------------------------
// TASK STATUSES
// -----------------------------------------

const STATUSES = [
  {
    id: "aligned",
    title: "Aligned Next",
    color: "#8a8a93",
  },
  {
    id: "progress",
    title: "In Progress",
    color: "var(--burgundy-300)",
  },
  {
    id: "testing",
    title: "Testing",
    color: "var(--burgundy-600, #a3345a)",
  },
  {
    id: "onhold",
    title: "On Hold",
    color: "var(--burgundy-600, #a3345a)",
  },
  {
    id: "completed",
    title: "Completed",
    color: "var(--burgundy-900)",
  },
];

const STATUS_TITLE = Object.fromEntries(
  STATUSES.map((status) => [status.id, status.title])
);

// -----------------------------------------
// DROPDOWN OPTIONS
// -----------------------------------------

const withAll = (label, options) => [
  {
    id: "",
    title: label,
  },
  ...options,
];

const STATUS_OPTIONS = withAll(
  "All statuses",
  STATUSES
);

const PRIORITY_OPTIONS = withAll(
  "All priorities",
  ["Low", "Medium", "High", "Critical"].map(
    (priority) => ({
      id: priority,
      title: priority,
      color: "var(--burgundy-700)",
    })
  )
);

// -----------------------------------------
// HELPERS
// -----------------------------------------

const normStatus = (task) => {
  const raw = String(
    task.status ??
      task.columnId ??
      task.column ??
      ""
  )
    .toLowerCase()
    .replace(/[^a-z]/g, "");

  if (raw === "onhold") return "onhold";

  if (raw.includes("test")) {
    return "testing";
  }

  if (raw.includes("progress")) {
    return "progress";
  }

  if (
    raw.includes("complet") ||
    raw.includes("done")
  ) {
    return "completed";
  }

  return "aligned";
};

const nameOf = (person) => {
  if (typeof person === "string") {
    return person;
  }

  return person?.name || "";
};

const assigneesOf = (task) => {
  const additional =
    task.additionalAssignees ??
    task.assignees ??
    [];

  const additionalList = Array.isArray(additional)
    ? additional
    : [additional];

  return [
    task.assignee,
    ...additionalList,
  ]
    .map(nameOf)
    .filter(Boolean);
};

const EMPTY = {
  search: "",
  employee: "",
  department: "",
  project: "",
  status: "",
  priority: "",
  from: "",
  to: "",
};

// -----------------------------------------
// TASKS PAGE
// -----------------------------------------

export default function Tasks() {
  const { boards, serverTasks, tasksLoading, tasksError, allTasks, setAllTasks, reloadTasks, getTask, moveTask } = useBoards();
  const { user, isAdmin } = useAuth();
  const { projects: accountProjects } = useProjects();

  const [moveError, setMoveError] = useState("");
  const [selectedTask, setSelectedTask] = useState(null);
  const [detailStatus, setDetailStatus] = useState({});
  const detailRequest = useRef(null);
  useEffect(() => () => detailRequest.current?.abort(), []);

  const openTask = async (task) => {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    setDetailStatus({ loading: true });
    try {
      const detail = await getTask(task.boardId, task.id, controller.signal);
      if (!controller.signal.aborted) {
        setSelectedTask(detail);
        setDetailStatus({});
      }
    } catch (error) {
      if (!controller.signal.aborted) setDetailStatus({ error: error.message });
    }
  };

  const [view, setView] = useState("kanban");

  const [f, setF] = useState({ ...EMPTY });

  // Native input handler
  const set = (key) => (event) => {
    setF((previous) => ({
      ...previous,
      [key]: event.target.value,
    }));
  };

  // Custom dropdown handler
  const setValue = (key) => (value) => {
    const selectedValue =
      value?.target?.value ??
      (typeof value === "object" && value !== null
        ? value.id ?? value.value ?? ""
        : value);

    setF((previous) => ({
      ...previous,
      [key]: selectedValue ?? "",
    }));
  };

  // -----------------------------------------
  // COLLECT ALL TASKS
  // -----------------------------------------

  const all = useMemo(() => {
    const boardIds = new Set(boards.map((board) => board.id));
    const extraBoards = serverTasks.filter((task) => !boardIds.has(task.boardId))
      .map((task) => ({ name: task.teamName, tasks: [task] }));
    const projectNames = new Map(accountProjects.map((project) => [project.id, project.name]));
    return [...boards, ...extraBoards].flatMap((board) => {
      return (board.tasks || []).map((task) => ({
        ...task,

        department: board.name,
        boardId: task.boardId ?? board.id,

        project: projectNames.get(task.projectId) || task.project || "",

        statusId: normStatus(task),

        people: assigneesOf(task),

        start: task.startDate || "",

        end:
          task.endDate ||
          task.dueDate ||
          "",
      }));
    });
  }, [accountProjects, boards, serverTasks]);

  // -----------------------------------------
  // FILTER OPTIONS
  // -----------------------------------------

  
const employees = useMemo(() => {
  // Generate all 100 employees from existing boards.
  const dummyEmployees = generateDummyEmployees(boards);

  // Include employees already assigned to tasks.
  const assignedEmployees = all.flatMap(
    (task) => task.people
  );

  // Merge both sources and remove duplicate names.
  return [
    ...new Set([
      ...dummyEmployees.map((employee) => employee.name),
      ...assignedEmployees,
    ]),
  ].sort((a, b) => a.localeCompare(b));
}, [boards, all]);


  const departments = useMemo(() => {
    return [
      ...new Set(
        boards
          .map((board) => board.name)
          .filter(Boolean)
      ),
    ].sort();
  }, [boards]);

  const projects = useMemo(() => {
    return [
      ...new Set(
        all
          .map((task) => task.project)
          .filter(Boolean)
      ),
    ].sort();
  }, [all]);

  const toOptions = (label, names) => {
    return withAll(
      label,
      names.map((name) => ({
        id: name,
        title: name,
        color: "var(--burgundy-700)",
      }))
    );
  };

  const employeeOptions = withAll(
    "All employees",
    employees.map((name) => ({
      id: name,
      title: name,
      avatar: name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase(),
    }))
  );

  const departmentOptions = toOptions(
    "All departments",
    departments
  );

  const projectOptions = toOptions(
    "All projects",
    projects
  );

  // -----------------------------------------
  // FILTER TASKS
  // -----------------------------------------

  const tasks = useMemo(() => {
    const search = f.search
      .trim()
      .toLowerCase();

    return all.filter((task) => {
      // Search
      if (search) {
        const searchableText = `
          ${task.id ?? ""}
          ${task.title ?? ""}
          ${task.project ?? ""}
          ${task.department ?? ""}
        `.toLowerCase();

        if (!searchableText.includes(search)) {
          return false;
        }
      }

      // Employee
      if (
        f.employee &&
        !task.people.includes(f.employee)
      ) {
        return false;
      }

      // Department
      if (
        f.department &&
        task.department !== f.department
      ) {
        return false;
      }

      // Project
      if (
        f.project &&
        task.project !== f.project
      ) {
        return false;
      }

      // Status
      if (
        f.status &&
        task.statusId !== f.status
      ) {
        return false;
      }

      // Priority
      if (
        f.priority &&
        String(task.priority ?? "").toLowerCase() !==
          String(f.priority).toLowerCase()
      ) {
        return false;
      }

      // Due date from
      if (
        f.from &&
        (!task.end ||
          String(task.end).slice(0, 10) < f.from)
      ) {
        return false;
      }

      // Due date to
      if (
        f.to &&
        (!task.end ||
          String(task.end).slice(0, 10) > f.to)
      ) {
        return false;
      }

      return true;
    });
  }, [all, f]);

  const isFiltered = Object.keys(EMPTY).some(
    (key) => f[key] !== EMPTY[key]
  );

  const clearFilters = () => {
    setF({ ...EMPTY });
  };

  // -----------------------------------------
  // RENDER
  // -----------------------------------------

  return (
    <div className="tasks-page">

      {/* PAGE HEADER */}

      <header className="tasks-head">
        <div>
          <h2>Tasks</h2>

          <p>
            {tasks.length} of {all.length} tasks
            across all departments
          </p>
        </div>

        <div
          className="tasks-toggle"
          role="tablist"
          aria-label="Task view"
        >
          <button
            type="button"
            className={
              view === "kanban" ? "on" : ""
            }
            onClick={() => setView("kanban")}
          >
            <LayoutGrid size={16} />
            Kanban
          </button>

          <button
            type="button"
            className={
              view === "list" ? "on" : ""
            }
            onClick={() => setView("list")}
          >
            <List size={16} />
            List
          </button>
        </div>
      </header>

      {user && !isAdmin && (
        <label>
          Task scope{" "}
          <select value={allTasks === null ? "both" : allTasks ? "projects" : "assigned"} onChange={(event) => {
            const scope = event.target.value;
            setAllTasks(scope === "both" ? null : scope === "projects");
          }}>
            <option value="both">Assigned to me and my projects</option>
            <option value="assigned">Assigned to me</option>
            <option value="projects">My projects</option>
          </select>
        </label>
      )}
      {/* {tasksLoading && <p role="status">Loading tasks…</p>}
      {detailStatus.loading && <p role="status">Loading task details…</p>} */}
      {detailStatus.error && <p role="alert">{detailStatus.error}</p>}
      {moveError && <p role="alert">{moveError}</p>}
      {tasksError && <p role="alert">{tasksError} <button type="button" onClick={reloadTasks}>Retry</button></p>}

      {/* FILTER SECTION */}

      <section className="tasks-filters">

        {/* SEARCH */}

        <label className="tasks-search">
          <Search size={16} />

          <input
            type="text"
            placeholder="Search by ID, title, project..."
            value={f.search}
            onChange={set("search")}
          />
        </label>

        {/* EMPLOYEE */}

        <div className="tasks-select">
          <Dropdown
            value={f.employee}
            options={employeeOptions}
            onChange={setValue("employee")}
          />
        </div>

        {/* DEPARTMENT */}

        <div className="tasks-select">
          <Dropdown
            value={f.department}
            options={departmentOptions}
            onChange={setValue("department")}
          />
        </div>

        {/* PROJECT */}

        <div className="tasks-select">
          <Dropdown
            value={f.project}
            options={projectOptions}
            onChange={setValue("project")}
          />
        </div>

        {/* STATUS */}

        <div className="tasks-select">
          <Dropdown
            value={f.status}
            options={STATUS_OPTIONS}
            onChange={setValue("status")}
          />
        </div>

        {/* PRIORITY */}

        <div className="tasks-select">
          <Dropdown
            value={f.priority}
            options={PRIORITY_OPTIONS}
            onChange={setValue("priority")}
          />
        </div>

        {/* DATE FILTER */}

        <div className="tasks-dates">
          <DatePicker
            compact
            className="tasks-date-picker"
            ariaLabel="Due from"
            placeholder="From date"
            value={f.from}
            max={f.to || undefined}
            onChange={setValue("from")}
          />

          <span>to</span>

          <DatePicker
            compact
            className="tasks-date-picker"
            ariaLabel="Due to"
            placeholder="To date"
            value={f.to}
            min={f.from || undefined}
            onChange={setValue("to")}
          />
        </div>

        {/* CLEAR FILTERS */}

        {isFiltered && (
          <button
            type="button"
            className="tasks-clear"
            onClick={clearFilters}
          >
            <X size={14} />
            Clear
          </button>
        )}
      </section>

      {/* TASK CONTENT */}

      {tasks.length === 0 ? (

        <div className="tasks-empty">
          No tasks match your filters.
        </div>

      ) : view === "list" ? (

        /* LIST VIEW */

        <div className="tasks-table-wrap">
          <table className="tasks-table">

            <thead>
              <tr>
                <th>ID</th>
                <th>Task</th>
                <th>Project</th>
                <th>Department</th>
                <th>Assignees</th>
                <th>Reporter</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Start</th>
                <th>Due</th>
              </tr>
            </thead>

            <tbody>
              {tasks.map((task, index) => (
                <tr
                  key={`${task.department}-${task.id ?? index}`}
                >

                  {/* TASK ID */}

                  <td className="tk-id">
  {task.ticketId || (task.taskNumber == null ? "—" : "#" + String(task.taskNumber).padStart(3, "0"))}
</td>

                  {/* TASK TITLE */}

                  <td className="tk-title">
                    <button type="button" onClick={() => openTask(task)}>{task.title}</button>
                  </td>

                  {/* PROJECT */}

                  <td>
                    {task.project || "-"}
                  </td>

                  {/* DEPARTMENT */}

                  <td>
                    {task.department}
                  </td>

                  {/* ASSIGNEES */}

                  <td>
                    <div className="tk-people">
                      {task.people.length === 0 && "-"}

                      {task.people.map((name, i) => (
                        <span
                          key={`${name}-${i}`}
                          title={
                            i === 0
                              ? `${name} (primary)`
                              : name
                          }
                        >
                          <Avatar
                            name={name}
                            size="sm"
                          />
                        </span>
                      ))}
                    </div>
                  </td>

                  {/* REPORTER */}

                  <td>
                    {task.reporter || "-"}
                  </td>

                  {/* PRIORITY */}

                  <td>
                    <span
                      className={`tk-priority tk-priority-${String(
                        task.priority || ""
                      ).toLowerCase()}`}
                    >
                      {task.priority || "-"}
                    </span>
                  </td>

                  {/* STATUS */}

                  <td>
                    <span className="tk-status">
                      <i
                        style={{
                          background:
                            STATUSES.find(
                              (status) =>
                                status.id === task.statusId
                            )?.color || "#8a8a93",
                        }}
                      />

                      {STATUS_TITLE[task.statusId] ||
                        "Aligned Next"}
                    </span>
                  </td>

                  {/* START DATE */}

                  <td>
                    {task.start
                      ? formatDate(task.start)
                      : "-"}
                  </td>

                  {/* DUE DATE */}

                  <td>
                    {task.end
                      ? formatDate(task.end)
                      : "-"}
                  </td>

                </tr>
              ))}
            </tbody>

          </table>
        </div>

      ) : (

        /* KANBAN VIEW */

        <div className="tasks-kanban">

          {STATUSES.filter((status) => status.id !== "testing" || all.some((task) => !task.isServerTask)).map((status) => {
            const columnTasks = tasks.filter(
              (task) => task.statusId === status.id
            );

            return (
              <section
                className="kanban-col"
                key={status.id}
                onDragOver={isAdmin ? (event) => {
                  if (!event.dataTransfer.types.includes(TASK_DRAG_TYPE)) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                } : undefined}
                onDrop={isAdmin ? async (event) => {
                  event.preventDefault();
                  const taskId = event.dataTransfer.getData(TASK_DRAG_TYPE);
                  const task = tasks.find((item) => item.id === taskId);
                  if (!task || !task.boardId || task.statusId === status.id) return;
                  setMoveError("");
                  if ((task.isServerTask && status.id === "testing") || (!task.isServerTask && status.id === "onhold")) {
                    setMoveError("That status is unavailable for this task.");
                    return;
                  }
                  const nextStatus = { aligned: "alignednext", progress: "inprogress" }[status.id] ?? status.id;
                  try {
                    await moveTask(task.boardId, task.id, nextStatus);
                  } catch (error) {
                    setMoveError(error.message);
                  }
                } : undefined}
              >

                {/* COLUMN HEADER */}

                <header className="kanban-col-head">
                  <span
                    className="kanban-dot"
                    style={{
                      background: status.color,
                    }}
                  />

                  <h3>
                    {status.title}
                  </h3>

                  <span className="kanban-count">
                    {columnTasks.length}
                  </span>
                </header>

                {/* COLUMN TASKS */}

                <div className="kanban-col-body">

                  {columnTasks.length === 0 && (
                    <p className="kanban-empty">
                      No tasks
                    </p>
                  )}

                  {columnTasks.map((task, index) => (
                    <TaskCard
                      key={`${task.department}-${task.id ?? index}`}
                      task={task}
                      readOnly
                      canDrag={isAdmin && Boolean(task.boardId)}
                      onOpen={() => openTask(task)}
                      tag={task.department}
                    />
                  ))}

                </div>

              </section>
            );
          })}

        </div>
      )}
      {selectedTask && (
        <TaskDetailModal key={selectedTask.id}
          task={selectedTask.isServerTask ? serverTasks.find((task) => task.id === selectedTask.id) ?? selectedTask : selectedTask}
          canEdit={false}
          onClose={() => setSelectedTask(null)} />
      )}
    </div>
  );
}
