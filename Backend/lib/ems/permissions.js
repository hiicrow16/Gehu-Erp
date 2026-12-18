// HIICROW EMS Command: the fixed list of permissions, the starting ranks, and how a member's permissions are worked
// out. Rank and permissions are separate: a rank only brings its *default* permissions, which the Director can edit.
// The Director is a protected flag on the account, not a permission, so nobody can grant it.

const GROUPS = [
  ["Dispatch", [
    ["dispatch.view", "See the dispatch board and attach to calls"],
    ["dispatch.create", "Create emergency calls"],
    ["dispatch.manage", "Assign units, edit, cancel and reopen calls; dispatch settings"],
  ]],
  ["Public website", [
    ["web.manage", "Manage the public website: pages, medical team, city status, enquiries"],
    ["web.news", "Write newsroom articles"],
    ["web.publish", "Publish, schedule and unpublish news articles"],
    ["web.bulletin", "Manage the public bulletin board"],
  ]],
  ["Patients and certificates", [
    ["patients.view", "Search and open patient records (each opening is audited)"],
    ["patients.edit", "Create and edit patient records and encounters"],
    ["certs.issue", "Issue and revoke certificates"],
    ["med.requests", "Handle citizens' medical certificate requests (clearance, fitness) and issue them"],
  ]],
  ["Academy", [
    ["academy.view", "Take academy courses and exams"],
    ["academy.manage", "Write courses, lessons and exams; manage certifications"],
  ]],
  ["Shifts and stock", [
    ["shifts.swap", "Approve shift swaps and mark missed shifts"],
    ["inventory.view", "See stock levels"],
    ["inventory.manage", "Add stock items, record stock in and out, fleet maintenance"],
  ]],
  ["Insight and automation", [
    ["analytics.view", "See analytics dashboards"],
    ["forms.manage", "Build forms"],
    ["automation.manage", "Set up automation rules"],
    ["docs.view", "Open the document library"],
    ["docs.manage", "Add, version and remove documents"],
  ]],
  ["Personnel", [
    ["personnel.view", "View the full roster and profiles"],
    ["personnel.create", "Create staff accounts"],
    ["personnel.edit", "Edit staff details"],
    ["personnel.archive", "Archive or restore staff"],
    ["personnel.rank", "Change ranks"],
    ["personnel.departments", "Assign departments and divisions"],
    ["personnel.accounts", "Suspend, reactivate, reset passwords, sign members out"],
  ]],
  ["Duty", [
    ["duty.view", "View everyone's duty sessions"],
    ["duty.correct", "Correct duty records"],
    ["duty.shifts", "Manage shifts"],
    ["duty.config", "Configure duty requirements"],
    ["duty.export", "Export attendance"],
  ]],
  ["Announcements", [
    ["ann.create", "Create announcements"],
    ["ann.edit", "Edit announcements"],
    ["ann.delete", "Delete announcements"],
    ["ann.schedule", "Schedule announcements"],
    ["ann.emergency", "Publish emergency notices"],
  ]],
  ["SOP", [
    ["sop.view", "View the SOP"],
    ["sop.upload", "Upload SOP documents"],
    ["sop.edit", "Edit SOP drafts"],
    ["sop.publish", "Publish SOP versions"],
    ["sop.versions", "Manage SOP versions"],
  ]],
  ["Training", [
    ["training.fto", "Act as an FTO for assigned trainees"],
    ["training.assignTrainees", "Enrol trainees"],
    ["training.assignFto", "Assign FTOs"],
    ["training.edit", "Edit any training record"],
    ["training.approve", "Approve evaluations"],
    ["training.certify", "Certify FTOs"],
  ]],
  ["HR", [
    ["hr.applications", "Manage recruitment applications"],
    ["hr.leave", "Approve leave"],
    ["hr.promotions.recommend", "Recommend promotions"],
    ["hr.promotions", "Approve promotions"],
    ["hr.discipline.limited", "Issue verbal warnings"],
    ["hr.discipline", "Manage disciplinary records"],
    ["hr.awards", "Give awards and commendations"],
    ["hr.reviews", "Write performance reviews"],
    ["hr.pay", "Prepare weekly pay from duty hours and export it"],
    ["hr.pay.approve", "Approve weekly pay and mark it paid"],
  ]],
  ["Calendar", [
    ["cal.manage", "Schedule meetings and training sessions"],
  ]],
  ["Reports", [
    ["reports.view", "View all reports"],
    ["reports.create", "Create reports"],
    ["reports.approve", "Approve reports"],
    ["reports.export", "Export reports"],
  ]],
  ["Assets", [
    ["assets.view", "View vehicles and equipment"],
    ["assets.manage", "Manage vehicles and equipment"],
  ]],
  ["Integrations", [
    ["int.discord", "Manage Discord"],
    ["int.google", "Manage Google Sheets"],
    ["int.drive", "Manage Google Drive"],
    ["int.synclogs", "View sync logs"],
    ["int.fivem", "Manage FiveM game servers and duty rules"],
  ]],
  ["FiveM", [
    ["fivem.monitor", "See the FiveM monitor (who is in the game, on duty, counting)"],
    ["fivem.link", "Link and unlink members' game characters and Discord accounts"],
    ["sync.approve", "Approve or reject rank changes made in Discord"],
  ]],
  ["System", [
    ["sys.admins", "Grant and remove members' permissions"],
    ["sys.roles", "Manage roles"],
    ["sys.ranks", "Manage ranks and the hierarchy"],
    ["sys.branding", "Change hospital branding"],
    ["sys.settings", "Configure system settings"],
    ["sys.modules", "Switch modules on and off"],
    ["sys.security", "Manage security (sessions, lockouts)"],
    ["sys.audit", "View the audit log"],
  ]],
];
const ALL = GROUPS.flatMap(([, list]) => list.map(([k]) => k));
const LABEL = Object.fromEntries(GROUPS.flatMap(([, list]) => list));
const valid = (k) => ALL.includes(k);

