// Portal rules the admin office can change in the admin panel (Settings), without editing .env.
// Each rule has a default (from .env where one exists, else built in). Saved values live in the
// PortalSetting collection. `live.<group>` objects are updated in place, so modules can keep a
// reference (const RULES = settings.live.library) and always read the current values.

const PortalSetting = require("../models/PortalSetting");

const env = (k, d) => { const v = process.env[k]; return v !== undefined && String(v).trim() !== "" && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d; };

const DEFS = {
  library: {
    title: "Library",
    rules: {
      loanDays: { label: "Loan length (days)", min: 1, max: 120, def: env("LIBRARY_LOAN_DAYS", 14), help: "How long a loan lasts, and how much a renewal adds from today." },
      maxLoans: { label: "Books a student can have at once", min: 1, max: 20, def: env("LIBRARY_MAX_LOANS", 3) },
      maxRenewals: { label: "Renewals per loan", min: 0, max: 10, def: env("LIBRARY_MAX_RENEWALS", 2) },
      finePerDay: { label: "Fine per late day (₹)", min: 0, max: 100, def: env("LIBRARY_FINE_PER_DAY", 2), help: "Billed under Fees when a late book comes back. 0 = no fines." },
      holdDays: { label: "Days a reserved copy is kept", min: 1, max: 14, def: env("LIBRARY_HOLD_DAYS", 3) },
      maxHolds: { label: "Queues a student can join", min: 1, max: 10, def: 3 },
    },
  },
  certificates: {
    title: "Certificates",
    rules: {
      validDays: { label: "Valid for, by default (days)", min: 7, max: 730, def: 180, help: "Filled in when approving; can still be changed per certificate." },
      maxOpen: { label: "Requests a student can have waiting", min: 1, max: 10, def: 3 },
    },
  },
  attendance: {
    title: "Attendance",
    rules: {
      warnBelow: { label: "Warn students below (%)", min: 50, max: 95, def: 75, help: "Students under this see a warning, and teachers see them flagged." },
    },
  },
  // UGC 10-point scale. A grade is given for the total (internal + end-semester) as a percentage of the
  // subject's maximum; below the P line, or absent from the end-semester exam, is F / Ab (a back paper).
  grading: {
    title: "Grading",
    rules: {
      internalMax: { label: "Internal assessment marks", min: 0, max: 100, def: 30, help: "Default for every subject; a subject can set its own." },
      externalMax: { label: "End-semester exam marks", min: 1, max: 200, def: 70, help: "Default for every subject; a subject can set its own." },
      O: { label: "O (10 points) from (%)", min: 1, max: 100, def: 90 },
      Ap: { label: "A+ (9 points) from (%)", min: 1, max: 100, def: 80 },
      A: { label: "A (8 points) from (%)", min: 1, max: 100, def: 70 },
      Bp: { label: "B+ (7 points) from (%)", min: 1, max: 100, def: 60 },
      B: { label: "B (6 points) from (%)", min: 1, max: 100, def: 50 },
      C: { label: "C (5 points) from (%)", min: 1, max: 100, def: 45 },
      P: { label: "P (4 points), the pass mark (%)", min: 1, max: 100, def: 40, help: "Below this is F, a back paper." },
    },
    // the grade lines must go down in order
    check: (v) => {
      const order = ["O", "Ap", "A", "Bp", "B", "C", "P"], names = { O: "O", Ap: "A+", A: "A", Bp: "B+", B: "B", C: "C", P: "P" };
      for (let i = 1; i < order.length; i++) if (!(v[order[i]] < v[order[i - 1]])) return `${names[order[i]]} must start below ${names[order[i - 1]]} (${v[order[i - 1]]}%).`;
      return null;
    },
  },
};

const live = {};
for (const g of Object.keys(DEFS)) { live[g] = {}; for (const [k, r] of Object.entries(DEFS[g].rules)) live[g][k] = r.def; }

async function load() {
  const docs = await PortalSetting.find({ group: { $in: Object.keys(DEFS) } }).lean();
  for (const g of Object.keys(DEFS)) {
    const saved = (docs.find((d) => d.group === g) || {}).values || {};
    for (const [k, r] of Object.entries(DEFS[g].rules)) {
      const v = saved[k];
      live[g][k] = Number.isInteger(v) && v >= r.min && v <= r.max ? v : r.def;
    }
  }
}

// What the admin page shows
function describe(savedDocs) {
  return Object.entries(DEFS).map(([g, d]) => {
    const saved = (savedDocs.find((x) => x.group === g) || {}).values || {};
    return { group: g, title: d.title, rules: Object.entries(d.rules).map(([k, r]) => ({ key: k, label: r.label, help: r.help || "", min: r.min, max: r.max, def: r.def, value: live[g][k], changed: saved[k] !== undefined })) };
  });
}

// Checks and saves one group. values: { key: number | null }; null (or "") goes back to the default.
async function save(group, values, userId) {
  const d = DEFS[group];
  if (!d) return { error: "There's no such group of settings." };
  const doc = (await PortalSetting.findOne({ group })) || new PortalSetting({ group, values: {} });
  const next = { ...(doc.values || {}) };
  for (const [k, raw] of Object.entries(values || {})) {
    const r = d.rules[k];
    if (!r) return { error: `Unknown setting “${k}”.` };
    if (raw === null || raw === "") { delete next[k]; continue; }
    const v = Number(raw);
    if (!Number.isInteger(v) || v < r.min || v > r.max) return { error: `${r.label}: use a whole number from ${r.min} to ${r.max}.` };
    if (v === r.def) delete next[k]; else next[k] = v;
  }
  if (d.check) {
    const all = {}; for (const [k, r] of Object.entries(d.rules)) all[k] = next[k] !== undefined ? next[k] : r.def;
    const why = d.check(all); if (why) return { error: why };
  }
  doc.values = next; doc.updatedBy = userId; doc.markModified("values");
  await doc.save();
  await load();
  return { ok: true };
}

module.exports = { live, load, save, describe, DEFS, PortalSetting };
