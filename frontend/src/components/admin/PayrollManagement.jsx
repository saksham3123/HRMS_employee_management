import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { showToast } from "../../utils/showToast";
import {
  approvePayrollRun,
  createMonthlyPayrollRun,
  createPayrollAdjustment,
  createPayrollComponent,
  deletePayrollAdjustment,
  deleteDraftPayrollRun,
  downloadPayrollRunCsv,
  getEmployeeSalaryComponents,
  getPayrollComponents,
  getPayrollRun,
  listPayrollAdjustments,
  listPayrollRuns,
  replaceEmployeeSalaryComponents,
  submitPayrollRunForReview,
} from "../../services/payrollService";

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm outline-none transition focus:border-slate-500 focus:ring-2 focus:ring-slate-200";
const buttonClass =
  "inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-300 disabled:cursor-not-allowed disabled:opacity-50";
const primaryButtonClass =
  "inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-50";

const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value ?? 0));

const periodLabel = (month, year) =>
  new Date(Number(year), Number(month) - 1, 1).toLocaleString("en-IN", {
    month: "long",
    year: "numeric",
  });

const currentDate = new Date();
const monthOptions = Array.from({ length: 12 }, (_, index) => ({
  value: String(index + 1),
  label: new Date(2000, index, 1).toLocaleString("en-IN", { month: "long" }),
}));

