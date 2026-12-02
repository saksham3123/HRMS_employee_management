// HTML + plain-text emails. Every email has both: the HTML for normal mail
// apps, the text for apps that block HTML (and it helps keep out of spam).

// Names and company names come from users and spreadsheets, so they must be
// escaped before going into HTML (a name like "<script>" stays plain text).
export const escapeHtml = (value) =>
    String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

// Shared frame: simple table layout with inline styles, which is what
// Gmail and Outlook render reliably.
const layout = ({ heading, bodyHtml, companyName }) => `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 0;">
    <tr><td align="center">
      <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:12px;padding:32px;">
        <tr><td>
          <p style="margin:0 0 4px;font-size:13px;color:#64748b;">${escapeHtml(companyName)} · PeopleDesk</p>
          <h1 style="margin:0 0 20px;font-size:22px;">${heading}</h1>
          ${bodyHtml}
        </td></tr>
      </table>
      <p style="margin:16px 0 0;font-size:12px;color:#94a3b8;">This is an automatic email from PeopleDesk. Please don't reply to it.</p>
    </td></tr>
  </table>
</body>
</html>`;

const button = (url, label) =>
    `<p style="margin:24px 0;"><a href="${escapeHtml(url)}" style="background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;display:inline-block;">${escapeHtml(label)}</a></p>`;

// Welcome email for a new employee (added by an admin or imported from Excel).
export const welcomeEmail = ({ name, companyName, email, password, loginUrl }) => ({
    subject: `Welcome to ${companyName} on PeopleDesk`,
    text: [
        `Hi ${name},`,
        "",
        `An account has been created for you at ${companyName} on PeopleDesk, where you can mark attendance, apply for leave and see your details.`,
        "",
        `Sign in: ${loginUrl}`,
        `Email: ${email}`,
        `Temporary password: ${password}`,
        "",
        "Keep this password private. If you didn't expect this email, contact your HR team.",
    ].join("\n"),
    html: layout({
        companyName,
        heading: `Welcome, ${escapeHtml(name)}!`,
        bodyHtml: `
          <p style="margin:0 0 16px;line-height:1.5;">An account has been created for you at <strong>${escapeHtml(companyName)}</strong> on PeopleDesk, where you can mark attendance, apply for leave and see your details.</p>
          <table role="presentation" cellpadding="0" cellspacing="0" style="background:#f8fafc;border-radius:8px;padding:16px;width:100%;">
            <tr><td style="padding:4px 0;color:#64748b;width:170px;padding-right:12px;">Email</td><td style="padding:4px 0;"><strong>${escapeHtml(email)}</strong></td></tr>
            <tr><td style="padding:4px 0;color:#64748b;">Temporary password</td><td style="padding:4px 0;font-family:Consolas,monospace;font-size:15px;"><strong>${escapeHtml(password)}</strong></td></tr>
          </table>
          ${button(loginUrl, "Sign in to PeopleDesk")}
          <p style="margin:0;font-size:13px;color:#64748b;line-height:1.5;">Keep this password private. If you didn't expect this email, contact your HR team.</p>`,
    }),
});

// Password reset link (someone used "Forgot password?").
export const passwordResetEmail = ({ name, companyName, resetUrl, minutes }) => ({
    subject: `Reset your ${companyName} PeopleDesk password`,
    text: [
        `Hi ${name},`,
        "",
        `Someone asked to reset the password for your ${companyName} account on PeopleDesk.`,
        "",
        `Reset it here (works for ${minutes} minutes, once): ${resetUrl}`,
        "",
        "If you didn't ask for this, ignore this email: your password stays the same.",
    ].join("\n"),
    html: layout({
        companyName,
        heading: "Reset your password",
        bodyHtml: `
          <p style="margin:0 0 16px;line-height:1.5;">Hi ${escapeHtml(name)}, someone asked to reset the password for your <strong>${escapeHtml(companyName)}</strong> account on PeopleDesk.</p>
          ${button(resetUrl, "Choose a new password")}
          <p style="margin:0 0 12px;font-size:13px;color:#64748b;line-height:1.5;">The link works for ${minutes} minutes and only once. If the button doesn't work, copy this into your browser:<br><span style="word-break:break-all;color:#334155;">${escapeHtml(resetUrl)}</span></p>
          <p style="margin:0;font-size:13px;color:#64748b;line-height:1.5;">If you didn't ask for this, ignore this email: your password stays the same.</p>`,
    }),
});

// Two buttons side by side (Approve / Reject).
const actionButtons = (actions) =>
    `<p style="margin:24px 0;">${actions
        .map(
            ({ url, label, color }) =>
                `<a href="${escapeHtml(url)}" style="background:${color};color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:bold;display:inline-block;margin:0 8px 8px 0;">${escapeHtml(label)}</a>`
        )
        .join("")}</p>`;

// Label/value rows for leave details.
const detailRows = (rows) =>
    `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 8px;font-size:14px;border-collapse:collapse;">${rows
        .filter(([, value]) => value)
        .map(
            ([label, value]) =>
                `<tr><td style="padding:6px 12px 6px 0;color:#64748b;white-space:nowrap;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:6px 0;color:#0f172a;">${escapeHtml(value)}</td></tr>`
        )
        .join("")}</table>`;

const STEP_NAMES = { hr: "HR", manager: "manager" };

