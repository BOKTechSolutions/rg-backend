
const mongoose = require("mongoose");

const settingsSchema = new mongoose.Schema(
  {
    // Keep one settings document for the entire guesthouse.
    settingsKey: {
      type: String,
      default: "royal-george-settings",
      unique: true,
      immutable: true,
    },

    // GUESTHOUSE INFORMATION
    guesthouseName: {
      type: String,
      default: "Royal George Guesthouse",
      trim: true,
    },
    phone: {
      type: String,
      default: "",
      trim: true,
    },
    email: {
      type: String,
      default: "",
      trim: true,
    },
    website: {
      type: String,
      default: "",
      trim: true,
    },
    address: {
      type: String,
      default: "",
      trim: true,
    },
    logo: {
      type: String,
      default: "",
    },

    // ATTENDANCE CONFIGURATION
    dayShiftStart: {
      type: String,
      default: "06:00",
    },
    nightShiftStart: {
      type: String,
      default: "18:00",
    },
    gracePeriodMinutes: {
      type: Number,
      default: 30,
      min: 0,
      max: 180,
    },

    // SYSTEM PREFERENCES
    currency: {
      type: String,
      default: "GHS",
      enum: ["GHS", "USD", "GBP", "EUR", "NGN"],
    },
    timezone: {
      type: String,
      default: "Africa/Accra",
    },
    dateFormat: {
      type: String,
      default: "DD/MM/YYYY",
      enum: ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"],
    },
  },
  {
    timestamps: true,
  },
);

module.exports = mongoose.model("Settings", settingsSchema);
