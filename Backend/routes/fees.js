// Fees: the admin office bills fees and records payments it received; students see what they owe,
// what they paid, and print receipts. Mounted at /api/fees. Money is whole paise everywhere.
//
// Online payment is NOT built. GET /gateway tells the pages so, and no endpoint here takes card,
// UPI or bank details or pretends that a payment went through. Payments are only ever recorded
// by the admin office, for money it actually received.

const express = require("express");
const crypto = require("crypto");
const router = express.Router();

const Fee = require("../models/Fee");
const FeePayment = require("../models/FeePayment");
const Student = require("../models/Student");
const Course = require("../models/Course");
const { record } = require("../lib/audit");
const { protect, authorize } = require("../middleware/auth");

const OID = /^[a-f0-9]{24}$/i;
class Nope extends Error { constructor(m, s = 400) { super(m); this.status = s; } }
const need = (ok, m, s) => { if (!ok) throw new Nope(m, s); };
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  if (e instanceof Nope) return res.status(e.status).json({ success: false, message: e.message });
  if (e.name === "ValidationError" || e.name === "CastError") return res.status(400).json({ success: false, message: "Some of the details aren't valid." });
  console.error("Fees:", e);
  res.status(500).json({ success: false, message: "Server error. Try again." });
});
const text = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const id = (v, what) => { need(OID.test(String(v || "")), `That ${what} doesn't exist.`, 404); return String(v); };
const rupees = (p) => "₹" + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });

// "12,500.50" or 12500.5 -> 1250050 paise
function paise(v, what = "amount") {
  const s = String(v == null ? "" : v).replace(/[,\s₹]/g, "");
  need(/^\d{1,8}(\.\d{1,2})?$/.test(s), `Enter the ${what} in rupees, like 12500 or 12500.50.`);
  const [r, f = ""] = s.split(".");
  const n = Number(r) * 100 + Number((f + "00").slice(0, 2));
  need(n > 0, `The ${what} must be more than zero.`);
  return n;
}
// "2026-12-31" -> that day, UTC midnight
function day(v, what = "due date") {
  const s = String(v || "");
  need(/^\d{4}-\d{2}-\d{2}$/.test(s), `Choose the ${what}.`);
  const d = new Date(s + "T00:00:00Z");
  need(!isNaN(d) && d.toISOString().slice(0, 10) === s, `Choose a real ${what}.`);
  return d;
}

const feeOut = (f, extra = {}) => ({
  _id: f._id, title: f.title, category: f.category, amount: f.amount, paid: f.paid, waived: f.waived, waiveReason: f.waiveReason,
  due: f.due(), status: f.state(), dueDate: f.dueDate, semester: f.semester, note: f.note, cancelled: f.cancelled, cancelReason: f.cancelReason,
  createdAt: f.createdAt, ...extra,
});
const payOut = (p) => ({ _id: p._id, fee: p.fee, amount: p.amount, method: p.method, reference: p.reference, paidAt: p.paidAt, receiptNo: p.receiptNo, note: p.note, voided: p.voided, voidReason: p.voidReason, voidedAt: p.voidedAt });
const totals = (fees) => {
  const live = fees.filter((f) => !f.cancelled), now = new Date();
  return {
    billed: live.reduce((a, f) => a + f.amount, 0), paid: live.reduce((a, f) => a + f.paid, 0), waived: live.reduce((a, f) => a + f.waived, 0),
    due: live.reduce((a, f) => a + f.due(), 0), overdue: live.filter((f) => f.state(now) === "Overdue").reduce((a, f) => a + f.due(), 0),
    overdueCount: live.filter((f) => f.state(now) === "Overdue").length,
  };
};
async function newReceipt() {
  const y = new Date().getFullYear();
  for (let i = 0; i < 6; i++) {
    const r = `RCPT-${y}-` + crypto.randomBytes(4).toString("hex").toUpperCase().slice(0, 7);
    if (!(await FeePayment.exists({ receiptNo: r }))) return r;
  }
  throw new Error("could not make a receipt number");
}

/* ---------------- everyone ---------------- */

