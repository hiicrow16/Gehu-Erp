// EMS Google Sheets / Google Drive settings, manual and automatic exports, and the Director's backup download.
// Automatic runs (daily Sheets export, weekly Drive backup) happen from an hourly sweep while the backend is awake;
// on Render's free plan a run that falls due while it sleeps happens on the next wake-up.
const express = require("express");
const router = express.Router();
const { Setting } = require("../../models/ems/core");
const A = require("../../lib/ems/auth");
const G = require("../../lib/ems/google");
const B = require("../../lib/ems/backup");
const { need, wrap, str } = A;

const stamp = () => new Date().toISOString().slice(0, 16).replace("T", " ").replace(":", "");
async function exportSheets(req) { return G.writeTabs(await B.sheetTabs(), req); }
async function backupDrive(req) { return G.upload(`EMS Command backup ${stamp()} UTC.json`, "application/json", await B.snapshot(), req); }

let busy = false;
async function sweep() {
  if (busy || !G.key()) return; busy = true;
  try {
    const s = await G.status(), now = Date.now(), age = (x) => (x && x.at ? now - new Date(x.at) : Infinity);
    if (s.sheets.enabled && s.sheets.daily && s.sheets.state === "connected" && age(s.sheets.lastSync) > 23 * 3600e3) await exportSheets();
    if (s.drive.enabled && s.drive.weekly && s.drive.state === "connected" && age(s.drive.lastSync) > 6.9 * 864e5) await backupDrive();
  } catch (e) { console.error("EMS Google sweep:", e.message); }
  finally { busy = false; }
}
setInterval(sweep, 3600e3).unref();
setTimeout(sweep, 90e3).unref(); // soon after a wake-up too

const anyGoogle = (req) => A.has(req, "int.google") || A.has(req, "int.drive");
router.get("/integrations/google", wrap(async (req, res) => {
  need(anyGoogle(req), "You don't have permission to manage Google.", 403);
  res.json({ success: true, google: await G.status(), can: { sheets: A.has(req, "int.google"), drive: A.has(req, "int.drive") } });
}));
router.put("/integrations/google", wrap(async (req, res) => {
  const b = req.body || {}, set = {}, before = await G.status();
  const id = (v, label) => {
    let s = str(v, 300);
    const m = s.match(/\/(?:spreadsheets\/d|folders)\/([A-Za-z0-9_-]+)/); if (m) s = m[1]; // a pasted link works too
    need(!s || G.ID.test(s), `${label}: paste the link or the ID from the address bar.`); return s;
  };
  if (b.spreadsheetId !== undefined || b.sheetsEnabled !== undefined || b.sheetsDaily !== undefined) need(A.has(req, "int.google"), "You don't have permission to manage Google Sheets.", 403);
  if (b.folderId !== undefined || b.driveEnabled !== undefined || b.driveWeekly !== undefined) need(A.has(req, "int.drive"), "You don't have permission to manage Google Drive.", 403);
  if (b.spreadsheetId !== undefined) { set["google.spreadsheetId"] = id(b.spreadsheetId, "Spreadsheet"); set["google.sheetCheck"] = null; }
  if (b.folderId !== undefined) { set["google.folderId"] = id(b.folderId, "Folder"); set["google.driveCheck"] = null; }
  if (b.sheetsDaily !== undefined) set["google.sheetsDaily"] = !!b.sheetsDaily;
  if (b.driveWeekly !== undefined) set["google.driveWeekly"] = !!b.driveWeekly;
  const ready = (which) => { need(G.key(), "Add GOOGLE_SERVICE_ACCOUNT_JSON on the server first. Until then Google stays off.", 409); need(before[which].state === "connected" && set[which === "sheets" ? "google.sheetCheck" : "google.driveCheck"] === undefined, "Run a successful check first, so we know Google answers.", 409); };
  if (b.sheetsEnabled !== undefined) { if (b.sheetsEnabled) ready("sheets"); set["google.sheetsEnabled"] = !!b.sheetsEnabled; }
  if (b.driveEnabled !== undefined) { if (b.driveEnabled) ready("drive"); set["google.driveEnabled"] = !!b.driveEnabled; }
  need(Object.keys(set).length, "Nothing to change.");
  if (set["google.sheetCheck"] === null) set["google.sheetsEnabled"] = false;
  if (set["google.driveCheck"] === null) set["google.driveEnabled"] = false;
  await Setting.updateOne({ _id: "main" }, { $set: set }); A.settings.clear();
  const after = await G.status(), slim = (s) => ({ spreadsheetId: s.sheets.spreadsheetId, sheets: s.sheets.enabled, daily: s.sheets.daily, folderId: s.drive.folderId, drive: s.drive.enabled, weekly: s.drive.weekly });
  await A.audit(req, "integration.google", { type: "settings", id: "google", label: "Google" }, slim(before), slim(after));
  res.json({ success: true, google: after });
}));
const keyed = (req, res, next) => (G.key() ? next() : res.status(409).json({ success: false, message: "There's no service account key on the server yet (GOOGLE_SERVICE_ACCOUNT_JSON), so there's nothing to check." }));
router.post("/integrations/google/sheets/check", A.can("int.google"), keyed, wrap(async (req, res) => res.json({ success: true, check: await G.checkSheets(req), google: await G.status() })));
router.post("/integrations/google/drive/check", A.can("int.drive"), keyed, wrap(async (req, res) => res.json({ success: true, check: await G.checkDrive(req), google: await G.status() })));
router.post("/integrations/google/sheets/export", A.can("int.google"), keyed, wrap(async (req, res) => {
  const s = await G.status(); need(s.sheets.enabled, "Turn Google Sheets on first.", 409);
  const r = await exportSheets(req);
  await A.audit(req, "integration.sheets-export", { type: "settings", id: "google", label: "Google Sheets" }, undefined, { ok: r.ok });
  res.json({ success: true, result: r, google: await G.status() });
}));
router.post("/integrations/google/drive/backup", A.can("int.drive"), keyed, wrap(async (req, res) => {
  const s = await G.status(); need(s.drive.enabled, "Turn Google Drive on first.", 409);
  const r = await backupDrive(req);
  await A.audit(req, "integration.drive-backup", { type: "settings", id: "google", label: "Google Drive" }, undefined, { ok: r.ok });
  res.json({ success: true, result: r, google: await G.status() });
}));

// the Director downloads a full backup (no passwords, sessions or reset links)
router.get("/backup.json", A.director, wrap(async (req, res) => {
  const body = await B.snapshot();
  await A.audit(req, "system.backup", { type: "settings", id: "backup", label: "Backup download" }, undefined, { bytes: body.length });
  res.set({ "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="ems-command-backup-${stamp().replace(" ", "-")}.json"`, "Cache-Control": "no-store" });
  res.send(body);
}));

module.exports = router;
module.exports.sweep = sweep;
