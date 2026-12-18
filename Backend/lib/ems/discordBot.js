// The PHMC Discord bot's live connection (Discord's gateway), run inside the backend. It is the same bot as the
// REST features in discord.js (one token, DISCORD_BOT_TOKEN), and it only connects when the Director switches
// "Bot connection" on. It does three things:
//   1. slash commands (/clockin, /clockout, /duty, /myhours, ...), answered privately to the person who used them;
//   2. rank roles changed in Discord: applied to the website only if the person who changed them is an authorised,
//      linked PHMC member (checked through Discord's audit log); otherwise put back, or held for approval;
//   3. nothing else: it never reads messages (no message-content intent).
// On Render's free plan the backend sleeps after ~15 idle minutes; while the FiveM server sends its heartbeat every
// 30 seconds it stays awake. After a sleep the bot reconnects by itself (slash commands used while it slept fail in
// Discord with "the application did not respond"; nothing is recorded wrongly).
const WebSocket = require("ws");
const crypto = require("crypto");
const D = require("./discord");
const A = require("./auth");

const INTENTS_FULL = 1 | 2; // GUILDS | GUILD_MEMBERS (privileged: "Server Members Intent" in the Developer Portal)
const INTENTS_BASIC = 1;
const st = { status: "off", error: "", since: null, botId: "", botName: "", intents: 0, lastEvent: null, reconnects: 0 };
let intentNote = "";
let ws = null, hb = null, seq = null, session = null, resumeUrl = null, acked = true, stopping = false, backoff = 2000, intents = INTENTS_FULL, timer = null, retryT = null;

const want = async () => { const c = await D.cfg(); return !!(D.token() && c.enabled && c.gateway && D.live(c).length); };
function send(op, d) { if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ op, d })); }
function setStatus(s, err) { st.status = s; st.error = err || ""; st.since = new Date(); try { require("./live").toAll("discordBot", { status: s }); } catch (e) {} }

async function connect() {
  clearTimeout(retryT); stopping = false;
  if (ws) return;
  setStatus("connecting");
  let url = resumeUrl;
  if (!url) { try { url = (await D.call("GET", "/gateway/bot")).url; } catch (e) { setStatus("error", e.message); return schedule(); } }
  const sock = new WebSocket(url.replace(/\/?$/, "/") + "?v=10&encoding=json");
  ws = sock;
  sock.on("message", (raw) => { let m; try { m = JSON.parse(raw); } catch (e) { return; } onPayload(m).catch((e) => console.error("[ems] discord bot:", e.message)); });
  sock.on("close", (code) => {
    clearInterval(hb); hb = null; if (ws === sock) ws = null;
    if (stopping) return setStatus("off");
    if (code === 4004) { session = resumeUrl = null; setStatus("error", "Discord refused the bot token. Reset it and update DISCORD_BOT_TOKEN."); return; }
    if (code === 4014 && intents === INTENTS_FULL) { intents = INTENTS_BASIC; session = resumeUrl = null; intentNote = "Server Members Intent is off in the Discord Developer Portal, so rank changes made in Discord can't be seen. Slash commands still work."; return connect(); }
    if ([4007, 4009].includes(code)) { session = resumeUrl = null; }
    if ([4010, 4011, 4012, 4013].includes(code)) { setStatus("error", "Discord closed the connection (" + code + ")."); return; }
    st.reconnects++; schedule();
  });
  sock.on("error", () => {});
}
function schedule() { clearTimeout(retryT); retryT = setTimeout(() => connect(), backoff); retryT.unref(); backoff = Math.min(backoff * 2, 60e3); }
function stop() { stopping = true; clearTimeout(retryT); clearInterval(hb); hb = null; session = resumeUrl = null; if (ws) { try { ws.close(1000); } catch (e) {} ws = null; } setStatus("off"); }

async function onPayload(m) {
  if (m.s != null) seq = m.s;
  if (m.op === 10) { // hello
    clearInterval(hb); acked = true;
    hb = setInterval(() => { if (!acked) { try { ws.terminate(); } catch (e) {} return; } acked = false; send(1, seq); }, m.d.heartbeat_interval); hb.unref();
    if (session) send(6, { token: D.token(), session_id: session, seq });
    else send(2, { token: D.token(), intents, properties: { os: "linux", browser: "phmc-ems", device: "phmc-ems" } });
  } else if (m.op === 11) acked = true;
  else if (m.op === 1) send(1, seq);
  else if (m.op === 7) { try { ws.close(4000); } catch (e) {} }
  else if (m.op === 9) { if (!m.d) { session = resumeUrl = null; seq = null; } setTimeout(() => { try { ws && ws.close(4000); } catch (e) {} }, 1000 + Math.random() * 4000); }
  else if (m.op === 0) {
    st.lastEvent = new Date();
    if (m.t === "READY") {
      session = m.d.session_id; resumeUrl = m.d.resume_gateway_url; backoff = 2000; st.intents = intents;
      st.botId = m.d.user.id; st.botName = m.d.user.username; setStatus("ready", intents === INTENTS_BASIC ? intentNote : "");
      await registerCommands(m.d.application && m.d.application.id).catch((e) => D.log("commands", false, e.message));
    } else if (m.t === "RESUMED") { backoff = 2000; setStatus("ready", intents === INTENTS_BASIC ? intentNote : ""); }
    else if (m.t === "GUILD_MEMBER_UPDATE") await memberUpdate(m.d);
    else if (m.t === "INTERACTION_CREATE") await interaction(m.d);
  }
}

