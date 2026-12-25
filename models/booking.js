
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

  clientName: {
    type: String,
    trim: true
  },

  phoneNumber: {
    type: String,
    trim: true
  },

  daysOfStay: {
    type: Number,
    required: true,
    min: 1
  },

  paymentMethod: String,

  amountPaid: {
    type: Number,
    default: 0,
    min: 0
  },

  payments: {
    type: [paymentSchema],
    default: []
  },

  roomBooked: {
    type: String,
    required: true,
    trim: true
  },

  // Guest check-in date
  arrivalDate: {
    type: Date,
    required: true
  },

  // Fixed guesthouse check-in time
  timeIn: {
    type: String,
    default: CHECK_IN_TIME
  },

  // Fixed guesthouse checkout time
  timeOfDeparture: {
    type: String,
    default: CHECK_OUT_TIME
  },

  // Automatically calculated checkout date and time
  departureDate: {
    type: Date,
    required: true
  },

  status: {
    type: String,
    enum: ['booked', 'available'],
    default: 'booked'
  },

  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  }

}, {
  timestamps: true
});

// ========================================
// AUTOMATIC CHECKOUT CALCULATION
// ========================================

bookingSchema.pre('validate', function(next) {

  if (!this.arrivalDate || !this.daysOfStay) {
    return next();
  }

  if (!Number.isInteger(this.daysOfStay) || this.daysOfStay < 1) {
    this.invalidate(
      'daysOfStay',
      'Number of days must be at least 1.'
    );
    return next();
  }

  // Keep check-in at 12:00 PM
  const arrival = new Date(this.arrivalDate);

  arrival.setUTCHours(12, 0, 0, 0);

  this.arrivalDate = arrival;
  this.timeIn = CHECK_IN_TIME;
  this.timeOfDeparture = CHECK_OUT_TIME;

  // Calculate checkout date
  const departure = new Date(arrival);

  departure.setUTCDate(
    departure.getUTCDate() + this.daysOfStay
  );

  // Checkout at 11:30 AM
  departure.setUTCHours(11, 30, 0, 0);

  this.departureDate = departure;

  next();
});

// ========================================
// ROOM CLEANING PERIOD
// ========================================

bookingSchema.methods.getRoomAvailableAt = function() {

  const availableAt = new Date(this.departureDate);

  availableAt.setTime(
    availableAt.getTime() + CLEANING_MINUTES * 60 * 1000
  );

  return availableAt;
};

// ========================================
// DATABASE INDEXES
// ========================================

bookingSchema.index({
  roomBooked: 1,
  arrivalDate: 1,
  departureDate: 1
});

bookingSchema.index({
  status: 1,
  departureDate: 1
});

module.exports = mongoose.model('Booking', bookingSchema);
