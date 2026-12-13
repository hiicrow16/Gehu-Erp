const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();

const Order = require("../models/Order");
const Student = require("../models/Student");
const Stock = require("../models/Stock");
const Product = require("../models/Product");
const Coupon = require("../models/Coupon");
const StoreImage = require("../models/StoreImage");
const StoreSettings = require("../models/StoreSettings");
const catalog = require("../lib/catalog");
const { uploadImage } = require("../middleware/storeUpload");
const { priceOrder, PricingError } = require("../lib/pricing");
const inventory = require("../lib/stock");
const rules = require("../lib/orderRules");
const { protect, optionalAuth, authorize } = require("../middleware/auth");
const { sendOrderSms } = require("../lib/sms");
const { rateLimit } = require("../lib/rateLimit");

// Each order reserves stock, so an unlimited public checkout lets one bot empty the shelves.
const orderLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 15, message: "Too many orders from this connection. Please try again later." });
const trackLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 40, message: "Too many lookups. Please wait a few minutes and try again." });

const DELIVERY_DAYS = 7;

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sameId = (a, b) => !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const fail = (res, code, message) => res.status(code).json({ success: false, message });

// First request after a fresh install copies the built-in catalog into the database (once).
router.use(async (req, res, next) => {
  try {
    await catalog.ensureSeeded();
    next();
  } catch (err) {
    console.error("Store setup failed:", err.message);
    fail(res, 503, "The store is not available right now.");
  }
});

// Price a cart using the live products, coupons and settings from the database.
async function priceCart(items, { couponCode, isStudent }) {
  const [products, settings] = await Promise.all([catalog.activeProductMap(), catalog.getSettings()]);
  const coupon = couponCode && String(couponCode).trim() ? await catalog.findCoupon(couponCode) : null;
  return priceOrder(items, { couponCode, isStudent, products, coupon, student: settings.studentDiscount });
}

// Per-product units sold (non-cancelled orders).
async function soldByProduct() {
  const rows = await Order.aggregate([
    { $match: { status: { $ne: "Cancelled" } } },
    { $unwind: "$items" },
    { $group: { _id: "$items.productId", sold: { $sum: "$items.quantity" } } },
  ]);
  return Object.fromEntries(rows.map((r) => [r._id, r.sold]));
}

// If the request carries a valid STUDENT token, return that student's profile
// (checked against the database, so a deactivated account loses the discount).
// Anyone else - guest, faculty, admin, expired token - gets null.
async function getLoggedInStudent(req) {
  if (!req.user || req.user.role !== "student" || !req.user.profileId) return null;
  const student = await Student.findById(req.user.profileId).populate("user", "isActive");
  if (!student || !student.user || student.user.isActive === false) return null;
  return student;
}

// Has this customer already used a once-per-customer coupon?
async function couponAlreadyUsed(coupon, { email, studentId }) {
  if (!coupon || !coupon.oncePerCustomer) return false;
  const who = [];
  if (email) who.push({ email: String(email).trim().toLowerCase() });
  if (studentId) who.push({ studentId: new RegExp(`^${escapeRegex(String(studentId).trim())}$`, "i") });
  if (!who.length) return false;
  return !!(await Order.exists({ couponCode: coupon.code, status: { $ne: "Cancelled" }, $or: who }));
}

// Optional global cap: add `maxUses: 100` to a coupon in lib/coupons.js. Cancelled orders free their use.
async function couponExhausted(coupon) {
  if (!coupon || !coupon.maxUses) return false;
  return (await Order.countDocuments({ couponCode: coupon.code, status: { $ne: "Cancelled" } })) >= coupon.maxUses;
}

// Everything the buyer is allowed to see about an order (no email/phone/address).
function publicOrder(o) {
  return {
    _id: o._id,
    createdAt: o.createdAt,
    estimatedDelivery: o.estimatedDelivery,
    items: o.items,
    subtotal: o.subtotal,
    discountAmount: o.discountAmount,
    discountLabel: o.discountLabel,
    couponCode: o.couponCode,
    totalAmount: o.totalAmount,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    status: o.status,
    statusHistory: o.statusHistory && o.statusHistory.length ? o.statusHistory : [{ status: "Pending", at: o.createdAt }],
    cancellable: rules.customerCancelError(o) === null,
    cancelReason: o.cancelReason,
    cancelledBy: o.cancelledBy,
    refundStatus: o.refundStatus,
  };
}

