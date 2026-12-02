-- Personal Approve/Reject links sent in leave request emails.

-- CreateTable
CREATE TABLE "leave_action_tokens" (
    "id" SERIAL NOT NULL,
    "organization_id" INTEGER NOT NULL,
    "leave_request_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "step" VARCHAR(10) NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leave_action_tokens_pkey" PRIMARY KEY ("id"),
    -- Added by hand (Prisma can't express it): which decision the link gives.
    CONSTRAINT "leave_action_tokens_step_check" CHECK ("step" IN ('hr', 'manager'))
);

-- CreateIndex
CREATE UNIQUE INDEX "leave_action_tokens_token_hash_key" ON "leave_action_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "leave_action_tokens_leave_request_id_idx" ON "leave_action_tokens"("leave_request_id");

-- CreateIndex
CREATE INDEX "leave_action_tokens_organization_id_idx" ON "leave_action_tokens"("organization_id");

-- AddForeignKey
ALTER TABLE "leave_action_tokens" ADD CONSTRAINT "leave_action_tokens_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_action_tokens" ADD CONSTRAINT "leave_action_tokens_leave_request_id_fkey" FOREIGN KEY ("leave_request_id") REFERENCES "leave_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_action_tokens" ADD CONSTRAINT "leave_action_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
