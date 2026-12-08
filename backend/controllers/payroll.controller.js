const componentTypes = new Set(["earning", "deduction"]);

function parseEmployeeId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function parseEffectiveFrom(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-01$/.test(value)) {
    return null; // Require the first day of a month
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return date.toISOString().slice(0, 10) === value ? date : null;
}

export const getPayrollComponents = async (req, res) => {
  try {
    const components = await req.db.payroll_components.findMany({
      where: { organization_id: req.user.organizationId },
      orderBy: { name: "asc" },
    });

    return res.status(200).json({ components });
  } catch (error) {
    console.error("Get payroll components failed:", error);
    return res.status(500).json({ message: "Could not load pay components." });
  }
};

export const createPayrollComponent = async (req, res) => {
  const name = String(req.body.name ?? "").trim();
  const componentType = req.body.componentType;
  const isRecurring = req.body.isRecurring ?? true;

  if (
    !name ||
    name.length > 100 ||
    !componentTypes.has(componentType) ||
    typeof isRecurring !== "boolean"
  ) {
    return res.status(400).json({ message: "Invalid pay component details." });
  }

  try {
    const component = await req.db.payroll_components.create({
      data: {
        organization_id: req.user.organizationId,
        name,
        component_type: componentType,
        is_recurring: isRecurring,
      },
    });

    return res.status(201).json({ component });
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        message: "A component with that name already exists.",
      });
    }

    console.error("Create payroll component failed:", error);
    return res.status(500).json({ message: "Could not create pay component." });
  }
};

export const getEmployeeSalaryComponents = async (req, res) => {
  const employeeId = parseEmployeeId(req.params.employeeId);

  if (!employeeId) {
    return res.status(400).json({ message: "Invalid employee ID." });
  }

  try {
    const assignments = await req.db.employee_salary_components.findMany({
      where: {
        organization_id: req.user.organizationId,
        employee_id: employeeId,
      },
      include: { component: true },
      orderBy: [{ effective_from: "desc" }, { component_id: "asc" }],
    });

    return res.status(200).json({ assignments });
  } catch (error) {
    console.error("Get employee pay scale failed:", error);
    return res.status(500).json({ message: "Could not load employee pay scale." });
  }
};

