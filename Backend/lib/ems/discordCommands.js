// What each slash command answers. Every answer is private to the person who asked (ephemeral), and every number
// comes from the same backend services the website uses (the duty engine for hours). The person must have their
// Discord account linked to a PHMC EMS account (Discord ID on their profile).
const { User, Rank } = require("../../models/ems/core");
const { Duty } = require("../../models/ems/ops");
const { FiveMServer, Connection } = require("../../models/ems/fivem");
const A = require("./auth");
const T = require("./time");
const E = require("./dutyEngine");

const SITE = () => (process.env.EMS_SITE_URL || "https://hiicrow.site").replace(/\/$/, "");
const h = (s) => { s = Math.max(0, Math.round(s || 0)); const H = Math.floor(s / 3600), M = Math.floor((s % 3600) / 60); return `${H} h ${String(M).padStart(2, "0")} min`; };
const yes = (b) => (b ? "✅" : "❌");
const embed = (title, fields, desc) => ({ embeds: [{ title: String(title).slice(0, 250), description: desc ? String(desc).slice(0, 3900) : undefined, color: 0x2563eb, fields: (fields || []).slice(0, 25).map(([name, value, inline]) => ({ name: String(name).slice(0, 250), value: String(value || "-").slice(0, 1000), inline: inline !== false })) }] });
const say = (text) => ({ content: String(text).slice(0, 1900) });

async function member(discordUser) {
  if (!discordUser || !discordUser.id) return { error: "Couldn't tell who you are." };
  const u = await User.findOne({ discordId: String(discordUser.id), archived: false });
  if (!u) return { error: "Your Discord account isn't linked to a PHMC EMS account. Ask command staff to add your Discord ID to your profile." };
  const ctx = await A.load(u);
  return { u, rank: ctx.rank, perms: ctx.perms };
}
const sum = (list, from, to, now) => list.reduce((s, d) => s + T.overlap(+d.start, +(d.end || now), +from, +to), 0);

