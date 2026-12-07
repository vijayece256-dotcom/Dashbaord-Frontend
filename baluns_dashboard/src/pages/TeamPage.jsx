
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

import {
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
} from "lucide-react";

import { API_BASE_URL } from "../config/env.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useEmployees } from "../context/EmployeesContext.jsx";
import { useProjects } from "../context/ProjectsContext.jsx";
import { useBoards } from "../context/BoardsContext.jsx";

import Dropdown from "../components/common/Dropdown.jsx";
import EmployeeTable from "../components/team/EmployeeTable.jsx";
import EmployeeDetailModal from "../components/team/EmployeeDetailModal.jsx";
import EmployeeFormModal from "../components/team/EmployeeFormModal.jsx";
import PageSkeleton from "../components/common/PageSkeleton.jsx";

import "./TeamPage.css";

const PAGE_SIZE = 8;

const getId = (item) => item?._id ?? item?.id ?? "";

const getEmployeeCode = (item) =>
  item?.employeeCode ??
  item?.empId ??
  item?.employee_code ??
  "";

const normalize = (value) =>
  String(value ?? "").trim().toLowerCase();

const mergeEmployee = (base, detail) => {
  const merged = { ...base };

  Object.entries(detail || {}).forEach(([key, value]) => {
    if (value !== "" && value !== null && value !== undefined) {
      merged[key] = value;
    }
  });

  return merged;
};

