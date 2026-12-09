import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { API_BASE_URL } from "../config/env.js";
import { useAuth } from "./AuthContext.jsx";
import { waitForMinimumLoading } from "../utils/minimumLoadingTime.js";

const ProjectsContext = createContext(null);
const API_PATH = `${API_BASE_URL}/v1/project`;
const TEAM_API_PATH = `${API_BASE_URL}/v1/team`;

const statusFromApi = {
  Upcoming: "upcoming",
  InProgress: "inprogress",
  Completed: "completed",
  OnHold: "hold",
  upcoming: "upcoming",
  inprogress: "inprogress",
  completed: "completed",
  hold: "hold",
};

const statusToApi = {
  upcoming: "Upcoming",
  inprogress: "InProgress",
  completed: "Completed",
  hold: "OnHold",
};

const toDateInput = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
};

const normalizeProject = (project = {}, knownTeams = []) => {
  const teamValues = Array.isArray(project.teams)
    ? project.teams
    : Array.isArray(project.teamIds)
    ? project.teamIds
    : Array.isArray(project.teamId)
    ? project.teamId
    : Array.isArray(project.team)
    ? project.team
    : [
        project.team && typeof project.team === "object"
          ? project.team
          : project.teamId ?? project.team,
      ].filter(Boolean);
  const teamIds = teamValues
    .map((team) =>
      typeof team === "object" && team !== null
        ? team.teamId?._id ?? team.teamId ?? team._id ?? team.id ?? ""
        : team
    )
    .map(String)
    .filter(Boolean);
  const teamNames = teamValues
    .map((team) => {
      if (typeof team === "object" && team !== null) {
        const teamId = team.teamId?._id ?? team.teamId ?? team._id ?? team.id;
        return team.teamName ?? team.name ??
          knownTeams.find((item) => String(item._id ?? item.id) === String(teamId))?.teamName ??
          knownTeams.find((item) => String(item._id ?? item.id) === String(teamId))?.name ??
          "";
      }
      const match = knownTeams.find((item) => String(item._id ?? item.id) === String(team));
      return match?.teamName ?? match?.name ?? "";
    })
    .filter(Boolean);
  const teamId = teamIds[0] ?? "";

  return {
    ...project,
    id: String(project._id ?? project.id ?? project.projectId ?? ""),
    projectID: project.projectID ?? project.projectCode ?? project.productCode ?? project.code ?? "",
    name: project.projectName ?? project.name ?? "",
    client: project.clientName ?? project.client ?? "",
    owner: project.projectOwner ?? project.owner ?? "",
    team: teamNames.join(", ") || project.teamName ||
      (typeof project.team === "string" && !teamIds.includes(project.team)
        ? project.team
        : ""),
    teamId: String(teamId),
    teamIds,
    teamNames,
    startDate: toDateInput(project.startDate),
    endDate: toDateInput(project.expectedEndDate ?? project.endDate),
    status: statusFromApi[project.status] ?? "upcoming",
    memberIds: Array.isArray(project.assignedEmployees)
      ? project.assignedEmployees.map((employee) =>
          String(typeof employee === "object" ? employee?._id ?? employee?.id ?? "" : employee)
        ).filter(Boolean)
      : Array.isArray(project.memberIds)
        ? project.memberIds.map(String)
        : [],
  };
};

const toApiPayload = (project) => ({
  projectName: String(project.name ?? project.projectName ?? "").trim(),
  clientName: String(project.client ?? project.clientName ?? "").trim(),
  projectOwner: String(project.owner ?? project.projectOwner ?? "").trim(),
  department: String(project.department ?? "").trim(),
  // The API uses teamId for the selected team IDs.
  // Team labels are display data and do not belong in the request payload.
  teamId: Array.isArray(project.teamId)
    ? project.teamId.map(String)
    : Array.isArray(project.teamIds)
    ? project.teamIds.map(String)
    : project.teamId
    ? [String(project.teamId)]
    : [],
  startDate: project.startDate
    ? `${project.startDate}T00:00:00.000Z`
    : undefined,
  expectedEndDate: (project.endDate ?? project.expectedEndDate)
    ? `${project.endDate ?? project.expectedEndDate}T00:00:00.000Z`
    : undefined,
  assignedEmployees: Array.isArray(project.memberIds)
    ? project.memberIds.map(String)
    : Array.isArray(project.assignedEmployees)
      ? project.assignedEmployees.map((employee) =>
          String(typeof employee === "object" ? employee?._id ?? employee?.id ?? "" : employee)
        ).filter(Boolean)
      : [],
  status: statusToApi[project.status] ?? project.status ?? "Upcoming",
  description: String(project.description ?? "").trim(),
});

async function readResponse(response) {
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const details = data?.errors && typeof data.errors === "object"
      ? Object.values(data.errors).join(" ")
      : "";
    throw new Error(details || data?.message || `Request failed (${response.status}).`);
  }
  return data;
}