// GET /api/fees/gateway -> whether online payment exists (it doesn't yet)
router.get("/gateway", protect, (req, res) => {
  const keys = !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
  res.json({
    success: true, online: false, methods: FeePayment.METHODS, categories: Fee.CATEGORIES,
    message: "Online payment isn't set up on this portal. Pay at the accounts office (cash, UPI, card, cheque or demand draft) or by bank transfer, and the office records it here with a receipt.",
    ...(req.user.role === "admin" ? { keysFound: keys, adminNote: keys ? "Gateway keys are in the server settings, but online checkout hasn't been built yet, so students can't pay online." : "No payment gateway is configured (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET aren't set). Online checkout also hasn't been built yet." } : {}),
  });
});

/* ---------------- students ---------------- */

// GET /api/fees/mine -> my fees, my payments, totals
router.get("/mine", protect, authorize("student"), wrap(async (req, res) => {
  const s = await Student.findOne({ user: req.user.id }).select("_id").lean();
  need(s, "Your student profile hasn't been set up yet. Ask the admin office.", 404);
  const fees = await Fee.find({ student: s._id }).sort({ dueDate: 1 });
  const pays = await FeePayment.find({ student: s._id }).sort({ paidAt: -1 }).lean();
  const byFee = {}; fees.forEach((f) => (byFee[f._id] = f.title));
  res.json({ success: true, totals: totals(fees), items: fees.map((f) => feeOut(f)), payments: pays.map((p) => ({ ...payOut(p), feeTitle: byFee[p.fee] || "Fee" })) });
}));

// GET /api/fees/receipt/:pid -> everything a printed receipt needs (the student's own, or any for admin)
router.get("/receipt/:pid", protect, authorize("student", "admin"), wrap(async (req, res) => {
  const p = await FeePayment.findById(id(req.params.pid, "receipt"));
  need(p, "That receipt doesn't exist.", 404);
  const s = await Student.findById(p.student).populate("course", "name").lean();
  if (req.user.role === "student") need(s && String(s.user) === String(req.user.id), "That receipt doesn't exist.", 404);
  const f = await Fee.findById(p.fee);
  res.json({ success: true, receipt: { ...payOut(p), words: rupees(p.amount), fee: f ? feeOut(f) : null, student: s ? { name: s.name, studentId: s.studentId, course: s.course && s.course.name, semester: s.semester } : null } });
}));

/* ---------------- admin ---------------- */
const admin = [protect, authorize("admin")];

// GET /api/fees?course=&semester=&status=&category=&q=
router.get("/", ...admin, wrap(async (req, res) => {
  const sq = {};
  if (OID.test(String(req.query.course || ""))) sq.course = req.query.course;
  if (/^\d{1,2}$/.test(String(req.query.semester || ""))) sq.semester = Number(req.query.semester);
  const term = text(req.query.q, 60);
  if (term) { const rx = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); sq.$or = [{ name: rx }, { studentId: rx }]; }
  const fq = {};
  if (Object.keys(sq).length) fq.student = { $in: (await Student.find(sq).select("_id").lean()).map((x) => x._id) };
  if (Fee.CATEGORIES.includes(req.query.category)) fq.category = req.query.category;
  let fees = await Fee.find(fq).sort({ dueDate: 1, createdAt: 1 }).limit(2000);
  const st = String(req.query.status || "");
  if (st === "outstanding") fees = fees.filter((f) => f.due() > 0);
  else if (["Unpaid", "Partly paid", "Overdue", "Paid", "Waived", "Cancelled"].includes(st)) fees = fees.filter((f) => f.state() === st);
  else fees = fees.filter((f) => !f.cancelled);
  const studs = await Student.find({ _id: { $in: [...new Set(fees.map((f) => String(f.student)))] } }).populate("course", "name").select("name studentId course semester").lean();
  const sm = {}; studs.forEach((s) => (sm[s._id] = { _id: s._id, name: s.name, studentId: s.studentId, course: s.course && s.course.name, semester: s.semester }));
  res.json({ success: true, totals: totals(fees), items: fees.slice(0, 500).map((f) => feeOut(f, { student: sm[f.student] || { name: "Student record removed" } })), more: Math.max(0, fees.length - 500) });
}));

