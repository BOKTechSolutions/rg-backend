// ==========================================
// RG BOOKING INTERNAL - MAIN SERVER
// ==========================================

// CONFIGURATION
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const cookieParser = require("cookie-parser");
const path = require("path");
const jwt = require("jsonwebtoken");

// ROUTES
const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/userRoutes");

// MODELS
const User = require("./models/User");
const Booking = require("./models/booking");
const Food = require("./models/food");
const Drink = require("./models/drink");
const ShopItem = require("./models/shopItem");
const Expense = require("./models/expense");
const Activity = require("./models/activity");
const FoodSale = require("./models/foodSale");
const DrinkSale = require("./models/drinkSale");
const ShopSale = require("./models/ShopSale");
const Attendance = require("./models/attendance");
const Settings = require("./models/settings");
const bcrypt = require("bcryptjs");

const app = express();
const PORT = process.env.PORT || 3000;



// ========================================
// ROYAL GEORGE BUSINESS REPORTING PERIOD
// ========================================

function getBusinessReportingPeriod() {
  const now = new Date();

  // Ghana uses UTC+0.
  // Initial reporting period begins 26 December 2026 at 12:00 PM.
  const anchor = Date.UTC(2026, 11, 26, 12, 0, 0);

  const firstPeriodDuration = (23.5 * 60 * 60 * 1000);
  const fullCycleDuration = (48 * 60 * 60 * 1000);

  // Each pair of reporting periods totals 48 hours.
  const elapsed = now.getTime() - anchor;

  const cycleNumber = Math.floor(elapsed / fullCycleDuration);

  const cycleStart = anchor + cycleNumber * fullCycleDuration;

  const firstPeriodEnd = cycleStart + firstPeriodDuration;
  const secondPeriodEnd = cycleStart + fullCycleDuration;

  if (now.getTime() < firstPeriodEnd) {
    return {
      start: new Date(cycleStart),
      end: new Date(firstPeriodEnd),
    };
  }

  return {
    start: new Date(firstPeriodEnd),
    end: new Date(secondPeriodEnd),
  };
}

// ==========================================
// MIDDLEWARE
// ==========================================

app.use(
  cors({
    origin: [
      "https://royalsys.netlify.app",
      "http://127.0.0.1:5500",
      "http://localhost:5500",
    ],
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// STATIC FILES
app.use("/admin", express.static(path.join(__dirname, "../admin")));
app.use(express.static(path.join(__dirname, "public")));

// ==========================================
// JWT AUTHENTICATION
// ==========================================

const authenticateJWT = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "No authentication token provided.",
      });
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await User.findById(decoded.userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    req.userId = user._id;
    req.userRole = user.role || "staff";
    req.isAdmin = user.role === "admin";

    next();
  } catch (error) {
    console.error("JWT authentication error:", error);

    return res.status(401).json({
      success: false,
      message: "Invalid or expired authentication token.",
    });
  }
};

// ==========================================
// ADMIN AUTHORIZATION
// ==========================================

const requireAdmin = (req, res, next) => {
  if (!req.isAdmin) {
    return res.status(403).json({
      success: false,
      message: "Admin access required.",
    });
  }

  next();
};

// ==========================================
// PUBLIC ROUTES
// ==========================================

// Authentication routes
app.use("/api/auth", authRoutes);

// Backend health check
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "RG Booking Internal Backend is running.",
  });
});

// ==========================================
// USER ROUTES
// ==========================================

app.use("/api/user", authenticateJWT, userRoutes);

// ==========================================
// BOOKING ROUTES
// ==========================================
// ==========================================
// CREATE BOOKING
// WITH INITIAL PAYMENT RECORD
// ==========================================
// ==========================================
// SEARCH BOOKING HISTORY
// STAFF AND ADMIN ACCESS
// ==========================================

app.get("/api/bookings/search", authenticateJWT, async (req, res) => {
  try {
    const clientName = (req.query.clientName || "").trim();

    if (!clientName) {
      return res.status(400).json({
        success: false,
        message: "Please enter a client name to search.",
      });
    }

    // Escape special characters to prevent invalid regex searches
    const escapedName = clientName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const bookings = await Booking.find({
      clientName: {
        $regex: escapedName,
        $options: "i",
      },
    }).sort({ _id: -1 });

    return res.status(200).json({
      success: true,
      bookings,
    });
  } catch (error) {
    console.error("Booking history search error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to search booking history.",
    });
  }
});

app.post("/api/bookings", authenticateJWT, async (req, res) => {
  try {
    const amountPaid = Number(req.body.amountPaid || 0);
    const paymentMethod = req.body.paymentMethod;

    if (!Number.isFinite(amountPaid) || amountPaid < 0) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment amount.",
      });
    }

    if (amountPaid > 0 && !["cash", "momo"].includes(paymentMethod)) {
      return res.status(400).json({
        success: false,
        message: "Select a valid payment method.",
      });
    }

    const initialPayments =
      amountPaid > 0
        ? [
            {
              amount: amountPaid,
              paymentMethod,
              paymentDate: new Date(),
              recordedBy: req.userId,
              note: "Initial booking payment",
            },
          ]
        : [];

    const booking = new Booking({
      ...req.body,
      amountPaid,
      payments: initialPayments,
      userId: req.userId,
    });

    const savedBooking = await booking.save();

    await User.findByIdAndUpdate(req.userId, {
      $push: { bookings: savedBooking._id },
    });

    // RECORD BOOKING CREATION
    try {
      await Activity.create({
        action: "booking_created",
        description: `New booking created for ${savedBooking.clientName}.`,
        bookingId: savedBooking._id,
        guestName: savedBooking.clientName,
        performedBy: req.userId,
      });

      // RECORD INITIAL PAYMENT, IF ANY
      if (amountPaid > 0) {
        await Activity.create({
          action: "payment_received",
          description: `Initial payment received from ${savedBooking.clientName}.`,
          bookingId: savedBooking._id,
          guestName: savedBooking.clientName,
          amount: amountPaid,
          paymentMethod,
          performedBy: req.userId,
        });
      }
    } catch (activityError) {
      console.error("Activity logging error:", activityError);
    }

    res.status(201).json({
      success: true,
      message: "Booking saved successfully.",
      bookingId: savedBooking._id,
    });
  } catch (error) {
    console.error("Booking error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to save booking.",
    });
  }
});

// ==========================================
// RECORD ADDITIONAL BOOKING PAYMENT
// ==========================================

app.post("/api/bookings/:id/payments", authenticateJWT, async (req, res) => {
  try {
    const { id } = req.params;
    const amount = Number(req.body.amount);
    const paymentMethod = req.body.paymentMethod;
    const note = req.body.note || "";

    // Validate booking ID
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid booking ID.",
      });
    }

    // Validate payment amount
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: "Payment amount must be greater than zero.",
      });
    }

    // Validate payment method
    if (!["cash", "momo"].includes(paymentMethod)) {
      return res.status(400).json({
        success: false,
        message: "Select a valid payment method.",
      });
    }

    // Record payment and update booking total
    const booking = await Booking.findByIdAndUpdate(
      id,
      {
        $inc: { amountPaid: amount },

        $push: {
          payments: {
            amount,
            paymentMethod,
            paymentDate: new Date(),
            recordedBy: req.userId,
            note,
          },
        },
      },
      {
        new: true,
        runValidators: true,
      },
    );

    if (!booking) {
      return res.status(404).json({
        success: false,
        message: "Booking not found.",
      });
    }

    // RECORD PAYMENT ACTIVITY
    try {
      await Activity.create({
        action: "payment_received",
        description: `Payment received from ${booking.clientName}.`,
        bookingId: booking._id,
        guestName: booking.clientName,
        amount,
        paymentMethod,
        performedBy: req.userId,
      });
    } catch (activityError) {
      console.error("Payment activity logging error:", activityError);
    }

    res.status(200).json({
      success: true,
      message: "Payment recorded successfully.",
      booking: {
        id: booking._id,
        clientName: booking.clientName,
        amountPaid: booking.amountPaid,
        payments: booking.payments,
      },
    });
  } catch (error) {
    console.error("Additional payment error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to record payment.",
    });
  }
});

// ==========================================
// FOOD ROUTES
// ==========================================
app.post("/api/foods", authenticateJWT, async (req, res) => {
  try {
    const { name, price, quantity } = req.body;

    // Validate required fields
    if (
      !name ||
      price === undefined ||
      quantity === undefined ||
      !Number.isFinite(Number(price)) ||
      !Number.isInteger(Number(quantity)) ||
      Number(price) < 0 ||
      Number(quantity) < 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid food name, price and quantity.",
      });
    }

    const food = new Food({
      name: name.trim(),
      price: Number(price),
      quantity: Number(quantity),
      userId: req.userId,
    });

    const savedFood = await food.save();

    await User.findByIdAndUpdate(req.userId, {
      $addToSet: { foods: savedFood._id },
    });

    res.status(201).json({
      success: true,
      message: "Food saved successfully.",
      foodId: savedFood._id,
      food: savedFood,
    });
  } catch (error) {
    console.error("Food error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to save food.",
    });
  }
});

// ==========================================
// RECORD FOOD SALE
// ==========================================

