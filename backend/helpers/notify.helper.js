import crypto from "crypto";
import prisma from "../config/prisma.js";
import { withMailer } from "../config/mailer.js";
import {
    leaveDecisionEmail,
    leaveRequestEmail,
    passwordResetEmail,
    planRequestDecidedEmail,
    welcomeEmail,
} from "./emailTemplates.js";

// Emails that PeopleDesk sends when something happens. Callers don't await
// these: the request answers straight away and the email goes out in the
// background. Sending never throws, so a failed email can't break anything.

// Company name and its login page (/cybersigma/login).
const getCompany = async (organizationId) => {
    const organization = await prisma.organizations.findUnique({
        where: { id: organizationId },
        select: { name: true, slug: true },
    });
    const frontend = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, "");

    const base = organization ? `${frontend}/${organization.slug}` : frontend;

    return {
        name: organization?.name ?? "your company",
        loginUrl: `${base}/login`,
        leaveUrl: `${base}/dashboard/leaves`,
        planUrl: `${base}/dashboard/plan`,
        leaveActionUrl: (token, decision) =>
            `${base}/leave-action?token=${encodeURIComponent(token)}&decision=${decision}`,
        resetUrl: (token) => `${base}/reset-password?token=${encodeURIComponent(token)}`,
    };
};

// people: [{ name, email, password }]
// Sends one after another (Gmail allows only a few connections at a time),
// all through one connection: the SMTP settings are looked up once.
export const sendWelcomeEmails = async (organizationId, people) => {
    // Inside the try: callers don't await this, so a failed lookup here
    // would otherwise be an unhandled rejection and stop the server.
    try {
        if (!people.length) return;

        const company = await getCompany(organizationId);
        let sent = 0;

        const ready = await withMailer(organizationId, async (send) => {
            for (const person of people) {
                const ok = await send({
                    to: person.email,
                    ...welcomeEmail({
                        name: person.name,
                        email: person.email,
                        password: person.password,
                        companyName: company.name,
                        loginUrl: company.loginUrl,
                    }),
                });
                if (ok) sent += 1;
            }
            return true;
        });

        if (ready) {
            console.log(`Welcome emails: ${sent} of ${people.length} sent for organization ${organizationId}`);
        }
    } catch (error) {
        console.error("Welcome emails failed:", error.message);
    }
};

// person: { name, email, token, minutes }
// Does nothing if the company hasn't set up email (the person sees the same
// "check your inbox" message either way and can ask HR).
export const sendPasswordResetEmail = async (organizationId, person) => {
    try {
        const company = await getCompany(organizationId);
        const ready = await withMailer(organizationId, (send) =>
            send({
                to: person.email,
                ...passwordResetEmail({
                    name: person.name,
                    companyName: company.name,
                    resetUrl: company.resetUrl(person.token),
                    minutes: person.minutes,
                }),
            }).then(() => true)
        );

        if (!ready) {
            console.log(`Password reset for organization ${organizationId} not emailed: email isn't set up`);
        }
    } catch (error) {
        console.error("Password reset email failed:", error.message);
    }
};

// ---------------------------------------------------------------- leave

// Approve/Reject links in leave emails work for this long.
export const LEAVE_LINK_DAYS = 7;

// Same hash as the password reset links: the database never holds a usable link.
export const hashLeaveToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

// DATE columns come back as UTC midnight; show them as plain dates.
const formatDate = (date) =>
    date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// "14 Dec 2026 – 16 Dec 2026" and "3 days" (calendar days, both ends counted).
export const describeLeaveDates = (start, end) => {
    const days = Math.round((end - start) / 86400000) + 1;
    return {
        dates: start.getTime() === end.getTime() ? formatDate(start) : `${formatDate(start)} – ${formatDate(end)}`,
        days: days === 1 ? "1 day" : `${days} days`,
    };
};

const leaveDetailsSelect = {
    id: true,
    start_date: true,
    end_date: true,
    reason: true,
    status: true,
    hr_status: true,
    manager_status: true,
    hr_comment: true,
    manager_comment: true,
    review_comment: true,
    leave_types: { select: { name: true } },
    employees: {
        select: {
            users: { select: { id: true, name: true, email: true, is_active: true } },
            reporting_lines: {
                where: { effective_to: null },
                select: {
                    manager: { select: { users: { select: { id: true, name: true, email: true, is_active: true } } } },
                },
            },
        },
    },
};

// Active people in the company with this role, except the employee themself.
const usersWithRole = (organizationId, roleName, exceptUserId) =>
    prisma.users.findMany({
        where: {
            organization_id: organizationId,
            is_active: true,
            id: { not: exceptUserId },
            user_roles: { some: { roles: { name: roleName } } },
        },
        select: { id: true, name: true, email: true },
        orderBy: { id: "asc" },
    });

// Who decides what: the employee's manager (manager decision) and every HR
// person (HR decision; the admins if the company has no HR user).
const leaveApprovers = async (organizationId, leave) => {
    const applicant = leave.employees.users;
    const approvers = [];

    if (leave.manager_status === "pending") {
        const manager = leave.employees.reporting_lines[0]?.manager?.users;
        if (manager?.is_active && manager.id !== applicant.id) {
            approvers.push({ ...manager, step: "manager" });
        }
    }

    if (leave.hr_status === "pending") {
        let hrPeople = await usersWithRole(organizationId, "hr", applicant.id);
        if (hrPeople.length === 0) hrPeople = await usersWithRole(organizationId, "admin", applicant.id);
        // The manager can't also give the HR decision (same rule as the dashboard).
        const managerId = approvers[0]?.id;
        approvers.push(...hrPeople.filter((p) => p.id !== managerId).map((p) => ({ ...p, step: "hr" })));
    }

    return approvers;
};