export default function TeamPage() {
  const {
    employees: adminEmployees = [],
    accounts = [],
    loading: adminLoading = false,
    error: adminError = "",

    accountsLoading = false,
    accountsError = "",

    // Shared feature API data.
    features = [],
    featuresLoading = false,
    featuresError = "",

    saveEmployee,
    removeEmployee,
    fetchEmployee,
    getActiveEmployees,
  } = useEmployees();

  const { projects = [], refreshProjects, error: projectsError } = useProjects();
  const { boards = [] } = useBoards();


  const { isAdmin, token, user } = useAuth();
  const { key: navigationKey } = useLocation();
  const loadsManagerEmployees = !isAdmin && user?.isReportingManager === true &&
    String(user?.userType ?? user?.role ?? "").trim().toLowerCase() === "employee";
  const managerTeam = normalize(user?.team);
  const projectBoardOptions = projects.filter((project) => !loadsManagerEmployees ||
    (managerTeam && project.teamNames?.some((name) => normalize(name) === managerTeam)));
  const [managerEmployees, setManagerEmployees] = useState(null);
  const employees = loadsManagerEmployees ? managerEmployees?.items ?? [] : adminEmployees;
  const loading = loadsManagerEmployees ? managerEmployees === null : adminLoading;
  const error = loadsManagerEmployees ? managerEmployees?.error : adminError;

  useEffect(() => {
    if (!loadsManagerEmployees) return;
    const controller = new AbortController();
    setManagerEmployees(null);
    getActiveEmployees(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setManagerEmployees({ items });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setManagerEmployees({ error: error.message || "Unable to load employees." });
      });
    return () => controller.abort();
  }, [loadsManagerEmployees, navigationKey, getActiveEmployees]);

  useEffect(() => {
    if (isAdmin || loadsManagerEmployees) void refreshProjects();
  }, [isAdmin, loadsManagerEmployees, navigationKey, refreshProjects]);

  // ---------------------------------------
  // STATE
  // ---------------------------------------

  const [query, setQuery] = useState("");
  const [team, setTeam] = useState("");
  const [role, setRole] = useState("");
  const [project, setProject] = useState("");
  const [employeeSearch, setEmployeeSearch] = useState(null);
  const [searchVersion, setSearchVersion] = useState(0);
  const searchQuery = query.trim();
  const serverSearch = Boolean(token && searchQuery.length >= 3);
  const searchTeam = loadsManagerEmployees ? "" : team;
  const searchProject = project
    ? projects.find((item) => String(getId(item)) === project)?.projectID || project
    : "";
  const searchKey = serverSearch ? JSON.stringify([navigationKey, searchQuery, searchTeam, role, searchProject, searchVersion]) : null;
  const currentSearch = employeeSearch?.key === searchKey ? employeeSearch : null;
  const searchingEmployees = serverSearch && !currentSearch;

  useEffect(() => {
    if (!searchKey) {
      setEmployeeSearch(null);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      getActiveEmployees(controller.signal, {
        q: searchQuery,
        team: searchTeam,
        role,
        projectCode: searchProject,
      }).then((items) => {
        if (!controller.signal.aborted) setEmployeeSearch({ key: searchKey, items });
      }).catch((error) => {
        if (!controller.signal.aborted) setEmployeeSearch({ key: searchKey, error: error.message || "Unable to search employees." });
      });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchKey, searchQuery, searchTeam, role, searchProject, getActiveEmployees]);

  const [page, setPage] = useState(1);

  const [selected, setSelected] = useState(null);
  const detailRequestId = useRef(0);
  const [editing, setEditing] = useState(undefined);
  const [deleting, setDeleting] = useState(null);

  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const [notice, setNotice] = useState(null);

  // ---------------------------------------
  // AUTO-DISMISS SUCCESS POPUP
  // ---------------------------------------

  useEffect(() => {
    if (!notice) return;

    const timer = setTimeout(() => {
      setNotice(null);
    }, 3000);

    return () => clearTimeout(timer);
  }, [notice]);

  // ---------------------------------------
  // FILTER OPTIONS
  // ---------------------------------------

  const opts = (title, values) => [
    { id: "", title },
    ...values.map((value) => ({
      id: String(value),
      title: String(value),
    })),
  ];

  const teamOptions = opts(
    "All Departments",
    [
      ...new Set(
        employees.map((employee) => employee.team).filter(Boolean)
      ),
    ].sort()
  );

  const roleOptions = opts(
    "All Roles",
    [
      ...new Set(
        employees.map((employee) => employee.role).filter(Boolean)
      ),
    ].sort()
  );

  const projectOptions = [
    { id: "", title: "All Projects" },
    ...projects.map((projectItem) => ({
      id: String(getId(projectItem)),
      title: loadsManagerEmployees
        ? [projectItem.projectID, projectItem.name].filter(Boolean).join(" | ")
        : projectItem.name,
    })),
  ];

  // ---------------------------------------
  // FILTER EMPLOYEES
  // ---------------------------------------

  const filtered = useMemo(() => {
    if (serverSearch) return currentSearch?.items ?? [];

    const selectedProject = projects.find(
      (projectItem) =>
        String(getId(projectItem)) === String(project)
    );

    const allTasks = boards.flatMap((board) =>
      (board.tasks || []).map((task) => ({
        ...task,
        boardId: getId(board),
      }))
    );

    return employees.filter((employee) => {
      const searchText = [
        employee.name,
        getEmployeeCode(employee),
        employee.email,
        employee.role,
        employee.team,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const matchesSearch = searchText.includes(normalize(query));

      const matchesTeam =
        loadsManagerEmployees || !team || employee.team === team;

      const matchesRole =
        !role || employee.role === role;

      let matchesProject = !project;

      if (project && selectedProject) {
        const selectedProjectId = String(
          getId(selectedProject)
        );

        const directMatch =
          String(employee.projectId || "") === selectedProjectId ||
          employee.project === selectedProject.name ||
          (selectedProject.projectID && Array.isArray(employee.projectList) &&
            employee.projectList.includes(selectedProject.projectID));

        const taskMatch = allTasks.some((task) => {
          const sameProject =
            String(task.projectId || "") === selectedProjectId ||
            (!task.projectId &&
              task.project === selectedProject.name);

          if (!sameProject) return false;

          const assignee = task.assignee;

          if (!assignee) return false;

          const employeeName = normalize(employee.name);

          if (typeof assignee === "string") {
            return (
              !!employeeName &&
              normalize(assignee) === employeeName
            );
          }

          const assigneeId =
            getId(assignee) || assignee.empId;

          const employeeId =
            getId(employee) || employee.empId;

          const sameId =
            !!assigneeId &&
            !!employeeId &&
            String(assigneeId) === String(employeeId);

          const sameName =
            !!employeeName &&
            normalize(assignee.name) === employeeName;

          return sameId || sameName;
        });

        matchesProject = directMatch || taskMatch;
      }

      return (
        matchesSearch &&
        matchesTeam &&
        matchesRole &&
        matchesProject
      );
    });
  }, [
    employees,
    projects,
    boards,
    loadsManagerEmployees,
    serverSearch,
    currentSearch,
    query,
    team,
    role,
    project,
  ]);

  // ---------------------------------------
  // PAGINATION
  // ---------------------------------------

  const pages = Math.max(
    1,
    Math.ceil(filtered.length / PAGE_SIZE)
  );

  const currentPage = Math.min(page, pages);

  const visible = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const change = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  // ---------------------------------------
  // EMPLOYEE ACTIONS
  // ---------------------------------------

  const handleAdd = () => {
    if (!isAdmin) return;

    setEditing(null);
  };

  const handleOpen = async (employee) => {
    const requestId = ++detailRequestId.current;
    setSelected(employee);

    try {
      const detail = await fetchEmployee(getId(employee));
      if (requestId === detailRequestId.current) {
        setSelected(mergeEmployee(employee, detail));
      }
    } catch (error) {
      if (requestId === detailRequestId.current) {
        setNotice(error.message || "Unable to load employee details.");
      }
    }
  };

  const handleCloseDetails = () => {
    detailRequestId.current += 1;
    setSelected(null);
  };

  const handleEdit = async (employee) => {
    if (!isAdmin && !loadsManagerEmployees) return;

    detailRequestId.current += 1;
    setSelected(null);

    let full = employee;

    try {
      const detail = await fetchEmployee(getId(employee));

      full = mergeEmployee(employee, detail);
    } catch (error) {
      setNotice({ title: "Unable to open employee", message: error.message || "Employee details could not be loaded." });
      return;
    }

    const currentProject = projects.find((project) => full.projectList?.includes(project.projectID));
    setEditing({ ...full, projectId: full.projectId || currentProject?.id || "" });
  };

  const saveTeamEmployeeProfile = async (employee, changes) => {
    if (!loadsManagerEmployees) throw new Error("Reporting manager access is required.");
    const id = getId(employee);
    const response = await fetch(API_BASE_URL + "/v1/employee/" + encodeURIComponent(id), {
      method: "PUT",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(changes),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) throw new Error(result?.message || "Could not update employee details.");
    try {
      const items = await getActiveEmployees();
      setManagerEmployees({ items });
    } catch {
      setManagerEmployees((previous) => ({ ...previous, items: previous?.items?.map((item) =>
        getId(item) === id ? { ...item, firstname: changes.firstname, lastname: changes.lastname,
          name: changes.firstname + " " + changes.lastname, phonenumber: changes.phonenumber } : item) }));
    }
  };

  const handleDeleteRequest = (employee) => {
    if (!isAdmin) return;

    setDeleteError("");
    setDeleting(employee);
  };

  // ---------------------------------------
  // SAVE EMPLOYEE
  // ---------------------------------------

  const handleSave = async (data) => {
    const isEdit = Boolean(getId(editing));
    if (!isAdmin && !(loadsManagerEmployees && isEdit)) return { ok: false, error: "Employee edit access is required." };

    try {
      const result = isAdmin ? await saveEmployee(data) : await saveTeamEmployeeProfile(editing, {
        employee_code: data.employee_code,
        firstname: data.firstname, lastname: data.lastname,
        phonenumber: data.phonenumber, phonenumber2: data.phonenumber2,
        emailaddress: data.emailaddress, teamId: data.teamId, designationId: data.designationId,
        isActive: data.isActive, isAccount: true, isEmployee: true,
        featureAccess: data.featureAccess,
        boardChanges: data.boardChanges,
        projectId: data.projectId && data.projectId !== editing.projectId ? data.projectId : undefined,
      }).then(() => ({ ok: true }));

      if (result?.ok !== true) {
        return {
          ok: false,
          error: result?.error || "Unable to save employee.",
        };
      }

      setEditing(undefined);
      if (data.boardChanges) void refreshProjects();

      setNotice({
        title: isEdit ? "Employee updated" : "Employee added",

        message: `${data.name || "The employee"} has been ${
          isEdit ? "updated" : "added"
        } successfully.`,
      });
      setSearchVersion((value) => value + 1);

      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error.message || "Unable to save employee.",
      };
    }
  };

  // ---------------------------------------
  // DELETE EMPLOYEE
  // ---------------------------------------

  const handleDelete = async () => {
    if (!isAdmin || !deleting || deleteBusy) return;

    setDeleteBusy(true);
    setDeleteError("");

    try {
      const result = await removeEmployee(getId(deleting));

      if (result?.ok !== true) {
        throw new Error(
          result?.error || "Unable to delete employee."
        );
      }

      const deletedName = deleting.name;

      setDeleting(null);
      setSearchVersion((value) => value + 1);

      setNotice({
        title: "Employee deleted",
        message: `${deletedName} has been removed from the directory.`,
      });
    } catch (error) {
      setDeleteError(
        error.message || "Unable to delete employee."
      );
    } finally {
      setDeleteBusy(false);
    }
  };

  // ---------------------------------------
  // UI
  // ---------------------------------------

  if (loading) return <PageSkeleton variant="team" />;

  return (
    <div className="team-page">

      {/* PAGE HEADER */}

      <div className="team-heading">
        <div>
          <h1>Employees Details</h1>

          <p>
            Manage employees, designations, departments,
            project assignments and feature access.
          </p>
        </div>

        {isAdmin && (
          <button
            className="team-btn primary"
            onClick={handleAdd}
          >
            <Plus size={17} />
            Add Employee
          </button>
        )}
      </div>

      {/* MAIN CONTENT */}

      <div className="team-content-card">

        {/* FILTER TOOLBAR */}

        <div className="team-toolbar">
          <div className="team-search">
            <Search size={17} />

            <input
              placeholder="Search employees"
              value={query}
              onChange={(event) =>
                change(setQuery)(event.target.value)
              }
            />
          </div>

          {!loadsManagerEmployees && (
            <Dropdown
              value={team}
              options={teamOptions}
              onChange={change(setTeam)}
            />
          )}

          <Dropdown
            value={role}
            options={roleOptions}
            onChange={change(setRole)}
          />

          <Dropdown
            value={project}
            options={projectOptions}
            onChange={change(setProject)}
          />
        </div>
        {loadsManagerEmployees && projectsError && <p role="alert">{projectsError}</p>}
        {currentSearch?.error && <p role="alert">{currentSearch.error}</p>}

        {/* EMPLOYEE TABLE */}

        <div className="team-table-scroll">
          {searchingEmployees ? (
            <div className="team-search-loader" role="status">
              <span className="team-search-spinner" aria-hidden="true" />
              Searching employees…
            </div>
          ) : <EmployeeTable
            employees={visible}
            projects={projects}
            isAdmin={isAdmin}
            onOpen={handleOpen}
            onEdit={handleEdit}
            onDelete={handleDeleteRequest}
          />}
        </div>

        {/* PAGINATION */}

        <div className="team-footer" hidden={searchingEmployees}>
          <span>
            Showing{" "}
            {filtered.length
              ? (currentPage - 1) * PAGE_SIZE + 1
              : 0}
            –
            {Math.min(
              currentPage * PAGE_SIZE,
              filtered.length
            )}{" "}
            of {filtered.length} employees
          </span>

          <div className="team-pagination">
            <button
              aria-label="Previous page"
              disabled={currentPage === 1}
              onClick={() => setPage(currentPage - 1)}
            >
              <ChevronLeft size={16} />
            </button>

            {Array.from({ length: pages }, (_, index) => (
              <button
                key={index}
                className={
                  currentPage === index + 1 ? "active" : ""
                }
                onClick={() => setPage(index + 1)}
              >
                {index + 1}
              </button>
            ))}

            <button
              aria-label="Next page"
              disabled={currentPage === pages}
              onClick={() => setPage(currentPage + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* EMPLOYEE DETAILS MODAL */}

      {selected && (
        <EmployeeDetailModal
          employee={selected}
          features={features}
          projects={projects}
          boards={boards}
          isAdmin={isAdmin}
          onClose={handleCloseDetails}
          onEdit={handleEdit}
          canEdit={isAdmin || loadsManagerEmployees}
        />
      )}

      {/* ADD / EDIT EMPLOYEE MODAL */}

      {editing !== undefined && (isAdmin || (loadsManagerEmployees && editing)) && (
        <EmployeeFormModal
          key={getId(editing) || "new-employee"}
          employee={editing}
          managerEdit={loadsManagerEmployees}
          accounts={accounts}
          accountsLoading={accountsLoading}
          accountsError={accountsError}
          features={features}
          featuresLoading={!loadsManagerEmployees && featuresLoading}
          featuresError={loadsManagerEmployees ? "" : featuresError}
          boards={projectBoardOptions}
          teamBoards={boards.filter((board) => board.isTeamBoard)}
          projects={projects}
          onClose={() => setEditing(undefined)}
          onSave={handleSave}
        />
      )}

      {/* DELETE CONFIRMATION MODAL */}

      {isAdmin && deleting && (
        <div
          className="team-overlay"
          onMouseDown={() => {
            if (!deleteBusy) setDeleting(null);
          }}
        >
          <div
            className="team-dialog team-confirm"
            onMouseDown={(event) => event.stopPropagation()}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-employee-title"
          >
            <h2 id="delete-employee-title">
              Delete employee?
            </h2>

            <p>
              Remove <strong>{deleting.name}</strong> from the
              employee directory?
            </p>

            {deleteError && (
              <p className="team-error" role="alert">
                {deleteError}
              </p>
            )}

            <div className="team-dialog-actions">
              <button
                className="team-btn secondary"
                disabled={deleteBusy}
                onClick={() => setDeleting(null)}
              >
                Cancel
              </button>

              <button
                className="team-btn danger"
                disabled={deleteBusy}
                onClick={handleDelete}
              >
                {deleteBusy ? "Deleting..." : "Delete employee"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUCCESS POPUP */}

      {notice && (
        <div
          className="team-overlay"
          onMouseDown={() => setNotice(null)}
        >
          <div
            className="team-dialog team-confirm team-success"
            onMouseDown={(event) => event.stopPropagation()}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="employee-notice-title"
          >
            <div className="team-success-icon">
              <CheckCircle2 size={28} />
            </div>

            <h2 id="employee-notice-title">
              {notice.title}
            </h2>

            <p>{notice.message}</p>

            <div className="team-dialog-actions">
              <button
                type="button"
                className="team-btn primary"
                autoFocus
                onClick={() => setNotice(null)}
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
