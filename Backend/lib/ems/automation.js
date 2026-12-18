// EMS automation (master plan Phase 12): "when this happens, if these conditions hold, do these actions".
// Only the triggers, fields, operators and actions listed here exist: no scripts, no code, no database queries.
// Text uses {{field}} placeholders, filled with plain text from the event (never evaluated).
const mongoose = require("mongoose");
const { Schema } = mongoose;

const TRIGGERS = {
  "call.created": { label: "A dispatch call is created", fields: { priority: "number", type: "text", source: "text", title: "text", location: "text", ref: "text" } },
  "course.passed": { label: "A member passes an academy course", fields: { course: "text", pct: "number", member: "text" } },
  "cert.expiring": { label: "A certificate expires within 14 days", fields: { title: "text", member: "text", days: "number" } },
  "stock.low": { label: "Stock reaches its minimum", fields: { item: "text", quantity: "number", minimum: "number", location: "text" } },
  "form.submitted": { label: "A form is submitted", fields: { form: "text", member: "text" } },
  "member.joined": { label: "A new member account is made", fields: { member: "text", rank: "text" } },
  "shift.swap": { label: "A shift swap is approved", fields: { shift: "text", from: "text", to: "text" } },
};
const OPS = { eq: "is", neq: "is not", gte: "is at least", lte: "is at most", contains: "contains" };
const ACTIONS = {
  notify_perm: { label: "Notify everyone holding a permission", needs: ["perm", "title"] },
  notify_member: { label: "Notify the member it's about", needs: ["title"] },
  discord: { label: "Post to a Discord channel purpose", needs: ["kind", "title"] },
  assign_course: { label: "Assign an academy course to the member", needs: ["course"] },
};

const ruleSchema = new Schema({
  name: { type: String, required: true, maxlength: 80 },
  enabled: { type: Boolean, default: true },
  trigger: { type: String, required: true },
  conditions: [{ _id: false, field: String, op: String, value: String }],
  actions: [{ _id: false, type: { type: String }, perm: String, title: String, body: String, kind: String, course: String }],
  runs: { type: Number, default: 0 }, lastRun: Date, lastError: { type: String, default: "" },
  createdByName: String, updatedByName: String,
}, { timestamps: true, collection: "emsAutomations" });
const Rule = mongoose.models.EmsAutomation || mongoose.model("EmsAutomation", ruleSchema);
const runSchema = new Schema({ rule: { type: Schema.Types.ObjectId, index: true }, ruleName: String, trigger: String, at: { type: Date, default: Date.now }, ok: Boolean, done: [String], error: String }, { collection: "emsAutomationRuns", versionKey: false });
const Run = mongoose.models.EmsAutomationRun || mongoose.model("EmsAutomationRun", runSchema);
require("./registry").add(Rule);

const fill = (t, ev) => String(t || "").replace(/\{\{\s*([a-z]+)\s*\}\}/gi, (m, k) => (!Object.prototype.hasOwnProperty.call(ev, k) || ev[k] === undefined || ev[k] === null ? "" : String(ev[k]))).slice(0, 400);
function test(c, ev, types) {
  const raw = ev[c.field], type = types[c.field]; if (raw === undefined) return false;
  if (type === "number") { const a = Number(raw), b = Number(c.value); if (!Number.isFinite(a) || !Number.isFinite(b)) return false; return c.op === "eq" ? a === b : c.op === "neq" ? a !== b : c.op === "gte" ? a >= b : c.op === "lte" ? a <= b : false; }
  const a = String(raw).toLowerCase(), b = String(c.value).toLowerCase();
  return c.op === "eq" ? a === b : c.op === "neq" ? a !== b : c.op === "contains" ? a.includes(b) : false;
}