export const replaceEmployeeSalaryComponents = async (req, res) => {
  const employeeId = parseEmployeeId(req.params.employeeId);
  const effectiveFrom = parseEffectiveFrom(req.body?.effectiveFrom);
  const input = req.body?.components;

  if (!employeeId || !effectiveFrom || !Array.isArray(input) || input.length === 0) {
    return res.status(400).json({
      message:
        "Provide an employee ID, an effective date on the first of a month, and at least one component.",
    });
  }

  const seenComponentIds = new Set();
  const components = [];

  for (const row of input) {
    const componentId = Number(row.componentId);
    const amount = Number(row.amount);

    if (
      !Number.isSafeInteger(componentId) ||
      componentId <= 0 ||
      !Number.isFinite(amount) ||
      amount < 0 ||
      amount > 9999999999.99 ||
      seenComponentIds.has(componentId)
    ) {
      return res.status(400).json({
        message: "Each component needs a unique ID and a non-negative amount.",
      });
    }

    seenComponentIds.add(componentId);
    components.push({ componentId, amount: amount.toFixed(2) });
  }

  const organizationId = req.user.organizationId;
  const previousDay = new Date(
    Date.UTC(effectiveFrom.getUTCFullYear(), effectiveFrom.getUTCMonth(), 0)
  );

  try {
    const employee = await req.db.employees.findFirst({
      where: { id: employeeId, organization_id: organizationId },
      select: { id: true },
    });

    if (!employee) {
      return res.status(404).json({ message: "Employee not found." });
    }

    const componentIds = components.map((row) => row.componentId);
    const validComponents = await req.db.payroll_components.findMany({
      where: {
        id: { in: componentIds },
        organization_id: organizationId,
        is_active: true,
      },
      select: { id: true, is_recurring: true },
    });

    if (
      validComponents.length !== components.length ||
      validComponents.some((component) => !component.is_recurring)
    ) {
      return res.status(400).json({
        message: "Salary scales can only use active, recurring components.",
      });
    }

    const effectiveYear = effectiveFrom.getUTCFullYear();
    const effectiveMonth = effectiveFrom.getUTCMonth() + 1;
    const existingRun = await req.db.payroll_runs.findFirst({
      where: {
        organization_id: organizationId,
        year: effectiveYear,
        month: effectiveMonth,
      },
      select: { id: true, status: true },
    });

    if (existingRun) {
      return res.status(409).json({
        message: `Delete the ${existingRun.status} payroll run for this month before changing its salary scale.`,
      });
    }

    const futureAssignments =
      await req.db.employee_salary_components.findFirst({
        where: {
          organization_id: organizationId,
          employee_id: employeeId,
          effective_from: { gt: effectiveFrom },
        },
        select: { id: true },
      });

    if (futureAssignments) {
      return res.status(409).json({
        message:
          "A later salary assignment already exists. Choose an earlier effective date or use the scheduled date.",
      });
    }

    const assignments = await req.db.$transaction(async (tx) => {
      await tx.employee_salary_components.deleteMany({
        where: {
          organization_id: organizationId,
          employee_id: employeeId,
          effective_from: effectiveFrom,
        },
      });

      await tx.employee_salary_components.updateMany({
        where: {
          organization_id: organizationId,
          employee_id: employeeId,
          effective_from: { lt: effectiveFrom },
          OR: [
            { effective_to: null },
            { effective_to: { gte: effectiveFrom } },
          ],
        },
        data: { effective_to: previousDay },
      });

      await tx.employee_salary_components.createMany({
        data: components.map((row) => ({
          organization_id: organizationId,
          employee_id: employeeId,
          component_id: row.componentId,
          amount: row.amount,
          effective_from: effectiveFrom,
        })),
      });

      return tx.employee_salary_components.findMany({
        where: {
          organization_id: organizationId,
          employee_id: employeeId,
          effective_from: effectiveFrom,
        },
        include: { component: true },
        orderBy: { component_id: "asc" },
      });
    });

    return res.status(201).json({ assignments });
  } catch (error) {
    console.error("Save employee pay scale failed:", error);
    return res.status(500).json({ message: "Could not save employee pay scale." });
  }
};



