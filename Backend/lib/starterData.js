// Starter departments and programmes for a brand-new database. The programmes are the ones on the public
// application form (Frontend/apply.html), so an approved applicant always has a course to be placed in.
// Codes and durations are ordinary defaults: check them and edit any of them in the admin panel.
// Subjects, teachers and dates are NOT guessed here - the college has to supply those.

const departments = [
  { name: "Computer Science & Engineering", code: "CSE" },
  { name: "Computer Applications", code: "CA" },
  { name: "Management & Commerce", code: "MGMT" },
  { name: "Hospitality & Hotel Management", code: "HM" },
  { name: "Journalism & Mass Communication", code: "JMC" },
];

const D = Object.fromEntries(departments.map((d) => [d.code, d.name]));
const courses = [
  ["B.Tech", "BTECH-CSE", "CSE", 4],
  ["B.Tech CSE (Hons)", "BTECH-CSE-H", "CSE", 4],
  ["B.Tech AI & Data Science", "BTECH-AIDS", "CSE", 4],
  ["M.Tech CSE", "MTECH-CSE", "CSE", 2],
  ["BCA", "BCA", "CA", 3],
  ["BCA AI & Data Science", "BCA-AIDS", "CA", 3],
  ["B.Sc IT", "BSC-IT", "CA", 3],
  ["B.Sc Animation & Gaming", "BSC-AG", "CA", 3],
  ["MCA", "MCA", "CA", 2],
  ["BBA", "BBA", "MGMT", 3],
  ["BBA Business Analytics", "BBA-BA", "MGMT", 3],
  ["BBA (Hons) E-commerce & Digital Marketing", "BBA-EDM", "MGMT", 4],
  ["BBA (Hons) Artificial Intelligence", "BBA-AI", "MGMT", 4],
  ["MBA", "MBA", "MGMT", 2],
  ["B.Com (Hons)", "BCOM-H", "MGMT", 3],
  ["B.Com (Hons) with Research", "BCOM-HR", "MGMT", 4],
  ["B.Com (Hons) International Finance", "BCOM-IF", "MGMT", 3],
  ["BHM", "BHM", "HM", 4],
  ["B.Sc Hotel Management", "BSC-HM", "HM", 3],
  ["BJMC", "BJMC", "JMC", 3],
].map(([name, code, dept, durationYears]) => ({ name, code, department: D[dept], durationYears }));

module.exports = { departments, courses };
