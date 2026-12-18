// PHMC public website (front page, medical team, city operations, newsroom, bulletin board, recruitment, contact)
// and its Public Website Manager.
//  - pub: no sign-in. Every response is built field by field here; personnel records are never sent whole.
//    Never: passwords, Discord / FiveM identifiers, notes, discipline, patients, dispatch details, permissions, audit.
//  - router: staff (signed in) and the manager (web.* permissions, checked here on the server).
// The site's look and texts live in settings.publicSite (published) and settings.publicDraft (being edited);
// publishing goes through the settings history, so every published version can be restored.
const express = require("express");
const mongoose = require("mongoose");
const crypto = require("crypto");
const router = express.Router();
const pub = express.Router();
const { User, Rank, Setting } = require("../../models/ems/core");
const { Department } = require("../../models/ems/ops");
const { Article, Notice, Enquiry, Activity, PublicProfile } = require("../../models/ems/website");
const A = require("../../lib/ems/auth");
const CFG = require("../../lib/ems/config");
const AV = require("../../lib/ems/availability");
const AT = require("../../lib/ems/apptest");
const V = require("./views");
const captcha = require("../../lib/captcha");
const { rateLimit } = require("../../lib/rateLimit");
const { notify, holders, safe } = require("../../lib/ems/notify");
const { need, wrap, str, OID } = A;
const ping = (k) => { try { require("../../lib/ems/publicLive").ping(k); } catch (e) { /* not attached in some tests */ } };
const iso = (d) => (d ? new Date(d).toISOString() : null);