/* ---------- slash commands ---------- */
const COMMANDS = [
  ["clockin", "Go on PHMC EMS duty"], ["clockout", "Go off PHMC EMS duty"], ["duty", "Your duty status on every platform"],
  ["myhours", "Your eligible duty hours"], ["roster", "PHMC roster by rank"], ["staff", "Who is on duty now"],
  ["announcements", "Latest PHMC announcements"], ["sop", "Search the SOP", [{ type: 3, name: "search", description: "Words to look for", required: false, max_length: 60 }]],
  ["training", "Your training progress"], ["leave", "Your leave"], ["emsstatus", "EMS Command and game server status"],
  ["dutyreport", "Duty hours this week (command staff)", [{ type: 3, name: "week", description: "Which week", required: false, choices: [{ name: "this week", value: "this" }, { name: "last week", value: "last" }] }]],
];
async function registerCommands(appId) {
  const c = await D.cfg();
  if (!appId) return;
  const { Setting } = require("../../models/ems/core");
  const off = new Set(c.commandsOff || []);
  const all = COMMANDS.filter(([name]) => !off.has(name)).map(([name, description, options]) => ({ name, description, type: 1, options: options || [], dm_permission: false }));
  for (const sv of D.live(c)) {
    const body = c.commands === false || !sv.commands ? [] : all;
    try { await D.call("PUT", `/applications/${appId}/guilds/${sv.guildId}/commands`, body); await D.log("commands", true, `${D.label(sv)}: ` + (body.length ? `${body.length} slash commands registered` : "slash commands removed")); }
    catch (e) { await D.log("commands", false, `${D.label(sv)}: ${e.message}`); }
  }
  await Setting.updateOne({ _id: "main" }, { $set: { "discord.appId": appId, "discord.commandsAt": new Date() } }); A.settings.clear();
}
async function interaction(i) {
  if (i.type !== 2) return;
  const c = await D.cfg(), appId = i.application_id;
  await D.call("POST", `/interactions/${i.id}/${i.token}/callback`, { type: 5, data: { flags: 64 } }); // "thinking…", visible only to them
  let out;
  try {
    const sv = D.serverByGuild(c, i.guild_id);
    if (!sv || !sv.commands || c.commands === false) out = { content: "This bot only answers in the PHMC servers set up on EMS Command." };
    else if ((c.commandsOff || []).includes(i.data.name)) out = { content: "Command staff have switched this command off. Use the website instead." };
    else out = await require("./discordCommands").run(i.data.name, i.data.options || [], (i.member && i.member.user) || i.user || {});
  } catch (e) { out = { content: "Something went wrong. Try again, or use the website." }; console.error("[ems] slash command:", e.message); }
  out.allowed_mentions = { parse: [] };
  await D.call("PATCH", `/webhooks/${appId}/${i.token}/messages/@original`, out);
}

