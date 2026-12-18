// My devices: turn phone/desktop push notifications on or off (lib/ems/push.js).
const express = require("express");
const router = express.Router();
const A = require("../../lib/ems/auth");
const P = require("../../lib/ems/push");
const { wrap, need, str } = A;
router.get("/push", wrap(async (req, res) => res.json({ success: true, publicKey: await P.publicKey(), devices: await P.count(req.ems.user._id) })));
router.post("/push/subscribe", wrap(async (req, res) => {
  const b = req.body || {};
  const n = await P.subscribe(req.ems.user._id, b.subscription, str(b.device, 120));
  res.json({ success: true, devices: n });
}));
router.post("/push/unsubscribe", wrap(async (req, res) => { await P.unsubscribe(req.ems.user._id, (req.body || {}).endpoint); res.json({ success: true, devices: await P.count(req.ems.user._id) }); }));
router.post("/push/test", wrap(async (req, res) => {
  need(await P.count(req.ems.user._id), "Turn on notifications on this device first.", 409);
  const sent = await P.send([req.ems.user._id], { title: "EMS Command test", body: "Push notifications work on this device.", link: "/ems/dashboard", kind: "test" });
  res.json({ success: true, sent });
}));
module.exports = router;
