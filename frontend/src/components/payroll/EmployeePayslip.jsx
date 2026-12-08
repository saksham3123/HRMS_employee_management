import { useState } from "react";
import { getMyPayslip } from "../../services/payrollService";
import "./Payroll.css";

const currency = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value ?? 0));

export default function EmployeePayslip() {
  const now = new Date();
  const [month, setMonth] = useState(String(now.getMonth() + 1));
  const [year, setYear] = useState(String(now.getFullYear()));
  const [payslip, setPayslip] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadPayslip = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    setPayslip(null);
    try {
      const data = await getMyPayslip(Number(year), Number(month));
      setPayslip(data.payslip);
    } catch (requestError) {
      setError(requestError.message || "Could not load payslip.");
    } finally {
      setLoading(false);
    }
  };

  const period = payslip
    ? new Date(payslip.year, payslip.month - 1, 1).toLocaleString("en-IN", {
        month: "long",
        year: "numeric",
      })
    : "";
  const earnings = payslip?.components.filter((row) => row.type === "earning") ?? [];
  const deductions = payslip?.components.filter((row) => row.type === "deduction") ?? [];

  return (
    <section className="space-y-6" aria-labelledby="my-payslip-title">
      <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 id="my-payslip-title" className="text-xl font-bold text-slate-900">My payslips</h2>
        <p className="mt-1 text-sm text-slate-600">Choose a month to view your approved payslip. You can print it or save it as a PDF.</p>
        <form onSubmit={loadPayslip} className="mt-5 flex flex-wrap items-end gap-3">
          <label className="text-sm font-medium text-slate-700">
            Month
            <select className="mt-1 min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300" value={month} onChange={(event) => setMonth(event.target.value)}>
              {Array.from({ length: 12 }, (_, index) => (
                <option key={index + 1} value={String(index + 1)}>
                  {new Date(2000, index, 1).toLocaleString("en-IN", { month: "long" })}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-slate-700">
            Year
            <input className="mt-1 min-h-11 w-28 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-300" type="number" min="2000" max="2100" required value={year} onChange={(event) => setYear(event.target.value)} />
          </label>
          <button type="submit" disabled={loading} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-400 disabled:cursor-not-allowed disabled:opacity-50">
            {loading ? "Loading…" : "View payslip"}
          </button>
        </form>
      </header>

      {error && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error}</p>}
      {loading && <div className="h-40 animate-pulse rounded-2xl bg-slate-100" aria-label="Loading payslip" />}

      {payslip && !loading && (
        <article className="payroll-print-area rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Salary statement</p>
              <h3 className="mt-1 text-2xl font-bold text-slate-900">{payslip.company}</h3>
              <p className="mt-1 text-slate-600">{period}</p>
            </div>
            <button type="button" onClick={() => window.print()} className="payroll-print-hide inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-300">
              Print / Save as PDF
            </button>
          </div>

          <dl className="grid gap-4 border-b border-slate-200 py-5 sm:grid-cols-2">
            <div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Employee</dt><dd className="mt-1 font-semibold text-slate-900">{payslip.employeeName}</dd></div>
            <div><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Employee number</dt><dd className="mt-1 font-semibold text-slate-900">{payslip.employeeNumber}</dd></div>
          </dl>

          <div className="grid gap-6 py-5 md:grid-cols-2">
            <section aria-labelledby="payslip-earnings-title">
              <h4 id="payslip-earnings-title" className="font-bold text-slate-900">Earnings</h4>
              <div className="mt-3 divide-y divide-slate-100 border-y border-slate-200">
                {earnings.map((row, index) => <div key={`${row.name}-${index}`} className="flex justify-between gap-4 py-3 text-sm"><span className="text-slate-700">{row.name}</span><span className="font-medium tabular-nums text-slate-900">{currency(row.amount)}</span></div>)}
                {earnings.length === 0 && <p className="py-3 text-sm text-slate-500">No earnings listed.</p>}
              </div>
              <div className="flex justify-between gap-4 py-3 text-sm font-bold"><span>Gross pay</span><span className="tabular-nums">{currency(payslip.grossPay)}</span></div>
            </section>

            <section aria-labelledby="payslip-deductions-title">
              <h4 id="payslip-deductions-title" className="font-bold text-slate-900">Deductions</h4>
              <div className="mt-3 divide-y divide-slate-100 border-y border-slate-200">
                {deductions.map((row, index) => <div key={`${row.name}-${index}`} className="flex justify-between gap-4 py-3 text-sm"><span className="text-slate-700">{row.name}</span><span className="font-medium tabular-nums text-slate-900">{currency(row.amount)}</span></div>)}
                {deductions.length === 0 && <p className="py-3 text-sm text-slate-500">No deductions listed.</p>}
              </div>
              <div className="flex justify-between gap-4 py-3 text-sm font-bold"><span>Total deductions</span><span className="tabular-nums">{currency(payslip.deductions)}</span></div>
            </section>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 px-5 py-4 text-white">
            <span className="font-semibold">Net pay</span>
            <strong className="text-xl tabular-nums">{currency(payslip.netPay)}</strong>
          </div>
          <p className="mt-4 text-xs text-slate-500">Approved {payslip.approvedAt ? new Date(payslip.approvedAt).toLocaleDateString("en-IN") : ""}</p>
        </article>
      )}
    </section>
  );
}
