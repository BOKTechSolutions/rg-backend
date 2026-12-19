
const express = require("express");
const multer = require("multer");
const { v2: cloudinary } = require("cloudinary");
const { CloudinaryStorage } = require("multer-storage-cloudinary");
const User = require("../models/User");

const router = express.Router();

// ==========================================
// CLOUDINARY CONFIGURATION
// ==========================================

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const storage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: "profile-images",
    allowed_formats: ["jpg", "jpeg", "png", "webp"],
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
});

// ==========================================
// GET USER PROFILE
// GET /api/user/:userId
// ==========================================

router.get("/:userId", async (req, res) => {
  try {
    // Users can only access their own profile
    if (String(req.userId) !== req.params.userId) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to access this profile.",
      });
    }

    const user = await User.findById(req.userId).select("-password");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    return res.json({
      success: true,
      user,
    });

  } catch (error) {
    console.error("Load profile error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load profile.",
    });
  }
});

// ==========================================
// UPDATE USER PROFILE
// PUT /api/user/:userId
// ==========================================

router.put("/:userId", async (req, res) => {
  try {
    if (String(req.userId) !== req.params.userId) {
      return res.status(403).json({
        success: false,
        message: "You cannot update another user's profile.",
      });
    }

    const { fullName, email, phone } = req.body;

    if (!fullName?.trim() || !email?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Full name and email are required.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await User.findOne({
      email: normalizedEmail,
      _id: { $ne: req.userId },
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "This email is already registered.",
      });
    }

    const user = await User.findById(req.userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    user.fullName = fullName.trim();
    user.email = normalizedEmail;
    user.phone = phone ? phone.trim() : "";

    await user.save();

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      user: {
        _id: user._id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        profileImage: user.profileImage,
        twoFactorEnabled: user.twoFactorEnabled,
      },
    });

  } catch (error) {
    console.error("Update profile error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "This email is already in use.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Failed to update profile.",
    });
  }
});

// ==========================================
// UPLOAD PROFILE IMAGE
// POST /api/user/upload-profile-image
// ==========================================

router.post(
  "/upload-profile-image",
  upload.single("profileImage"),
  async (req, res) => {
    try {
      if (!req.file || !req.file.path) {
        return res.status(400).json({
          success: false,
          message: "Please select an image.",
        });
      }

      const user = await User.findByIdAndUpdate(
        req.userId,
        { profileImage: req.file.path },
        { new: true }
      );

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User not found.",
        });
      }

      return res.json({
        success: true,
        message: "Profile image updated successfully.",
        imageUrl: user.profileImage,
      });

    } catch (error) {
      console.error("Image upload error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to upload profile image.",
      });
    }
  }
);

// ==========================================
// CHANGE PASSWORD
// POST /api/user/change-password
// ==========================================

router.post("/change-password", async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: "Please provide both passwords.",
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must contain at least 6 characters.",
      });
    }

    const user = await User.findById(req.userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    const isMatch = await user.comparePassword(currentPassword);

    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: "Current password is incorrect.",
      });
    }

    user.password = newPassword;
    await user.save();

    return res.json({
      success: true,
      message: "Password changed successfully.",
    });

  } catch (error) {
    console.error("Change password error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to change password.",
    });
  }
});

// ==========================================
// EXPORT ROUTER
// ==========================================

module.exports = router;
