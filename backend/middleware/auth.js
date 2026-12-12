const User = require("../models/User");
const { verifyToken } = require("../utils/auth");

async function requireAuth(req, res, next) {
    try {
        const authHeader = req.headers.authorization || "";
        const [scheme, token] = authHeader.split(" ");

        if (scheme !== "Bearer" || !token) {
            return res.status(401).json({
                message: "Authentication required",
                error: "Please log in to continue."
            });
        }

        const payload = verifyToken(token);
        const user = await User.findById(payload.sub).select("_id name email");
        if (!user) {
            return res.status(401).json({
                message: "Authentication required",
                error: "Account no longer exists. Please log in again."
            });
        }

        req.user = user;
        next();
    } catch {
        return res.status(401).json({
            message: "Authentication failed",
            error: "Invalid or expired session. Please log in again."
        });
    }
}

module.exports = requireAuth;
