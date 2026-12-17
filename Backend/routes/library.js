// Library: a catalogue everyone signed in can search; the admin office (as librarian) adds books,
// issues and takes back copies; students renew their loans and join a queue (hold) for a book whose
// copies are all out. A late return or a lost copy is billed as a "Fine" fee in the Fees module.
// Mounted at /api/library. Every rule is checked here.

const express = require("express");
const router = express.Router();

const Book = require("../models/Book");
const Loan = require("../models/Loan");
const Hold = require("../models/Hold");
const Fee = require("../models/Fee");
const Student = require("../models/Student");
const { record } = require("../lib/audit");
const { rateLimit } = require("../lib/rateLimit");
const { protect, authorize } = require("../middleware/auth");

// loanDays, maxLoans, maxRenewals, finePerDay (rupees), holdDays, maxHolds: set by the admin in Settings,
// defaults from .env (LIBRARY_*) or built in. This object is kept current by lib/settings.js.
const RULES = require("../lib/settings").live.library;

const OID = /^[a-f0-9]{24}$/i;
class Nope extends Error { constructor(m, s = 400) { super(m); this.status = s; } }
const need = (ok, m, s) => { if (!ok) throw new Nope(m, s); };
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  if (e instanceof Nope) return res.status(e.status).json({ success: false, message: e.message });
  if (e.name === "ValidationError" || e.name === "CastError") return res.status(400).json({ success: false, message: "Some of the details aren't valid." });
  console.error("Library:", e);
  res.status(500).json({ success: false, message: "Server error. Try again." });
});
const text = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const id = (v, what) => { need(OID.test(String(v || "")), `That ${what} doesn't exist.`, 404); return String(v); };
const rx = (s) => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
const rupees = (p) => "₹" + (p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
// end of the UTC day `days` from today: a book due "on the 20th" can be returned all of the 20th
// the end of the day `days` days after today (India's date, see lib/clock.js)
const dueIn = (days) => { const d = require("../lib/clock").today(days); return new Date(d.getTime() + 864e5 - 1); };
const lateDays = (dueAt, at = new Date()) => Math.max(0, Math.ceil((at - dueAt) / 864e5));
function paise(v, what) {
  const s = String(v == null ? "" : v).replace(/[,\s₹]/g, "");
  if (s === "") return 0;
  need(/^\d{1,8}(\.\d{1,2})?$/.test(s), `Enter the ${what} in rupees, like 450 or 450.50.`);
  const [r, f = ""] = s.split(".");
  return Number(r) * 100 + Number((f + "00").slice(0, 2));
}
const isbnOf = (v) => String(v || "").replace(/[\s-]/g, "").toUpperCase();
const isbnOk = (s) => s === "" || /^(\d{9}[\dX]|\d{13})$/.test(s);

async function me(req) {
  const s = await Student.findOne({ user: req.user.id }).select("_id name studentId").lean();
  need(s, "Your student profile hasn't been set up yet. Ask the admin office.", 404);
  return s;
}
async function studentById(sid) {
  const v = text(sid, 40);
  need(v, "Enter the student's ID.");
  const s = await Student.findOne({ studentId: new RegExp("^" + v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$", "i") }).select("_id name studentId").lean();
  need(s, `No student has the ID “${v}”.`, 404);
  return s;
}

// Expire uncollected Ready holds, then give free copies to the oldest Waiting holds.
async function settleHolds(bookId) {
  const now = new Date();
  await Hold.updateMany({ book: bookId, status: "Ready", readyUntil: { $lt: now } }, { status: "Expired", closedAt: now });
  const b = await Book.findById(bookId).select("copies out").lean();
  if (!b) return;
  const ready = await Hold.countDocuments({ book: bookId, status: "Ready" });
  let free = b.copies - b.out - ready;
  if (free <= 0) return;
  const waiting = await Hold.find({ book: bookId, status: "Waiting" }).sort({ createdAt: 1 }).limit(free).select("_id").lean();
  for (const h of waiting) {
    const r = await Hold.updateOne({ _id: h._id, status: "Waiting" }, { status: "Ready", readyUntil: dueIn(RULES.holdDays) });
    if (r.modifiedCount && --free <= 0) break;
  }
}
// copies that can be lent right now to `studentId` (copies kept for someone else's Ready hold don't count)
async function freeFor(b, studentId) {
  const kept = await Hold.countDocuments({ book: b._id, status: "Ready", readyUntil: { $gte: new Date() }, ...(studentId ? { student: { $ne: studentId } } : {}) });
  return Math.max(0, b.copies - b.out - kept);
}
const bookOut = (b, extra = {}) => ({ _id: b._id, title: b.title, authors: b.authors, isbn: b.isbn, publisher: b.publisher, year: b.year, category: b.category, shelf: b.shelf, copies: b.copies, out: b.out, price: b.price, description: b.description, ...extra });
const loanOut = (l, b, s) => ({
  _id: l._id, issuedAt: l.issuedAt, dueAt: l.dueAt, returnedAt: l.returnedAt, renewals: l.renewals, lost: l.lost, fineDays: l.fineDays, fee: l.fee,
  overdueDays: l.returnedAt ? 0 : lateDays(l.dueAt), fineSoFar: l.returnedAt ? 0 : lateDays(l.dueAt) * RULES.finePerDay * 100,
  book: b ? { _id: b._id, title: b.title, authors: b.authors, shelf: b.shelf, price: b.price } : { title: "Book removed" },
  ...(s ? { student: { _id: s._id, name: s.name, studentId: s.studentId } } : {}),
});
async function loansWith(list, withStudent) {
  const books = await Book.find({ _id: { $in: list.map((l) => l.book) } }).lean(), bm = {};
  books.forEach((b) => (bm[b._id] = b));
  let sm = {};
  if (withStudent) (await Student.find({ _id: { $in: list.map((l) => l.student) } }).select("name studentId").lean()).forEach((s) => (sm[s._id] = s));
  return list.map((l) => loanOut(l, bm[l.book], withStudent && (sm[l.student] || { name: "Student record removed" })));
}

/* ---------------- everyone signed in ---------------- */

router.get("/rules", protect, (req, res) => res.json({ success: true, rules: RULES }));

// GET /api/library/books?q=&category=&available=1&page=
router.get("/books", protect, wrap(async (req, res) => {
  const q = {}, term = text(req.query.q, 80);
  if (term) { const r = rx(term), i = isbnOf(term); q.$or = [{ title: r }, { authors: r }, { publisher: r }, { category: r }, ...(i.length >= 4 ? [{ isbn: new RegExp(i) }] : [])]; }
  const cat = text(req.query.category, 60);
  if (cat) q.category = cat;
  const page = Math.max(1, Math.min(200, parseInt(req.query.page, 10) || 1)), size = 30;
  let list = await Book.find(q).sort({ title: 1 }).lean();
  const student = req.user.role === "student" ? await me(req) : null;
  // tidy hold queues for the books on this page before showing what is free
  const ready = {}, mine = {}, loaned = {};
  (await Hold.find({ book: { $in: list.map((b) => b._id) }, status: "Ready", readyUntil: { $gte: new Date() } }).select("book student").lean()).forEach((h) => { ready[h.book] = ready[h.book] || []; ready[h.book].push(String(h.student)); });
  if (student) {
    (await Hold.find({ student: student._id, status: { $in: ["Waiting", "Ready"] } }).select("book status").lean()).forEach((h) => (mine[h.book] = h.status));
    (await Loan.find({ student: student._id, returnedAt: null }).select("book").lean()).forEach((l) => (loaned[l.book] = true));
  }
  let items = list.map((b) => {
    const kept = (ready[b._id] || []).filter((s) => !student || s !== String(student._id)).length;
    return bookOut(b, { available: Math.max(0, b.copies - b.out - kept), ...(student ? { myHold: mine[b._id] || null, onLoan: !!loaned[b._id] } : {}) });
  });
  if (req.query.available === "1") items = items.filter((b) => b.available > 0);
  const categories = (await Book.distinct("category")).filter(Boolean).sort();
  res.json({ success: true, total: items.length, page, pages: Math.max(1, Math.ceil(items.length / size)), items: items.slice((page - 1) * size, page * size), categories, rules: RULES });
}));

/* ---------------- students ---------------- */

// GET /api/library/mine -> my loans (current and the last 30 returned) and holds
router.get("/mine", protect, authorize("student"), wrap(async (req, res) => {
  const s = await me(req);
  const held = await Hold.find({ student: s._id, status: { $in: ["Waiting", "Ready"] } }).select("book").lean();
  for (const h of held) await settleHolds(h.book);
  const [cur, past, holds] = await Promise.all([
    Loan.find({ student: s._id, returnedAt: null }).sort({ dueAt: 1 }).lean(),
    Loan.find({ student: s._id, returnedAt: { $ne: null } }).sort({ returnedAt: -1 }).limit(30).lean(),
    Hold.find({ student: s._id, status: { $in: ["Waiting", "Ready"] } }).sort({ createdAt: 1 }).lean(),
  ]);
  const books = await Book.find({ _id: { $in: holds.map((h) => h.book) } }).select("title authors shelf").lean(), bm = {};
  books.forEach((b) => (bm[b._id] = b));
  const holdsOut = [];
  for (const h of holds) {
    const pos = h.status === "Waiting" ? (await Hold.countDocuments({ book: h.book, status: "Waiting", createdAt: { $lt: h.createdAt } })) + 1 : 0;
    holdsOut.push({ _id: h._id, status: h.status, readyUntil: h.readyUntil, createdAt: h.createdAt, position: pos, book: bm[h.book] || { title: "Book removed" } });
  }
  const loans = await loansWith(cur, false);
  const waitingOn = new Set((await Hold.find({ book: { $in: cur.map((l) => l.book) }, status: "Waiting" }).select("book").lean()).map((h) => String(h.book)));
  loans.forEach((l, i) => {
    const why = l.overdueDays ? "It's overdue. Return it to the library." : l.renewals >= RULES.maxRenewals ? `It has been renewed ${RULES.maxRenewals} times already.` : waitingOn.has(String(cur[i].book)) ? "Another student is waiting for this book." : null;
    l.canRenew = !why; l.renewWhy = why;
  });
  res.json({ success: true, rules: RULES, loans, history: await loansWith(past, false), holds: holdsOut });
}));

const studentLimit = rateLimit({ windowMs: 10 * 60 * 1000, max: 40, key: (req) => "lib:" + req.user.id, message: "Too many requests. Wait a few minutes." });

// POST /api/library/loans/:id/renew (student, own loan)
router.post("/loans/:id/renew", protect, authorize("student"), studentLimit, wrap(async (req, res) => {
  const s = await me(req), l = await Loan.findById(id(req.params.id, "loan"));
  need(l && String(l.student) === String(s._id), "That loan doesn't exist.", 404);
  need(!l.returnedAt, "This book has been returned already.", 409);
  need(!lateDays(l.dueAt), "It's overdue, so it can't be renewed. Return it to the library.", 409);
  need(l.renewals < RULES.maxRenewals, `It has been renewed ${RULES.maxRenewals} times already. Return it to the library.`, 409);
  need(!(await Hold.exists({ book: l.book, status: "Waiting" })), "Another student is waiting for this book, so it can't be renewed.", 409);
  const due = dueIn(RULES.loanDays);
  need(due > l.dueAt, "It's already due as late as a renewal would make it.", 409);
  const done = await Loan.findOneAndUpdate({ _id: l._id, returnedAt: null, renewals: l.renewals }, { dueAt: due, $inc: { renewals: 1 } }, { new: true });
  need(done, "Something changed. Refresh and try again.", 409);
  const b = await Book.findById(l.book).select("title").lean();
  record(req, { action: "library-renew", entity: "Loan", entityId: l._id, summary: `${s.name} (${s.studentId}) renewed “${b ? b.title : "book"}”` });
  res.json({ success: true, message: `Renewed. It's now due ${due.toISOString().slice(0, 10)}.`, dueAt: due });
}));

// POST /api/library/books/:id/hold (student) -> join the queue for a book with no free copy
router.post("/books/:id/hold", protect, authorize("student"), studentLimit, wrap(async (req, res) => {
  const s = await me(req), b = await Book.findById(id(req.params.id, "book"));
  need(b, "That book doesn't exist.", 404);
  need(b.copies > 0, "The library has no copies of this book.", 409);
  await settleHolds(b._id);
  need(!(await Loan.exists({ book: b._id, student: s._id, returnedAt: null })), "You have this book already.", 409);
  need(!(await Hold.exists({ book: b._id, student: s._id, status: { $in: ["Waiting", "Ready"] } })), "You're already in the queue for this book.", 409);
  need((await freeFor(b, s._id)) <= 0, "A copy is on the shelf now. Ask at the library desk to borrow it.", 409);
  need((await Hold.countDocuments({ student: s._id, status: { $in: ["Waiting", "Ready"] } })) < RULES.maxHolds, `You can wait for at most ${RULES.maxHolds} books at a time.`, 409);
  const h = await Hold.create({ book: b._id, student: s._id });
  const pos = await Hold.countDocuments({ book: b._id, status: "Waiting", createdAt: { $lte: h.createdAt } });
  record(req, { action: "library-hold", entity: "Hold", entityId: h._id, summary: `${s.name} (${s.studentId}) joined the queue for “${b.title}”` });
  res.status(201).json({ success: true, message: `You're number ${pos} in the queue. You'll see it here when a copy is kept for you.` });
}));

// POST /api/library/holds/:id/cancel (the student, or admin)
router.post("/holds/:id/cancel", protect, authorize("student", "admin"), wrap(async (req, res) => {
  const h = await Hold.findById(id(req.params.id, "hold"));
  if (req.user.role === "student") { const s = await me(req); need(h && String(h.student) === String(s._id), "That hold doesn't exist.", 404); }
  need(h, "That hold doesn't exist.", 404);
  const done = await Hold.findOneAndUpdate({ _id: h._id, status: { $in: ["Waiting", "Ready"] } }, { status: "Cancelled", closedAt: new Date() });
  need(done, "This hold is already closed.", 409);
  await settleHolds(h.book);
  res.json({ success: true, message: "Left the queue." });
}));

/* ---------------- admin (librarian) ---------------- */
const admin = [protect, authorize("admin")];

function bookFields(b, partial) {
  const out = {};
  const has = (k) => !partial || b[k] !== undefined;
  if (has("title")) { out.title = text(b.title, 200); need(out.title.length >= 2, "Enter the title."); }
  if (has("authors")) out.authors = text(b.authors, 200);
  if (has("isbn")) { out.isbn = isbnOf(b.isbn); need(isbnOk(out.isbn), "An ISBN has 10 or 13 digits (the last of a 10-digit one may be X)."); }
  if (has("publisher")) out.publisher = text(b.publisher, 120);
  if (has("year")) { const y = String(b.year == null ? "" : b.year).trim(); if (y) { need(/^\d{4}$/.test(y) && +y >= 1500 && +y <= new Date().getFullYear() + 1, "Enter a real year, like 2019."); out.year = +y; } else out.year = undefined; }
  if (has("category")) out.category = text(b.category, 60) || "General";
  if (has("shelf")) out.shelf = text(b.shelf, 40);
  if (has("copies")) { const c = Number(b.copies); need(Number.isInteger(c) && c >= 0 && c <= 1000, "Copies must be a whole number from 0 to 1000."); out.copies = c; }
  if (has("price")) out.price = paise(b.price, "price");
  if (has("description")) out.description = text(b.description, 1000);
  return out;
}

// GET /api/library/summary
router.get("/summary", ...admin, wrap(async (req, res) => {
  const now = new Date();
  const [agg] = await Book.aggregate([{ $group: { _id: null, titles: { $sum: 1 }, copies: { $sum: "$copies" }, out: { $sum: "$out" } } }]);
  res.json({
    success: true, titles: agg ? agg.titles : 0, copies: agg ? agg.copies : 0, out: agg ? agg.out : 0,
    overdue: await Loan.countDocuments({ returnedAt: null, dueAt: { $lt: now } }),
    waiting: await Hold.countDocuments({ status: "Waiting" }),
    ready: await Hold.countDocuments({ status: "Ready", readyUntil: { $gte: now } }),
    rules: RULES,
  });
}));

// POST /api/library/books
router.post("/books", ...admin, wrap(async (req, res) => {
  const f = bookFields(req.body || {}, false);
  if (f.isbn) need(!(await Book.exists({ isbn: f.isbn })), "A book with this ISBN is already in the catalogue. Change its number of copies instead.", 409);
  const b = await Book.create({ ...f, createdBy: req.user.id });
  record(req, { action: "library-book-add", entity: "Book", entityId: b._id, summary: `Added “${b.title}” (${b.copies} cop${b.copies === 1 ? "y" : "ies"})` });
  res.status(201).json({ success: true, message: "Added to the catalogue.", item: bookOut(b) });
}));

// PATCH /api/library/books/:id
router.patch("/books/:id", ...admin, wrap(async (req, res) => {
  const b = await Book.findById(id(req.params.id, "book"));
  need(b, "That book doesn't exist.", 404);
  const f = bookFields(req.body || {}, true);
  if (f.isbn && f.isbn !== b.isbn) need(!(await Book.exists({ isbn: f.isbn, _id: { $ne: b._id } })), "Another book already has this ISBN.", 409);
  if (f.copies !== undefined) need(f.copies >= b.out, `${b.out} cop${b.out === 1 ? "y is" : "ies are"} on loan, so there can't be fewer than ${b.out}.`);
  // atomic on "out" so a loan issued meanwhile can't leave copies below what is lent
  const done = await Book.findOneAndUpdate({ _id: b._id, ...(f.copies !== undefined ? { out: { $lte: f.copies } } : {}) }, { $set: f }, { new: true, runValidators: true });
  need(done, "A copy was just lent out. Refresh and try again.", 409);
  await settleHolds(b._id);
  record(req, { action: "library-book-edit", entity: "Book", entityId: b._id, summary: `Edited “${done.title}”` + (f.copies !== undefined && f.copies !== b.copies ? `: copies ${b.copies} → ${f.copies}` : "") });
  res.json({ success: true, message: "Saved.", item: bookOut(done) });
}));

// DELETE /api/library/books/:id -> only with no copy on loan; ends its queue
router.delete("/books/:id", ...admin, wrap(async (req, res) => {
  const b = await Book.findOneAndDelete({ _id: id(req.params.id, "book"), out: 0 });
  if (!b) { need(await Book.exists({ _id: req.params.id }), "That book doesn't exist.", 404); need(false, "Copies of this book are on loan. Take them back first.", 409); }
  await Hold.updateMany({ book: b._id, status: { $in: ["Waiting", "Ready"] } }, { status: "Cancelled", closedAt: new Date() });
  record(req, { action: "library-book-delete", entity: "Book", entityId: b._id, summary: `Removed “${b.title}” from the catalogue` });
  res.json({ success: true, message: "Removed from the catalogue." });
}));

// POST /api/library/books/import { csv } -> header row with title, authors, isbn, publisher, year, category, shelf, copies, price
function parseCsv(src) {
  const rows = [];
  let row = [], cell = "", q = false;
  const s = String(src).replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}
router.post("/books/import", ...admin, wrap(async (req, res) => {
  const rows = parseCsv((req.body || {}).csv || "");
  need(rows.length >= 2, "The file needs a header row and at least one book.");
  need(rows.length <= 3001, "Import at most 3000 books at a time.");
  const ALIAS = { title: "title", "book title": "title", author: "authors", authors: "authors", isbn: "isbn", publisher: "publisher", year: "year", category: "category", subject: "category", shelf: "shelf", location: "shelf", copies: "copies", quantity: "copies", qty: "copies", price: "price" };
  const head = rows[0].map((h) => ALIAS[h.trim().toLowerCase()] || null);
  need(head.includes("title"), "The header row needs a “title” column.");
  const seen = new Set((await Book.find({ isbn: { $ne: "" } }).select("isbn").lean()).map((b) => b.isbn));
  const add = [], skipped = [];
  rows.slice(1).forEach((r, i) => {
    const o = {}; head.forEach((k, j) => { if (k) o[k] = r[j]; });
    if (o.copies === undefined || String(o.copies).trim() === "") o.copies = 1;
    try {
      const f = bookFields(o, false);
      if (f.isbn && seen.has(f.isbn)) throw new Nope("This ISBN is already in the catalogue.");
      if (f.isbn) seen.add(f.isbn);
      add.push({ ...f, createdBy: req.user.id });
    } catch (e) { if (!(e instanceof Nope)) throw e; skipped.push({ line: i + 2, title: text(o.title, 80), reason: e.message }); }
  });
  if (add.length) await Book.insertMany(add);
  record(req, { action: "library-import", entity: "Book", summary: `Imported ${add.length} book(s), skipped ${skipped.length}` });
  res.status(add.length ? 201 : 400).json({ success: add.length > 0, added: add.length, skipped, message: `Added ${add.length} book${add.length === 1 ? "" : "s"}.` + (skipped.length ? ` ${skipped.length} row${skipped.length === 1 ? " was" : "s were"} skipped.` : "") });
}));

// POST /api/library/issue { book, studentId, days? }
router.post("/issue", ...admin, wrap(async (req, res) => {
  const b0 = await Book.findById(id((req.body || {}).book, "book"));
  need(b0, "That book doesn't exist.", 404);
  const s = await studentById((req.body || {}).studentId);
  const days = req.body.days === undefined || req.body.days === "" ? RULES.loanDays : Number(req.body.days);
  need(Number.isInteger(days) && days >= 1 && days <= 180, "A loan can be from 1 to 180 days.");
  await settleHolds(b0._id);
  need(!(await Loan.exists({ book: b0._id, student: s._id, returnedAt: null })), `${s.name} already has this book.`, 409);
  const active = await Loan.find({ student: s._id, returnedAt: null }).select("dueAt").lean();
  need(!active.some((l) => lateDays(l.dueAt)), `${s.name} has an overdue book. It must be returned first.`, 409);
  need(active.length < RULES.maxLoans, `${s.name} already has ${active.length} books, the most allowed.`, 409);
  const kept = await Hold.countDocuments({ book: b0._id, status: "Ready", readyUntil: { $gte: new Date() }, student: { $ne: s._id } });
  const b = await Book.findOneAndUpdate({ _id: b0._id, $expr: { $lt: [{ $add: ["$out", kept] }, "$copies"] } }, { $inc: { out: 1 } }, { new: true });
  need(b, kept ? "The free copies are kept for students whose turn in the queue has come." : "No copy is free right now. The student can join the queue from their Library page.", 409);
  let l;
  try { l = await Loan.create({ book: b._id, student: s._id, dueAt: dueIn(days), issuedBy: req.user.id }); }
  catch (e) { await Book.updateOne({ _id: b._id }, { $inc: { out: -1 } }); throw e; }
  await Hold.updateMany({ book: b._id, student: s._id, status: { $in: ["Waiting", "Ready"] } }, { status: "Collected", closedAt: new Date() });
  record(req, { action: "library-issue", entity: "Loan", entityId: l._id, summary: `Lent “${b.title}” to ${s.name} (${s.studentId}), due ${l.dueAt.toISOString().slice(0, 10)}` });
  res.status(201).json({ success: true, message: `Lent to ${s.name}. Due ${l.dueAt.toISOString().slice(0, 10)}.`, item: loanOut(l, b, s) });
}));

// one place that bills a fine or a lost book into Fees
async function bill(req, studentId, title, amount, note) {
  const f = await Fee.create({ student: studentId, title: title.slice(0, 120), category: "Fine", amount, dueDate: require("../lib/clock").today(14), note, createdBy: req.user.id, batch: "library" });
  return f;
}

// POST /api/library/loans/:id/return -> late? bills a fine
router.post("/loans/:id/return", ...admin, wrap(async (req, res) => {
  const now = new Date();
  const l = await Loan.findOneAndUpdate({ _id: id(req.params.id, "loan"), returnedAt: null }, { returnedAt: now, closedBy: req.user.id }, { new: true });
  if (!l) { need(await Loan.exists({ _id: req.params.id }), "That loan doesn't exist.", 404); need(false, "This book has been returned already.", 409); }
  const b = await Book.findByIdAndUpdate(l.book, { $inc: { out: -1 } }, { new: true });
  const late = lateDays(l.dueAt, now), s = await Student.findById(l.student).select("name studentId").lean();
  let msg = "Returned on time.", fee = null;
  if (late) {
    l.fineDays = late;
    const amt = late * RULES.finePerDay * 100;
    if (amt > 0) { fee = await bill(req, l.student, `Library fine: ${b ? b.title : "book"}`, amt, `Returned ${late} day${late === 1 ? "" : "s"} late, at ${rupees(RULES.finePerDay * 100)} a day.`); l.fee = fee._id; }
    await l.save();
    msg = `Returned ${late} day${late === 1 ? "" : "s"} late.` + (fee ? ` A fine of ${rupees(fee.amount)} was added to the student's fees.` : "");
  }
  if (b) await settleHolds(b._id);
  record(req, { action: "library-return", entity: "Loan", entityId: l._id, summary: `${s ? `${s.name} (${s.studentId})` : "Student"} returned “${b ? b.title : "book"}”` + (late ? `, ${late} day(s) late` + (fee ? `, fined ${rupees(fee.amount)}` : "") : "") });
  res.json({ success: true, message: msg, fine: fee ? fee.amount : 0 });
}));

// POST /api/library/loans/:id/lost { amount } -> the copy is gone: one copy fewer, the student is charged
router.post("/loans/:id/lost", ...admin, wrap(async (req, res) => {
  const l0 = await Loan.findById(id(req.params.id, "loan"));
  need(l0, "That loan doesn't exist.", 404);
  const b0 = await Book.findById(l0.book).lean();
  const amount = (req.body || {}).amount === undefined ? (b0 ? b0.price : 0) : paise(req.body.amount, "charge");
  const l = await Loan.findOneAndUpdate({ _id: l0._id, returnedAt: null }, { returnedAt: new Date(), lost: true, closedBy: req.user.id }, { new: true });
  need(l, "This loan is already closed.", 409);
  const b = await Book.findByIdAndUpdate(l.book, { $inc: { out: -1, copies: -1 } }, { new: true });
  let fee = null;
  if (amount > 0) { fee = await bill(req, l.student, `Lost library book: ${b ? b.title : "book"}`, amount, "Charge for a library book that was lost."); l.fee = fee._id; await l.save(); }
  if (b) await settleHolds(b._id);
  const s = await Student.findById(l.student).select("name studentId").lean();
  record(req, { action: "library-lost", entity: "Loan", entityId: l._id, summary: `“${b ? b.title : "book"}” lost by ${s ? `${s.name} (${s.studentId})` : "student"}` + (fee ? `, charged ${rupees(fee.amount)}` : "") });
  res.json({ success: true, message: "Marked as lost. The library has one copy fewer." + (fee ? ` ${rupees(fee.amount)} was added to the student's fees.` : "") });
}));

// GET /api/library/loans?status=out|overdue|returned&q=
router.get("/loans", ...admin, wrap(async (req, res) => {
  const st = String(req.query.status || "out"), now = new Date(), q = {};
  if (st === "returned") q.returnedAt = { $ne: null }; else q.returnedAt = null;
  if (st === "overdue") q.dueAt = { $lt: now };
  const term = text(req.query.q, 60);
  if (term) {
    const r = rx(term);
    const [studs, books] = await Promise.all([Student.find({ $or: [{ name: r }, { studentId: r }] }).select("_id").lean(), Book.find({ $or: [{ title: r }, { isbn: r }] }).select("_id").lean()]);
    q.$or = [{ student: { $in: studs.map((x) => x._id) } }, { book: { $in: books.map((x) => x._id) } }];
  }
  const list = await Loan.find(q).sort(st === "returned" ? { returnedAt: -1 } : { dueAt: 1 }).limit(300).lean();
  res.json({ success: true, items: await loansWith(list, true) });
}));

// GET /api/library/holds -> every open hold, oldest first
router.get("/holds", ...admin, wrap(async (req, res) => {
  const open = await Hold.find({ status: { $in: ["Waiting", "Ready"] } }).select("book").lean();
  for (const b of [...new Set(open.map((h) => String(h.book)))]) await settleHolds(b);
  const list = await Hold.find({ status: { $in: ["Waiting", "Ready"] } }).sort({ status: -1, createdAt: 1 }).limit(300).lean();
  const [books, studs] = await Promise.all([Book.find({ _id: { $in: list.map((h) => h.book) } }).select("title shelf").lean(), Student.find({ _id: { $in: list.map((h) => h.student) } }).select("name studentId").lean()]);
  const bm = {}, sm = {}; books.forEach((b) => (bm[b._id] = b)); studs.forEach((s) => (sm[s._id] = s));
  res.json({ success: true, items: list.map((h) => ({ _id: h._id, status: h.status, readyUntil: h.readyUntil, createdAt: h.createdAt, book: bm[h.book] || { title: "Book removed" }, student: sm[h.student] || { name: "Student record removed" } })) });
}));

router.use((req, res) => res.status(404).json({ success: false, message: "Not found" }));
module.exports = router;
