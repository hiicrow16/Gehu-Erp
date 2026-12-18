// EMS Phase 2 structure: departments, numbered call-sign positions, roster CSV export and the roster import
// (.xlsx or .csv). The import always shows a preview first; nothing is written until command staff confirm, and rows
// that are unclear (e.g. "Active" with no name) are listed as warnings instead of being guessed.
const express = require("express");
const router = express.Router();
const multer = require("multer");
const { User, Rank } = require("../../models/ems/core");
const { Department, Slot } = require("../../models/ems/ops");
const A = require("../../lib/ems/auth");
const V = require("./views");
const { readXlsx, excelDate } = require("../../lib/ems/xlsx");
const { parseCsv } = require("../../lib/csv");
const { sendCsv } = require("./duty");
const auth = require("./auth");
const { need, wrap, str, OID } = A;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 4 } }).single("file");

/* ---------- departments ---------- */
const deptView = (d, count) => ({ id: String(d._id), name: d.name, description: d.description, color: d.color, head: d.head ? String(d.head) : null, parent: d.parent ? String(d.parent) : null, supervisors: (d.supervisors || []).map(String), archived: !!d.archived, members: count || 0 });
router.get("/departments", wrap(async (req, res) => {
  const [list, counts] = await Promise.all([Department.find().sort({ name: 1 }).lean(), User.aggregate([{ $match: { archived: false, department: { $ne: null } } }, { $group: { _id: "$department", n: { $sum: 1 } } }])]);
  const n = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  res.json({ success: true, items: list.map((d) => deptView(d, n[String(d._id)])) });
}));
const deptFields = async (b, self) => {
  const out = {};
  if (b.name !== undefined) { out.name = str(b.name, 60); need(out.name.length >= 2, "Give the department a name."); out.key = out.name.toLowerCase(); }
  if (b.description !== undefined) out.description = str(b.description, 400);
  if (b.color !== undefined) { need(/^#[0-9a-f]{6}$/i.test(b.color), "Colours are written like #38bdf8."); out.color = b.color.toLowerCase(); }
  if (b.head !== undefined) { if (!b.head) out.head = null; else { need(OID.test(String(b.head)) && await User.exists({ _id: b.head, archived: false }), "Pick a member as head."); out.head = b.head; } }
  if (b.parent !== undefined) {
    if (!b.parent) out.parent = null;
    else {
      need(OID.test(String(b.parent)) && String(b.parent) !== String(self || ""), "Pick another department as the parent.");
      // no loops: walk up from the new parent; we must never reach this department
      let cur = String(b.parent), hops = 0;
      while (cur && hops++ < 20) { need(cur !== String(self || ""), "That would put the department inside itself."); const p = await Department.findById(cur).select("parent").lean(); need(p, "That parent department doesn't exist."); cur = p.parent ? String(p.parent) : null; }
      out.parent = b.parent;
    }
  }
  if (b.supervisors !== undefined) {
    const ids = [...new Set((Array.isArray(b.supervisors) ? b.supervisors : String(b.supervisors || "").split(",")).map((x) => String(x).trim()).filter((x) => OID.test(x)))].slice(0, 10);
    need((await User.countDocuments({ _id: { $in: ids }, archived: false })) === ids.length, "One of those supervisors isn't a member.");
    out.supervisors = ids;
  }
  if (b.archived !== undefined) out.archived = !!b.archived;
  return out;
};
router.post("/departments", A.can("personnel.departments"), wrap(async (req, res) => {
  const f = await deptFields(req.body || {}); need(f.name, "Give the department a name.");
  need(!(await Department.exists({ key: f.key })), "A department with that name already exists.", 409);
  const d = await Department.create(f);
  await A.audit(req, "department.create", { type: "department", id: d._id, label: d.name });
  res.status(201).json({ success: true, department: deptView(d) });
}));
router.put("/departments/:id", A.can("personnel.departments"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such department.", 404);
  const d = await Department.findById(req.params.id); need(d, "No such department.", 404);
  const f = await deptFields(req.body || {}, d._id);
  if (f.key && f.key !== d.key) need(!(await Department.exists({ key: f.key })), "A department with that name already exists.", 409);
  const before = deptView(d); Object.assign(d, f); await d.save();
  await A.audit(req, "department.update", { type: "department", id: d._id, label: d.name }, before, deptView(d));
  res.json({ success: true, department: deptView(d) });
}));
router.delete("/departments/:id", A.can("personnel.departments"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such department.", 404);
  const d = await Department.findByIdAndDelete(req.params.id); need(d, "No such department.", 404);
  const r = await User.updateMany({ department: d._id }, { $set: { department: null } });
  await Department.updateMany({ parent: d._id }, { $set: { parent: d.parent || null } }); // sub-departments move up one level
  await A.audit(req, "department.delete", { type: "department", id: d._id, label: d.name }, undefined, undefined, `${r.modifiedCount} members moved out`);
  res.json({ success: true });
}));

