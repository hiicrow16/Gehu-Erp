// Discord for EMS Command, through Discord's REST API (no gateway connection to keep alive, so it suits Render's
// free plan: nothing runs while nobody uses the site). It does nothing until the server has a bot token:
//   DISCORD_BOT_TOKEN   the bot's token (Discord Developer Portal → your application → Bot → Reset Token). Server only.
// Everything else is set on the Discord page in EMS Command: one or more Discord servers, each with its own rank → role
// map and its own list of channels. Each channel says which kinds of message it gets (announcements by priority, duty,
// promotions, leave, SOP, training, ...), optionally which departments it is for, and optionally which ranks may see
// it: then the bot sets that channel's permissions so exactly those rank roles (plus any extra roles) can view it.
// The page only ever says "connected" after Discord itself answered a check; the token is never shown or logged.
const { Setting } = require("../../models/ems/core");
const { SyncLog } = require("../../models/ems/comms");
const A = require("./auth");

const BASE = () => (process.env.DISCORD_API_BASE || "https://discord.com/api/v10").replace(/\/$/, ""); // tests point this at a local stand-in
const token = () => String(process.env.DISCORD_BOT_TOKEN || "").trim();
const SNOW = /^\d{15,22}$/;
const BIG = (n) => BigInt(n || 0);
const P = { VIEW: 1n << 10n, SEND: 1n << 11n, EMBED: 1n << 14n, HISTORY: 1n << 16n, EVERYONE: 1n << 17n };

// what a channel can receive
const KINDS = [
  ["ann.normal", "Announcements: normal"], ["ann.important", "Announcements: important"], ["ann.emergency", "Announcements: emergency"],
  ["event", "Calendar events (training sessions, meetings)"], ["duty", "Duty: clock-in and clock-out"],
  ["hr.rank", "Promotions and demotions"], ["hr.join", "New members"], ["hr.leave", "Leave approved"],
  ["hr.recruit", "New job applications"], ["hr.discipline", "Discipline issued (private channel!)"],
  ["train.sop", "New SOP version in force"], ["train.fto", "Field training started and finished"],
  ["dispatch", "Dispatch: new emergency calls and assignments"], ["academy", "Academy: courses passed, certifications expiring"],
  ["inventory", "Inventory: stock running low"], ["automation", "Automation rules (messages you set up)"],
  ["web.news", "Public website: news articles when published"], ["web.notice", "Public website: important and urgent public notices"], ["web.recruit", "Public website: recruitment opened or closed"], ["web.hospital", "Public website: hospital status changes"], ["admin.log", "Admin log: settings and module changes (private channel!)"],
];
const KIND_IDS = new Set(KINDS.map((k) => k[0]));
const rid = () => require("crypto").randomBytes(5).toString("hex");
const arr = (v) => (Array.isArray(v) ? v.map(String) : []);
function normChannel(ch) {
  ch = ch || {}; const a = ch.access || {};
  return { id: String(ch.id || rid()), channelId: String(ch.channelId || ""), name: String(ch.name || ""), kinds: arr(ch.kinds).filter((k) => KIND_IDS.has(k)), departments: arr(ch.departments),
    access: { manage: !!a.manage, ranks: arr(a.ranks), roles: arr(a.roles) }, mentionEveryone: !!ch.mentionEveryone };
}
function normServer(sv) {
  sv = sv || {};
  return { id: String(sv.id || rid()), name: String(sv.name || ""), guildId: String(sv.guildId || ""), enabled: sv.enabled !== false, commands: sv.commands !== false,
    rankRoles: sv.rankRoles && typeof sv.rankRoles === "object" ? sv.rankRoles : {}, adminRoles: arr(sv.adminRoles), channels: (sv.channels || []).map(normChannel),
    lastCheck: sv.lastCheck || null, access: sv.access || null };
}
// the three fixed channels of the first version become channels of a first server, so nothing set before is lost
const LEGACY = ["announce", "emergency", "log"];
function legacyChannels(a, e, l, mention) {
  const out = [];
  if (a) out.push(normChannel({ id: "announce", channelId: a, name: "Announcements", kinds: e ? ["ann.normal", "ann.important"] : ["ann.normal", "ann.important", "ann.emergency"], mentionEveryone: !e && mention }));
  if (e) out.push(normChannel({ id: "emergency", channelId: e, name: "Emergency", kinds: ["ann.emergency"], mentionEveryone: mention }));
  if (l) out.push(normChannel({ id: "log", channelId: l, name: "Duty log", kinds: ["duty"] }));
  return out;
}
function serversOf(c) {
  if (Array.isArray(c.servers)) return c.servers.map(normServer);
  if (!c.guildId && !c.announceChannel && !c.emergencyChannel && !c.logChannel && !Object.keys(c.rankRoles || {}).length) return [];
  return [normServer({ id: "main", guildId: c.guildId, rankRoles: c.rankRoles, adminRoles: c.adminRoles, channels: legacyChannels(c.announceChannel, c.emergencyChannel, c.logChannel, !!c.mentionOnEmergency), lastCheck: c.lastCheck })];
}
const cfg = async () => { const c = (await A.settings()).discord || {}; return { ...c, servers: serversOf(c) }; };
const live = (c) => (c.servers || []).filter((sv) => sv.enabled && sv.guildId);
async function saveServers(list, extra = {}, req) { // with req: an admin change, recorded in settings history
  const set = { "discord.servers": list.map(normServer), ...extra };
  if (req) return void (await require("./config").save(req, set, "discord"));
  await Setting.updateOne({ _id: "main" }, { $set: set }); A.settings.clear();
}
const serverByGuild = (c, g) => live(c).find((sv) => sv.guildId === String(g));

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
const label = (sv) => sv.name || (sv.lastCheck && sv.lastCheck.guild) || "server " + sv.guildId;

