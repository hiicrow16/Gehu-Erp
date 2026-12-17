// What happens after a member's PHMC rank changes, wherever it was changed:
//   website / promotion  → the Discord rank role follows (discord.syncRank), and the game job grade follows if the
//                          Director set up a rank → grade map (off by default).
//   Discord (authorised) → applyFromDiscord: the same change as the website makes, recorded as coming from Discord,
//                          without sending the role back to Discord (it is already there).
const crypto = require("crypto");
const { User, Rank } = require("../../models/ems/core");
const { Slot } = require("../../models/ems/ops");
const { IdentityLink, BridgeCommand, SyncEvent } = require("../../models/ems/fivem");
const A = require("./auth");
const V = require("../../routes/ems/views");

// queue the configured framework grade for each linked character. The game server applies it when the character is
// online, checks the job and grade exist, and reports back. Never throws.
async function gradeSync(user, rankId, actorName, syncId) {
  try {
    const s = (await A.settings()).fivem || {};
    const m = s.gradeSync && s.gradeMap ? s.gradeMap[String(rankId)] : null;
    if (!m || !m.job || !Number.isInteger(m.grade)) return { skipped: true };
    const links = await IdentityLink.find({ user: user._id, active: true, verifiedAt: { $ne: null } }).lean();
    for (const l of links) {
      const sid = syncId || crypto.randomUUID();
      await BridgeCommand.create({ citizenId: l.citizenId, type: "setGrade", data: { job: m.job, grade: m.grade }, syncId: sid });
      await SyncEvent.create({ _id: crypto.randomUUID(), syncId: sid, kind: "grade", source: "web", actorName: actorName || "", target: user._id, targetName: user.fullName, after: { citizenId: l.citizenId, job: m.job, grade: m.grade }, status: "pending", detail: "waiting for the character to be in the game" });
    }
    return { queued: links.length };
  } catch (e) { console.error("[ems] grade sync:", e.message); return { error: e.message }; }
}

async function afterRankChange(user, newRankId, oldRankId, req, opts = {}) {
  const syncId = opts.syncId || crypto.randomUUID();
  const D = require("./discord");
  if (opts.source !== "discord") await D.syncRank(user, newRankId, oldRankId, req, { syncId, source: opts.source || "web" });
  else if (opts.fromGuild) await D.syncRank(user, newRankId, oldRankId, req, { syncId, source: "discord", skipGuild: opts.fromGuild }); // the other Discord servers follow
  if (String(newRankId) !== String(oldRankId || "")) {
    const [nr, or] = await Promise.all([Rank.findById(newRankId).select("name order").lean(), oldRankId ? Rank.findById(oldRankId).select("name order").lean() : null]);
    if (nr) D.notifyKind("hr.rank", { title: `${or && or.order < nr.order ? "⬇️" : "⭐"} ${user.fullName}: ${or ? or.name + " → " : ""}${nr.name}`, body: or ? (or.order > nr.order ? "Promoted." : or.order < nr.order ? "Rank changed." : "") : "", color: 0x22c55e }, null, req).catch(() => {});
  }
  await gradeSync(user, newRankId, req && req.ems ? req.ems.user.fullName : opts.actorName, syncId);
}

// a rank change that an authorised member made in Discord (or that command staff approved on the website)
async function applyFromDiscord(user, newRank, actor, note, syncId, fromGuild) {
  const actorCtx = await A.load(actor);
  const req = { ems: { user: actor, rank: actorCtx.rank, roles: actorCtx.roles, perms: actorCtx.perms }, ip: "discord", headers: { "user-agent": "Discord" } };
  const before = V.member(user, null, true), oldRank = user.rank;
  user.rank = newRank._id; user.lastPromotedAt = new Date(); if (newRank.division) user.division = newRank.division;
  await user.save();
  const held = await Slot.find({ member: user._id, rank: { $ne: newRank._id } });
  for (const sl of held) { sl.member = null; await sl.save(); if (user.callSign === sl.callSign) { user.callSign = ""; await user.save(); } }
  await A.audit(req, "member.rank", { type: "user", id: user._id, label: user.fullName }, before, V.member(user, newRank, true), "Changed in Discord" + (note ? ": " + note : ""));
  await afterRankChange(user, newRank._id, oldRank, req, { source: "discord", syncId, fromGuild });
  const N = require("./notify");
  await N.safe(N.notify(user._id, { kind: "promotion", title: `Your rank is now ${newRank.name}`, body: `Changed in Discord by ${actor.fullName}.`, link: "/ems/profile" }));
  require("./live").toAll("roster", { member: String(user._id) });
  return { oldRank };
}

// may `actor` give `target` the rank `newRank`? Same rules as the website: the permission, outranking the member,
// and the new rank below the actor's own (the Director may do anything).
async function mayChange(actor, target, newRank) {
  if (!actor || actor.archived || actor.status !== "Active") return "the person who changed it isn't an active PHMC member";
  if (String(actor._id) === String(target._id)) return "nobody can change their own rank";
  const ctx = await A.load(actor);
  if (actor.isDirector) return "";
  if (!ctx.perms.has("personnel.rank")) return `${actor.fullName} doesn't have permission to change ranks`;
  if (target.isDirector) return "the Director's rank can't be changed";
  const tr = await Rank.findById(target.rank).select("order").lean();
  if (!ctx.rank || !tr || ctx.rank.order >= tr.order) return `${actor.fullName} doesn't outrank ${target.fullName}`;
  if (ctx.rank.order >= newRank.order) return `${actor.fullName} can only give ranks below their own`;
  return "";
}

module.exports = { afterRankChange, applyFromDiscord, mayChange, gradeSync };