/* ======================= site settings ======================= */
const SECTIONS = [["status", "Live city status"], ["team", "Our medical team"], ["news", "Newsroom"], ["bulletin", "Bulletin board"], ["city", "City operations"], ["recruitment", "Recruitment"], ["about", "About PHMC"], ["contact", "Contact"]];
const NAV = [["home", "Home"], ["about", "About PHMC"], ["team", "Our Medical Team"], ["city", "City Operations"], ["news", "News & Announcements"], ["bulletin", "Bulletin Board"], ["recruitment", "Recruitment"], ["contact", "Contact"]];
const STATS = [["totalPersonnel", "Registered EMS personnel"], ["available", "Doctors available"], ["call", "On emergency calls"], ["transport", "Transporting patients"], ["off", "Off duty"], ["activeUnits", "Active EMS units"], ["activeCalls", "Active emergency calls"]];
const FIELDS = ["photo", "bio", "rank", "department", "availability", "specialization", "certifications", "achievements", "joined", "service"];
const NEWS_CATS = ["Department update", "Announcement", "New staff", "Promotions", "Recruitment", "Training", "Medical awareness", "Public service notice", "Hospital update", "Public event", "Community appreciation"];
const NOTICE_CATS = ["Official notices", "Recruitment", "Medical awareness", "Department updates", "Public information", "Upcoming activities", "Staff recognition", "Important alerts"];
const ACTIVITY_KINDS = [["unit", "An EMS unit became available"], ["news", "A news article was published"], ["notice", "An important notice was published"], ["recruitment", "Recruitment opened or closed"], ["hospital", "Hospital status changed"]];
const DEFAULT_SITE = () => ({
  hero: { heading: "PILLBOX HILL MEDICAL CENTRE", tagline: "Dedicated to protecting and serving the citizens of Los Santos.", text: "Your trusted emergency medical services department. Explore our medical team, current availability, department announcements and city operations.", images: [],
    buttons: [{ label: "Explore Medical Team", href: "/ems/team" }, { label: "View City Operations", href: "/ems/city" }] },
  sections: SECTIONS.map(([key]) => ({ key, on: true })),
  nav: NAV.map(([key, label]) => ({ key, label, on: true })),
  about: { title: "About PHMC", body: "" },
  contact: { text: "", address: "", discord: "", email: "", phone: "", hours: "" },
  footer: { text: "" }, social: [], meta: { title: "", description: "" },
  appearance: { accent: "#3b82f6", font: "system" },
  directory: { enabled: true, listAll: true, ranks: [], fields: Object.fromEntries(FIELDS.map((f) => [f, true])) },
  city: { liveStatus: true, stats: ["totalPersonnel", "available", "call", "off", "activeUnits"], showActiveCalls: false, updateSeconds: 20, autoApprove: ["news", "recruitment"], hospital: { state: "Operational", note: "" },
    map: { enabled: false, image: null, points: [{ name: "Pillbox Hill Medical Centre", kind: "Hospital", x: 307, y: -595, note: "" }] } },
  statuses: AV.DEFAULT_STATUSES,
  recruitment: { headline: "Join the PHMC medical team", positions: [], requirements: "", expectations: "", process: "", training: "", faq: [], questions: AT.DEFAULT() },
  bulletin: { archiveAfterDays: 0 },
});
// stored values over the defaults, one level deep per block (unknown keys never come through)
function siteOf(stored) {
  const d = DEFAULT_SITE(), s = stored && typeof stored === "object" ? stored : {};
  for (const k of Object.keys(d)) if (s[k] !== undefined) d[k] = Array.isArray(d[k]) ? s[k] : typeof d[k] === "object" && d[k] !== null ? { ...d[k], ...s[k] } : s[k];
  d.directory.fields = { ...DEFAULT_SITE().directory.fields, ...(s.directory && s.directory.fields) };
  d.city.map = { ...DEFAULT_SITE().city.map, ...(s.city && s.city.map) };
  d.city.hospital = { ...DEFAULT_SITE().city.hospital, ...(s.city && s.city.hospital) };
  // statuses: always all seven fixed keys, in order
  const st = Object.fromEntries((Array.isArray(d.statuses) ? d.statuses : []).map((x) => [x.key, x]));
  d.statuses = AV.DEFAULT_STATUSES.map((x) => ({ ...x, ...(st[x.key] ? { label: st[x.key].label || x.label, public: st[x.key].public !== false } : {}) }));
  return d;
}
const HREF = (v) => { const h = String(v || "").trim(); return /^\/ems(\/[a-z0-9/_-]*)?(\?[a-z0-9=&_-]*)?$/i.test(h) || /^#[a-z0-9-]{1,30}$/.test(h) || /^https:\/\/[^\s"'<>]{3,300}$/.test(h) ? h : null; };
const HEX = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v || "")) ? String(v).toLowerCase() : d);
// check a whole site config coming from the manager; anything odd is refused, not silently kept
async function cleanSite(b) {
  need(b && typeof b === "object", "Nothing to save.");
  const o = siteOf(b), d = DEFAULT_SITE();
  const h = o.hero; o.hero = { heading: str(h.heading, 80) || d.hero.heading, tagline: str(h.tagline, 160), text: str(h.text, 400), images: [], buttons: [] };
  for (const id of (Array.isArray(h.images) ? h.images : []).slice(0, 6)) { need(OID.test(String(id)) && (await isWebImage(id)), "A hero picture isn't an uploaded website picture."); o.hero.images.push(String(id)); }
  for (const x of (Array.isArray(h.buttons) ? h.buttons : []).slice(0, 3)) { const href = HREF(x.href); need(str(x.label, 40) && href, `Button "${str(x.label, 40)}": its link must be a page here (/ems/…), a section (#…) or an https:// address.`); o.hero.buttons.push({ label: str(x.label, 40), href }); }
  const keys = new Set(SECTIONS.map((x) => x[0])); o.sections = (Array.isArray(o.sections) ? o.sections : []).filter((x) => keys.has(x.key)).map((x) => ({ key: x.key, on: x.on !== false }));
  for (const [k] of SECTIONS) if (!o.sections.some((x) => x.key === k)) o.sections.push({ key: k, on: false });
  const nk = Object.fromEntries(NAV); o.nav = (Array.isArray(o.nav) ? o.nav : []).filter((x) => nk[x.key]).map((x) => ({ key: x.key, label: str(x.label, 30) || nk[x.key], on: x.on !== false }));
  for (const [k, l] of NAV) if (!o.nav.some((x) => x.key === k)) o.nav.push({ key: k, label: l, on: true });
  o.about = { title: str(o.about.title, 80) || "About PHMC", body: str(o.about.body, 6000) };
  o.contact = { text: str(o.contact.text, 600), address: str(o.contact.address, 160), discord: HREF(o.contact.discord) || "", email: /^[^\s@<>]{1,64}@[^\s@<>]{1,120}$/.test(String(o.contact.email || "")) ? String(o.contact.email) : "", phone: str(o.contact.phone, 40), hours: str(o.contact.hours, 120) };
  o.footer = { text: str(o.footer.text, 300) };
  o.social = (Array.isArray(o.social) ? o.social : []).slice(0, 8).map((x) => ({ label: str(x.label, 30), url: HREF(x.url) })).filter((x) => x.label && x.url && /^https:/.test(x.url));
  o.meta = { title: str(o.meta.title, 80), description: str(o.meta.description, 200) };
  o.appearance = { accent: HEX(o.appearance.accent, "#3b82f6"), font: ["system", "serif", "rounded"].includes(o.appearance.font) ? o.appearance.font : "system" };
  const ranks = new Set((await Rank.find().select("_id").lean()).map((r) => String(r._id)));
  o.directory = { enabled: o.directory.enabled !== false, listAll: o.directory.listAll !== false, ranks: (Array.isArray(o.directory.ranks) ? o.directory.ranks : []).map(String).filter((r) => ranks.has(r)), fields: Object.fromEntries(FIELDS.map((f) => [f, o.directory.fields[f] !== false])) };
  const c = o.city, statKeys = new Set(STATS.map((x) => x[0])), kinds = new Set(ACTIVITY_KINDS.map((x) => x[0]));
  const n = Number(c.updateSeconds); need(Number.isInteger(n) && n >= 10 && n <= 300, "Update frequency: 10 to 300 seconds.");
  const map = c.map || {};
  if (map.image) need(OID.test(String(map.image)) && (await isWebImage(map.image)), "The map picture isn't an uploaded website picture.");
  const points = (Array.isArray(map.points) ? map.points : []).slice(0, 40).map((p) => { const x = Number(p.x), y = Number(p.y); need(str(p.name, 60) && Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < 10000 && Math.abs(y) < 10000, "Every map place needs a name and game coordinates (x, y)."); return { name: str(p.name, 60), kind: str(p.kind, 30) || "Service", x, y, note: str(p.note, 160) }; });
  o.city = { liveStatus: c.liveStatus !== false, stats: (Array.isArray(c.stats) ? c.stats : []).filter((k) => statKeys.has(k)), showActiveCalls: !!c.showActiveCalls, updateSeconds: n, autoApprove: (Array.isArray(c.autoApprove) ? c.autoApprove : []).filter((k) => kinds.has(k)),
    hospital: { state: ["Operational", "Busy", "Limited service", "Closed"].includes(c.hospital.state) ? c.hospital.state : "Operational", note: str(c.hospital.note, 200) }, map: { enabled: !!map.enabled, image: map.image ? String(map.image) : null, points } };
  if (!o.city.showActiveCalls) o.city.stats = o.city.stats.filter((k) => k !== "activeCalls");
  o.statuses = o.statuses.map((x) => ({ key: x.key, label: str(x.label, 30) || AV.DEFAULT_STATUSES.find((y) => y.key === x.key).label, public: x.public !== false }));
  const r = o.recruitment;
  o.recruitment = { headline: str(r.headline, 120), requirements: str(r.requirements, 3000), expectations: str(r.expectations, 3000), process: str(r.process, 3000), training: str(r.training, 3000),
    positions: (Array.isArray(r.positions) ? r.positions : []).slice(0, 20).map((p) => ({ title: str(p.title, 80), about: str(p.about, 600), requirements: str(p.requirements, 600), open: p.open !== false })).filter((p) => p.title),
    faq: (Array.isArray(r.faq) ? r.faq : []).slice(0, 30).map((q) => ({ q: str(q.q, 200), a: str(q.a, 1500) })).filter((q) => q.q && q.a),
    questions: (() => { try { return AT.parse(typeof r.questionsText === "string" ? r.questionsText : AT.toText((Array.isArray(r.questions) ? r.questions : []).map((q) => ({ ...q, options: Array.isArray(q.options) ? q.options.map(String) : [] })))); } catch (e) { throw new A.Nope("Application test: " + e.message, 400); } })() };
  const ad = Number(o.bulletin.archiveAfterDays); o.bulletin = { archiveAfterDays: Number.isInteger(ad) && ad >= 0 && ad <= 365 ? ad : 0 };
  return o;
}

