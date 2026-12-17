// Restore an EMS Command backup (the JSON from "Download backup" or the Google Drive folder) into a database.
//   node scripts/ems-restore.js <backup.json>              only into a database with no EMS members yet
//   node scripts/ems-restore.js <backup.json> --replace    deletes the EMS collections named in the backup first
// The database is MONGODB_URI (Backend/.env.local is read first, then .env), the same one the server uses.
// Only EMS collections (emsSomething) are touched; the college portal's data is never read or changed.
// Backups hold no passwords: after a restore, each member needs a new password link (Roster → member → Account).
const fs = require("fs");
require("../config/env");
const mongoose = require("mongoose");
const { EJSON } = mongoose.mongo.BSON;
const { describeDatabase } = require("../config/env");

(async () => {
  const file = process.argv[2], replace = process.argv.includes("--replace");
  if (!file || !fs.existsSync(file)) { console.error("Usage: node scripts/ems-restore.js <backup.json> [--replace]"); process.exit(2); }
  const data = EJSON.parse(fs.readFileSync(file, "utf8"), { relaxed: false });
  if (data.format !== "ems-command-backup" || !data.collections) { console.error("That isn't an EMS Command backup."); process.exit(2); }
  const names = Object.keys(data.collections);
  if (!names.every((n) => /^ems[A-Z][A-Za-z]+$/.test(n))) { console.error("The backup names a collection that isn't an EMS one. Stopping."); process.exit(2); }
  if (!process.env.MONGODB_URI) { console.error("MONGODB_URI isn't set."); process.exit(2); }
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;
  console.log(`Backup from ${data.createdAt}. Database: ${describeDatabase ? describeDatabase(process.env.MONGODB_URI) : db.databaseName}`);
  const existing = await db.collection("emsUsers").countDocuments().catch(() => 0);
  if (existing && !replace) { console.error(`This database already has ${existing} EMS members. Nothing was changed. Add --replace to delete the EMS data here and restore the backup instead.`); await mongoose.disconnect(); process.exit(1); }
  for (const n of names) {
    const docs = data.collections[n];
    if (replace) await db.collection(n).deleteMany({});
    if (docs.length) await db.collection(n).insertMany(docs, { ordered: false });
    console.log(`  ${n}: ${docs.length}`);
  }
  for (const n of ["emsSessions", "emsResetTokens"]) await db.collection(n).deleteMany({}).catch(() => {});
  console.log("Done. Start the server (it rebuilds the indexes), then send each member a new password link.");
  await mongoose.disconnect();
})().catch((e) => { console.error("Restore failed:", e.message); process.exit(1); });
