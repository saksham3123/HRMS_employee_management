CREATE TABLE "plan_checkout_orders" (
  "id" SERIAL NOT NULL,
  "razorpay_order_id" VARCHAR(80),
  "razorpay_payment_id" VARCHAR(80),
  "plan_code" VARCHAR(30) NOT NULL,
  "billing_period" VARCHAR(10) NOT NULL,
  "amount_paise" INTEGER NOT NULL,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
  "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
  "company_name" VARCHAR(150),
  "company_slug" VARCHAR(80),
  "admin_name" VARCHAR(150),
  "admin_email" VARCHAR(255),
  "admin_password_hash" VARCHAR(255),
  "organization_id" INTEGER,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "plan_checkout_orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "plan_checkout_orders_plan_code_fkey"
    FOREIGN KEY ("plan_code") REFERENCES "plans"("code") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "plan_checkout_orders_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "plan_checkout_orders_billing_period_check"
    CHECK ("billing_period" IN ('monthly', 'yearly')),
  CONSTRAINT "plan_checkout_orders_amount_paise_check"
    CHECK ("amount_paise" >= 0),
  CONSTRAINT "plan_checkout_orders_status_check"
    CHECK ("status" IN ('pending', 'paid', 'failed'))
);

CREATE UNIQUE INDEX "plan_checkout_orders_razorpay_order_id_key"
  ON "plan_checkout_orders"("razorpay_order_id");
CREATE UNIQUE INDEX "plan_checkout_orders_razorpay_payment_id_key"
  ON "plan_checkout_orders"("razorpay_payment_id");
CREATE UNIQUE INDEX "plan_checkout_orders_company_slug_key"
  ON "plan_checkout_orders"("company_slug");
CREATE UNIQUE INDEX "plan_checkout_orders_admin_email_key"
  ON "plan_checkout_orders"("admin_email");
CREATE INDEX "plan_checkout_orders_status_created_at_idx"
  ON "plan_checkout_orders"("status", "created_at");