async function run(name, options, discordUser) {
  const opt = Object.fromEntries((options || []).map((o) => [o.name, o.value]));
  if (name === "emsstatus") return emsStatus();
  const m = await member(discordUser);
  if (m.error) return say(m.error);
  const { u, rank, perms } = m;
  const s = await A.settings(), tz = s.timezone || "Asia/Kolkata", now = new Date();
  switch (name) {
    case "clockin": {
      try {
        const r = await E.clockIn(u, "discord", u);
        const counting = r.state && r.state.counting;
        return say(counting ? "✅ PHMC EMS duty activated. Your eligible hours are counting." : r.state && r.state.fivem !== "connected"
          ? "✅ PHMC EMS duty activated. Your eligible duty hours will begin when you connect to the FiveM RP server and meet the duty requirements."
          : `✅ PHMC EMS duty activated. Not counting yet: ${(r.state.why || []).join(", ")}.`);
      } catch (e) { if (e instanceof E.DutyError) return say(e.message); throw e; }
    }
    case "clockout": {
      try { const r = await E.clockOut(u, "discord", u); return say(`⏹️ PHMC EMS duty ended. On duty ${h(r.seconds)} · eligible (counted in the game) ${h(r.eligibleSeconds)}.`); }
      catch (e) { if (e instanceof E.DutyError) return say(e.message); throw e; }
    }
    case "duty": {
      const st = await E.state(u._id), seg = st.countingSince ? (now - new Date(st.countingSince)) / 1000 : 0;
      return embed(`${u.fullName} · ${rank ? rank.name : ""}`, [
        ["PHMC duty", st.emsDuty ? `ON (${E.VIA[st.via] || st.via})` : "OFF"], ["FiveM", st.fivem === "connected" ? `Connected${st.server ? " · " + st.server : ""}` : st.fivem === "stale" ? "Server not reporting" : "Offline"],
        ["Framework", st.framework || "-"], ["Job", st.job ? `${st.job} (${st.grade})` : "-"], ["Job duty", st.jobDuty == null ? "-" : st.jobDuty ? "ON" : "OFF"],
        ["Eligible", st.counting ? `Counting · ${h(seg)}` : "Not counting"],
      ], st.counting || !st.emsDuty ? "" : "Not counting because: " + st.why.join(", ") + ".");
    }
    case "myhours": {
      const day = T.startOfDay(now, tz), week = T.startOfWeek(now, tz), month = T.fromKey(T.dayKey(now, tz).slice(0, 8) + "01", tz) || day;
      const all = await E.intervals({ users: [u._id], now });
      const recent = (await E.intervals({ users: [u._id], from: T.addDays(day, -30, tz), now })).sort((a, b) => b.start - a.start).slice(0, 5);
      const counts = await E.countsFrom();
      return embed(`Eligible hours · ${u.fullName}`, [
        ["Today", h(sum(all, day, now, now))], ["This week", h(sum(all, week, now, now))], ["This month", h(sum(all, month, now, now))], ["Total", h(sum(all, new Date(0), now, now))],
        ["Recent", recent.length ? recent.map((d) => `${new Date(d.start).toLocaleString("en-GB", { timeZone: tz, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} · ${h(((d.end ? +d.end : +now) - +d.start) / 1000)}${d.kind && d.kind !== "duty" ? " · " + d.kind : ""}`).join("\n") : "Nothing yet", false],
      ], counts === "game" ? "Only time on PHMC duty while verified in the FiveM server counts." : "Hours from PHMC duty (FiveM verification isn't required yet).");
    }
    case "roster": {
      const [ranks, users] = await Promise.all([Rank.find().sort({ order: 1 }).lean(), User.find({ archived: false, status: { $in: ["Active", "On Leave", "Inactive"] } }).select("rank status").lean()]);
      const lines = ranks.map((r) => { const n = users.filter((x) => String(x.rank) === String(r._id)); return n.length ? `**${r.name}**: ${n.length}${n.some((x) => x.status === "On Leave") ? ` (${n.filter((x) => x.status === "On Leave").length} on leave)` : ""}` : ""; }).filter(Boolean);
      return embed("PHMC roster", [], (lines.join("\n") || "No members yet.") + `\n\nFull roster: ${SITE()}/ems/roster`);
    }
    case "staff": {
      const on = await Duty.find({ open: true }).populate("user", "fullName callSign rank").lean();
      const rows = [];
      for (const d of on.filter((x) => x.user)) { const st = await E.state(d.user._id); rows.push(`${st.counting ? "🟢" : "🟡"} ${d.user.callSign ? d.user.callSign + " " : ""}${d.user.fullName}${st.fivem === "connected" ? " · in game" : ""}`); }
      return embed(`On PHMC duty: ${rows.length}`, [], rows.join("\n") || "Nobody is on duty right now.");
    }
    case "announcements": {
      const { Announcement } = require("../../models/ems/comms");
      const list = await Announcement.find({ archived: false, publishAt: { $lte: now }, $and: [{ $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }, { $or: [{ ranks: { $size: 0 } }, { ranks: u.rank }] }, { $or: [{ department: null }, { department: u.department || null }] }] }).sort({ pinned: -1, publishAt: -1 }).limit(5).lean();
      return embed("Latest announcements", list.map((a) => [`${a.priority === "emergency" ? "🚨 " : a.pinned ? "📌 " : ""}${a.title}`, String(a.body).slice(0, 300), false]), list.length ? `${SITE()}/ems/announcements` : "No announcements.");
    }
    case "sop": {
      const { Sop } = require("../../models/ems/knowledge");
      const sop = await Sop.findOne({ status: "published" }).lean();
      if (!sop) return say("No SOP is published yet.");
      const q = String(opt.search || "").trim().toLowerCase();
      if (!q) return say(`📘 ${sop.title} v${sop.version}${sop.effective ? " (effective " + sop.effective + ")" : ""}: ${SITE()}/ems/sop`);
      const hits = sop.sections.filter((x) => (x.title + " " + x.blocks.map((b) => b.text || "").join(" ")).toLowerCase().includes(q)).slice(0, 8);
      return embed(`SOP v${sop.version}: "${q}"`, [], hits.length ? hits.map((x) => `§${x.number || "-"} ${x.title}`).join("\n") + `\n\n${SITE()}/ems/sop` : "Nothing found.");
    }
    case "training": {
      const { Training } = require("../../models/ems/knowledge");
      const t = await Training.findOne({ trainee: u._id }).sort({ updatedAt: -1 }).populate("fto", "fullName").lean();
      if (!t) return say("You have no training record.");
      const done = (t.checklist || []).filter((c) => c.done).length;
      return embed("Your training", [["Status", t.status], ["FTO", t.fto ? t.fto.fullName : "-"], ["Checklist", `${done} of ${(t.checklist || []).length}`]]);
    }
    case "leave": {
      const { Leave } = require("../../models/ems/hr");
      const list = await Leave.find({ user: u._id }).sort({ createdAt: -1 }).limit(5).lean();
      return embed("Your leave", list.map((l) => [`${l.from} → ${l.to} (${l.days} days)`, l.status, false]), list.length ? `Request leave: ${SITE()}/ems/leave` : `No leave yet. Request it: ${SITE()}/ems/leave`);
    }
    case "dutyreport": {
      if (!perms.has("duty.view")) return say("Only command staff with duty access can see the duty report.");
      let from = T.startOfWeek(now, tz); if (opt.week === "last") from = T.addDays(from, -7, tz);
      const to = opt.week === "last" ? T.startOfWeek(now, tz) : now;
      const [list, users] = await Promise.all([E.intervals({ from, to, now }), User.find({ archived: false, status: { $nin: ["Terminated", "Pending Approval"] } }).select("fullName callSign").lean()]);
      const rows = users.map((x) => ({ x, s: sum(list.filter((d) => String(d.user) === String(x._id)), from, to, now) })).sort((a, b) => b.s - a.s);
      return embed(`Duty hours · ${opt.week === "last" ? "last week" : "this week"}`, [], rows.slice(0, 25).map((r) => `${r.x.callSign ? r.x.callSign + " " : ""}${r.x.fullName}: ${h(r.s)}`).join("\n") + `\n\nTotal: ${h(rows.reduce((a, r) => a + r.s, 0))} · ${SITE()}/ems/duty/admin`);
    }
    default: return say("Unknown command.");
  }
}

async function emsStatus() {
  const s = (await A.settings()).fivem || {};
  const servers = await FiveMServer.find({ active: true }).lean();
  const [onDuty, counting, inGame] = await Promise.all([Duty.countDocuments({ open: true }), require("../../models/ems/fivem").Segment.countDocuments({ open: true }), Connection.countDocuments({ open: true, user: { $ne: null } })]);
  return embed("PHMC EMS Command status", [
    ["Website", "Online"], ["PHMC duty", String(onDuty)], ["Counting hours", String(counting)], ["Staff in game", String(inGame)],
    ["Game servers", servers.length ? servers.map((v) => `${v.stale ? "🔴" : "🟢"} ${v.name}${v.framework ? " (" + v.framework + ")" : ""}`).join("\n") : "None registered", false],
    ["Hours count from", s.requireFiveM ? "Verified FiveM duty only" : "PHMC duty (FiveM not required yet)", false],
  ]);
}
module.exports = { run };
