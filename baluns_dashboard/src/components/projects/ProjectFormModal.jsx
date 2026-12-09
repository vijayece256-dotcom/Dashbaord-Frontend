
import { useMemo, useState } from "react";
import { ChevronDown, X, Search } from "lucide-react";
import Modal from "../common/Modal.jsx";
import Dropdown from "../common/Dropdown.jsx";
import DatePicker from "../common/DatePicker.jsx";
import { PROJECT_STATUSES } from "../../data/projectStatus.js";
import "./ProjectFormModal.css";

const EMPTY = {
  name: "",
  client: "",
  owner: "",
  department: "",
  team: "",
  teamId: [],
  teamIds: [],
  startDate: "",
  endDate: "",
  status: "upcoming",
  description: "",
  memberIds: [],
};

export default function ProjectFormModal({
  project = null,
  teams = [],
  employees = [],
  onSave,
  onDelete,
  onClose,
}) {
  const isEdit = Boolean(project);

  const [form, setForm] = useState(() => ({
    ...EMPTY,
    ...(project || {}),
    teamId: Array.isArray(project?.teamIds) && project.teamIds.length
      ? project.teamIds.map(String)
      : Array.isArray(project?.teamId)
      ? project.teamId.map(String)
      : project?.teamId
      ? [String(project.teamId)]
      : [],
    teamIds: Array.isArray(project?.teamIds) && project.teamIds.length
      ? project.teamIds.map(String)
      : Array.isArray(project?.teamId)
      ? project.teamId.map(String)
      : project?.teamId
      ? [String(project.teamId)]
      : [],
    teamNames: Array.isArray(project?.teamNames)
      ? project.teamNames
      : Array.isArray(project?.teams)
      ? project.teams.map((team) => team.teamName ?? team.name ?? "").filter(Boolean)
      : project?.team
      ? String(project.team).split(",").map((name) => name.trim()).filter(Boolean)
      : [],
    memberIds: [...(project?.memberIds || [])],
  }));

  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [employeeOpen, setEmployeeOpen] = useState(false);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const update = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: "" }));
  };

  const toggleEmployee = (id) => {
    setForm((prev) => ({
      ...prev,
      memberIds: prev.memberIds.includes(id)
        ? prev.memberIds.filter((value) => value !== id)
        : [...prev.memberIds, id],
    }));
  };

  const updateTeams = (teamIds) => {
    const teamId = teamIds.map(String);
    setForm((prev) => {
      const selectedTeams = teams.filter((item) =>
        teamIds.includes(String(item._id ?? item.id))
      );
      const teamNames = selectedTeams.map((item) => item.teamName ?? item.name ?? "");
      return {
        ...prev,
        teamId,
        teamIds,
        teamNames,
        team: teamNames.join(", "),
        memberIds: [],
      };
    });
    setErrors((prev) => ({ ...prev, team: "" }));
  };

  
