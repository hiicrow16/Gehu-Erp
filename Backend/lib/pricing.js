// All order pricing lives here so the cart preview (POST /store/quote) and the
// real checkout (POST /store/orders) can never disagree. Nothing in this file
// trusts prices, discounts or totals sent by the browser.

// The product list, the coupon and the student-discount settings are loaded from the
// database by the caller (routes/store.js) and passed in, so this file stays pure.

class PricingError extends Error {}

const clean = (v) => (v == null ? "" : String(v).trim());

// Turn the cart sent by the browser into trusted order lines.
function buildLines(items, products) {
  if (!Array.isArray(items) || items.length === 0) throw new PricingError("Cart is empty.");

  const lines = [];
  for (const raw of items) {
    const product = products[raw && raw.productId];
    if (!product) throw new PricingError("One of the items in your cart is no longer available. Please remove it and try again.");

    const quantity = Number(raw.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      throw new PricingError(`Invalid quantity for ${product.name}.`);
    }

    const size = clean(raw.size);
    const color = clean(raw.color);

    const hasSizes = product.sizes && product.sizes.length > 0;
    const hasColors = product.colors && product.colors.length > 0;

    if (hasSizes) {
      if (!size) throw new PricingError(`Please choose a size for ${product.name}.`);
      if (!product.sizes.includes(size)) throw new PricingError(`Invalid size for ${product.name}.`);
    } else if (size) {
      throw new PricingError(`${product.name} doesn't come in sizes.`);
    }

    if (hasColors) {
      if (!color) throw new PricingError(`Please choose a color for ${product.name}.`);
      if (!product.colors.includes(color)) throw new PricingError(`Invalid color for ${product.name}.`);
    } else if (color) {
      throw new PricingError(`${product.name} doesn't come in colors.`);
    }

    lines.push({
      productId: product.id,
      name: product.name,
      price: product.price,
      quantity,
      ...(size && { size }),
      ...(color && { color }),
    });
  }
  return lines;
}

function couponDiscount(coupon, subtotal) {
  if (coupon.expires) {
    const end = new Date(`${coupon.expires}T23:59:59`);
    if (Date.now() > end.getTime()) throw new PricingError(`Coupon ${coupon.code} has expired.`);
  }
  if (coupon.minSubtotal && subtotal < coupon.minSubtotal) {
    throw new PricingError(`${coupon.code} needs an order of at least Rs.${coupon.minSubtotal}.`);
  }
  let amount = coupon.type === "percent" ? Math.round((subtotal * coupon.value) / 100) : coupon.value;
  if (coupon.type === "percent" && coupon.maxDiscount) amount = Math.min(amount, coupon.maxDiscount);
  return Math.min(amount, subtotal);
}

// opts: { couponCode, isStudent, products (map by id, active only), coupon (already looked up, or null),
//         student: { enabled, percent, maxDiscount } }
// Only ONE discount applies: whichever saves the buyer more (no stacking).
function priceOrder(items, opts = {}) {
  const lines = buildLines(items, opts.products || {});
  const subtotal = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);

  let best = { amount: 0, label: "", couponCode: "", student: false };
  let coupon = null;

  if (clean(opts.couponCode)) {
    coupon = opts.coupon || null;
    if (!coupon) throw new PricingError("That coupon code isn't valid.");
    const amount = couponDiscount(coupon, subtotal);
    best = { amount, label: coupon.label, couponCode: coupon.code, student: false };
  }

  const sd = opts.student;
  if (opts.isStudent && sd && sd.enabled && sd.percent > 0) {
    let amount = Math.round((subtotal * sd.percent) / 100);
    if (sd.maxDiscount) amount = Math.min(amount, sd.maxDiscount);
    if (amount > best.amount) {
      best = { amount, label: `Student discount: ${sd.percent}% off`, couponCode: "", student: true };
    }
  }

  return {
    lines,
    subtotal,
    discountAmount: best.amount,
    discountLabel: best.label,
    couponCode: best.couponCode,
    studentDiscount: best.student,
    // true when a coupon was entered but the student discount beat it
    couponSkipped: !!(coupon && best.couponCode !== coupon.code),
    coupon,
    totalAmount: subtotal - best.amount,
  };
}

module.exports = { priceOrder, PricingError };