app.post("/api/food-sales", authenticateJWT, async (req, res) => {
  try {
    const { name, price, quantity } = req.body;

    if (
      !name ||
      !Number.isFinite(Number(price)) ||
      Number(price) <= 0 ||
      !Number.isInteger(Number(quantity)) ||
      Number(quantity) < 1
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid food name, price and quantity.",
      });
    }

    const saleQuantity = Number(quantity);
    const unitPrice = Number(price);
    const totalAmount = unitPrice * saleQuantity;

    const sale = new FoodSale({
      foodName: name.trim(),
      quantity: saleQuantity,
      unitPrice,
      totalAmount,
      paymentStatus: "paid",
      paymentMethod: req.body.paymentMethod || "Not specified",
      recordedBy: req.userId,
    });

    await sale.save();

    res.status(201).json({
      success: true,
      message: "Food saved successfully.",
      sale,
    });
  } catch (error) {
    console.error("Food sale error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to record food purchase.",
    });
  }
});

// RECORD DRINK PURCHASE
app.post("/api/drink-sales", authenticateJWT, async (req, res) => {
  try {
    const { name, price, quantity, paymentMethod } = req.body;

    if (
      !name ||
      !Number.isFinite(Number(price)) ||
      Number(price) <= 0 ||
      !Number.isInteger(Number(quantity)) ||
      Number(quantity) < 1 ||
      !paymentMethod
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Please provide a valid drink name, price, quantity and payment method.",
      });
    }

    const saleQuantity = Number(quantity);
    const unitPrice = Number(price);
    const totalAmount = unitPrice * saleQuantity;

    const sale = new DrinkSale({
      drinkName: name.trim(),
      quantity: saleQuantity,
      unitPrice,
      totalAmount,
      paymentStatus: "paid",
      paymentMethod,
      recordedBy: req.userId,
    });

    await sale.save();

    res.status(201).json({
      success: true,
      message: "Drink purchase recorded successfully.",
      sale,
    });
  } catch (error) {
    console.error("Drink sale error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to record drink purchase.",
    });
  }
});

// RECORD SHOP PURCHASE
app.post("/api/shop-sales", authenticateJWT, async (req, res) => {
  try {
    const { name, price, quantity, paymentMethod } = req.body;

    if (
      !name ||
      !Number.isFinite(Number(price)) ||
      Number(price) <= 0 ||
      !Number.isInteger(Number(quantity)) ||
      Number(quantity) < 1 ||
      !paymentMethod
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Please provide a valid shop item name, price, quantity and payment method.",
      });
    }

    const saleQuantity = Number(quantity);
    const unitPrice = Number(price);
    const totalAmount = unitPrice * saleQuantity;

    const sale = new ShopSale({
      itemName: name.trim(),
      quantity: saleQuantity,
      unitPrice,
      totalAmount,
      paymentStatus: "paid",
      paymentMethod,
      recordedBy: req.userId,
    });

    await sale.save();

    res.status(201).json({
      success: true,
      message: "Shop purchase recorded successfully.",
      sale,
    });
  } catch (error) {
    console.error("Shop sale error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to record shop purchase.",
    });
  }
});



// ========================================
// GET ALL STAFF ACCOUNTS
// ========================================

app.get(
  "/api/admin/staff",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const staff = await User.find()
        .select("-password")
        .sort({ createdAt: -1 });

      const totalStaff = staff.length;

      const administrators = staff.filter(
        (user) => user.role === "admin"
      ).length;

      const staffAccounts = staff.filter(
        (user) => user.role === "staff"
      ).length;

      res.status(200).json({
        success: true,
        totalStaff,
        administrators,
        staffAccounts,
        staff,
      });

    } catch (error) {
      console.error("Get staff accounts error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to load staff accounts.",
      });
    }
  }
);

// ==========================================
// ADMIN FOOD REVENUE SUMMARY
// =====
// ========================================

// ADMIN - GET FOOD SALES HISTORY
app.get(
  "/api/admin/food-sales",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const { period = "all", from, to } = req.query;

      let startDate = null;
      let endDate = null;

      const now = new Date();

      // TODAY
      if (period === "today") {
        startDate = new Date(now);
        startDate.setHours(0, 0, 0, 0);

        endDate = new Date(now);
        endDate.setHours(23, 59, 59, 999);
      }

      // THIS WEEK (Monday to Sunday)
      else if (period === "week") {
        startDate = new Date(now);
        const day = startDate.getDay();
        const difference = day === 0 ? 6 : day - 1;

        startDate.setDate(startDate.getDate() - difference);
        startDate.setHours(0, 0, 0, 0);

        endDate = new Date(startDate);
        endDate.setDate(endDate.getDate() + 7);
        endDate.setMilliseconds(endDate.getMilliseconds() - 1);
      }

      // THIS MONTH
      else if (period === "month") {
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
        endDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
        endDate.setMilliseconds(endDate.getMilliseconds() - 1);
      }

      // THIS YEAR
      else if (period === "year") {
        startDate = new Date(now.getFullYear(), 0, 1);
        endDate = new Date(now.getFullYear() + 1, 0, 1);
        endDate.setMilliseconds(endDate.getMilliseconds() - 1);
      }

      // CUSTOM DATE RANGE
      else if (period === "custom") {
        if (!from || !to) {
          return res.status(400).json({
            success: false,
            message: "Please select both a start date and an end date.",
          });
        }

        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(to)
        ) {
          return res.status(400).json({
            success: false,
            message: "Invalid date format.",
          });
        }

        startDate = new Date(`${from}T00:00:00`);
        endDate = new Date(`${to}T23:59:59.999`);

        if (
          Number.isNaN(startDate.getTime()) ||
          Number.isNaN(endDate.getTime()) ||
          startDate.toISOString().slice(0, 10) !== from ||
          endDate.toISOString().slice(0, 10) !== to ||
          startDate > endDate
        ) {
          return res.status(400).json({
            success: false,
            message: "Please provide a valid date range.",
          });
        }
      }

      // BUILD DATABASE QUERY
      const query = {};

      if (startDate && endDate) {
        query.createdAt = {
          $gte: startDate,
          $lte: endDate,
        };
      }

      const sales = await FoodSale.find(query)
        .populate("recordedBy", "fullName role")
        .sort({ createdAt: -1 });

      res.json({
        success: true,
        total: sales.length,
        sales,
      });
    } catch (error) {
      console.error("Food sales history error:", error);

      res.status(500).json({
        success: false,
        message: "Unable to load food sales history.",
      });
    }
  },
);



app.get(
  "/api/admin/food-revenue",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      // Get the current business reporting period
      const { start, end } = getBusinessReportingPeriod();

      // Get paid food sales within the current reporting period
      const sales = await FoodSale.find({
        paymentStatus: "paid",
        createdAt: {
          $gte: start,
          $lt: end,
        },
      });

      // Calculate total revenue
      const totalRevenue = sales.reduce(
        (total, sale) => total + sale.totalAmount,
        0
      );

      // Calculate total quantity sold
      const totalItemsSold = sales.reduce(
        (total, sale) => total + sale.quantity,
        0
      );

      // Find best-selling food within the current reporting period
      const bestSelling = await FoodSale.aggregate([
        {
          $match: {
            paymentStatus: "paid",
            createdAt: {
              $gte: start,
              $lt: end,
            },
          },
        },
        {
          $group: {
            _id: "$foodName",
            quantitySold: { $sum: "$quantity" },
            revenue: { $sum: "$totalAmount" },
          },
        },
        { $sort: { quantitySold: -1 } },
        { $limit: 1 },
      ]);

      res.json({
        success: true,
        totalRevenue,
        totalItemsSold,
        totalTransactions: sales.length,
        bestSellingFood: bestSelling.length ? bestSelling[0] : null,
      });
    } catch (error) {
      console.error("Food revenue error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to load food revenue.",
      });
    }
  }
);


// ADMIN - GET DRINK SALES HISTORY
app.get(
  "/api/admin/drink-sales",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const { period = "all", from, to } = req.query;

      let startDate = null;
      let endDate = null;

      const now = new Date();

      // TODAY
      if (period === "today") {
        startDate = new Date(now);
        startDate.setHours(0, 0, 0, 0);

        endDate = new Date(now);
        endDate.setHours(23, 59, 59, 999);
      }

      // THIS WEEK (Monday to Sunday)
      else if (period === "week") {
        startDate = new Date(now);
        const day = startDate.getDay();
        const difference = day === 0 ? 6 : day - 1;

        startDate.setDate(startDate.getDate() - difference);
        startDate.setHours(0, 0, 0, 0);

        endDate = new Date(startDate);
        endDate.setDate(endDate.getDate() + 7);
        endDate.setMilliseconds(endDate.getMilliseconds() - 1);
      }

      // THIS MONTH
      else if (period === "month") {
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
        endDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
        endDate.setMilliseconds(endDate.getMilliseconds() - 1);
      }

      // THIS YEAR
      else if (period === "year") {
        startDate = new Date(now.getFullYear(), 0, 1);
        endDate = new Date(now.getFullYear() + 1, 0, 1);
        endDate.setMilliseconds(endDate.getMilliseconds() - 1);
      }

      // CUSTOM DATE RANGE
      else if (period === "custom") {
        if (!from || !to) {
          return res.status(400).json({
            success: false,
            message: "Please select both a start date and an end date.",
          });
        }

        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(to)
        ) {
          return res.status(400).json({
            success: false,
            message: "Invalid date format.",
          });
        }

        startDate = new Date(`${from}T00:00:00`);
        endDate = new Date(`${to}T23:59:59.999`);

        if (
          Number.isNaN(startDate.getTime()) ||
          Number.isNaN(endDate.getTime()) ||
          startDate.toISOString().slice(0, 10) !== from ||
          endDate.toISOString().slice(0, 10) !== to ||
          startDate > endDate
        ) {
          return res.status(400).json({
            success: false,
            message: "Please provide a valid date range.",
          });
        }
      }

      // BUILD DATABASE QUERY
      const query = {};

      if (startDate && endDate) {
        query.createdAt = {
          $gte: startDate,
          $lte: endDate,
        };
      }

      const sales = await DrinkSale.find(query)
        .populate("recordedBy", "fullName role")
        .sort({ createdAt: -1 });

      res.json({
        success: true,
        total: sales.length,
        sales,
      });
    } catch (error) {
      console.error("Drink sales history error:", error);

      res.status(500).json({
        success: false,
        message: "Unable to load drink sales history.",
      });
    }
  },
);

