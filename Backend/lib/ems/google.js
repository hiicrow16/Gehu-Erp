// Google Sheets and Google Drive for EMS Command, through Google's REST APIs with a service account (no googleapis
// dependency: the token request is a JWT signed with Node's own crypto). It does nothing until the server has:
//   GOOGLE_SERVICE_ACCOUNT_JSON   the service account's JSON key (the whole file, or the same text base64-encoded). Server only.
// The spreadsheet and the Drive folder are shared with the service account's email (shown on the Google page) and
// their IDs are set in EMS Command. Exports are one-way (EMS → Google): EMS Command never reads anything back.
// Only Google's own answers make a page say "connected"; the key is never shown, logged or audited.
const crypto = require("crypto");
const { Setting } = require("../../models/ems/core");
const { SyncLog } = require("../../models/ems/comms");
const A = require("./auth");

const TEST_BASE = () => (process.env.GOOGLE_API_BASE || "").replace(/\/$/, ""); // tests point this at a local stand-in
const URLS = () => { const b = TEST_BASE(); return b ? { token: b + "/token", sheets: b + "/sheets/v4", drive: b + "/drive/v3", upload: b + "/upload/drive/v3" } : { token: "https://oauth2.googleapis.com/token", sheets: "https://sheets.googleapis.com/v4", drive: "https://www.googleapis.com/drive/v3", upload: "https://www.googleapis.com/upload/drive/v3" }; };
const SCOPES = "https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file";
const ID = /^[A-Za-z0-9_-]{10,100}$/;

