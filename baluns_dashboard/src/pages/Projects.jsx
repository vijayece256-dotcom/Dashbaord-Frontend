
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Layers,
  CalendarClock,
  Play,
  Check,
  Pause,
  Plus,
  ChevronRight,
} from "lucide-react";
import { useProjects } from "../context/ProjectsContext.jsx";
import { useBoards } from "../context/BoardsContext.jsx";
import { useEmployees } from "../context/EmployeesContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { PROJECT_STATUSES, statusById } from "../data/projectStatus.js";
import { taskStatsByProject, progressOf } from "../utils/projectStats.js";
import { formatDate } from "../utils/format.js";

import PageHeader from "../components/common/PageHeader.jsx";
import StatGrid from "../components/common/StatGrid.jsx";
import StatCard from "../components/common/StatCard.jsx";
import SearchInput from "../components/common/SearchInput.jsx";
import Dropdown from "../components/common/Dropdown.jsx";
import Button from "../components/common/Button.jsx";
import Card from "../components/common/Card.jsx";
import DataTable from "../components/common/DataTable.jsx";
import StatusBadge from "../components/common/StatusBadge.jsx";
import ProgressBar from "../components/common/ProgressBar.jsx";
import Pagination from "../components/common/Pagination.jsx";

import ProjectModal from "../components/projects/ProjectModal.jsx";
import ProjectFormModal from "../components/projects/ProjectFormModal.jsx";
import PageSkeleton from "../components/common/PageSkeleton.jsx";

import "./Projects.css";

const PAGE_SIZE = 10;
const ALL = "all";

const unique = (list, key) =>
  [...new Set(list.map((p) => p?.[key]).filter(Boolean))].sort();

const toOptions = (values) => [
  { id: ALL, title: "All" },
  ...values.map((v) => ({ id: v, title: v })),
];

