// Quality rules (Phase H). An activity whose own numbers don't fit its sport (a "run" averaging 30 km/h was most
// likely a ride, or done in a vehicle) is flagged. Flagged activities still belong to their owner and count in their
// own totals, but are left out of personal records, the heatmap and popular routes. Only the owner is told, with
// the reason; a site admin can mark one as fine. Nothing is guessed beyond the activity's own measured speed.
const AVG = { Run: 6.5, Walk: 2.8, Hike: 2.8, Trek: 2.8, Ride: 16.7, Swim: 2.5 };   // m/s, average while moving
const TOP = { Run: 12, Walk: 4, Hike: 4, Trek: 4, Ride: 30, Swim: 4 };              // m/s, the fastest moment (geo.MAX_SPEED)
const kmh = (v) => Math.round(v * 36) / 10;

function check(a) {
  const issues = [];
  const avg = a.movingSec > 0 && a.distanceM > 0 ? a.distanceM / a.movingSec : a.avgSpeed || 0;
  if (AVG[a.sport] && avg > AVG[a.sport] && a.distanceM >= 200) issues.push(`fast:${kmh(avg)}:${kmh(AVG[a.sport])}`);
  if (TOP[a.sport] && a.maxSpeed > TOP[a.sport]) issues.push(`top:${kmh(a.maxSpeed)}:${kmh(TOP[a.sport])}`);
  return issues;
}
// plain words for the owner and the admins
function words(issue, sport) {
  const [k, v, cap] = String(issue).split(":");
  const s = String(sport || "activity").toLowerCase();
  if (k === "fast") return `It averages ${v} km/h, faster than a ${s} usually is (over ${cap} km/h).`;
  if (k === "top") return `Its top speed is ${v} km/h, more than a ${s} can reach (over ${cap} km/h).`;
  return issue;
}
// called before every save of an activity
function apply(a) {
  const q = a.quality || {};
  const issues = check(a);
  a.quality = { issues, flagged: issues.length > 0 && !q.cleared, cleared: !!q.cleared && issues.length > 0, checkedAt: new Date() };
  if (a.quality.flagged) a.prs = []; // a flagged activity sets no records
}
module.exports = { check, words, apply, AVG };
