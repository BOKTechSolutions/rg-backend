
const mongoose = require('mongoose');

const foodSaleSchema = new mongoose.Schema(
  {
foodId: {
  type: mongoose.Schema.Types.ObjectId,
  ref: 'Food',
  default: null
},

    foodName: {
      type: String,
      required: true,
      trim: true
    },

    quantity: {
      type: Number,
      required: true,
      min: 1
    },

    unitPrice: {
      type: Number,
      required: true,
      min: 0
    },

    totalAmount: {
      type: Number,
      required: true,
      min: 0
    },

    paymentStatus: {
      type: String,
      enum: ['pending', 'paid'],
      default: 'pending'
    },

    paymentMethod: {
      type: String,
      default: ''
    },

    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('FoodSale', foodSaleSchema);