export default function Projects() {
  const {
    projects = [],
    teams = [],
    loading,
    error,
    canCreateProject,
    addProject,
    updateProject,
    deleteProject,
    getProject,
    getProjects,
    getProjectActivity,
    refreshProjects,
  } = useProjects();
  const { key: navigationKey, state } = useLocation();
  const navigate = useNavigate();

  const { boards = [] } = useBoards();
  const { employees = [] } = useEmployees();
  const { isAdmin } = useAuth();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState({
    status: ALL,
    team: ALL,
    client: ALL,
    owner: ALL,
  });
  const [filteredProjects, setFilteredProjects] = useState(null);
  const [filterVersion, setFilterVersion] = useState(0);
  const q = query.trim();
  const hasFilters = Boolean(q || Object.values(filters).some((value) => value !== ALL));
  const requestKey = hasFilters ? JSON.stringify([navigationKey, q, filters, filterVersion]) : null;
  const currentResults = filteredProjects?.key === requestKey ? filteredProjects : null;
  const filtering = hasFilters && !currentResults;

  useEffect(() => {
    if (!requestKey) {
      setFilteredProjects(null);
      void refreshProjects();
      return;
    }
    const controller = new AbortController();
    const params = { q };
    for (const [key, value] of Object.entries(filters)) {
      if (value !== ALL) params[key] = value;
    }
    const timer = window.setTimeout(() => {
      getProjects(params, controller.signal)
        .then((items) => {
          if (!controller.signal.aborted) setFilteredProjects({ key: requestKey, items });
        })
        .catch((err) => {
          if (!controller.signal.aborted) setFilteredProjects({ key: requestKey, error: err.message || "Unable to load projects." });
        });
    }, q ? 250 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [requestKey, navigationKey, q, filters, getProjects, refreshProjects]);

  const [page, setPage] = useState(1);

  // Details modal: project object or null
  const [selectedProject, setSelectedProject] = useState(null);

  // Form modal: "new", project object, or null
  const [editingProject, setEditingProject] = useState(null);
  const [actionError, setActionError] = useState("");
  const detailRequestId = useRef(0);

  const taskStats = useMemo(
    () => taskStatsByProject(boards),
    [boards]
  );

  const allTasks = useMemo(
    () =>
      boards.flatMap((board) =>
        Array.isArray(board.tasks) ? board.tasks : []
      ),
    [boards]
  );

  const count = (status) =>
    projects.filter((p) => p?.status === status).length;

  const rows = hasFilters ? currentResults?.items ?? [] : projects;

  const pages = Math.max(
    1,
    Math.ceil(rows.length / PAGE_SIZE)
  );

  const current = Math.min(page, pages);

  const visible = rows.slice(
    (current - 1) * PAGE_SIZE,
    current * PAGE_SIZE
  );

  const setFilter = (key) => (value) => {
    setFilters((prev) => ({
      ...prev,
      [key]: value,
    }));
    setPage(1);
  };

  const openCreate = () => {
    detailRequestId.current += 1;
    setActionError("");
    setSelectedProject(null);
    setEditingProject("new");
  };

  const openDetails = async (project) => {
    if (!project) return;
    const requestId = ++detailRequestId.current;
    setActionError("");
    setEditingProject(null);
    setSelectedProject(project);
    try {
      const detail = await getProject(project.id);
      if (requestId === detailRequestId.current) setSelectedProject(detail);
    } catch (err) {
      setActionError(err.message || "Unable to load project details.");
    }
  };

  const openEdit = async (project) => {
    if (!isAdmin || !project) return;
    const requestId = ++detailRequestId.current;
    setActionError("");
    try {
      const detail = await getProject(project.id);
      if (requestId === detailRequestId.current) {
        setSelectedProject(null);
        setEditingProject(detail);
      }
    } catch (err) {
      setActionError(err.message || "Unable to load project details.");
    }
  };

  const editProjectId = state?.editProjectId;
  useEffect(() => {
    if (!isAdmin || !editProjectId) return;
    const requestId = ++detailRequestId.current;
    let cancelled = false;
    setActionError("");
    getProject(editProjectId).then((project) => {
      if (!cancelled && detailRequestId.current === requestId) {
        setSelectedProject(null);
        setEditingProject(project);
      }
    }).catch((error) => {
      if (!cancelled && detailRequestId.current === requestId) setActionError(error.message);
    }).finally(() => {
      if (!cancelled && detailRequestId.current === requestId) navigate("/projects", { replace: true });
    });
    return () => { cancelled = true; };
  }, [editProjectId, getProject, isAdmin, navigate]);

  const saveProject = async (data) => {
    if (!isAdmin) return;
    setActionError("");
    if (editingProject === "new") {
      await addProject(data);
    } else if (editingProject?.id) {
      await updateProject(editingProject.id, data);
    }
    setEditingProject(null);
    setFilterVersion((value) => value + 1);
  };

  const removeProject = async () => {
    if (!isAdmin) return;
    if (
      editingProject &&
      editingProject !== "new" &&
      editingProject.id
    ) {
      try {
        await deleteProject(editingProject.id);
        setFilterVersion((value) => value + 1);
        setEditingProject(null);
      } catch (err) {
        setActionError(err.message || "Unable to delete project.");
        throw err;
      }
      return;
    }
    setEditingProject(null);
  };

  const columns = [
    {
      key: "projectID",
      header: "Project ID",
    },
    {
      key: "name",
      header: "Project name",
      render: (p) => <strong>{p.name}</strong>,
    },
    {
      key: "client",
      header: "Client",
    },
    {
      key: "team",
      header: "Team",
    },
    {
      key: "owner",
      header: "Project owner",
    },
    {
      key: "startDate",
      header: "Start date",
      render: (p) => formatDate(p.startDate),
    },
    {
      key: "endDate",
      header: "Expected end date",
      render: (p) => formatDate(p.endDate),
    },
    {
      key: "status",
      header: "Status",
      render: (p) => {
        const status = statusById(p.status) ?? {
          title: p.status || "Unknown",
          tone: "neutral",
        };

        return (
          <StatusBadge tone={status.tone}>
            {status.title}
          </StatusBadge>
        );
      },
    },
    {
      key: "progress",
      header: "Progress",
      width: 150,
      render: (p) => {
        const pct = progressOf(
          p,
          taskStats[p.id]
        );

        return (
          <div className="progress-cell">
            <span>{pct}%</span>
            <ProgressBar
              value={pct}
              label={`${p.name} progress`}
            />
          </div>
        );
      },
    },
    {
      key: "tasks",
      header: "Tasks",
      render: (p) => {
        const stats = taskStats[p.id] ?? {
          done: 0,
          total: 0,
        };

        return `${stats.done} / ${stats.total}`;
      },
    },
    {
      key: "open",
      header: "",
      width: 32,
      render: () => <ChevronRight size={16} />,
    },
  ];

  if (loading && !projects.length && !hasFilters) return <PageSkeleton variant="projects" />;

  return (
    <div className="projects-page">
      <PageHeader
        title="Projects"
        subtitle="Manage upcoming and active projects across all teams."
      >
        {canCreateProject && <Button icon={Plus} onClick={openCreate}>
          Create project
        </Button>}
      </PageHeader>

      {((hasFilters ? currentResults?.error : error) || actionError) && (
        <p className="settings-notice" role="alert">
          {actionError || (hasFilters ? currentResults?.error : error)}
        </p>
      )}

      <StatGrid>
        <StatCard
          icon={Layers}
          label="Total projects"
          value={projects.length}
          note="All projects"
        />
        <StatCard
          icon={CalendarClock}
          label="Upcoming"
          value={count("upcoming")}
          note="Not started yet"
        />
        <StatCard
          icon={Play}
          label="In progress"
          value={count("inprogress")}
          note="Being worked on"
        />
        <StatCard
          icon={Check}
          label="Completed"
          value={count("completed")}
          note="Delivered"
        />
        <StatCard
          icon={Pause}
          label="On hold"
          value={count("hold")}
          note="Waiting for action"
        />
      </StatGrid>

      <Card className="projects-card">
        <div className="projects-toolbar">
          <SearchInput
            value={query}
            onChange={(value) => {
              setQuery(value);
              setPage(1);
            }}
            placeholder="Search by project name or ID"
          />

          <Dropdown
            compact
            label="Status"
            value={filters.status}
            onChange={setFilter("status")}
            options={[
              {
                id: ALL,
                title: "All",
                color: "var(--grey-300)",
              },
              ...PROJECT_STATUSES,
            ]}
          />

          <Dropdown
            compact
            label="Team"
            value={filters.team}
            onChange={setFilter("team")}
            options={toOptions([...new Set(projects.flatMap((project) => project.teamNames?.length
              ? project.teamNames : [project.team]).filter(Boolean))].sort())}
          />

          <Dropdown
            compact
            label="Client"
            value={filters.client}
            onChange={setFilter("client")}
            options={toOptions(unique(projects, "client"))}
          />

          <Dropdown
            compact
            label="Owner"
            value={filters.owner}
            onChange={setFilter("owner")}
            options={toOptions(unique(projects, "owner"))}
          />
        </div>

        <div className="projects-table-scroll">
  <DataTable
    columns={columns}
    rows={visible}
    onRowClick={openDetails}
    emptyText={
      filtering || (!hasFilters && loading)
        ? "Loading projects..."
        : !hasFilters && projects.length === 0
        ? canCreateProject ? "No projects yet. Click Create project to add one." : "No projects yet."
        : "No projects match your search or filters."
    }
  />
</div>

        <Pagination
          page={current}
          pageSize={PAGE_SIZE}
          total={rows.length}
          onChange={setPage}
          noun="projects"
        />
      </Card>

      {selectedProject && (
        <ProjectModal
        key={selectedProject.id}
        project={projects.find((p) => p.id === selectedProject.id) ?? selectedProject}
        employees={employees}
        tasks={allTasks}
        onUpdateProject={async (projectId, changes) => {
          const updated = await updateProject(projectId, changes);
          setFilterVersion((value) => value + 1);
          return updated;
        }}
        onLoadActivity={getProjectActivity}
        onDelete={isAdmin ? async (projectId) => {
          await deleteProject(projectId);
          setFilterVersion((value) => value + 1);
          detailRequestId.current += 1;
          setSelectedProject(null);
        } : undefined}
        onEdit={() => {
          openEdit(selectedProject);
        }}
        onClose={() => {
          detailRequestId.current += 1;
          setSelectedProject(null);
        }}
      />
      )}

      {isAdmin && editingProject && (
        <ProjectFormModal
          key={
            editingProject === "new"
              ? "new"
              : editingProject.id
          }
          project={
            editingProject === "new"
              ? null
              : editingProject
          }
          teams={teams}
          employees={employees}
          onSave={saveProject}
          onDelete={removeProject}
          onClose={() => setEditingProject(null)}
        />
      )}
    </div>
  );
}
