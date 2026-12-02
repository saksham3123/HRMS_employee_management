import prisma from "../config/prisma.js";
import { getSeatUsage } from "../helpers/organization.helper.js";
import { notifyPlanRequestDecided } from "../helpers/notify.helper.js";

// Plan & billing (company admins) and plan upgrade requests.
// A company admin asks for another plan; a platform admin approves it (the
// company switches plan) or rejects it. One pending request per company,
// enforced by a partial unique index (see the migration).

const MAX_TEXT = 1000;

const toId = (value) => {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
};

// "" and whitespace become null; longer than MAX_TEXT is an error (undefined).
const optionalText = (value) => {
    if (value === undefined || value === null) return null;
    if (typeof value !== "string") return undefined;
    const text = value.trim();
    if (text.length > MAX_TEXT) return undefined;
    return text || null;
};

const planSelect = {
    id: true,
    code: true,
    name: true,
    description: true,
    price_monthly: true,
    price_yearly: true,
    max_employees: true,
    features: true,
    is_active: true,
};

const requestSelect = {
    id: true,
    status: true,
    message: true,
    decision_note: true,
    created_at: true,
    decided_at: true,
    requested_plan: { select: { id: true, code: true, name: true } },
    requester: { select: { name: true, email: true } },
};

// ---------------------------------------------------------------- company admin

// GET /api/admin/plan
// The current plan, seat usage, the plans on offer and this company's requests.
export const getPlanOverview = async (req, res) => {
    const organizationId = req.user.organizationId;

    try {
        const [organization, seats, plans, requests] = await Promise.all([
            prisma.organizations.findUnique({
                where: { id: organizationId },
                select: { plan_ref: { select: planSelect } },
            }),
            getSeatUsage(organizationId),
            prisma.plans.findMany({
                where: { is_active: true },
                select: planSelect,
                orderBy: [{ sort_order: "asc" }, { id: "asc" }],
            }),
            req.db.plan_upgrade_requests.findMany({
                select: requestSelect,
                orderBy: { created_at: "desc" },
                take: 10,
            }),
        ]);

        return res.status(200).json({
            plan: organization?.plan_ref ?? null,
            // remaining is Infinity for unlimited plans, which JSON can't carry.
            seats: { ...seats, remaining: seats.limit === null ? null : seats.remaining },
            plans,
            requests,
        });
    } catch (error) {
        console.error("Get plan overview error:", error);
        return res.status(500).json({ message: "Failed to load your plan" });
    }
};

// POST /api/admin/plan/upgrade-requests { planId, message? }
export const createUpgradeRequest = async (req, res) => {
    const organizationId = req.user.organizationId;
    const planId = toId(req.body?.planId);
    const message = optionalText(req.body?.message);

    if (!planId) {
        return res.status(400).json({ message: "Choose a plan" });
    }
    if (message === undefined) {
        return res.status(400).json({ message: `The message can be up to ${MAX_TEXT} characters` });
    }

    try {
        const [plan, organization, seats] = await Promise.all([
            prisma.plans.findFirst({ where: { id: planId, is_active: true }, select: planSelect }),
            prisma.organizations.findUnique({ where: { id: organizationId }, select: { plan: true } }),
            getSeatUsage(organizationId),
        ]);

        if (!plan) {
            return res.status(400).json({ message: "Choose a plan that is currently offered" });
        }
        if (plan.code === organization?.plan) {
            return res.status(400).json({ message: `You're already on the ${plan.name} plan` });
        }
        // A smaller plan than the seats in use would leave the company over its limit.
        if (plan.max_employees !== null && seats.used > plan.max_employees) {
            return res.status(400).json({
                message: `${plan.name} allows ${plan.max_employees} active users and you have ${seats.used}. Deactivate some users first, or choose a bigger plan.`,
            });
        }

        const pending = await req.db.plan_upgrade_requests.findFirst({
            where: { status: "pending" },
            select: { id: true },
        });
        if (pending) {
            return res.status(409).json({ message: "You already have a request waiting. You can send another once it's decided." });
        }

        const request = await req.db.plan_upgrade_requests.create({
            data: {
                requested_plan_id: plan.id,
                message,
                requested_by: req.user.userId,
            },
            select: requestSelect,
        });

        return res.status(201).json({
            message: "Request sent. We'll let you know once it's decided.",
            request,
        });
    } catch (error) {
        // Two requests at the same moment: the partial unique index stops the second.
        if (error.code === "P2002") {
            return res.status(409).json({ message: "You already have a request waiting. You can send another once it's decided." });
        }
        console.error("Create upgrade request error:", error);
        return res.status(500).json({ message: "Failed to send the request" });
    }
};