// ADMIN - GET SHOP SALES HISTORY
app.get(
  "/api/admin/shop-sales",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const { period = "all", from, to } = req.query;

      let startDate = null;
      let endDate = null;

      const now = new Date();

      // TODAY
      if (period === "today") {
        startDate = new Date(now);
        startDate.setHours(0, 0, 0, 0);

        endDate = new Date(now);
        endDate.setHours(23, 59, 59, 999);
      }

      // THIS WEEK
      else if (period === "week") {
        startDate = new Date(now);
        const day = startDate.getDay();
        const difference = day === 0 ? 6 : day - 1;

        startDate.setDate(startDate.getDate() - difference);
        startDate.setHours(0, 0, 0, 0);

        endDate = new Date(startDate);
        endDate.setDate(endDate.getDate() + 7);
        endDate.setMilliseconds(endDate.getMilliseconds() - 1);
      }

      // THIS MONTH
      else if (period === "month") {
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
        endDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
        endDate.setMilliseconds(endDate.getMilliseconds() - 1);
      }

      // THIS YEAR
      else if (period === "year") {
        startDate = new Date(now.getFullYear(), 0, 1);
        endDate = new Date(now.getFullYear() + 1, 0, 1);
        endDate.setMilliseconds(endDate.getMilliseconds() - 1);
      }

      // CUSTOM DATE RANGE
      else if (period === "custom") {
        if (!from || !to) {
          return res.status(400).json({
            success: false,
            message: "Please select both a start date and an end date.",
          });
        }

        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(to)
        ) {
          return res.status(400).json({
            success: false,
            message: "Invalid date format.",
          });
        }

        startDate = new Date(`${from}T00:00:00`);
        endDate = new Date(`${to}T23:59:59.999`);

        if (
          Number.isNaN(startDate.getTime()) ||
          Number.isNaN(endDate.getTime()) ||
          startDate.toISOString().slice(0, 10) !== from ||
          endDate.toISOString().slice(0, 10) !== to ||
          startDate > endDate
        ) {
          return res.status(400).json({
            success: false,
            message: "Please provide a valid date range.",
          });
        }
      }

      // BUILD DATABASE QUERY
      const query = {};

      if (startDate && endDate) {
        query.createdAt = {
          $gte: startDate,
          $lte: endDate,
        };
      }

      const sales = await ShopSale.find(query)
        .populate("recordedBy", "fullName role")
        .sort({ createdAt: -1 });

      res.json({
        success: true,
        total: sales.length,
        sales,
      });
    } catch (error) {
      console.error("Shop sales history error:", error);

      res.status(500).json({
        success: false,
        message: "Unable to load shop sales history.",
      });
    }
  },
);


// ADMIN - GET DRINK REVENUE (LAST 24 HOURS)

app.get(
  "/api/admin/drink-revenue",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      // Get the current business reporting period
      const { start, end } = getBusinessReportingPeriod();

      // Get paid drink sales within the current reporting period
      const sales = await DrinkSale.find({
        paymentStatus: "paid",
        createdAt: {
          $gte: start,
          $lt: end,
        },
      });

      // Calculate total revenue
      const totalRevenue = sales.reduce(
        (total, sale) => total + sale.totalAmount,
        0
      );

      // Calculate total quantity sold
      const totalItemsSold = sales.reduce(
        (total, sale) => total + sale.quantity,
        0
      );

      // Find best-selling drink within the current reporting period
      const bestSelling = await DrinkSale.aggregate([
        {
          $match: {
            paymentStatus: "paid",
            createdAt: {
              $gte: start,
              $lt: end,
            },
          },
        },
        {
          $group: {
            _id: "$drinkName",
            quantitySold: { $sum: "$quantity" },
            revenue: { $sum: "$totalAmount" },
          },
        },
        { $sort: { quantitySold: -1 } },
        { $limit: 1 },
      ]);

      res.json({
        success: true,
        totalRevenue,
        totalItemsSold,
        totalTransactions: sales.length,
        bestSellingDrink: bestSelling.length ? bestSelling[0] : null,
      });
    } catch (error) {
      console.error("Drink revenue error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to load drink revenue.",
      });
    }
  }
);

// ADMIN - GET SHOP REVENUE
app.get(
  "/api/admin/shop-revenue",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      // Get the current business reporting period
      const { start, end } = getBusinessReportingPeriod();

      // Get paid shop sales within the active reporting period
      const sales = await ShopSale.find({
        paymentStatus: "paid",
        createdAt: {
          $gte: start,
          $lt: end,
        },
      });

      // Calculate total revenue
      const totalRevenue = sales.reduce(
        (total, sale) => total + sale.totalAmount,
        0,
      );

      // Calculate total quantity sold
      const totalItemsSold = sales.reduce(
        (total, sale) => total + sale.quantity,
        0,
      );

      // Find best-selling shop item within the active reporting period
      const bestSelling = await ShopSale.aggregate([
        {
          $match: {
            paymentStatus: "paid",
            createdAt: {
              $gte: start,
              $lt: end,
            },
          },
        },
        {
          $group: {
            _id: "$itemName",
            quantitySold: { $sum: "$quantity" },
            revenue: { $sum: "$totalAmount" },
          },
        },
        { $sort: { quantitySold: -1 } },
        { $limit: 1 },
      ]);

      res.json({
        success: true,
        totalRevenue,
        totalItemsSold,
        totalTransactions: sales.length,
        bestSellingShopItem: bestSelling.length ? bestSelling[0] : null,
      });
    } catch (error) {
      console.error("Shop revenue error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to load shop revenue.",
      });
    }
  },
);

// ==========================================
// ADMIN REPORTS & ANALYTICS
// ==========================================

app.get(
  "/api/admin/reports",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const timeZone = "Africa/Accra";
      const { period = "month", from, to } = req.query;

      // Convert a Ghana calendar date into its UTC equivalent.
      const ghanaDateToUTC = (year, month, day) => {
        const date = new Date(Date.UTC(year, month - 1, day));
        return new Date(date.getTime());
      };

      const getGhanaDate = (date) => {
        const parts = new Intl.DateTimeFormat("en-GB", {
          timeZone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).formatToParts(date);

        return Object.fromEntries(
          parts
            .filter((part) => part.type !== "literal")
            .map((part) => [part.type, Number(part.value)]),
        );
      };

      // Ghana uses UTC+0, so calendar boundaries are UTC boundaries.
      const today = getGhanaDate(new Date());

      let startDate = null;
      let endDate = null;

      const todayStart = ghanaDateToUTC(today.year, today.month, today.day);

      const addDays = (date, days) => {
        const result = new Date(date);
        result.setUTCDate(result.getUTCDate() + days);
        return result;
      };

      if (period === "today") {
        startDate = todayStart;
        endDate = addDays(todayStart, 1);
      } else if (period === "week") {
        const day = new Date(todayStart).getUTCDay();
        const mondayOffset = day === 0 ? -6 : 1 - day;

        startDate = addDays(todayStart, mondayOffset);
        endDate = addDays(startDate, 7);
      } else if (period === "month") {
        startDate = new Date(Date.UTC(today.year, today.month - 1, 1));
        endDate = new Date(Date.UTC(today.year, today.month, 1));
      } else if (period === "year") {
        startDate = new Date(Date.UTC(today.year, 0, 1));
        endDate = new Date(Date.UTC(today.year + 1, 0, 1));
      } else if (period === "custom") {
        const validDate = (value) =>
          /^\d{4}-\d{2}-\d{2}$/.test(value || "") &&
          !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
          new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

        if (!validDate(from) || !validDate(to) || from > to) {
          return res.status(400).json({
            success: false,
            message: "Please provide a valid custom date range.",
          });
        }

        startDate = new Date(`${from}T00:00:00Z`);
        endDate = addDays(new Date(`${to}T00:00:00Z`), 1);
      } else if (period !== "all") {
        return res.status(400).json({
          success: false,
          message: "Invalid report period.",
        });
      }

      const dateFilter = startDate
        ? { createdAt: { $gte: startDate, $lt: endDate } }
        : {};

      const paymentDateFilter = startDate
        ? { $gte: startDate, $lt: endDate }
        : null;

      const [
        bookingRevenueResult,
        foodSales,
        drinkSales,
        shopSales,
        expenses,
        totalBookings,
      ] = await Promise.all([
        // Room revenue: individual payments received in the period.
        Booking.aggregate([
          { $unwind: "$payments" },
          ...(paymentDateFilter
            ? [{ $match: { "payments.paymentDate": paymentDateFilter } }]
            : []),
          {
            $group: {
              _id: null,
              total: { $sum: "$payments.amount" },
            },
          },
        ]),

        // Paid food sales.
        FoodSale.find({
          ...dateFilter,
          paymentStatus: "paid",
        }).select("totalAmount"),

        // Paid drink sales.
        DrinkSale.find({
          ...dateFilter,
          paymentStatus: "paid",
        }).select("totalAmount"),

        // Paid shop sales.
        ShopSale.find({
          ...dateFilter,
          paymentStatus: "paid",
        }).select("totalAmount"),

        // Expenses recorded during the period.
        Expense.find(dateFilter).select("amount"),

        // Booked reservations only.
        Booking.countDocuments({
          ...dateFilter,
          status: "booked",
        }),
      ]);

      const bookingRevenue = bookingRevenueResult[0]?.total || 0;

      const foodRevenue = foodSales.reduce(
        (sum, sale) => sum + (Number(sale.totalAmount) || 0),
        0,
      );

      const drinkRevenue = drinkSales.reduce(
        (sum, sale) => sum + (Number(sale.totalAmount) || 0),
        0,
      );

      const shopRevenue = shopSales.reduce(
        (sum, sale) => sum + (Number(sale.totalAmount) || 0),
        0,
      );

      const totalRevenue =
        bookingRevenue + foodRevenue + drinkRevenue + shopRevenue;

      const totalExpenses = expenses.reduce(
        (sum, expense) => sum + (Number(expense.amount) || 0),
        0,
      );

      const netProfit = totalRevenue - totalExpenses;

      res.status(200).json({
        success: true,
        period,
        statistics: {
          totalRevenue,
          totalExpenses,
          netProfit,
          totalBookings,
        },
        revenueBreakdown: {
          bookingRevenue,
          foodRevenue,
          drinkRevenue,
          shopRevenue,
        },
        financialOverview: {
          revenue: totalRevenue,
          expenses: totalExpenses,
          profit: netProfit,
        },
      });
    } catch (error) {
      console.error("Reports API error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to generate reports.",
      });
    }
  },
);