/* ======================= pictures (hero, news covers, notices, map) ======================= */
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "emsFiles" });
const isWebImage = async (id) => !!(await bucket().find({ _id: new mongoose.Types.ObjectId(String(id)), "metadata.kind": "web" }).limit(1).toArray())[0];
const canWeb = (req) => A.has(req, "web.manage") || A.has(req, "web.news") || A.has(req, "web.bulletin");
router.post("/web/images", wrap(async (req, res) => {
  need(canWeb(req), "You don't have permission to do that.", 403);
  const id = await require("./files").store(req, 3 * 1024 * 1024, { kind: "web" });
  await A.audit(req, "web.image", { type: "file", id, label: "Website picture" });
  res.status(201).json({ success: true, id: String(id), url: "/ems/api/v1/files/" + id });
}));

/* ======================= public: site, status ======================= */
const published = async () => siteOf((await A.settings()).publicSite);
// never public: manager-only blocks, and the application test (its right answers)
const pubSite = (site) => ({ ...site, bulletin: undefined, directory: { enabled: site.directory.enabled, fields: site.directory.fields }, recruitment: { ...site.recruitment, questions: undefined, testQuestions: site.recruitment.questions.length } });
const shown = (site, p) => !!p && !p.hidden && (site.directory.listAll || p.listed);
// a preview of the draft, for signed-in website managers only
function maybeManager(req, res) { return new Promise((ok) => { if (!A.cookieOf(req)) return ok(false); A.signedIn(req, res, (e) => ok(!e && A.has(req, "web.manage"))); }); }
pub.get("/public/site", wrap(async (req, res) => {
  const s = await A.settings();
  let site = siteOf(s.publicSite), preview = false;
  if (req.query.preview === "1" && (await maybeManager(req, res))) { site = siteOf(s.publicDraft || s.publicSite); preview = true; }
  res.set("Cache-Control", "no-store");
  res.json({ success: true, preview, site: pubSite(site), hospital: V.publicSettings(s), recruitmentOpen: !!(s.recruitment && s.recruitment.open) && !(s.modules && s.modules.recruitment === false), labels: { sections: SECTIONS, stats: STATS } });
}));
pub.get("/public/status", wrap(async (req, res) => {
  const site = await published(), c = site.city;
  res.set("Cache-Control", "no-store");
  if (!c.liveStatus) return res.json({ success: true, enabled: false });
  const snap = await AV.snapshot();
  const shown = new Set(site.statuses.filter((x) => x.public).map((x) => x.key));
  const stats = c.stats.map((k) => ({ key: k, label: STATS.find((x) => x[0] === k)[1], value: k === "totalPersonnel" ? snap.totalPersonnel : k === "activeUnits" ? snap.activeUnits : k === "activeCalls" ? snap.activeCalls : snap.counts[k] }))
    .filter((x) => x.value !== undefined && (["totalPersonnel", "activeUnits", "activeCalls"].includes(x.key) || shown.has(x.key)));
  res.json({ success: true, enabled: true, live: snap.live, at: snap.at, lastVerifiedAt: snap.lastVerifiedAt, updateSeconds: c.updateSeconds,
    note: snap.live ? "" : snap.serversRegistered ? "The game server hasn't reported recently, so live availability is paused. Numbers below are from the last check and nobody is shown as available." : "Live availability needs the PHMC game server connection, which isn't connected yet. Nobody is shown as available until it is.",
    stats, statuses: site.statuses.filter((x) => x.public).map((x) => ({ key: x.key, label: x.label, count: snap.counts[x.key] })),
    hospital: c.hospital });
}));

