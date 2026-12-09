import { API_BASE_URL } from "../config/env.js";
import { COLUMNS } from "../data/columns.js";

const statuses = { alignednext: "New", inprogress: "InProgress", completed: "Completed", onhold: "OnHold" };
export const TASK_PRIORITIES = [
  { id: "low", title: "Low", color: "#22a06b" },
  { id: "medium", title: "Medium", color: "#e6a23c" },
  { id: "high", title: "High", color: "#e5484d" },
];
const priorities = Object.fromEntries(TASK_PRIORITIES.map(({ id, title }) => [id, title]));
export const TASK_COLUMNS = COLUMNS.map((column) => column.id === "testing"
  ? { ...column, id: "onhold", title: "On Hold" }
  : column);

const personName = (person) => [person?.firstName ?? person?.firstname, person?.lastName ?? person?.lastname]
  .filter(Boolean).join(" ");
const employeeIdOf = (value) => typeof value === "string" ? value.trim() : "";

const projectText = (...values) => values.find((value) =>
  typeof value === "string" && value.trim() && !/^(null|undefined)$/i.test(value.trim())
)?.trim() ?? "";

export function normalizeTask(response) {
  const raw = response.task ?? response.data?.task ?? response.data ?? response;
  const dueDate = raw.dueDate?.slice(0, 10) || "";
  return {
    id: raw._id,
    ticketId: raw.taskId,
    boardId: raw.teamId,
    teamName: raw.teamName,
    title: raw.title ?? raw.name,
    description: raw.description,
    projectId: raw.project?.projectId ?? raw.projectId,
    project: projectText(raw.project?.projectName, raw.projectName, raw.project),
    projectCode: projectText(raw.project?.projectCode, raw.project?.projectID, raw.project?.productCode, raw.projectCode, raw.projectCde, raw.productCode),
    priority: raw.priority?.toLowerCase(),
    status: Object.keys(statuses).find((key) => statuses[key] === raw.status) ?? "alignednext",
    employeeId: [
      raw.employeeId, raw.employeeId?._id, raw.employeeId?.id,
      raw.employee?.employeeId, raw.employee?._id, raw.employee?.id,
    ].map(employeeIdOf).find(Boolean) ?? "",
    assignee: personName(raw.employee),
    reporter: personName(raw.reporterDetails),
    reporterId: raw.reporterDetails?._id ?? raw.reporterId ?? "",
    createdAt: raw.createdAt,
    startDate: raw.startDate?.slice(0, 10) || "",
    dueDate,
    endDate: dueDate,
    comments: (raw.comments ?? []).map(normalizeTaskComment),
    isServerTask: true,
  };
}

export const normalizeTaskComment = ({ _id, ...comment }) => ({ ...comment, id: _id });

export function taskInput(task) {
  const status = statuses[task.status ?? "alignednext"];
  if (!status) throw new Error("Select a supported task status.");
  if (!task.title?.trim() || task.title.trim().length > 200) throw new Error("Enter a task title of 1–200 characters.");
  if (!priorities[task.priority]) throw new Error("Select a supported priority.");
  if (!task.projectId) throw new Error("Select a project.");
  if (!task.description?.trim()) throw new Error("Enter a task description.");
  if (task.description.trim().length > 5000) throw new Error("Task descriptions must be 5,000 characters or fewer.");
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(task.dueDate || "")) throw new Error("Select a due date.");
  if (task.startDate && !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(task.startDate)) throw new Error("Select a valid start date.");
  if (status !== "New" && !task.employeeId) throw new Error("Assign an employee before changing the task status.");
  return {
    title: task.title, description: task.description, projectId: task.projectId,
    priority: priorities[task.priority], dueDate: task.dueDate.split("-").reverse().join("-"), status,
    ...(task.startDate && { startDate: task.startDate.split("-").reverse().join("-") }),
    ...(task.employeeId && { employeeId: task.employeeId }),
    ...(task.teamId && { teamId: task.teamId }),
  };
}

export async function taskRequest(token, suffix = "", { method = "GET", body, signal } = {}) {
  const response = await fetch(API_BASE_URL + "/v1/task" + suffix, {
    method, signal,
    headers: {
      Accept: "application/json", Authorization: "Bearer " + token,
      ...(body && { "Content-Type": "application/json" }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const detail = Object.values(result?.errors ?? {}).find((value) => typeof value === "string");
    throw new Error(detail || result?.message || "Task request failed (" + response.status + ").");
  }
  return result;
}

export function taskFilterQuery(filters, allTasks = null) {
  const values = {
    q: filters.search?.trim(),
    employee: filters.employee,
    departments: filters.department,
    projects: filters.project,
    status: statuses[filters.status],
    priorities: priorities[filters.priority],
    fromDate: filters.from,
    toDate: filters.to,
  };
  const query = new URLSearchParams(Object.entries(values).filter(([, value]) => value));
  if (typeof allTasks === "boolean") query.set("allTasks", String(allTasks));
  return query.toString();
}

export async function getFilteredTasks(token, query, signal) {
  const groups = Object.entries(await taskRequest(token, "?" + query, { signal }));
  if (!groups.every(([, tasks]) => Array.isArray(tasks))) throw new Error("Invalid task list response.");
  return groups.flatMap(([group, tasks]) => tasks.map((raw) => {
    const task = normalizeTask(raw);
    return { ...task, teamName: task.teamName || group.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, (letter) => letter.toUpperCase()) };
  }));
}

export async function getTasksByProject(token, projectId, signal) {
  const result = await taskRequest(token, "?" + new URLSearchParams({ projectId }), { signal });
  const payload = result.taskList ?? result.tasks ?? result.data ?? result;
  const tasks = payload.taskList ?? payload.tasks ?? payload;
  if (Array.isArray(tasks)) return tasks.map(normalizeTask);
  if (typeof tasks === "object" && tasks !== null) {
    const groups = Object.values(tasks);
    if (groups.every(Array.isArray)) return groups.flat().map(normalizeTask);
  }
  throw new Error("Invalid project task list response.");
}

export async function getProjectTasks(token, projectId, signal) {
  const groups = await taskRequest(token, "?" + new URLSearchParams({ projects: projectId }), { signal });
  const lists = Object.values(groups);
  if (!lists.every(Array.isArray)) throw Error("Invalid project task list response.");
  return lists.flat().map(normalizeTask);
}

export async function getTaskActivity(token, taskId, signal) {
  const query = new URLSearchParams({ activityType: "task", taskId });
  const response = await fetch(API_BASE_URL + "/v1/activity-history?" + query, {
    headers: { Authorization: "Bearer " + token, Accept: "application/json" }, signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw Error(result?.message || "Unable to load task activity (" + response.status + ").");
  if (!Array.isArray(result?.activityHistory)) throw Error("Invalid task activity response.");
  return result.activityHistory;
}
