// Small helpers shared by the fitness routes.
class Nope extends Error { constructor(m, s = 400, extra) { super(m); this.status = s; this.extra = extra; } }
const need = (ok, m, s, extra) => { if (!ok) throw new Nope(m, s, extra); };
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch((e) => {
  if (e.status && e.status < 500 || e instanceof Nope || e.status === 502 || e.status === 503) return res.status(e.status || 400).json({ success: false, message: e.message, ...(e.extra || {}) });
  if (e && e.code === 11000) return res.status(409).json({ success: false, message: "That's already taken." });
  console.error("Fitness:", e);
  res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
});
const str = (v, max = 200) => String(v == null ? "" : v).trim().slice(0, max);
const OID = /^[a-f0-9]{24}$/i;
module.exports = { Nope, need, wrap, str, OID };
