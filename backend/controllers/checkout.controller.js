import bcrypt from "bcrypt";
import prisma from "../config/prisma.js";
import crypto from "node:crypto";
import { getTodayText } from "../config/time.js";

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const reservedSlugs = new Set([
  "admin", "api", "app", "assets", "dashboard", "get-started",
  "login", "logout", "platform", "profile", "user", "www",
]);

export const createPlanOrder = async (req, res) => {
  const { plan, billing, company, admin } = req.body ?? {};

  const slug = company?.slug?.trim().toLowerCase();
  const email = admin?.email?.trim().toLowerCase();

  if (!["monthly", "yearly"].includes(billing)) {
    return res.status(400).json({ message: "Choose monthly or yearly billing." });
  }

  if (
    typeof slug !== "string" ||
    slug.length < 3 ||
    slug.length > 60 ||
    !slugPattern.test(slug) ||
    reservedSlugs.has(slug)
  ) {
    return res.status(400).json({ message: "Choose a valid workspace ID." });
  }

  if (!company?.name?.trim() || !admin?.name?.trim()) {
    return res.status(400).json({ message: "Company and admin names are required." });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? "")) {
    return res.status(400).json({ message: "Enter a valid email address." });
  }

  if (typeof admin?.password !== "string" || admin.password.length < 8) {
    return res.status(400).json({ message: "Password must be at least 8 characters." });
  }

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  let checkoutId = null;

  try {
    const now = new Date();

    // Expired checkouts no longer reserve their workspace ID or email.
    await prisma.plan_checkout_orders.updateMany({
      where: { status: "pending", expires_at: { lte: now } },
      data: {
        status: "failed",
        company_name: null,
        company_slug: null,
        admin_name: null,
        admin_email: null,
        admin_password_hash: null,
      },
    });

    const selectedPlan = await prisma.plans.findFirst({
      where: { code: plan, is_active: true },
      select: {
        code: true,
        name: true,
        price_monthly: true,
        price_yearly: true,
      },
    });

    if (!selectedPlan) {
      return res.status(400).json({ message: "That plan is not currently available." });
    }

    const priceRupees =
      billing === "yearly"
        ? selectedPlan.price_yearly
        : selectedPlan.price_monthly;

    if (!Number.isSafeInteger(priceRupees) || priceRupees < 0) {
      return res.status(400).json({
        message: "This plan has an invalid price.",
      });
    }

    const [existingCompany, existingUser, pendingCheckout] = await Promise.all([
      prisma.organizations.findUnique({
        where: { slug },
        select: { id: true },
      }),
      prisma.users.findFirst({
        where: { email: { equals: email, mode: "insensitive" } },
        select: { id: true },
      }),
      prisma.plan_checkout_orders.findFirst({
        where: {
          status: "pending",
          expires_at: { gt: now },
          OR: [{ company_slug: slug }, { admin_email: email }],
        },
      }),
    ]);

    if (existingCompany) {
      return res.status(409).json({ message: "That workspace ID is already in use." });
    }

    if (existingUser) {
      return res.status(409).json({ message: "That email is already registered." });
    }

    if (pendingCheckout) {
      const matchesSignup =
        pendingCheckout.company_slug === slug &&
        pendingCheckout.admin_email === email;
      const passwordMatches =
        typeof pendingCheckout.admin_password_hash === "string" &&
        await bcrypt.compare(admin.password, pendingCheckout.admin_password_hash);

      if (
        !matchesSignup ||
        !passwordMatches ||
        pendingCheckout.plan_code !== selectedPlan.code ||
        pendingCheckout.billing_period !== billing ||
        !pendingCheckout.razorpay_order_id
      ) {
        return res.status(409).json({
          message:
            "A checkout is already pending for this workspace or email. Check your details and try again.",
        });
      }

      if (!keyId?.startsWith("rzp_test_") || !keySecret) {
        return res.status(503).json({
          message: "Razorpay test keys are not configured.",
        });
      }

      return res.status(200).json({
        keyId,
        orderId: pendingCheckout.razorpay_order_id,
        amount: pendingCheckout.amount_paise,
        currency: pendingCheckout.currency,
        planName: selectedPlan.name,
      });
    }

    const passwordHash = await bcrypt.hash(admin.password, 10);

    if (priceRupees === 0) {
  const created = await prisma.$transaction(async (tx) => {
    const adminRole = await tx.roles.findUnique({
      where: { name: "admin" },
      select: { id: true },
    });

    if (!adminRole) throw new Error('Role "admin" does not exist.');

    const organization = await tx.organizations.create({
      data: {
        name: company.name.trim(),
        slug,
        plan: selectedPlan.code,
      },
    });

    const user = await tx.users.create({
      data: {
        name: admin.name.trim(),
        email,
        password: passwordHash,
        must_change_password: true,
        organization_id: organization.id,
      },
      select: { id: true },
    });

    const today = await getTodayText(tx);

    await tx.employees.create({
      data: {
        user_id: user.id,
        employee_number: `EMP-${String(user.id).padStart(4, "0")}`,
        joining_date: new Date(`${today}T00:00:00.000Z`),
        organization_id: organization.id,
      },
    });

    await tx.user_roles.create({
      data: { user_id: user.id, role_id: adminRole.id },
    });

    await tx.leave_types.createMany({
      data: ["Annual Leave", "Sick Leave", "Personal Leave"].map((name) => ({
        name,
        organization_id: organization.id,
      })),
    });

    return { slug: organization.slug };
  });

  return res.status(201).json({ free: true, slug: created.slug });
}

    // Keep free signup available without payment-gateway credentials.
    // Paid checkout only accepts test keys in this integration.
    if (!keyId?.startsWith("rzp_test_") || !keySecret) {
      return res.status(503).json({ message: "Razorpay test keys are not configured." });
    }

    const checkout = await prisma.plan_checkout_orders.create({
      data: {
        plan_code: selectedPlan.code,
        billing_period: billing,
        amount_paise: priceRupees * 100,
        company_name: company.name.trim(),
        company_slug: slug,
        admin_name: admin.name.trim(),
        admin_email: email,
        admin_password_hash: passwordHash,
        expires_at: new Date(Date.now() + 30 * 60 * 1000),
      },
      select: { id: true },
    });

    checkoutId = checkout.id;

    const razorpayResponse = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization:
          "Basic " +
          Buffer.from(`${keyId}:${keySecret}`).toString("base64"),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: priceRupees * 100,
        currency: "INR",
        receipt: `pd-${checkout.id}`,
        notes: {
          checkout_id: String(checkout.id),
          plan: selectedPlan.code,
        },
      }),
    });

    const razorpayOrder = await razorpayResponse.json();

    if (!razorpayResponse.ok) {
      throw new Error("Razorpay could not create the order.");
    }

    await prisma.plan_checkout_orders.update({
      where: { id: checkout.id },
      data: { razorpay_order_id: razorpayOrder.id },
    });

    return res.status(201).json({
      keyId,
      orderId: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      planName: selectedPlan.name,
    });

 } catch (error) {
  if (checkoutId) {
    await prisma.plan_checkout_orders
      .update({
        where: { id: checkoutId },
        data: {
          status: "failed",
          company_name: null,
          company_slug: null,
          admin_name: null,
          admin_email: null,
          admin_password_hash: null,
        },
      })
      .catch((cleanupError) => {
        console.error("Checkout cleanup failed:", cleanupError.message);
      });
  }

  if (error.code === "P2002") {
    return res.status(409).json({
      message: "That workspace ID or email is already in use or has a pending checkout.",
    });
  }

  console.error("Create plan order error:", error.message);
  return res.status(500).json({ message: "Could not start checkout." });
}
};



