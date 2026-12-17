// Time in the hospital's timezone. Everything is stored in UTC; days and weeks (Monday to Sunday) are counted in the
// timezone set in EMS settings, so "this week's hours" match what members see on their clock.
function parts(date, tz) {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", weekday: "short" });
  const o = {}; for (const p of f.formatToParts(date)) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, s: +o.second, wd: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(o.weekday) };
}
// minutes the zone is ahead of UTC at that moment
function offset(date, tz) { const p = parts(date, tz); return Math.round((Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(date.getTime() / 1000) * 1000) / 60000); }
// the UTC moment of local midnight for a local date
function localMidnight(y, m, d, tz) {
  const guess = Date.UTC(y, m - 1, d);
  let t = guess - offset(new Date(guess), tz) * 60000;
  t = guess - offset(new Date(t), tz) * 60000; // second pass for zones that change offset
  return new Date(t);
}
function startOfDay(date, tz) { const p = parts(date, tz); return localMidnight(p.y, p.m, p.d, tz); }
function startOfWeek(date, tz) { const p = parts(date, tz); const day = new Date(Date.UTC(p.y, p.m - 1, p.d - p.wd)); return localMidnight(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), tz); }
function addDays(date, n, tz) { const p = parts(new Date(date.getTime() + 12 * 3600e3), tz); const day = new Date(Date.UTC(p.y, p.m - 1, p.d + n)); return localMidnight(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), tz); }
function dayKey(date, tz) { const p = parts(date, tz); return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`; }
// a "YYYY-MM-DD" typed in a form, as local midnight
function fromKey(key, tz) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || "")); return m ? localMidnight(+m[1], +m[2], +m[3], tz) : null; }
// seconds of [a,b) that fall inside [from,to)
function overlap(a, b, from, to) { return Math.max(0, (Math.min(b, to) - Math.max(a, from)) / 1000); }
module.exports = { parts, offset, startOfDay, startOfWeek, addDays, dayKey, fromKey, overlap, localMidnight };
