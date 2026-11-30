const jwt = require("jsonwebtoken");
const User = require("../models/User");

// A JWT stays valid for days, so on its own it can't notice that an admin has since
// disabled or deleted the account. Check the user still exists and is active, caching
// the answer briefly so this doesn't add a database query to every single request.
const ACTIVE_TTL_MS = 30 * 1000;
const activeCache = new Map(); // userId -> { ok, at }

async function stillActive(userId) {
  const key = String(userId);
  const hit = activeCache.get(key);
  if (hit && Date.now() - hit.at < ACTIVE_TTL_MS) return hit.ok;
  const user = await User.findById(key).select("isActive").lean();
  const ok = !!user && user.isActive !== false;
  if (activeCache.size > 5000) activeCache.clear();
  activeCache.set(key, { ok, at: Date.now() });
  return ok;
}

// Call after disabling/deleting a user so the change takes effect immediately.
function forgetUser(userId) {
  activeCache.delete(String(userId));
}

// Verifies the JWT sent in the Authorization header and attaches the
// decoded payload ({ id, role, profileId }) to req.user.
function protect(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ success: false, message: "Not authenticated" });
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ success: false, message: "Invalid or expired token" });
  }

  stillActive(payload.id)
    .then((ok) => {
      if (!ok) return res.status(401).json({ success: false, message: "This account is disabled or no longer exists" });
      req.user = payload;
      next();
    })
    .catch((err) => {
      // Database trouble is not the user's fault: 503 (not 401) so the dashboard doesn't log them out
      console.error("Auth check failed:", err.message);
      res.status(503).json({ success: false, message: "Service temporarily unavailable" });
    });
}

// Like protect(), but never rejects: a missing, expired or bad token just means
// "guest". Used by the public store so logged-in students get their discount
// and pre-filled details without making login mandatory.
function optionalAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (token) {
    try {
      req.user = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      // ignore - treat as guest
    }
  }
  next();
}

// Restricts a route to specific roles. Use after protect().
// Example: router.get('/', protect, authorize('admin', 'faculty'), handler)
function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "Forbidden: insufficient permissions" });
    }
    next();
  };
}

module.exports = { protect, optionalAuth, authorize, forgetUser };