export const verifyPlanPayment = async (req, res) => {
  const {
    razorpay_order_id: orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: signature,
  } = req.body ?? {};

  if (
    typeof orderId !== "string" ||
    typeof paymentId !== "string" ||
    typeof signature !== "string" ||
    !/^[a-f\d]{64}$/i.test(signature)
  ) {
    return res.status(400).json({ message: "Payment confirmation is incomplete." });
  }

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  if (!keyId?.startsWith("rzp_test_") || !keySecret) {
    return res.status(503).json({ message: "Razorpay test keys are not configured." });
  }

  const expected = crypto
    .createHmac("sha256", keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest();

  const received = Buffer.from(signature, "hex");

  if (
    received.length !== expected.length ||
    !crypto.timingSafeEqual(received, expected)
  ) {
    return res.status(400).json({ message: "Payment verification failed." });
  }

  try {
    const checkout = await prisma.plan_checkout_orders.findUnique({
      where: { razorpay_order_id: orderId },
      include: {
        organization: { select: { slug: true } },
      },
    });

    if (!checkout) {
      return res.status(404).json({ message: "Checkout order was not found." });
    }

    if (checkout.status === "paid" && checkout.organization) {
      return res.status(200).json({
        verified: true,
        slug: checkout.organization.slug,
      });
    }

    if (checkout.status !== "pending") {
      return res.status(409).json({ message: "This checkout is no longer pending." });
    }

    // The signed confirmation is valid. Reserve the signup details through
    // capture and provisioning, including when verification needs a retry.
    const reservation = await prisma.plan_checkout_orders.updateMany({
      where: { id: checkout.id, status: "pending" },
      data: { expires_at: new Date(Date.now() + 30 * 60 * 1000) },
    });
    if (reservation.count === 0) {
      const completedCheckout = await prisma.plan_checkout_orders.findFirst({
        where: { id: checkout.id, status: "paid" },
        select: { organization: { select: { slug: true } } },
      });
      if (completedCheckout?.organization) {
        return res.status(200).json({ verified: true, slug: completedCheckout.organization.slug });
      }
      return res.status(409).json({ message: "This checkout is no longer pending." });
    }

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const paymentResponse = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
      { headers: { Authorization: `Basic ${auth}` } }
    );

    let payment = await paymentResponse.json();

    if (
      !paymentResponse.ok ||
      payment.order_id !== orderId ||
      payment.amount !== checkout.amount_paise ||
      payment.currency !== checkout.currency
    ) {
      return res.status(400).json({ message: "Payment does not match this order." });
    }

    if (payment.status === "authorized") {
      await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/capture`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${auth}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            amount: checkout.amount_paise,
            currency: checkout.currency,
          }),
        }
      );

      // Another verification request may have captured the same payment.
      const refreshedResponse = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
        { headers: { Authorization: `Basic ${auth}` } }
      );
      payment = await refreshedResponse.json();
    }

    if (payment.status !== "captured") {
      return res.status(402).json({ message: "Payment is not captured yet." });
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM plan_checkout_orders WHERE id = ${checkout.id} FOR UPDATE
      `;
      const current = await tx.plan_checkout_orders.findUnique({
        where: { id: checkout.id },
        include: { organization: { select: { slug: true } } },
      });

      if (current.status === "paid" && current.organization) {
        return { slug: current.organization.slug };
      }
      if (current.status !== "pending") return null;

      const [slugTaken, emailTaken] = await Promise.all([
        tx.organizations.findUnique({
          where: { slug: current.company_slug },
          select: { id: true },
        }),
        tx.users.findFirst({
          where: { email: { equals: current.admin_email, mode: "insensitive" } },
          select: { id: true },
        }),
      ]);

      if (slugTaken || emailTaken) {
        throw new Error("The workspace ID or email is already in use.");
      }

      const adminRole = await tx.roles.findUnique({
        where: { name: "admin" },
        select: { id: true },
      });

      if (!adminRole) throw new Error('Role "admin" does not exist.');

      const organization = await tx.organizations.create({
        data: {
          name: current.company_name,
          slug: current.company_slug,
          plan: current.plan_code,
        },
      });

      const user = await tx.users.create({
        data: {
          name: current.admin_name,
          email: current.admin_email,
          password: current.admin_password_hash,
          must_change_password: true,
          organization_id: organization.id,
        },
      });

      const today = await getTodayText(tx);

      await tx.employees.create({
        data: {
          user_id: user.id,
          employee_number: `EMP-${String(user.id).padStart(4, "0")}`,
          joining_date: new Date(`${today}T00:00:00.000Z`),
          organization_id: organization.id,
        },
      });

      await tx.user_roles.create({
        data: { user_id: user.id, role_id: adminRole.id },
      });

      await tx.leave_types.createMany({
        data: ["Annual Leave", "Sick Leave", "Personal Leave"].map((name) => ({
          name,
          organization_id: organization.id,
        })),
      });

      await tx.plan_checkout_orders.update({
        where: { id: current.id },
        data: {
          status: "paid",
          razorpay_payment_id: paymentId,
          organization_id: organization.id,
          company_name: null,
          company_slug: null,
          admin_name: null,
          admin_email: null,
          admin_password_hash: null,
        },
      });

      return { slug: organization.slug };
    });

    if (!result) {
      return res.status(409).json({ message: "This checkout is no longer pending." });
    }
    return res.status(200).json({ verified: true, slug: result.slug });
  } catch (error) {
    console.error("Verify plan payment error:", error.message);
    return res.status(500).json({
      message: "Payment was received, but account setup failed. Contact support.",
    });
  }
};


