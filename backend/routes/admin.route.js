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
export default router