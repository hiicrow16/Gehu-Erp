// Academic calendar helpers: is a given day one with no classes (a holiday, an exam period, ...)?
const CalendarEntry = require("../models/CalendarEntry");

const dayOf = (v) => {
  if (v instanceof Date) return isNaN(v) ? null : new Date(Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()));
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ""));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 ? d : null;
};
const fmt = (d) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// the entry that makes this day a no-class day, or null
async function noClassOn(date) {
  const d = dayOf(date); if (!d) return null;
  return CalendarEntry.findOne({ noClasses: true, startDate: { $lte: d }, endDate: { $gte: d } }).lean();
}
// the message to show when someone tries to mark attendance on such a day
async function blockedMessage(date) {
  const e = await noClassOn(date);
  return e ? `There are no classes on ${fmt(dayOf(date))}: ${e.title} (${e.kind}) in the academic calendar. Ask the admin if this is wrong.` : null;
}

module.exports = { dayOf, fmt, noClassOn, blockedMessage };