// Cancel in ONE atomic step so two simultaneous cancels can't both restock.
// Returns the updated order, or null if it was no longer in a cancellable state.
async function cancelOrder(id, { by, reason, allowedFrom }) {
  const now = new Date();
  const prev = await Order.findOneAndUpdate(
    { _id: id, status: { $in: allowedFrom } },
    {
      $set: { status: "Cancelled", cancelledBy: by, cancelReason: reason, cancelledAt: now },
      $push: { statusHistory: { status: "Cancelled", at: now, by, note: reason } },
    },
    { returnDocument: "before" }
  );
  if (!prev) return null;
  const after = {};
  if (prev.stockReserved && !prev.stockRestored) {
    await inventory.release(prev.items);
    after.stockRestored = true;
  }
  if (prev.paymentMethod === "UPI" && prev.paymentStatus === "Paid") after.refundStatus = "Refund Due";
  if (Object.keys(after).length) await Order.updateOne({ _id: id }, { $set: after });
  return Order.findById(id);
}

// GET /api/store/items - public product catalog (no login required)
// Only products the admin has switched on. Carries LIVE stock, and `sold` for "Popularity" sorting,
// plus the public store settings (notice banner, UPI QR image).
router.get("/items", async (req, res) => {
  try {
    const products = await Product.find({ active: true }).sort({ sortOrder: 1, createdAt: 1 }).lean();
    let sold = {};
    let stock = {};
    try { sold = await soldByProduct(); } catch (err) { console.error("Could not compute popularity:", err.message); }
    try {
      const map = await inventory.stockMap();
      stock = Object.fromEntries(Object.entries(map).map(([k, v]) => [k, v.stock]));
    } catch (err) { console.error("Could not load stock:", err.message); }
    const settings = await catalog.getSettings();
    res.json({
      success: true,
      items: products.map((p) => catalog.publicProduct(p, stock[p.productId], sold[p.productId])),
      settings: {
        notice: settings.notice || "",
        upiId: settings.upiId || "",
        upiQr: catalog.imageUrl(settings.upiQr),
        studentDiscountPercent: settings.studentDiscount && settings.studentDiscount.enabled ? settings.studentDiscount.percent : 0,
      },
    });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not load the store.");
  }
});

// GET /api/store/images/:id - public product photo / QR image (stored in the database)
router.get("/images/:id", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).end();
    if (req.headers["if-none-match"] === `"${req.params.id}"`) return res.status(304).end();
    const img = await StoreImage.findById(req.params.id).lean();
    if (!img) return res.status(404).end();
    res.set({
      "Content-Type": img.contentType,
      "Cache-Control": "public, max-age=31536000, immutable", // a replaced photo gets a new id
      ETag: `"${req.params.id}"`,
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "cross-origin",
    });
    res.send(img.data.buffer ? Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length) : img.data);
  } catch (err) {
    console.error(err);
    res.status(500).end();
  }
});

// GET /api/store/me - pre-fill details for a logged-in student's checkout.
// Guests (or any non-student) just get { student: null }.
router.get("/me", optionalAuth, async (req, res) => {
  try {
    const student = await getLoggedInStudent(req);
    if (!student) return res.json({ success: true, student: null });
    res.json({
      success: true,
      student: { name: student.name, email: student.email || "", phone: student.phone || "", studentId: student.studentId },
    });
  } catch (err) {
    console.error(err);
    res.json({ success: true, student: null });
  }
});

// POST /api/store/quote - price a cart without placing an order.
// Body: { items, couponCode, email?, studentId? }. Prices, discounts and stock are
// all computed here; the browser only displays them. The real checkout recalculates everything again.
router.post("/quote", optionalAuth, async (req, res) => {
  try {
    const student = await getLoggedInStudent(req);
    const { items, couponCode, email, studentId } = req.body;

    const priced = await priceCart(items, { couponCode, isStudent: !!student });
    await inventory.assertAvailable(priced.lines);

    const who = { email, studentId: student ? student.studentId : studentId };
    if (await couponAlreadyUsed(priced.coupon, who)) throw new PricingError(`You've already used ${priced.coupon.code}.`);
    if (await couponExhausted(priced.coupon)) throw new PricingError(`${priced.coupon.code} has reached its usage limit.`);

    res.json({
      success: true,
      subtotal: priced.subtotal,
      discountAmount: priced.discountAmount,
      discountLabel: priced.discountLabel,
      couponCode: priced.couponCode,
      couponSkipped: priced.couponSkipped,
      studentDiscount: priced.studentDiscount,
      totalAmount: priced.totalAmount,
    });
  } catch (err) {
    if (err instanceof PricingError) return fail(res, 400, err.message);
    console.error(err);
    fail(res, 500, "Could not price your cart.");
  }
});