// GET /api/fees/summary -> whole-college numbers and the latest payments
router.get("/summary", ...admin, wrap(async (req, res) => {
  const fees = await Fee.find({ cancelled: false });
  const since = new Date(Date.now() - 30 * 864e5);
  const recent = await FeePayment.find({ voided: false, paidAt: { $gte: since } }).lean();
  const byCat = {};
  fees.forEach((f) => { const c = (byCat[f.category] = byCat[f.category] || { billed: 0, paid: 0, due: 0 }); c.billed += f.amount; c.paid += f.paid; c.due += f.due(); });
  const t = totals(fees);
  res.json({ success: true, totals: t, students: new Set(fees.filter((f) => f.due() > 0).map((f) => String(f.student))).size, collected30: recent.reduce((a, p) => a + p.amount, 0), payments30: recent.length, byCategory: byCat });
}));

// GET /api/fees/student/:sid -> one student's fees and payments (sid = Student _id)
router.get("/student/:sid", ...admin, wrap(async (req, res) => {
  const s = await Student.findById(id(req.params.sid, "student")).populate("course", "name").lean();
  need(s, "That student doesn't exist.", 404);
  const fees = await Fee.find({ student: s._id }).sort({ dueDate: 1 });
  const pays = await FeePayment.find({ student: s._id }).sort({ paidAt: -1 }).lean();
  const byFee = {}; fees.forEach((f) => (byFee[f._id] = f.title));
  res.json({ success: true, student: { _id: s._id, name: s.name, studentId: s.studentId, course: s.course && s.course.name, semester: s.semester, email: s.email, phone: s.phone }, totals: totals(fees), items: fees.map((f) => feeOut(f)), payments: pays.map((p) => ({ ...payOut(p), feeTitle: byFee[p.fee] || "Fee" })) });
}));