let keyCache = null;
function key() { // { email, pem } or null; a broken key is reported, never printed
  const raw = String(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || "").trim();
  if (!raw) return null;
  if (keyCache && keyCache.raw === raw) return keyCache.value;
  let value;
  try {
    const j = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
    if (!j.client_email || !j.private_key) throw new Error();
    crypto.createPrivateKey(j.private_key);
    value = { email: j.client_email, pem: j.private_key };
  } catch { value = { broken: true }; }
  keyCache = { raw, value };
  return value;
}
class GoogleError extends Error { constructor(msg, status) { super(msg); this.status = status; } }
let tok = { value: "", until: 0, email: "" };
async function token() {
  const k = key();
  if (!k) throw new GoogleError("No service account key on the server (GOOGLE_SERVICE_ACCOUNT_JSON).", 0);
  if (k.broken) throw new GoogleError("GOOGLE_SERVICE_ACCOUNT_JSON isn't a valid service account key file.", 0);
  if (tok.value && tok.email === k.email && tok.until > Date.now() + 60e3) return tok.value;
  const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url"), now = Math.floor(Date.now() / 1000);
  const unsigned = b64({ alg: "RS256", typ: "JWT" }) + "." + b64({ iss: k.email, scope: SCOPES, aud: URLS().token.startsWith("https://oauth2") ? "https://oauth2.googleapis.com/token" : URLS().token, iat: now, exp: now + 3600 });
  const jwt = unsigned + "." + crypto.sign("RSA-SHA256", Buffer.from(unsigned), k.pem).toString("base64url");
  const j = await fetchJson(URLS().token, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }).toString() }, true);
  tok = { value: j.access_token, until: Date.now() + (j.expires_in || 3600) * 1000, email: k.email };
  return tok.value;
}
async function fetchJson(url, opts, isToken) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
  let r;
  try { r = await fetch(url, { ...opts, signal: ctl.signal }); }
  catch (e) { throw new GoogleError(e.name === "AbortError" ? "Google didn't answer in 15 seconds." : "Couldn't reach Google.", 0); }
  finally { clearTimeout(t); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = (j.error && (j.error.message || j.error_description || j.error)) || "";
    throw new GoogleError(isToken ? `Google refused the service account key (${r.status}). Make a new key in Google Cloud and update GOOGLE_SERVICE_ACCOUNT_JSON.`
      : r.status === 403 ? `Google said no (403). Share it with the service account email as an Editor${/has not been used|disabled/i.test(m) ? ", and turn on the API in Google Cloud" : ""}.`
      : r.status === 404 ? "Google couldn't find that spreadsheet or folder (404). Check the ID, and that it's shared with the service account email."
      : `Google answered ${r.status}${m ? ": " + String(m).slice(0, 140) : ""}.`, r.status);
  }
  return j;
}
async function api(method, url, body) {
  const t = await token();
  return fetchJson(url, { method, headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
}
const cfg = async () => (await A.settings()).google || {};
const log = (service, action, ok, detail, req) => SyncLog.create({ service, action, ok, detail: String(detail || "").slice(0, 500), by: req && req.ems ? req.ems.user._id : null, byName: req && req.ems ? req.ems.user.fullName : "System" }).catch(() => {});
const save = async (set) => { await Setting.updateOne({ _id: "main" }, { $set: set }); A.settings.clear(); };

async function status() {
  const c = await cfg(), k = key(), state = (chk) => (!k ? "pending" : k.broken ? "error" : !chk || !chk.at ? "unchecked" : chk.ok ? "connected" : "error");
  const view = (chk) => (chk && chk.at ? { ok: !!chk.ok, at: chk.at, name: chk.name || "", error: chk.error || "" } : null);
  return {
    keySet: !!k, keyValid: !!k && !k.broken, serviceEmail: k && !k.broken ? k.email : "",
    sheets: { state: state(c.sheetCheck), spreadsheetId: c.spreadsheetId || "", enabled: !!c.sheetsEnabled, daily: !!c.sheetsDaily, lastCheck: view(c.sheetCheck), lastSync: c.sheetsLastSync || null },
    drive: { state: state(c.driveCheck), folderId: c.folderId || "", enabled: !!c.driveEnabled, weekly: !!c.driveWeekly, lastCheck: view(c.driveCheck), lastSync: c.driveLastSync || null },
    brokenKey: !!(k && k.broken),
  };
}
async function checkSheets(req) {
  const c = await cfg(), out = { ok: false, at: new Date(), name: "", error: "" };
  try {
    if (!c.spreadsheetId) throw new GoogleError("Save the spreadsheet ID first.", 400);
    const j = await api("GET", `${URLS().sheets}/spreadsheets/${c.spreadsheetId}?fields=properties.title`);
    out.name = (j.properties && j.properties.title) || ""; out.ok = true;
  } catch (e) { out.error = e.message; }
  await save({ "google.sheetCheck": out });
  await log("google-sheets", "check", out.ok, out.ok ? `Spreadsheet "${out.name}"` : out.error, req);
  return out;
}
async function checkDrive(req) {
  const c = await cfg(), out = { ok: false, at: new Date(), name: "", error: "" };
  try {
    if (!c.folderId) throw new GoogleError("Save the folder ID first.", 400);
    const j = await api("GET", `${URLS().drive}/files/${c.folderId}?fields=id,name,mimeType,capabilities(canAddChildren)&supportsAllDrives=true`);
    if (j.mimeType !== "application/vnd.google-apps.folder") throw new GoogleError("That ID is a file, not a folder.", 400);
    if (j.capabilities && j.capabilities.canAddChildren === false) throw new GoogleError("The service account can see the folder but can't add files. Share it as an Editor.", 403);
    out.name = j.name || ""; out.ok = true;
  } catch (e) { out.error = e.message; }
  await save({ "google.driveCheck": out });
  await log("google-drive", "check", out.ok, out.ok ? `Folder "${out.name}"` : out.error, req);
  return out;
}

// write tabs (each { title, rows }) into the spreadsheet: missing tabs are added, each tab is cleared and rewritten
async function writeTabs(tabs, req) {
  const c = await cfg();
  try {
    if (!c.spreadsheetId) throw new GoogleError("No spreadsheet set.", 400);
    const base = `${URLS().sheets}/spreadsheets/${c.spreadsheetId}`;
    const meta = await api("GET", `${base}?fields=sheets.properties.title`);
    const have = new Set((meta.sheets || []).map((s) => s.properties.title));
    const add = tabs.filter((t) => !have.has(t.title)).map((t) => ({ addSheet: { properties: { title: t.title } } }));
    if (add.length) await api("POST", `${base}:batchUpdate`, { requests: add });
    const q = (t) => `'${t.replace(/'/g, "''")}'`;
    await api("POST", `${base}/values:batchClear`, { ranges: tabs.map((t) => q(t.title)) });
    await api("POST", `${base}/values:batchUpdate`, { valueInputOption: "RAW", data: tabs.map((t) => ({ range: q(t.title) + "!A1", values: t.rows.map((r) => r.map((v) => (v === null || v === undefined ? "" : v))) })) });
    const detail = tabs.map((t) => `${t.title} (${t.rows.length - 1})`).join(", ");
    await save({ "google.sheetsLastSync": { ok: true, at: new Date(), detail } });
    await log("google-sheets", "export", true, detail, req);
    return { ok: true, detail };
  } catch (e) {
    await save({ "google.sheetsLastSync": { ok: false, at: new Date(), detail: e.message } });
    await log("google-sheets", "export", false, e.message, req);
    return { ok: false, error: e.message };
  }
}
// upload one file into the Drive folder (multipart upload: metadata + content)
async function upload(name, mime, content, req) {
  const c = await cfg();
  try {
    if (!c.folderId) throw new GoogleError("No folder set.", 400);
    const t = await token(), boundary = "ems" + crypto.randomBytes(8).toString("hex");
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [c.folderId], mimeType: mime })}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`),
      Buffer.isBuffer(content) ? content : Buffer.from(content), Buffer.from(`\r\n--${boundary}--`),
    ]);
    const j = await fetchJson(`${URLS().upload}/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,size`, { method: "POST", headers: { Authorization: "Bearer " + t, "Content-Type": `multipart/related; boundary=${boundary}` }, body });
    const detail = `${name} (${Math.round(body.length / 1024)} KB)`;
    await save({ "google.driveLastSync": { ok: true, at: new Date(), detail, fileId: j.id || "" } });
    await log("google-drive", "upload", true, detail, req);
    return { ok: true, id: j.id, detail };
  } catch (e) {
    await save({ "google.driveLastSync": { ok: false, at: new Date(), detail: e.message } });
    await log("google-drive", "upload", false, e.message, req);
    return { ok: false, error: e.message };
  }
}

module.exports = { status, checkSheets, checkDrive, writeTabs, upload, key, ID };