// ========================================
// ADMIN DETAILED TRANSACTIONS API
// ========================================

app.get(
  "/api/admin/reports",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const timeZone = "Africa/Accra";
      const { period = "month", from, to } = req.query;

      // Convert a Ghana calendar date into its UTC equivalent.
      const ghanaDateToUTC = (year, month, day) => {
        const date = new Date(Date.UTC(year, month - 1, day));
        return new Date(date.getTime());
      };

      const getGhanaDate = (date) => {
        const parts = new Intl.DateTimeFormat("en-GB", {
          timeZone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).formatToParts(date);

        return Object.fromEntries(
          parts
            .filter((part) => part.type !== "literal")
            .map((part) => [part.type, Number(part.value)]),
        );
      };

      // Ghana uses UTC+0, so calendar boundaries are UTC boundaries.
      const today = getGhanaDate(new Date());

      let startDate = null;
      let endDate = null;

      const todayStart = ghanaDateToUTC(
        today.year,
        today.month,
        today.day,
      );

      const addDays = (date, days) => {
        const result = new Date(date);
        result.setUTCDate(result.getUTCDate() + days);
        return result;
      };

      // ========================================
      // SELECT REPORTING PERIOD
      // ========================================

      if (period === "business") {
        // Current Royal George business reporting period.
        const businessPeriod = getBusinessReportingPeriod();

        startDate = businessPeriod.start;
        endDate = businessPeriod.end;

      } else if (period === "today") {
        startDate = todayStart;
        endDate = addDays(todayStart, 1);

      } else if (period === "week") {
        const day = new Date(todayStart).getUTCDay();
        const mondayOffset = day === 0 ? -6 : 1 - day;

        startDate = addDays(todayStart, mondayOffset);
        endDate = addDays(startDate, 7);

      } else if (period === "month") {
        startDate = new Date(
          Date.UTC(today.year, today.month - 1, 1),
        );

        endDate = new Date(
          Date.UTC(today.year, today.month, 1),
        );

      } else if (period === "year") {
        startDate = new Date(
          Date.UTC(today.year, 0, 1),
        );

        endDate = new Date(
          Date.UTC(today.year + 1, 0, 1),
        );

      } else if (period === "custom") {
        const validDate = (value) =>
          /^\d{4}-\d{2}-\d{2}$/.test(value || "") &&
          !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
          new Date(`${value}T00:00:00Z`)
            .toISOString()
            .slice(0, 10) === value;

        if (!validDate(from) || !validDate(to) || from > to) {
          return res.status(400).json({
            success: false,
            message: "Please provide a valid custom date range.",
          });
        }

        startDate = new Date(`${from}T00:00:00Z`);
        endDate = addDays(
          new Date(`${to}T00:00:00Z`),
          1,
        );

      } else if (period !== "all") {
        return res.status(400).json({
          success: false,
          message: "Invalid report period.",
        });
      }

      // ========================================
      // DATE FILTERS
      // ========================================

      const dateFilter = startDate
        ? {
            createdAt: {
              $gte: startDate,
              $lt: endDate,
            },
          }
        : {};

      const paymentDateFilter = startDate
        ? {
            $gte: startDate,
            $lt: endDate,
          }
        : null;

      // ========================================
      // FETCH REPORT DATA
      // ========================================

      const [
        bookingRevenueResult,
        foodSales,
        drinkSales,
        shopSales,
        expenses,
        totalBookings,
      ] = await Promise.all([
        // Room revenue: individual payments received in the period.
        Booking.aggregate([
          { $unwind: "$payments" },

          ...(paymentDateFilter
            ? [
                {
                  $match: {
                    "payments.paymentDate": paymentDateFilter,
                  },
                },
              ]
            : []),

          {
            $group: {
              _id: null,
              total: {
                $sum: "$payments.amount",
              },
            },
          },
        ]),

        // Paid food sales.
        FoodSale.find({
          ...dateFilter,
          paymentStatus: "paid",
        }).select("totalAmount"),

        // Paid drink sales.
        DrinkSale.find({
          ...dateFilter,
          paymentStatus: "paid",
        }).select("totalAmount"),

        // Paid shop sales.
        ShopSale.find({
          ...dateFilter,
          paymentStatus: "paid",
        }).select("totalAmount"),

        // Expenses recorded during the period.
        Expense.find(dateFilter).select("amount"),

        // Booked reservations only.
        Booking.countDocuments({
          ...dateFilter,
          status: "booked",
        }),
      ]);

      // ========================================
      // CALCULATE REVENUE
      // ========================================

      const bookingRevenue =
        bookingRevenueResult[0]?.total || 0;

      const foodRevenue = foodSales.reduce(
        (sum, sale) =>
          sum + (Number(sale.totalAmount) || 0),
        0,
      );

      const drinkRevenue = drinkSales.reduce(
        (sum, sale) =>
          sum + (Number(sale.totalAmount) || 0),
        0,
      );

      const shopRevenue = shopSales.reduce(
        (sum, sale) =>
          sum + (Number(sale.totalAmount) || 0),
        0,
      );

      const totalRevenue =
        bookingRevenue +
        foodRevenue +
        drinkRevenue +
        shopRevenue;

      // ========================================
      // CALCULATE EXPENSES AND PROFIT
      // ========================================

      const totalExpenses = expenses.reduce(
        (sum, expense) =>
          sum + (Number(expense.amount) || 0),
        0,
      );

      const netProfit = totalRevenue - totalExpenses;

      // ========================================
      // SEND REPORT RESPONSE
      // ========================================

      res.status(200).json({
        success: true,
        period,

        statistics: {
          totalRevenue,
          totalExpenses,
          netProfit,
          totalBookings,
        },

        revenueBreakdown: {
          bookingRevenue,
          foodRevenue,
          drinkRevenue,
          shopRevenue,
        },

        financialOverview: {
          revenue: totalRevenue,
          expenses: totalExpenses,
          profit: netProfit,
        },
      });

    } catch (error) {
      console.error("Reports API error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to generate reports.",
      });
    }
  },
);



// ==========================================
// DRINK ROUTES
// ==========================================

app.post("/api/drinks", authenticateJWT, async (req, res) => {
  try {
    const drink = new Drink({
      ...req.body,
      userId: req.userId,
    });

    const savedDrink = await drink.save();

    await User.findByIdAndUpdate(req.userId, {
      $push: { drinks: savedDrink._id },
    });

    res.status(201).json({
      success: true,
      message: "Drink saved.",
      drinkId: savedDrink._id,
    });
  } catch (error) {
    console.error("Drink error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to save drink.",
    });
  }
});

// ==========================================
// SHOP ROUTES
// ==========================================

app.post("/api/shop", authenticateJWT, async (req, res) => {
  try {
    const shopItem = new ShopItem({
      ...req.body,
      userId: req.userId,
    });

    const savedShopItem = await shopItem.save();

    await User.findByIdAndUpdate(req.userId, {
      $push: { shopItems: savedShopItem._id },
    });

    res.status(201).json({
      success: true,
      message: "Shop item saved.",
      shopItemId: savedShopItem._id,
    });
  } catch (error) {
    console.error("Shop item error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to save shop item.",
    });
  }
});

// ==========================================
// EXPENSE ROUTES
// ==========================================

app.post("/api/expenses", authenticateJWT, async (req, res) => {
  try {
    const { name, category, amount, paymentMethod, description } = req.body;

    if (!name || !category || !amount || Number(amount) <= 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid expense name, category and amount.",
      });
    }

    const expense = new Expense({
      name,
      category,
      amount: Number(amount),
      paymentMethod,
      description,
      userId: req.userId,
    });

    const savedExpense = await expense.save();

    await User.findByIdAndUpdate(req.userId, {
      $push: { expenses: savedExpense._id },
    });

    res.status(201).json({
      success: true,
      message: "Expense saved successfully.",
      expenseId: savedExpense._id,
    });
  } catch (error) {
    console.error("Expense error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to save expense.",
    });
  }
});

