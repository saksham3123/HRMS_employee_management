import { notifyLeaveDecided } from "../helpers/notify.helper.js";
import { ACTING_MANAGER, settleManagerSteps } from "../helpers/departmentManager.helper.js";

// Prisma error codes
// P2002 -> unique constraint failed (duplicate name)
// P2025 -> record to update/delete not found

const isValidId = (id) => /^[1-9]\d*$/.test(id);

// Converts Prisma's `_count` into the same `employee_count` field
// the frontend already receives from the old SQL query.
const withEmployeeCount = ({ _count, manager, ...department }) => ({
    ...department,
    employee_count: _count.employees,
    // The department's manager (every member's manager for leave), or null.
    manager: manager
        ? { employee_id: manager.id, name: manager.users?.name ?? null, email: manager.users?.email ?? null }
        : null,
});

const departmentInclude = {
    _count: { select: { employees: true } },
    manager: { select: { id: true, users: { select: { name: true, email: true } } } },
};

// manager_employee_id from the request body. Returns { value } (undefined =
// not sent, null = no manager) or { error }. Only an active user with the
// manager role in this company can manage a department, since only they
// can approve team leave.
const parseManager = async (db, value) => {
    if (value === undefined) return { value: undefined };
    if (value === null || value === "") return { value: null };

    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) {
        return { error: "Invalid manager" };
    }

    const manager = await db.employees.findFirst({
        where: { id, users: ACTING_MANAGER },
        select: { id: true },
    });
    if (!manager) {
        return { error: "Choose an active employee with the Manager role" };
    }

    return { value: id };
};

// GET /api/departments/manager-options
// People who can be picked as a department manager.
export const getManagerOptions = async (req, res) => {
    try {
        const employees = await req.db.employees.findMany({
            where: { users: ACTING_MANAGER },
            select: {
                id: true,
                users: { select: { name: true, email: true } },
                departments: { select: { name: true } },
            },
            orderBy: { users: { name: "asc" } },
        });

        return res.status(200).json({
            managers: employees.map((employee) => ({
                employee_id: employee.id,
                name: employee.users.name,
                email: employee.users.email,
                department_name: employee.departments?.name ?? null,
            })),
        });
    } catch (error) {
        console.error("Get manager options error:", error);

        return res.status(500).json({
            message: "Failed to load managers",
        });
    }
};

const validateDescription = (description) =>
    description === undefined ||
    description === null ||
    typeof description === "string";

const normalizeDescription = (description) =>
    typeof description === "string" && description.trim()
        ? description.trim()
        : null;

// get all departments

export const getDepartments = async (req, res) => {
    try {
        const departments = await req.db.departments.findMany({
            orderBy: { name: "asc" },
            include: departmentInclude,
        });

        const result = departments.map(withEmployeeCount);

        return res.status(200).json({
            count: result.length,
            departments: result,
        });
    } catch (error) {
        console.error("Get departments error:", error);

        return res.status(500).json({
            message: "Failed to retrieve departments",
        });
    }
};

// get department by id

export const getDepartmentById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                message: "Invalid department ID",
            });
        }

        const department = await req.db.departments.findUnique({
            where: { id: Number(id) },
            include: departmentInclude,
        });

        if (!department) {
            return res.status(404).json({
                message: "Department not found",
            });
        }

        return res.status(200).json({
            departments: withEmployeeCount(department),
        });
    } catch (error) {
        console.error("Get department error:", error);

        return res.status(500).json({
            message: "Failed to retrieve department",
        });
    }
};

// create department

export const createDepartment = async (req, res) => {
    try {
        const { name, description } = req.body;

        if (typeof name !== "string" || !name.trim()) {
            return res.status(400).json({
                message: "Department name is required",
            });
        }

        if (!validateDescription(description)) {
            return res.status(400).json({
                message: "Description must be a string",
            });
        }

        // Optional: the manager can be chosen now or later.
        const manager = await parseManager(req.db, req.body.manager_employee_id);
        if (manager.error) {
            return res.status(400).json({ message: manager.error });
        }

        const department = await req.db.departments.create({
            data: {
                name: name.trim(),
                description: normalizeDescription(description),
                manager_employee_id: manager.value ?? null,
            },
            include: departmentInclude,
        });

        return res.status(201).json({
            message: "Department created successfully",
            department: withEmployeeCount(department),
        });
    } catch (error) {
        if (error.code === "P2002") {
            return res.status(409).json({
                message: "A department with this name already exists",
            });
        }

        console.error("Create department error:", error);

        return res.status(500).json({
            message: "Failed to create department",
        });
    }
};

// update department

export const updateDepartment = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, description } = req.body;

        if (!isValidId(id)) {
            return res.status(400).json({
                message: "Invalid department ID",
            });
        }

        if (typeof name !== "string" || !name.trim()) {
            return res.status(400).json({
                message: "Department name is required",
            });
        }

        if (!validateDescription(description)) {
            return res.status(400).json({
                message: "Description must be a string",
            });
        }

        // Left out = keep the current manager; null = no manager.
        const manager = await parseManager(req.db, req.body.manager_employee_id);
        if (manager.error) {
            return res.status(400).json({ message: manager.error });
        }

        const { department, settled } = await req.db.$transaction(async (tx) => {
            const department = await tx.departments.update({
                where: { id: Number(id) },
                data: {
                    name: name.trim(),
                    description: normalizeDescription(description),
                    ...(manager.value !== undefined && { manager_employee_id: manager.value }),
                },
                include: departmentInclude,
            });

            // A new manager takes over requests already waiting. With no
            // manager, they stop waiting for a manager decision.
            let settled = [];
            if (manager.value !== undefined) {
                const members = await tx.employees.findMany({
                    where: { department_id: department.id },
                    select: { id: true },
                });
                settled = await settleManagerSteps(tx, members.map((member) => member.id));
            }

            return { department, settled };
        });

        settled.forEach((requestId) => notifyLeaveDecided(req.user.organizationId, requestId));

        return res.status(200).json({
            message: "Department updated successfully",
            department: withEmployeeCount(department),
        });
    } catch (error) {
        if (error.code === "P2025") {
            return res.status(404).json({
                message: "Department not found",
            });
        }

        if (error.code === "P2002") {
            return res.status(409).json({
                message: "A department with this name already exists",
            });
        }

        console.error("Update department error:", error);

        return res.status(500).json({
            message: "Failed to update department",
        });
    }
};

// delete a department

export const deleteDepartment = async (req, res) => {
    try {
        const { id } = req.params;

        if (!isValidId(id)) {
            return res.status(400).json({
                message: "Invalid department ID",
            });
        }

        const department = await req.db.departments.findUnique({
            where: { id: Number(id) },
            select: { id: true, name: true },
        });

        if (!department) {
            return res.status(404).json({
                message: "Department not found",
            });
        }

        // Deletes only when no employee is assigned, in a single query,
        // so an employee assigned in between can't be silently unlinked.
        const { count } = await req.db.departments.deleteMany({
            where: {
                id: Number(id),
                employees: { none: {} },
            },
        });

        if (count === 0) {
            return res.status(409).json({
                message:
                    "Cannot delete a department that has employees assigned to it",
            });
        }

        return res.status(200).json({
            message: "Department deleted successfully",
            department,
        });
    } catch (error) {
        console.error("Delete department error:", error);

        return res.status(500).json({
            message: "Failed to delete department",
        });
    }
};