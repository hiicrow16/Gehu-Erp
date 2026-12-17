// PHMC Control Centre: one overview of modules, integrations and recent settings changes; the module manager;
// settings history with compare and restore; the HR rules that used to be fixed in code.
const express = require("express");
const router = express.Router();
const A = require("../../lib/ems/auth");
const CFG = require("../../lib/ems/config");
const { need, wrap, str } = A;

const canSee = (req) => ["sys.settings", "sys.modules", "sys.audit"].some((k) => A.has(req, k));
const seeGuard = (req, res, next) => (canSee(req) ? next() : res.status(403).json({ success: false, message: "You don't have permission to open the control centre." }));

function modulesView(s) {
  const on = CFG.modState(s);
  return CFG.MODULES.map((m) => ({ key: m.key, label: m.label, about: m.about, enabled: on[m.key], pages: m.pages, needs: (m.needs || []).map((k) => ({ key: k, label: CFG.MODULES.find((x) => x.key === k).label, enabled: on[k] })),
    neededBy: CFG.MODULES.filter((x) => (x.needs || []).includes(m.key)).map((x) => ({ key: x.key, label: x.label, enabled: on[x.key] })) }));
}

/* ---------- overview ---------- */
router.get("/control/overview", seeGuard, wrap(async (req, res) => {
  const s = await A.settings(true);
  const D = require("../../lib/ems/discord"), G = require("../../lib/ems/google"), { FiveMServer } = require("../../models/ems/fivem");
  const [dis, goo, servers, recent, total] = await Promise.all([
    D.status().catch((e) => ({ state: "error", error: e.message })), G.status().catch((e) => ({ error: e.message })),
    FiveMServer.find().select("key name active framework lastHeartbeat stale playerCount").lean(),
    CFG.ConfigVersion.find().sort({ version: -1 }).limit(8).lean(), CFG.ConfigVersion.countDocuments(),
  ]);
  let bot = null; try { bot = require("../../lib/ems/discordBot").status(); } catch {}
  const mongoose = require("mongoose");
  res.json({
    success: true,
    modules: modulesView(s),
    health: {
      api: { ok: true, uptime: Math.round(process.uptime()), version: process.env.RENDER_GIT_COMMIT ? process.env.RENDER_GIT_COMMIT.slice(0, 7) : "" },
      database: { ok: mongoose.connection.readyState === 1 },
      discord: { tokenSet: !!process.env.DISCORD_BOT_TOKEN, enabled: !!(s.discord && s.discord.enabled), state: dis.state || "", bot: bot ? bot.status : "", servers: (dis.servers || []).length },
      fivem: { servers: servers.map((x) => ({ key: x.key, name: x.name, active: x.active !== false, framework: x.framework || "", lastHeartbeat: x.lastHeartbeat, stale: !!x.stale, players: x.playerCount || 0 })), requireFiveM: !!(s.fivem && s.fivem.requireFiveM) },
      google: { keySet: !!goo.keySet, sheets: goo.sheets ? goo.sheets.state : "", drive: goo.drive ? goo.drive.state : "" },
    },
    // what an admin can change here vs what needs the server or a deploy (so nothing pretends otherwise)
    codeLevel: [
      { what: "Discord bot token", where: "DISCORD_BOT_TOKEN on the server (Render → Environment). Saving restarts the backend." },
      { what: "Google service account key", where: "GOOGLE_SERVICE_ACCOUNT_JSON on the server (Render → Environment)." },
      { what: "FiveM API address, server ID, secret convar, which in-game commands exist", where: "config.lua in the phmc_ems_bridge resource; restart the resource. Jobs, heartbeat, stale timeout and duty mode come from this website." },
      { what: "New modules or integrations (dispatch, MDT, inventory, form builder…)", where: "Need new code and a deploy. They are listed as Not started in docs/ems-audit.md." },
    ],
    recent: await Promise.all(recent.map((v) => CFG.view(v))), versions: total,
  });
}));

