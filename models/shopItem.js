const mongoose = require('mongoose');

const shopItemSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },

    price: {
      type: Number,
      required: true,
      min: 0
    },

    quantity: {
      type: Number,
      required: true,
      min: 0,
      default: 0
    },

    quantitySold: {
      type: Number,
      default: 0,
      min: 0
    },

    totalRevenue: {
      type: Number,
      default: 0,
      min: 0
    },

    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('ShopItem', shopItemSchema);