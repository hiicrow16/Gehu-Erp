// Discord for EMS Command, through Discord's REST API (no gateway connection to keep alive, so it suits Render's
// free plan: nothing runs while nobody uses the site). It does nothing until the server has a bot token:
//   DISCORD_BOT_TOKEN   the bot's token (Discord Developer Portal → your application → Bot → Reset Token). Server only.
// Everything else (server ID, channel IDs, rank → role IDs) is set on the Discord page in EMS Command.
// The page only ever says "connected" after Discord itself answered a check; the token is never shown or logged.
const { Setting } = require("../../models/ems/core");
const { SyncLog } = require("../../models/ems/comms");
const A = require("./auth");

const BASE = () => (process.env.DISCORD_API_BASE || "https://discord.com/api/v10").replace(/\/$/, ""); // tests point this at a local stand-in
const token = () => String(process.env.DISCORD_BOT_TOKEN || "").trim();
const SNOW = /^\d{15,22}$/;
const cfg = async () => (await A.settings()).discord || {};

class DiscordError extends Error { constructor(msg, status) { super(msg); this.status = status; } }
async function call(method, path, body) {
  if (!token()) throw new DiscordError("No bot token on the server (DISCORD_BOT_TOKEN).", 0);
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
    let r;
    try {
      r = await fetch(BASE() + path, { method, signal: ctl.signal, headers: { Authorization: "Bot " + token(), "Content-Type": "application/json", "User-Agent": "EMSCommand (student project, 1.0)" }, body: body ? JSON.stringify(body) : undefined });
    } catch (e) { throw new DiscordError(e.name === "AbortError" ? "Discord didn't answer in 8 seconds." : "Couldn't reach Discord.", 0); }
    finally { clearTimeout(t); }
    if (r.status === 429 && attempt === 0) { const j = await r.json().catch(() => ({})); await new Promise((ok) => setTimeout(ok, Math.min(5000, (j.retry_after || 1) * 1000))); continue; }
    if (r.status === 204) return {};
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new DiscordError(r.status === 401 ? "Discord refused the bot token (401). Reset it in the Developer Portal and update DISCORD_BOT_TOKEN." : r.status === 403 ? "The bot is missing a permission for that (403)." : r.status === 404 ? "Discord couldn't find that server, channel or role (404). Check the ID." : `Discord answered ${r.status}${j.message ? ": " + String(j.message).slice(0, 120) : ""}.`, r.status);
    return j;
  }
  throw new DiscordError("Discord is rate-limiting the bot. Try again in a minute.", 429);
}
const log = (action, ok, detail, req) => SyncLog.create({ service: "discord", action, ok, detail: String(detail || "").slice(0, 500), by: req && req.ems ? req.ems.user._id : null, byName: req && req.ems ? req.ems.user.fullName : "System" }).catch(() => {});

