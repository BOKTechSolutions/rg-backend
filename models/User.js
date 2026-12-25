
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// Define User Schema
const userSchema = new mongoose.Schema({
  fullName: {
    type: String,
    required: true,
    trim: true
  },

  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },

  password: {
    type: String,
    required: true
  },

  phone: {
    type: String,
    default: null
  },

  profileImage: {
    type: String,
    default: ''
  },

// NEW: User role
role: {
  type: String,
  enum: ['staff', 'admin'],
  default: 'staff'
},

// Account activation status
isActive: {
  type: Boolean,
  default: true
},

// Securely hashed attendance PIN
attendancePinHash: {
  type: String,
  default: null,
  select: false
},

twoFactorEnabled: {
  type: Boolean,
  default: false
},

  bookings: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Booking'
  }],

  foods: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Food'
  }],

  shopItems: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ShopItem'
  }],

  expenses: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Expense'
  }],

  drinks: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Drink'
  }]
});

// Password hashing
userSchema.pre('save', async function(next) {
  if (!this.isModified('password')) return next();

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);

  console.log("Password hashed for user:", this.email);
  next();
});

// Password comparison
userSchema.methods.comparePassword = async function(password) {
  return await bcrypt.compare(password, this.password);
};

module.exports = mongoose.model('User', userSchema);