export const createMonthlyPayrollRun = async (req, res) => {
  const month = Number(req.params.month);
  const year = Number(req.params.year);

  if (
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12 ||
    !Number.isInteger(year) ||
    year < 2000 ||
    year > 2100
  ) {
    return res.status(400).json({ message: "Invalid payroll month or year." });
  }

  const organizationId = req.user.organizationId;
  const periodStart = new Date(Date.UTC(year, month - 1, 1));

  try {
    const [employees, assignments, adjustments] = await Promise.all([
      req.db.employees.findMany({
        where: {
          organization_id: organizationId,
          employment_status: "active",
        },
        select: {
          id: true,
          employee_number: true,
          users: { select: { name: true } },
        },
        orderBy: { employee_number: "asc" },
      }),

      req.db.employee_salary_components.findMany({
        where: {
          organization_id: organizationId,
          effective_from: { lte: periodStart },
          OR: [
            { effective_to: null },
            { effective_to: { gte: periodStart } },
          ],
        },
        include: { component: true },
      }),

      req.db.payroll_adjustments.findMany({
        where: { organization_id: organizationId, month, year },
        include: { component: true },
      }),
    ]);

    const activeEmployeeIds = new Set(employees.map((employee) => employee.id));

    if (employees.length === 0) {
      return res.status(400).json({
        message: "There are no active employees to include in this payroll run.",
      });
    }

    const missingPayScale = employees.filter(
      (employee) =>
        !assignments.some((assignment) => assignment.employee_id === employee.id)
    );

    if (missingPayScale.length > 0) {
      return res.status(400).json({
        message: "Assign a salary scale to every active employee before running payroll.",
        employees: missingPayScale.map((employee) => ({
          id: employee.id,
          employeeNumber: employee.employee_number,
          name: employee.users?.name ?? null,
        })),
      });
    }

    const componentsByEmployee = new Map(
      employees.map((employee) => [employee.id, []])
    );

    for (const assignment of assignments) {
      if (!activeEmployeeIds.has(assignment.employee_id)) continue;

      componentsByEmployee.get(assignment.employee_id).push({
        componentId: assignment.component_id,
        name: assignment.component.name,
        type: assignment.component.component_type,
        amount: assignment.amount,
      });
    }

    for (const adjustment of adjustments) {
      if (!activeEmployeeIds.has(adjustment.employee_id)) continue;

      componentsByEmployee.get(adjustment.employee_id).push({
        componentId: adjustment.component_id,
        name: adjustment.component.name,
        type: adjustment.component.component_type,
        amount: adjustment.amount,
      });
    }

    const items = employees.map((employee) => {
      const componentRows = componentsByEmployee.get(employee.id);

      if (componentRows.some((row) => !["earning", "deduction"].includes(row.type))) {
        throw new Error(`Invalid component type for employee ${employee.id}`);
      }

      // Sum in cents to avoid floating-point money errors.
      let grossCents = 0;
      let deductionCents = 0;

      const savedComponents = componentRows.map((row) => {
        const cents = Math.round(Number(row.amount) * 100);

        if (row.type === "earning") grossCents += cents;
        else deductionCents += cents;

        return {
          component_id: row.componentId,
          component_name: row.name,
          component_type: row.type,
          amount: (cents / 100).toFixed(2),
        };
      });

      return {
        employee_id: employee.id,
        employee_name: employee.users?.name ?? `Employee ${employee.employee_number}`,
        employee_number: employee.employee_number,
        gross_pay: (grossCents / 100).toFixed(2),
        total_deductions: (deductionCents / 100).toFixed(2),
        net_pay: ((grossCents - deductionCents) / 100).toFixed(2),
        components: { create: savedComponents },
      };
    });

    const run = await req.db.payroll_runs.create({
      data: {
        organization_id: organizationId,
        month,
        year,
        status: "draft",
        created_by: req.user.userId,
        items: { create: items },
      },
      include: {
        items: { include: { components: true } },
      },
    });

    return res.status(201).json({ run });
  } catch (error) {
    if (error.code === "P2002") {
      return res.status(409).json({
        message: "A payroll run already exists for this month.",
      });
    }

    console.error("Create monthly payroll run failed:", error);
    return res.status(500).json({ message: "Could not create payroll run." });
  }
};


export const getPayrollRun = async (req, res) => {
  const runId = Number(req.params.runId);

  if (!Number.isSafeInteger(runId) || runId <= 0) {
    return res.status(400).json({ message: "Invalid payroll run ID." });
  }

  try {
    const run = await req.db.payroll_runs.findFirst({
      where: {
        id: runId,
        organization_id: req.user.organizationId,
      },
      include: {
        items: {
          include: { components: true },
          orderBy: { employee_name: "asc" },
        },
      },
    });

    if (!run) {
      return res.status(404).json({ message: "Payroll run not found." });
    }

    const toCents = (value) => Math.round(Number(value) * 100);

    return res.json({
      run,
      totals: {
        employeeCount: run.items.length,
        grossPay: (
          run.items.reduce((sum, item) => sum + toCents(item.gross_pay), 0) /
          100
        ).toFixed(2),
        deductions: (
          run.items.reduce(
            (sum, item) => sum + toCents(item.total_deductions),
            0
          ) / 100
        ).toFixed(2),
        netPay: (
          run.items.reduce((sum, item) => sum + toCents(item.net_pay), 0) / 100
        ).toFixed(2),
      },
    });
  } catch (error) {
    console.error("Get payroll run failed:", error);
    return res.status(500).json({ message: "Could not load payroll run." });
  }
};

