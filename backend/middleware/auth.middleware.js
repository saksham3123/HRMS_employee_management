import jwt from "jsonwebtoken"
import prisma from "../config/prisma.js";
import { forOrganization } from "../config/tenant.js";

// The only requests allowed while must_change_password is true.
const ALLOWED_BEFORE_PASSWORD_CHANGE = new Set([
    "PUT /api/users/password",
]);

const authMiddleware = async (req, res, next) => {
    try {

        const authHeader = req.headers.authorization

        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                message: "No valid authorisation token provided "
            });
        }

        const token = authHeader.split(" ")[1];


        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET,
            { algorithms: ["HS256"] }
        )

        if (!decoded || !Number.isInteger(decoded.userId) || typeof decoded.role !== "string") {
            return res.status(401).json({
                message: "Invalid token payload",
            })
        }

       
       


        // Make sure the account still exists and hasn't been deactivated.
        const user = await prisma.users.findUnique({
            where: { id: decoded.userId },
            select: {
                is_active: true,
                organization_id: true,
                password_changed_at: true,
                must_change_password: true,
                organization: { select: { status: true } },
            },
        });

        
        if (!user || !user.is_active) {
            return res.status(401).json({
                message: "Account is inactive or no longer exists",
            });
        }

       


        // Tokens issued before the last password change or reset no longer
        // work, so it signs out every other device. iat is whole seconds, so
        // compare in milliseconds: a token from earlier in the same second as
        // the change is rejected too.
        if (
            user.password_changed_at &&
            typeof decoded.iat === "number" &&
            decoded.iat * 1000 < user.password_changed_at.getTime()
        ) {
            return res.status(401).json({
                message: "Your password was changed. Please sign in again.",
            });
        }

        if (user.organization.status !== "active") {
            return res.status(403).json({
                message: "Your organization's account is suspended",
            })
        }

        // Still on the password someone else chose (added by an admin or
        // imported): only changing it is allowed until they do. The code
        // tells the frontend to open the "Set your password" page.
        if (user.must_change_password && !ALLOWED_BEFORE_PASSWORD_CHANGE.has(`${req.method} ${req.originalUrl.split("?")[0]}`)) {
            return res.status(403).json({
                code: "PASSWORD_CHANGE_REQUIRED",
                message: "Please set your own password before continuing.",
            });
        }

         req.user = { ...decoded, organizationId: user.organization_id };

         req.db = forOrganization(user.organization_id)



        next();


    } catch (error) {


        if (
            error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError" ||
            error.name === "NotBeforeError"
        ) {
            return res.status(401).json({
                message: "Invalid or expired token",
            });
        }

        console.error("Authentication middleware error:", error);

        return res.status(500).json({
            message: "Authentication failed due to a server error",
        });
    }
}


export default authMiddleware;
