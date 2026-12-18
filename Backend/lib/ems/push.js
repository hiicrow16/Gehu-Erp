// Phone and desktop push notifications for EMS Command (the installable app, Frontend/ems/sw.js).
// Every bell notification is also pushed to the devices the member turned push on for. The VAPID key pair is made
// once and kept in the database (emsKeys), so there is nothing to configure; the private key never leaves the server.
// A push carries only the notification's title, short text and link, like the bell.
const mongoose = require("mongoose");
const webpush = require("web-push");
const { Key } = require("./totp");

const subSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "EmsUser", required: true, index: true },
  endpoint: { type: String, required: true, unique: true, maxlength: 1000 },
  keys: { p256dh: { type: String, maxlength: 200 }, auth: { type: String, maxlength: 100 } },
  device: { type: String, default: "", maxlength: 120 },
  lastOk: { type: Date, default: null }, fails: { type: Number, default: 0 },
}, { timestamps: true, collection: "emsPushSubs" });
const Sub = mongoose.models.EmsPushSub || mongoose.model("EmsPushSub", subSchema);

let vapid = null;
async function keys() {
  if (vapid) return vapid;
  let k = await Key.findById("vapid").lean();
  if (!k) { const v = webpush.generateVAPIDKeys(); await Key.updateOne({ _id: "vapid" }, { $setOnInsert: { key: JSON.stringify(v) } }, { upsert: true }); k = await Key.findById("vapid").lean(); }
  vapid = JSON.parse(k.key);
  return vapid;
}
const subject = () => "mailto:ems-command@" + String(process.env.EMS_SITE_URL || "https://hiicrow.site").replace(/^https?:\/\//, "").replace(/[/:].*$/, "");

async function publicKey() { return (await keys()).publicKey; }
const OKHOST = /^https:\/\/([a-z0-9-]+\.)*(googleapis\.com|mozilla\.com|mozaws\.net|windows\.com|notify\.windows\.com|push\.apple\.com|push\.services\.mozilla\.com)\//i;
async function subscribe(user, sub, device) {
  const ep = String((sub && sub.endpoint) || "");
  const testOk = process.env.EMS_PUSH_TEST_ENDPOINT && ep.startsWith(process.env.EMS_PUSH_TEST_ENDPOINT);
  if (!(OKHOST.test(ep) || testOk) || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) { const e = new Error("That isn't a browser push subscription."); e.status = 400; throw e; }
  await Sub.updateOne({ endpoint: ep }, { $set: { user, keys: { p256dh: String(sub.keys.p256dh).slice(0, 200), auth: String(sub.keys.auth).slice(0, 100) }, device: String(device || "").slice(0, 120), fails: 0 } }, { upsert: true });
  return Sub.countDocuments({ user });
}
const unsubscribe = (user, endpoint) => Sub.deleteOne({ user, endpoint: String(endpoint || "") });
const count = (user) => Sub.countDocuments({ user });

// send to these members' devices; never throws, drops subscriptions the push service says are gone
async function send(userIds, n) {
  try {
    if (!userIds || !userIds.length) return 0;
    const subs = await Sub.find({ user: { $in: userIds } }).lean(); if (!subs.length) return 0;
    const v = await keys(), payload = JSON.stringify({ title: String(n.title || "EMS Command").slice(0, 120), body: String(n.body || "").slice(0, 240), link: /^\/ems\//.test(n.link || "") ? n.link : "/ems/dashboard", urgent: !!n.urgent, tag: n.kind || "ems" });
    let sent = 0;
    await Promise.all(subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { vapidDetails: { subject: subject(), publicKey: v.publicKey, privateKey: v.privateKey }, TTL: n.urgent ? 600 : 3600 * 6, urgency: n.urgent ? "high" : "normal", timeout: 8000 });
        sent++; await Sub.updateOne({ _id: s._id }, { $set: { lastOk: new Date(), fails: 0 } });
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) await Sub.deleteOne({ _id: s._id });
        else await Sub.updateOne({ _id: s._id }, { $inc: { fails: 1 } });
      }
    }));
    await Sub.deleteMany({ fails: { $gte: 10 } });
    return sent;
  } catch (e) { console.error("EMS push:", e.message); return 0; }
}
module.exports = { publicKey, subscribe, unsubscribe, count, send, Sub };
