import { companyPath } from "../../utils/companyPath";

// One place decides who can open each dashboard module. The sidebar, the
// overview and the module content all read from here, so a link is only
// shown when its page will actually work. Each `canAccess` mirrors the
// permission checks the backend routes enforce.
//
// Self-service modules exclude admins: an admin account has every permission
// but no employee record, and the backend refuses admins' leave requests.
const isSelfService = (user) => user?.role !== "admin";

export const dashboardModules = [
  {
    key: "overview",
    title: "Overview",
    icon: "bi-grid-1x2",
    path: "/dashboard",
    canAccess: () => true,
  },
  {
    key: "calendar",
    title: "Calendar",
    description: "Your schedule, company events and announcements.",
    icon: "bi-calendar3",
    canAccess: () => true,
  },
  {
    key: "planner",
    title: "Planner",
    icon: "bi-calendar-week",
    canAccess: () => true,
  },
  {
    key: "team",
    title: "My Team",
    description: "Everyone in the departments you manage.",
    icon: "bi-people",
    canAccess: (user, has) => user?.role === "manager" && has("employees.view"),
  },
  {
    key: "employees",
    title: "Employee Management",
    description: "Employee records and account access.",
    icon: "bi-people",
    canAccess: (_user, has) => has("users.view"),
  },
  {
    key: "departments",
    title: "Departments",
    description: "Departments, their managers and how many people are in each.",
    icon: "bi-diagram-3",
    canAccess: (_user, has) => has("departments.manage"),
  },
  {
    key: "designations",
    title: "Designations",
    description: "Job titles and who holds them.",
    icon: "bi-person-badge",
    canAccess: (_user, has) => has("designations.manage"),
  },
  {
    key: "leaves",
    title: "Leave",
    description: "Apply for leave, and review the requests you're responsible for.",
    icon: "bi-calendar2-check",
    canAccess: (user, has) =>
      (user?.role === "admin" && has("leave.view.all")) ||
      has("leave.apply") || has("leave.manage") || has("leave.approve.team"),
  },

  
  {
    key: "attendance",
    title: "Attendance",
    description: "Who has clocked in today, and their hours so far.",
    icon: "bi-clock-history",
    canAccess: (_user, has) => has("attendance.view.all"),
  },
  {
    key: "deviceActivity",
    title: "Device activity",
    description: "See the latest activity status from linked laptops.",
    icon: "bi-laptop",
    canAccess: () => true,
  },
  {
    key: "payroll",
    title: "Payroll",
    description: "Salary scales, monthly payroll runs, approvals and reports.",
    icon: "bi-wallet2",
    canAccess: (_user, has) => has("payroll.view.all"),
  },
  {
    key: "myPayslip",
    title: "My Payslips",
    description: "View and print your approved salary statements.",
    icon: "bi-receipt",
    canAccess: (user, has) => isSelfService(user) && has("payroll.view.self"),
  },

  {
  key: "emailSettings",
  title: "Email Settings",
  description: "Your company's mail server for welcome, leave and password emails.",
  icon: "bi-envelope-at",
  canAccess: (user) => user?.role === "admin",
},

  {
    key: "plan",
    title: "Plan & billing",
    description: "Your plan, its limits and how many seats are in use.",
    icon: "bi-credit-card",
    canAccess: (user) => user?.role === "admin",
  },

  {
    key: "myAttendance",
    title: "My Attendance",
    description: "Clock in and out, and see your attendance history.",
    icon: "bi-calendar-check",
    canAccess: (user, has) => isSelfService(user) && has("attendance.view.self"),
  },
  {
    key: "profile",
    title: "My Profile",
    icon: "bi-person",
    path: "/profile",
    canAccess: (user) => isSelfService(user),
  },
];

export const modulePath = (module, user) =>
  companyPath(user, module.path ?? `/dashboard/${module.key}`);

export const findModule = (key) =>
  dashboardModules.find((module) => module.key === key);

export const canAccessModule = (module, user, hasPermission) =>
  Boolean(module?.canAccess(user, hasPermission));

export const accessibleModules = (user, hasPermission) =>
  dashboardModules.filter((module) =>
    canAccessModule(module, user, hasPermission)
  );