function legacyView(sv) {
  const ch = (id) => ((sv && sv.channels) || []).find((x) => x.id === id);
  return { guildId: sv ? sv.guildId : "", channels: { announce: ch("announce") ? ch("announce").channelId : "", emergency: ch("emergency") ? ch("emergency").channelId : "", log: ch("log") ? ch("log").channelId : "" },
    mentionOnEmergency: !!((ch("emergency") || ch("announce") || {}).mentionEveryone), rankRoles: sv ? sv.rankRoles : {}, adminRoles: sv ? sv.adminRoles : [] };
}
async function status() {
  const c = await cfg(), has = !!token();
  const state = !has ? "pending" : !c.lastCheck || !c.lastCheck.at ? "unchecked" : c.lastCheck.ok ? "connected" : "error";
  return {
    state, tokenSet: has, enabled: !!c.enabled, ...legacyView(c.servers[0]), servers: c.servers, kinds: KINDS.map(([id, name]) => ({ id, name })),
    gateway: !!c.gateway, rankFromDiscord: !!c.rankFromDiscord, commands: c.commands !== false, commandsOff: c.commandsOff || [], commandsAt: c.commandsAt || null,
    bot: (() => { try { const b = require("./discordBot").status(); return { status: b.status, error: b.error, since: b.since, name: b.botName, membersIntent: b.intents === 0 ? null : b.intents === 3, lastEvent: b.lastEvent }; } catch (e) { return null; } })(), lastCheck: c.lastCheck && c.lastCheck.at ? { ok: c.lastCheck.ok, at: c.lastCheck.at, bot: c.lastCheck.bot || "", guild: c.lastCheck.guild || "", error: c.lastCheck.error || "" } : null,
  };
}
// check the token, then every server and channel that is switched on. Passes only if all of them answer.
async function check(req) {
  const c = await cfg(), out = { ok: false, at: new Date(), bot: "", guild: "", error: "" }, list = c.servers;
  try {
    const me = await call("GET", "/users/@me"); out.bot = me.username ? `${me.username}${me.discriminator && me.discriminator !== "0" ? "#" + me.discriminator : ""}` : "bot";
    const who = `The bot "${out.bot}"`, names = [], errors = [];
    for (const sv of list) {
      if (!sv.enabled || !sv.guildId) continue;
      const r = { ok: false, at: new Date(), guild: "", error: "" };
      try {
        let g; try { g = await call("GET", `/guilds/${sv.guildId}`); } catch (e) { if (e.status === 404 || e.status === 403) throw new DiscordError(`${who} isn't in server ${sv.guildId}. Invite this bot to that server, or check the server ID (and that the token on the server is the right bot's).`, e.status); throw e; }
        r.guild = g.name || "";
        for (const ch of sv.channels) {
          if (!ch.channelId) continue;
          const nm = ch.name || { announce: "announcements", emergency: "emergency", log: "log" }[ch.id] || "";
          let x; try { x = await call("GET", `/channels/${ch.channelId}`); } catch (e) { if (e.status === 404 || e.status === 403) throw new DiscordError(`${who} cannot see the ${nm ? nm + " " : ""}channel ${ch.channelId}${r.guild ? " in " + r.guild : ""}. Check the channel ID, and that the bot can view that channel.`, e.status); throw e; }
          if (x.guild_id && x.guild_id !== sv.guildId) throw new DiscordError(`The ${nm ? nm + " " : ""}channel ${ch.channelId} is in a different Discord server than ${r.guild || sv.guildId}.`, 400);
        }
        r.ok = true; names.push(r.guild);
      } catch (e) { r.error = e.message; errors.push(e.message); }
      sv.lastCheck = r;
    }
    out.guild = names.join(", ");
    if (errors.length) throw new DiscordError(errors.join(" "), 400);
    out.ok = true;
  } catch (e) { out.error = e.message; }
  await saveServers(list, { "discord.lastCheck": out });
  await log("check", out.ok, out.ok ? `Bot ${out.bot}${out.guild ? " in " + out.guild : ""}` : out.error, req);
  return out;
}
const clip = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + "…" : String(s));

