import { apiRequest } from "./api";

export const getPayrollComponents = () =>
  apiRequest("/admin/payroll/components");

export const createPayrollComponent = (component) =>
  apiRequest("/admin/payroll/components", {
    method: "POST",
    body: JSON.stringify(component),
  });

export const getEmployeeSalaryComponents = (employeeId) =>
  apiRequest(`/admin/employees/${employeeId}/salary-components`);

export const replaceEmployeeSalaryComponents = (
  employeeId,
  effectiveFrom,
  components
) =>
  apiRequest(`/admin/employees/${employeeId}/salary-components`, {
    method: "PUT",
    body: JSON.stringify({ effectiveFrom, components }),
  });

export const listPayrollAdjustments = (month, year) =>
  apiRequest(`/admin/payroll/adjustments/${month}/${year}`);

export const createPayrollAdjustment = (adjustment) =>
  apiRequest("/admin/payroll/adjustments", {
    method: "POST",
    body: JSON.stringify(adjustment),
  });

export const deletePayrollAdjustment = (adjustmentId) =>
  apiRequest(`/admin/payroll/adjustments/${adjustmentId}`, {
    method: "DELETE",
  });

export const listPayrollRuns = (year) =>
  apiRequest(`/admin/payroll/runs?year=${encodeURIComponent(year)}`);

export const createMonthlyPayrollRun = (month, year) =>
  apiRequest(`/admin/payroll/runs/${month}/${year}`, { method: "POST" });

export const getPayrollRun = (runId) =>
  apiRequest(`/admin/payroll/runs/${runId}`);

export const deleteDraftPayrollRun = (runId) =>
  apiRequest(`/admin/payroll/runs/${runId}`, { method: "DELETE" });

export const submitPayrollRunForReview = (runId) =>
  apiRequest(`/admin/payroll/runs/${runId}/submit-review`, { method: "POST" });

export const approvePayrollRun = (runId) =>
  apiRequest(`/admin/payroll/runs/${runId}/approve`, { method: "POST" });

export const getMyPayslip = (year, month) =>
  apiRequest(`/admin/payroll/my-payslip/${year}/${month}`);

export const downloadPayrollRunCsv = async (runId) => {
  const token = localStorage.getItem("token");
  const response = await fetch(
    `http://localhost:3000/api/admin/payroll/runs/${runId}/export.csv`,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} }
  );

  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.message || "Payroll export failed.");
  }

  const disposition = response.headers.get("Content-Disposition") ?? "";
  const filename =
    disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? "payroll-report.csv";
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};
