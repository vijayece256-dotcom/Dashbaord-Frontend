import { MoreVertical } from "lucide-react";

const initials = (name) =>
  (name || "?")
    .split(" ")
    .filter(Boolean)
    .map((x) => x[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

const getId = (item) => item?._id ?? item?.id ?? "";

const getEmployeeCode = (item) =>
  item?.employeeCode ?? item?.empId ?? item?.employee_code ?? "";

export default function EmployeeTable({
  employees,
  projects,
  onOpen,
  onEdit,
  onDelete,
}) {
  const currentProjects = (employee) => {
    const codes = [employee.projectList, employee.productList, employee.projectCode, employee.projectCodes].find(Array.isArray) ?? [];
    const labels = codes.map((code) => typeof code === "string" ? code.trim() : "").filter(Boolean);
    if (labels.length > 5) {
      const remaining = labels.length - 1;
      return (
        <span className="team-project-summary" title={labels.join(", ")}>
          <span className="team-role">{labels[0]}</span>
          <span className="team-project-count" aria-label={`${remaining} more projects`}>+{remaining}</span>
        </span>
      );
    }
    if (labels.length) {
      return (
        <span className="team-project-codes">
          {labels.map((code, index) => <span className="team-role" key={`${code}-${index}`}>{code}</span>)}
        </span>
      );
    }
    return projects.find((project) => String(getId(project)) === String(employee.projectId))?.name ||
      employee.project ||
      "—";
  };

  return (
    <div className="team-table-wrap">
      <table className="team-table">
        <thead>
          <tr>
            <th>Employee</th>
            <th>Emp ID</th>
            <th>Role</th>
            <th>Team</th>
            <th>Current project</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>

        <tbody>
          {employees.map((e) => (
            <tr
              key={getId(e)}
              onClick={() => onOpen(e)}
              tabIndex={0}
              onKeyDown={(ev) => {
                if (ev.key === "Enter") onOpen(e);
              }}
            >
              <td>
                <div className="team-person">
                  <span className="team-avatar">{initials(e.name)}</span>

                  <div>
                    <strong>{e.name}</strong>
                    <small>{e.email || "No email provided"}</small>
                  </div>
                </div>
              </td>

              <td>{getEmployeeCode(e) || "—"}</td>

              <td>
                <span className="team-role">{e.role || "Employee"}</span>
              </td>

              <td>{e.team || "—"}</td>

              <td>{currentProjects(e)}</td>

              <td>
                <span
                  className={`team-status ${
                    e.status === "inactive" ? "inactive" : ""
                  }`}
                >
                  {e.status === "inactive" ? "Inactive" : "Active"}
                </span>
              </td>

              <td>
                <details
                  className="team-actions"
                  onClick={(ev) => ev.stopPropagation()}
                >
                  <summary aria-label={`Actions for ${e.name}`}>
                    <MoreVertical size={18} />
                  </summary>

                  <div>
                    <button onClick={() => onEdit(e)}>Edit</button>
                    <button onClick={() => onDelete(e)}>Delete</button>
                  </div>
                </details>
              </td>
            </tr>
          ))}

          {!employees.length && (
            <tr>
              <td colSpan={7} className="team-empty">
                No employees match your filters.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
