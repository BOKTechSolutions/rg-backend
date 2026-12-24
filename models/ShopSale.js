const mongoose = require('mongoose');

const shopSaleSchema = new mongoose.Schema(
  {
    shopItemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ShopItem',
      default: null
    },

    itemName: {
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
      default: 'paid'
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

module.exports = mongoose.model('ShopSale', shopSaleSchema);