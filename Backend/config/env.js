// Loads environment variables for BOTH ways of running the backend:
//
//   Local  (your computer):  .env.local is read FIRST, then .env fills in anything it doesn't set.
//                            Put your local-only values (e.g. a local MongoDB) in .env.local.
//   Live   (Render etc.):    there is no .env.local on the server, so only real environment variables
//                            (set in the Render dashboard) and .env are used. NODE_ENV=production
//                            also makes this file ignore .env.local completely, as a safety net.
//
// dotenv never overwrites a variable that is already set, so the first source wins.

const path = require("path");
const fs = require("fs");
const dotenv = require("dotenv");

const root = path.join(__dirname, "..");
const isProd = process.env.NODE_ENV === "production";

if (!isProd) {
  const local = path.join(root, ".env.local");
  if (fs.existsSync(local)) dotenv.config({ path: local });
}
dotenv.config({ path: path.join(root, ".env") });

// "http://localhost:5000" style summary for the startup log, without ever printing passwords
function describeDatabase(uri = process.env.MONGODB_URI || "") {
  // Parsed by hand: Atlas/replica-set URIs list several hosts, which `new URL()` rejects
  const m = /^mongodb(?:\+srv)?:\/\/(?:.*@)?(\[[^\]]+\]|[^\/:,?]+)/.exec(uri);
  const host = m ? m[1] : "unknown";
  const isLocalDb = ["localhost", "127.0.0.1", "[::1]", "0.0.0.0", "mongo", "host.docker.internal"].includes(host);
  return { host, isLocalDb };
}

module.exports = { isProd, describeDatabase };