// validate a rule coming from the editor (also used on save)
function clean(b, need, str) {
  const name = str(b.name, 80); need(name.length >= 3, "Give the rule a name.");
  const t = TRIGGERS[b.trigger]; need(t, "Pick what starts the rule.");
  const conditions = (Array.isArray(b.conditions) ? b.conditions : []).slice(0, 10).map((c) => { need(t.fields[c.field], "A condition uses a field this trigger doesn't have."); need(OPS[c.op], "Pick a comparison."); if (t.fields[c.field] === "number") need(Number.isFinite(Number(c.value)), `${c.field} needs a number.`); else need(c.op !== "gte" && c.op !== "lte", `${c.field} is text: use is, is not or contains.`); return { field: c.field, op: c.op, value: str(c.value, 80) }; });
  const actions = (Array.isArray(b.actions) ? b.actions : []).slice(0, 5).map((a) => {
    const def = ACTIONS[a.type]; need(def, "Pick an action.");
    const o = { type: a.type, perm: str(a.perm, 40), title: str(a.title, 160), body: str(a.body, 400), kind: str(a.kind, 30), course: str(a.course, 24) };
    for (const k of def.needs) need(o[k], `"${def.label}" needs ${k === "perm" ? "a permission" : k === "kind" ? "a channel purpose" : k === "course" ? "a course" : "a title"}.`);
    if (a.type === "notify_perm") need(require("./permissions").valid(o.perm), "Unknown permission.");
    if (a.type === "discord") need(require("./discord").KIND_IDS.has(o.kind), "Unknown Discord channel purpose.");
    if (a.type === "notify_member" || a.type === "assign_course") need(["course.passed", "cert.expiring", "form.submitted", "member.joined"].includes(b.trigger), "That trigger isn't about one member.");
    return o;
  });
  need(actions.length, "Add at least one action.");
  return { name, enabled: b.enabled !== false, trigger: b.trigger, conditions, actions };
}

// ev: plain values for the trigger's fields; who: the member it's about (an id), if any
async function emit(trigger, ev, who) {
  let rules; try { rules = await Rule.find({ trigger, enabled: true }).lean(); } catch (e) { return; }
  if (!rules.length) return;
  const types = TRIGGERS[trigger].fields, N = require("./notify");
  if (who && ev.member === undefined) { const u = await mongoose.model("EmsUser").findById(who).select("fullName").lean(); ev = { ...ev, member: u ? u.fullName : "" }; }
  for (const r of rules) {
    if (!r.conditions.every((c) => test(c, ev, types))) continue;
    const done = []; let error = "";
    for (const a of r.actions) {
      try {
        if (a.type === "notify_perm") { const ids = await N.holders(a.perm); await N.notify(ids, { kind: "automation", title: fill(a.title, ev), body: fill(a.body, ev) }); done.push(`notified ${ids.length}`); }
        else if (a.type === "notify_member" && who) { await N.notify(who, { kind: "automation", title: fill(a.title, ev), body: fill(a.body, ev) }); done.push("notified the member"); }
        else if (a.type === "discord") { const r2 = await require("./discord").notifyKind(a.kind, { title: fill(a.title, ev), body: fill(a.body, ev) }, {}); done.push("discord " + a.kind + (r2 && r2.posted && r2.posted.length ? "" : " (not posted: no channel or bot off)")); }
        else if (a.type === "assign_course" && who) { const { Course, Enrolment } = require("../../models/ems/academy"); const c = await Course.findOne({ _id: a.course, published: true, archived: false }).lean(); if (!c) throw new Error("course not found or not published"); await Enrolment.updateOne({ course: c._id, member: who }, { $setOnInsert: { assignedByName: "Automation: " + r.name } }, { upsert: true }); await N.notify(who, { kind: "academy", title: `Course assigned: ${c.title}`, link: "/ems/academy/" + c._id }); done.push("assigned " + c.title); }
      } catch (e) { error = e.message.slice(0, 200); }
    }
    await Rule.updateOne({ _id: r._id }, { $inc: { runs: 1 }, $set: { lastRun: new Date(), lastError: error } }).catch(() => {});
    await Run.create({ rule: r._id, ruleName: r.name, trigger, ok: !error, done, error }).catch(() => {});
  }
}
const safeEmit = (t, ev, who) => { setImmediate(() => emit(t, ev, who).catch((e) => console.error("EMS automation:", e.message))); };

module.exports = { TRIGGERS, OPS, ACTIONS, Rule, Run, clean, emit, safeEmit, fill };
