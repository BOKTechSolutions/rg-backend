
const mongoose = require("mongoose");

const activitySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      enum: [
        "booking_created",
        "payment_received",
        "booking_updated"
      ]
    },

    description: {
      type: String,
      required: true,
      trim: true
    },

    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      default: null
    },

    guestName: {
      type: String,
      trim: true,
      default: ""
    },

    amount: {
      type: Number,
      default: 0
    },

    paymentMethod: {
      type: String,
      default: ""
    },

    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model("Activity", activitySchema);