// POST /api/store/orders - public checkout submission (no login required)
router.post("/orders", orderLimiter, optionalAuth, async (req, res) => {
  let reserved = null;
  try {
    const { customerName, email, phone, address, studentId, items, paymentMethod, transactionRef, couponCode } = req.body;

    if (!customerName || !email || !phone || !address) return fail(res, 400, "Name, email, phone and address are required.");
    if (!/^\S+@\S+\.\S+$/.test(String(email).trim())) return fail(res, 400, "Enter a valid email address.");
    if (String(phone).replace(/\D/g, "").length < 10) return fail(res, 400, "Enter a valid phone number.");
    if (!["UPI", "COD"].includes(paymentMethod)) return fail(res, 400, "Choose a valid payment method.");

    let ref;
    if (paymentMethod === "UPI") {
      ref = String(transactionRef || "").trim();
      if (!ref) return fail(res, 400, "Enter your UPI transaction/reference ID after paying.");
      if (!/^[A-Za-z0-9-]{6,40}$/.test(ref)) return fail(res, 400, "That UPI reference ID doesn't look right (6-40 letters/numbers).");
      // The same payment can't be used for two orders
      if (await Order.exists({ transactionRef: ref, status: { $ne: "Cancelled" } })) {
        return fail(res, 400, "That UPI reference ID has already been used on another order.");
      }
    }

    // Rebuild the order from the trusted server catalog and rules so a
    // tampered client request can't change prices, sizes, discounts or totals.
    const student = await getLoggedInStudent(req);
    const priced = await priceCart(items, { couponCode, isStudent: !!student });

    // A logged-in student's real roll number always wins over whatever was typed,
    // so their order can be tracked and the discount can't be borrowed.
    const finalStudentId = student ? student.studentId : studentId;

    if (await couponAlreadyUsed(priced.coupon, { email, studentId: finalStudentId })) {
      return fail(res, 400, `You've already used ${priced.coupon.code}.`);
    }
    if (await couponExhausted(priced.coupon)) return fail(res, 400, `${priced.coupon.code} has reached its usage limit.`);

    // Take the stock first (atomic); if saving the order then fails, it is put back.
    await inventory.reserve(priced.lines);
    reserved = priced.lines;

    const now = new Date();
    const order = await Order.create({
      customerName,
      email,
      phone,
      address,
      studentId: finalStudentId,
      items: priced.lines,
      subtotal: priced.subtotal,
      discountAmount: priced.discountAmount,
      discountLabel: priced.discountLabel || undefined,
      couponCode: priced.couponCode || undefined,
      studentDiscount: priced.studentDiscount,
      totalAmount: priced.totalAmount,
      paymentMethod,
      transactionRef: ref,
      paymentStatus: paymentMethod === "UPI" ? "Awaiting Verification" : "Pay on Pickup",
      estimatedDelivery: new Date(now.getTime() + DELIVERY_DAYS * 24 * 60 * 60 * 1000),
      statusHistory: [{ status: "Pending", at: now, by: "customer", note: "Order placed" }],
      stockReserved: true,
    });
    reserved = null;

    // Not awaited on purpose: a slow or failing SMS provider must never delay or break a saved order.
    sendOrderSms(order);

    res.status(201).json({ success: true, order });
  } catch (err) {
    if (reserved) await inventory.release(reserved).catch((e) => console.error("Stock rollback failed:", e.message));
    if (err instanceof PricingError) return fail(res, 400, err.message);
    console.error(err);
    fail(res, 500, "Could not place order.");
  }
});

// GET /api/store/track?orderId=...&studentId=...
// Public order lookup ("Track Your Order" form). Needs BOTH the order ID and the
// student ID entered at checkout. Returns status + timeline only, never email/phone/address.
router.get("/track", trackLimiter, async (req, res) => {
  try {
    const { orderId, studentId } = req.query;
    if (!orderId || !studentId) return fail(res, 400, "Enter both your Order ID and Student ID.");

    const id = String(orderId).trim();
    const order = mongoose.isValidObjectId(id) ? await Order.findById(id) : null;

    // Same message whether the order doesn't exist or the student ID is wrong, so this can't probe for valid IDs.
    if (!order || !sameId(order.studentId, studentId)) {
      return fail(res, 404, "No matching order found. Double-check your Order ID and Student ID.");
    }
    res.json({ success: true, order: publicOrder(order) });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not look up that order.");
  }
});

