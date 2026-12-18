// EMS notifications: saved for each member (the bell), and pushed live to pages that are open.
// A notification never carries private details beyond what the member may already see; the link opens the page
// that checks permissions again.
const { User, CAN_SIGN_IN } = require("../../models/ems/core");
const { Notification } = require("../../models/ems/comms");
const live = require("./live");

async function notify(users, n) {
  let ids = [...new Set((Array.isArray(users) ? users : [users]).filter(Boolean).map(String))];
  if (!ids.length) return 0;
  if (!n.urgent && n.kind) { const off = new Set((await User.find({ _id: { $in: ids }, muted: n.kind }).select("_id").lean()).map((u) => String(u._id))); ids = ids.filter((id) => !off.has(id)); if (!ids.length) return 0; }
  const doc = { kind: n.kind || "info", title: String(n.title).slice(0, 160), body: String(n.body || "").slice(0, 400), link: /^\/ems\//.test(n.link || "") ? n.link : "", urgent: !!n.urgent, at: new Date() };
  const saved = await Notification.insertMany(ids.map((user) => ({ ...doc, user })), { ordered: false }).catch(() => []);
  for (const s of saved) live.toUsers([s.user], "notify", { id: String(s._id), ...doc, at: doc.at.toISOString() });
  if (saved.length) require("./push").send(saved.map((s) => s.user), doc); // phones and desktops that turned push on (never throws)
  return saved.length;
}
// members an item is for: everyone, some ranks, and/or one department
async function audience({ ranks, department } = {}, extra = {}) {
  const f = { archived: false, status: { $in: CAN_SIGN_IN }, ...extra };
  if (ranks && ranks.length) f.rank = { $in: ranks };
  if (department) f.department = department;
  return (await User.find(f).select("_id").lean()).map((u) => u._id);
}
// members holding a permission (for "new application" and similar)
async function holders(perm) {
  const A = require("./auth");
  const users = await User.find({ archived: false, status: { $in: CAN_SIGN_IN } });
  const out = [];
  for (const u of users) { const { perms } = await A.load(u); if (perms.has ? perms.has(perm) : perms.includes(perm)) out.push(u._id); }
  return out;
}
// never let a notification failure break the action that caused it
const safe = (p) => Promise.resolve(p).catch((e) => console.error("EMS notify:", e.message));
module.exports = { notify, audience, holders, safe };
