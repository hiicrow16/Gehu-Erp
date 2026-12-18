// EMS two-factor sign-in (master plan Phase 14): time-based one-time codes (RFC 6238: SHA-1, 30 seconds, 6 digits),
// which work with Google Authenticator, Microsoft Authenticator, Authy, 1Password and similar apps.
// Secrets are encrypted (AES-256-GCM). The key is EMS_TOTP_KEY when that is set on the server (best: it keeps the key
// out of the database); otherwise a random key kept in its own collection, which backups never include.
// Each secret remembers which key encrypted it, so setting EMS_TOTP_KEY later doesn't break existing setups.
const crypto = require("crypto");
const mongoose = require("mongoose");

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const b32encode = (buf) => { let bits = 0, val = 0, out = ""; for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; };
const b32decode = (s) => { const clean = String(s).toUpperCase().replace(/[^A-Z2-7]/g, ""); let bits = 0, val = 0; const out = []; for (const c of clean) { val = (val << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); };

function code(secretB32, step) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac("sha1", b32decode(secretB32)).update(msg).digest(), o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, "0");
}
const stepNow = (t = Date.now()) => Math.floor(t / 30000);
// a code from the step before, now or after counts (clocks drift); never the same step twice (no replay)
function check(secretB32, input, lastStep = -1, t = Date.now()) {
  const c = String(input || "").replace(/\s/g, ""); if (!/^\d{6}$/.test(c)) return null;
  const now = stepNow(t);
  for (const s of [now - 1, now, now + 1]) if (s > lastStep && crypto.timingSafeEqual(Buffer.from(code(secretB32, s)), Buffer.from(c))) return s;
  return null;
}
const newSecret = () => b32encode(crypto.randomBytes(20));
const uri = (secretB32, label, issuer) => `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(label)}?secret=${secretB32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

/* ---------- encryption ---------- */
const Key = mongoose.models.EmsKey || mongoose.model("EmsKey", new mongoose.Schema({ _id: String, key: String }, { collection: "emsKeys", versionKey: false }));
let dbKey = null;
async function keyFor(kid) {
  if (kid === "env") { const k = String(process.env.EMS_TOTP_KEY || ""); if (k.length < 16) throw new Error("EMS_TOTP_KEY is missing on the server, so two-factor secrets can't be read."); return crypto.createHash("sha256").update("phmc-totp:" + k).digest(); }
  if (!dbKey) { let d = await Key.findById("totp").lean(); if (!d) { try { await Key.create({ _id: "totp", key: crypto.randomBytes(32).toString("base64") }); } catch (e) { /* made by another request at the same time */ } d = await Key.findById("totp").lean(); } dbKey = Buffer.from(d.key, "base64"); }
  return dbKey;
}
const currentKid = () => (String(process.env.EMS_TOTP_KEY || "").length >= 16 ? "env" : "db");
async function seal(plain) {
  const kid = currentKid(), key = await keyFor(kid), iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [kid, iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
}
async function open(sealed) {
  const [kid, iv, tag, enc] = String(sealed).split(".");
  const d = crypto.createDecipheriv("aes-256-gcm", await keyFor(kid), Buffer.from(iv, "base64")); d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]).toString("utf8");
}
// ten one-time recovery codes, shown once; only their hashes are kept
const recoveryCodes = () => Array.from({ length: 10 }, () => { const s = b32encode(crypto.randomBytes(6)).slice(0, 10); return s.slice(0, 5) + "-" + s.slice(5); });
const hashCode = (c) => crypto.createHash("sha256").update("phmc-recovery:" + String(c).toUpperCase().replace(/[^A-Z2-7]/g, "")).digest("hex");

// who must use it: "optional", "admins" (anyone holding a sys.* permission, and the Director) or "all"
const required = (s, user, perms) => { const m = (s.security && s.security.twoFactor) || "optional"; if (m === "optional") return false; if (m === "all" || user.isDirector) return true; return [...perms].some((p) => p.startsWith("sys.")); };
module.exports = { required, code, check, stepNow, newSecret, uri, seal, open, recoveryCodes, hashCode, b32encode, b32decode, Key };