const filteredEmployees = useMemo(() => {
    const search = employeeSearch.trim().toLowerCase();
  
    return employees.filter((employee) => {
      const matchesTeam =
        form.teamIds.length === 0 ||
        form.teamIds.includes(String(employee.teamId)) ||
        form.teamNames?.some((name) =>
          name.trim().toLowerCase() === employee.team?.trim().toLowerCase()
        );
  
      const matchesSearch = [
        employee.name,
        employee.role,
        employee.empId,
        employee.id,
      ]
        .filter(Boolean)
        .some((value) =>
          String(value).toLowerCase().includes(search)
        );
  
      return matchesTeam && matchesSearch;
    });
  }, [employees, form.teamIds, form.teamNames, employeeSearch]);
  

  const selectedEmployees = employees.filter((e) =>
    form.memberIds.includes(e.id)
  );

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;

    const nextErrors = {};

    if (!form.name.trim())
      nextErrors.name = "Project name is required";

    if (!form.owner.trim())
      nextErrors.owner = "Owner is required";

    if (form.teamIds.length === 0)
      nextErrors.team = "Select at least one team";

    if (
      form.startDate &&
      form.endDate &&
      form.endDate < form.startDate
    ) {
      nextErrors.endDate = "Invalid end date";
    }

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length) return;

    const data = {
      ...form,
      teamId: [...form.teamIds],
      name: form.name.trim(),
      owner: form.owner.trim(),
    };

    delete data.teamIds;
    delete data.teamNames;
    delete data.team;

    if (!isEdit) delete data.id;

    setSaving(true);
    try {
      await onSave?.(data);
    } catch (error) {
      setErrors((prev) => ({
        ...prev,
        form: error.message || "Unable to save project.",
      }));
    } finally {
      setSaving(false);
    }
  };

  const confirmRemove = async () => {
    if (saving) return;
    setSaving(true);
    setErrors((prev) => ({ ...prev, form: "" }));
    try {
      await onDelete?.();
    } catch (error) {
      setErrors((prev) => ({
        ...prev,
        form: error.message || "Unable to delete project.",
      }));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEdit ? "Edit project" : "Create project"}
      size="lg"
      onClose={onClose}
    >
      <form className="project-form-compact" onSubmit={submit}>
        <div className="pf-grid">
          <div className="pf-field pf-full">
            <label>Project name *</label>
            <input
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
              placeholder="Enter project name"
            />
            {errors.name && <small>{errors.name}</small>}
          </div>

          <div className="pf-field">
            <label>Client</label>
            <input
              value={form.client}
              onChange={(e) => update("client", e.target.value)}
              placeholder="Client name"
            />
          </div>

          <div className="pf-field">
            <label>Project owner *</label>
            <input
              value={form.owner}
              onChange={(e) => update("owner", e.target.value)}
              placeholder="Owner name"
            />
            {errors.owner && <small>{errors.owner}</small>}
          </div>

          {/* <div className="pf-field">
            <label>Department</label>
            <input
              value={form.department}
              onChange={(e) => update("department", e.target.value)}
              placeholder="Department"
            />
          </div> */}

          <div className="pf-field">
            <label>
              Assigned team *
              <span className="pf-count">{form.teamIds.length} selected</span>
            </label>
            <Dropdown
              compact
              multiple
              selectedAsChips
              className="project-form-dropdown project-team-dropdown"
              value={form.teamIds}
              placeholder="Select team(s)"
              onChange={updateTeams}
              disabled={teams.length === 0}
              options={teams.map((team) => ({
                id: String(team._id ?? team.id),
                title: team.teamName ?? team.name,
              }))}
            />
            {errors.team && <small>{errors.team}</small>}
          </div>

          <div className="pf-field">
            <label>Start date</label>
            <DatePicker
              compact
              className="project-form-date"
              ariaLabel="Project start date"
              placeholder="Select start date"
              value={form.startDate}
              onChange={(value) => update("startDate", value)}
            />
          </div>

          <div className="pf-field">
            <label>Expected end date</label>
            <DatePicker
              compact
              className="project-form-date"
              ariaLabel="Expected project end date"
              placeholder="Select expected end date"
              min={form.startDate || undefined}
              value={form.endDate}
              onChange={(value) => update("endDate", value)}
            />
            {errors.endDate && <small>{errors.endDate}</small>}
          </div>

          <div className="pf-field pf-full pf-employee-field">
            <label>
              Assign employees
              <span className="pf-count">
                {form.memberIds.length} selected
              </span>
            </label>

            <div
              className="pf-employee-control"
              onClick={() => setEmployeeOpen((v) => !v)}
            >
              {selectedEmployees.length ? (
                <div className="pf-chips">
                  {selectedEmployees.map((employee) => (
                    <span className="pf-chip" key={employee.id}>
                      {employee.name} · {employee.role || "Employee"}
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleEmployee(employee.id);
                        }}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <span className="pf-placeholder">
                  Select employees working on this project
                </span>
              )}
              <ChevronDown size={16} className={employeeOpen ? "pf-chevron pf-chevron-open" : "pf-chevron"} aria-hidden="true" />
            </div>

            {employeeOpen && (
              <div className="pf-employee-dropdown">
                <div className="pf-employee-search">
                  <Search size={15} />
                  <input
                    placeholder="Search employees..."
                    value={employeeSearch}
                    onChange={(e) =>
                      setEmployeeSearch(e.target.value)
                    }
                  />
                </div>

                
<div className="pf-employee-options">
  {filteredEmployees.length === 0 ? (
    <p className="pf-no-employees">
      No employees available
    </p>
  ) : (
    filteredEmployees.map((employee) => {
      const selected = form.memberIds.includes(employee.id);

      return (
        <label
          className="pf-employee-option"
          key={employee.id}
        >
          <input
            type="checkbox"
            checked={selected}
            onChange={() => toggleEmployee(employee.id)}
          />

          <div className="pf-employee-avatar">
            {employee.name
              .split(" ")
              .map((name) => name[0])
              .slice(0, 2)
              .join("")
              .toUpperCase()}
          </div>

          <div className="pf-employee-info">
            <strong>{employee.name}</strong>
            <span>{employee.role}</span>
          </div>

        </label>
      );
    })
  )}
</div>


                <button
                  type="button"
                  className="pf-done"
                  onClick={() => setEmployeeOpen(false)}
                >
                  Done
                </button>
              </div>
            )}
          </div>

          <div className="pf-field">
            <label>Status</label>
            <Dropdown
              compact
              className="project-form-dropdown"
              value={form.status}
              onChange={(status) => update("status", status)}
              options={PROJECT_STATUSES.map((status) => ({
                id: status.id,
                title: status.title,
              }))}
            />
          </div>

          <div className="pf-field">
            <label>Description</label>
            <input
              value={form.description}
              onChange={(e) =>
                update("description", e.target.value)
              }
              placeholder="Short description"
            />
          </div>
        </div>

        {errors.form && !confirmDelete && (
          <p className="pf-form-error" role="alert">{errors.form}</p>
        )}

        {confirmDelete && (
          <div className="pf-delete-confirm-overlay">
            <section
              className="pf-delete-confirm-dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="pf-delete-title"
            >
              <h3 id="pf-delete-title">Delete project?</h3>
              <p>
                This will permanently delete <strong>{form.name}</strong>.
                This action cannot be undone.
              </p>
              {errors.form && <p className="pf-form-error" role="alert">{errors.form}</p>}
              <div className="pf-delete-confirm-actions">
                <button
                  type="button"
                  className="pf-cancel"
                  onClick={() => setConfirmDelete(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="pf-delete-confirm-button"
                  onClick={confirmRemove}
                  disabled={saving}
                >
                  {saving ? "Deleting..." : "Delete project"}
                </button>
              </div>
            </section>
          </div>
        )}

        <div className="pf-actions">
          {isEdit && !confirmDelete && (
            <button
              type="button"
              className="pf-delete"
              onClick={() => setConfirmDelete(true)}
              disabled={saving}
            >
              Delete
            </button>
          )}
          <div className="pf-action-right">
            <button
              type="button"
              className="pf-cancel"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="pf-submit" disabled={saving}>
              {saving ? "Saving..." : isEdit ? "Save changes" : "Create project"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