// ==========================================
// ADMIN: GET ALL EXPENSES
// ==========================================

app.get(
  "/api/admin/expenses",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const expenses = await Expense.find()
        .populate("userId", "fullName email")
        .sort({ createdAt: -1 });

      res.status(200).json({
        success: true,
        expenses,
      });
    } catch (error) {
      console.error("Fetch expenses error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to retrieve expenses.",
      });
    }
  },
);

// ==========================================
// ADMIN: DELETE EXPENSE
// ==========================================

app.delete(
  "/api/admin/expenses/:id",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const expense = await Expense.findByIdAndDelete(req.params.id);

      if (!expense) {
        return res.status(404).json({
          success: false,
          message: "Expense not found.",
        });
      }

      await User.findByIdAndUpdate(expense.userId, {
        $pull: { expenses: expense._id },
      });

      res.status(200).json({
        success: true,
        message: "Expense deleted successfully.",
      });
    } catch (error) {
      console.error("Delete expense error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to delete expense.",
      });
    }
  },
);

// ==========================================
// ADMIN: EDIT EXPENSE
// ==========================================

app.put(
  "/api/admin/expenses/:id",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const { name, category, amount, paymentMethod, description } = req.body;

      if (
        !name ||
        !category ||
        amount === undefined ||
        !Number.isFinite(Number(amount)) ||
        Number(amount) <= 0
      ) {
        return res.status(400).json({
          success: false,
          message: "Please provide valid expense details.",
        });
      }

      const expense = await Expense.findById(req.params.id);

      if (!expense) {
        return res.status(404).json({
          success: false,
          message: "Expense not found.",
        });
      }

      expense.name = name.trim();
      expense.category = category;
      expense.amount = Number(amount);
      expense.paymentMethod = paymentMethod;
      expense.description = description || "";

      await expense.save();

      res.status(200).json({
        success: true,
        message: "Expense updated successfully.",
        expense,
      });
    } catch (error) {
      console.error("Update expense error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to update expense.",
      });
    }
  },
);

// ==========================================
// ADMIN DASHBOARD STATISTICS
// ==========================================
app.get(
  "/api/admin/dashboard",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      // Get the active business reporting period
      const { start, end } = getBusinessReportingPeriod();

      // Get today's date in Ghana timezone for check-ins and check-outs
      const timeZone = "Africa/Accra";

      const formatter = new Intl.DateTimeFormat("en-GB", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      });

      const getDateParts = (date) => {
        const parts = formatter.formatToParts(date);

        return Object.fromEntries(
          parts
            .filter((part) => part.type !== "literal")
            .map((part) => [part.type, Number(part.value)]),
        );
      };

      // Convert Ghana midnight into the corresponding UTC date
      const ghanaMidnightToUTC = (year, month, day) => {
        const targetUTC = Date.UTC(year, month - 1, day);

        let result = targetUTC;

        for (let i = 0; i < 3; i++) {
          const parts = getDateParts(new Date(result));

          const representedUTC = Date.UTC(
            parts.year,
            parts.month - 1,
            parts.day,
            parts.hour,
            parts.minute,
            parts.second,
          );

          result += targetUTC - representedUTC;
        }

        return new Date(result);
      };

      const todayParts = getDateParts(new Date());

      const tomorrowDate = new Date(
        Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day + 1),
      );

      const startOfToday = ghanaMidnightToUTC(
        todayParts.year,
        todayParts.month,
        todayParts.day,
      );

      const startOfTomorrow = ghanaMidnightToUTC(
        tomorrowDate.getUTCFullYear(),
        tomorrowDate.getUTCMonth() + 1,
        tomorrowDate.getUTCDate(),
      );

      // Bookings created during the active business reporting period
      const reportingPeriodBookingFilter = {
        createdAt: {
          $gte: start,
          $lt: end,
        },
      };

      const [
        totalBookings,
        totalRevenueResult,
        bookedBookings,
        availableBookings,
        totalCheckIns,
        totalCheckOuts,
        totalStaff,
        recentBookings,
      ] = await Promise.all([
        // Total bookings during the active reporting period
        Booking.countDocuments(reportingPeriodBookingFilter),

        // Actual payments received during the active reporting period
        Booking.aggregate([
          {
            $unwind: "$payments",
          },
          {
            $match: {
              "payments.paymentDate": {
                $gte: start,
                $lt: end,
              },
            },
          },
          {
            $group: {
              _id: null,
              total: {
                $sum: "$payments.amount",
              },
            },
          },
        ]),

        // Booked reservations created during the active reporting period
        Booking.countDocuments({
          ...reportingPeriodBookingFilter,
          status: "booked",
        }),

        // Available reservations created during the active reporting period
        Booking.countDocuments({
          ...reportingPeriodBookingFilter,
          status: "available",
        }),

        // Guests scheduled to check in today
        Booking.countDocuments({
          arrivalDate: {
            $gte: startOfToday,
            $lt: startOfTomorrow,
          },
          status: "booked",
        }),

        // Guests scheduled to check out today
        Booking.countDocuments({
          departureDate: {
            $gte: startOfToday,
            $lt: startOfTomorrow,
          },
          status: "booked",
        }),

        // All registered staff
        User.countDocuments({
          role: "staff",
        }),

        // Keep the latest five bookings
        Booking.find()
          .sort({ _id: -1 })
          .limit(5)
          .select(
            "clientName phoneNumber roomBooked amountPaid status arrivalDate departureDate",
          )
          .lean(),
      ]);

      res.status(200).json({
        success: true,
        statistics: {
          totalBookings,
          totalRevenue: totalRevenueResult[0]?.total || 0,
          bookedBookings,
          availableBookings,
          totalCheckIns,
          totalCheckOuts,
          totalStaff,
        },
        recentBookings,
      });
    } catch (error) {
      console.error("Admin dashboard error:", error);

      res.status(500).json({
        success: false,
        message: "Failed to load dashboard statistics.",
      });
    }
  },
);


// ==========================================
// ADMIN: UPDATE STAFF INFORMATION
// PUT /api/admin/staff/:id
// ==========================================

app.put(
  "/api/admin/staff/:id",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { fullName, email, phone } = req.body;

      // Validate staff ID
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid staff account ID.",
        });
      }

      // Validate required fields
      if (
        typeof fullName !== "string" ||
        !fullName.trim() ||
        typeof email !== "string" ||
        !email.trim()
      ) {
        return res.status(400).json({
          success: false,
          message: "Full name and email are required.",
        });
      }

      const normalizedEmail = email.trim().toLowerCase();

      // Find account
      const user = await User.findById(id);

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "Staff account not found.",
        });
      }

      // Prevent administrators from editing their own account
      if (String(user._id) === String(req.userId)) {
        return res.status(403).json({
          success: false,
          message: "You cannot edit your own account through Staff Management.",
        });
      }

      // Check whether another account uses this email
      const existingEmail = await User.findOne({
        email: normalizedEmail,
        _id: { $ne: id },
      });

      if (existingEmail) {
        return res.status(409).json({
          success: false,
          message: "This email address is already in use.",
        });
      }

      // Update permitted fields only
      user.fullName = fullName.trim();
      user.email = normalizedEmail;
      user.phone =
        typeof phone === "string" && phone.trim() ? phone.trim() : null;

      await user.save();

      return res.status(200).json({
        success: true,
        message: "Staff information updated successfully.",
        user: {
          _id: user._id,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          role: user.role,
          profileImage: user.profileImage,
          createdAt: user.createdAt,
          isActive: user.isActive,
        },
      });
    } catch (error) {
      console.error("Update staff error:", error);

      return res.status(500).json({
        success: false,
        message: "Failed to update staff information.",
      });
    }
  },
);

// ==========================================
// ADMIN: ACTIVATE / DEACTIVATE STAFF ACCOUNT
// PATCH /api/admin/staff/:id/status
// ==========================================

app.patch(
  "/api/admin/staff/:id/status",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { isActive } = req.body;

      // Validate staff ID
      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid staff account ID.",
        });
      }

      // Validate requested status
      if (typeof isActive !== "boolean") {
        return res.status(400).json({
          success: false,
          message: "Account status must be true or false.",
        });
      }

      // Find account
      const user = await User.findById(id);

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "Staff account not found.",
        });
      }

      // Prevent administrators from deactivating themselves
      if (String(user._id) === String(req.userId) && isActive === false) {
        return res.status(403).json({
          success: false,
          message: "You cannot deactivate your own account.",
        });
      }

      // Update account status
      user.isActive = isActive;

      await user.save();

      return res.status(200).json({
        success: true,
        message: isActive
          ? "Staff account activated successfully."
          : "Staff account deactivated successfully.",
        user: {
          _id: user._id,
          fullName: user.fullName,
          email: user.email,
          role: user.role,
          isActive: user.isActive,
        },
      });
    } catch (error) {
      console.error("Update staff status error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to update staff account status.",
      });
    }
  },
);

// ==========================================
// GET ALL BOOKINGS - ADMIN ONLY
// WITH SERVER-SIDE PAGINATION
// ==========================================

