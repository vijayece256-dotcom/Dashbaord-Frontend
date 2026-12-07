export const EMPLOYEE_DETAILS_FEATURE = "Employee Details";

export function featureDisplayName(name, code) {
  const isEmployeeDetails = [name, code].some((value) => {
    const key = String(value ?? "").trim().toLowerCase().replace(/[\s_-]/g, "");
    return key === "team" || key === "employeedetails";
  });
  return isEmployeeDetails ? EMPLOYEE_DETAILS_FEATURE : name;
}