async function status() {
  const c = await cfg(), has = !!token();
  const state = !has ? "pending" : !c.lastCheck || !c.lastCheck.at ? "unchecked" : c.lastCheck.ok ? "connected" : "error";
  return {
    state, tokenSet: has, enabled: !!c.enabled, guildId: c.guildId || "", channels: { announce: c.announceChannel || "", emergency: c.emergencyChannel || "", log: c.logChannel || "" },
    mentionOnEmergency: !!c.mentionOnEmergency, rankRoles: c.rankRoles || {},
    gateway: !!c.gateway, rankFromDiscord: !!c.rankFromDiscord, adminRoles: c.adminRoles || [], commands: c.commands !== false, commandsAt: c.commandsAt || null,
    bot: (() => { try { const b = require("./discordBot").status(); return { status: b.status, error: b.error, since: b.since, name: b.botName, membersIntent: b.intents === 0 ? null : b.intents === 3, lastEvent: b.lastEvent }; } catch (e) { return null; } })(), lastCheck: c.lastCheck && c.lastCheck.at ? { ok: c.lastCheck.ok, at: c.lastCheck.at, bot: c.lastCheck.bot || "", guild: c.lastCheck.guild || "", error: c.lastCheck.error || "" } : null,
  };
}
async function check(req) {
  const c = await cfg(), out = { ok: false, at: new Date(), bot: "", guild: "", error: "" };
  try {
    const me = await call("GET", "/users/@me"); out.bot = me.username ? `${me.username}${me.discriminator && me.discriminator !== "0" ? "#" + me.discriminator : ""}` : "bot";
    const who = `The bot "${out.bot}"`;
    if (c.guildId) {
      let g; try { g = await call("GET", `/guilds/${c.guildId}`); } catch (e) { if (e.status === 404 || e.status === 403) throw new DiscordError(`${who} isn't in server ${c.guildId}. Invite this bot to that server, or check the server ID (and that the token on the server is the right bot's).`, e.status); throw e; }
      out.guild = g.name || "";
    }
    for (const [k, id] of Object.entries({ announce: c.announceChannel, emergency: c.emergencyChannel, log: c.logChannel })) if (id) { let ch; try { ch = await call("GET", `/channels/${id}`); } catch (e) { if (e.status === 404 || e.status === 403) throw new DiscordError(`${who} cannot see the ${k === "announce" ? "announcements" : k} channel ${id}${out.guild ? " in " + out.guild : ""}. Check the channel ID, and that the bot can view that channel.`, e.status); throw e; } if (c.guildId && ch.guild_id && ch.guild_id !== c.guildId) throw new DiscordError(`The ${k} channel is in a different Discord server.`, 400); }
    out.ok = true;
  } catch (e) { out.error = e.message; }
  await Setting.updateOne({ _id: "main" }, { $set: { "discord.lastCheck": out } }); A.settings.clear();
  await log("check", out.ok, out.ok ? `Bot ${out.bot}${out.guild ? " in " + out.guild : ""}` : out.error, req);
  return out;
}
const clip = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + "…" : String(s));
// post an announcement; returns { ok, messageId, channel, error }. Never throws.
async function postAnnouncement(a, req) {
  const c = await cfg();
  if (!token() || !c.enabled) return { ok: false, skipped: true };
  const emergency = a.priority === "emergency", channel = emergency ? c.emergencyChannel || c.announceChannel : c.announceChannel;
  if (!channel) return { ok: false, skipped: true };
  const s = await A.settings(), colour = emergency ? 0xdc2626 : a.priority === "important" ? 0xf59e0b : 0x3b82f6;
  try {
    const m = await call("POST", `/channels/${channel}/messages`, {
      content: emergency && c.mentionOnEmergency ? "@everyone" : "",
      allowed_mentions: { parse: emergency && c.mentionOnEmergency ? ["everyone"] : [] },
      embeds: [{ title: clip((emergency ? "🚨 " : "") + a.title, 250), description: clip(a.body, 3900), color: colour, footer: { text: `${s.hospital.short} EMS Command · ${a.createdByName || ""}` }, timestamp: new Date(a.publishAt || Date.now()).toISOString() }],
    });
    await log("announce", true, `"${clip(a.title, 80)}" → channel ${channel}`, req);
    return { ok: true, messageId: m.id || "", channel };
  } catch (e) { await log("announce", false, `"${clip(a.title, 80)}": ${e.message}`, req); return { ok: false, error: e.message, channel }; }
}
// give the member the Discord role of their new rank and take away the old one. Never throws.
// Every change is recorded with the role set we expect Discord to report back, so the bot recognises the echo and
// never turns it into a second rank change (lib/ems/discordBot.js).
async function syncRank(user, newRankId, oldRankId, req, opts = {}) {
  const c = await cfg();
  if (!token() || !c.enabled || !c.guildId || !user.discordId) return { skipped: true };
  const roles = c.rankRoles || {}, add = roles[String(newRankId)], remove = oldRankId ? roles[String(oldRankId)] : "";
  if (!add && !remove) return { skipped: true };
  const { SyncEvent } = require("../../models/ems/fivem"), crypto = require("crypto");
  const ev = await SyncEvent.create({ _id: crypto.randomUUID(), syncId: opts.syncId || crypto.randomUUID(), kind: "rank", source: opts.source || "web", actor: req && req.ems ? req.ems.user._id : null, actorName: req && req.ems ? req.ems.user.fullName : opts.actorName || "", target: user._id, targetName: user.fullName, before: { rank: oldRankId ? String(oldRankId) : null }, after: { rank: String(newRankId) }, status: "applied", detail: "website → Discord role", expect: { discordId: user.discordId, add: add || "", remove: remove && remove !== add ? remove : "", until: new Date(Date.now() + 120e3) } }).catch(() => null);
  try {
    if (remove && remove !== add) await call("DELETE", `/guilds/${c.guildId}/members/${user.discordId}/roles/${remove}`);
    if (add) await call("PUT", `/guilds/${c.guildId}/members/${user.discordId}/roles/${add}`);
    await log("role", true, `${user.fullName}: rank role updated`, req); return { ok: true };
  } catch (e) {
    if (ev) await SyncEvent.updateOne({ _id: ev._id }, { $set: { status: "failed", detail: "website → Discord role: " + e.message, expect: null } });
    await log("role", false, `${user.fullName}: ${e.message}`, req); return { ok: false, error: e.message };
  }
}
// a short line in the log channel when someone goes on or off PHMC duty (if a log channel is set). Never throws.
const VIA = { web: "website", discord: "Discord", game: "in game", added: "command staff" };
async function dutyLog(user, on, via, st, extra = {}) {
  const c = await cfg();
  if (!token() || !c.enabled || !c.logChannel) return { skipped: true };
  const h = (x) => { x = Math.round(x || 0); return `${Math.floor(x / 3600)} h ${Math.floor((x % 3600) / 60)} min`; };
  const text = on ? `🟢 **${user.fullName}** is on PHMC duty (${VIA[via] || via})` + (st && st.counting ? " · hours counting" : st && st.why && st.why.length ? ` · not counting: ${st.why.join(", ")}` : "")
    : `⚪ **${user.fullName}** is off PHMC duty (${VIA[via] || via})` + (extra.eligibleSeconds !== undefined ? ` · eligible this session: ${h(extra.eligibleSeconds)}` : "");
  try { await call("POST", `/channels/${c.logChannel}/messages`, { content: text.slice(0, 1900), allowed_mentions: { parse: [] } }); return { ok: true }; }
  catch (e) { await log("duty", false, e.message); return { ok: false, error: e.message }; }
}
// the server's roles (for the rank → role pickers)
async function roles() {
  const c = await cfg();
  if (!c.guildId) throw new DiscordError("Save the server ID first.", 400);
  const list = await call("GET", `/guilds/${c.guildId}/roles`);
  return list.filter((r) => r.id !== c.guildId).sort((a, b) => b.position - a.position).map((r) => ({ id: r.id, name: r.name, position: r.position, managed: !!r.managed, color: r.color }));
}
// make a role for every rank that has none yet, most senior on top, and remember them. Needs Manage Roles, and the
// bot's own role must sit above where the new roles go (Discord's rule). Existing mappings are never changed.
async function createRankRoles(ranks, req) {
  const { Setting } = require("../../models/ems/core");
  const c = await cfg(); if (!c.guildId) throw new DiscordError("Save the server ID first.", 400);
  const map = Object.assign({}, c.rankRoles || {}), made = [];
  const existing = await roles();
  for (const r of [...ranks].sort((a, b) => b.order - a.order)) { // least senior first, so each new role lands above the last
    if (map[String(r._id)]) continue;
    const same = existing.find((x) => x.name.toLowerCase() === r.name.toLowerCase() && !x.managed);
    if (same) { map[String(r._id)] = same.id; made.push({ rank: r.name, role: same.name, reused: true }); continue; }
    const role = await call("POST", `/guilds/${c.guildId}/roles`, { name: r.name.slice(0, 100), color: parseInt(String(r.color || "#3b82f6").slice(1), 16) || 0, hoist: false, mentionable: false, permissions: "0" });
    map[String(r._id)] = role.id; made.push({ rank: r.name, role: role.name, reused: false });
  }
  await Setting.updateOne({ _id: "main" }, { $set: { "discord.rankRoles": map } }); A.settings.clear();
  await log("roles", true, `rank roles: ${made.filter((m) => !m.reused).length} created, ${made.filter((m) => m.reused).length} matched by name`, req);
  return { made, rankRoles: map };
}
// make the member hold exactly their website rank's role among the rank roles. Never throws.
async function alignMember(user, req) {
  const c = await cfg();
  if (!token() || !c.enabled || !c.guildId || !user.discordId) return { skipped: true };
  const map = c.rankRoles || {}, want = map[String(user.rank)], all = new Set(Object.values(map).filter(Boolean));
  if (!all.size) return { skipped: true };
  try {
    const m = await call("GET", `/guilds/${c.guildId}/members/${user.discordId}`);
    const extra = (m.roles || []).filter((r) => all.has(r) && r !== want), missing = want && !(m.roles || []).includes(want);
    if (!extra.length && !missing) return { ok: true, unchanged: true };
    const { SyncEvent } = require("../../models/ems/fivem"), crypto = require("crypto");
    await SyncEvent.create({ _id: crypto.randomUUID(), syncId: crypto.randomUUID(), kind: "rank", source: "web", actor: req && req.ems ? req.ems.user._id : null, actorName: req && req.ems ? req.ems.user.fullName : "", target: user._id, targetName: user.fullName, after: { rank: String(user.rank) }, status: "applied", detail: "Discord roles aligned with the website", expect: { discordId: user.discordId, add: missing ? want : "", remove: extra[0] || "", until: new Date(Date.now() + 120e3) } });
    for (const r of extra) await call("DELETE", `/guilds/${c.guildId}/members/${user.discordId}/roles/${r}`);
    if (missing) await call("PUT", `/guilds/${c.guildId}/members/${user.discordId}/roles/${want}`);
    return { ok: true };
  } catch (e) { await log("role", false, `${user.fullName}: ${e.message}`, req); return { ok: false, error: e.message }; }
}
module.exports = { status, check, postAnnouncement, syncRank, alignMember, dutyLog, roles, createRankRoles, call, log, cfg, token, SNOW, DiscordError };