/* ======================= public: medical team ======================= */
const listedOf = async (site) => {
  // listAll: every active member (of the ranks chosen) unless a manager hid them; otherwise only approved members
  const profiles = await PublicProfile.find(site.directory.listAll ? {} : { listed: true }).lean();
  const users = await User.find({ ...(site.directory.listAll ? {} : { _id: { $in: profiles.map((p) => p.user) } }), archived: false, status: { $in: ["Active", "On Leave"] } }).select("fullName rank department avatar joinedAt lastPromotedAt status").lean();
  const ranks = Object.fromEntries((await Rank.find().lean()).map((r) => [String(r._id), r]));
  const depts = Object.fromEntries((await Department.find().select("name").lean()).map((d) => [String(d._id), d.name]));
  const allowedRanks = new Set(site.directory.ranks);
  const byUser = Object.fromEntries(profiles.map((p) => [String(p.user), p]));
  return users.filter((u) => (!allowedRanks.size || allowedRanks.has(String(u.rank))) && shown(site, byUser[String(u._id)] || { listed: false })).map((u) => ({ u, p: byUser[String(u._id)] || { bio: "", specialization: "" }, rank: ranks[String(u.rank)], dept: depts[String(u.department)] || "" }));
};
function card(x, site, snap, full) {
  const f = site.directory.fields, st = snap.members.find((m) => m.id === String(x.u._id)), stDef = site.statuses.find((s) => s.key === (st ? st.status : "off"));
  const o = { id: String(x.u._id), name: x.u.fullName, featured: !!x.p.featured, onLeave: x.u.status === "On Leave" };
  if (f.photo && x.u.avatar && !x.p.hidePhoto) o.photo = "/ems/api/v1/public/photo/" + x.u._id;
  if (f.rank && x.rank) o.rank = x.rank.name;
  if (f.department) o.department = x.dept;
  if (f.specialization && x.p.specialization) o.specialization = x.p.specialization;
  if (f.availability && stDef && stDef.public) o.status = { key: stDef.key, label: stDef.label, live: snap.live };
  if (f.bio) o.bio = full ? x.p.bio : x.p.bio.slice(0, 160);
  if (full && f.joined) o.joined = iso(x.u.joinedAt);
  if (full && f.service && x.rank) o.service = { rank: x.rank.name, since: iso(x.u.lastPromotedAt || x.u.joinedAt) };
  return o;
}
pub.get("/public/team", wrap(async (req, res) => {
  const site = await published(); need(site.directory.enabled, "The medical team page is switched off.", 404);
  const snap = await AV.snapshot(), q = String(req.query.q || "").toLowerCase().slice(0, 60);
  let list = (await listedOf(site)).map((x) => ({ ...card(x, site, snap, false), _order: x.rank ? x.rank.order : 999 }));
  const ranks = [...new Set(list.map((x) => x.rank).filter(Boolean))];
  if (q) list = list.filter((x) => x.name.toLowerCase().includes(q));
  if (req.query.rank) list = list.filter((x) => x.rank === String(req.query.rank));
  if (req.query.status) list = list.filter((x) => x.status && x.status.key === String(req.query.status));
  list.sort((a, b) => b.featured - a.featured || a._order - b._order || a.name.localeCompare(b.name));
  res.set("Cache-Control", "no-store");
  res.json({ success: true, items: list.map(({ _order, ...x }) => x), ranks, statuses: site.statuses.filter((x) => x.public && site.directory.fields.availability).map((x) => ({ key: x.key, label: x.label })), live: snap.live });
}));
pub.get("/public/team/:id", wrap(async (req, res) => {
  need(OID.test(req.params.id), "Not found.", 404);
  const site = await published(); need(site.directory.enabled, "Not found.", 404);
  const x = (await listedOf(site)).find((y) => String(y.u._id) === req.params.id); need(x, "Not found.", 404);
  const o = card(x, site, await AV.snapshot(), true), f = site.directory.fields;
  if (f.certifications) { const { Certificate } = require("../../models/ems/patients"); o.certifications = (await Certificate.find({ member: x.u._id, revoked: false, $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }).select("title issuedAt").lean()).map((c) => ({ title: c.title, at: iso(c.issuedAt) })); }
  if (f.achievements) { const { Award } = require("../../models/ems/personnel"); o.achievements = (await Award.find({ member: x.u._id }).sort({ at: -1 }).limit(20).select("kind title at").lean()).map((a) => ({ kind: a.kind, title: a.title, at: iso(a.at) })); }
  res.set("Cache-Control", "no-store");
  res.json({ success: true, member: o });
}));
pub.get("/public/photo/:id", wrap(async (req, res) => {
  need(OID.test(req.params.id), "Not found.", 404);
  const site = await published(); need(site.directory.enabled && site.directory.fields.photo, "Not found.", 404);
  const x = (await listedOf(site)).find((y) => String(y.u._id) === req.params.id); need(x && !x.p.hidePhoto, "Not found.", 404);
  const u = await User.findOne({ _id: req.params.id, archived: false }).select("avatar").lean(); need(u && u.avatar, "Not found.", 404);
  const [f] = await bucket().find({ _id: u.avatar }).limit(1).toArray(); need(f && f.metadata, "Not found.", 404);
  res.set({ "Content-Type": f.metadata.contentType, "Content-Length": f.length, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'", "Cache-Control": "public, max-age=300" });
  bucket().openDownloadStream(f._id).on("error", () => res.end()).pipe(res);
}));

/* ======================= public: news, bulletin, activity, recruitment ======================= */
const liveNews = () => ({ status: "Published", publishAt: { $lte: new Date() } });
const newsCard = (a, full) => ({ slug: a.slug, title: a.title, category: a.category, summary: a.summary, cover: a.cover ? "/ems/api/v1/files/" + a.cover : null, author: a.authorName || "", at: iso(a.publishAt), featured: a.featured, ...(full ? { body: a.body } : {}) });
pub.get("/public/news", wrap(async (req, res) => {
  const q = { ...liveNews() }; const t = String(req.query.q || "").slice(0, 60);
  if (req.query.category && NEWS_CATS.includes(req.query.category)) q.category = req.query.category;
  if (t) q.$or = [{ title: new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }, { summary: new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }];
  const page = Math.max(0, Number(req.query.page) || 0), limit = Math.min(30, Math.max(1, Number(req.query.limit) || 12));
  const [items, total] = await Promise.all([Article.find(q).sort({ featured: -1, publishAt: -1 }).skip(page * limit).limit(limit).lean(), Article.countDocuments(q)]);
  res.set("Cache-Control", "no-store");
  res.json({ success: true, items: items.map((a) => newsCard(a)), total, categories: NEWS_CATS });
}));
pub.get("/public/news/:slug", wrap(async (req, res) => {
  const a = await Article.findOne({ slug: String(req.params.slug).slice(0, 80), ...liveNews() }).lean(); need(a, "That article isn't published.", 404);
  const more = await Article.find({ ...liveNews(), _id: { $ne: a._id } }).sort({ publishAt: -1 }).limit(3).lean();
  res.set("Cache-Control", "no-store");
  res.json({ success: true, article: newsCard(a, true), more: more.map((x) => newsCard(x)) });
}));
const liveNotices = (vis) => ({ status: "Published", visibility: { $in: vis }, $and: [{ $or: [{ publishAt: null }, { publishAt: { $lte: new Date() } }] }, { $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] }] });
const PRI = { Urgent: 0, Important: 1, Normal: 2 };
const noticeCard = (n) => ({ id: String(n._id), title: n.title, body: n.body, category: n.category, image: n.image ? "/ems/api/v1/files/" + n.image : null, link: n.link || "", priority: n.priority, pinned: n.pinned, featured: n.featured, staffOnly: n.visibility === "staff", author: n.authorName || "", at: iso(n.publishAt || n.createdAt), expiresAt: iso(n.expiresAt) });
const sortNotices = (list) => list.sort((a, b) => b.pinned - a.pinned || PRI[a.priority] - PRI[b.priority] || new Date(b.publishAt || b.createdAt) - new Date(a.publishAt || a.createdAt));
pub.get("/public/bulletin", wrap(async (req, res) => {
  const q = liveNotices(["public"]); if (req.query.category && NOTICE_CATS.includes(req.query.category)) q.category = req.query.category;
  res.set("Cache-Control", "no-store");
  res.json({ success: true, items: sortNotices(await Notice.find(q).limit(100).lean()).map(noticeCard), categories: NOTICE_CATS });
}));
pub.get("/public/activity", wrap(async (req, res) => {
  const list = await Activity.find({ status: "Approved" }).sort({ at: -1 }).limit(30).lean();
  res.set("Cache-Control", "no-store");
  res.json({ success: true, items: list.map((a) => ({ id: String(a._id), kind: a.kind, text: a.text, link: a.link, at: iso(a.at) })) });
}));
pub.get("/public/recruitment", wrap(async (req, res) => {
  const s = await A.settings(), site = siteOf(s.publicSite), open = !!(s.recruitment && s.recruitment.open) && !(s.modules && s.modules.recruitment === false);
  res.set("Cache-Control", "no-store");
  const sections = [...new Set(site.recruitment.questions.map((q) => q.section).filter(Boolean))];
  res.json({ success: true, open, intro: (s.recruitment && s.recruitment.intro) || "", ...site.recruitment, questions: undefined, test: { questions: site.recruitment.questions.length, scored: site.recruitment.questions.filter((q) => q.correct !== null).length, sections }, positions: site.recruitment.positions.filter((p) => p.open), apply: "/ems/apply" });
}));
pub.get("/public/enquiry", wrap(async (req, res) => res.json({ success: true, captcha: captcha.make() })));
pub.post("/public/enquiry", rateLimit({ windowMs: 60 * 60e3, max: 8, message: "Too many messages from here. Try again in an hour." }), wrap(async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.status(201).json({ success: true }); // bots fill the hidden field
  need(captcha.check(b.captchaToken, b.captcha), "The letters in the picture didn't match. Try the new picture.");
  const kind = ["general", "recruitment", "correction"].includes(b.kind) ? b.kind : "general";
  const name = str(b.name, 80), message = str(b.message, 2000);
  need(name.length >= 2, "Tell us your name (your character's name is fine)."); need(message.length >= 10, "Write a little more (10 characters or more).");
  if (/https?:\/\//i.test(message) && (message.match(/https?:\/\//gi) || []).length > 2) throw new A.Nope("Too many links in the message.", 400);
  const e = await Enquiry.create({ kind, name, contact: str(b.contact, 120), message, about: str(b.about, 200), ipHash: crypto.createHash("sha256").update("phmc-enq:" + (req.ip || "")).digest("hex") });
  safe(holders("web.manage").then((ids) => notify(ids, { kind: "form", title: `New ${kind === "correction" ? "correction request" : kind + " enquiry"} from the website`, body: name, link: "/ems/admin/website/enquiries" })));
  res.status(201).json({ success: true, id: String(e._id) });
}));

/* ======================= automatic activity lines ======================= */
const lastAuto = {};
// the same moments also post to Discord channels that take them (Discord page → channel → "Public website: ...")
const TO_DISCORD = { news: ["web.news", 0x3b82f6], notice: ["web.notice", 0xf59e0b], recruitment: ["web.recruit", 0x22c55e], hospital: ["web.hospital", 0x8b5cf6] };
async function autoActivity(kind, text, link = "", throttleMs = kind === "unit" ? 10 * 60e3 : 0, extra = "") {
  if (throttleMs && lastAuto[kind] && Date.now() - lastAuto[kind] < throttleMs) return;
  lastAuto[kind] = Date.now();
  if (TO_DISCORD[kind]) require("../../lib/ems/discord").notifyKind(TO_DISCORD[kind][0], { title: String(text).slice(0, 240), body: extra || undefined, link, color: TO_DISCORD[kind][1] }).catch(() => {});
  const site = await published();
  await Activity.create({ kind, text: String(text).slice(0, 240), link, source: "auto", status: site.city.autoApprove.includes(kind) ? "Approved" : "Pending" });
  ping("content");
}

/* ======================= staff (signed in) ======================= */
router.get("/me/unit-status", wrap(async (req, res) => {
  const snap = await AV.snapshot(0), me = snap.members.find((m) => m.id === String(req.ems.user._id));
  const site = await published();
  res.json({ success: true, mine: (req.ems.user.unitStatus && req.ems.user.unitStatus.status) || "available", shown: me ? me.status : "off", choices: AV.SELF.map((k) => ({ key: k, label: site.statuses.find((x) => x.key === k).label })), labels: Object.fromEntries(site.statuses.map((x) => [x.key, x.label])), live: snap.live });
}));
router.put("/me/unit-status", wrap(async (req, res) => {
  const st = String((req.body || {}).status || ""); need(AV.SELF.includes(st), "Pick available, on break or unavailable.");
  await User.updateOne({ _id: req.ems.user._id }, { $set: { unitStatus: { status: st, at: new Date() } } });
  AV.clear(); ping("status");
  res.json({ success: true, status: st });
}));
router.get("/me/public-profile", wrap(async (req, res) => {
  const p = (await PublicProfile.findOne({ user: req.ems.user._id }).lean()) || { listed: false };
  res.json({ success: true, listed: shown(await published(), p), bio: p.bio || "", specialization: p.specialization || "", pending: p.pending && p.pending.at ? p.pending : null, hidePhoto: !!p.hidePhoto });
}));
router.post("/me/public-profile", wrap(async (req, res) => {
  const b = req.body || {}, bio = str(b.bio, 600), specialization = str(b.specialization, 80);
  need(bio.length >= 10 || b.wantListed === false, "Write a short biography (10 characters or more).");
  await PublicProfile.updateOne({ user: req.ems.user._id }, { $set: { pending: { bio, specialization, at: new Date(), wantListed: b.wantListed !== false } } }, { upsert: true });
  safe(holders("web.manage").then((ids) => notify(ids.filter((id) => String(id) !== String(req.ems.user._id)), { kind: "form", title: "Public profile change to approve", body: req.ems.user.fullName, link: "/ems/admin/website/team" })));
  res.json({ success: true, message: "Sent for approval. It shows on the website once a website manager approves it." });
}));
router.get("/staff/directory", wrap(async (req, res) => {
  const [users, ranks, depts, snap] = await Promise.all([User.find({ archived: false, status: { $in: ["Active", "On Leave"] } }).select("fullName callSign rank department status").lean(), Rank.find().lean(), Department.find().select("name").lean(), AV.snapshot()]);
  const R = Object.fromEntries(ranks.map((r) => [String(r._id), r])), Dp = Object.fromEntries(depts.map((d) => [String(d._id), d.name]));
  const st = Object.fromEntries(snap.members.map((m) => [m.id, m.status]));
  res.json({ success: true, items: users.map((u) => ({ id: String(u._id), name: u.fullName, callSign: u.callSign || "", rank: R[String(u.rank)] ? R[String(u.rank)].name : "", order: R[String(u.rank)] ? R[String(u.rank)].order : 999, department: Dp[String(u.department)] || "", status: u.status === "On Leave" ? "leave" : st[String(u._id)] || "off" })).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)) });
}));
router.get("/staff/bulletin", wrap(async (req, res) => {
  res.json({ success: true, items: sortNotices(await Notice.find(liveNotices(["public", "staff"])).limit(150).lean()).map(noticeCard) });
}));

