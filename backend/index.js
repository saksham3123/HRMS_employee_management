import "dotenv/config";
import express from "express";
import prisma from "./config/prisma.js";

import cors from "cors";
import userRoutes from "./routes/user.route.js";
import adminRoutes from "./routes/admin.route.js";
import attendanceRoutes from "./routes/attedance.route.js";
import leaveRoutes from "./routes/leave.route.js"
import departmentRoutes from "./routes/department.route.js"
import designationRoutes from "./routes/designation.route.js";
import managerRoutes from "./routes/manager.route.js"
import platformRoutes from "./routes/platform.route.js";
import publicRoutes from "./routes/public.route.js";
import calendarRoutes from "./routes/calendar.route.js";
import announcementRoutes from "./routes/announcement.route.js";
import activityRoutes from "./routes/activity.route.js";
import leaveActionRoutes from "./routes/leaveAction.route.js";
import { verifyMailer } from "./config/mailer.js";
import path from "node:path"
import { fileURLToPath } from "node:url";


const app = express();

// Behind nginx or a load balancer, set TRUST_PROXY to the number of proxies
// (usually 1) so req.ip is the visitor's address, not the proxy's. The rate
// limits depend on it. Leave it unset otherwise: trusting a proxy that isn't
// there lets anyone fake their IP with X-Forwarded-For.
if (process.env.TRUST_PROXY) {
    app.set("trust proxy", Number(process.env.TRUST_PROXY));
}

app.use(cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
}));
// Bigger than the 100kb default so an Excel import of a few thousand rows fits.
app.use(express.json({ limit: "5mb" }));

app.use("/api/users", userRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/leave", leaveRoutes)
app.use("/api/departments" , departmentRoutes)
app.use("/api/designations", designationRoutes);
app.use("/api/manager", managerRoutes);
app.use("/api/platform", platformRoutes);
app.use("/api/public", publicRoutes);
app.use("/api/calendar", calendarRoutes);
app.use("/api/announcements", announcementRoutes);
app.use("/api/activity", activityRoutes);
// Approve/Reject links from leave emails (sign-in required, see the route).
app.use("/api/leave-actions", leaveActionRoutes);



const frontendDist = fileURLToPath(new URL("../frontend/dist/", import.meta.url));

app.use("/api", (_req, res) => {
  res.status(404).json({ message: "API route not found" });
});

app.use(express.static(frontendDist));

app.get(/.*/, (_req, res) => {
  res.sendFile(path.join(frontendDist, "index.html"));
});


const port = process.env.PORT || 3000;

const startServer = async () => {
  try {
    // Verify PostgreSQL is available before starting the server.
    await prisma.$queryRaw`SELECT 1`;

    console.log("PostgreSQL connected");

    // Logs "Email ready" or why it failed; the server starts either way.
    verifyMailer();

    app.listen(port, () => {
      console.log(`Example app listening on port ${port}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
};

startServer();
