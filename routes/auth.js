
const express = require("express");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const User = require("../models/User");

const router = express.Router();

/**
 * Generate JWT token
 */
const generateToken = (user) => {
  return jwt.sign(
    {
      userId: user._id,
      fullName: user.fullName,
      email: user.email,
      role: user.role || "staff",
    },
    process.env.JWT_SECRET,
    { expiresIn: "12h" }
  );
};

/* ============================================================
   SIGNUP
============================================================ */

router.post("/signup", async (req, res) => {
  const { fullName, email, password } = req.body;

  try {
    if (!fullName || !email || !password) {
      return res.status(400).json({
        success: false,
        error: "All fields are required"
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await User.findOne({
      email: normalizedEmail
    });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        error: "User already exists"
      });
    }

    // Public registration always creates staff accounts.
    const newUser = new User({
      fullName,
      email: normalizedEmail,
      password,
      role: "staff"
    });

    await newUser.save();

    const token = generateToken(newUser);

    return res.status(201).json({
      success: true,
      message: "User registered successfully",
      token,
      user: {
        _id: newUser._id,
        fullName: newUser.fullName,
        email: newUser.email,
        role: newUser.role
      }
    });

  } catch (error) {
    console.error("Signup error:", error);

    return res.status(500).json({
      success: false,
      error: "Unable to register user"
    });
  }
});


/* ============================================================
   LOGIN
============================================================ */

router.post("/login", async (req, res) => {
  const { email, password, isAdmin } = req.body;
  console.log("FULL LOGIN REQUEST BODY:", req.body);


  try {
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: "Email and password are required"
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Find account
    const user = await User.findOne({
      email: normalizedEmail
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        error: "Invalid email or password"
      });
    }

    // Verify password
    const isMatch = await bcrypt.compare(
      password,
      user.password
    );

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        error: "Invalid email or password"
      });
    }

    // Resolve role for existing accounts
    const userRole = user.role || "staff";

    console.log("ADMIN LOGIN DEBUG:", {
  email: normalizedEmail,
  databaseRole: user.role,
  resolvedRole: userRole,
  isAdmin: isAdmin,
  isAdminType: typeof isAdmin
});

    // Admin checkbox verification
    if (isAdmin === true && userRole !== "admin") {
      return res.status(403).json({
        success: false,
        error: "Access denied. You are not authorized as an administrator."
      });
    }

    // Generate token
    const token = generateToken({
      ...user.toObject(),
      role: userRole
    });

    return res.status(200).json({
      success: true,
      message: "Login successful",
      token,
      user: {
        _id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: userRole
      }
    });

  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      success: false,
      error: "Server error during login"
    });
  }
});


module.exports = router;
