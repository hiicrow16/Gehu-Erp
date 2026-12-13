// Database-backed store catalog: products, coupons and settings.
// The first time the server runs, the built-in lists (storeCatalog.js / coupons.js)
// are copied into the database ONCE. After that the admin edits everything from the
// website and those files are only the starting data.

const Product = require("../models/Product");
const Coupon = require("../models/Coupon");
const Stock = require("../models/Stock");
const StoreSettings = require("../models/StoreSettings");
const { STORE_CATALOG } = require("./storeCatalog");
const { COUPONS, STUDENT_DISCOUNT } = require("./coupons");

const imageUrl = (id) => (id ? `/api/store/images/${id}` : "");

async function doSeed() {
  let s = await StoreSettings.findOne({ key: "main" });
  if (!s) {
    try {
      s = await StoreSettings.create({
        key: "main",
        studentDiscount: { enabled: true, percent: STUDENT_DISCOUNT.percent, maxDiscount: STUDENT_DISCOUNT.maxDiscount },
      });
    } catch (e) {
      s = await StoreSettings.findOne({ key: "main" }); // another instance created it first
    }
  }
  if (!s.productsSeeded) {
    await Product.bulkWrite(
      STORE_CATALOG.map((p, i) => ({
        updateOne: {
          filter: { productId: p.id },
          update: { $setOnInsert: {
            productId: p.id, name: p.name, category: p.category, price: p.price,
            description: p.description || "", icon: p.icon || "", sizes: p.sizes || [], colors: p.colors || [],
            active: true, sortOrder: i,
          } },
          upsert: true,
        },
      })),
      { ordered: false }
    );
    // keep any stock numbers that already exist (live shops); only fill the gaps
    await Stock.bulkWrite(
      STORE_CATALOG.map((p) => ({
        updateOne: { filter: { productId: p.id }, update: { $setOnInsert: { productId: p.id, stock: p.stock || 0 } }, upsert: true },
      })),
      { ordered: false }
    );
    await StoreSettings.updateOne({ key: "main" }, { $set: { productsSeeded: true } });
  }
  if (!s.couponsSeeded) {
    const codes = Object.keys(COUPONS);
    if (codes.length) {
      await Coupon.bulkWrite(
        codes.map((code) => ({
          updateOne: { filter: { code }, update: { $setOnInsert: { code, ...COUPONS[code], active: true } }, upsert: true },
        })),
        { ordered: false }
      );
    }
    await StoreSettings.updateOne({ key: "main" }, { $set: { couponsSeeded: true } });
  }
}

// Built-in items this shop has never had (a shop only copies the list once, when it starts).
async function missingItems() {
  await ensureSeeded();
  const have = new Set(await Product.distinct("productId"));
  return STORE_CATALOG.filter((p) => !have.has(p.id));
}
// Adds them after the existing products. Existing products, prices and stock are never touched.
async function addMissingItems() {
  const list = await missingItems();
  if (!list.length) return [];
  const last = await Product.findOne().sort({ sortOrder: -1 }).select("sortOrder").lean();
  const from = last ? (last.sortOrder || 0) + 1 : 0;
  // stock first: a product must never be on sale without a stock record
  await Stock.bulkWrite(list.map((p) => ({ updateOne: { filter: { productId: p.id }, update: { $setOnInsert: { productId: p.id, stock: p.stock || 0 } }, upsert: true } })), { ordered: false });
  await Product.bulkWrite(list.map((p, i) => ({ updateOne: { filter: { productId: p.id }, update: { $setOnInsert: {
    productId: p.id, name: p.name, category: p.category, price: p.price, description: p.description || "", icon: p.icon || "",
    sizes: p.sizes || [], colors: p.colors || [], active: true, sortOrder: from + i } }, upsert: true } })), { ordered: false });
  return list;
}

let seeding = null;
function ensureSeeded() {
  if (!seeding) seeding = doSeed().catch((e) => { seeding = null; throw e; });
  return seeding;
}

async function getSettings() {
  await ensureSeeded();
  return StoreSettings.findOne({ key: "main" });
}

// Active products only, keyed by productId - what customers can buy.
async function activeProductMap() {
  await ensureSeeded();
  const rows = await Product.find({ active: true }).lean();
  return Object.fromEntries(rows.map((p) => [p.productId, { ...p, id: p.productId }]));
}

async function findCoupon(code) {
  await ensureSeeded();
  const key = String(code || "").trim().toUpperCase();
  if (!key) return null;
  return Coupon.findOne({ code: key, active: true }).lean();
}

// Shape sent to the browser (never includes anything private).
function publicProduct(p, stock, sold) {
  return {
    id: p.productId, name: p.name, category: p.category, price: p.price,
    description: p.description || "", icon: p.icon || "", image: imageUrl(p.image),
    ...(p.sizes && p.sizes.length ? { sizes: p.sizes } : {}),
    ...(p.colors && p.colors.length ? { colors: p.colors } : {}),
    stock: stock || 0, sold: sold || 0,
  };
}

module.exports = { missingItems, addMissingItems, ensureSeeded, getSettings, activeProductMap, findCoupon, publicProduct, imageUrl };