// every channel (of every server that is on) that takes this kind of message
function targets(c, kind, fits) {
  const out = [];
  for (const sv of live(c)) for (const ch of sv.channels) if (ch.channelId && ch.kinds.includes(kind) && (!fits || fits(ch, sv))) out.push({ sv, ch });
  return out;
}
// a message meant for some ranks or one department only goes to channels that only those people can see:
//   department set   → channels marked for that department; no department → channels not marked for any department
//   ranks set        → channels whose access the bot manages, open to those ranks only (no extra roles)
function audienceFits(ranks, department) {
  const rs = new Set((ranks || []).map(String)), dep = department ? String(department) : "";
  return (ch) => {
    if (dep ? !ch.departments.includes(dep) : ch.departments.length) return false;
    if (!rs.size) return true;
    return ch.access.manage && ch.access.ranks.length > 0 && !ch.access.roles.length && ch.access.ranks.every((r) => rs.has(r));
  };
}
async function postAll(kind, payload, fits, what, req) {
  const c = await cfg();
  if (!token() || !c.enabled) return { skipped: true, posted: [] };
  const list = targets(c, kind, fits);
  if (!list.length) return { skipped: true, posted: [] };
  const posted = [];
  for (const { sv, ch } of list) {
    const body = typeof payload === "function" ? payload(ch, sv) : payload;
    try { const m = await call("POST", `/channels/${ch.channelId}/messages`, body); posted.push({ ok: true, guild: sv.guildId, channel: ch.channelId, messageId: m.id || "" }); await log(kind.split(".")[0] === "ann" ? "announce" : kind, true, `${what} → ${ch.name || "channel " + ch.channelId} (${label(sv)})`, req); }
    catch (e) { posted.push({ ok: false, guild: sv.guildId, channel: ch.channelId, error: e.message }); await log(kind.split(".")[0] === "ann" ? "announce" : kind, false, `${what} → ${ch.name || "channel " + ch.channelId} (${label(sv)}): ${e.message}`, req); }
  }
  return { posted };
}
// post an announcement; returns { ok, messageId, channel, error, posted }. Never throws.
async function postAnnouncement(a, req) {
  const s = await A.settings(), emergency = a.priority === "emergency", colour = emergency ? 0xdc2626 : a.priority === "important" ? 0xf59e0b : 0x3b82f6;
  const r = await postAll("ann." + (a.priority || "normal"), (ch) => ({
    content: emergency && ch.mentionEveryone ? "@everyone" : "",
    allowed_mentions: { parse: emergency && ch.mentionEveryone ? ["everyone"] : [] },
    embeds: [{ title: clip((emergency ? "🚨 " : "") + a.title, 250), description: clip(a.body, 3900), color: colour, footer: { text: `${s.hospital.short} EMS Command · ${a.createdByName || ""}` }, timestamp: new Date(a.publishAt || Date.now()).toISOString() }],
  }), audienceFits(a.ranks, a.department), `"${clip(a.title, 80)}"`, req).catch((e) => ({ posted: [{ ok: false, error: e.message }] }));
  if (r.skipped) return { ok: false, skipped: true };
  const good = r.posted.filter((p) => p.ok), bad = r.posted.filter((p) => !p.ok);
  return { ok: !bad.length, messageId: good[0] ? good[0].messageId : "", channel: r.posted.map((p) => p.channel).join(","), error: bad.map((p) => p.error).join(" "), posted: r.posted };
}
// a short embed for the other kinds (promotions, leave, SOP, training, events, ...). Never throws.
async function notifyKind(kind, msg, audience, req) {
  try {
    const s = await A.settings();
    return await postAll(kind, { content: "", allowed_mentions: { parse: [] }, embeds: [{ title: clip(msg.title, 250), description: msg.body ? clip(msg.body, 3900) : undefined, color: msg.color || 0x3b82f6, url: msg.link ? (process.env.EMS_SITE_URL || "https://hiicrow.site").replace(/\/$/, "") + msg.link : undefined, footer: { text: `${s.hospital.short} EMS Command` }, timestamp: new Date().toISOString() }] }, audience ? audienceFits(audience.ranks, audience.department) : null, `"${clip(msg.title, 80)}"`, req);
  } catch (e) { return { error: e.message, posted: [] }; }
}
// give the member the Discord role of their new rank and take away the old one, in every server. Never throws.
// Every change is recorded with the role set we expect Discord to report back, so the bot recognises the echo and
// never turns it into a second rank change (lib/ems/discordBot.js).
async function syncRank(user, newRankId, oldRankId, req, opts = {}) {
  const c = await cfg();
  if (!token() || !c.enabled || !user.discordId) return { skipped: true };
  const plan = [];
  for (const sv of live(c)) {
    if (opts.skipGuild && sv.guildId === String(opts.skipGuild)) continue;
    const add = sv.rankRoles[String(newRankId)] || "", rem = oldRankId ? sv.rankRoles[String(oldRankId)] || "" : "";
    if (add || rem) plan.push({ sv, add, remove: rem && rem !== add ? rem : "" });
  }
  if (!plan.length) return { skipped: true };
  const { SyncEvent } = require("../../models/ems/fivem"), crypto = require("crypto");
  const guilds = Object.fromEntries(plan.map((p) => [p.sv.guildId, { add: p.add, remove: p.remove }]));
  const ev = await SyncEvent.create({ _id: crypto.randomUUID(), syncId: opts.syncId || crypto.randomUUID(), kind: "rank", source: opts.source || "web", actor: req && req.ems ? req.ems.user._id : null, actorName: req && req.ems ? req.ems.user.fullName : opts.actorName || "", target: user._id, targetName: user.fullName, before: { rank: oldRankId ? String(oldRankId) : null }, after: { rank: String(newRankId) }, status: "applied", detail: "website → Discord role" + (plan.length > 1 ? ` (${plan.length} servers)` : ""), expect: { discordId: user.discordId, add: plan[0].add, remove: plan[0].remove, guilds, until: new Date(Date.now() + 120e3) } }).catch(() => null);
  const errors = [];
  for (const p of plan) {
    try {
      if (p.remove) await call("DELETE", `/guilds/${p.sv.guildId}/members/${user.discordId}/roles/${p.remove}`);
      if (p.add) await call("PUT", `/guilds/${p.sv.guildId}/members/${user.discordId}/roles/${p.add}`);
      await log("role", true, `${user.fullName}: rank role updated (${label(p.sv)})`, req);
    } catch (e) { errors.push(`${label(p.sv)}: ${e.message}`); await log("role", false, `${user.fullName} (${label(p.sv)}): ${e.message}`, req); }
  }
  if (errors.length && ev) await SyncEvent.updateOne({ _id: ev._id }, { $set: { status: "failed", detail: "website → Discord role: " + errors.join(" · ").slice(0, 450) } });
  return errors.length ? { ok: false, error: errors.join(" · ") } : { ok: true };
}
// a short line wherever duty messages go when someone goes on or off PHMC duty. Never throws.
const VIA = { web: "website", discord: "Discord", game: "in game", added: "command staff" };
async function dutyLog(user, on, via, st, extra = {}) {
  const h = (x) => { x = Math.round(x || 0); return `${Math.floor(x / 3600)} h ${Math.floor((x % 3600) / 60)} min`; };
  const text = on ? `🟢 **${user.fullName}** is on PHMC duty (${VIA[via] || via})` + (st && st.counting ? " · hours counting" : st && st.why && st.why.length ? ` · not counting: ${st.why.join(", ")}` : "")
    : `⚪ **${user.fullName}** is off PHMC duty (${VIA[via] || via})` + (extra.eligibleSeconds !== undefined ? ` · eligible this session: ${h(extra.eligibleSeconds)}` : "");
  try { const r = await postAll("duty", { content: text.slice(0, 1900), allowed_mentions: { parse: [] } }, null, user.fullName + (on ? " on duty" : " off duty")); return r.skipped ? { skipped: true } : { ok: r.posted.every((p) => p.ok) }; }
  catch (e) { return { ok: false, error: e.message }; }
}
function pick(c, serverId) {
  const sv = serverId ? c.servers.find((x) => x.id === String(serverId)) : c.servers[0];
  if (!sv) throw new DiscordError(serverId ? "No such server." : "Add a Discord server first.", 404);
  if (!sv.guildId) throw new DiscordError("Save the server ID first.", 400);
  return sv;
}
// the server's roles (for the rank → role pickers)
async function roles(serverId) {
  const sv = pick(await cfg(), serverId);
  const list = await call("GET", `/guilds/${sv.guildId}/roles`);
  return list.filter((r) => r.id !== sv.guildId).sort((a, b) => b.position - a.position).map((r) => ({ id: r.id, name: r.name, position: r.position, managed: !!r.managed, color: r.color }));
}
// the server's text channels, by category (for the channel pickers)
async function channels(serverId) {
  const sv = pick(await cfg(), serverId);
  const list = await call("GET", `/guilds/${sv.guildId}/channels`), cat = Object.fromEntries(list.filter((x) => x.type === 4).map((x) => [x.id, x.name]));
  return list.filter((x) => x.type === 0 || x.type === 5).sort((a, b) => (cat[a.parent_id] || "").localeCompare(cat[b.parent_id] || "") || a.position - b.position).map((x) => ({ id: x.id, name: x.name, category: cat[x.parent_id] || "" }));
}
// make a role for every rank that has none yet, most senior on top, and remember them. Needs Manage Roles, and the
// bot's own role must sit above where the new roles go (Discord's rule). Existing mappings are never changed.
async function createRankRoles(ranks, req, serverId) {
  const c = await cfg(), sv = pick(c, serverId);
  const map = Object.assign({}, sv.rankRoles), made = [];
  const existing = await roles(sv.id);
  for (const r of [...ranks].sort((a, b) => b.order - a.order)) { // least senior first, so each new role lands above the last
    if (map[String(r._id)]) continue;
    const same = existing.find((x) => x.name.toLowerCase() === r.name.toLowerCase() && !x.managed);
    if (same) { map[String(r._id)] = same.id; made.push({ rank: r.name, role: same.name, reused: true }); continue; }
    const role = await call("POST", `/guilds/${sv.guildId}/roles`, { name: r.name.slice(0, 100), color: parseInt(String(r.color || "#3b82f6").slice(1), 16) || 0, hoist: false, mentionable: false, permissions: "0" });
    map[String(r._id)] = role.id; made.push({ rank: r.name, role: role.name, reused: false });
  }
  sv.rankRoles = map; await saveServers(c.servers);
  await log("roles", true, `${label(sv)}: rank roles ${made.filter((m) => !m.reused).length} created, ${made.filter((m) => m.reused).length} matched by name`, req);
  return { made, rankRoles: map };
}
// make the member hold exactly their website rank's role among the rank roles, in every server. Never throws.
async function alignMember(user, req) {
  const c = await cfg();
  if (!token() || !c.enabled || !user.discordId) return { skipped: true };
  let did = false; const errors = [];
  for (const sv of live(c)) {
    const map = sv.rankRoles, want = map[String(user.rank)], all = new Set(Object.values(map).filter(Boolean));
    if (!all.size) continue;
    try {
      let m; try { m = await call("GET", `/guilds/${sv.guildId}/members/${user.discordId}`); } catch (e) { if (e.status === 404) continue; throw e; } // not in that server
      const extra = (m.roles || []).filter((r) => all.has(r) && r !== want), missing = want && !(m.roles || []).includes(want);
      if (!extra.length && !missing) { did = true; continue; }
      const { SyncEvent } = require("../../models/ems/fivem"), crypto = require("crypto");
      await SyncEvent.create({ _id: crypto.randomUUID(), syncId: crypto.randomUUID(), kind: "rank", source: "web", actor: req && req.ems ? req.ems.user._id : null, actorName: req && req.ems ? req.ems.user.fullName : "", target: user._id, targetName: user.fullName, after: { rank: String(user.rank) }, status: "applied", detail: `Discord roles aligned with the website (${label(sv)})`, expect: { discordId: user.discordId, add: missing ? want : "", remove: extra[0] || "", guilds: { [sv.guildId]: { add: missing ? want : "", remove: extra[0] || "" } }, until: new Date(Date.now() + 120e3) } });
      for (const r of extra) await call("DELETE", `/guilds/${sv.guildId}/members/${user.discordId}/roles/${r}`);
      if (missing) await call("PUT", `/guilds/${sv.guildId}/members/${user.discordId}/roles/${want}`);
      did = true;
    } catch (e) { errors.push(e.message); await log("role", false, `${user.fullName} (${label(sv)}): ${e.message}`, req); }
  }
  return errors.length ? { ok: false, error: errors.join(" · ") } : did ? { ok: true } : { skipped: true };
}
// set who can see each channel whose access the bot manages: the chosen ranks' roles and extra roles may view it,
// everyone else (@everyone) may not, and the bot keeps its own access. Overwrites for other roles are left alone,
// except rank roles that are no longer chosen (their "view" is taken away). Needs Manage Roles.
async function syncAccess(serverId, req) {
  const c = await cfg(), sv = pick(c, serverId);
  const me = await call("GET", "/users/@me"), rankRoleIds = new Set(Object.values(sv.rankRoles).filter(Boolean)), results = [];
  for (const ch of sv.channels) {
    if (!ch.access.manage || !ch.channelId) continue;
    const allow = new Set([...ch.access.ranks.map((r) => sv.rankRoles[r]).filter(Boolean), ...ch.access.roles]);
    const missing = ch.access.ranks.filter((r) => !sv.rankRoles[r]).length;
    try {
      const x = await call("GET", `/channels/${ch.channelId}`), ow = Object.fromEntries((x.permission_overwrites || []).map((o) => [o.id, o]));
      const put = async (id, type, a, d) => {
        if (a === 0n && d === 0n) { if (ow[id]) await call("DELETE", `/channels/${ch.channelId}/permissions/${id}`); return; }
        const o = ow[id]; if (o && BIG(o.allow) === a && BIG(o.deny) === d) return;
        await call("PUT", `/channels/${ch.channelId}/permissions/${id}`, { type, allow: a.toString(), deny: d.toString() });
      };
      const cur = (id) => [BIG(ow[id] && ow[id].allow), BIG(ow[id] && ow[id].deny)];
      { const [a, d] = cur(me.id), need = P.VIEW | P.SEND | P.EMBED | P.HISTORY | (ch.mentionEveryone ? P.EVERYONE : 0n); await put(me.id, 1, a | need, d & ~need); } // the bot first, so it never locks itself out
      for (const id of allow) { const [a, d] = cur(id), need = P.VIEW | P.HISTORY; await put(id, 0, a | need, d & ~need); }
      for (const id of rankRoleIds) if (!allow.has(id) && ow[id]) { const [a, d] = cur(id); await put(id, 0, a & ~P.VIEW, d); }
      { const [a, d] = cur(sv.guildId); await put(sv.guildId, 0, a & ~P.VIEW, d | P.VIEW); } // @everyone: hidden
      results.push({ channel: ch.channelId, name: ch.name, ok: true, roles: allow.size, note: missing ? `${missing} chosen rank(s) have no Discord role yet` : "" });
    } catch (e) { results.push({ channel: ch.channelId, name: ch.name, ok: false, error: e.status === 403 ? "The bot needs Manage Roles (and View Channel on this channel) to set who can see it." : e.message }); }
  }
  const fresh = await cfg(), t = fresh.servers.find((x) => x.id === sv.id);
  if (t) { t.access = { at: new Date(), results }; await saveServers(fresh.servers); }
  await log("access", results.every((r) => r.ok), `${label(sv)}: channel access set on ${results.filter((r) => r.ok).length} of ${results.length} channel(s)`, req);
  return results;
}
module.exports = { status, check, postAnnouncement, notifyKind, syncRank, alignMember, dutyLog, roles, channels, createRankRoles, syncAccess, call, log, cfg, live, serverByGuild, saveServers, normServer, normChannel, legacyChannels, LEGACY, KINDS, KIND_IDS, label, token, SNOW, DiscordError };
