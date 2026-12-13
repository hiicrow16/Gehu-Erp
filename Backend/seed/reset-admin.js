// Forgot the admin login? Shows the admin usernames and sets a new password.
//   npm run reset:admin         the database on this computer (.env.local)
//   npm run reset:admin:live    the live site's database (.env)
// The password is typed here, hidden, and only its bcrypt hash is stored.
if (process.argv.includes("--live")) process.env.NODE_ENV = "production"; // makes config/env ignore .env.local
const { describeDatabase } = require("../config/env");
const mongoose = require("mongoose");
const readline = require("readline");
const User = require("../models/User");

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
let hide = false;
const write = rl._writeToOutput;
if (write) rl._writeToOutput = function (s) { if (!hide) write.call(rl, s); };
const lines = [], waiting = [];
rl.on("line", (l) => (waiting.length ? waiting.shift()(l) : lines.push(l)));
let closed = false;
rl.on("close", () => { closed = true; if (waiting.length) process.exit(0); }); // Ctrl+C
const ask = (text, secret) => new Promise((done) => {
  process.stdout.write(text);
  hide = !!secret;
  const got = (l) => { if (secret) { hide = false; process.stdout.write("\n"); } done(l); };
  if (lines.length) got(lines.shift()); else if (closed) process.exit(0); else waiting.push(got);
});

async function run() {
  const live = process.argv.includes("--live"), db = describeDatabase();
  if (live && db.isLocalDb) throw new Error("Backend/.env points to this computer, not to the live database.");
  if (!live && !db.isLocalDb) throw new Error("This is not a local database. Use: npm run reset:admin:live");
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  const admins = await User.find({ role: "admin" }).sort({ createdAt: 1 });
  if (!admins.length) throw new Error("There is no admin account here yet. Run: npm run seed:admin");

  console.log(`\nAdmin accounts in the ${live ? "LIVE" : "local"} database:`);
  admins.forEach((a, i) => console.log(`  ${i + 1}. ${a.username}${a.isActive === false ? " (switched off)" : ""}`));
  let user = admins[0];
  if (admins.length > 1) user = admins[Number(await ask("\nWhich one? Type its number: ")) - 1];
  if (!user) throw new Error("No such number. Nothing was changed.");

  const first = await ask(`\nNew password for "${user.username}" (at least 10 characters; nothing shows while you type).\nPress Enter on its own to change nothing: `, true);
  if (!first) { console.log("Nothing was changed."); return; }
  if (first.length < 10 || first.length > 72) throw new Error("It must have 10 to 72 characters. Nothing was changed.");
  if ((await ask("Type it again: ", true)) !== first) throw new Error("The two didn't match. Nothing was changed.");
  user.password = first; // hashed by the User model
  await user.save();
  console.log(`\nDone. Sign in as "${user.username}" with the new password.`);
}

run().then(() => process.exit(0)).catch((e) => { console.error("\n" + e.message); process.exit(1); });
