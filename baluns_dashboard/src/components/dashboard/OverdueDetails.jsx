import { useEffect, useState } from "react";
import { API_BASE_URL } from "../../config/env.js";
import { useAuth } from "../../context/AuthContext.jsx";
import { useBoards } from "../../context/BoardsContext.jsx";
import { useEmployees } from "../../context/EmployeesContext.jsx";
import { useProjects } from "../../context/ProjectsContext.jsx";
import { normalizeTask, taskRequest } from "../../utils/taskApi.js";
import Card from "../common/Card.jsx";
import DataTable from "../common/DataTable.jsx";
import ProjectModal from "../projects/ProjectModal.jsx";
import TaskDetailModal from "../boards/TaskDetailModal.jsx";
import "./OverdueDetails.css";

const columns = [
  {
    key: "name",
    header: "Task name",
    width: "32%",
    render: (item) => (
      <div className="overdue-task-name">
        <strong>{item.name || "Untitled item"}</strong>
        <small>{item.taskId || "—"}</small>
      </div>
    ),
  },
  { key: "teamName", header: "Team", width: "20%", render: (item) => item.teamName || "—" },
  {
    key: "dueDate",
    header: "Due date",
    width: "17%",
    render: (item) => {
      if (!item.dueDate) return "—";
      const date = new Date(item.dueDate);
      return Number.isNaN(date.getTime())
        ? "—"
        : new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).format(date);
    },
  },
  {
    key: "status",
    header: "Status",
    width: "21%",
    render: (item) => {
      const status = String(item.status ?? "").replace(/([a-z])([A-Z])/g, "$1 $2");
      return (
        <div className="overdue-status-cell">
          <span className="overdue-status-pill">Overdue</span>
          {status && <small>{status}</small>}
        </div>
      );
    },
  },
  {
    key: "daysOverdue",
    header: "In days",
    width: "10%",
    align: "right",
    render: (item) => `${item.daysOverdue ?? 0} ${Number(item.daysOverdue) === 1 ? "day" : "days"}`,
  },
];

export default function OverdueDetails() {
  const { token } = useAuth();
  const { serverTasks = [], boards = [] } = useBoards();
  const { employees = [] } = useEmployees();
  const { projects = [], getProject, getProjectActivity, updateProject } = useProjects();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedTask, setSelectedTask] = useState(null);
  const [selectedProject, setSelectedProject] = useState(null);
  const [openingId, setOpeningId] = useState("");
  const [detailError, setDetailError] = useState("");
  const allTasks = boards.flatMap((board) => board.tasks ?? []);

  useEffect(() => {
    if (!token) {
      setItems([]);
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setLoading(true);
    setError("");

    fetch(`${API_BASE_URL}/v1/analytics/overdue`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.message || `Unable to load overdue items (${response.status}).`);
        const list = body?.list ?? body?.data?.list ?? body?.data?.data?.list;
        if (!Array.isArray(list)) throw new Error("Invalid overdue analytics response.");
        return list;
      })
      .then(setItems)
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(requestError.message || "Unable to load overdue details.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [token]);

  const openDetails = async (item) => {
    if (!item) return;
    setOpeningId(item._id);
    setDetailError("");
    setSelectedTask(null);
    setSelectedProject(null);
    try {
      if (String(item.type).toLowerCase() === "project") {
        const existing = projects.find((project) =>
          String(project.id) === String(item._id) ||
          String(project.projectID) === String(item.taskId)
        );
        const baseProject = existing ?? {
          id: item._id,
          projectID: item.taskId,
          name: item.name,
          status: String(item.status).toLowerCase() === "onhold" ? "hold" : "inprogress",
        };
        const detail = await getProject(baseProject.id);
        setSelectedProject(detail ?? baseProject);
      } else {
        const existing = serverTasks.find((task) =>
          String(task.id) === String(item._id) || String(task.ticketId) === String(item.taskId)
        );
        const result = await taskRequest(token, `/${encodeURIComponent(existing?.id ?? item._id)}`);
        const detail = normalizeTask(result);
        setSelectedTask({ ...detail, title: detail.title ?? existing?.title ?? item.name });
      }
    } catch (requestError) {
      setDetailError(requestError.message || "Unable to open item details.");
    } finally {
      setOpeningId("");
    }
  };

  return (
    <>
      <Card title="Overdue & Priority Tasks" className="overdue-details-card">
        {loading ? (
          <p className="overdue-message" role="status">Loading overdue details…</p>
        ) : error ? (
          <p className="overdue-message overdue-error" role="alert">{error}</p>
        ) : (
          <div className="overdue-table-scroll">
            <DataTable columns={columns} rows={items} rowKey="_id" onRowClick={openDetails} emptyText="No overdue tasks or projects." />
          </div>
        )}
        {openingId && <p className="overdue-message" role="status">Loading item details…</p>}
        {detailError && <p className="overdue-message overdue-error" role="alert">{detailError}</p>}
      </Card>
      {selectedTask && <TaskDetailModal key={selectedTask.id} task={selectedTask} canEdit={false} onClose={() => setSelectedTask(null)} />}
      {selectedProject && (
        <ProjectModal
          key={selectedProject.id}
          project={selectedProject}
          employees={employees}
          tasks={allTasks}
          onUpdateProject={updateProject}
          onLoadActivity={getProjectActivity}
          onClose={() => setSelectedProject(null)}
        />
      )}
    </>
  );
}
