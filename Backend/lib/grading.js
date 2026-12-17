// Grades, SGPA and CGPA on the UGC 10-point scale. The grade lines come from admin Settings -> Grading.
const settings = require("./settings");
const G = settings.live.grading;

const SCALE = [["O", "O", 10], ["A+", "Ap", 9], ["A", "A", 8], ["B+", "Bp", 7], ["B", "B", 6], ["C", "C", 5], ["P", "P", 4]];
const scale = () => SCALE.map(([grade, key, points]) => ({ grade, points, from: G[key] }));
const maxFor = (subject) => ({
  internalMax: subject && Number.isInteger(subject.internalMax) ? subject.internalMax : G.internalMax,
  externalMax: subject && Number.isInteger(subject.externalMax) ? subject.externalMax : G.externalMax,
});

// percent -> { grade, points, pass }; absent from the end-semester exam is "Ab"
function gradeFor(percent, absent) {
  if (absent) return { grade: "Ab", points: 0, pass: false };
  for (const [grade, key, points] of SCALE) if (percent >= G[key]) return { grade, points, pass: true };
  return { grade: "F", points: 0, pass: false };
}

// Works out the frozen result of one row: { total, percent, grade, points }
function work(row, max) {
  const total = (row.internal || 0) + (row.absent ? 0 : row.external || 0);
  const out = max.internalMax + max.externalMax;
  const percent = Math.round((total / out) * 10000) / 100;
  return { total, percent, ...gradeFor(percent, row.absent) };
}

const round2 = (n) => Math.round(n * 100) / 100;
// Published rows of one student -> semesters with SGPA, plus CGPA. The latest published attempt of a
// subject is the one that counts. Failed subjects count with 0 points (UGC rule) until passed.
function summarize(rows) {
  const latest = new Map();
  for (const r of rows) {
    if (!r.published) continue;
    const k = String(r.subject && r.subject._id ? r.subject._id : r.subject);
    if (!latest.has(k) || latest.get(k).attempt < r.attempt) latest.set(k, r);
  }
  const sems = new Map();
  let cp = 0, cc = 0, earned = 0;
  const back = [];
  for (const r of latest.values()) {
    const s = r.semester || 0;
    if (!sems.has(s)) sems.set(s, { semester: s, subjects: [], cp: 0, cc: 0, earned: 0 });
    const x = sems.get(s), pass = !["F", "Ab"].includes(r.grade), c = r.credits || 0;
    x.subjects.push(r); x.cp += c * r.points; x.cc += c; if (pass) { x.earned += c; earned += c; } else back.push(r);
    cp += c * r.points; cc += c;
  }
  const semesters = [...sems.values()].sort((a, b) => a.semester - b.semester).map((x) => ({
    semester: x.semester, sgpa: x.cc ? round2(x.cp / x.cc) : null, credits: x.cc, earned: x.earned,
    subjects: x.subjects.sort((a, b) => String(a.subject && a.subject.code).localeCompare(String(b.subject && b.subject.code))),
  }));
  return { semesters, cgpa: cc ? round2(cp / cc) : null, credits: cc, earned, backPapers: back };
}

module.exports = { scale, maxFor, gradeFor, work, summarize };