/* ======================= manager: site config, preview, publish ======================= */
const can = (p) => A.can(p);
router.get("/web/site", can("web.manage"), wrap(async (req, res) => {
  const s = await A.settings(), ranks = await Rank.find().sort({ order: 1 }).select("name").lean();
  res.json({ success: true, draft: siteOf(s.publicDraft || s.publicSite), published: siteOf(s.publicSite), hasDraft: !!s.publicDraft && JSON.stringify(siteOf(s.publicDraft)) !== JSON.stringify(siteOf(s.publicSite)),
    options: { sections: SECTIONS, nav: NAV, stats: STATS, fields: FIELDS, activityKinds: ACTIVITY_KINDS, ranks: ranks.map((r) => [String(r._id), r.name]), hospitalStates: ["Operational", "Busy", "Limited service", "Closed"] },
    recruitmentOpen: !!(s.recruitment && s.recruitment.open), testText: AT.toText(siteOf(s.publicDraft || s.publicSite).recruitment.questions), testDefault: AT.DEFAULT_TEXT });
}));
router.put("/web/site", can("web.manage"), wrap(async (req, res) => {
  const draft = await cleanSite((req.body || {}).site);
  await Setting.updateOne({ _id: "main" }, { $set: { publicDraft: draft } }, { upsert: true }); A.settings.clear();
  res.json({ success: true, draft, message: "Draft saved. Preview it, then publish." });
}));
router.post("/web/site/publish", can("web.manage"), wrap(async (req, res) => {
  const s = await A.settings(); need(s.publicDraft, "There's no draft to publish.", 409);
  const draft = await cleanSite(s.publicDraft), before = siteOf(s.publicSite);
  const version = await CFG.save(req, { publicSite: draft, publicDraft: null }, "website", str((req.body || {}).reason, 300) || "Website published");
  await A.audit(req, "web.publish", { type: "settings", id: "publicSite", label: "Public website" }, null, { version });
  if (before.city.hospital.state !== draft.city.hospital.state) await autoActivity("hospital", `Pillbox Hill Medical Centre is now: ${draft.city.hospital.state}.${draft.city.hospital.note ? " " + draft.city.hospital.note : ""}`);
  ping("content"); ping("status");
  res.json({ success: true, version, message: version ? `Published (settings version ${version}). Restore earlier versions from Control centre → History.` : "Nothing changed." });
}));
router.post("/web/site/discard", can("web.manage"), wrap(async (req, res) => {
  await Setting.updateOne({ _id: "main" }, { $set: { publicDraft: null } }); A.settings.clear();
  res.json({ success: true });
}));
router.put("/web/recruitment", wrap(async (req, res) => {
  need(A.has(req, "web.manage") || A.has(req, "hr.applications"), "You don't have permission to do that.", 403);
  const open = !!(req.body || {}).open;
  const version = await CFG.save(req, { "recruitment.open": open }, "recruitment", str((req.body || {}).reason, 300) || (open ? "Recruitment opened from the website manager" : "Recruitment closed from the website manager"));
  if (version) await autoActivity("recruitment", open ? "PHMC recruitment is now open. Apply on the Recruitment page." : "PHMC recruitment has closed for now.", "/ems/join");
  ping("content");
  res.json({ success: true, open, version });
}));