export const submitPayrollRunForReview = async (req, res) => {
  const runId = Number(req.params.runId);

  if (!Number.isSafeInteger(runId) || runId <= 0) {
    return res.status(400).json({ message: "Invalid payroll run ID." });
  }

  try {
    const run = await req.db.payroll_runs.findFirst({
      where: {
        id: runId,
        organization_id: req.user.organizationId,
      },
      include: { items: { include: { components: true } } },
    });

    if (!run) {
      return res.status(404).json({ message: "Payroll run not found." });
    }

    if (run.status !== "draft") {
      return res.status(409).json({
        message: "Only a draft payroll run can be submitted for review.",
      });
    }

    if (run.items.length === 0) {
      return res.status(400).json({
        message: "The payroll run has no employees to review.",
      });
    }

    const toCents = (value) => Math.round(Number(value) * 100);
    const invalidItems = run.items.filter((item) => {
      const componentTotals = item.components.reduce(
        (totals, component) => {
          const cents = toCents(component.amount);
          if (component.component_type === "earning") totals.earnings += cents;
          else if (component.component_type === "deduction") totals.deductions += cents;
          else totals.invalid = true;
          return totals;
        },
        { earnings: 0, deductions: 0, invalid: false }
      );

      return (
        componentTotals.invalid ||
        componentTotals.earnings !== toCents(item.gross_pay) ||
        componentTotals.deductions !== toCents(item.total_deductions) ||
        componentTotals.earnings - componentTotals.deductions !== toCents(item.net_pay) ||
        toCents(item.net_pay) < 0
      );
    });

    if (invalidItems.length > 0) {
      return res.status(409).json({
        message: "Payroll totals need correction before review.",
        employees: invalidItems.map((item) => ({
          employeeNumber: item.employee_number,
          name: item.employee_name,
        })),
      });
    }

    const updated = await req.db.payroll_runs.updateMany({
      where: {
        id: runId,
        organization_id: req.user.organizationId,
        status: "draft",
      },
      data: {
        status: "reviewed",
        reviewed_by: req.user.userId,
        reviewed_at: new Date(),
      },
    });

    if (updated.count !== 1) {
      return res.status(409).json({
        message: "The payroll run changed. Reload it and try again.",
      });
    }

    return res.json({ message: "Payroll run marked as reviewed." });
  } catch (error) {
    console.error("Review payroll run failed:", error);
    return res.status(500).json({ message: "Could not review payroll run." });
  }
};

export const approvePayrollRun = async (req, res) => {
  const runId = Number(req.params.runId);

  if (!Number.isSafeInteger(runId) || runId <= 0) {
    return res.status(400).json({ message: "Invalid payroll run ID." });
  }

  try {
    const reviewedRun = await req.db.payroll_runs.findFirst({
      where: {
        id: runId,
        organization_id: req.user.organizationId,
      },
      select: { id: true, status: true, reviewed_by: true },
    });

    if (!reviewedRun) {
      return res.status(404).json({ message: "Payroll run not found." });
    }

    if (reviewedRun.status !== "reviewed") {
      return res.status(409).json({
        message: "Only a reviewed payroll run can be approved.",
      });
    }

    if (reviewedRun.reviewed_by === req.user.userId) {
      return res.status(403).json({
        message: "A different payroll admin must approve this run.",
      });
    }

    const updated = await req.db.payroll_runs.updateMany({
      where: {
        id: runId,
        organization_id: req.user.organizationId,
        status: "reviewed",
        reviewed_by: { not: req.user.userId },
      },
      data: {
        status: "approved",
        approved_by: req.user.userId,
        approved_at: new Date(),
      },
    });

    if (updated.count !== 1) {
      const run = await req.db.payroll_runs.findFirst({
        where: {
          id: runId,
          organization_id: req.user.organizationId,
        },
        select: { status: true, reviewed_by: true },
      });

      if (!run) {
        return res.status(404).json({ message: "Payroll run not found." });
      }

      if (run.status === "reviewed" && run.reviewed_by === req.user.userId) {
        return res.status(403).json({
          message: "A different payroll admin must approve this run.",
        });
      }

      return res.status(409).json({
        message: "Only a reviewed payroll run can be approved.",
      });
    }

    return res.json({ message: "Payroll run approved." });
  } catch (error) {
    console.error("Approve payroll run failed:", error);
    return res.status(500).json({ message: "Could not approve payroll run." });
  }
};