app.get(
  "/api/admin/bookings",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      // 1. Get pagination parameters
      const page = Math.max(1, parseInt(req.query.page) || 1);

      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 10));

      const skip = (page - 1) * limit;

      // 2. Get search and status filters
      const search = (req.query.search || "").trim();
      const status = req.query.status || "all";

      // 3. Build MongoDB filter
      const filter = {};

      if (status !== "all") {
        if (!["booked", "available"].includes(status)) {
          return res.status(400).json({
            success: false,
            message: "Invalid booking status.",
          });
        }

        filter.status = status;
      }

      // 4. Search guest name, phone number or booking ID
      if (search) {
        const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

        const searchConditions = [
          { clientName: { $regex: escapedSearch, $options: "i" } },
          { phoneNumber: { $regex: escapedSearch, $options: "i" } },
        ];

        // Allow exact MongoDB booking ID searches
        if (/^[a-fA-F0-9]{24}$/.test(search)) {
          searchConditions.push({ _id: search });
        }

        filter.$or = searchConditions;
      }

      // 5. Count matching bookings
      const total = await Booking.countDocuments(filter);

      // 6. Retrieve only the requested page
      const bookings = await Booking.find(filter)
        .sort({ _id: -1 })
        .skip(skip)
        .limit(limit)
        .select(
          "clientName phoneNumber roomBooked daysOfStay paymentMethod amountPaid payments arrivalDate departureDate timeIn timeOfDeparture status userId createdAt",
        )
        .lean();

      // 7. Calculate pagination information
      const totalPages = Math.ceil(total / limit);

      // 8. Send response
      res.status(200).json({
        success: true,
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
        bookings,
      });
    } catch (error) {
      console.error("Admin bookings error:", error);

      res.status(500).json({
        success: false,
        message: "Unable to retrieve bookings.",
      });
    }
  },
);

// ==========================================
// UPDATE BOOKING - ADMIN ONLY
// PAYMENT TOTALS ARE NOT EDITABLE HERE
// ==========================================

app.put(
  "/api/admin/bookings/:id",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const { id } = req.params;

      if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({
          success: false,
          message: "Invalid booking ID.",
        });
      }

      // Only reservation information can be edited here.
      // Payments must be recorded through the payment route.
      const allowedFields = [
        "clientName",
        "phoneNumber",
        "daysOfStay",
        "roomBooked",
        "arrivalDate",
        "timeIn",
        "timeOfDeparture",
        "departureDate",
        "status",
      ];

      const updates = {};

      for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
          updates[field] = req.body[field];
        }
      }

      // Validate days of stay
      if (updates.daysOfStay !== undefined) {
        const value = Number(updates.daysOfStay);

        if (!Number.isFinite(value) || value < 0) {
          return res.status(400).json({
            success: false,
            message: "Invalid days of stay.",
          });
        }

        updates.daysOfStay = value;
      }

      // Validate dates
      for (const field of ["arrivalDate", "departureDate"]) {
        if (updates[field] !== undefined) {
          const date = new Date(updates[field]);

          if (Number.isNaN(date.getTime())) {
            return res.status(400).json({
              success: false,
              message: `Invalid ${field}.`,
            });
          }

          updates[field] = date;
        }
      }

      // Validate booking status
      if (
        updates.status !== undefined &&
        !["booked", "available"].includes(updates.status)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid booking status.",
        });
      }

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({
          success: false,
          message: "No valid booking details provided.",
        });
      }

      const existingBooking = await Booking.findById(id);

      if (!existingBooking) {
        return res.status(404).json({
          success: false,
          message: "Booking not found.",
        });
      }

      const arrivalDate =
        updates.arrivalDate !== undefined
          ? updates.arrivalDate
          : existingBooking.arrivalDate;

      const departureDate =
        updates.departureDate !== undefined
          ? updates.departureDate
          : existingBooking.departureDate;

      if (arrivalDate && departureDate && departureDate < arrivalDate) {
        return res.status(400).json({
          success: false,
          message: "Departure date cannot be before arrival date.",
        });
      }

      // Check whether any actual values are changing
      const changedFields = Object.keys(updates).filter((field) => {
        const oldValue = existingBooking[field];
        const newValue = updates[field];

        if (oldValue instanceof Date || newValue instanceof Date) {
          return new Date(oldValue).getTime() !== new Date(newValue).getTime();
        }

        return String(oldValue ?? "") !== String(newValue ?? "");
      });

      const updatedBooking = await Booking.findByIdAndUpdate(
        id,
        { $set: updates },
        { new: true, runValidators: true },
      );

      // RECORD BOOKING UPDATE ACTIVITY
      if (changedFields.length > 0) {
        try {
          await Activity.create({
            action: "booking_updated",
            description: `Booking details updated for ${updatedBooking.clientName}. Changed: ${changedFields.join(", ")}.`,
            bookingId: updatedBooking._id,
            guestName: updatedBooking.clientName,
            performedBy: req.userId,
          });
        } catch (activityError) {
          console.error(
            "Booking update activity logging error:",
            activityError,
          );
        }
      }

      res.status(200).json({
        success: true,
        message: "Booking updated successfully.",
        booking: updatedBooking,
      });
    } catch (error) {
      console.error("Update booking error:", error);

      res.status(500).json({
        success: false,
        message: "Unable to update booking.",
      });
    }
  },
);

// ===============================
// ADMIN DAILY ACTIVITY
// ===============================
app.get(
  "/api/admin/activities",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const requestedLimit = Number.parseInt(req.query.limit, 10) || 10;
      const limit = Math.min(Math.max(requestedLimit, 1), 50);

      // Get today's date in Ghana time
      const now = new Date();

      const dateParts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Accra",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(now);

      const year = Number(dateParts.find((part) => part.type === "year").value);

      const month = Number(
        dateParts.find((part) => part.type === "month").value,
      );

      const day = Number(dateParts.find((part) => part.type === "day").value);

      // Ghana uses UTC+0
      const startOfDay = new Date(Date.UTC(year, month - 1, day));

      const startOfTomorrow = new Date(Date.UTC(year, month - 1, day + 1));

      // Retrieve today's activities
      const activities = await Activity.find({
        createdAt: {
          $gte: startOfDay,
          $lt: startOfTomorrow,
        },
      })
        .populate("performedBy", "fullName role")
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean();

      res.status(200).json({
        success: true,
        count: activities.length,
        activities,
      });
    } catch (error) {
      console.error("Daily activity error:", error);

      res.status(500).json({
        success: false,
        message: "Unable to load daily activities.",
      });
    }
  },
);

// ========================================
// ACTIVITY HISTORY - ALL RECORDS
// ========================================

app.get(
  "/api/admin/activities/history",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);

      const limit = Math.min(
        Math.max(Number.parseInt(req.query.limit, 10) || 10, 1),
        50,
      );

      const { search, type, staff, from, to } = req.query;

      // Build activity filters
      const filter = {};

      // Search descriptions and guest names
      if (search && search.trim()) {
        const escapedSearch = search
          .trim()
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

        const searchRegex = new RegExp(escapedSearch, "i");

        filter.$or = [{ description: searchRegex }, { guestName: searchRegex }];
      }

      // Filter by activity type
      const allowedTypes = [
        "booking_created",
        "payment_received",
        "booking_updated",
      ];

      if (type && type !== "all") {
        if (!allowedTypes.includes(type)) {
          return res.status(400).json({
            success: false,
            message: "Invalid activity type.",
          });
        }

        filter.action = type;
      }

      // Filter by staff member
      if (staff && staff !== "all") {
        if (!mongoose.Types.ObjectId.isValid(staff)) {
          return res.status(400).json({
            success: false,
            message: "Invalid staff member.",
          });
        }

        filter.performedBy = staff;
      }

      // Filter by date range (Ghana uses UTC+0)
      if (from || to) {
        filter.createdAt = {};

        if (from) {
          const startDate = new Date(`${from}T00:00:00.000Z`);

          if (Number.isNaN(startDate.getTime())) {
            return res.status(400).json({
              success: false,
              message: "Invalid start date.",
            });
          }

          filter.createdAt.$gte = startDate;
        }

        if (to) {
          const endDate = new Date(`${to}T00:00:00.000Z`);

          if (Number.isNaN(endDate.getTime())) {
            return res.status(400).json({
              success: false,
              message: "Invalid end date.",
            });
          }

          endDate.setUTCDate(endDate.getUTCDate() + 1);

          filter.createdAt.$lt = endDate;
        }

        if (
          from &&
          to &&
          new Date(`${from}T00:00:00.000Z`) > new Date(`${to}T00:00:00.000Z`)
        ) {
          return res.status(400).json({
            success: false,
            message: "The start date cannot be after the end date.",
          });
        }
      }

      // Pagination
      const skip = (page - 1) * limit;

      const [activities, total, staffIds] = await Promise.all([
        Activity.find(filter)
          .populate("performedBy", "fullName role")
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),

        Activity.countDocuments(filter),

        Activity.distinct("performedBy"),
      ]);

      // Get staff members for the staff filter
      const staffOptions = await User.find({
        _id: { $in: staffIds },
      })
        .select("fullName role")
        .sort({ fullName: 1 })
        .lean();

      res.status(200).json({
        success: true,
        activities,
        pagination: {
          currentPage: page,
          limit,
          totalRecords: total,
          totalPages: Math.ceil(total / limit),
        },
        staffOptions,
      });
    } catch (error) {
      console.error("Activity history error:", error);

      res.status(500).json({
        success: false,
        message: "Unable to load activity history.",
      });
    }
  },
);

// ==========================================
// ATTENDANCE ROUTES
// ==========================================

// Ghana date in YYYY-MM-DD format
function getGhanaDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Accra",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = {};
  parts.forEach((part) => {
    values[part.type] = part.value;
  });

  return `${values.year}-${values.month}-${values.day}`;
}

function getGhanaAttendanceTime(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Accra",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const values = {};

  parts.forEach((part) => {
    values[part.type] = part.value;
  });

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
  };
}