/* ---------- call-sign positions ---------- */
const slotView = (s, rank, who) => ({ id: String(s._id), callSign: s.callSign, rank: V.rankView(rank), section: s.section, member: who ? { id: String(who._id), fullName: who.fullName, emsId: who.emsId, status: who.status } : null });
router.get("/slots", A.can("personnel.view"), wrap(async (req, res) => {
  const [slots, ranks] = await Promise.all([Slot.find().populate("member", "fullName emsId status").lean(), Rank.find().lean()]);
  const byId = Object.fromEntries(ranks.map((r) => [String(r._id), r]));
  slots.sort((a, b) => ((byId[a.rank] || {}).order || 99) - ((byId[b.rank] || {}).order || 99) || a.order - b.order || a.callSign.localeCompare(b.callSign, "en", { numeric: true }));
  res.json({ success: true, items: slots.map((s) => slotView(s, byId[String(s.rank)], s.member)), total: slots.length, filled: slots.filter((s) => s.member).length });
}));
router.post("/slots", A.can("personnel.departments"), wrap(async (req, res) => {
  const b = req.body || {}, callSign = str(b.callSign, 16).toUpperCase();
  need(/^[A-Z0-9][A-Z0-9-]{1,15}$/.test(callSign), "Call signs are letters, numbers and dashes, like P-216.");
  need(OID.test(String(b.rank || "")) && await Rank.exists({ _id: b.rank }), "Pick a rank.");
  need(!(await Slot.exists({ callSign })), "That call sign already exists.", 409);
  const s = await Slot.create({ callSign, rank: b.rank, section: str(b.section, 60), order: Number(b.order) || 0 });
  await A.audit(req, "slot.create", { type: "slot", id: s._id, label: callSign });
  res.status(201).json({ success: true, slot: slotView(s, await Rank.findById(s.rank).lean()) });
}));
// give a position to a member (or empty it). The member's call sign follows the position.
router.put("/slots/:id", A.can("personnel.edit"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such position.", 404);
  const s = await Slot.findById(req.params.id); need(s, "No such position.", 404);
  const b = req.body || {}, before = { member: s.member ? String(s.member) : null };
  if (b.member) {
    need(OID.test(String(b.member)), "No such member.", 404);
    const u = await User.findById(b.member); need(u && !u.archived, "No such member.", 404);
    need(await A.outranks(req, u) || String(u._id) === String(req.ems.user._id) && req.ems.user.isDirector, "You can only place members below your rank.", 403);
    need(String(u.rank) === String(s.rank), "That position is for another rank. Change the member's rank first.", 409);
    if (s.member && String(s.member) !== String(u._id)) {
      const old = await User.findById(s.member);
      if (old) { need(await A.outranks(req, old) || req.ems.user.isDirector, "Someone at or above your rank holds that position.", 403); if (old.callSign === s.callSign) { old.callSign = ""; await old.save(); } }
    }
    await Slot.updateMany({ member: u._id, _id: { $ne: s._id } }, { $set: { member: null } });
    s.member = u._id; await s.save();
    u.callSign = s.callSign; await u.save();
  } else if (s.member) {
    const old = await User.findById(s.member);
    if (old) { need(await A.outranks(req, old) || req.ems.user.isDirector, "Someone at or above your rank holds that position.", 403); if (old.callSign === s.callSign) { old.callSign = ""; await old.save(); } }
    s.member = null; await s.save();
  }
  if (b.section !== undefined) { need(A.has(req, "personnel.departments"), "You don't have permission to change the roster's structure.", 403); s.section = str(b.section, 60); await s.save(); }
  await A.audit(req, "slot.assign", { type: "slot", id: s._id, label: s.callSign }, before, { member: s.member ? String(s.member) : null });
  const fresh = await Slot.findById(s._id).populate("member", "fullName emsId status").lean();
  res.json({ success: true, slot: slotView(fresh, await Rank.findById(fresh.rank).lean(), fresh.member) });
}));
router.delete("/slots/:id", A.can("personnel.departments"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such position.", 404);
  const s = await Slot.findById(req.params.id); need(s, "No such position.", 404);
  need(!s.member, "Someone holds this position. Empty it first.", 409);
  await s.deleteOne();
  await A.audit(req, "slot.delete", { type: "slot", id: s._id, label: s.callSign });
  res.json({ success: true });
}));