// GET /api/store/orders/mine - the logged-in student's order history
router.get("/orders/mine", protect, authorize("student"), async (req, res) => {
  try {
    const student = await Student.findById(req.user.profileId);
    if (!student) return res.json({ success: true, orders: [] });
    const orders = await Order.find({ studentId: new RegExp(`^${escapeRegex(student.studentId)}$`, "i") }).sort({ createdAt: -1 });
    res.json({ success: true, orders: orders.map(publicOrder) });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not load your orders.");
  }
});

// POST /api/store/orders/:id/cancel - customer cancellation (rules in lib/orderRules.js)
// Logged-in student: must own the order. Guest: must send the studentId used at checkout.
router.post("/orders/:id/cancel", optionalAuth, async (req, res) => {
  try {
    const id = req.params.id;
    const order = mongoose.isValidObjectId(id) ? await Order.findById(id) : null;
    const student = await getLoggedInStudent(req);
    const claimed = student ? student.studentId : req.body.studentId;
    if (!order || !sameId(order.studentId, claimed)) return fail(res, 404, "No matching order found.");

    const why = rules.customerCancelError(order);
    if (why) return fail(res, 400, why);

    const reason = String(req.body.reason || "").trim().slice(0, 200) || "Cancelled by customer";
    const updated = await cancelOrder(order._id, { by: "customer", reason, allowedFrom: ["Pending"] });
    if (!updated) return fail(res, 409, "This order was just updated by the store and can no longer be cancelled online.");
    res.json({ success: true, order: publicOrder(updated) });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not cancel the order.");
  }
});

/* ---------------- ADMIN ---------------- */

// GET /api/store/orders - admin-only order list (contains customer email/phone/address)
router.get("/orders", protect, authorize("admin"), async (req, res) => {
  const orders = await Order.find().sort({ createdAt: -1 }).limit(1000);
  res.json({ success: true, orders });
});

// PATCH /api/store/orders/:id - admin: payment status, order status, refund
// Body: { paymentStatus?, status?, reason? (required when cancelling), refundStatus?: "Refunded" }
router.patch("/orders/:id", protect, authorize("admin"), async (req, res) => {
  try {
    const { paymentStatus, status, reason, refundStatus } = req.body;
    const order = mongoose.isValidObjectId(req.params.id) ? await Order.findById(req.params.id) : null;
    if (!order) return fail(res, 404, "Order not found");

    if (order.status === "Cancelled" && (paymentStatus || (status && status !== "Cancelled"))) {
      return fail(res, 400, "This order is cancelled; its status and payment can't be changed.");
    }

    if (refundStatus) {
      if (refundStatus !== "Refunded" || order.refundStatus !== "Refund Due") return fail(res, 400, "Only a refund that is due can be marked Refunded.");
      order.refundStatus = "Refunded";
      order.statusHistory.push({ status: order.status, by: "admin", note: "Refund marked as paid" });
    }

    if (paymentStatus) {
      if (!rules.PAYMENT_STATUSES.includes(paymentStatus)) return fail(res, 400, "Invalid payment status.");
      if (order.paymentMethod === "COD" && ["Awaiting Verification", "Failed"].includes(paymentStatus)) {
        return fail(res, 400, "That payment status doesn't apply to a pay-on-pickup order.");
      }
      if (order.paymentMethod === "UPI" && paymentStatus === "Pay on Pickup") return fail(res, 400, "That payment status doesn't apply to a UPI order.");
      if (paymentStatus !== order.paymentStatus) {
        order.paymentStatus = paymentStatus;
        order.statusHistory.push({ status: order.status, by: "admin", note: `Payment: ${paymentStatus}` });
      }
    }

    if (status === "Cancelled" && order.status !== "Cancelled") {
      const why = String(reason || "").trim();
      if (!why) return fail(res, 400, "Give a reason for cancelling this order.");
      if (order.isModified()) await order.save();
      const updated = await cancelOrder(order._id, { by: "admin", reason: why.slice(0, 200), allowedFrom: ["Pending", "Processing", "Ready for Pickup"] });
      if (!updated) return fail(res, 400, `A "${order.status}" order can't be cancelled.`);
      return res.json({ success: true, order: updated });
    }

    if (status && status !== order.status) {
      const err = rules.statusChangeError(order, status);
      if (err) return fail(res, 400, err);
      order.status = status;
      if (status === "Completed" && order.paymentMethod === "COD") order.paymentStatus = "Paid"; // cash collected at pickup
      order.statusHistory.push({ status, by: "admin" });
    }

    await order.save();
    res.json({ success: true, order });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not update the order.");
  }
});