// Basic public PIN-attempt protection.
// Note: this is in-memory and resets when the server restarts.
const attendancePinAttempts = new Map();

function getAttendanceAttemptKey(req, staffId) {
  return `${req.ip}:${staffId}`;
}

function isAttendancePinBlocked(req, staffId) {
  const key = getAttendanceAttemptKey(req, staffId);
  const attempt = attendancePinAttempts.get(key);

  if (!attempt) return false;

  if (Date.now() > attempt.blockedUntil) {
    attendancePinAttempts.delete(key);
    return false;
  }

  return attempt.blockedUntil > Date.now();
}

function recordAttendancePinFailure(req, staffId) {
  const key = getAttendanceAttemptKey(req, staffId);
  const attempt = attendancePinAttempts.get(key) || {
    count: 0,
    blockedUntil: 0,
  };

  attempt.count += 1;

  // Block for 15 minutes after 5 failed attempts
  if (attempt.count >= 5) {
    attempt.blockedUntil = Date.now() + 15 * 60 * 1000;
  }

  attendancePinAttempts.set(key, attempt);
}

function clearAttendancePinFailures(req, staffId) {
  attendancePinAttempts.delete(getAttendanceAttemptKey(req, staffId));
}

// Verify a staff member's attendance PIN
async function verifyAttendancePin(req, res, staffId, pin) {
  if (!staffId || !/^\d{6}$/.test(String(pin || ""))) {
    res.status(400).json({
      success: false,
      message: "Please provide a valid account ID and 6-digit PIN.",
    });
    return null;
  }

  if (isAttendancePinBlocked(req, staffId)) {
    res.status(429).json({
      success: false,
      message:
        "Too many incorrect PIN attempts. Please try again in 15 minutes.",
    });
    return null;
  }

  const staff = await User.findOne({
    _id: staffId,
    role: { $in: ["staff", "admin"] },
    isActive: true,
  }).select("+attendancePinHash");

  if (!staff || !staff.attendancePinHash) {
    res.status(400).json({
      success: false,
      message: "Account not found or attendance PIN has not been set.",
    });
    return null;
  }

  const pinMatches = await bcrypt.compare(
    String(pin),
    staff.attendancePinHash
  );

  if (!pinMatches) {
    recordAttendancePinFailure(req, staffId);

    res.status(401).json({
      success: false,
      message: "Incorrect attendance PIN.",
    });
    return null;
  }

  clearAttendancePinFailures(req, staffId);

  return staff;
}


// ------------------------------------------
// PUBLIC: GET ACTIVE STAFF FOR ATTENDANCE
// ------------------------------------------

app.get("/api/attendance/staff", async (req, res) => {
  try {
    const staff = await User.find({
      role: { $in: ["staff", "admin"] },
      isActive: true,
    })
      .select("fullName")
      .sort({ fullName: 1 })
      .lean();

    res.status(200).json({
      success: true,
      staff: staff.map((person) => ({
        _id: person._id,
        fullName: person.fullName,
      })),
    });
  } catch (error) {
    console.error("Attendance staff list error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to load attendance list.",
    });
  }
});



// ------------------------------------------
// PROTECTED: STAFF SET THEIR OWN PIN
// ------------------------------------------

app.post("/api/attendance/set-pin", authenticateJWT, async (req, res) => {
  try {
    const { pin } = req.body;

    if (!/^\d{6}$/.test(String(pin || ""))) {
      return res.status(400).json({
        success: false,
        message: "Your attendance PIN must contain exactly 6 digits.",
      });
    }

    const user = await User.findById(req.userId);

    if (
      !user ||
      !["staff", "admin"].includes(user.role) ||
      !user.isActive
    ) {
      return res.status(403).json({
        success: false,
        message: "Only active staff members and administrators can set an attendance PIN.",
      });
    }

    user.attendancePinHash = await bcrypt.hash(String(pin), 10);
    await user.save();

    res.status(200).json({
      success: true,
      message: "Your attendance PIN has been saved.",
    });
  } catch (error) {
    console.error("Set attendance PIN error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to save attendance PIN.",
    });
  }
});

// ------------------------------------------
// PUBLIC: STAFF CLOCK IN
// ------------------------------------------

app.post("/api/attendance/clock-in", async (req, res) => {
  try {
    const { staffId, pin, shift } = req.body;

    if (!["day", "night"].includes(shift)) {
      return res.status(400).json({
        success: false,
        message: "Please select either the day or night shift.",
      });
    }

    const staff = await verifyAttendancePin(req, res, staffId, pin);

    if (!staff) return;

    const now = new Date();

    // Get the current Ghana date and time.
    const ghanaTime = getGhanaAttendanceTime(now);

    const currentMinutes = ghanaTime.hour * 60 + ghanaTime.minute;

    let workDate = getGhanaDateString(now);

    // DAY SHIFT: 5:30 AM - 5:29 PM
    if (shift === "day") {
      if (currentMinutes < 330 || currentMinutes >= 1050) {
        return res.status(400).json({
          success: false,
          message:
            "Day shift clock-in is only available between 5:30 AM and 5:29 PM Ghana time.",
        });
      }
    }

    // NIGHT SHIFT: 5:30 PM - 5:29 AM
    if (shift === "night") {
      if (currentMinutes >= 330 && currentMinutes < 1050) {
        return res.status(400).json({
          success: false,
          message:
            "Night shift clock-in is only available between 5:30 PM and 5:29 AM Ghana time.",
        });
      }

      // After midnight, assign the previous Ghana date.
      if (currentMinutes < 330) {
        const yesterday = new Date(
          Date.UTC(ghanaTime.year, ghanaTime.month - 1, ghanaTime.day - 1),
        );

        workDate = yesterday.toISOString().slice(0, 10);
      }
    }

    // Official shift starting time.
    // Ghana uses UTC+0.
    const shiftStart = new Date(
      `${workDate}T${shift === "day" ? "06:00:00" : "18:00:00"}.000Z`,
    );

    // 30-minute late grace period.
    const graceEnd = new Date(shiftStart.getTime() + 30 * 60 * 1000);

    const isLate = now > graceEnd;

    const lateMinutes = isLate
      ? Math.ceil((now.getTime() - graceEnd.getTime()) / 60000)
      : 0;

    // Check whether attendance already exists.
    const existingRecord = await Attendance.findOne({
      staffId: staff._id,
      shift,
      workDate,
    });

    if (existingRecord) {
      return res.status(409).json({
        success: false,
        message: existingRecord.clockOut
          ? "Attendance has already been completed for this shift."
          : "You are already clocked in for this shift.",
      });
    }

    // Prevent staff from clocking into another shift
    // while they still have an active attendance record.
    const activeAttendance = await Attendance.findOne({
      staffId: staff._id,
      status: "on-duty",
      clockOut: null,
    });

    if (activeAttendance) {
      return res.status(409).json({
        success: false,
        message: `You are still clocked in for the ${activeAttendance.shift} shift. Please clock out before starting another shift.`,
      });
    }

    // Create attendance record.
    const attendance = await Attendance.create({
      staffId: staff._id,
      staffName: staff.fullName,
      shift,
      workDate,
      clockIn: now,
      isLate,
      lateMinutes,
      status: "on-duty",
    });

    res.status(201).json({
      success: true,
      message: isLate
        ? "Clock-in recorded. You arrived late."
        : "Clock-in recorded successfully.",
      attendance,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Attendance has already been recorded for this shift.",
      });
    }

    console.error("Attendance clock-in error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to record clock-in.",
    });
  }
});

// ------------------------------------------
// PUBLIC: STAFF CLOCK OUT
// ------------------------------------------

app.post("/api/attendance/clock-out", async (req, res) => {
  try {
    const { staffId, pin } = req.body;

    const staff = await verifyAttendancePin(req, res, staffId, pin);

    if (!staff) return;

    const attendance = await Attendance.findOne({
      staffId: staff._id,
      clockOut: null,
      status: "on-duty",
    }).sort({ clockIn: -1 });

    if (!attendance) {
      return res.status(404).json({
        success: false,
        message: "You do not have an active clock-in.",
      });
    }

    const now = new Date();

    const durationMs = now.getTime() - attendance.clockIn.getTime();

    if (durationMs <= 0) {
      return res.status(400).json({
        success: false,
        message: "Clock-out time must be after clock-in time.",
      });
    }

    attendance.clockOut = now;
    attendance.workingHours = Number(
      (durationMs / (1000 * 60 * 60)).toFixed(2),
    );
    attendance.status = attendance.isLate ? "late" : "present";

    await attendance.save();

    res.status(200).json({
      success: true,
      message: "Clock-out recorded successfully.",
      attendance,
    });
  } catch (error) {
    console.error("Attendance clock-out error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to record clock-out.",
    });
  }
});

// ------------------------------------------
// ADMIN: ATTENDANCE OVERVIEW
// ------------------------------------------

app.get(
  "/api/admin/attendance/overview",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const today = getGhanaDateString();

      const [onDuty, todayRecords, activeStaff] = await Promise.all([
        Attendance.find({
          status: "on-duty",
          clockOut: null,
        })
          .sort({ clockIn: -1 })
          .lean(),

        Attendance.find({
          workDate: today,
        })
          .sort({ clockIn: -1 })
          .lean(),

        User.countDocuments({
        role: { $in: ["staff", "admin"] },
        isActive: true,
        }),
      ]);

      const presentToday = todayRecords.filter(
        (record) => record.clockOut !== null,
      ).length;

      const lateToday = todayRecords.filter((record) => record.isLate).length;

      res.status(200).json({
        success: true,
        date: today,
        activeStaff,
        currentlyOnDuty: onDuty.length,
        presentToday,
        lateToday,
        onDuty,
        todayRecords,
      });
    } catch (error) {
      console.error("Attendance overview error:", error);

      res.status(500).json({
        success: false,
        message: "Unable to load attendance overview.",
      });
    }
  },
);

