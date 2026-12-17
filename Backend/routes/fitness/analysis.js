// Phase C: GET /api/fitness/activities/:id/analysis: charts (speed, heart rate, power, cadence over time),
// per-km splits, time in heart-rate and power zones, best power. Heart rate, power and cadence go to the owner,
// and to others only if the owner turned on "Share heart rate and power". Zones use the owner's own max heart
// rate and FTP, so only the owner sees them.
const express = require("express");
const router = express.Router();
const FitUser = require("../../models/fitness/FitUser");
const FitActivity = require("../../models/fitness/FitActivity");
const streams = require("../../lib/fitness/streams");
const media = require("../../lib/fitness/media");
const importers = require("../../lib/fitness/importers");
const { maybe } = require("../../lib/fitness/auth");
const { need, wrap, OID } = require("../../lib/fitness/util");
const { CARD } = require("./shape");

// the activity's streams; files imported before Phase C are read again from the kept original, once
async function ensure(a) {
  if (a.streams !== undefined) return a.streams;
  if (!a.original || !a.original.id) return null; // recorded on a phone or added by hand: no sensors
  let st = null;
  try {
    const file = await importers.read(await media.readRaw(a.original.id));
    st = streams.build(file.sensors, a.startedAt.getTime(), a.elapsedSec, a.sport);
  } catch { return null; } // the file can't be read any more: show what we have, try again next time
  const sensors = streams.summary(st);
  await FitActivity.updateOne({ _id: a._id }, { $set: { streams: st, sensors } });
  a.streams = st; a.sensors = sensors;
  return st;
}
router.ensure = ensure;

router.get("/activities/:id/analysis", maybe, wrap(async (req, res) => {
  const acts = require("./activities"); // loaded here: activities.js is mounted after this file
  need(OID.test(req.params.id), "That activity doesn't exist.", 404);
  const a = await FitActivity.findById(req.params.id).select("+streams");
  need(a, "That activity doesn't exist.", 404);
  const owner = await FitUser.findById(a.owner).select(CARD.replace("settings.shareSensors", "settings maxHr ftp birthYear")).lean();
  const mine = !!(req.fit && String(req.fit._id) === String(a.owner));
  need(await acts.canView(req.fit, owner, a.visibility) && (!a.archived || mine), "That activity doesn't exist, or you can't see it.", 404);
  const shared = mine || !!(owner.settings && owner.settings.shareSensors);
  const st = shared ? await ensure(a) : null;
  const out = { series: streams.series(a, st), splits: streams.splits(a, st), sensors: shared ? a.sensors || null : null, hidden: !shared && !!a.sensors };
  if (st) out.powerBests = streams.powerBests(st);
  if (mine) {
    const hr = streams.maxHrOf(owner);
    out.zones = {
      hr: hr ? { max: hr.value, estimated: hr.estimated, list: streams.zones(st, "hr", hr.value, streams.HR_ZONES) } : null,
      power: owner.ftp ? { ftp: owner.ftp, list: streams.zones(st, "watts", owner.ftp, streams.POWER_ZONES) } : null,
    };
  }
  res.json({ success: true, analysis: out });
}));

module.exports = router;
