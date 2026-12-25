
const mongoose = require("mongoose");

const attendanceSchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    staffName: {
      type: String,
      required: true,
      trim: true
    },

    shift: {
      type: String,
      enum: ["day", "night"],
      required: true
    },

    // Ghana calendar date on which the shift started.
    // Night shifts retain this date even when clock-out
    // happens the following morning.
    workDate: {
      type: String,
      required: true
    },

    clockIn: {
      type: Date,
      required: true
    },

    clockOut: {
      type: Date,
      default: null
    },

    isLate: {
      type: Boolean,
      default: false
    },

    lateMinutes: {
      type: Number,
      default: 0,
      min: 0
    },

    workingHours: {
      type: Number,
      default: 0,
      min: 0
    },

    status: {
      type: String,
      enum: ["on-duty", "present", "late", "incomplete"],
      default: "on-duty"
    }
  },
  {
    timestamps: true
  }
);

// Prevent duplicate attendance for the same employee,
// shift and shift-start date.
attendanceSchema.index(
  {
    staffId: 1,
    shift: 1,
    workDate: 1
  },
  {
    unique: true
  }
);

// Quickly retrieve staff currently on duty.
attendanceSchema.index({
  status: 1,
  clockIn: -1
});

// Quickly retrieve attendance history.
attendanceSchema.index({
  workDate: -1,
  staffId: 1
});

module.exports = mongoose.model("Attendance", attendanceSchema);