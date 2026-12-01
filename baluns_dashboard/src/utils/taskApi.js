import { API_BASE_URL } from "../config/env.js";
import { COLUMNS } from "../data/columns.js";

const statuses = { alignednext: "New", inprogress: "InProgress", completed: "Completed", onhold: "OnHold" };
const priorities = { low: "Low", medium: "Medium", high: "High" };
export const TASK_COLUMNS = COLUMNS.map((column) => column.id === "testing"
  ? { ...column, id: "onhold", title: "On Hold" }
  : column);

const personName = (person) => [person?.firstName ?? person?.firstname, person?.lastName ?? person?.lastname]
  .filter(Boolean).join(" ");

export function normalizeTask(raw) {
  const dueDate = raw.dueDate?.slice(0, 10) || "";
  return {
    id: raw._id,
    ticketId: raw.taskId,
    boardId: raw.teamId,
    title: raw.title,
    description: raw.description,
    projectId: raw.projectId,
    priority: raw.priority?.toLowerCase(),
    status: Object.keys(statuses).find((key) => statuses[key] === raw.status) ?? "alignednext",
    employeeId: raw.employeeId ?? "",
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