/* ---------- the roster as a sheet: rank blocks of call-sign positions, like the department's Google Sheet ---------- */
// the sheet's tick columns are the specialisation list from the HR rules ("Find & Save: Ground" shows as "Ground")
const sheetSpecs = (s) => require("../../lib/ems/config").hrRules(s).specialisations.map((n) => [n.replace(/^Find & Save:\s*/i, ""), [n]]);
const sheetStatus = (u) => (!u ? "Vacant" : u.status === "On Leave" ? "LOA" : u.status);
async function rosterSheet(req) {
  const [slots, ranks, users] = await Promise.all([Slot.find().lean(), Rank.find().lean(), User.find({ archived: false }).lean()]);
  const byRank = Object.fromEntries(ranks.map((r) => [String(r._id), r])), byUser = Object.fromEntries(users.map((u) => [String(u._id), u]));
  const tz = (await A.settings()).timezone, day = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { timeZone: tz, day: "2-digit", month: "short", year: "numeric" }) : "");
  const showDiscord = A.has(req, "personnel.edit"), SHEET_SPECS = sheetSpecs(await A.settings());
  const known = new Set(SHEET_SPECS.flatMap((x) => x[1]));
  const row = (callSign, rank, u) => ({
    callSign, rank: rank ? rank.name : "", rankOrder: rank ? rank.order : 999, status: sheetStatus(u),
    member: u ? { id: String(u._id), fullName: u.fullName, emsId: u.emsId, joined: day(u.joinedAt), lastPromotion: day(u.lastPromotedAt), discordId: showDiscord ? u.discordId || "" : undefined } : null,
    specs: SHEET_SPECS.map((x) => !!u && x[1].some((n) => (u.specialisations || []).includes(n))),
    other: u ? (u.specialisations || []).filter((n) => !known.has(n)) : [],
  });
  slots.sort((a, b) => ((byRank[a.rank] || {}).order || 99) - ((byRank[b.rank] || {}).order || 99) || a.order - b.order || a.callSign.localeCompare(b.callSign, "en", { numeric: true }));
  const sections = [], find = (t) => sections.find((x) => x.title === t) || (sections.push({ title: t, rows: [] }), sections[sections.length - 1]);
  const placed = new Set();
  for (const sl of slots) {
    const rank = byRank[String(sl.rank)], u = sl.member ? byUser[String(sl.member)] : null;
    if (sl.member && !u) continue; // archived holder: the position shows as vacant once it's freed
    if (u) placed.add(String(u._id));
    find((sl.section || (rank ? rank.division || rank.name : "Other")).toUpperCase()).rows.push(row(sl.callSign, rank, u));
  }
  const rest = users.filter((u) => !placed.has(String(u._id))).sort((a, b) => ((byRank[a.rank] || {}).order || 99) - ((byRank[b.rank] || {}).order || 99) || a.fullName.localeCompare(b.fullName));
  if (rest.length) find("NOT IN A POSITION").rows.push(...rest.map((u) => row(u.callSign || "", byRank[String(u.rank)], u)));
  const all = sections.flatMap((x) => x.rows);
  const count = (st) => all.filter((r) => r.status === st).length;
  return { sections, specs: SHEET_SPECS.map((x) => x[0]), showDiscord, counts: { positions: slots.length, active: count("Active"), vacant: count("Vacant"), leave: count("LOA"), members: users.length } };
}
router.get("/roster/sheet", A.can("personnel.view"), wrap(async (req, res) => res.json({ success: true, ...(await rosterSheet(req)) })));
router.get("/roster/sheet.xlsx", A.can("personnel.view"), wrap(async (req, res) => {
  need(A.has(req, "personnel.edit") || A.has(req, "reports.export"), "You don't have permission to export the roster.", 403);
  const { writeXlsx, S, col } = require("../../lib/ems/xlsxWrite");
  const sh = await rosterSheet(req), set = await A.settings();
  const tz = set.timezone, today = new Date().toLocaleDateString("en-CA", { timeZone: tz });
  const head = ["Rank", "Call sign", "Name", "Status", "Joining date", "Last promotion", ...sh.specs, "Other", ...(sh.showDiscord ? ["Discord ID"] : [])];
  const width = head.length, rows = [], merges = [];
  rows.push([{ v: `${(set.hospital && set.hospital.short) || "EMS"} ${(set.hospital && set.hospital.department) || "EMS"} roster`, s: S.title }]);
  rows.push([{ v: `${sh.counts.active} active · ${sh.counts.vacant} vacant · ${sh.counts.leave} on leave · ${sh.counts.positions} positions · made ${today}`, s: S.muted }]);
  rows.push([]);
  rows.push(head.map((v) => ({ v, s: S.head })));
  const stStyle = (st) => (st === "Active" ? S.active : st === "Vacant" ? S.vacant : st === "LOA" ? S.leave : S.bad);
  for (const sec of sh.sections) {
    rows.push([{ v: sec.title, s: S.section }, ...Array(width - 1).fill({ s: S.section })]); merges.push(`A${rows.length}:${col(width - 1)}${rows.length}`);
    for (const r of sec.rows) {
      const m = r.member;
      rows.push([r.rank, r.callSign, m ? m.fullName : "Vacant", { v: r.status, s: stStyle(r.status) }, m ? m.joined : "", m ? m.lastPromotion : "",
        ...r.specs.map((t) => (t ? { v: "✓", s: S.tick } : "")), r.other.join(", "), ...(sh.showDiscord ? [m ? m.discordId : ""] : [])].map((c) => (c && typeof c === "object" ? c : { v: c, s: m ? S.normal : S.vacant })));
    }
  }
  const sheet = { name: "EMS Roster", widths: [24, 11, 26, 11, 14, 14, ...sh.specs.map(() => 8), 18, ...(sh.showDiscord ? [22] : [])], freeze: 4, rows, merges };
  await A.audit(req, "roster.export", { type: "roster", id: "xlsx", label: `${sh.counts.members} members` });
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="roster-${today}.xlsx"`);
  res.setHeader("Cache-Control", "no-store");
  res.send(writeXlsx([sheet]));
}));

/* ---------- roster export ---------- */
router.get("/members/export.csv", A.can("personnel.view"), wrap(async (req, res) => {
  need(A.has(req, "personnel.edit") || A.has(req, "reports.export"), "You don't have permission to export the roster.", 403);
  const [list, ranks, depts] = await Promise.all([User.find({ archived: req.query.archived === "1" }).lean(), Rank.find().lean(), Department.find().lean()]);
  const r = Object.fromEntries(ranks.map((x) => [String(x._id), x])), d = Object.fromEntries(depts.map((x) => [String(x._id), x.name]));
  const tz = (await A.settings()).timezone, day = (x) => (x ? new Date(x).toLocaleDateString("en-CA", { timeZone: tz }) : "");
  list.sort((a, b) => ((r[a.rank] || {}).order || 99) - ((r[b.rank] || {}).order || 99) || a.fullName.localeCompare(b.fullName));
  const rows = [["EMS ID", "Name", "Username", "Rank", "Call sign", "Division", "Department", "Status", "Joined", "Last rank change", "Specialisations", "Discord", "Director"]];
  for (const u of list) rows.push([u.emsId, u.fullName, u.username, (r[u.rank] || {}).name || "", u.callSign, u.division, d[u.department] || "", u.status, day(u.joinedAt), day(u.lastPromotedAt), (u.specialisations || []).join("; "), u.discordName, u.isDirector ? "yes" : ""]);
  await A.audit(req, "roster.export", { type: "roster", id: "csv", label: `${list.length} members` });
  sendCsv(res, `roster-${day(new Date())}.csv`, rows);
}));

/* ---------- roster import ---------- */
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z]/g, "");
const SPEC = { mfc: "MFC", ftp: "FTP", foodsafety: "Food Safety", modd: "MODD", forensic: "Forensic", surgeon: "Surgeon", therapist: "Therapist", ground: "Find & Save: Ground", water: "Find & Save: Water", bike: "Find & Save: Bike", air: "Find & Save: Air", cid: "CID" };
// other names the same columns go by in roster sheets
const HEAD_ALIAS = { deptjoiningdate: "joiningdate", joindate: "joiningdate", joined: "joiningdate", lastpromotiondate: "lastpromodate", lastpromotion: "lastpromodate", strikeissue: "strikestatus", strike: "strikestatus", strikes: "strikestatus", callsigns: "callsign", membername: "name" };
const headKey = (h) => (/discord/.test(h) ? "discordid" : HEAD_ALIAS[h] || h);
// "" = a sheet rank that has no match here: listed as a warning rather than guessed
const RANK_ALIAS = { medicaltrainee: "trainee", residentdoctor: "resident", residentparamedic: "", seniorparamedic: "", medicaldirector: "", deputymedicaldirector: "" };
const TICK = /^(☑|✔|✓|x|yes|y|true|1)$/i;
const STATUS = { active: "Active", inactive: "Inactive", loa: "On Leave", onleave: "On Leave", leave: "On Leave", suspended: "Suspended", terminated: "Terminated" };
// exact name or short name first; then a rank whose name begins with the text ("Chief Medical Officer" → "Chief Medical
// Officer (CMO)"); then the longest rank name the text begins with ("Chief of EMS" → "Chief", never "Chief" for a CMO)
function matchRank(text, ranks) {
  let t = norm(String(text).replace(/^\s*\d+\s*[•.\-–:]?\s*/, "")); if (!t) return null;
  if (RANK_ALIAS[t] === "") return null;
  t = RANK_ALIAS[t] || t;
  const longest = (list) => list.sort((a, b) => norm(b.name).length - norm(a.name).length)[0] || null;
  return ranks.find((r) => norm(r.name) === t || norm(r.short) === t) || longest(ranks.filter((r) => norm(r.name).startsWith(t))) || longest(ranks.filter((r) => t.startsWith(norm(r.name)))) || null;
}
function parseRoster(rows, ranks) {
  const out = { slots: [], people: [], warnings: [], overview: null };
  let cols = null, section = "", rank = null, rankText = "";
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] || [], n = i + 1, filled = row.map((c, j) => [j, String(c || "").trim()]).filter(([, c]) => c);
    if (!filled.length) continue;
    const heads = row.map((c) => norm(c));
    if (heads.includes("rank") && heads.map(headKey).includes("callsign")) {
      cols = {}; heads.forEach((h, j) => { if (h && cols[headKey(h)] === undefined) cols[headKey(h)] = j; });
      // specialisation ticks may sit in a second header row under a merged "Sub. Department" heading
      const sub = (rows[i + 1] || []).map((c) => norm(c));
      if (sub.some((h) => SPEC[h]) && !String((rows[i + 1] || [])[cols.callsign] || "").trim()) { sub.forEach((h, j) => { if (SPEC[h] && cols[h] === undefined) cols[h] = j; }); i++; }
      continue;
    }
    if (heads[0] === "total" && heads.includes("vacant")) { const nx = rows[i + 1] || []; const get = (k) => Number(nx[heads.indexOf(k)]) || 0; out.overview = { total: get("total"), active: get("active"), suspended: get("suspended"), vacant: get("vacant"), loa: get("loa"), inactive: get("inactive") }; i++; continue; }
    if (!cols) continue;
    const at = (k) => (cols[k] !== undefined ? String(row[cols[k]] || "").trim() : "");
    const call = at("callsign").toUpperCase();
    if (!call) { const st0 = filled.length === 1 ? filled[0][1].replace(/^[▌▍▎▏|•\-–\s]+/, "") : ""; if (st0 && filled[0][0] <= (cols.rank || 0) && /[A-Z]/.test(st0) && st0 === st0.toUpperCase()) section = st0.replace(/\s+/g, " "); continue; }
    if (at("rank")) { rankText = at("rank"); rank = matchRank(rankText, ranks); if (!rank) out.warnings.push({ row: n, text: `"${rankText}" doesn't match a rank here, so its rows were skipped. Add the rank first or rename it.` }); }
    if (!rank) continue;
    if (!/^[A-Z0-9][A-Z0-9-]{1,15}$/.test(call)) { out.warnings.push({ row: n, text: `"${call}" isn't a call sign we can use.` }); continue; }
    out.slots.push({ row: n, callSign: call, rankId: String(rank._id), rankName: rank.name, section: section.replace(/\b\w/g, (c) => c).slice(0, 60) });
    const name = at("name"), statusText = at("status"), st = STATUS[norm(statusText)];
    if (!name) {
      if (st) out.warnings.push({ row: n, text: `${call} is marked ${statusText} but has no name, so no member was made. Add them by hand and give them this position.` });
      continue;
    }
    const specs = Object.entries(SPEC).filter(([k]) => cols[k] !== undefined && TICK.test(String(row[cols[k]] || "").trim())).map(([, v]) => v);
    const disc = at("discordid").replace(/\D/g, "");
    const strike = at("strikestatus");
    if (strike && !/^none$/i.test(strike)) out.warnings.push({ row: n, text: `${call} ${name}: strike status "${strike}" wasn't imported. Record it in Discipline on their profile if it still applies.` });
    out.people.push({ row: n, fullName: name.slice(0, 80), callSign: call, rankId: String(rank._id), rankName: rank.name, status: st || (statusText && !/^vacant$/i.test(statusText) ? null : "Active"), statusText,
      joinedAt: excelDate(at("joiningdate")), lastPromotedAt: excelDate(at("lastpromodate")), specialisations: specs, discordId: /^\d{15,22}$/.test(disc) ? disc : "", remarks: at("remarks").slice(0, 300) });
    if (!st && statusText && !/^vacant$/i.test(statusText)) out.warnings.push({ row: n, text: `${call} ${name}: status "${statusText}" isn't one we know; it will be Active unless you change it.` });
  }
  return out;
}
function rowsOf(file) {
  const name = String(file.originalname || "").toLowerCase();
  if (/\.xlsx$/.test(name) || file.buffer.slice(0, 2).toString() === "PK") {
    let sheets; try { sheets = readXlsx(file.buffer); } catch { throw new A.Nope("That file couldn't be read as an Excel (.xlsx) file.", 400); }
    need(sheets.length, "That workbook has no sheets.");
    // the tab with the RANK / CALL SIGN header, else one named roster (or "rooster"), else the first
    const hasHead = (s) => s.rows.slice(0, 40).some((r) => { const h = r.map((c) => norm(c)); return h.includes("rank") && h.map(headKey).includes("callsign"); });
    return (sheets.find(hasHead) || sheets.find((s) => /ro+ster/i.test(s.name)) || sheets[0]).rows;
  }
  need(/\.csv$/.test(name), "Upload the roster as .xlsx or .csv.");
  return parseCsv(file.buffer.toString("utf8"));
}
const usernameFor = (name, taken) => {
  let base = String(name).toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, "").trim().split(/\s+/).slice(0, 2).join(".").slice(0, 26) || "member";
  if (base.length < 3) base += ".ems";
  let u = base, i = 2; while (taken.has(u)) u = base + i++;
  taken.add(u); return u;
};
const importer = wrap(async (req, res, next) => { need(A.has(req, "personnel.create") && A.has(req, "personnel.edit"), "You don't have permission to import the roster.", 403); next(); });
// the file is read before the permission check so a refused upload gets a clean answer instead of a reset connection
router.post("/import/roster/preview", (req, res, next) => upload(req, res, (e) => (e ? res.status(400).json({ success: false, message: e.code === "LIMIT_FILE_SIZE" ? "The file is over 5 MB." : "Upload one file." }) : next())), importer, wrap(async (req, res) => {
  need(req.file, "Choose the roster file.");
  const ranks = await Rank.find().sort({ order: 1 }).lean();
  const p = parseRoster(rowsOf(req.file), ranks);
  need(p.slots.length || p.people.length, "No roster rows found. The sheet needs a header row with RANK and CALL SIGN.");
  const [slots, users] = await Promise.all([Slot.find().populate("member", "fullName").lean(), User.find().select("fullName username callSign rank status").lean()]);
  const taken = new Set(users.map((u) => u.username));
  const myOrder = req.ems.user.isDirector ? 0 : (req.ems.rank || {}).order || 999, byRank = Object.fromEntries(ranks.map((r) => [String(r._id), r]));
  for (const s of p.slots) { const ex = slots.find((x) => x.callSign === s.callSign); s.exists = !!ex; s.sameRank = ex ? String(ex.rank) === s.rankId : true; s.holder = ex && ex.member ? ex.member.fullName : null; }
  for (const m of p.people) {
    const ex = users.find((u) => (m.callSign && u.callSign === m.callSign) || norm(u.fullName) === norm(m.fullName));
    m.match = ex ? { id: String(ex._id), fullName: ex.fullName, callSign: ex.callSign } : null;
    m.action = ex ? "update" : "create";
    m.username = ex ? ex.username : usernameFor(m.fullName, taken);
    m.allowed = (byRank[m.rankId] || {}).order > myOrder;
    if (!m.allowed) p.warnings.push({ row: m.row, text: `${m.callSign} ${m.fullName} is ${m.rankName}, at or above your rank, so you can't import them. The Director can.` });
  }
  const prefixes = ranks.filter((r) => !r.callsignPrefix).map((r) => { const first = p.slots.find((s) => s.rankId === String(r._id)); const pre = first && (first.callSign.match(/^([A-Z]+-)/) || [])[1]; return pre ? { rankId: String(r._id), rankName: r.name, prefix: pre } : null; }).filter(Boolean);
  res.json({ success: true, file: str(req.file.originalname, 120), overview: p.overview, slots: p.slots, people: p.people, warnings: p.warnings, prefixes,
    counts: { slots: p.slots.length, newSlots: p.slots.filter((s) => !s.exists).length, people: p.people.length, create: p.people.filter((m) => m.action === "create" && m.allowed).length, update: p.people.filter((m) => m.action === "update" && m.allowed).length } });
}));
router.post("/import/roster/commit", importer, wrap(async (req, res) => {
  const b = req.body || {}, ranks = await Rank.find().lean(), byRank = Object.fromEntries(ranks.map((r) => [String(r._id), r]));
  const slotsIn = Array.isArray(b.slots) ? b.slots.slice(0, 500) : [], peopleIn = Array.isArray(b.people) ? b.people.slice(0, 300) : [], prefIn = Array.isArray(b.prefixes) ? b.prefixes.slice(0, 30) : [];
  const result = { slotsCreated: 0, slotsSkipped: 0, prefixes: 0, created: [], updated: [], failed: [] };
  if (slotsIn.length) need(A.has(req, "personnel.departments"), "You don't have permission to add call-sign positions.", 403);
  for (const [i, s] of slotsIn.entries()) {
    const call = str(s.callSign, 16).toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{1,15}$/.test(call) || !byRank[s.rankId] || await Slot.exists({ callSign: call })) { result.slotsSkipped++; continue; }
    await Slot.create({ callSign: call, rank: s.rankId, section: str(s.section, 60), order: i }); result.slotsCreated++;
  }
  if (prefIn.length && A.has(req, "sys.ranks")) for (const p of prefIn) {
    const r = byRank[p.rankId], pre = str(p.prefix, 10).toUpperCase();
    if (r && !r.callsignPrefix && /^[A-Z]{1,6}-$/.test(pre) && (req.ems.user.isDirector || r.order > ((req.ems.rank || {}).order || 999))) { await Rank.updateOne({ _id: r._id }, { $set: { callsignPrefix: pre } }); result.prefixes++; }
  }
  const s = await A.settings(), myOrder = req.ems.user.isDirector ? 0 : (req.ems.rank || {}).order || 999;
  for (const m of peopleIn) {
    const row = Number(m.row) || 0;
    try {
      const rank = byRank[m.rankId]; need(rank, "Unknown rank.");
      need(rank.order > myOrder, "At or above your rank.", 403);
      const fullName = str(m.fullName, 80); need(fullName.length >= 2, "No name.");
      const status = ["Active", "Inactive", "On Leave", "Suspended"].includes(m.status) ? m.status : "Active";
      const f = { fullName, rank: rank._id, division: rank.division, status, callSign: str(m.callSign, 16).toUpperCase(), specialisations: (Array.isArray(m.specialisations) ? m.specialisations : []).map((x) => str(x, 40)).filter(Boolean).slice(0, 12) };
      const j = m.joinedAt ? new Date(m.joinedAt) : null; if (j && !isNaN(j)) f.joinedAt = j;
      const lp = m.lastPromotedAt ? new Date(m.lastPromotedAt) : null; if (lp && !isNaN(lp)) f.lastPromotedAt = lp;
      if (/^\d{15,22}$/.test(String(m.discordId || ""))) f.discordId = String(m.discordId);
      if (status === "Suspended") f.statusReason = "Imported from the roster sheet as suspended";
      let u;
      if (m.matchId) {
        need(OID.test(String(m.matchId)), "Bad match.");
        u = await User.findById(m.matchId); need(u, "The matched member is gone.");
        need(await A.outranks(req, u), "At or above your rank.", 403);
        const before = V.member(u, null, true);
        if (String(u.rank) !== String(rank._id)) need(A.has(req, "personnel.rank"), "You can't change ranks.", 403);
        if (u.status !== status) need(A.has(req, "personnel.accounts"), "You can't change account status.", 403);
        Object.assign(u, f); await u.save();
        await A.audit(req, "member.import-update", { type: "user", id: u._id, label: u.fullName }, before, V.member(u, rank, true), "roster import");
        result.updated.push({ row, fullName });
      } else {
        const username = str(m.username, 30).toLowerCase();
        need(/^[a-z0-9._-]{3,30}$/.test(username), "Username: 3–30 letters, numbers, dots, dashes or underscores.");
        need(!(await User.exists({ username })), `Username ${username} is taken.`);
        u = await User.create({ ...f, username, emsId: await auth.newId(), hospital: s.hospital.name });
        const link = await require("./people").linkFor(req, u, "welcome");
        await A.audit(req, "member.create", { type: "user", id: u._id, label: u.fullName }, undefined, { emsId: u.emsId, username, rank: rank.name }, "roster import");
        result.created.push({ row, fullName, username, emsId: u.emsId, link });
      }
      if (f.callSign) { // take the matching position if it's free and for this rank
        const slot = await Slot.findOne({ callSign: f.callSign });
        if (slot && String(slot.rank) === String(rank._id) && (!slot.member || String(slot.member) === String(u._id))) { await Slot.updateMany({ member: u._id, _id: { $ne: slot._id } }, { $set: { member: null } }); slot.member = u._id; await slot.save(); }
      }
    } catch (e) { result.failed.push({ row, fullName: str(m.fullName, 80), reason: e.status ? e.message : "Couldn't save." }); if (!e.status) console.error("[ems import]", e.message); }
  }
  await A.audit(req, "roster.import", { type: "roster", id: "import", label: str(b.file, 120) || "roster" }, undefined, { slots: result.slotsCreated, created: result.created.length, updated: result.updated.length, failed: result.failed.length });
  res.json({ success: true, ...result });
}));

module.exports = router;