/* ---------- modules ---------- */
router.get("/modules", seeGuard, wrap(async (req, res) => res.json({ success: true, modules: modulesView(await A.settings(true)) })));
router.put("/modules/:key", A.can("sys.modules"), wrap(async (req, res) => {
  const m = CFG.MODULES.find((x) => x.key === req.params.key); need(m, "No such module.", 404);
  const on = !!(req.body || {}).enabled, s = await A.settings(true), state = CFG.modState(s);
  need(state[m.key] !== on, `${m.label} is already ${on ? "on" : "off"}.`, 409);
  if (on) { const miss = (m.needs || []).filter((k) => !state[k]); need(!miss.length, `${m.label} needs ${miss.map((k) => CFG.MODULES.find((x) => x.key === k).label).join(", ")} switched on first.`, 409); }
  else { const users = CFG.MODULES.filter((x) => (x.needs || []).includes(m.key) && state[x.key]); need(!users.length, `${users.map((x) => x.label).join(", ")} use${users.length === 1 ? "s" : ""} ${m.label}. Switch ${users.length === 1 ? "it" : "them"} off first.`, 409); }
  const version = await CFG.save(req, { ["modules." + m.key]: on }, "modules", str((req.body || {}).reason, 300));
  await A.audit(req, on ? "module.enable" : "module.disable", { type: "module", id: m.key, label: m.label }, { enabled: !on }, { enabled: on }, str((req.body || {}).reason, 300));
  res.json({ success: true, version, modules: modulesView(await A.settings(true)), message: `${m.label} is ${on ? "on" : "off"}. ${on ? "" : "Its records are kept and come back when you switch it on."}`.trim() });
}));

/* ---------- settings history ---------- */
router.get("/config/history", seeGuard, wrap(async (req, res) => {
  const q = {}; if (req.query.area) q.area = str(req.query.area, 20);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1), per = 30;
  const [list, total] = await Promise.all([CFG.ConfigVersion.find(q).sort({ version: -1 }).skip((page - 1) * per).limit(per).lean(), CFG.ConfigVersion.countDocuments(q)]);
  res.json({ success: true, items: await Promise.all(list.map((v) => CFG.view(v))), total, page, pages: Math.max(1, Math.ceil(total / per)), areas: Object.keys(CFG.AREA_PERM) });
}));
router.get("/config/history/:version", seeGuard, wrap(async (req, res) => {
  const v = await CFG.ConfigVersion.findOne({ version: Number(req.params.version) }).lean(); need(v, "No such settings version.", 404);
  const later = await CFG.ConfigVersion.find({ version: { $gt: v.version }, keys: { $in: v.keys } }).select("version keys").lean();
  const perm = CFG.AREA_PERM[v.area];
  res.json({ success: true, version: await CFG.view(v, true), changedLater: later.map((x) => ({ version: x.version, keys: x.keys.filter((k) => v.keys.includes(k)) })), canRestore: !perm || A.has(req, perm) });
}));
router.post("/config/history/:version/restore", seeGuard, wrap(async (req, res) => {
  const reason = str((req.body || {}).reason, 300); need(reason.length >= 3, "Say why you're restoring (it's kept in the history).");
  const n = await CFG.restore(req, req.params.version, reason);
  res.json({ success: true, version: n, message: `Restored. Saved as version ${n}.` });
}));

/* ---------- HR rules ---------- */
router.get("/hr/rules", wrap(async (req, res) => res.json({ success: true, rules: CFG.hrRules(await A.settings()), defaults: CFG.HR_DEFAULTS, canEdit: A.has(req, "sys.settings") })));
router.put("/hr/rules", A.can("sys.settings"), wrap(async (req, res) => {
  const b = req.body || {}, set = {};
  if (b.appealDays !== undefined) { const n = Number(b.appealDays); need(Number.isInteger(n) && n >= 1 && n <= 90, "Appeal window: 1 to 90 days."); set["hr.appealDays"] = n; }
  if (b.strikeGuide !== undefined) {
    const g = b.strikeGuide || {}, out = {};
    for (const k of ["1", "2", "3"]) { const t = str(g[k], 200); need(t.length >= 3, `Write what ${k} strike${k === "1" ? "" : "s"} usually mean${k === "1" ? "s" : ""}.`); out[k] = t; }
    set["hr.strikeGuide"] = out;
  }
  if (b.strikeSection !== undefined) { const t = str(b.strikeSection, 12); need(/^§?\d{1,3}$/.test(t), "SOP section is written like §23."); set["hr.strikeSection"] = t.startsWith("§") ? t : "§" + t; }
  for (const [k, lo, hi, max] of [["scorecard", 2, 12, 120], ["specialisations", 1, 30, 40]]) if (b[k] !== undefined) {
    const items = [...new Set((Array.isArray(b[k]) ? b[k] : []).map((x) => str(x, max)).filter(Boolean))];
    need(items.length >= lo && items.length <= hi, `${k === "scorecard" ? "Promotion scorecard" : "Specialisations"}: ${lo} to ${hi} items.`);
    set["hr." + k] = items;
  }
  need(Object.keys(set).length, "Nothing to change.");
  const before = CFG.hrRules(await A.settings());
  const version = await CFG.save(req, set, "hr", str(b.reason, 300));
  const after = CFG.hrRules(await A.settings(true));
  await A.audit(req, "settings.hr", { type: "settings", id: "hr", label: "HR rules" }, before, after);
  res.json({ success: true, version, rules: after, message: "Saved. New records use these; existing records keep what they were given." });
}));

module.exports = router;
