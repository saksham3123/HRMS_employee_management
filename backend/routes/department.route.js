import express from "express"
import authMiddleware from "../middleware/auth.middleware.js"
import { createDepartment, deleteDepartment, getDepartmentById, getDepartments, getManagerOptions, updateDepartment } from "../controllers/department.controller.js";
import requirePermission from "../middleware/permission.middleware.js";




const router = express.Router()

router.use(authMiddleware)


router.get("/", requirePermission("departments.manage"), getDepartments);
// Before "/:id", so "manager-options" isn't read as an ID.
router.get("/manager-options", requirePermission("departments.manage"), getManagerOptions);
router.get("/:id", requirePermission("departments.manage"), getDepartmentById);
router.post("/", requirePermission("departments.manage"), createDepartment);
router.put("/:id", requirePermission("departments.manage"), updateDepartment);
router.delete("/:id", requirePermission("departments.manage"), deleteDepartment);


export default router


