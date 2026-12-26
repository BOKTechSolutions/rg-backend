const mongoose = require('mongoose');

// ========================================
// PAYMENT SCHEMA
// ========================================

const paymentSchema = new mongoose.Schema({
  amount: {
    type: Number,
    required: true,
    min: 0
  },

  paymentMethod: {
    type: String,
    required: true,
    trim: true
  },

  paymentDate: {
    type: Date,
    default: Date.now
  },

  recordedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },

  note: {
    type: String,
    trim: true,
    default: ""
  }
}, {
  _id: true
});


// ========================================
// BOOKING SCHEMA
// ========================================

const bookingSchema = new mongoose.Schema({

  clientName: String,

  phoneNumber: String,

  daysOfStay: Number,

  paymentMethod: String,

  // Total amount received for this booking
  amountPaid: {
    type: Number,
    default: 0,
    min: 0
  },

  // Individual payment records
  payments: {
    type: [paymentSchema],
    default: []
  },

  roomBooked: String,

  arrivalDate: Date,

  timeIn: String,

  timeOfDeparture: String,

  departureDate: Date,

  status: {
    type: String,
    enum: ['booked', 'available'],
    default: 'booked'
  },


    // Archive old bookings without deleting them
  isArchived: {
    type: Boolean,
    default: false
  },

  archivedAt: {
    type: Date,
    default: null
  },

  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  }

}, {
  timestamps: true
});

module.exports = mongoose.model('Booking', bookingSchema);