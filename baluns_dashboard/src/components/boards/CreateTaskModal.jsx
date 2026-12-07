
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Check, ChevronDown } from "lucide-react";

import { useProjects } from "../../context/ProjectsContext.jsx";
import { useEmployees } from "../../context/EmployeesContext.jsx";
import { useBoards } from "../../context/BoardsContext.jsx";
import { generateDummyEmployees } from "../../data/dummyEmployees.js";

import Modal from "../common/Modal.jsx";
import Input from "../common/Input.jsx";
import Button from "../common/Button.jsx";
import Dropdown from "../common/Dropdown.jsx";
import DatePicker from "../common/DatePicker.jsx";

import "./CreateTaskModal.css";

const PRIORITY_OPTIONS = [
  { id: "low", title: "Low", color: "#22a06b" },
  { id: "medium", title: "Medium", color: "#e6a23c" },
  { id: "high", title: "High", color: "#e5484d" },
];

export default function CreateTaskModal({
  onCreate,
  onClose,
  boardId,
}) {
  const { projects = [], refreshProjects, loading: projectsLoading, error: projectsError } = useProjects();
  const { boards = [] } = useBoards();
  const { employees: accountEmployees, getActiveEmployees } = useEmployees();
  const serverBoard = boards.some((board) => board.id === boardId && board.isTeamBoard);

  useEffect(() => {
    if (serverBoard) void refreshProjects();
  }, [serverBoard, refreshProjects]);

  const [form, setForm] = useState({
    title: "",
    description: "",
    projectId: "",
    priority: "medium",
    assignee: "",
    employeeId: "",
    dueDate: "",
  });

  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [employeeOpen, setEmployeeOpen] = useState(false);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [loadedEmployees, setLoadedEmployees] = useState(null);
  const [employeesLoading, setEmployeesLoading] = useState(false);
  const [employeesError, setEmployeesError] = useState("");
  const employeeRequest = useRef(null);

  useEffect(() => () => employeeRequest.current?.abort(), []);

  const set = (key) => (event) => {
    setForm((previous) => ({
      ...previous,
      [key]: event.target.value,
    }));
    setError("");
  };

  const setDropdown = (key) => (value) => {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
    setError("");
  };

  // Projects belonging to the current board
  const currentProjects = useMemo(() => {
    if (!boardId) return projects;
  
    const currentBoard = boards.find(
      (board) => String(board.id) === String(boardId)
    );
  
    if (!currentBoard) return [];
  
    const normalize = (value) =>
      String(value ?? "").trim().toLowerCase();
  
    return projects.filter((project) => {
      const idOf = (value) =>
        value && typeof value === "object"
          ? value._id ?? value.id ?? value.teamId
          : value;
      const projectTeamIds = [
        project.boardId,
        project.teamId,
        ...(Array.isArray(project.teamIds) ? project.teamIds : []),
        project.assignedTeamId,
      ].flat().map(idOf).filter(Boolean);
      const projectTeamNames = [
        project.assignedTeam,
        project.teamName,
        ...(Array.isArray(project.teamNames) ? project.teamNames : []),
        ...(Array.isArray(project.teams) ? project.teams : []),
        ...(typeof project.team === "string" ? project.team.split(",") : [project.team]),
      ].flat().filter(Boolean).map((value) =>
        typeof value === "object" ? value.teamName ?? value.name ?? "" : value
      );

      return projectTeamIds.some((id) => normalize(id) === normalize(boardId)) ||
        projectTeamNames.some((name) => normalize(name) === normalize(currentBoard.name));
    });
  }, [projects, boards, boardId]);

  const projectOptions = useMemo(() => {
    return [
      {
        id: "",
        title: "Select project",
        color: "#a5a0a5",
      },
      ...currentProjects.map((project) => ({
        id: String(project.id),
        title: project.name,
        color: "#82143c",
      })),
    ];
  }, [currentProjects]);

  // Generate dummy employees
  const employees = useMemo(() => {
    return serverBoard
      ? (loadedEmployees ?? accountEmployees).filter((employee) => employee.isActive !== false)
      : generateDummyEmployees(boards);
  }, [loadedEmployees, accountEmployees, boards, serverBoard]);

  // Show employees from the selected board/team
  const availableEmployees = useMemo(() => {
    if (!boardId) return employees;

    return employees.filter(
      (employee) =>
        String(employee.teamId) === String(boardId)
    );
  }, [employees, boardId]);

  const toggleEmployees = async () => {
    setEmployeeOpen(!employeeOpen);
    if (employeeOpen || !serverBoard || availableEmployees.length || employeeRequest.current) return;

    const controller = new AbortController();
    employeeRequest.current = controller;
    setEmployeesLoading(true);
    setEmployeesError("");
    try {
      const activeEmployees = await getActiveEmployees(controller.signal);
      if (!controller.signal.aborted) setLoadedEmployees(activeEmployees);
    } catch (error) {
      if (!controller.signal.aborted) setEmployeesError(error.message || "Unable to load employees.");
    } finally {
      if (!controller.signal.aborted) setEmployeesLoading(false);
      if (employeeRequest.current === controller) employeeRequest.current = null;
    }
  };

  // Search employees by name, role or ID
  const filteredEmployees = useMemo(() => {
    const search = employeeSearch.trim().toLowerCase();

    if (!search) return availableEmployees;

    return availableEmployees.filter((employee) => {
      const text = [
        employee.name,
        employee.role,
        employee.empId ?? employee.employee_code,
      ]
        .join(" ")
        .toLowerCase();

      return text.includes(search);
    });
  }, [availableEmployees, employeeSearch]);

  const selectedEmployee = employees.find(
    (employee) => serverBoard ? employee.id === form.employeeId : employee.name === form.assignee
  );

  const selectEmployee = (employee) => {
    setForm((previous) => ({
      ...previous,
      assignee: employee.name,
      employeeId: serverBoard ? employee.id : "",
    }));

    setEmployeeOpen(false);
    setEmployeeSearch("");
    setError("");
  };

  const getInitials = (name) =>
    name
      .split(" ")
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();

  const submit = async () => {
    if (submitting) return;
    if (!form.title.trim()) {
      setError("Enter a task title.");
      return;
    }

    if (!form.projectId) {
      setError("Please select a project.");
      return;
    }

    const selectedProject = currentProjects.find(
      (project) =>
        String(project.id) === String(form.projectId)
    );

    if (!selectedProject) {
      setError("Please select a valid project.");
      return;
    }

    setError("");
    setSubmitting(true);
    try {
      await onCreate({
        ...form,
        title: form.title.trim(),
        assignee: form.assignee.trim(),
        projectId: selectedProject.id,
        project: selectedProject.name,
      });
    } catch (error) {
      setError(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="Create task"
      size="md"
      onClose={onClose}
    >
      <div className="create-task-form">
        <div className="form-stack">
          <Input
            label="Title"
            placeholder="e.g. Create a Task.."
            value={form.title}
            autoFocus
            error={
              error && !form.title.trim() ? error : ""
            }
            onChange={set("title")}
          />

          <Input
            as="textarea"
            label="Description"
            placeholder="Optional details"
            value={form.description}
            onChange={set("description")}
          />

          {/* PROJECT */}
          <div className="create-task-field">
            <label className="create-task-label">
              Project
            </label>

            <Dropdown
              value={form.projectId}
              options={projectOptions}
              onChange={setDropdown("projectId")}
            />

            {error &&
              form.title.trim() &&
              !form.projectId && (
                <span className="create-task-error">
                  {error}
                </span>
              )}

            {serverBoard && projectsLoading && <span role="status">Loading projects…</span>}
            {serverBoard && projectsError && <span className="create-task-error" role="alert">{projectsError}</span>}
            {currentProjects.length === 0 && (!serverBoard || (!projectsLoading && !projectsError)) && (
              <span className="create-task-error">
                No projects available for this team.
              </span>
            )}
          </div>

          {/* PRIORITY AND DUE DATE */}
          <div className="form-row create-task-row">
            <div className="create-task-field">
              <label className="create-task-label">
                Priority
              </label>

              <Dropdown
                value={form.priority}
                options={PRIORITY_OPTIONS}
                onChange={setDropdown("priority")}
              />
            </div>

            <div className="create-task-date">
              <DatePicker
                label="Due date"
                value={form.dueDate}
                onChange={setDropdown("dueDate")}
              />
            </div>
          </div>

          {/* ASSIGNEE */}
          <div className="create-task-field ct-assignee-field">
            <label className="create-task-label">
              Assignee
            </label>

            <button
              type="button"
              className={`ct-assignee-trigger ${
                employeeOpen ? "is-open" : ""
              }`}
              aria-expanded={employeeOpen}
              onClick={toggleEmployees}
            >
              {selectedEmployee ? (
                <div className="ct-selected-employee">
                  <span className="ct-employee-avatar">
                    {getInitials(selectedEmployee.name)}
                  </span>

                  <span className="ct-employee-info">
                    <strong>{selectedEmployee.name}</strong>
                    <small>{selectedEmployee.role}</small>
                  </span>
                </div>
              ) : (
                <span className="ct-placeholder">
                  Select employee
                </span>
              )}

              <ChevronDown size={17} />
            </button>

            {employeeOpen && (
              <div className="ct-employee-dropdown">
                <div className="ct-employee-search">
                  <Search size={15} />

                  <input
                    type="text"
                    placeholder="Search name, role or ID..."
                    value={employeeSearch}
                    onChange={(event) =>
                      setEmployeeSearch(event.target.value)
                    }
                    autoFocus
                  />
                </div>

                <div className="ct-employee-list">
                  {employeesLoading ? (
                    <p className="ct-no-employees" role="status">Loading employees…</p>
                  ) : employeesError ? (
                    <p className="ct-no-employees" role="alert">{employeesError}</p>
                  ) : filteredEmployees.length === 0 ? (
                    <p className="ct-no-employees">
                      No employees found
                    </p>
                  ) : (
                    filteredEmployees.map((employee) => (
                      <button
                        type="button"
                        key={employee.id}
                        className={`ct-employee-option ${
                          form.assignee === employee.name
                            ? "is-selected"
                            : ""
                        }`}
                        onClick={() => selectEmployee(employee)}
                      >
                        <span className="ct-employee-avatar">
                          {getInitials(employee.name)}
                        </span>

                        <span className="ct-employee-info">
                          <strong>{employee.name}</strong>
                          <small>{employee.role}</small>
                        </span>

                        <span className="ct-employee-id">
                          {employee.empId}
                        </span>

                        {form.assignee === employee.name && (
                          <Check size={15} />
                        )}
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {error && form.title.trim() && form.projectId && <p role="alert" className="create-task-error">{error}</p>}
        <div className="modal-actions">
          <Button
            variant="secondary"
            onClick={onClose}
          >
            Cancel
          </Button>

          <Button onClick={submit} disabled={submitting}>
            {submitting ? "Creating…" : "Create task"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
