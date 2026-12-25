
const jwt = require("jsonwebtoken");
const User = require("../models/User");

// ========================================
// AUTHENTICATE USER
// ========================================

async function authenticateToken(req, res, next) {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authentication required."
      });
    }

    const token = authHeader.split(" ")[1];

    // Verify token
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    // Get current user from MongoDB
    const user = await User.findById(decoded.userId)
      .select("-password");

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User account not found."
      });
    }

    // Block deactivated accounts.
    // Accounts created before isActive was added remain active.
    if (user.isActive === false) {
      return res.status(403).json({
        success: false,
        message: "Your account has been deactivated. Please contact the administrator."
      });
    }

    // Attach current database information
    req.user = user;
    req.userId = user._id;
    req.role = user.role;

    next();

  } catch (error) {

    if (
      error.name === "TokenExpiredError" ||
      error.name === "JsonWebTokenError"
    ) {
      return res.status(401).json({
        success: false,
        message: "Your session is invalid or expired. Please log in again."
      });
    }

    console.error("Authentication error:", error);

    return res.status(500).json({
      success: false,
      message: "Authentication server error."
    });
  }
}

// ========================================
// ADMIN ONLY
// ========================================

function adminOnly(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Admin privileges required."
    });
  }

  next();
}

// ========================================
// STAFF AND ADMIN
// ========================================

function staffOrAdmin(req, res, next) {
  if (
    !req.user ||
    !["admin", "staff"].includes(req.user.role)
  ) {
    return res.status(403).json({
      success: false,
      message: "Access denied."
    });
  }

  next();
}

// Export authentication and authorization
module.exports = authenticateToken;

module.exports.adminOnly = adminOnly;
module.exports.staffOrAdmin = staffOrAdmin;