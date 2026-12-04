import prisma from "../config/prisma.js";
import { forOrganization } from "../config/tenant.js";
import { decideLeaveRequest } from "./leave.controller.js";
import { describeLeaveDates, hashLeaveToken, notifyLeaveDecided } from "../helpers/notify.helper.js";
import { userHasRole } from "../middleware/permission.middleware.js";

// The Approve/Reject links in leave request emails. Two things are needed:
// the personal link AND being signed in as the person it was emailed to
// (auth middleware on the routes). So a forwarded or leaked email is no use
// without that person's password, and a password is no use without the link.
// Opening a link only SHOWS the request (POST /view); nothing is decided
// until the person presses Confirm on that page (POST /decide). Email
// security scanners open links on their own, so a link that decided on
// opening would approve leave by itself.
// Tokens travel in the request body, not the URL, so they don't end up in
// server logs.

const LINK_PROBLEM = "This link doesn't work any more. Open the request from your dashboard instead.";
// Doesn't say who the link is for: whoever is signed in may not be allowed to know.
const WRONG_PERSON = "This link was sent to someone else. Sign in with the account it was emailed to.";

// Finds the link and checks it's still usable and belongs to the signed-in
// user. Returns { link } or { problem, code }.
const findLink = async (token, userId) => {
    if (typeof token !== "string" || token.length < 20 || token.length > 200) {
        return { problem: LINK_PROBLEM, code: 404 };
    }

    const link = await prisma.leave_action_tokens.findUnique({
    
        where: { token_hash: hashLeaveToken(token) },
        select: {
            id: true,
            organization_id: true,
            leave_request_id: true,
            user_id: true,
            step: true,
            expires_at: true,
            used_at: true,
            user: { select: { name: true, is_active: true, organization_id: true } },
            organization: { select: { name: true, slug: true, status: true } },
        },
    });

    if (
        !link ||
        !link.user.is_active ||
        link.user.organization_id !== link.organization_id ||
        link.organization.status !== "active"
    ) {
        return { problem: LINK_PROBLEM, code: 404 };
    }

    if (link.user_id !== userId) {
        return { problem: WRONG_PERSON, code: 403 };
    }

    return { link };
};

// What the confirm page shows. Also says whether this person can still
// decide, and if not, why (already decided, link used or expired...).
const describeRequest = async (link) => {
    const leave = await prisma.leave_requests.findFirst({
        where: { id: link.leave_request_id, organization_id: link.organization_id },
        select: {
            start_date: true,
            end_date: true,
            reason: true,
            status: true,
            hr_status: true,
            manager_status: true,
            hr_reviewer: { select: { name: true } },
            manager_reviewer: { select: { name: true } },
            leave_types: { select: { name: true } },
            employees: { select: { users: { select: { name: true } } } },
        },
    });
    if (!leave) return null;

    const stepStatus = link.step === "hr" ? leave.hr_status : leave.manager_status;
    const stepReviewer = link.step === "hr" ? leave.hr_reviewer?.name : leave.manager_reviewer?.name;

    let notice = null;
    if (leave.status !== "pending") {
        notice = `This request is already ${leave.status}.`;
    } else if (stepStatus !== "pending") {
        notice = `The ${link.step === "hr" ? "HR" : "manager"} decision was already given${
            stepReviewer ? ` by ${stepReviewer}` : ""
        } (${stepStatus}).`;
    } else if (link.used_at) {
        notice = "This link has already been used.";
    } else if (link.expires_at <= new Date()) {
        notice = "This link has expired. Open the request from your dashboard instead.";
    }

    const { dates, days } = describeLeaveDates(leave.start_date, leave.end_date);

    return {
        request: {
            employee_name: leave.employees.users.name,
            leave_type: leave.leave_types.name,
            dates,
            days,
            reason: leave.reason,
            status: leave.status,
            hr_status: leave.hr_status,
            manager_status: leave.manager_status,
        },
        approver: { name: link.user.name, step: link.step },
        company: { name: link.organization.name, slug: link.organization.slug },
        can_decide: notice === null,
        notice,
    };
};

// POST /api/leave-actions/view  { token }
export const viewLeaveAction = async (req, res) => {
    try {
        const { link, problem, code } = await findLink(req.body?.token, req.user.userId);
        if (problem) return res.status(code).json({ message: problem });

        const details = await describeRequest(link);
        if (!details) return res.status(404).json({ message: LINK_PROBLEM });

        if (await userHasRole(req.user.userId, "admin")) {
            details.can_decide = false;
            details.notice = "Administrators can view leave status but cannot approve or reject requests.";
        }

        return res.status(200).json(details);
    } catch (error) {
        console.error("View leave action error:", error);
        return res.status(500).json({ message: "Couldn't open this request. Try again in a moment." });
    }
};

// POST /api/leave-actions/decide  { token, decision: "approved" | "rejected", comment? }
export const decideLeaveAction = async (req, res) => {
    try {
        const { decision, comment = "" } = req.body ?? {};

        if (!["approved", "rejected"].includes(decision)) {
            return res.status(400).json({ message: "Choose approve or reject" });
        }
        if (typeof comment !== "string" || comment.length > 1000) {
            return res.status(400).json({ message: "Comment must be at most 1000 characters" });
        }

        const { link, problem, code: problemCode } = await findLink(req.body?.token, req.user.userId);
        if (problem) return res.status(problemCode).json({ message: problem });

        // Claim the link first, so clicking Confirm twice can't decide twice.
        const claimed = await prisma.leave_action_tokens.updateMany({
            where: { id: link.id, used_at: null, expires_at: { gt: new Date() } },
            data: { used_at: new Date() },
        });
        if (claimed.count !== 1) {
            const details = await describeRequest(link);
            return res.status(409).json({ message: details?.notice ?? LINK_PROBLEM });
        }

        // Exactly the same rules as the dashboard, for this link's step only
        // (still their direct report / still HR, not their own request, etc.).
        let result;
        try {
            result = await decideLeaveRequest(forOrganization(link.organization_id), {
                organizationId: link.organization_id,
                requestId: link.leave_request_id,
                reviewerId: link.user_id,
                status: decision,
                comment: comment.trim() || null,
                onlyStep: link.step,
            });
        } catch (error) {
            // Nothing was saved (the decision runs in a transaction): give the
            // link back so they can try again.
            await prisma.leave_action_tokens.update({ where: { id: link.id }, data: { used_at: null } });
            throw error;
        }
        const { code, body } = result;

        if (code !== 200) {
            return res.status(code).json({ message: body.message });
        }

        // That decision is given: the other HR people's links for it are done.
        await prisma.leave_action_tokens.updateMany({
            where: { leave_request_id: link.leave_request_id, step: link.step, used_at: null },
            data: { used_at: new Date() },
        });

        if (body.leaveRequest.status !== "pending") {
            notifyLeaveDecided(link.organization_id, link.leave_request_id);
        }

        return res.status(200).json({ message: body.message, status: body.leaveRequest.status });
    } catch (error) {
        console.error("Decide leave action error:", error);
        return res.status(500).json({ message: "Couldn't save your decision. Try again in a moment." });
    }
};