export const listPayrollAdjustments = async (req, res) => {
  const month = Number(req.params.month);
  const year = Number(req.params.year);

  if (
    !Number.isInteger(month) || month < 1 || month > 12 ||
    !Number.isInteger(year) || year < 2000 || year > 2100
  ) {
    return res.status(400).json({ message: "Invalid month or year." });
  }

  try {
    const adjustments = await req.db.payroll_adjustments.findMany({
      where: {
        organization_id: req.user.organizationId,
        month,
        year,
      },
      include: {
        employee: {
          select: {
            id: true,
            employee_number: true,
            users: { select: { name: true } },
          },
        },
        component: true,
      },
      orderBy: { created_at: "desc" },
    });

    return res.json({ adjustments });
  } catch (error) {
    console.error("List payroll adjustments failed:", error);
    return res.status(500).json({ message: "Could not load adjustments." });
  }
};

export const createPayrollAdjustment = async (req, res) => {
  const employeeId = Number(req.body?.employeeId);
  const componentId = Number(req.body?.componentId);
  const month = Number(req.body?.month);
  const year = Number(req.body?.year);
  const amount = Number(req.body?.amount);
  const reason = String(req.body?.reason ?? "").trim();

  if (
    !Number.isSafeInteger(employeeId) || employeeId <= 0 ||
    !Number.isSafeInteger(componentId) || componentId <= 0 ||
    !Number.isInteger(month) || month < 1 || month > 12 ||
    !Number.isInteger(year) || year < 2000 || year > 2100 ||
    !Number.isFinite(amount) || amount <= 0 ||
    amount > 9999999999.99 ||
    !reason || reason.length > 500
  ) {
    return res.status(400).json({ message: "Invalid adjustment details." });
  }

  const organizationId = req.user.organizationId;

  try {
    // A payroll run stores a snapshot. Add adjustments before creating its draft.
    const existingRun = await req.db.payroll_runs.findFirst({
      where: { organization_id: organizationId, month, year },
      select: { id: true },
    });

    if (existingRun) {
      return res.status(409).json({
        message: "This month's payroll run already exists. Its saved snapshot will not update.",
      });
    }

    const [employee, component] = await Promise.all([
      req.db.employees.findFirst({
        where: { id: employeeId, organization_id: organizationId },
        select: { id: true },
      }),
      req.db.payroll_components.findFirst({
        where: {
          id: componentId,
          organization_id: organizationId,
          is_active: true,
        },
      }),
    ]);

    if (!employee) {
      return res.status(404).json({ message: "Employee not found." });
    }

    if (!component || component.is_recurring) {
      return res.status(400).json({
        message: "Choose an active, non-recurring payroll component for this adjustment.",
      });
    }

    const cents = Math.round(amount * 100);

    const adjustment = await req.db.payroll_adjustments.create({
      data: {
        organization_id: organizationId,
        employee_id: employeeId,
        component_id: componentId,
        month,
        year,
        amount: (cents / 100).toFixed(2),
        reason,
        created_by: req.user.userId,
      },
      include: {
        employee: {
          select: {
            id: true,
            employee_number: true,
            users: { select: { name: true } },
          },
        },
        component: true,
      },
    });

    return res.status(201).json({ adjustment });
  } catch (error) {
    console.error("Create payroll adjustment failed:", error);
    return res.status(500).json({ message: "Could not create adjustment." });
  }
};

