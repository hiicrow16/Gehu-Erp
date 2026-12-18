// PHMC application test: the questions every applicant answers on /ems/apply, edited in the Public Website Manager
// (Recruitment) and published with the website. Types: short, long, choice, yesno. A choice question may mark one
// right answer; those are scored on the server and the right answers are never sent to the applicant.
//
// Text format used by the editor (one line each):
//   # Section title
//   [choice*] Question text        (* = must be answered)
//   + right option                 (choice only; at most one +)
//   - other option
const crypto = require("crypto");
const TYPES = ["short", "long", "choice", "yesno"];
const MAX_Q = 40;

const DEFAULT_TEXT = `# About you (out of character)
[yesno*] Do you have a working microphone, and can you use push-to-talk properly?
[yesno*] Have you read the server rules and agree to follow the PHMC SOP once accepted?
[short*] How many hours a week can you usually play on the server?
[choice*] How long have you been playing GTA roleplay?
- Less than a month
- 1 to 6 months
- 6 months to a year
- More than a year
# Your character
[long*] Give a short backstory for your character and why they decided to become a medic.
[short] Did your character have any medical training before joining PHMC? If so, what?
# Medical knowledge
[choice*] You are the first unit at a road crash. What do you do first?
+ Check that the scene is safe for you and your partner
- Start CPR on the closest person
- Put every patient in the ambulance straight away
- Take photos for the report
[choice*] A patient is unresponsive and not breathing normally. What do you do?
+ Call for backup and start chest compressions at once
- Wait a minute to see if they wake up
- Give them water
- Sit them upright against a wall
[choice*] What is the right rate for chest compressions in adult CPR?
+ 100 to 120 per minute
- 40 to 60 per minute
- 60 to 80 per minute
- 150 to 180 per minute
[choice*] A patient is bleeding heavily from a leg wound. What comes first?
+ Firm direct pressure, then a tourniquet above the wound if it doesn't stop
- Wash the wound with water
- Give painkillers
- Lift the patient's head
[choice*] A rider was thrown off a bike and has neck pain. How do you move them?
+ Keep the head and neck still and use a collar and a spine board
- Help them stand and walk to the ambulance
- Drag them by the arms to the side of the road
- Leave them until police arrive
[choice*] At a scene with several patients, who do you treat first?
+ The patient with a life-threatening problem you can fix right now
- The loudest patient
- The person who called EMS
- Whoever is closest to the ambulance
[choice*] On PHMC dispatch, what does a Priority 1 call mean?
+ Life-threatening: respond at once with lights and sirens
- A non-urgent transfer
- Paperwork only
- A call that can wait until the end of the shift
# Roleplay scenarios
[long*] You arrive at a shooting and the shooter may still be nearby. Police haven't cleared the area yet. Describe what you do and say, step by step.
[long*] A patient you treated refuses to go to hospital and starts insulting you. How do you roleplay it?
[long*] In your own words, what are metagaming and powergaming? Give one example of each that a medic might be tempted into.
[yesno*] Will you stay in character on duty and take out-of-character problems to a supervisor on Discord instead of in the city?`;

function parse(text) {
  const out = []; let section = "", cur = null;
  const lines = String(text || "").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim(); if (!l) continue;
    const bad = (m) => { const e = new Error(`Line ${i + 1}: ${m}`); e.status = 400; throw e; };
    if (l.startsWith("#")) { section = l.replace(/^#+\s*/, "").slice(0, 80); cur = null; continue; }
    const m = l.match(/^\[(\w+)(\*?)\]\s*(.+)$/);
    if (m) {
      if (!TYPES.includes(m[1])) bad(`"${m[1]}" isn't a question type (short, long, choice, yesno).`);
      cur = { id: "q" + (out.length + 1), section, type: m[1], required: m[2] === "*", text: m[3].slice(0, 300), options: [], correct: null };
      out.push(cur); continue;
    }
    if (/^[+-]\s*/.test(l)) {
      if (!cur || cur.type !== "choice") bad("an option (+ or -) must follow a [choice] question.");
      const opt = l.replace(/^[+-]\s*/, "").slice(0, 200); if (!opt) bad("empty option.");
      if (l[0] === "+") { if (cur.correct !== null) bad("only one right answer (+) per question."); cur.correct = cur.options.length; }
      cur.options.push(opt); continue;
    }
    bad("start the line with #, [type], + or -.");
  }
  if (out.length > MAX_Q) { const e = new Error(`At most ${MAX_Q} questions.`); e.status = 400; throw e; }
  for (const q of out) if (q.type === "choice" && (q.options.length < 2 || q.options.length > 8)) { const e = new Error(`"${q.text.slice(0, 50)}": a choice question needs 2 to 8 options.`); e.status = 400; throw e; }
  return out;
}
function toText(qs) {
  let s = "", sec = null;
  for (const q of qs) {
    if (q.section !== sec) { if (q.section) s += `# ${q.section}\n`; sec = q.section; }
    s += `[${q.type}${q.required ? "*" : ""}] ${q.text}\n`;
    if (q.type === "choice") q.options.forEach((o, i) => { s += `${i === q.correct ? "+" : "-"} ${o}\n`; });
  }
  return s.trim();
}
const DEFAULT = () => parse(DEFAULT_TEXT);
const version = (qs) => crypto.createHash("sha256").update(JSON.stringify(qs.map((q) => [q.id, q.type, q.text, q.options]))).digest("hex").slice(0, 12);
// what the applicant's browser gets: no right answers
const publicView = (qs) => ({ version: version(qs), questions: qs.map((q) => ({ id: q.id, section: q.section, type: q.type, required: q.required, text: q.text, options: q.type === "choice" ? q.options : undefined })) });

// check the answers against the published questions and score the choice questions that have a right answer
function grade(qs, answers, ver) {
  const fail = (m) => { const e = new Error(m); e.status = 400; throw e; };
  if (!qs.length) return { answers: [], score: null };
  if (ver !== version(qs)) fail("The application questions changed while you were filling them in. Reload the page (your answers above stay in this tab only).");
  const a = answers && typeof answers === "object" ? answers : {};
  let right = 0, total = 0; const out = [];
  for (const q of qs) {
    let v = a[q.id]; v = v === undefined || v === null ? "" : String(v).trim();
    if (q.type === "yesno" && v && !["Yes", "No"].includes(v)) fail(`"${q.text.slice(0, 60)}": answer Yes or No.`);
    if (q.type === "choice" && v && !q.options.includes(v)) fail(`"${q.text.slice(0, 60)}": pick one of the options.`);
    v = v.slice(0, q.type === "long" ? 2000 : 300);
    if (q.required && !v) fail(`Please answer: "${q.text.slice(0, 80)}"`);
    if (q.type === "long" && q.required && v.length < 20) fail(`"${q.text.slice(0, 60)}": write a little more (20 characters or more).`);
    const row = { section: q.section, type: q.type, question: q.text, answer: v };
    if (q.type === "choice" && q.correct !== null) { total++; row.right = v === q.options[q.correct]; row.rightAnswer = q.options[q.correct]; if (row.right) right++; }
    out.push(row);
  }
  return { answers: out, score: total ? { right, total } : null };
}
module.exports = { parse, toText, DEFAULT, DEFAULT_TEXT, publicView, grade, version, TYPES };
