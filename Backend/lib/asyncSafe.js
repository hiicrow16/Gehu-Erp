// Express 4 does not catch errors thrown (or promises rejected) inside `async` route
// handlers. Many routes in this project are `async` without a try/catch, so one bad
// request (e.g. GET /api/admissions/not-an-id) produced an unhandled rejection and,
// on Node 15+, CRASHED the whole server.
//
// This patch makes Express 4 forward those rejections to the central error handler in
// server.js instead. It must be required once, BEFORE any routes are registered.
// (Same idea as the `express-async-errors` package, without needing to install it.)
//
// Express 5 already does this by itself and no longer has the internal file patched here,
// so on Express 5 this file quietly does nothing.

let Layer = null;
try {
  Layer = require("express/lib/router/layer");
} catch (err) {
  if (err.code !== "MODULE_NOT_FOUND") throw err;
}

if (Layer && Layer.prototype && typeof Layer.prototype.handle_request === "function") {
  Layer.prototype.handle_request = function handle(req, res, next) {
    const fn = this.handle;
    if (fn.length > 3) return next(); // error-handling middleware, not a normal handler
    try {
      const out = fn(req, res, next);
      if (out && typeof out.catch === "function") out.catch(next);
    } catch (err) {
      next(err);
    }
  };
}