export const deletePayrollAdjustment = async (req, res) => {
  const adjustmentId = Number(req.params.adjustmentId);

  if (!Number.isSafeInteger(adjustmentId) || adjustmentId <= 0) {
    return res.status(400).json({ message: "Invalid adjustment ID." });
  }

  const organizationId = req.user.organizationId;

  try {
    const adjustment = await req.db.payroll_adjustments.findFirst({
      where: { id: adjustmentId, organization_id: organizationId },
      select: { id: true, month: true, year: true },
    });

    if (!adjustment) {
      return res.status(404).json({ message: "Adjustment not found." });
    }

    const run = await req.db.payroll_runs.findFirst({
      where: {
        organization_id: organizationId,
        month: adjustment.month,
        year: adjustment.year,
      },
      select: { id: true },
    });

    if (run) {
      return res.status(409).json({
        message: "Delete the draft payroll run before changing its adjustments.",
      });
    }

    const deleted = await req.db.payroll_adjustments.deleteMany({
      where: { id: adjustmentId, organization_id: organizationId },
    });

    if (deleted.count !== 1) {
      return res.status(409).json({ message: "Adjustment changed. Reload and try again." });
    }

    return res.json({ message: "Adjustment removed." });
  } catch (error) {
    console.error("Delete payroll adjustment failed:", error);
    return res.status(500).json({ message: "Could not delete adjustment." });
  }
};

export const listPayrollRuns = async (req, res) => {
  const year = Number(req.query.year);

  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return res.status(400).json({ message: "Invalid payroll year." });
  }

  try {
    const runs = await req.db.payroll_runs.findMany({
      where: {
        organization_id: req.user.organizationId,
        year,
      },
      include: {
        items: {
          select: {
            gross_pay: true,
            total_deductions: true,
            net_pay: true,
          },
        },
      },
      orderBy: [{ month: "desc" }, { created_at: "desc" }],
    });

    const toCents = (value) => Math.round(Number(value) * 100);
    const summaries = runs.map(({ items, ...run }) => ({
      ...run,
      employeeCount: items.length,
      grossPay: (
        items.reduce((sum, item) => sum + toCents(item.gross_pay), 0) / 100
      ).toFixed(2),
      deductions: (
        items.reduce((sum, item) => sum + toCents(item.total_deductions), 0) /
        100
      ).toFixed(2),
      netPay: (
        items.reduce((sum, item) => sum + toCents(item.net_pay), 0) / 100
      ).toFixed(2),
    }));

    return res.json({ runs: summaries });
  } catch (error) {
    console.error("List payroll runs failed:", error);
    return res.status(500).json({ message: "Could not load payroll runs." });
  }
};

export const deleteDraftPayrollRun = async (req, res) => {
  const runId = Number(req.params.runId);

  if (!Number.isSafeInteger(runId) || runId <= 0) {
    return res.status(400).json({ message: "Invalid payroll run ID." });
  }

  try {
    const deleted = await req.db.payroll_runs.deleteMany({
      where: {
        id: runId,
        organization_id: req.user.organizationId,
        status: "draft",
      },
    });

    if (deleted.count !== 1) {
      const run = await req.db.payroll_runs.findFirst({
        where: { id: runId, organization_id: req.user.organizationId },
        select: { id: true, status: true },
      });

      if (!run) {
        return res.status(404).json({ message: "Payroll run not found." });
      }

      return res.status(409).json({
        message: "Only draft payroll runs can be deleted.",
      });
    }

    return res.json({ message: "Draft payroll run deleted." });
  } catch (error) {
    console.error("Delete draft payroll run failed:", error);
    return res.status(500).json({ message: "Could not delete draft payroll run." });
  }
};

