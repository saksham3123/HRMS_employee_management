import { departmentManagerSelect, managedBy, managerOf } from "../helpers/departmentManager.helper.js";

// Who manages whom. An employee's manager is their department's manager
// (Departments page); the old reporting managers (employee_reporting) are
// kept only as history and are no longer read or written here.
// All IDs in this file are employees.id (NOT users.id), except
// getManagerTeam, which finds the manager from the logged-in user.

const isValidId = (id) => Number.isInteger(Number(id)) && Number(id) > 0;

// View an employee's manager.
// The route requires both employee-record and user-list permissions for this lookup.
// Also used by GET /api/users/me/manager (employeeId comes from req.employee.id).
export const getReportingManager = async (req, res) => {
  const employeeId = Number(req.params.employeeId);

  if (!isValidId(employeeId)) {
    return res.status(400).json({
      message: "Invalid employee ID.",
    });
  }

  try {
    const employee = await req.db.employees.findUnique({
      where: { id: employeeId },
      select: {
        id: true,
        employee_number: true,
        ...departmentManagerSelect,
        departments: {
          select: {
            ...departmentManagerSelect.departments.select,
            manager: {
              select: {
                ...departmentManagerSelect.departments.select.manager.select,
                employee_number: true,
                departments: { select: { name: true } },
                designations: { select: { title: true } },
              },
            },
          },
        },
      },
    });

    if (!employee) {
      return res.status(404).json({
        message: "Employee not found.",
      });
    }

    // Only someone who can actually decide counts (active, manager role, not them).
    const manager = managerOf(employee) ? employee.departments.manager : null;

    // Same flat shape as before (nulls when no manager), so callers don't change.
    return res.status(200).json({
      reporting: {
        employee_id: employee.id,
        employee_number: employee.employee_number,
        manager_employee_id: manager?.id ?? null,
        manager_employee_number: manager?.employee_number ?? null,
        manager_name: manager?.users?.name ?? null,
        manager_email: manager?.users?.email ?? null,
        manager_department: manager?.departments?.name ?? null,
        manager_designation: manager?.designations?.title ?? null,
      },
    });
  } catch (error) {
    console.error("Get reporting manager error:", error);

    return res.status(500).json({
      message: "Failed to fetch reporting manager.",
    });
  }
};

// The logged-in manager's team: everyone in the departments they manage.
export const getManagerTeam = async (req, res) => {
  if (req.user?.role !== "manager") {
    return res.status(403).json({
      message: "Only managers can view a team.",
    });
  }

  try {
    const members = await req.db.employees.findMany({
      where: {
        users: { isNot: null },
        ...managedBy(req.user.userId),
      },
      select: {
        id: true,
        employee_number: true,
        phone: true,
        joining_date: true,
        employment_status: true,
        users: { select: { id: true, name: true, email: true } },
        departments: { select: { name: true } },
        designations: { select: { title: true } },
      },
      orderBy: [{ departments: { name: "asc" } }, { users: { name: "asc" } }],
    });

    const team = members.map((employee) => ({
      employee_id: employee.id,
      employee_number: employee.employee_number,
      phone: employee.phone,
      joining_date: employee.joining_date,
      employment_status: employee.employment_status,
      user_id: employee.users?.id ?? null,
      name: employee.users?.name ?? null,
      email: employee.users?.email ?? null,
      department_name: employee.departments?.name ?? null,
      designation_title: employee.designations?.title ?? null,
    }));

    return res.status(200).json({
      count: team.length,
      team,
    });
  } catch (error) {
    console.error("Get manager team error:", error);

    return res.status(500).json({
      message: "Failed to fetch your team.",
    });
  }
};