// ------------------------------------------
// ADMIN: ATTENDANCE HISTORY AND FILTERS
// ------------------------------------------

app.get(
  "/api/admin/attendance",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const {
        period = "today",
        staffId,
        shift,
        status,
        startDate,
        endDate,
      } = req.query;

      const today = getGhanaDateString();
      const todayDate = new Date(`${today}T00:00:00.000Z`);

      let fromDate = null;
      let toDate = today;

      if (period === "today") {
        fromDate = today;
      } else if (period === "yesterday") {
        const yesterday = new Date(todayDate);
        yesterday.setUTCDate(yesterday.getUTCDate() - 1);
        fromDate = getGhanaDateString(yesterday);
        toDate = fromDate;
      } else if (period === "week" || period === "last-week") {
        const monday = new Date(todayDate);
        const day = monday.getUTCDay();
        monday.setUTCDate(monday.getUTCDate() - (day === 0 ? 6 : day - 1));

        if (period === "last-week") {
          monday.setUTCDate(monday.getUTCDate() - 7);
          const sunday = new Date(monday);
          sunday.setUTCDate(sunday.getUTCDate() + 6);
          toDate = getGhanaDateString(sunday);
        }

        fromDate = getGhanaDateString(monday);
      } else if (period === "month" || period === "last-month") {
        const monthStart = new Date(
          Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth(), 1),
        );

        if (period === "last-month") {
          monthStart.setUTCMonth(monthStart.getUTCMonth() - 1);
          const lastDay = new Date(
            Date.UTC(
              monthStart.getUTCFullYear(),
              monthStart.getUTCMonth() + 1,
              0,
            ),
          );
          toDate = getGhanaDateString(lastDay);
        }

        fromDate = getGhanaDateString(monthStart);
      } else if (period === "custom") {
        if (!startDate || !endDate) {
          return res.status(400).json({
            success: false,
            message: "Please provide both startDate and endDate.",
          });
        }

        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(endDate) ||
          startDate > endDate
        ) {
          return res.status(400).json({
            success: false,
            message: "Please provide a valid custom date range.",
          });
        }

        fromDate = startDate;
        toDate = endDate;
      } else if (period === "all") {
        fromDate = null;
        toDate = null;
      } else {
        return res.status(400).json({
          success: false,
          message: "Invalid attendance period.",
        });
      }

      const filter = {};

      if (fromDate && toDate) {
        filter.workDate = {
          $gte: fromDate,
          $lte: toDate,
        };
      }

      if (staffId) filter.staffId = staffId;

      if (shift && ["day", "night"].includes(shift)) {
        filter.shift = shift;
      }

      if (
        status &&
        ["on-duty", "present", "late", "incomplete"].includes(status)
      ) {
        filter.status = status;
      }

      const records = await Attendance.find(filter)
        .sort({ workDate: -1, clockIn: -1 })
        .lean();

      const completedRecords = records.filter((record) => record.clockOut);

      const totalHours = completedRecords.reduce(
        (total, record) => total + Number(record.workingHours || 0),
        0,
      );

      const uniquePresentDates = new Set(
        records.map((record) => `${record.staffId}_${record.workDate}`),
      );

      res.status(200).json({
        success: true,
        period,
        totalRecords: records.length,
        totalLateArrivals: records.filter((record) => record.isLate).length,
        daysPresent: uniquePresentDates.size,
        averageWorkingHours: completedRecords.length
          ? Number((totalHours / completedRecords.length).toFixed(2))
          : 0,
        records,
      });
    } catch (error) {
      console.error("Attendance history error:", error);

      res.status(500).json({
        success: false,
        message: "Unable to load attendance history.",
      });
    }
  },
);

// ------------------------------------------
// PUBLIC: STAFF VIEW THEIR OWN ATTENDANCE
// ------------------------------------------

app.post("/api/attendance/my-history", async (req, res) => {
  try {
    const { staffId, pin } = req.body;

    const staff = await verifyAttendancePin(req, res, staffId, pin);

    if (!staff) return;

    const records = await Attendance.find({
      staffId: staff._id,
    })
      .sort({ workDate: -1, clockIn: -1 })
      .limit(30)
      .lean();

    const completedRecords = records.filter((record) => record.clockOut);

    const totalHours = completedRecords.reduce(
      (total, record) => total + Number(record.workingHours || 0),
      0,
    );

    const daysPresent = new Set(records.map((record) => record.workDate)).size;

    const lateArrivals = records.filter((record) => record.isLate).length;

    const averageHours = completedRecords.length
      ? Number((totalHours / completedRecords.length).toFixed(2))
      : 0;

    res.status(200).json({
      success: true,
      summary: {
        daysPresent,
        lateArrivals,
        averageHours,
      },
      records,
    });
  } catch (error) {
    console.error("Staff attendance history error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to load your attendance history.",
    });
  }
});



// ==========================================
// ADMIN SETTINGS
// GET AND UPDATE GUESTHOUSE SETTINGS
// ==========================================

const getOrCreateSettings = async () => {
  return await Settings.findOneAndUpdate(
    { settingsKey: "royal-george-settings" },
    { $setOnInsert: {} },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true,
      runValidators: true,
    }
  );
};

// GET SETTINGS
app.get(
  "/api/admin/settings",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const settings = await getOrCreateSettings();

      return res.status(200).json({
        success: true,
        settings,
      });
    } catch (error) {
      console.error("Get settings error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to load system settings.",
      });
    }
  }
);

// UPDATE SETTINGS
app.put(
  "/api/admin/settings",
  authenticateJWT,
  requireAdmin,
  async (req, res) => {
    try {
      const allowedFields = [
        "guesthouseName",
        "phone",
        "email",
        "website",
        "address",
        "logo",
        "dayShiftStart",
        "nightShiftStart",
        "gracePeriodMinutes",
        "currency",
        "timezone",
        "dateFormat",
      ];

      const updates = {};

      for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
          updates[field] = req.body[field];
        }
      }

      if (Object.keys(updates).length === 0) {
        return res.status(400).json({
          success: false,
          message: "No valid settings were provided.",
        });
      }

      // Validate guesthouse name
      if (
        updates.guesthouseName !== undefined &&
        (typeof updates.guesthouseName !== "string" ||
          !updates.guesthouseName.trim())
      ) {
        return res.status(400).json({
          success: false,
          message: "Guesthouse name cannot be empty.",
        });
      }

      // Validate text fields
      const textFields = [
        "guesthouseName",
        "phone",
        "email",
        "website",
        "address",
        "logo",
      ];

      for (const field of textFields) {
        if (
          updates[field] !== undefined &&
          (typeof updates[field] !== "string" ||
            updates[field].length > 500)
        ) {
          return res.status(400).json({
            success: false,
            message: `Invalid ${field} value.`,
          });
        }

        if (typeof updates[field] === "string") {
          updates[field] = updates[field].trim();
        }
      }

      // Validate shift times
      const timeFields = ["dayShiftStart", "nightShiftStart"];

      for (const field of timeFields) {
        if (
          updates[field] !== undefined &&
          (typeof updates[field] !== "string" ||
            !/^([01]\d|2[0-3]):[0-5]\d$/.test(updates[field]))
        ) {
          return res.status(400).json({
            success: false,
            message: `Invalid ${field}. Use HH:mm format.`,
          });
        }
      }

      // Validate grace period
      if (updates.gracePeriodMinutes !== undefined) {
        const grace = Number(updates.gracePeriodMinutes);

        if (
          !Number.isInteger(grace) ||
          grace < 0 ||
          grace > 180
        ) {
          return res.status(400).json({
            success: false,
            message: "Grace period must be between 0 and 180 minutes.",
          });
        }

        updates.gracePeriodMinutes = grace;
      }

      // Validate currency
      if (
        updates.currency !== undefined &&
        !["GHS", "USD", "GBP", "EUR", "NGN"].includes(updates.currency)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid currency selection.",
        });
      }

      // Validate date format
      if (
        updates.dateFormat !== undefined &&
        !["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"].includes(
          updates.dateFormat
        )
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid date format selection.",
        });
      }

      // Validate timezone
      if (updates.timezone !== undefined) {
        try {
          new Intl.DateTimeFormat("en-US", {
            timeZone: updates.timezone,
          });
        } catch {
          return res.status(400).json({
            success: false,
            message: "Invalid timezone selection.",
          });
        }
      }

      const settings = await Settings.findOneAndUpdate(
        { settingsKey: "royal-george-settings" },
        { $set: updates, $setOnInsert: {} },
        {
          new: true,
          upsert: true,
          setDefaultsOnInsert: true,
          runValidators: true,
        }
      );

      return res.status(200).json({
        success: true,
        message: "Settings updated successfully.",
        settings,
      });
    } catch (error) {
      console.error("Update settings error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to update system settings.",
      });
    }
  }
);

// ==========================================
// 404 HANDLER
// Keep this AFTER all application routes
// ==========================================

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// ==========================================
// DATABASE CONNECTION & SERVER START
// ==========================================

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("✅ Connected to MongoDB Atlas");

    app.listen(PORT, () => {
      console.log(`🚀 RG Backend running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error("❌ MongoDB connection error:", error);
    process.exit(1);
  });