export default function PayrollManagement({
  employees = [],
  employeesLoading = false,
  canManage = false,
  canApprove = false,
}) {
  const [tab, setTab] = useState("runs");
  const [month, setMonth] = useState(String(currentDate.getMonth() + 1));
  const [year, setYear] = useState(String(currentDate.getFullYear()));
  const [components, setComponents] = useState([]);
  const [runs, setRuns] = useState([]);
  const [adjustments, setAdjustments] = useState([]);
  const [selectedRun, setSelectedRun] = useState(null);
  const [selectedRunTotals, setSelectedRunTotals] = useState(null);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(
    `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, "0")}-01`
  );
  const [salaryAmounts, setSalaryAmounts] = useState({});
  const [salaryLoading, setSalaryLoading] = useState(false);
  const [newComponent, setNewComponent] = useState({
    name: "",
    componentType: "earning",
    isRecurring: true,
  });
  const [adjustmentForm, setAdjustmentForm] = useState({
    employeeId: "",
    componentId: "",
    amount: "",
    reason: "",
  });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const latestPeriodRequest = useRef(0);

  const activeEmployees = useMemo(
    () =>
      employees.filter(
        (employee) =>
          employee.employee_id && employee.employment_status === "active"
      ),
    [employees]
  );
  const recurringComponents = useMemo(
    () => components.filter((component) => component.is_active && component.is_recurring),
    [components]
  );
  const oneOffComponents = useMemo(
    () => components.filter((component) => component.is_active && !component.is_recurring),
    [components]
  );

  const refreshPeriod = useCallback(() => {
    const request = ++latestPeriodRequest.current;
    return Promise.all([
      listPayrollRuns(year),
      listPayrollAdjustments(month, year),
    ])
      .then(([runData, adjustmentData]) => {
        if (request !== latestPeriodRequest.current) return;
        setRuns(runData.runs ?? []);
        setAdjustments(adjustmentData.adjustments ?? []);
      })
      .catch((requestError) => {
        if (request !== latestPeriodRequest.current) return;
        showToast({
          tone: "error",
          title: "Could not load payroll information",
          text: requestError.message || "Could not load payroll information.",
        });
      })
      .finally(() => {
        if (request === latestPeriodRequest.current) setLoading(false);
      });
  }, [month, year]);

  useEffect(() => {
    refreshPeriod();
    return () => {
      latestPeriodRequest.current += 1;
    };
  }, [refreshPeriod]);

  useEffect(() => {
    if (!canManage) return;
    getPayrollComponents()
      .then((data) => setComponents(data.components ?? []))
      .catch((requestError) =>
        showToast({
          tone: "error",
          title: "Could not load pay components",
          text: requestError.message || "Could not load pay components.",
        })
      );
  }, [canManage]);

  useEffect(() => {
    if (!selectedEmployeeId) return undefined;

    let cancelled = false;
    getEmployeeSalaryComponents(selectedEmployeeId)
      .then((data) => {
        if (cancelled) return;
        const effectiveDate = effectiveFrom;
        const currentAssignments = (data.assignments ?? []).filter((row) => {
          const from = String(row.effective_from).slice(0, 10);
          const to = row.effective_to ? String(row.effective_to).slice(0, 10) : null;
          return from <= effectiveDate && (!to || to >= effectiveDate);
        });
        setSalaryAmounts(
          Object.fromEntries(
            currentAssignments.map((row) => [row.component_id, String(row.amount)])
          )
        );
      })
      .catch((requestError) => {
        if (!cancelled) {
          setSalaryAmounts({});
          showToast({
            tone: "error",
            title: "Could not load employee pay scale",
            text: requestError.message || "Could not load employee pay scale.",
          });
        }
      })
      .finally(() => {
        if (!cancelled) setSalaryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedEmployeeId, effectiveFrom]);

  const loadRun = async (runId) => {
    setBusy(true);
    try {
      const data = await getPayrollRun(runId);
      setSelectedRun(data.run);
      setSelectedRunTotals(data.totals);
    } catch (requestError) {
      showToast({
        tone: "error",
        title: "Could not load payroll run",
        text: requestError.message || "Could not load payroll run.",
      });
    } finally {
      setBusy(false);
    }
  };

  const toggleRunDetails = (runId) => {
    if (selectedRun?.id === runId) {
      setSelectedRun(null);
      setSelectedRunTotals(null);
      return;
    }

    loadRun(runId);
  };

  const handleCreateComponent = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await createPayrollComponent(newComponent);
      setNewComponent({ name: "", componentType: "earning", isRecurring: true });
      const data = await getPayrollComponents();
      setComponents(data.components ?? []);
      showToast({ tone: "success", title: "Component added", text: "Pay component added." });
    } catch (requestError) {
      showToast({
        tone: "error",
        title: "Could not add pay component",
        text: requestError.message || "Could not add pay component.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSalaryScale = async (event) => {
    event.preventDefault();
    if (!selectedEmployeeId) {
      showToast({ tone: "error", title: "Choose an employee", text: "Choose an employee first." });
      return;
    }

    const assignments = recurringComponents
      .filter((component) => salaryAmounts[component.id] !== undefined && salaryAmounts[component.id] !== "")
      .map((component) => ({
        componentId: component.id,
        amount: Number(salaryAmounts[component.id]),
      }));

    if (assignments.length === 0) {
      showToast({
        tone: "error",
        title: "Add a salary amount",
        text: "Enter an amount for at least one recurring component.",
      });
      return;
    }

    setBusy(true);
    try {
      await replaceEmployeeSalaryComponents(
        selectedEmployeeId,
        effectiveFrom,
        assignments
      );
      showToast({
        tone: "success",
        title: "Salary scale saved",
        text: "Employee salary scale saved.",
      });
    } catch (requestError) {
      showToast({
        tone: "error",
        title: "Could not save employee salary scale",
        text: requestError.message || "Could not save employee salary scale.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAdjustment = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      await createPayrollAdjustment({
        ...adjustmentForm,
        employeeId: Number(adjustmentForm.employeeId),
        componentId: Number(adjustmentForm.componentId),
        amount: Number(adjustmentForm.amount),
        month: Number(month),
        year: Number(year),
      });
      setAdjustmentForm({ ...adjustmentForm, amount: "", reason: "" });
      await refreshPeriod();
      showToast({ tone: "success", title: "Adjustment added", text: "Adjustment added to this month." });
    } catch (requestError) {
      showToast({
        tone: "error",
        title: "Could not add adjustment",
        text: requestError.message || "Could not add adjustment.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAdjustment = async (adjustment) => {
    if (existingRun) {
      showToast({
        tone: "error",
        title: "Payroll run already exists",
        text: "Delete the draft payroll run before changing its adjustments.",
      });
      return;
    }
    if (!window.confirm(`Remove the ${adjustment.component.name} adjustment for ${adjustment.employee.users?.name ?? adjustment.employee.employee_number}?`)) return;

    setBusy(true);
    try {
      await deletePayrollAdjustment(adjustment.id);
      await refreshPeriod();
      showToast({ tone: "success", title: "Adjustment removed", text: "Adjustment removed." });
    } catch (requestError) {
      showToast({
        tone: "error",
        title: "Could not remove adjustment",
        text: requestError.message || "Could not remove adjustment.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRun = async () => {
    setBusy(true);
    try {
      const data = await createMonthlyPayrollRun(Number(month), Number(year));
      setSelectedRun(data.run);
      const detail = await getPayrollRun(data.run.id);
      setSelectedRun(detail.run);
      setSelectedRunTotals(detail.totals);
      await refreshPeriod();
      showToast({
        tone: "success",
        title: "Payroll run created",
        text: `Draft payroll created for ${periodLabel(month, year)}.`,
      });
    } catch (requestError) {
      showToast({
        tone: "error",
        title: "Could not create payroll run",
        text: requestError.message || "Could not create payroll run.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRunTransition = async (action, successMessage) => {
    if (!selectedRun) return;
    setBusy(true);
    try {
      await action(selectedRun.id);
      const detail = await getPayrollRun(selectedRun.id);
      setSelectedRun(detail.run);
      setSelectedRunTotals(detail.totals);
      await refreshPeriod();
      showToast({ tone: "success", title: "Payroll updated", text: successMessage });
    } catch (requestError) {
      showToast({
        tone: "error",
        title: "Could not update payroll run",
        text: requestError.message || "Could not update payroll run.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDraft = async () => {
    if (!selectedRun || selectedRun.status !== "draft") return;
    if (!window.confirm("Delete this draft payroll run? You can create it again after correcting the inputs.")) return;

    setBusy(true);
    try {
      await deleteDraftPayrollRun(selectedRun.id);
      setSelectedRun(null);
      setSelectedRunTotals(null);
      await refreshPeriod();
      showToast({
        tone: "success",
        title: "Draft deleted",
        text: "Draft deleted. You can create a new run for this month.",
      });
    } catch (requestError) {
      showToast({
        tone: "error",
        title: "Could not delete draft",
        text: requestError.message || "Could not delete draft.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (runId) => {
    setBusy(true);
    try {
      await downloadPayrollRunCsv(runId);
    } catch (requestError) {
      showToast({
        tone: "error",
        title: "Could not export payroll report",
        text: requestError.message || "Could not export payroll report.",
      });
    } finally {
      setBusy(false);
    }
  };

  const existingRun = runs.find(
    (run) => run.month === Number(month) && run.year === Number(year)
  );

  return (
    <section className="space-y-6" aria-labelledby="payroll-title">
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div>
          <h2 id="payroll-title" className="text-xl font-bold text-slate-900">
            Payroll runs
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Set each employee’s salary scale, prepare monthly payroll, and follow it through review and approval.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm font-medium text-slate-700">
            Month
            <select
              className={`${inputClass} mt-1 min-w-36`}
              value={month}
              onChange={(event) => {
                setLoading(true);
                setMonth(event.target.value);
              }}
            >
              {monthOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-slate-700">
            Year
            <input
              className={`${inputClass} mt-1 w-28`}
              type="number"
              min="2000"
              max="2100"
              value={year}
              onChange={(event) => {
                setLoading(true);
                setYear(event.target.value);
              }}
            />
          </label>
          <button type="button" className={buttonClass} onClick={() => {
            setLoading(true);
            refreshPeriod();
          }} disabled={loading || busy}>
            Refresh
          </button>
        </div>
      </header>

      <div className="flex flex-wrap gap-2 border-b border-slate-200" role="tablist" aria-label="Payroll sections">
        {[
          ["runs", "Payroll runs"],
          ...(canManage ? [["salary", "Salary setup"], ["adjustments", "Adjustments"]] : []),
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`-mb-px border-b-2 px-4 py-3 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-slate-300 ${tab === key ? "border-slate-900 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "runs" && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Runs for {year}</h3>
                <p className="text-sm text-slate-500">Use View to open a run’s employee breakdown. Totals use that run’s saved salary snapshot.</p>
              </div>
              {canManage && (
                <button
                  type="button"
                  className={primaryButtonClass}
                  disabled={busy || loading || Boolean(existingRun)}
                  onClick={handleCreateRun}
                >
                  {existingRun ? "Run already exists" : `Create ${periodLabel(month, year)} draft`}
                </button>
              )}
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              {loading ? (
                <div className="space-y-3 p-5" aria-label="Loading payroll runs">
                  <div className="h-4 w-1/3 animate-pulse rounded bg-slate-100" />
                  <div className="h-10 animate-pulse rounded bg-slate-100" />
                  <div className="h-10 animate-pulse rounded bg-slate-100" />
                </div>
              ) : runs.length === 0 ? (
                <div className="p-8 text-center">
                  <h4 className="font-semibold text-slate-900">No payroll runs for {year}</h4>
                  <p className="mt-1 text-sm text-slate-500">Choose a month above and create a draft when salary scales are ready.</p>
                </div>
              ) : (
                <table className="w-full min-w-180 text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Period</th>
                      <th className="px-4 py-3">Employees</th>
                      <th className="px-4 py-3">Net payroll</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {runs.map((run) => (
                      <tr key={run.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">{periodLabel(run.month, run.year)}</td>
                        <td className="px-4 py-3 text-slate-600">{run.employeeCount}</td>
                        <td className="px-4 py-3 font-semibold tabular-nums text-slate-900">{money(run.netPay)}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${run.status === "approved" ? "bg-emerald-50 text-emerald-800" : run.status === "reviewed" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-700"}`}>
                            {run.status}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex gap-2">
                            <button
                              type="button"
                              className={buttonClass}
                              onClick={() => toggleRunDetails(run.id)}
                              disabled={busy}
                              aria-expanded={selectedRun?.id === run.id}
                              aria-controls="selected-payroll-run-details"
                            >
                              {selectedRun?.id === run.id ? "Hide" : "View"}
                            </button>
                            <button type="button" className={buttonClass} onClick={() => handleExport(run.id)} disabled={busy}>CSV</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {selectedRun && (
              <div id="selected-payroll-run-details" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">{periodLabel(selectedRun.month, selectedRun.year)}</h3>
                    <p className="mt-1 text-sm text-slate-500">Run #{selectedRun.id} · <span className="capitalize">{selectedRun.status}</span></p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedRun.status === "draft" && canManage && (
                      <>
                        <button type="button" className={buttonClass} disabled={busy} onClick={handleDeleteDraft}>Delete draft</button>
                        <button type="button" className={primaryButtonClass} disabled={busy} onClick={() => handleRunTransition(submitPayrollRunForReview, "Payroll run submitted for approval review.")}>Submit for review</button>
                      </>
                    )}
                    {selectedRun.status === "reviewed" && canApprove && (
                      <button type="button" className={primaryButtonClass} disabled={busy} onClick={() => handleRunTransition(approvePayrollRun, "Payroll run approved.")}>Approve run</button>
                    )}
                    {selectedRun.status === "reviewed" && !canApprove && (
                      <span className="self-center text-sm text-slate-600">Waiting for an authorized approver.</span>
                    )}
                    <button type="button" className={buttonClass} disabled={busy} onClick={() => handleExport(selectedRun.id)}>Export CSV</button>
                  </div>
                </div>

                {selectedRunTotals && (
                  <dl className="mt-5 grid gap-3 sm:grid-cols-4">
                    {[
                      ["Employees", selectedRunTotals.employeeCount],
                      ["Gross pay", money(selectedRunTotals.grossPay)],
                      ["Deductions", money(selectedRunTotals.deductions)],
                      ["Net pay", money(selectedRunTotals.netPay)],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-xl bg-slate-50 p-3">
                        <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
                        <dd className="mt-1 font-bold tabular-nums text-slate-900">{value}</dd>
                      </div>
                    ))}
                  </dl>
                )}

                <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full min-w-195 text-left text-sm">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Employee</th>
                        <th className="px-4 py-3">Employee number</th>
                        <th className="px-4 py-3">Gross</th>
                        <th className="px-4 py-3">Deductions</th>
                        <th className="px-4 py-3">Net pay</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(selectedRun.items ?? []).map((item) => (
                        <tr key={item.id}>
                          <td className="px-4 py-3 font-medium text-slate-900">{item.employee_name}</td>
                          <td className="px-4 py-3 text-slate-600">{item.employee_number}</td>
                          <td className="px-4 py-3 tabular-nums">{money(item.gross_pay)}</td>
                          <td className="px-4 py-3 tabular-nums">{money(item.total_deductions)}</td>
                          <td className="px-4 py-3 font-semibold tabular-nums text-slate-900">{money(item.net_pay)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-lg font-bold text-slate-900">Run checklist</h3>
            <ol className="mt-4 space-y-3 text-sm text-slate-600">
              <li className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">1</span><span>Set salary components and effective dates for active employees.</span></li>
              <li className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">2</span><span>Add one-off adjustments before creating the draft.</span></li>
              <li className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">3</span><span>Review totals and employee breakdown, then submit for approval.</span></li>
              <li className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">4</span><span>An authorized approver approves the run. Approved runs provide payslips.</span></li>
            </ol>
            {employeesLoading && <p className="mt-4 text-sm text-slate-500">Loading employee list…</p>}
          </aside>
        </div>
      )}

      {tab === "salary" && canManage && (
        <div className="grid gap-6 xl:grid-cols-[minmax(300px,0.75fr)_minmax(0,1.25fr)]">
          <div className="space-y-6">
            <form onSubmit={handleCreateComponent} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-lg font-bold text-slate-900">Pay components</h3>
              <p className="mt-1 text-sm text-slate-500">Create recurring salary lines or one-off adjustment types.</p>
              <label className="mt-4 block text-sm font-medium text-slate-700">Component name
                <input className={`${inputClass} mt-1`} value={newComponent.name} maxLength={100} required onChange={(event) => setNewComponent({ ...newComponent, name: event.target.value })} placeholder="Basic salary" />
              </label>
              <label className="mt-3 block text-sm font-medium text-slate-700">Type
                <select className={`${inputClass} mt-1`} value={newComponent.componentType} onChange={(event) => setNewComponent({ ...newComponent, componentType: event.target.value })}>
                  <option value="earning">Earning</option>
                  <option value="deduction">Deduction</option>
                </select>
              </label>
              <label className="mt-3 flex items-start gap-3 text-sm text-slate-700">
                <input type="checkbox" checked={newComponent.isRecurring} onChange={(event) => setNewComponent({ ...newComponent, isRecurring: event.target.checked })} className="mt-1 h-4 w-4 rounded border-slate-300" />
                <span><strong className="font-semibold">Recurring salary component</strong><span className="block text-slate-500">Turn off for one-off adjustments such as a bonus.</span></span>
              </label>
              <button className={`${primaryButtonClass} mt-6 w-full`} type="submit" disabled={busy}>Add component</button>
              <ul className="mt-4 divide-y divide-slate-100">
                {components.map((component) => (
                  <li key={component.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="font-medium text-slate-800">{component.name}{!component.is_active && <span className="ml-2 text-xs text-slate-500">Inactive</span>}</span>
                    <span className="text-slate-500">{component.component_type} · {component.is_recurring ? "Recurring" : "One-off"}</span>
                  </li>
                ))}
                {components.length === 0 && <li className="py-3 text-sm text-slate-500">No components yet. Add Basic, allowances, and deductions.</li>}
              </ul>
            </form>
          </div>

          <form onSubmit={handleSaveSalaryScale} className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h3 className="text-lg font-bold text-slate-900">Employee salary scale</h3>
            <p className="mt-1 text-sm text-slate-500">Set monthly amounts for the selected employee. A saved scale replaces their previous active scale from the effective month.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">Employee
                <select className={`${inputClass} mt-1`} value={selectedEmployeeId} onChange={(event) => {
                  const employeeId = event.target.value;
                  setSelectedEmployeeId(employeeId);
                  setSalaryAmounts({});
                  setSalaryLoading(Boolean(employeeId));
                }} required>
                  <option value="">Choose an employee</option>
                  {activeEmployees.map((employee) => (
                    <option key={employee.employee_id} value={employee.employee_id}>{employee.name} · {employee.employee_number}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">Effective from
                <input className={`${inputClass} mt-1`} type="month" value={effectiveFrom.slice(0, 7)} onChange={(event) => {
                  setEffectiveFrom(`${event.target.value}-01`);
                  setSalaryLoading(Boolean(selectedEmployeeId));
                }} required />
              </label>
            </div>
            {salaryLoading ? (
              <p className="mt-5 text-sm text-slate-500">Loading employee scale…</p>
            ) : recurringComponents.length === 0 ? (
              <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Create recurring components before assigning a salary scale.</p>
            ) : (
              <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-120 text-left text-sm">
                  <thead className="bg-slate-50 text-slate-500"><tr><th className="px-4 py-3">Component</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Monthly amount (₹)</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {recurringComponents.map((component) => (
                      <tr key={component.id}>
                        <td className="px-4 py-3 font-medium text-slate-800">{component.name}</td>
                        <td className="px-4 py-3 capitalize text-slate-600">{component.component_type}</td>
                        <td className="px-4 py-3"><input className={inputClass} type="number" min="0" max="9999999999.99" step="0.01" inputMode="decimal" aria-label={`${component.name} monthly amount`} value={salaryAmounts[component.id] ?? ""} onChange={(event) => setSalaryAmounts({ ...salaryAmounts, [component.id]: event.target.value })} placeholder="Leave blank to exclude" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <button className={`${primaryButtonClass} mt-5`} type="submit" disabled={busy || salaryLoading || !selectedEmployeeId}>Save salary scale</button>
          </form>
        </div>
      )}

      {tab === "adjustments" && canManage && (
        <div className="grid gap-6 xl:grid-cols-[minmax(320px,0.8fr)_minmax(0,1.2fr)]">
          <form onSubmit={handleCreateAdjustment} className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-lg font-bold text-slate-900">Add one-off adjustment</h3>
            <p className="mt-1 text-sm text-slate-500">Add a bonus or deduction for {periodLabel(month, year)} before creating its payroll draft.</p>
            <label className="mt-4 block text-sm font-medium text-slate-700">Employee
              <select className={`${inputClass} mt-1`} required value={adjustmentForm.employeeId} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, employeeId: event.target.value })}>
                <option value="">Choose an employee</option>
                {activeEmployees.map((employee) => <option key={employee.employee_id} value={employee.employee_id}>{employee.name} · {employee.employee_number}</option>)}
              </select>
            </label>
            <label className="mt-3 block text-sm font-medium text-slate-700">Adjustment type
              <select className={`${inputClass} mt-1`} required value={adjustmentForm.componentId} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, componentId: event.target.value })}>
                <option value="">Choose a one-off component</option>
                {oneOffComponents.map((component) => <option key={component.id} value={component.id}>{component.name} · {component.component_type}</option>)}
              </select>
            </label>
            <label className="mt-3 block text-sm font-medium text-slate-700">Amount (₹)
              <input className={`${inputClass} mt-1`} type="number" min="0.01" max="9999999999.99" step="0.01" required value={adjustmentForm.amount} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, amount: event.target.value })} />
            </label>
            <label className="mt-3 block text-sm font-medium text-slate-700">Reason
              <textarea className={`${inputClass} mt-1 min-h-24 resize-y`} maxLength={500} required value={adjustmentForm.reason} onChange={(event) => setAdjustmentForm({ ...adjustmentForm, reason: event.target.value })} />
            </label>
            <button className={`${primaryButtonClass} mt-4 w-full`} type="submit" disabled={busy || oneOffComponents.length === 0}>Add adjustment</button>
            {oneOffComponents.length === 0 && <p className="mt-3 text-sm text-slate-500">Create a non-recurring component in Salary setup first.</p>}
          </form>

          <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm" aria-labelledby="adjustment-list-title">
            <div className="border-b border-slate-200 p-5"><h3 id="adjustment-list-title" className="text-lg font-bold text-slate-900">Adjustments for {periodLabel(month, year)}</h3><p className="mt-1 text-sm text-slate-500">These amounts are copied into the payroll snapshot when you create the draft.</p></div>
            {loading ? <p className="p-5 text-sm text-slate-500">Loading adjustments…</p> : adjustments.length === 0 ? <p className="p-6 text-sm text-slate-500">No one-off adjustments for this month.</p> : (
              <table className="w-full min-w-155 text-left text-sm">
                <thead className="bg-slate-50 text-slate-500"><tr><th className="px-4 py-3">Employee</th><th className="px-4 py-3">Component</th><th className="px-4 py-3">Reason</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Action</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{adjustments.map((adjustment) => <tr key={adjustment.id}><td className="px-4 py-3 font-medium text-slate-800">{adjustment.employee.users?.name ?? adjustment.employee.employee_number}</td><td className="px-4 py-3 capitalize text-slate-600">{adjustment.component.name} · {adjustment.component.component_type}</td><td className="px-4 py-3 text-slate-600">{adjustment.reason}</td><td className="px-4 py-3 font-semibold tabular-nums">{money(adjustment.amount)}</td><td className="px-4 py-3"><button type="button" className={buttonClass} disabled={busy || Boolean(existingRun)} onClick={() => handleDeleteAdjustment(adjustment)}>Remove</button></td></tr>)}</tbody>
              </table>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