// POST /api/fees { title, category, amount, dueDate, note, to: "class"|"student", course, semester, studentId }
// Bills one student, or every student in a course + semester. A student who already has a fee
// with the same title (not cancelled) is skipped, so pressing the button twice doesn't bill twice.
router.post("/", ...admin, wrap(async (req, res) => {
  const b = req.body || {};
  const title = text(b.title, 120), category = String(b.category || "");
  need(title.length >= 3, "Give the fee a name, like “Semester 3 tuition”.");
  need(Fee.CATEGORIES.includes(category), "Choose a category.");
  const amount = paise(b.amount), dueDate = day(b.dueDate), note = text(b.note, 500);
  let studs, label;
  if (b.to === "student") {
    const sid = text(b.studentId, 40);
    need(sid, "Enter the student's ID.");
    const s = await Student.findOne({ studentId: new RegExp("^" + sid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i") }).select("_id name studentId semester").lean();
    need(s, `No student has the ID “${sid}”.`, 404);
    studs = [s]; label = `${s.name} (${s.studentId})`;
  } else {
    need(OID.test(String(b.course || "")), "Choose the course.");
    const sem = Number(b.semester);
    need(Number.isInteger(sem) && sem >= 1 && sem <= 12, "Choose the semester.");
    const c = await Course.findById(b.course).select("name").lean();
    need(c, "Choose the course.");
    studs = await Student.find({ course: c._id, semester: sem }).select("_id semester").lean();
    need(studs.length, `No students are in ${c.name}, semester ${sem}.`, 404);
    label = `${c.name}, semester ${sem}`;
  }
  const already = new Set((await Fee.find({ student: { $in: studs.map((s) => s._id) }, title, cancelled: false }).select("student").lean()).map((f) => String(f.student)));
  const fresh = studs.filter((s) => !already.has(String(s._id)));
  need(fresh.length, `Everyone in ${label} already has a fee called “${title}”.`, 409);
  const batch = crypto.randomBytes(6).toString("hex");
  await Fee.insertMany(fresh.map((s) => ({ student: s._id, title, category, amount, dueDate, note, semester: s.semester, batch, createdBy: req.user.id })));
  record(req, { action: "fee-bill", entity: "Fee", summary: `Billed “${title}” ${rupees(amount)} to ${label}: ${fresh.length} student(s)`, details: { batch, skipped: already.size } });
  res.status(201).json({ success: true, created: fresh.length, skipped: already.size, message: `Billed ${fresh.length} student${fresh.length === 1 ? "" : "s"}.` + (already.size ? ` ${already.size} already had this fee and were skipped.` : "") });
}));

// PATCH /api/fees/:id { title, dueDate, note, amount, waived, waiveReason }
router.patch("/:id", ...admin, wrap(async (req, res) => {
  const f = await Fee.findById(id(req.params.id, "fee"));
  need(f, "That fee doesn't exist.", 404);
  need(!f.cancelled, "This fee is cancelled.", 409);
  const b = req.body || {}, changes = [];
  if (b.title !== undefined) { const t = text(b.title, 120); need(t.length >= 3, "Give the fee a name."); if (t !== f.title) { changes.push(`name “${f.title}” → “${t}”`); f.title = t; } }
  if (b.note !== undefined) f.note = text(b.note, 500);
  if (b.dueDate !== undefined) { const d = day(b.dueDate); if (+d !== +f.dueDate) { changes.push(`due date → ${b.dueDate}`); f.dueDate = d; } }
  if (b.amount !== undefined) {
    const a = paise(b.amount);
    need(a >= f.paid + f.waived, `The amount can't be less than what is already paid and waived (${rupees(f.paid + f.waived)}).`);
    if (a !== f.amount) { changes.push(`amount ${rupees(f.amount)} → ${rupees(a)}`); f.amount = a; }
  }
  if (b.waived !== undefined) {
    const w = String(b.waived).trim() === "0" || b.waived === "" ? 0 : paise(b.waived, "waived amount");
    need(w + f.paid <= f.amount, `You can waive at most ${rupees(f.amount - f.paid)} (the amount not paid yet).`);
    const why = text(b.waiveReason, 300);
    need(!w || why.length >= 3, "Say why the amount is waived (scholarship, concession…).");
    if (w !== f.waived) { changes.push(`waived ${rupees(f.waived)} → ${rupees(w)}${why ? ` (${why})` : ""}`); f.waived = w; f.waiveReason = w ? why : ""; }
  }
  await f.save();
  if (changes.length) record(req, { action: "fee-update", entity: "Fee", entityId: f._id, summary: `Fee “${f.title}”: ${changes.join("; ")}` });
  res.json({ success: true, message: changes.length ? "Saved." : "Nothing changed.", item: feeOut(f) });
}));

// POST /api/fees/:id/cancel { reason } -> only while nothing has been paid towards it
router.post("/:id/cancel", ...admin, wrap(async (req, res) => {
  const reason = text((req.body || {}).reason, 300);
  need(reason.length >= 3, "Say why the fee is cancelled.");
  const f = await Fee.findOneAndUpdate({ _id: id(req.params.id, "fee"), cancelled: false, paid: 0 }, { cancelled: true, cancelReason: reason }, { new: true });
  if (!f) { const x = await Fee.findById(req.params.id); need(x, "That fee doesn't exist.", 404); need(!x.cancelled, "This fee is already cancelled.", 409); need(false, "Money has been paid towards this fee. Cancel those payments first, or waive what is left.", 409); }
  record(req, { action: "fee-cancel", entity: "Fee", entityId: f._id, summary: `Cancelled fee “${f.title}”: ${reason}` });
  res.json({ success: true, message: "Fee cancelled.", item: feeOut(f) });
}));

// POST /api/fees/:id/payments { amount, method, reference, paidAt (YYYY-MM-DD), note }
// Records money the office actually received. Can't be more than what is still due.
router.post("/:id/payments", ...admin, wrap(async (req, res) => {
  const b = req.body || {}, fid = id(req.params.id, "fee");
  const amount = paise(b.amount), method = String(b.method || "");
  need(FeePayment.METHODS.includes(method), "Choose how it was paid.");
  const reference = text(b.reference, 80);
  need(method === "Cash" || reference.length >= 3, "Enter the UPI, card, bank or cheque reference number.");
  const paidAt = day(b.paidAt, "payment date");
  need(paidAt <= require("../lib/clock").today(), "The payment date can't be in the future.");
  // atomic: only adds if it still fits, so two clerks recording at once can't overpay
  const f = await Fee.findOneAndUpdate(
    { _id: fid, cancelled: false, $expr: { $lte: [{ $add: ["$paid", "$waived", amount] }, "$amount"] } },
    { $inc: { paid: amount } }, { new: true });
  if (!f) {
    const x = await Fee.findById(fid);
    need(x, "That fee doesn't exist.", 404);
    need(!x.cancelled, "This fee is cancelled.", 409);
    need(false, x.due() ? `That's more than what is due (${rupees(x.due())}).` : "This fee is already fully paid.", 409);
  }
  let p;
  try { p = await FeePayment.create({ fee: f._id, student: f.student, amount, method, reference, paidAt, note: text(b.note, 300), receiptNo: await newReceipt(), recordedBy: req.user.id }); }
  catch (e) { await Fee.updateOne({ _id: f._id }, { $inc: { paid: -amount } }); throw e; }
  const s = await Student.findById(f.student).select("name studentId").lean();
  record(req, { action: "fee-payment", entity: "FeePayment", entityId: p._id, summary: `${rupees(amount)} ${method} for “${f.title}” from ${s ? `${s.name} (${s.studentId})` : "student"}, receipt ${p.receiptNo}` });
  res.status(201).json({ success: true, message: `Recorded. Receipt ${p.receiptNo}.`, payment: payOut(p), item: feeOut(f) });
}));

// POST /api/fees/payments/:pid/void { reason } -> a payment recorded by mistake
router.post("/payments/:pid/void", ...admin, wrap(async (req, res) => {
  const reason = text((req.body || {}).reason, 300);
  need(reason.length >= 3, "Say why this payment is being cancelled.");
  const p = await FeePayment.findOneAndUpdate({ _id: id(req.params.pid, "payment"), voided: false }, { voided: true, voidReason: reason, voidedBy: req.user.id, voidedAt: new Date() }, { new: true });
  if (!p) { need(await FeePayment.exists({ _id: req.params.pid }), "That payment doesn't exist.", 404); need(false, "This payment is already cancelled.", 409); }
  const f = await Fee.findByIdAndUpdate(p.fee, { $inc: { paid: -p.amount } }, { new: true });
  record(req, { action: "fee-payment-void", entity: "FeePayment", entityId: p._id, summary: `Cancelled receipt ${p.receiptNo} (${rupees(p.amount)}): ${reason}` });
  res.json({ success: true, message: `Receipt ${p.receiptNo} cancelled.`, item: f ? feeOut(f) : null });
}));

// GET /api/fees/export.csv?status=... -> the same list as GET /, as a spreadsheet
router.get("/export.csv", ...admin, wrap(async (req, res) => {
  const fees = await Fee.find({ cancelled: false }).sort({ dueDate: 1 });
  const st = String(req.query.status || "");
  const list = st === "outstanding" ? fees.filter((f) => f.due() > 0) : fees;
  const studs = await Student.find({ _id: { $in: list.map((f) => f.student) } }).populate("course", "name").lean();
  const sm = {}; studs.forEach((s) => (sm[s._id] = s));
  const cell = (v) => { let s = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const r = (n) => (n / 100).toFixed(2);
  const rows = [["Student ID", "Name", "Course", "Semester", "Fee", "Category", "Due date", "Amount", "Waived", "Paid", "Due", "Status"]].concat(list.map((f) => {
    const s = sm[f.student] || {};
    return [s.studentId, s.name, s.course && s.course.name, s.semester, f.title, f.category, f.dueDate.toISOString().slice(0, 10), r(f.amount), r(f.waived), r(f.paid), r(f.due()), f.state()];
  }));
  res.set({ "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="fees-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" });
  res.send("﻿" + rows.map((x) => x.map(cell).join(",")).join("\r\n"));
}));

router.use((req, res) => res.status(404).json({ success: false, message: "Not found" }));
module.exports = router;