export const getMyPayslip = async (req, res) => {
  const year = Number(req.params.year);
  const month = Number(req.params.month);

  if (
    !Number.isInteger(year) || year < 2000 || year > 2100 ||
    !Number.isInteger(month) || month < 1 || month > 12
  ) {
    return res.status(400).json({ message: "Invalid month or year." });
  }

  const organizationId = req.user.organizationId;

  try {
    const employee = await req.db.employees.findFirst({
      where: {
        organization_id: organizationId,
        user_id: req.user.userId,
      },
      select: { id: true },
    });

    if (!employee) {
      return res.status(404).json({ message: "Employee profile not found." });
    }

    const run = await req.db.payroll_runs.findFirst({
      where: {
        organization_id: organizationId,
        year,
        month,
        status: "approved",
      },
      include: {
        organization: { select: { name: true } },
        items: {
          where: { employee_id: employee.id },
          include: { components: true },
        },
      },
    });

    const item = run?.items[0];

    if (!run || !item) {
      return res.status(404).json({
        message: "No approved payslip is available for that month.",
      });
    }

    return res.json({
      payslip: {
        company: run.organization.name,
        month: run.month,
        year: run.year,
        approvedAt: run.approved_at,
        employeeNumber: item.employee_number,
        employeeName: item.employee_name,
        components: item.components.map((component) => ({
          name: component.component_name,
          type: component.component_type,
          amount: component.amount,
        })),
        grossPay: item.gross_pay,
        deductions: item.total_deductions,
        netPay: item.net_pay,
      },
    });
  } catch (error) {
    console.error("Get employee payslip failed:", error);
    return res.status(500).json({ message: "Could not load payslip." });
  }
};

export const exportPayrollRunCsv = async (req, res) => {
  const runId = Number(req.params.runId);

  if (!Number.isSafeInteger(runId) || runId <= 0) {
    return res.status(400).json({ message: "Invalid payroll run ID." });
  }

  try {
    const run = await req.db.payroll_runs.findFirst({
      where: {
        id: runId,
        organization_id: req.user.organizationId,
      },
      include: {
        items: {
          include: { components: true },
          orderBy: { employee_name: "asc" },
        },
      },
    });

    if (!run) {
      return res.status(404).json({ message: "Payroll run not found." });
    }

    const textCell = (value) => {
      let text = String(value ?? "");
      if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`;
      return `"${text.replaceAll('"', '""')}"`;
    };
    const numberCell = (value) => `"${String(value ?? "0.00")}"`;
    const componentColumns = [
      ...new Map(
        run.items.flatMap((item) =>
          item.components.map((component) => {
            const key = `${component.component_type}:${component.component_name}`;
            return [
              key,
              {
                key,
                label: `${component.component_name} (${component.component_type})`,
              },
            ];
          })
        )
      ).values(),
    ].sort((a, b) => a.label.localeCompare(b.label));

    const header = [
      "Employee number",
      "Employee name",
      ...componentColumns.map((column) => column.label),
      "Gross pay",
      "Deductions",
      "Net pay",
    ].map(textCell);

    const rows = run.items.map((item) => {
      const amounts = new Map();
      for (const component of item.components) {
        const key = `${component.component_type}:${component.component_name}`;
        const cents = Math.round(Number(component.amount) * 100);
        amounts.set(key, (amounts.get(key) ?? 0) + cents);
      }

      return [
        textCell(item.employee_number),
        textCell(item.employee_name),
        ...componentColumns.map((column) =>
          numberCell(((amounts.get(column.key) ?? 0) / 100).toFixed(2))
        ),
        numberCell(item.gross_pay),
        numberCell(item.total_deductions),
        numberCell(item.net_pay),
      ].join(",");
    });

    const filename = `peopledesk-payroll-${run.year}-${String(run.month).padStart(2, "0")}.csv`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    return res.send([header.join(","), ...rows].join("\r\n"));
  } catch (error) {
    console.error("Export payroll run failed:", error);
    return res.status(500).json({ message: "Could not export payroll report." });
  }
};
