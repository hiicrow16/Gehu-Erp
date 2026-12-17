// The report forms, taken from SOP v5.0 Part III "Forms & Appendices" (Appendix C, D, E, G, H, I, J). Appendix A
// (radio codes) is reference only, B (FTO evaluation) lives in field training, and F (promotion requirements) in
// promotions, so they are not report forms here.
// Field types: text, textarea, check, select (options), number, month, asset (kind: Vehicle | Equipment | any).
const C = (key, label) => ({ key, label, type: "check" });
const FORMS = {
  inspection: {
    short: "INS", appendix: "C", title: "Ambulance inspection checklist", section: "§38 Fleet & Equipment Audit System", when: true,
    fields: [
      { key: "vehicle", label: "Vehicle", type: "asset", kind: "Vehicle", required: true },
      C("fuel", "Fuel level full"), C("supplies", "Medical supplies fully stocked per standard inventory"), C("lights", "Lights and sirens functional"),
      C("radio", "Radio and CAD terminal functional"), C("clean", "Exterior and interior clean, no visible damage"), C("oxygen", "Oxygen and defibrillator equipment present and charged"),
      { key: "issues", label: "Issues found", type: "textarea", hint: "Needed if any item isn't ticked." },
    ],
  },
  mci: {
    short: "MCI", appendix: "D", title: "MCI checklist", section: "§31 Advanced MCI & Triage Procedures", when: true,
    fields: [
      { key: "location", label: "Location", type: "text", required: true },
      { key: "patients", label: "Number of patients", type: "number" },
      C("declared", "Declared MCI over dispatch and requested additional units"), C("command", "Established Incident Command and assigned Triage, Treatment, Transport and Staging roles"),
      C("triage", "Triaged all patients using the START method (Section 31)"), C("support", "Requested law enforcement or fire support as needed for scene safety"),
      C("transport", "Coordinated transport order with dispatch, prioritising Red-tagged patients"), C("handover", "Gave a full handover report at the hospital for every patient transported"),
      { key: "notes", label: "Notes", type: "textarea" },
    ],
  },
  pcr: {
    short: "PCR", appendix: "E", title: "Patient care report (PCR)", section: "§29 Patient Care Report (PCR) Standards", when: true, addendaNote: "Corrections after submission are added as a dated, signed addendum, never edited into the original entry.",
    fields: [
      { key: "patient", label: "Patient name / ID", type: "text", required: true }, { key: "age", label: "Age / approx. age", type: "text" },
      { key: "complaint", label: "Chief complaint", type: "textarea", required: true }, { key: "mechanism", label: "Mechanism of injury / illness", type: "textarea" },
      { key: "vitals", label: "Vitals (on scene / en route)", type: "textarea" }, { key: "treatment", label: "Treatment given", type: "textarea", required: true },
      { key: "crew", label: "Responding unit / crew", type: "text" }, { key: "facility", label: "Receiving facility", type: "text" },
      { key: "outcome", label: "Outcome / disposition", type: "text", required: true }, { key: "refusal", label: "Refusal of care (if applicable)", type: "textarea" },
    ],
  },
  bedstatus: {
    short: "BED", appendix: "G", title: "Hospital bed status / diversion report", section: "§28 Hospital Operations, Bed Management, Transfer & Diversion", when: true, note: "Filed with dispatch immediately on any status change.",
    fields: [
      { key: "facility", label: "Facility", type: "text", required: true }, { key: "status", label: "Current status", type: "select", options: ["Green", "Yellow", "Red", "Diversion"], required: true },
      { key: "reason", label: "Reason for status", type: "textarea", required: true }, { key: "eta", label: "Estimated time to downgrade", type: "text" },
      { key: "redirect", label: "Redirect instructions for dispatch", type: "textarea" },
    ],
  },
  qa: {
    short: "QA", appendix: "H", title: "Monthly QA/QI report", section: "§36 Quality Assurance / Quality Improvement", perm: "reports.approve",
    fields: [
      { key: "month", label: "Reporting month", type: "month", required: true },
      { key: "routine", label: "Routine reviews completed", type: "number" }, { key: "focused", label: "Focused reviews completed", type: "number" }, { key: "critical", label: "Critical reviews completed", type: "number" },
      { key: "response", label: "Response-time performance summary (Section 35)", type: "textarea" }, { key: "trends", label: "Identified trends", type: "textarea" },
      { key: "training", label: "Training recommendations", type: "textarea" }, { key: "policy", label: "Policy recommendations", type: "textarea" },
    ],
  },
  aar: {
    short: "AAR", appendix: "I", title: "Incident after-action report (AAR)", section: "§42 Incident After-Action Report System", when: true, dueHours: 48, note: "Submitted within 48 hours of the incident.",
    fields: [
      { key: "incident", label: "Incident type / location", type: "text", required: true }, { key: "commander", label: "Incident commander", type: "text" },
      { key: "units", label: "Units / agencies involved", type: "textarea" }, { key: "timeline", label: "Timeline summary", type: "textarea", required: true },
      { key: "well", label: "What went well", type: "textarea" }, { key: "improve", label: "What should improve", type: "textarea" },
      { key: "safety", label: "Immediate safety concerns", type: "textarea" }, { key: "followup", label: "Follow-up actions assigned", type: "textarea" },
    ],
  },
  audit: {
    short: "AUD", appendix: "J", title: "Fleet & equipment audit log", section: "§38 Fleet & Equipment Audit System", when: true,
    fields: [
      { key: "asset", label: "Vehicle / equipment", type: "asset", kind: "any", required: true },
      { key: "auditType", label: "Audit type", type: "select", options: ["Pre-shift", "Weekly", "Monthly"], required: true },
      { key: "result", label: "Result", type: "select", options: ["Pass", "Fail", "Out of Service"], required: true },
      { key: "issues", label: "Issues found", type: "textarea" }, { key: "action", label: "Corrective action & date resolved", type: "textarea" },
    ],
  },
};
for (const [k, f] of Object.entries(FORMS)) f.key = k;

