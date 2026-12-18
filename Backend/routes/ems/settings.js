// EMS settings that are safe in the database: hospital identity, colours, timezone, ID prefix and security limits.
// (Logos come in Phase 7; integration secrets are never stored here.)
const express = require("express");
const router = express.Router();
const { Setting } = require("../../models/ems/core");
const A = require("../../lib/ems/auth");
const V = require("./views");
const { need, wrap, str } = A;

const zoneOk = (z) => { try { new Intl.DateTimeFormat("en", { timeZone: z }); return true; } catch { return false; } };
router.get("/settings", wrap(async (req, res) => {
  const s = await A.settings(true);
  res.json({ success: true, hospital: V.publicSettings(s), idPrefix: s.idPrefix, security: A.has(req, "sys.security") ? s.security : undefined, duty: s.duty || { maxHours: 12 } });
}));
router.put("/settings", wrap(async (req, res) => {
  const b = req.body || {}, s = await Setting.findById("main"), set = {};
  if (b.hospital) {
    need(A.has(req, "sys.branding"), "You don't have permission to change the hospital's identity.", 403);
    for (const [k, max, min] of [["name", 80, 2], ["short", 10, 2], ["department", 80, 2], ["description", 600, 0], ["location", 120, 0], ["contact", 200, 0]])
      if (b.hospital[k] !== undefined) { const v = str(b.hospital[k], max); need(v.length >= min, `The hospital ${k} is too short.`); set["hospital." + k] = k === "short" ? v.toUpperCase() : v; }
  }
  if (b.colors) {
    need(A.has(req, "sys.branding"), "You don't have permission to change branding.", 403);
    for (const k of ["primary", "secondary", "accent"]) if (b.colors[k] !== undefined) { need(/^#[0-9a-f]{6}$/i.test(b.colors[k]), "Colours are written like #2563eb."); set["branding." + k] = b.colors[k].toLowerCase(); }
  }
  if (b.timezone !== undefined || b.idPrefix !== undefined) {
    need(A.has(req, "sys.settings"), "You don't have permission to change system settings.", 403);
    if (b.timezone !== undefined) { need(zoneOk(b.timezone), "That isn't a timezone name (for example Asia/Kolkata)."); set.timezone = b.timezone; }
    if (b.idPrefix !== undefined) { const p = str(b.idPrefix, 8).toUpperCase(); need(/^[A-Z0-9]{2,8}$/.test(p), "ID prefix: 2–8 letters or numbers. Existing EMS IDs don't change."); set.idPrefix = p; }
  }
  if (b.security) {
    need(A.has(req, "sys.security"), "You don't have permission to change security settings.", 403);
    for (const [k, lo, hi] of [["sessionHours", 1, 72], ["maxSessionDays", 1, 30], ["lockAfter", 3, 20], ["lockMinutes", 1, 1440]])
      if (b.security[k] !== undefined) { const n = Number(b.security[k]); need(Number.isInteger(n) && n >= lo && n <= hi, `${k}: ${lo} to ${hi}.`); set["security." + k] = n; }
    if (b.security.twoFactor !== undefined) {
      need(["optional", "admins", "all"].includes(b.security.twoFactor), "Two-factor: optional, admins or all.");
      if (b.security.twoFactor !== "optional") need(req.ems.user.totp && req.ems.user.totp.enabled, "Turn on two-factor sign-in for yourself first, so you can't lock yourself out.", 409);
      set["security.twoFactor"] = b.security.twoFactor;
    }
  }
  if (b.duty) {
    need(A.has(req, "duty.config"), "You don't have permission to change duty settings.", 403);
    if (b.duty.maxHours !== undefined) { const n = Number(b.duty.maxHours); need(Number.isInteger(n) && n >= 2 && n <= 24, "Longest duty session: 2 to 24 hours."); set["duty.maxHours"] = n; }
  }
  need(Object.keys(set).length, "Nothing to change.");
  const before = s.toObject();
  const area = Object.keys(set).some((k) => k.startsWith("branding") || k.startsWith("hospital")) ? "branding" : set["duty.maxHours"] ? "duty" : Object.keys(set).some((k) => k.startsWith("security")) ? "security" : "system";
  await require("../../lib/ems/config").save(req, set, area);
  const after = await A.settings(true);
  const pick = (o) => Object.fromEntries(Object.keys(set).map((k) => [k, k.split(".").reduce((x, p) => (x ? x[p] : undefined), o)]));
  await A.audit(req, set["branding.primary"] || set["hospital.name"] || Object.keys(set).some((k) => k.startsWith("branding") || k.startsWith("hospital")) ? "settings.branding" : set["duty.maxHours"] ? "settings.duty" : "settings.system", { type: "settings", id: "main", label: "EMS settings" }, pick(before), pick(after));
  res.json({ success: true, hospital: V.publicSettings(after) });
}));
module.exports = router;
