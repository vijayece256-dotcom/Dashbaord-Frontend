import { useEffect, useRef, useState } from "react";
import { Search, List, LayoutGrid, X } from "lucide-react";
import { useEmployees } from "../context/EmployeesContext.jsx";
import { getFilteredTasks, taskFilterQuery, TASK_COLUMNS, TASK_PRIORITIES } from "../utils/taskApi.js";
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

const STATUSES = TASK_COLUMNS;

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

const PRIORITY_OPTIONS = withAll("All priorities", TASK_PRIORITIES);

const toFilterOptions = (label, entries) => {
  const byId = new Map(entries.filter(([id, name]) => id && name));
  return withAll(label, [...byId].map(([id, title]) => ({ id, title }))
    .sort((a, b) => a.title.localeCompare(b.title)));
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
  const { user, token, isAdmin } = useAuth();
  const { projects: accountProjects, teams, refreshProjects } = useProjects();
  const { employees: accountEmployees, getActiveEmployees } = useEmployees();
  const [managerEmployees, setManagerEmployees] = useState(null);

  useEffect(() => {
    if (token && !isAdmin) void refreshProjects();
  }, [token, isAdmin, refreshProjects]);

  useEffect(() => {
    if (!token || isAdmin || !user?.isReportingManager) return;
    const controller = new AbortController();
    getActiveEmployees(controller.signal).then((employees) => {
      if (!controller.signal.aborted) setManagerEmployees({ token, employees });
    }).catch(() => {
      if (!controller.signal.aborted) setManagerEmployees(null);
    });
    return () => controller.abort();
  }, [token, isAdmin, user?.isReportingManager, getActiveEmployees]);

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
  // Task filters are applied by GET /v1/task to the same scope as the task list.
  const filters = taskFilterQuery(f);
  const filterQuery = filters ? taskFilterQuery(f, isAdmin ? null : allTasks) : "";
  const [filtered, setFiltered] = useState(null);
  const [filterRetry, setFilterRetry] = useState(0);

  useEffect(() => {
    if (!token || !filterQuery) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      getFilteredTasks(token, filterQuery, controller.signal)
        .then((items) => {
          if (!controller.signal.aborted) setFiltered({ token, filterQuery, filterRetry, items });
        })
        .catch((error) => {
          if (!controller.signal.aborted) setFiltered({ token, filterQuery, filterRetry, error: error.message });
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [token, filterQuery, filterRetry, serverTasks]);

  const result = filtered && filtered.token === token && filtered.filterQuery === filterQuery &&
    filtered.filterRetry === filterRetry ? filtered : null;
  const filterLoading = Boolean(filterQuery && token && !result);
  const filteredError = filterQuery ? result?.error : "";
  const all = serverTasks;
  const currentTasks = filterQuery ? result?.items ?? [] : all;

  const employeeOptions = toFilterOptions("All employees", [
    ...all.map((task) => [task.employeeId, task.assignee]),
    ...(isAdmin ? accountEmployees : managerEmployees?.token === token && user?.isReportingManager
      ? managerEmployees.employees : []).map((employee) => [employee.id, employee.name]),
  ]);
  const departmentOptions = toFilterOptions("All departments", [
    ...all.map((task) => [task.boardId, task.teamName]),
    ...boards.filter((board) => board.isTeamBoard).map((board) => [board.id, board.name]),
    ...teams.filter((team) => team.isActive !== false).map((team) => [team._id ?? team.id, team.teamName ?? team.name]),
  ]);
  const projectOptions = toFilterOptions("All projects", [
    ...all.map((task) => [task.projectId || task.projectCode, task.project || task.projectCode]),
    ...accountProjects.map((project) => [project.id, project.name]),
  ]);
  const projectsById = new Map(accountProjects.map((project) => [project.id, project.name]));
  const projectsByCode = new Map(accountProjects.map((project) => [project.projectID, project.name]));
  const departmentNames = new Map(departmentOptions.map((option) => [option.id, option.title]));
  const tasks = currentTasks.map((task) => ({
    ...task,
    department: departmentNames.get(task.boardId) || task.teamName || "",
    project: projectsById.get(task.projectId) || projectsByCode.get(task.projectCode) || task.project || task.projectCode || "",
    statusId: task.status,
    people: task.assignee ? [task.assignee] : [],
    start: task.startDate || "",
    end: task.endDate || task.dueDate || "",
  }));
  const isFiltered = Object.keys(EMPTY).some((key) => f[key] !== EMPTY[key]);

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
      {filteredError && <p role="alert">{filteredError} <button type="button" onClick={() => setFilterRetry((value) => value + 1)}>Retry</button></p>}
      {!filterQuery && tasksError && <p role="alert">{tasksError} <button type="button" onClick={reloadTasks}>Retry</button></p>}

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

      {filterLoading || (!filterQuery && tasksLoading) ? (
        <div className="tasks-empty" role="status">Loading tasks…</div>
      ) : filteredError ? null : tasks.length === 0 ? (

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

          {STATUSES.map((status) => {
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
                  try {
                    await moveTask(task.boardId, task.id, status.id);
                    if (filterQuery) setFilterRetry((value) => value + 1);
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
          task={selectedTask.isServerTask ? { ...selectedTask, ...serverTasks.find((task) => task.id === selectedTask.id), projectId: selectedTask.projectId } : selectedTask}
          canEdit={false}
          onClose={() => setSelectedTask(null)} />
      )}
    </div>
  );
}
