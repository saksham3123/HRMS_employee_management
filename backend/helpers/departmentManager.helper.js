// Department managers: an employee's manager is their department's manager
// (departments.manager_employee_id). It replaces reporting managers
// (employee_reporting, kept only as history).
//
// A department manager only counts while they are an active user with the
// manager role (the role that can approve team leave). Otherwise the
// department is treated as having no manager, and HR alone decides leave.
// Nobody is their own manager: a manager's own leave skips the manager step.

// Prisma filter on users: someone who can act as a department manager.
export const ACTING_MANAGER = {
    is_active: true,
    user_roles: { some: { roles: { name: "manager" } } },
};

// Prisma filter on employees: the people this user manages (members of the
// departments they manage, not counting themself).
export const managedBy = (managerUserId) => ({
    departments: { manager: { user_id: managerUserId, users: ACTING_MANAGER } },
    NOT: { user_id: managerUserId },
});

// Select on employees: enough to work out who their manager is.
export const departmentManagerSelect = {
    user_id: true,
    departments: {
        select: {
            manager: {
                select: {
                    id: true,
                    users: {
                        select: {
                            id: true,
                            name: true,
                            email: true,
                            is_active: true,
                            user_roles: { select: { roles: { select: { name: true } } } },
                        },
                    },
                },
            },
        },
    },
};

// The manager's user ({ id, name, email }) for an employee selected with
// departmentManagerSelect, or null when there's no one to decide.
export const managerOf = (employee) => {
    const user = employee?.departments?.manager?.users;
    if (!user || !user.is_active || user.id === employee.user_id) return null;
    if (!user.user_roles.some((userRole) => userRole.roles.name === "manager")) return null;
    return { id: user.id, name: user.name, email: user.email };
};

// Overall status from the two decisions: one rejection rejects; it's
// approved only when neither step is still waiting.
const DONE = ["approved", "not_required"];
export const overallStatus = (hrStatus, managerStatus) => {
    if (hrStatus === "rejected" || managerStatus === "rejected") return "rejected";
    if (DONE.includes(hrStatus) && DONE.includes(managerStatus)) return "approved";
    return "pending";
};

// After a change that can leave people without a manager (department
// manager changed or removed, employee moved, manager deactivated or no
// longer a manager): pending requests whose manager step now has nobody to
// decide it stop waiting for it (not_required). If HR already approved,
// that approves the request. Requests that still have a manager are left
// for that (possibly new) manager. tx is a transaction client.
// Returns the ids of requests that this decided, so the caller can email
// the employees once the transaction is committed.
export const settleManagerSteps = async (tx, employeeIds) => {
    if (employeeIds.length === 0) return [];

    const waiting = await tx.leave_requests.findMany({
        where: { employee_id: { in: employeeIds }, status: "pending", manager_status: "pending" },
        select: { id: true, hr_status: true, employees: { select: departmentManagerSelect } },
    });

    const decided = [];
    for (const request of waiting) {
        if (managerOf(request.employees)) continue;

        const status = overallStatus(request.hr_status, "not_required");
        await tx.leave_requests.update({
            where: { id: request.id },
            data: { manager_status: "not_required", status, updated_at: new Date() },
        });
        if (status !== "pending") decided.push(request.id);
    }

    return decided;
};

// Employees in the departments this employee manages (for settleManagerSteps
// when the manager themself changes).
export const membersOfDepartmentsManagedBy = async (tx, managerEmployeeId) => {
    const members = await tx.employees.findMany({
        where: { departments: { manager_employee_id: managerEmployeeId } },
        select: { id: true },
    });
    return members.map((member) => member.id);
};