// When someone applies: email each approver their own Approve/Reject links.
// Links are only made if the company can send email. Never throws.
export const notifyLeaveRequested = async (organizationId, leaveRequestId) => {
    try {
        const leave = await prisma.leave_requests.findFirst({
            where: { id: leaveRequestId, organization_id: organizationId },
            select: leaveDetailsSelect,
        });
        if (!leave || leave.status !== "pending") return;

        const approvers = await leaveApprovers(organizationId, leave);
        if (approvers.length === 0) return;

        const company = await getCompany(organizationId);
        const { dates, days } = describeLeaveDates(leave.start_date, leave.end_date);
        const expiresAt = new Date(Date.now() + LEAVE_LINK_DAYS * 86400000);
        let sent = 0;

        // One mail connection for all of them, like the welcome emails.
        const ready = await withMailer(organizationId, async (send) => {
            for (const person of approvers) {
                const token = crypto.randomBytes(32).toString("base64url");
                await prisma.leave_action_tokens.create({
                    data: {
                        organization_id: organizationId,
                        leave_request_id: leave.id,
                        user_id: person.id,
                        step: person.step,
                        token_hash: hashLeaveToken(token),
                        expires_at: expiresAt,
                    },
                });

                const ok = await send({
                    to: person.email,
                    ...leaveRequestEmail({
                        approverName: person.name,
                        companyName: company.name,
                        step: person.step,
                        leave: {
                            employeeName: leave.employees.users.name,
                            leaveType: leave.leave_types.name,
                            dates,
                            days,
                            reason: leave.reason,
                        },
                        approveUrl: company.leaveActionUrl(token, "approved"),
                        rejectUrl: company.leaveActionUrl(token, "rejected"),
                        dashboardUrl: company.leaveUrl,
                        expiresOn: formatDate(expiresAt),
                    }),
                });
                if (ok) sent += 1;
            }
            return true;
        });

        if (ready) {
            console.log(`Leave request ${leave.id}: ${sent} of ${approvers.length} approver emails sent`);
        }
    } catch (error) {
        console.error("Leave request emails failed:", error.message);
    }
};

// When the request is approved, rejected or cancelled: tell the employee,
// and retire any Approve/Reject links still open for it. Never throws.
export const notifyLeaveDecided = async (organizationId, leaveRequestId) => {
    try {
        await prisma.leave_action_tokens.updateMany({
            where: { leave_request_id: leaveRequestId, organization_id: organizationId, used_at: null },
            data: { used_at: new Date() },
        });

        const leave = await prisma.leave_requests.findFirst({
            where: { id: leaveRequestId, organization_id: organizationId },
            select: leaveDetailsSelect,
        });
        if (!leave || leave.status === "pending") return;

        const employee = leave.employees.users;
        if (!employee?.is_active) return;

        const company = await getCompany(organizationId);
        const { dates, days } = describeLeaveDates(leave.start_date, leave.end_date);

        await withMailer(organizationId, (send) =>
            send({
                to: employee.email,
                ...leaveDecisionEmail({
                    name: employee.name,
                    companyName: company.name,
                    dashboardUrl: company.leaveUrl,
                    leave: {
                        leaveType: leave.leave_types.name,
                        dates,
                        days,
                        status: leave.status,
                        hrComment: leave.hr_comment,
                        managerComment: leave.manager_comment,
                        comment: leave.review_comment,
                    },
                }),
            })
        );
    } catch (error) {
        console.error("Leave decision email failed:", error.message);
    }
};

// ---------------------------------------------------------------- plan

// When the platform approves or rejects a plan change request: tell the
// admin who asked (or every admin, if they're no longer active). Goes
// through the company's own SMTP like every other email. Never throws.
export const notifyPlanRequestDecided = async (organizationId, requestId) => {
    try {
        const request = await prisma.plan_upgrade_requests.findFirst({
            where: { id: requestId, organization_id: organizationId },
            select: {
                status: true,
                decision_note: true,
                requested_plan: { select: { name: true } },
                requester: { select: { name: true, email: true, is_active: true } },
                organization: { select: { plan_ref: { select: { name: true } } } },
            },
        });
        if (!request || request.status === "pending") return;

        const recipients = request.requester?.is_active
            ? [request.requester]
            : await usersWithRole(organizationId, "admin", 0);
        if (recipients.length === 0) return;

        const company = await getCompany(organizationId);

        await withMailer(organizationId, async (send) => {
            for (const person of recipients) {
                await send({
                    to: person.email,
                    ...planRequestDecidedEmail({
                        name: person.name,
                        companyName: company.name,
                        planUrl: company.planUrl,
                        request: {
                            status: request.status,
                            planName: request.requested_plan.name,
                            previousPlanName: request.organization.plan_ref.name,
                            note: request.decision_note,
                        },
                    }),
                });
            }
            return true;
        });
    } catch (error) {
        console.error("Plan request decision email failed:", error.message);
    }
};
