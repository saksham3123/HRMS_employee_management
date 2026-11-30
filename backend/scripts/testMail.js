import "dotenv/config";
import prisma from "../config/prisma.js";
import { sendMail, verifyMailer } from "../config/mailer.js";

// Sends a test email through one company's saved SMTP settings.
//   node scripts/testMail.js <company-slug> you@example.com
// (Admins can do the same from Settings -> Email -> Send test email.)

const [slug, to] = process.argv.slice(2);

if (!slug || !to) {
    console.log("Usage: node scripts/testMail.js <company-slug> you@example.com");
    process.exit(1);
}

verifyMailer();

const organization = await prisma.organizations.findUnique({ where: { slug }, select: { id: true, name: true } });
if (!organization) {
    console.log(`No company with the slug "${slug}".`);
    process.exit(1);
}

const sent = await sendMail({
    organizationId: organization.id,
    to,
    subject: "PeopleDesk test email",
    text: `If you can read this, ${organization.name}'s PeopleDesk can send email.`,
    html: `<p>If you can read this, <strong>${organization.name}</strong>'s PeopleDesk can send email.</p>`,
});

console.log(sent
    ? `Test email sent to ${to} through ${organization.name}'s SMTP settings.`
    : `Not sent: ${organization.name} has no active SMTP settings, or sending failed (see the error above).`);
await prisma.$disconnect();
process.exit(sent ? 0 : 1);