export const cancelPlanOrder = async (req, res) => {
  const { orderId } = req.body ?? {};

  if (typeof orderId !== "string" || !orderId) {
    return res.status(400).json({ message: "Order ID is required." });
  }

  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  if (!keyId?.startsWith("rzp_test_") || !keySecret) {
    return res.status(503).json({ message: "Razorpay test keys are not configured." });
  }

  try {
    const checkout = await prisma.plan_checkout_orders.findUnique({
      where: { razorpay_order_id: orderId },
    });

    if (!checkout || checkout.status !== "pending") {
      return res.status(200).json({ cancelled: true });
    }

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const response = await fetch(
      `https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`,
      { headers: { Authorization: `Basic ${auth}` } }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(502).json({ message: "Could not check the payment status." });
    }

    const paymentInProgress = data.items?.some((payment) =>
      ["authorized", "captured"].includes(payment.status)
    );

    if (paymentInProgress) {
      return res.status(409).json({
        message: "A payment is in progress. Finish verification before closing checkout.",
      });
    }

    // Closing the payment window does not cancel the provider order. Keep
    // signup details available for a payment that reaches the provider later.
    return res.status(200).json({ cancelled: true, resumable: true });
  } catch (error) {
    console.error("Cancel checkout error:", error.message);
    return res.status(500).json({ message: "Could not cancel this checkout." });
  }
};
