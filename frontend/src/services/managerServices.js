import { apiRequest } from "./api";

// Managers are set per department (departmentServices.js); an employee's
// manager is their department's manager.
const managerService = {
  getEmployeeManager: (employeeId) =>
    apiRequest(`/admin/employees/${employeeId}/manager`),

  getMyManager: () => apiRequest("/users/me/manager"),

  // Everyone in the departments the logged-in manager manages.
  getMyTeam: () => apiRequest("/manager/team"),
};

export default managerService;