// Starting rank defaults, from the SOP v5.0 "Rank Authority & Responsibilities Matrix" (section 33): Train → acts as an
// FTO; Promote Yes → approve, Limited → recommend; Discipline Yes → full, Limited → verbal warnings only. The SOP also
// says administrative authority comes from the chain of command, so command ranks get the HR and personnel tools.
// System and integration permissions start with the Director only. The Director can change every default.
const MEMBER = ["sop.view", "reports.create", "assets.view", "dispatch.view", "academy.view", "inventory.view", "docs.view", "patients.view", "patients.edit"];
const TRAIN = ["training.fto", "dispatch.create"];
const LIMITED = ["hr.promotions.recommend", "hr.discipline.limited"];
const COMMAND = [
  "personnel.view", "personnel.create", "personnel.edit", "personnel.archive", "personnel.rank", "personnel.departments", "personnel.accounts",
  "duty.view", "duty.correct", "duty.shifts", "duty.config", "duty.export",
  "ann.create", "ann.edit", "ann.delete", "ann.schedule", "ann.emergency",
  "sop.upload", "sop.edit", "sop.publish", "sop.versions",
  "training.fto", "training.assignTrainees", "training.assignFto", "training.edit", "training.approve", "training.certify",
  "hr.applications", "hr.leave", "hr.promotions.recommend", "hr.promotions", "hr.discipline.limited", "hr.discipline",
  "cal.manage", "reports.view", "reports.approve", "reports.export", "assets.manage",
  "fivem.monitor", "fivem.link", "sync.approve", "hr.awards", "hr.reviews",
  "dispatch.create", "dispatch.manage", "academy.manage", "certs.issue", "patients.view", "patients.edit", "shifts.swap", "inventory.manage", "analytics.view", "forms.manage", "automation.manage", "docs.manage",
  "web.news", "web.publish", "web.bulletin", "med.requests", "hr.pay",
];
const DOCTOR = ["med.requests"]; // SOP: medical examinations and certificates are done by doctors
// SOP §19: "An FTO must hold at least Paramedic or Senior Doctor rank"
const FTO_RANKS = ["Director", "Chief", "Deputy Chief", "Assistant Director", "Chief Medical Officer (CMO)", "Medical Officer", "Senior Doctor", "Lead Paramedic", "Combat Medic", "Paramedic"];
const DIVISIONS = ["Executive Command", "Medical Command", "Field Operations"];
const RANKS = [
  // name, short, division, call-sign prefix (from Pillbox_Hill_LSEMS_Roster.xlsx where it shows one), defaults
  ["Director", "DIR", 0, "X-", [...MEMBER, ...COMMAND]],
  ["Chief", "CHF", 0, "X-", [...MEMBER, ...COMMAND]],
  ["Deputy Chief", "DCH", 0, "X-", [...MEMBER, ...COMMAND]],
  ["Assistant Director", "ADR", 0, "X-", [...MEMBER, ...COMMAND]],
  ["Chief Medical Officer (CMO)", "CMO", 1, "CMO-", [...MEMBER, ...TRAIN, ...LIMITED, ...DOCTOR]],
  ["Medical Officer", "MO", 1, "MO-", [...MEMBER, ...TRAIN, ...LIMITED, ...DOCTOR]],
  ["Senior Doctor", "SDR", 1, "", [...MEMBER, ...TRAIN, ...LIMITED, ...DOCTOR]],
  ["Doctor", "DR", 1, "", [...MEMBER, ...TRAIN, ...DOCTOR]],
  ["Lead Paramedic", "LP", 2, "", [...MEMBER, ...TRAIN, "hr.discipline.limited"]],
  ["Combat Medic", "CM", 2, "", [...MEMBER, ...TRAIN]],
  ["Paramedic", "PM", 2, "", [...MEMBER, ...TRAIN]],
  ["Resident", "RES", 1, "", [...MEMBER]],
  ["Advanced EMT (AEMT)", "AEMT", 2, "", [...MEMBER]],
  ["EMT", "EMT", 2, "", [...MEMBER]],
  ["Trainee", "TRN", 2, "", [...MEMBER]],
];

// what a member may do: rank defaults + roles + own grants − own denials (the Director may do everything)
function effective(user, rank, roles) {
  if (!user) return new Set();
  if (user.isDirector) return new Set(ALL);
  const s = new Set();
  for (const k of (rank && rank.perms) || []) s.add(k);
  for (const r of roles || []) for (const k of r.perms || []) s.add(k);
  for (const k of user.grants || []) s.add(k);
  for (const k of user.denies || []) s.delete(k);
  for (const k of [...s]) if (!valid(k)) s.delete(k);
  return s;
}
module.exports = { GROUPS, ALL, LABEL, valid, RANKS, DIVISIONS, effective, FTO_RANKS };