/* ======================= manager: medical team ======================= */
router.get("/web/team", can("web.manage"), wrap(async (req, res) => {
  const [users, profiles, ranks] = await Promise.all([User.find({ archived: false }).select("fullName rank status avatar").lean(), PublicProfile.find().lean(), Rank.find().lean()]);
  const P = Object.fromEntries(profiles.map((p) => [String(p.user), p])), R = Object.fromEntries(ranks.map((r) => [String(r._id), r]));
  const site = await published(), rankOk = (id) => !site.directory.ranks.length || site.directory.ranks.includes(String(id));
  res.json({ success: true, listAll: site.directory.listAll, items: users.map((u) => { const p = P[String(u._id)] || {}; return { id: String(u._id), name: u.fullName, rank: R[String(u.rank)] ? R[String(u.rank)].name : "", order: R[String(u.rank)] ? R[String(u.rank)].order : 999, status: u.status, hasPhoto: !!u.avatar, listed: shown(site, P[String(u._id)] || { listed: false }), rankShown: rankOk(u.rank), featured: !!p.featured, hidePhoto: !!p.hidePhoto, bio: p.bio || "", specialization: p.specialization || "", pending: p.pending && p.pending.at ? p.pending : null }; }).sort((a, b) => !!b.pending - !!a.pending || a.order - b.order) });
}));
router.put("/web/team/:id", can("web.manage"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such member.", 404);
  const u = await User.findById(req.params.id).select("fullName").lean(); need(u, "No such member.", 404);
  const b = req.body || {}, set = {};
  for (const k of ["listed", "featured", "hidePhoto"]) if (b[k] !== undefined) set[k] = !!b[k];
  if (b.listed !== undefined) set.hidden = !b.listed;
  if (b.bio !== undefined) set.bio = str(b.bio, 600);
  if (b.specialization !== undefined) set.specialization = str(b.specialization, 80);
  if (set.listed) { set.approvedByName = req.ems.user.fullName; set.approvedAt = new Date(); }
  const before = await PublicProfile.findOne({ user: u._id }).lean();
  await PublicProfile.updateOne({ user: u._id }, { $set: set }, { upsert: true });
  await A.audit(req, "web.team", { type: "user", id: u._id, label: u.fullName }, before ? { listed: before.listed, bio: before.bio } : null, set);
  ping("content");
  res.json({ success: true });
}));
router.post("/web/team/:id/:act(approve|reject)", can("web.manage"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such member.", 404);
  const p = await PublicProfile.findOne({ user: req.params.id }); need(p && p.pending && p.pending.at, "Nothing waiting for this member.", 409);
  const u = await User.findById(p.user).select("fullName").lean();
  if (req.params.act === "approve") { p.bio = p.pending.bio; p.specialization = p.pending.specialization || ""; if (p.pending.wantListed !== undefined) { p.listed = !!p.pending.wantListed; p.hidden = !p.pending.wantListed; } p.approvedByName = req.ems.user.fullName; p.approvedAt = new Date(); }
  const note = str((req.body || {}).note, 300); if (req.params.act === "reject") need(note.length >= 3, "Say why (they will see it).");
  p.pending = undefined; await p.save();
  await A.audit(req, "web.profile." + req.params.act, { type: "user", id: p.user, label: u ? u.fullName : "" }, null, { bio: p.bio }, note);
  safe(notify(p.user, { kind: "form", title: req.params.act === "approve" ? "Your public profile change was approved" : "Your public profile change wasn't approved", body: note, link: "/ems/my-profile" }));
  ping("content");
  res.json({ success: true });
}));

