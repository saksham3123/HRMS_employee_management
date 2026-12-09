import express from "express";
import { listPublicPlans } from "../controllers/plan.controller.js";
import { getPublicOrganization } from "../controllers/platform.controller.js";
import { cancelPlanOrder, createPlanOrder, verifyPlanPayment } from "../controllers/checkout.controller.js";

// No login: data for the public landing page.
const router = express.Router();

router.get("/plans", listPublicPlans);
router.get("/organizations/:slug", getPublicOrganization);

router.post("/checkout/order", createPlanOrder
);
router.post("/checkout/verify", verifyPlanPayment);
router.post("/checkout/cancel", cancelPlanOrder);

export default router;
