// "Today" for the college. Days are stored as midnight UTC of the calendar date, but the server (Render)
// runs in UTC, which is still yesterday in India until 5:30 am. Everything that asks "what date is it
// today?" uses India's date. APP_UTC_OFFSET_MINUTES can change the offset (default 330 = IST).
const OFFSET = (() => { const v = Number(process.env.APP_UTC_OFFSET_MINUTES); return Number.isFinite(v) && Math.abs(v) <= 840 ? v : 330; })() * 60000;

// today's date in India, as midnight UTC of that date
function today(plusDays = 0) {
  const n = new Date(Date.now() + OFFSET);
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + plusDays));
}

module.exports = { today };