/* ======================= manager: newsroom ======================= */
const slugify = (t) => String(t).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "article";
const artView = (a) => ({ id: String(a._id), ...newsCard(a, true), status: a.status, publishAt: iso(a.publishAt), scheduled: a.status === "Published" && a.publishAt > new Date(), coverId: a.cover ? String(a.cover) : null, authorName: a.authorName, updatedByName: a.updatedByName || "", publishedByName: a.publishedByName || "", updatedAt: iso(a.updatedAt) });
router.get("/web/news", can("web.news"), wrap(async (req, res) => {
  const q = ["Draft", "Pending", "Published", "Archived"].includes(req.query.status) ? { status: req.query.status } : {};
  res.json({ success: true, items: (await Article.find(q).sort({ updatedAt: -1 }).limit(200).lean()).map(artView), categories: NEWS_CATS, canPublish: A.has(req, "web.publish") });
}));
router.get("/web/news/:id", can("web.news"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such article.", 404);
  const a = await Article.findById(req.params.id).lean(); need(a, "No such article.", 404);
  res.json({ success: true, article: artView(a), categories: NEWS_CATS, canPublish: A.has(req, "web.publish") });
}));
async function artFields(b, a) {
  if (b.title !== undefined || !a.title) { a.title = str(b.title, 140); need(a.title.length >= 4, "Give the article a title."); }
  if (b.category !== undefined) { need(NEWS_CATS.includes(b.category), "Pick a category."); a.category = b.category; }
  if (b.summary !== undefined) a.summary = str(b.summary, 300);
  if (b.body !== undefined) a.body = str(b.body, 20000);
  if (b.cover !== undefined) { if (b.cover) need(OID.test(String(b.cover)) && (await isWebImage(b.cover)), "Upload the cover picture first."); a.cover = b.cover || null; }
  if (b.featured !== undefined) a.featured = !!b.featured;
}
router.post("/web/news", can("web.news"), wrap(async (req, res) => {
  const a = new Article({ author: req.ems.user._id, authorName: req.ems.user.fullName, slug: "x" });
  await artFields(req.body || {}, a);
  let slug = slugify(a.title), n = 1; while (await Article.exists({ slug })) slug = slugify(a.title).slice(0, 55) + "-" + ++n;
  a.slug = slug; await a.save();
  await A.audit(req, "web.news.create", { type: "article", id: a._id, label: a.title });
  res.status(201).json({ success: true, article: artView(a.toObject()) });
}));
router.put("/web/news/:id", can("web.news"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such article.", 404);
  const a = await Article.findById(req.params.id); need(a, "No such article.", 404);
  const b = req.body || {}, publisher = A.has(req, "web.publish"), was = a.status;
  need(publisher || a.status === "Draft" || a.status === "Pending", "Only someone who can publish may change a published or archived article.", 403);
  await artFields(b, a); a.updatedByName = req.ems.user.fullName;
  if (b.status !== undefined && b.status !== a.status) {
    const to = String(b.status);
    if (to === "Pending") need(a.status === "Draft", "Only drafts go for approval.", 409);
    else if (to === "Published") { need(publisher, "Ask someone who can publish (web.publish) to approve it.", 403); a.publishedByName = req.ems.user.fullName; }
    else if (to === "Draft" || to === "Archived") need(publisher || was !== "Published", "Only someone who can publish may unpublish.", 403);
    else throw new A.Nope("Unknown status.", 400);
    a.status = to;
  }
  if (b.publishAt !== undefined) { const d = b.publishAt ? new Date(b.publishAt) : null; need(!d || !isNaN(d), "Pick a date and time."); need(publisher || a.status !== "Published", "Ask a publisher to schedule it.", 403); a.publishAt = d; }
  if (a.status === "Published" && !a.publishAt) a.publishAt = new Date();
  await a.save();
  await A.audit(req, "web.news." + (was !== a.status ? a.status.toLowerCase() : "update"), { type: "article", id: a._id, label: a.title }, { status: was }, { status: a.status, publishAt: a.publishAt });
  if (was !== "Published" && a.status === "Published" && a.publishAt <= new Date()) await autoActivity("news", `New from PHMC: ${a.title}`, "/ems/news/" + a.slug, 0, a.summary);
  if (a.status === "Pending" && was !== "Pending") safe(holders("web.publish").then((ids) => notify(ids.filter((id) => String(id) !== String(req.ems.user._id)), { kind: "form", title: "News article to approve", body: a.title, link: "/ems/admin/website/news/" + a._id })));
  ping("content");
  res.json({ success: true, article: artView(a.toObject()) });
}));
router.delete("/web/news/:id", can("web.news"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such article.", 404);
  const a = await Article.findById(req.params.id); need(a, "No such article.", 404);
  need(a.status === "Draft" || a.status === "Archived", "Archive it first.", 409);
  need(A.has(req, "web.publish") || String(a.author) === String(req.ems.user._id), "Only its writer or a publisher can delete it.", 403);
  await Article.deleteOne({ _id: a._id });
  await A.audit(req, "web.news.delete", { type: "article", id: a._id, label: a.title }, { title: a.title, status: a.status }, null);
  res.json({ success: true });
}));

