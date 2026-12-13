// Digital student ID: short-lived, signed QR tokens.
//
// The QR holds NO personal data - only { student id, random token id, expiry } signed with
// a server secret (HMAC-SHA256). Only the server can check it, it expires after 60 seconds
// (the card refreshes every 30), and each token can be accepted once, so a screenshot or a
// photo of someone else's QR is useless within a minute.

const crypto = require("crypto");

const PREFIX = "GEHUID";
const TOKEN_TTL_SECONDS = 60;
const REFRESH_SECONDS = 30;

// Card validity policy: a card is valid until 31 July of (admission year + course duration).
const VALID_UNTIL_MONTH = 6; // July (0-based)
const VALID_UNTIL_DAY = 31;

const secret = () => (process.env.ID_CARD_SECRET || `${process.env.JWT_SECRET || ""}:student-id-card`);
const b64 = (buf) => Buffer.from(buf).toString("base64url");
const sign = (data) => crypto.createHmac("sha256", secret()).update(data).digest();

// The payload is packed into 25 bytes (student id 12 + random id 9 + expiry 4) and the signature cut to
// 128 bits, so the QR has few, large squares and reads quickly even on a small or scratched screen.
const SIG_BYTES = 16;

function issueToken(studentId, now = Date.now()) {
  const exp = Math.floor(now / 1000) + TOKEN_TTL_SECONDS;
  const e = Buffer.alloc(4); e.writeUInt32BE(exp);
  const head = `${PREFIX}.${b64(Buffer.concat([Buffer.from(String(studentId), "hex"), crypto.randomBytes(9), e]))}`;
  return { token: `${head}.${b64(sign(head).subarray(0, SIG_BYTES))}`, expiresAt: exp * 1000 };
}

// Accepts the bare code or the link the QR contains (https://.../verify-id.html#GEHUID....)
// -> { ok: true, studentId, jti, exp } or { ok: false, reason }
function checkToken(raw, now = Date.now()) {
  const m = /GEHUID\.([\w-]{1,200})\.([\w-]{1,100})(?![\w.-])/.exec(String(raw || "").slice(0, 600));
  if (!m) return { ok: false, reason: "This is not a GEHU student ID code." };
  const expected = sign(`${PREFIX}.${m[1]}`).subarray(0, SIG_BYTES), given = Buffer.from(m[2], "base64url"), p = Buffer.from(m[1], "base64url");
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected) || p.length !== 25) return { ok: false, reason: "Invalid code (it has been altered or is not genuine)." };
  const exp = p.readUInt32BE(21);
  if (exp * 1000 < now) return { ok: false, reason: "This code has expired. Ask the student to open the card again (it refreshes every 30 seconds)." };
  return { ok: true, studentId: p.subarray(0, 12).toString("hex"), jti: p.subarray(12, 21).toString("hex"), exp };
}

function validUntil(admissionYear, durationYears) {
  const y = Number(admissionYear);
  if (!y) return null;
  return new Date(Date.UTC(y + Math.round(Number(durationYears) || 3), VALID_UNTIL_MONTH, VALID_UNTIL_DAY, 23, 59, 59));
}

module.exports = { issueToken, checkToken, validUntil, TOKEN_TTL_SECONDS, REFRESH_SECONDS };
