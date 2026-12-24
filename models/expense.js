
const mongoose = require('mongoose');

const expenseSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },

    category: {
      type: String,
      required: true,
      enum: [
        'Utilities',
        'Salaries',
        'Maintenance',
        'Supplies',
        'Food Purchases',
        'Transportation',
        'Internet',
        'Other'
      ],
      default: 'Other'
    },

    amount: {
      type: Number,
      required: true,
      min: 0.01
    },

    paymentMethod: {
      type: String,
      enum: ['Cash', 'Mobile Money', 'Card', 'Bank Transfer'],
      default: 'Cash'
    },

    description: {
      type: String,
      trim: true,
      default: ''
    },

    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Expense', expenseSchema);