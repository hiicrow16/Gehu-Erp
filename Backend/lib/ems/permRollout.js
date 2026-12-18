// Permissions added after the first release reach ranks that already exist, once. Each new permission is added to
// the ranks whose starting defaults include it (by rank name). After that the Director's own edits stand: a
// permission rolled out once is never added again, even if the Director takes it away.
const P = require("./permissions");
const ROLLOUT = ["med.requests", "hr.pay", "web.news", "web.publish", "web.bulletin", "patients.view", "patients.edit", "certs.issue", "hr.awards", "hr.reviews", "dispatch.view", "dispatch.create", "dispatch.manage", "academy.view", "academy.manage", "shifts.swap", "inventory.view", "inventory.manage", "analytics.view", "forms.manage", "automation.manage", "docs.view", "docs.manage"];
async function rollout() {
  const { Setting, Rank } = require("../../models/ems/core");
  const s = await Setting.findById("main").lean(); if (!s) return [];
  const done = new Set(((s.extra || {}).permRollout) || []), todo = ROLLOUT.filter((p) => P.valid(p) && !done.has(p));
  if (!todo.length) return [];
  const defaults = Object.fromEntries(P.RANKS.map((r) => [r[0], new Set(r[4])]));
  for (const r of await Rank.find()) {
    const add = todo.filter((p) => defaults[r.name] && defaults[r.name].has(p) && !r.perms.includes(p));
    if (add.length) await Rank.updateOne({ _id: r._id }, { $addToSet: { perms: { $each: add } } });
  }
  await Setting.updateOne({ _id: "main" }, { $addToSet: { "extra.permRollout": { $each: todo } } });
  require("./auth").settings.clear();
  return todo;
}
module.exports = { rollout, ROLLOUT };