// check what a member typed against the form; returns { data, assetId, problems[] }
function clean(form, input, { submit } = {}) {
  const data = {}, problems = []; let assetId = null;
  input = input && typeof input === "object" ? input : {};
  for (const f of form.fields) {
    const v = input[f.key];
    if (f.type === "check") { data[f.key] = v === true || v === "true" || v === "on"; continue; }
    if (f.type === "number") { const n = v === "" || v === null || v === undefined ? null : Number(v); if (n !== null && (!Number.isFinite(n) || n < 0 || n > 100000)) problems.push(`${f.label}: a number from 0.`); data[f.key] = n === null || !Number.isFinite(n) ? null : Math.round(n); }
    else if (f.type === "select") { const s = String(v || ""); if (s && !f.options.includes(s)) problems.push(`${f.label}: pick one of the options.`); data[f.key] = f.options.includes(s) ? s : ""; }
    else if (f.type === "month") { const s = String(v || ""); if (s && !/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) problems.push(`${f.label}: pick a month.`); data[f.key] = /^\d{4}-(0[1-9]|1[0-2])$/.test(s) ? s : ""; }
    else if (f.type === "asset") { const s = String(v || ""); if (s && !/^[a-f0-9]{24}$/.test(s)) problems.push(`${f.label}: pick one from the list.`); data[f.key] = /^[a-f0-9]{24}$/.test(s) ? s : ""; if (data[f.key]) assetId = data[f.key]; }
    else data[f.key] = String(v === null || v === undefined ? "" : v).replace(/\r/g, "").trim().slice(0, f.type === "textarea" ? 4000 : 200);
    if (submit && f.required && (data[f.key] === "" || data[f.key] === null)) problems.push(`${f.label} is needed.`);
  }
  if (submit && form.key === "inspection" && form.fields.some((f) => f.type === "check" && !data[f.key]) && !data.issues) problems.push("Some items aren't ticked: describe the issues found.");
  if (submit && form.key === "audit" && data.result && data.result !== "Pass" && !data.issues) problems.push("Describe the issues found.");
  return { data, assetId, problems };
}
const publicForms = () => Object.values(FORMS).map((f) => ({ key: f.key, short: f.short, appendix: f.appendix, title: f.title, section: f.section, when: !!f.when, note: f.note || "", addendaNote: f.addendaNote || "", dueHours: f.dueHours || 0, perm: f.perm || "reports.create", fields: f.fields }));

module.exports = { FORMS, clean, publicForms };