export function ProjectsProvider({ children }) {
  const { token, isAdmin, user } = useAuth();
  const canEditProject = isAdmin || user?.isReportingManager === true;
  const canCreateProject = isAdmin;
  const [projects, setProjects] = useState([]);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const projectRequest = useRef(null);

  const request = useCallback(async (path, options = {}) => {
    const response = await fetch(path, {
      ...options,
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        Authorization: `Bearer ${token}`,
        ...options.headers,
      },
    });
    return readResponse(response);
  }, [token]);

  const getProjects = useCallback(async (filters = {}, signal) => {
    const { q, status, team, client, owner } = filters;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ q, status: statusToApi[status] ?? status, team, client, owner })) {
      if (value) params.set(key, value);
    }
    const query = params.toString();
    const result = await request(query ? `${API_PATH}?${query}` : API_PATH, { signal });
    const payload = result?.data ?? result;
    const items = Array.isArray(payload) ? payload : payload?.projects ?? result?.projects;
    if (!Array.isArray(items)) throw new Error("Invalid projects response.");
    return items.map((project) => normalizeProject(project));
  }, [request]);

  const refreshProjects = useCallback(async () => {
    if (!token) return [];
    if (projectRequest.current?.token === token) return projectRequest.current.promise;

    const loadingStartedAt = Date.now();
    const current = { token };
    projectRequest.current = current;
    setLoading(true);
    setError("");
    current.promise = (async () => {
      try {
        const normalized = await getProjects();
        if (projectRequest.current === current) setProjects(normalized);
        return normalized;
      } catch (err) {
        if (projectRequest.current === current) {
          setError(err.message || "Unable to load projects.");
          setProjects([]);
        }
        return [];
      } finally {
        await waitForMinimumLoading(loadingStartedAt);
        if (projectRequest.current === current) {
          projectRequest.current = null;
          setLoading(false);
        }
      }
    })();
    return current.promise;
  }, [token, getProjects]);

  const refreshTeams = useCallback(async () => {
    if (!token || !isAdmin) {
      setTeams([]);
      return [];
    }
    try {
      const result = await request(TEAM_API_PATH);
      const items = Array.isArray(result) ? result : result?.teams;
      const activeTeams = Array.isArray(items)
        ? items.filter((team) => team.isActive !== false)
        : [];
      setTeams(activeTeams);
      return activeTeams;
    } catch {
      setTeams([]);
      return [];
    }
  }, [token, isAdmin, request]);

  useEffect(() => {
    if (projectRequest.current?.token !== token) {
      projectRequest.current = null;
      setProjects([]);
      setLoading(false);
      setError("");
    }
    if (isAdmin) refreshProjects();
    refreshTeams();
  }, [token, isAdmin, refreshProjects, refreshTeams]);

  const getProject = useCallback(async (id, signal) => {
    const projectPath = `${API_PATH}/${encodeURIComponent(id)}`;
    const result = await request(projectPath, { signal, cache: "no-store" });
    const rawProject = result?.project ?? result?.data ?? result;
    const detail = normalizeProject(rawProject, teams);
    if (!signal?.aborted) {
      setProjects((items) => items.map((project) =>
        String(project.id) === String(id) ? { ...project, ...detail } : project
      ));
    }
    return detail;
  }, [request, teams]);

  const getProjectActivity = useCallback(async (id) => {
    const result = await request(
      `${API_PATH}/${encodeURIComponent(id)}/activities`
    );
    if (!Array.isArray(result)) {
      throw new Error("Invalid project activity response.");
    }
    return result;
  }, [request]);

  const addProject = useCallback(async (data) => {
    if (!canCreateProject) throw new Error("You do not have permission to create projects.");
    const result = await request(API_PATH, {
      method: "POST",
      body: JSON.stringify(toApiPayload(data)),
    });
    const created = normalizeProject(result?.project ?? result?.data ?? result, teams);
    setProjects((current) => [...current, created]);
    return created;
  }, [canCreateProject, request, teams]);

  const updateProject = useCallback(async (id, changes) => {
    if (!canEditProject) throw new Error("Admin or reporting manager access is required.");
    const existing = projects.find((project) => String(project.id) === String(id));
    const detailResult = await request(`${API_PATH}/${encodeURIComponent(id)}`);
    const current = normalizeProject(detailResult?.project ?? detailResult?.data ?? detailResult, teams);
    const merged = { ...current, ...changes };
    const result = await request(`${API_PATH}/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(toApiPayload(merged)),
    });
    const updated = {
      ...merged,
      ...normalizeProject(result?.project ?? result?.data ?? result, teams),
      comments: existing?.comments ?? merged.comments,
      statusHistory: existing?.statusHistory ?? merged.statusHistory,
    };
    setProjects((items) => items.map((project) =>
      String(project.id) === String(id) ? updated : project
    ));
    return updated;
  }, [canEditProject, projects, request, teams]);

  const deleteProject = useCallback(async (id) => {
    if (!isAdmin) throw new Error("Only admins can delete projects.");
    await request(`${API_PATH}/${encodeURIComponent(id)}`, { method: "DELETE" });
    setProjects((items) => items.filter((project) => String(project.id) !== String(id)));
  }, [isAdmin, request]);

  return (
    <ProjectsContext.Provider value={{
      projects,
      teams,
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
      refreshTeams,
    }}>
      {children}
    </ProjectsContext.Provider>
  );
}

export const useProjects = () => useContext(ProjectsContext);
