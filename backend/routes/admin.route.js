import express from "express"
import authMiddleware from "../middleware/auth.middleware.js"
import adminMiddleware from "../middleware/admin.middleware.js"
import {
  registerUser,  getAllUsers,  deleteUser,  updateEmployee
} from "../controllers/user.controller.js";
import { getAllTodayAttendance, getMonthlyPayrollSummary, getUserMonthlyReport , getMonthlyPayrollByEmployee } from "../controllers/attendance.controller.js"
import requirePermission from "../middleware/permission.middleware.js"
import { getReportingManager } from "../controllers/reporting.controller.js";
import { exportUsers } from "../controllers/exployeeExport.controller.js";
import { importUsers } from "../controllers/employeeImport.controller.js";
import { deleteSmtpSettings, getSmtpSettings, saveSmtpSettings, testSmtpSettings } from "../controllers/smtpSettings.controller.js";
import { createUpgradeRequest, getPlanOverview } from "../controllers/planUpgrade.controller.js";
import {
  approvePayrollRun,
  createMonthlyPayrollRun,
  createPayrollAdjustment,
  createPayrollComponent,
  deletePayrollAdjustment,
  deleteDraftPayrollRun,
  exportPayrollRunCsv,
  getEmployeeSalaryComponents,
  getMyPayslip,
  getPayrollComponents,
  getPayrollRun,
  listPayrollAdjustments,
  listPayrollRuns,
  replaceEmployeeSalaryComponents,
  submitPayrollRunForReview,
} from "../controllers/payroll.controller.js";


const router = express.Router()

router.use(authMiddleware)


router.post("/users", adminMiddleware, requirePermission("users.create"), registerUser)
router.get("/users", requirePermission("users.view"), getAllUsers)
router.delete("/users/:userId" , requirePermission("users.deactivate"), deleteUser)
router.put(
  "/employees/:employeeId",
  requirePermission("employees.update"),
  updateEmployee
);


router.get("/attendance/:userId/monthly/:month/:year",  requirePermission("attendance.view.all"),getUserMonthlyReport)
router.get("/attendance/today",     requirePermission("attendance.view.all"),  getAllTodayAttendance);


router.get(
  "/payroll/summary/:month/:year",
   requirePermission("payroll.view.all"),
  getMonthlyPayrollSummary
);
router.get(
  "/payroll/by-employee/:month/:year",
  requirePermission("payroll.view.all"),
  getMonthlyPayrollByEmployee
);




// An employee's manager (their department's manager). Managers are set on
// the department now, so there are no assign/change/remove routes here.
router.get(
  "/employees/:employeeId/manager",
  requirePermission("employees.view"),
  requirePermission("users.view"),
  getReportingManager
);

// Bulk create from the Excel import form (the browser sends the mapped rows as JSON).
router.post("/users/import", adminMiddleware, requirePermission("users.create"), importUsers)



// Excel download of the company's employees.
router.get("/users/export", requirePermission("users.view"), exportUsers)

// Company email (SMTP) settings: admins only
router.get("/smtp", adminMiddleware, getSmtpSettings)
router.put("/smtp", adminMiddleware, saveSmtpSettings)
router.post("/smtp/test", adminMiddleware, testSmtpSettings)
router.delete("/smtp", adminMiddleware, deleteSmtpSettings)

// Plan & billing: admins only. A platform admin decides upgrade requests.
router.get("/plan", adminMiddleware, getPlanOverview)
router.post("/plan/upgrade-requests", adminMiddleware, createUpgradeRequest)


router.get("/payroll/components", requirePermission("payroll.manage"), getPayrollComponents);
router.post("/payroll/components", requirePermission("payroll.manage"), createPayrollComponent);

router.get(
  "/employees/:employeeId/salary-components",
  requirePermission("payroll.manage"),
  getEmployeeSalaryComponents
);

router.put(
  "/employees/:employeeId/salary-components",
  requirePermission("payroll.manage"),
  replaceEmployeeSalaryComponents
);


router.get("/payroll/runs", requirePermission("payroll.view.all"), listPayrollRuns);
router.get("/payroll/runs/:runId", requirePermission("payroll.view.all"), getPayrollRun);
router.delete("/payroll/runs/:runId", requirePermission("payroll.manage"), deleteDraftPayrollRun);
router.get(
  "/payroll/runs/:runId/export.csv",
  requirePermission("payroll.view.all"),
  exportPayrollRunCsv
);

router.post(
  "/payroll/runs/:runId/submit-review",
  requirePermission("payroll.manage"),
  submitPayrollRunForReview
);

router.post(
  "/payroll/runs/:runId/approve",
  requirePermission("payroll.approve"),
  approvePayrollRun
);

// Match the named run actions before the two-segment month/year route.
router.post(
  "/payroll/runs/:month/:year",
  requirePermission("payroll.manage"),
  createMonthlyPayrollRun
);

router.get(
  "/payroll/adjustments/:month/:year",
  requirePermission("payroll.view.all"),
  listPayrollAdjustments
);

router.post(
  "/payroll/adjustments",
  requirePermission("payroll.manage"),
  createPayrollAdjustment
);
router.delete(
  "/payroll/adjustments/:adjustmentId",
  requirePermission("payroll.manage"),
  deletePayrollAdjustment
);

router.get(
  "/payroll/my-payslip/:year/:month",
  requirePermission("payroll.view.self"),
  getMyPayslip
);
export default router