/* ======================= manager: bulletin board ======================= */
const noticeAdmin = (n) => ({ ...noticeCard(n), status: n.status, visibility: n.visibility, imageId: n.image ? String(n.image) : null, publishAt: iso(n.publishAt), updatedByName: n.updatedByName || "", expired: !!(n.expiresAt && n.expiresAt <= new Date()) });
router.get("/web/notices", can("web.bulletin"), wrap(async (req, res) => {
  const q = ["Draft", "Published", "Archived"].includes(req.query.status) ? { status: req.query.status } : { status: { $ne: "Archived" } };
  res.json({ success: true, items: sortNotices(await Notice.find(q).limit(300).lean()).map(noticeAdmin), categories: NOTICE_CATS });
}));
async function noticeFields(b, n) {
  if (b.title !== undefined || !n.title) { n.title = str(b.title, 140); need(n.title.length >= 3, "Give the notice a heading."); }
  if (b.body !== undefined) n.body = str(b.body, 4000);
  if (b.category !== undefined) { need(NOTICE_CATS.includes(b.category), "Pick a category."); n.category = b.category; }
  if (b.priority !== undefined) { need(["Normal", "Important", "Urgent"].includes(b.priority), "Pick a priority."); n.priority = b.priority; }
  if (b.visibility !== undefined) { need(["public", "staff"].includes(b.visibility), "Public or staff only."); n.visibility = b.visibility; }
  if (b.link !== undefined) { const l = b.link ? HREF(b.link) : ""; need(l !== null, "The link must be a page here (/ems/…) or an https:// address."); n.link = l; }
  if (b.image !== undefined) { if (b.image) need(OID.test(String(b.image)) && (await isWebImage(b.image)), "Upload the picture first."); n.image = b.image || null; }
  for (const k of ["pinned", "featured"]) if (b[k] !== undefined) n[k] = !!b[k];
  for (const k of ["publishAt", "expiresAt"]) if (b[k] !== undefined) { const d = b[k] ? new Date(b[k]) : null; need(!d || !isNaN(d), "Pick a date and time."); n[k] = d; }
  if (n.publishAt && n.expiresAt) need(n.expiresAt > n.publishAt, "It has to expire after it's published.");
  if (b.status !== undefined) { need(["Draft", "Published", "Archived"].includes(b.status), "Unknown status."); n.status = b.status; }
}
router.post("/web/notices", can("web.bulletin"), wrap(async (req, res) => {
  const n = new Notice({ author: req.ems.user._id, authorName: req.ems.user.fullName });
  await noticeFields(req.body || {}, n); await n.save();
  await A.audit(req, "web.notice.create", { type: "notice", id: n._id, label: n.title }, null, { status: n.status, visibility: n.visibility });
  if (n.status === "Published" && n.visibility === "public" && n.priority !== "Normal") await autoActivity("notice", `${n.priority} notice: ${n.title}`, "/ems/bulletin", 0, n.body);
  ping("content");
  res.status(201).json({ success: true, notice: noticeAdmin(n.toObject()) });
}));
router.put("/web/notices/:id", can("web.bulletin"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "No such notice.", 404);
  const n = await Notice.findById(req.params.id); need(n, "No such notice.", 404);
  const was = n.status; await noticeFields(req.body || {}, n); n.updatedByName = req.ems.user.fullName; await n.save();
  await A.audit(req, "web.notice.update", { type: "notice", id: n._id, label: n.title }, { status: was }, { status: n.status });
  if (was !== "Published" && n.status === "Published" && n.visibility === "public" && n.priority !== "Normal") await autoActivity("notice", `${n.priority} notice: ${n.title}`, "/ems/bulletin", 0, n.body);
  ping("content");
  res.json({ success: true, notice: noticeAdmin(n.toObject()) });
}));

/* ======================= manager: activity feed, enquiries ======================= */
router.get("/web/activity", can("web.manage"), wrap(async (req, res) => {
  res.json({ success: true, items: (await Activity.find().sort({ at: -1 }).limit(100).lean()).map((a) => ({ id: String(a._id), kind: a.kind, text: a.text, link: a.link, status: a.status, source: a.source, at: iso(a.at), byName: a.byName || "" })) });
}));
router.post("/web/activity", can("web.manage"), wrap(async (req, res) => {
  const b = req.body || {}, text = str(b.text, 240); need(text.length >= 5, "Write the activity line.");
  const link = b.link ? HREF(b.link) : ""; need(link !== null, "The link must be a page here (/ems/…) or an https:// address.");
  const a = await Activity.create({ kind: "update", text, link, status: "Approved", source: "manual", byName: req.ems.user.fullName });
  await A.audit(req, "web.activity", { type: "activity", id: a._id, label: text });
  ping("content");
  res.status(201).json({ success: true });
}));
router.put("/web/activity/:id", can("web.manage"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "Not found.", 404);
  const st = String((req.body || {}).status || ""); need(["Approved", "Hidden"].includes(st), "Approve or hide.");
  const a = await Activity.findByIdAndUpdate(req.params.id, { $set: { status: st, byName: req.ems.user.fullName } }, { new: true }); need(a, "Not found.", 404);
  await A.audit(req, "web.activity." + st.toLowerCase(), { type: "activity", id: a._id, label: a.text });
  ping("content");
  res.json({ success: true });
}));
router.get("/web/enquiries", can("web.manage"), wrap(async (req, res) => {
  const q = ["New", "Handled", "Spam"].includes(req.query.status) ? { status: req.query.status } : { status: "New" };
  res.json({ success: true, items: (await Enquiry.find(q).sort({ createdAt: -1 }).limit(200).lean()).map((e) => ({ id: String(e._id), kind: e.kind, name: e.name, contact: e.contact, message: e.message, about: e.about, status: e.status, at: iso(e.createdAt), handledByName: e.handledByName || "", note: e.note })) });
}));
router.put("/web/enquiries/:id", can("web.manage"), wrap(async (req, res) => {
  need(OID.test(req.params.id), "Not found.", 404);
  const st = String((req.body || {}).status || ""); need(["New", "Handled", "Spam"].includes(st), "Unknown status.");
  const e = await Enquiry.findByIdAndUpdate(req.params.id, { $set: { status: st, note: str((req.body || {}).note, 500), handledByName: req.ems.user.fullName, handledAt: new Date() } }, { new: true }); need(e, "Not found.", 404);
  res.json({ success: true });
}));

/* ======================= timers: expiring notices, scheduled news ======================= */
let lastDue = Date.now();
async function housekeeping() {
  const site = await published(), days = site.bulletin.archiveAfterDays;
  const r = await Notice.updateMany({ status: "Published", expiresAt: { $ne: null, $lte: new Date(Date.now() - days * 864e5) } }, { $set: { status: "Archived", updatedByName: "Automatic (expired)" } });
  const now = Date.now(), due = await Article.find({ status: "Published", publishAt: { $gt: new Date(lastDue), $lte: new Date(now) } }).lean();
  lastDue = now;
  for (const a of due) await autoActivity("news", `New from PHMC: ${a.title}`, "/ems/news/" + a.slug, 0, a.summary);
  if (r.modifiedCount || due.length) ping("content");
}
function start() { setInterval(() => housekeeping().catch((e) => console.error("EMS website:", e.message)), 60e3).unref(); }

module.exports = router;
module.exports.pub = pub;
module.exports.autoActivity = autoActivity;
module.exports.housekeeping = housekeeping;
module.exports.start = start;
module.exports.siteOf = siteOf;
