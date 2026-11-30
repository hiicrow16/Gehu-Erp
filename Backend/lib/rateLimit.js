// Tiny in-memory rate limiter (no dependency). Resets when the server restarts, which is
// fine for a single-instance college site. Use it on public endpoints that write data or
// check secrets: login, application form, application tracking, store checkout.
//
//   router.post("/login", rateLimit({ windowMs: 15 * 60e3, max: 10 }), handler)
//
// `key` can be customised, e.g. key: (req) => req.ip + ":" + req.body.username

function rateLimit({ windowMs, max, message = "Too many attempts. Please try again later.", key } = {}) {
  const hits = new Map(); // key -> [timestamps]

  // Keep the map from growing forever
  setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [k, list] of hits) if (!list.some((t) => t > cutoff)) hits.delete(k);
  }, Math.max(windowMs, 60e3)).unref();

  return (req, res, next) => {
    const now = Date.now();
    const k = String(key ? key(req) : req.ip);
    const recent = (hits.get(k) || []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      const retry = Math.ceil((windowMs - (now - recent[0])) / 1000);
      res.set("Retry-After", String(retry));
      return res.status(429).json({ success: false, message });
    }
    recent.push(now);
    hits.set(k, recent);
    next();
  };
}

module.exports = { rateLimit };