/* ---------- rank roles changed in Discord ---------- */
const snowTime = (id) => Number((BigInt(id) >> 22n) + 1420070400000n);
async function memberUpdate(d) {
  const c = await D.cfg(), sv = D.serverByGuild(c, d.guild_id);
  if (!sv || !d.user || d.user.bot) return;
  const { User, Rank } = require("../../models/ems/core");
  const { SyncEvent } = require("../../models/ems/fivem");
  const R = require("./ranks");
  const user = await User.findOne({ discordId: d.user.id });
  if (!user) return; // not a linked PHMC member
  const map = sv.rankRoles, roleToRank = Object.fromEntries(Object.entries(map).filter(([, r]) => r).map(([k, r]) => [r, k]));
  const held = (d.roles || []).filter((r) => roleToRank[r]), mine = map[String(user.rank)];
  const others = held.filter((r) => r !== mine);
  if (!others.length) return; // nothing new (consistent, or a rank role only removed: never demote to nothing)
  // our own change coming back (website → Discord): ignore
  const echo = await SyncEvent.findOne({ kind: "rank", "expect.discordId": d.user.id, "expect.until": { $gt: new Date() }, status: { $in: ["applied", "echo"] } }).sort({ at: -1 }).lean();
  // (only a role the bot itself added; a role it removed showing up again is a person adding it back)
  const echoAdd = echo ? ((echo.expect.guilds && echo.expect.guilds[sv.guildId]) || (echo.expect.guilds ? {} : echo.expect)).add : "";
  if (echoAdd && others.every((r) => r === echoAdd)) return;
  const base = { _id: crypto.randomUUID(), syncId: crypto.randomUUID(), kind: "rank", source: "discord", target: user._id, targetName: user.fullName, before: { rank: String(user.rank) } };
  if (others.length > 1) return SyncEvent.create({ ...base, status: "ignored", detail: "more than one rank role added at once; fix the roles in Discord" });
  const newRank = await Rank.findById(roleToRank[others[0]]).lean();
  if (!newRank) return;
  base.after = { rank: String(newRank._id), rankName: newRank.name, role: others[0], oldRole: mine || "", guild: sv.guildId, server: D.label(sv) };
  if (!c.rankFromDiscord) return SyncEvent.create({ ...base, status: "ignored", detail: "Discord → website rank sync is off" });
  // who did it: Discord's audit log (needs the bot's View Audit Log permission)
  let actorDiscord = "";
  try {
    const log = await D.call("GET", `/guilds/${sv.guildId}/audit-logs?action_type=25&limit=15`);
    const e = (log.audit_log_entries || []).find((x) => x.target_id === d.user.id && Date.now() - snowTime(x.id) < 90e3 && (x.changes || []).some((ch) => ch.key === "$add" && (ch.new_value || []).some((r) => r.id === others[0])));
    actorDiscord = e ? e.user_id : "";
  } catch (e) { /* no audit-log access: held for approval below */ }
  if (actorDiscord && actorDiscord === st.botId) return; // the bot itself (a revert or website sync)
  const actor = actorDiscord ? await User.findOne({ discordId: actorDiscord }) : null;
  base.actor = actor ? actor._id : null; base.actorName = actor ? actor.fullName : ""; base.actorDiscord = actorDiscord;
  if (!actorDiscord || !actor) { // can't tell reliably who did it: a person on the website decides
    await SyncEvent.create({ ...base, status: "pending", detail: actorDiscord ? "changed by a Discord account that isn't linked to a PHMC member" : "couldn't see who changed it (bot needs View Audit Log)" });
    const N = require("./notify");
    return N.safe(N.holders("sync.approve").then((ids) => N.notify(ids, { kind: "sync", title: `Approve a rank change from Discord: ${user.fullName} → ${newRank.name}`, body: "Someone gave this rank role in Discord. It isn't applied until it's approved.", link: "/ems/admin/sync", urgent: false })));
  }
  let why = await R.mayChange(actor, user, newRank);
  if (!why && sv.adminRoles.length) {
    const m = await D.call("GET", `/guilds/${sv.guildId}/members/${actorDiscord}`).catch(() => null);
    if (!m || !(m.roles || []).some((r) => sv.adminRoles.includes(r))) why = `${actor.fullName} doesn't have an authorised Discord admin role`;
  }
  if (why) {
    await SyncEvent.create({ ...base, status: "rejected", detail: why + "; the role was put back" });
    await putBack(user, others[0], mine, sv);
    await D.log("rank", false, `${user.fullName}: Discord rank change by ${actor.fullName} refused (${why})`);
    return;
  }
  await R.applyFromDiscord(user, newRank, actor, "", base.syncId, sv.guildId);
  await SyncEvent.create({ ...base, status: "applied", detail: "Discord → website" });
  if (mine) await removeRole(user, mine, sv, base.syncId); // the old rank role goes, so one rank role remains
  await D.log("rank", true, `${user.fullName} is now ${newRank.name} (changed in Discord by ${actor.fullName})`);
}
async function expectChange(user, add, remove, syncId, guild) {
  const { SyncEvent } = require("../../models/ems/fivem");
  await SyncEvent.create({ _id: crypto.randomUUID(), syncId: syncId || crypto.randomUUID(), kind: "rank", source: "system", target: user._id, targetName: user.fullName, status: "echo", detail: "the bot fixing roles (its own change, ignored when Discord reports it back)", expect: { discordId: user.discordId, add: add || "", remove: remove || "", guilds: guild ? { [guild]: { add: add || "", remove: remove || "" } } : undefined, until: new Date(Date.now() + 120e3) } });
}
// sv: the Discord server (from D.cfg().servers) the role is in
async function removeRole(user, role, sv, syncId) { await expectChange(user, "", role, syncId, sv.guildId); await D.call("DELETE", `/guilds/${sv.guildId}/members/${user.discordId}/roles/${role}`).catch((e) => D.log("rank", false, e.message)); }
async function putBack(user, wrongRole, rightRole, sv) {
  await expectChange(user, rightRole, wrongRole, null, sv.guildId);
  await D.call("DELETE", `/guilds/${sv.guildId}/members/${user.discordId}/roles/${wrongRole}`).catch((e) => D.log("rank", false, e.message));
  if (rightRole) await D.call("PUT", `/guilds/${sv.guildId}/members/${user.discordId}/roles/${rightRole}`).catch((e) => D.log("rank", false, e.message));
}

// settings can change at any time: connect or disconnect to match
async function tick() { try { const w = await want(); if (w && !ws && st.status !== "connecting") { intents = INTENTS_FULL; intentNote = ""; connect(); } else if (!w && ws) stop(); } catch (e) {} }
function start() { if (!timer) { timer = setInterval(tick, 30e3); timer.unref(); setTimeout(tick, 3000).unref(); } }
const status = () => ({ ...st, running: !!ws });
module.exports = { start, stop, tick, status, registerCommands, memberUpdate, putBack, removeRole, COMMANDS };
