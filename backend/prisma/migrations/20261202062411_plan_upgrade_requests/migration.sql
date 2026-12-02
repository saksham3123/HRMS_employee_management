-- CreateTable
CREATE TABLE "plan_upgrade_requests" (
    "id" SERIAL NOT NULL,
    "organization_id" INTEGER NOT NULL,
    "requested_plan_id" INTEGER NOT NULL,
    "message" VARCHAR(1000),
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "requested_by" INTEGER,
    "decided_by" INTEGER,
    "decision_note" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(6),

    CONSTRAINT "plan_upgrade_requests_pkey" PRIMARY KEY ("id"),
    -- Added by hand (Prisma can't express these).
    CONSTRAINT "plan_upgrade_requests_status_check" CHECK ("status" IN ('pending', 'approved', 'rejected')),
    -- A decided request always has a decision time; a pending one never does.
    CONSTRAINT "plan_upgrade_requests_decided_check" CHECK (("status" = 'pending') = ("decided_at" IS NULL))
);

-- Added by hand: only one pending request per company at a time.
CREATE UNIQUE INDEX "plan_upgrade_requests_one_pending_key" ON "plan_upgrade_requests"("organization_id") WHERE "status" = 'pending';

-- CreateIndex
CREATE INDEX "plan_upgrade_requests_organization_id_idx" ON "plan_upgrade_requests"("organization_id");

-- CreateIndex
CREATE INDEX "plan_upgrade_requests_status_created_at_idx" ON "plan_upgrade_requests"("status", "created_at");

-- AddForeignKey
ALTER TABLE "plan_upgrade_requests" ADD CONSTRAINT "plan_upgrade_requests_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_upgrade_requests" ADD CONSTRAINT "plan_upgrade_requests_requested_plan_id_fkey" FOREIGN KEY ("requested_plan_id") REFERENCES "plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_upgrade_requests" ADD CONSTRAINT "plan_upgrade_requests_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_upgrade_requests" ADD CONSTRAINT "plan_upgrade_requests_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "platform_admins"("id") ON DELETE SET NULL ON UPDATE CASCADE;