// GET /api/store/stock - admin: every product with live stock, low-stock level and units sold
router.get("/stock", protect, authorize("admin"), async (req, res) => {
  const map = await inventory.stockMap();
  const soldById = await soldByProduct();
  const products = await Product.find().sort({ sortOrder: 1, createdAt: 1 }).lean();
  res.json({
    success: true,
    items: products.map((p) => ({
      productId: p.productId, name: p.name, category: p.category, price: p.price,
      stock: map[p.productId] ? map[p.productId].stock : 0,
      lowStockAt: map[p.productId] && map[p.productId].lowStockAt != null ? map[p.productId].lowStockAt : 10,
      sold: soldById[p.productId] || 0,
    })),
  });
});

// PATCH /api/store/stock/:productId - admin. Body: { stock } to set, or { adjust } (+/-) to add or remove, and/or { lowStockAt }
router.patch("/stock/:productId", protect, authorize("admin"), async (req, res) => {
  try {
    const id = req.params.productId;
    if (!(await Product.exists({ productId: id }))) return fail(res, 404, "Unknown product.");
    await inventory.ensureStock();
    const { stock, adjust, lowStockAt } = req.body;

    if (lowStockAt !== undefined) {
      const n = Number(lowStockAt);
      if (!Number.isInteger(n) || n < 0) return fail(res, 400, "Low-stock level must be a whole number, 0 or more.");
      await Stock.updateOne({ productId: id }, { $set: { lowStockAt: n } });
    }
    if (stock !== undefined) {
      const n = Number(stock);
      if (!Number.isInteger(n) || n < 0 || n > 100000) return fail(res, 400, "Stock must be a whole number, 0 or more.");
      await Stock.updateOne({ productId: id }, { $set: { stock: n } });
    } else if (adjust !== undefined) {
      const n = Number(adjust);
      if (!Number.isInteger(n) || n === 0 || Math.abs(n) > 100000) return fail(res, 400, "Adjustment must be a non-zero whole number.");
      const r = await Stock.updateOne({ productId: id, stock: { $gte: n < 0 ? -n : 0 } }, { $inc: { stock: n } });
      if (r.modifiedCount !== 1) return fail(res, 400, "That would take stock below zero.");
    }
    res.json({ success: true, item: await Stock.findOne({ productId: id }) });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not update stock.");
  }
});

/* ---------------- ADMIN: PRODUCTS, PHOTOS, CATEGORIES, COUPONS, SETTINGS ---------------- */

const admin = [protect, authorize("admin")];