// To the manager or an HR person when someone applies for leave.
// leave: { employeeName, leaveType, dates, days, reason }
export const leaveRequestEmail = ({
    approverName,
    companyName,
    step,
    leave,
    approveUrl,
    rejectUrl,
    dashboardUrl,
    expiresOn,
}) => ({
    subject: `Leave request: ${leave.employeeName}, ${leave.dates}`,
    text: [
        `Hi ${approverName},`,
        "",
        `${leave.employeeName} has asked for leave. You're asked for the ${STEP_NAMES[step]} decision.`,
        "",
        `Type: ${leave.leaveType}`,
        `Dates: ${leave.dates} (${leave.days})`,
        `Reason: ${leave.reason}`,
        "",
        `Approve: ${approveUrl}`,
        `Reject: ${rejectUrl}`,
        `Or review it on your dashboard: ${dashboardUrl}`,
        "",
        "The leave is approved only when both HR and the manager approve.",
        `You'll be asked to sign in first. These links are personal to you, work once, and expire on ${expiresOn}.`,
    ].join("\n"),
    html: layout({
        companyName,
        heading: "Leave request",
        bodyHtml: `
          <p style="margin:0 0 16px;line-height:1.5;">Hi ${escapeHtml(approverName)}, <strong>${escapeHtml(leave.employeeName)}</strong> has asked for leave. You're asked for the <strong>${STEP_NAMES[step]}</strong> decision.</p>
          ${detailRows([
              ["Type", leave.leaveType],
              ["Dates", `${leave.dates} (${leave.days})`],
              ["Reason", leave.reason],
          ])}
          ${actionButtons([
              { url: approveUrl, label: "Approve", color: "#16a34a" },
              { url: rejectUrl, label: "Reject", color: "#dc2626" },
          ])}
          <p style="margin:0 0 12px;font-size:13px;color:#64748b;line-height:1.5;">You'll see the details once more and confirm before anything is saved. The leave is approved only when both HR and the manager approve. You can also <a href="${escapeHtml(dashboardUrl)}" style="color:#2563eb;">review it on your dashboard</a>.</p>
          <p style="margin:0;font-size:13px;color:#64748b;line-height:1.5;">You'll be asked to sign in first. These links are personal to you, work once, and expire on ${escapeHtml(expiresOn)}.</p>`,
    }),
});

const RESULT_WORDS = {
    approved: { subject: "approved", heading: "Your leave is approved", color: "#16a34a" },
    rejected: { subject: "not approved", heading: "Your leave wasn't approved", color: "#dc2626" },
    cancelled: { subject: "cancelled", heading: "Your leave was cancelled", color: "#64748b" },
};

// To the employee once the request is decided.
// leave: { leaveType, dates, days, status, hrComment, managerComment, comment }
export const leaveDecisionEmail = ({ name, companyName, leave, dashboardUrl }) => {
    const words = RESULT_WORDS[leave.status];
    const comments = [
        ["HR", leave.hrComment],
        ["Manager", leave.managerComment],
        ["Note", leave.status === "cancelled" ? leave.comment : null],
    ].filter(([, value]) => value);

    return {
        subject: `Your leave (${leave.dates}) was ${words.subject}`,
        text: [
            `Hi ${name},`,
            "",
            `Your ${leave.leaveType} leave for ${leave.dates} (${leave.days}) was ${words.subject}.`,
            ...comments.map(([who, text]) => `${who}: ${text}`),
            "",
            `See your leave: ${dashboardUrl}`,
        ].join("\n"),
        html: layout({
            companyName,
            heading: `<span style="color:${words.color};">${words.heading}</span>`,
            bodyHtml: `
          <p style="margin:0 0 16px;line-height:1.5;">Hi ${escapeHtml(name)}, your leave request was <strong>${words.subject}</strong>.</p>
          ${detailRows([
              ["Type", leave.leaveType],
              ["Dates", `${leave.dates} (${leave.days})`],
              ...comments.map(([who, text]) => [`${who} said`, text]),
          ])}
          ${button(dashboardUrl, "See your leave")}`,
        }),
    };
};

// To the company admin once the platform decides their plan change request.
// request: { status, planName, previousPlanName, note }
export const planRequestDecidedEmail = ({ name, companyName, request, planUrl }) => {
    const approved = request.status === "approved";
    const subject = approved
        ? `Your plan is now ${request.planName}`
        : `Your request for the ${request.planName} plan wasn't approved`;

    return {
        subject,
        text: [
            `Hi ${name},`,
            "",
            approved
                ? `Your request was approved: ${companyName} is now on the ${request.planName} plan.`
                : `Your request to move ${companyName} to the ${request.planName} plan wasn't approved. You're still on ${request.previousPlanName}.`,
            ...(request.note ? [`Note: ${request.note}`] : []),
            "",
            `See your plan: ${planUrl}`,
        ].join("\n"),
        html: layout({
            companyName,
            heading: `<span style="color:${approved ? "#16a34a" : "#dc2626"};">${escapeHtml(subject)}</span>`,
            bodyHtml: `
          <p style="margin:0 0 16px;line-height:1.5;">Hi ${escapeHtml(name)}, ${
              approved
                  ? `your request was approved. <strong>${escapeHtml(companyName)}</strong> is now on the <strong>${escapeHtml(request.planName)}</strong> plan.`
                  : `your request to move to the <strong>${escapeHtml(request.planName)}</strong> plan wasn't approved. You're still on ${escapeHtml(request.previousPlanName)}.`
          }</p>
          ${detailRows([["Note", request.note]])}
          ${button(planUrl, "See your plan")}`,
        }),
    };
};