// ---------------------------------------------------------------- platform admin

const DECISIONS = ["approved", "rejected"];

// GET /api/platform/upgrade-requests?status=pending|approved|rejected
// No status = all of them, newest first.
export const listUpgradeRequests = async (req, res) => {
    const { status } = req.query;

    if (status !== undefined && !["pending", ...DECISIONS].includes(status)) {
        return res.status(400).json({ message: "Invalid status" });
    }

    try {
        const requests = await prisma.plan_upgrade_requests.findMany({
            where: status ? { status } : {},
            select: {
                ...requestSelect,
                organization: {
                    select: {
                        id: true,
                        name: true,
                        slug: true,
                        plan_ref: { select: { code: true, name: true, max_employees: true } },
                        _count: { select: { users: { where: { is_active: true } } } },
                    },
                },
                requested_plan: { select: { id: true, code: true, name: true, max_employees: true, is_active: true } },
                decider: { select: { name: true } },
            },
            orderBy: { created_at: "desc" },
            take: 200,
        });

        return res.status(200).json({
            requests: requests.map(({ organization: { _count, ...organization }, ...request }) => ({
                ...request,
                organization: { ...organization, active_users: _count.users },
            })),
        });
    } catch (error) {
        console.error("List upgrade requests error:", error);
        return res.status(500).json({ message: "Failed to load upgrade requests" });
    }
};

// PATCH /api/platform/upgrade-requests/:id { status: "approved" | "rejected", note? }
// Approving switches the company to the requested plan in the same transaction.
export const decideUpgradeRequest = async (req, res) => {
    const id = toId(req.params.id);
    const { status } = req.body ?? {};
    const note = optionalText(req.body?.note);

    if (!id) {
        return res.status(400).json({ message: "Invalid request ID" });
    }
    if (!DECISIONS.includes(status)) {
        return res.status(400).json({ message: "Status must be approved or rejected" });
    }
    if (note === undefined) {
        return res.status(400).json({ message: `The note can be up to ${MAX_TEXT} characters` });
    }

    try {
        const { code, body } = await prisma.$transaction(async (tx) => {
            const request = await tx.plan_upgrade_requests.findUnique({
                where: { id },
                select: {
                    organization_id: true,
                    requested_plan: { select: { code: true, name: true, is_active: true } },
                },
            });
            if (!request) {
                return { code: 404, body: { message: "Request not found" } };
            }

            // Only a pending request can be decided; the status check in the
            // where makes two platform admins deciding at once safe.
            const decided = await tx.plan_upgrade_requests.updateMany({
                where: { id, status: "pending" },
                data: {
                    status,
                    decision_note: note,
                    decided_by: req.platformAdmin.id,
                    decided_at: new Date(),
                },
            });
            if (decided.count === 0) {
                return { code: 409, body: { message: "This request has already been decided" } };
            }

            if (status === "approved") {
                // The plan may have been withdrawn since the request was sent.
                if (!request.requested_plan.is_active) {
                    throw Object.assign(new Error("plan inactive"), { planInactive: request.requested_plan.name });
                }
                await tx.organizations.update({
                    where: { id: request.organization_id },
                    data: { plan: request.requested_plan.code, updated_at: new Date() },
                });
            }

            return {
                code: 200,
                body: {
                    message: status === "approved"
                        ? `Approved. The company is now on ${request.requested_plan.name}.`
                        : "Request rejected.",
                    organizationId: request.organization_id,
                },
            };
        });

        if (code === 200) {
            notifyPlanRequestDecided(body.organizationId, id);
        }

        return res.status(code).json(body);
    } catch (error) {
        // Thrown inside the transaction so the decision is rolled back too.
        if (error.planInactive) {
            return res.status(409).json({
                message: `${error.planInactive} is no longer offered. Reactivate the plan first, or reject the request.`,
            });
        }
        console.error("Decide upgrade request error:", error);
        return res.status(500).json({ message: "Failed to save the decision" });
    }
};