const toList = (v, max = 12) => {
  const arr = Array.isArray(v) ? v : String(v == null ? "" : v).split(",");
  const out = [];
  for (const x of arr) {
    const t = String(x).trim().slice(0, 20);
    if (t && !out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out.slice(0, max);
};
const wholeNumber = (v, min, max) => {
  if (v === "" || v === null || v === undefined || typeof v === "boolean") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

// Validate product fields from the admin form. Returns { error } or { data }.
// With partial=true only the fields that were sent are checked (for edits).
function parseProduct(body, partial) {
  const data = {};
  const has = (k) => body[k] !== undefined;

  if (!partial || has("name")) {
    const name = String(body.name || "").trim();
    if (!name || name.length > 80) return { error: "Product name is required (up to 80 characters)." };
    data.name = name;
  }
  if (!partial || has("category")) {
    const category = String(body.category || "").trim();
    if (!category || category.length > 30) return { error: "Category is required (up to 30 characters)." };
    data.category = category;
  }
  if (!partial || has("price")) {
    const price = wholeNumber(body.price, 0, 1000000);
    if (price === null) return { error: "Price must be a whole number of rupees, 0 or more." };
    data.price = price;
  }
  if (has("description")) {
    const d = String(body.description || "").trim();
    if (d.length > 600) return { error: "Description is too long (max 600 characters)." };
    data.description = d;
  }
  if (has("icon")) data.icon = String(body.icon || "").trim().slice(0, 8);
  if (has("sizes")) data.sizes = toList(body.sizes);
  if (has("colors")) data.colors = toList(body.colors);
  if (has("active")) data.active = body.active === true || body.active === "true";
  return { data };
}

function makeSlug(name) {
  return String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "item";
}

async function adminProductRows() {
  const [products, map, sold] = await Promise.all([
    Product.find().sort({ sortOrder: 1, createdAt: 1 }).lean(),
    inventory.stockMap(),
    soldByProduct(),
  ]);
  return products.map((p) => ({
    productId: p.productId, name: p.name, category: p.category, price: p.price,
    description: p.description || "", icon: p.icon || "", image: catalog.imageUrl(p.image),
    sizes: p.sizes || [], colors: p.colors || [], active: p.active !== false,
    stock: map[p.productId] ? map[p.productId].stock : 0,
    lowStockAt: map[p.productId] && map[p.productId].lowStockAt != null ? map[p.productId].lowStockAt : 10,
    sold: sold[p.productId] || 0,
  }));
}
async function oneAdminProduct(productId) {
  return (await adminProductRows()).find((p) => p.productId === productId);
}

// GET /api/store/products - admin: every product (including hidden ones) with stock and sales
router.get("/products", ...admin, async (req, res) => {
  try {
    res.json({ success: true, items: await adminProductRows(), newItems: (await catalog.missingItems()).map((p) => ({ name: p.name, price: p.price, stock: p.stock || 0 })) });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not load products.");
  }
});

// POST /api/store/products/new-items - admin: add the built-in catalogue items this shop doesn't have yet
router.post("/products/new-items", ...admin, async (req, res) => {
  try {
    const added = await catalog.addMissingItems();
    res.json({ success: true, added: added.map((p) => p.name) });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not add the new items.");
  }
});

// POST /api/store/products - admin: add a product. Body: name, category, price, description?, icon?,
// sizes? (array or comma text), colors?, active?, stock?, lowStockAt?
router.post("/products", ...admin, async (req, res) => {
  try {
    const { error, data } = parseProduct(req.body || {}, false);
    if (error) return fail(res, 400, error);
    const stock = req.body.stock === undefined || req.body.stock === "" ? 0 : wholeNumber(req.body.stock, 0, 100000);
    if (stock === null) return fail(res, 400, "Stock must be a whole number, 0 or more.");
    const low = req.body.lowStockAt === undefined || req.body.lowStockAt === "" ? 10 : wholeNumber(req.body.lowStockAt, 0, 100000);
    if (low === null) return fail(res, 400, "Low-stock level must be a whole number, 0 or more.");

    let productId = makeSlug(data.name);
    while (await Product.exists({ productId })) productId = `${makeSlug(data.name).slice(0, 24)}-${require("crypto").randomBytes(2).toString("hex")}`;

    const last = await Product.findOne().sort({ sortOrder: -1 }).select("sortOrder").lean();
    await Product.create({ ...data, productId, sortOrder: last ? last.sortOrder + 1 : 0 });
    await Stock.updateOne({ productId }, { $set: { stock, lowStockAt: low } }, { upsert: true });
    res.status(201).json({ success: true, item: await oneAdminProduct(productId) });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not add the product.");
  }
});

// POST /api/store/products/reorder - admin. Body: { order: [productId, ...] } - the order customers see.
router.post("/products/reorder", ...admin, async (req, res) => {
  try {
    const order = req.body && req.body.order;
    if (!Array.isArray(order) || !order.length) return fail(res, 400, "Send the list of product IDs in the new order.");
    await Product.bulkWrite(order.map((id, i) => ({ updateOne: { filter: { productId: String(id) }, update: { $set: { sortOrder: i } } } })));
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not save the new order.");
  }
});

// PUT /api/store/products/:productId - admin: edit any product field (and stock / low-stock level)
router.put("/products/:productId", ...admin, async (req, res) => {
  try {
    const id = req.params.productId;
    const product = await Product.findOne({ productId: id });
    if (!product) return fail(res, 404, "Product not found.");
    const { error, data } = parseProduct(req.body || {}, true);
    if (error) return fail(res, 400, error);
    const stockSet = {};
    if (req.body.stock !== undefined && req.body.stock !== "") {
      const n = wholeNumber(req.body.stock, 0, 100000);
      if (n === null) return fail(res, 400, "Stock must be a whole number, 0 or more.");
      stockSet.stock = n;
    }
    if (req.body.lowStockAt !== undefined && req.body.lowStockAt !== "") {
      const n = wholeNumber(req.body.lowStockAt, 0, 100000);
      if (n === null) return fail(res, 400, "Low-stock level must be a whole number, 0 or more.");
      stockSet.lowStockAt = n;
    }
    product.set(data);
    await product.save();
    if (Object.keys(stockSet).length) await Stock.updateOne({ productId: id }, { $set: stockSet }, { upsert: true });
    res.json({ success: true, item: await oneAdminProduct(id) });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not save the product.");
  }
});

// POST /api/store/products/:productId/image - admin: upload or replace the photo (multipart field "image")
router.post("/products/:productId/image", ...admin, uploadImage, async (req, res) => {
  try {
    const product = await Product.findOne({ productId: req.params.productId });
    if (!product) return fail(res, 404, "Product not found.");
    const img = await StoreImage.create({ data: req.image.data, contentType: req.image.contentType, kind: "product" });
    const old = product.image;
    product.image = String(img._id);
    await product.save();
    if (old) await StoreImage.deleteOne({ _id: old }).catch(() => {});
    res.json({ success: true, item: await oneAdminProduct(product.productId) });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not save the photo.");
  }
});

// DELETE /api/store/products/:productId/image - admin: remove the photo (the emoji shows instead)
router.delete("/products/:productId/image", ...admin, async (req, res) => {
  try {
    const product = await Product.findOne({ productId: req.params.productId });
    if (!product) return fail(res, 404, "Product not found.");
    const old = product.image;
    product.image = "";
    await product.save();
    if (old) await StoreImage.deleteOne({ _id: old }).catch(() => {});
    res.json({ success: true, item: await oneAdminProduct(product.productId) });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not remove the photo.");
  }
});

// DELETE /api/store/products/:productId - admin: delete a product for good.
// Past orders keep their own copy of the name and price, so order history is unaffected.
// (To just take it off the shop for a while, switch it to hidden instead.)
router.delete("/products/:productId", ...admin, async (req, res) => {
  try {
    const product = await Product.findOneAndDelete({ productId: req.params.productId });
    if (!product) return fail(res, 404, "Product not found.");
    await Stock.deleteOne({ productId: product.productId });
    if (product.image) await StoreImage.deleteOne({ _id: product.image }).catch(() => {});
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not delete the product.");
  }
});

// POST /api/store/categories/rename - admin. Body: { from, to } renames a category on all its products
// (renaming into an existing category merges the two).
router.post("/categories/rename", ...admin, async (req, res) => {
  try {
    const from = String((req.body && req.body.from) || "").trim();
    const to = String((req.body && req.body.to) || "").trim();
    if (!from || !to || to.length > 30) return fail(res, 400, "Enter the new category name (up to 30 characters).");
    const r = await Product.updateMany({ category: from }, { $set: { category: to } });
    res.json({ success: true, updated: r.modifiedCount });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not rename the category.");
  }
});

/* ----- coupons ----- */

function parseCoupon(body, partial) {
  const data = {};
  const has = (k) => body[k] !== undefined;
  if (!partial || has("label")) {
    const label = String(body.label || "").trim();
    if (!label || label.length > 100) return { error: "Give the coupon a short description (shown to the buyer)." };
    data.label = label;
  }
  if (!partial || has("type")) {
    if (!["percent", "flat"].includes(body.type)) return { error: "Coupon type must be percent or flat." };
    data.type = body.type;
  }
  if (!partial || has("value")) {
    const v = Number(body.value);
    if (!Number.isFinite(v) || v < 1) return { error: "Discount value must be at least 1." };
    data.value = v;
  }
  const type = data.type || body.type;
  if (data.value !== undefined && (type === "percent") && data.value > 100) return { error: "A percentage discount can't be more than 100." };
  for (const k of ["maxDiscount", "minSubtotal", "maxUses"]) {
    if (has(k)) {
      const n = body[k] === "" || body[k] === null ? 0 : Number(body[k]);
      if (!Number.isFinite(n) || n < 0) return { error: `${k} must be 0 or more.` };
      data[k] = Math.round(n);
    }
  }
  if (has("oncePerCustomer")) data.oncePerCustomer = body.oncePerCustomer === true || body.oncePerCustomer === "true";
  if (has("active")) data.active = body.active === true || body.active === "true";
  if (has("expires")) {
    const e = String(body.expires || "").trim();
    if (e && !/^\d{4}-\d{2}-\d{2}$/.test(e)) return { error: "Expiry must be a date." };
    data.expires = e;
  }
  return { data };
}

// GET /api/store/coupons - admin: all coupons with how many times each has been used
router.get("/coupons", ...admin, async (req, res) => {
  try {
    const [coupons, used] = await Promise.all([
      Coupon.find().sort({ createdAt: 1 }).lean(),
      Order.aggregate([{ $match: { status: { $ne: "Cancelled" }, couponCode: { $exists: true, $ne: "" } } }, { $group: { _id: "$couponCode", n: { $sum: 1 } } }]),
    ]);
    const usedBy = Object.fromEntries(used.map((u) => [u._id, u.n]));
    res.json({ success: true, items: coupons.map((c) => ({ ...c, used: usedBy[c.code] || 0 })) });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not load coupons.");
  }
});

router.post("/coupons", ...admin, async (req, res) => {
  try {
    const code = String((req.body && req.body.code) || "").trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return fail(res, 400, "Coupon code must be 3-30 letters or numbers.");
    if (await Coupon.exists({ code })) return fail(res, 400, "A coupon with that code already exists.");
    const { error, data } = parseCoupon(req.body, false);
    if (error) return fail(res, 400, error);
    const c = await Coupon.create({ ...data, code });
    res.status(201).json({ success: true, item: c });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not add the coupon.");
  }
});

router.put("/coupons/:code", ...admin, async (req, res) => {
  try {
    const c = await Coupon.findOne({ code: String(req.params.code).toUpperCase() });
    if (!c) return fail(res, 404, "Coupon not found.");
    const { error, data } = parseCoupon({ type: c.type, ...req.body }, true);
    if (error) return fail(res, 400, error);
    c.set(data);
    await c.save();
    res.json({ success: true, item: c });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not save the coupon.");
  }
});

router.delete("/coupons/:code", ...admin, async (req, res) => {
  try {
    const r = await Coupon.deleteOne({ code: String(req.params.code).toUpperCase() });
    if (!r.deletedCount) return fail(res, 404, "Coupon not found.");
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not delete the coupon.");
  }
});

/* ----- store settings ----- */

function adminSettings(s) {
  return {
    notice: s.notice || "", upiId: s.upiId || "", upiQr: catalog.imageUrl(s.upiQr),
    studentDiscount: { enabled: !!(s.studentDiscount && s.studentDiscount.enabled), percent: s.studentDiscount ? s.studentDiscount.percent : 0, maxDiscount: s.studentDiscount ? s.studentDiscount.maxDiscount : 0 },
  };
}

router.get("/settings", ...admin, async (req, res) => {
  res.json({ success: true, settings: adminSettings(await catalog.getSettings()) });
});

// PUT /api/store/settings - admin. Body: { notice?, upiId?, studentDiscount?: { enabled, percent, maxDiscount } }
router.put("/settings", ...admin, async (req, res) => {
  try {
    const b = req.body || {};
    const set = {};
    if (b.notice !== undefined) {
      const n = String(b.notice || "").trim();
      if (n.length > 200) return fail(res, 400, "The notice is too long (max 200 characters).");
      set.notice = n;
    }
    if (b.upiId !== undefined) set.upiId = String(b.upiId || "").trim().slice(0, 60);
    if (b.studentDiscount) {
      const sd = b.studentDiscount;
      const percent = Number(sd.percent), max = Number(sd.maxDiscount);
      if (!Number.isFinite(percent) || percent < 0 || percent > 100) return fail(res, 400, "Student discount must be between 0 and 100 percent.");
      if (!Number.isFinite(max) || max < 0) return fail(res, 400, "Maximum student discount must be 0 or more.");
      set.studentDiscount = { enabled: sd.enabled === true || sd.enabled === "true", percent, maxDiscount: Math.round(max) };
    }
    await catalog.getSettings();
    const s = await StoreSettings.findOneAndUpdate({ key: "main" }, { $set: set }, { returnDocument: "after" });
    res.json({ success: true, settings: adminSettings(s) });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not save settings.");
  }
});

router.post("/settings/upi-qr", ...admin, uploadImage, async (req, res) => {
  try {
    const s = await catalog.getSettings();
    const img = await StoreImage.create({ data: req.image.data, contentType: req.image.contentType, kind: "qr" });
    const old = s.upiQr;
    s.upiQr = String(img._id);
    await s.save();
    if (old) await StoreImage.deleteOne({ _id: old }).catch(() => {});
    res.json({ success: true, settings: adminSettings(s) });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not save the QR code.");
  }
});

router.delete("/settings/upi-qr", ...admin, async (req, res) => {
  try {
    const s = await catalog.getSettings();
    const old = s.upiQr;
    s.upiQr = "";
    await s.save();
    if (old) await StoreImage.deleteOne({ _id: old }).catch(() => {});
    res.json({ success: true, settings: adminSettings(s) });
  } catch (err) {
    console.error(err);
    fail(res, 500, "Could not remove the QR code.");
  }
});

module.exports = router;
