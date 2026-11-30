import prisma from "../config/prisma.js";
import { withMailer } from "../config/mailer.js";
import { passwordResetEmail, welcomeEmail } from "./emailTemplates.js";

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
