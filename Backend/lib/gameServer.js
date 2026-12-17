// Haldwani Drive online play: a small WebSocket relay on  ws(s)://<backend>/api/play
//
// Players in the same room see each other move, chat, gesture and share car rides. Everything lives in
// memory: nothing is written to the database, no login is involved, and it is all forgotten on disconnect.
// Only the small part of RFC 6455 that browsers need is implemented (short text frames, ping/pong, close).
const crypto = require("crypto");

const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_FRAME = 1024;         // bytes; our messages are tiny, anything bigger is not from the game
const MAX_ROOM = 32, MAX_TOTAL = 400, MAX_PER_IP = 40; // a whole campus can share one address
const TICK_MS = 100, PING_MS = 15000, SEATS = 3, WORLD = 40000;
const KINDS = 11, TWO_WHEELS = [3, 4, 5];   // vehicle numbers as in KINDS in game.js: bike, scooter and bicycle take one passenger
const GESTURES = 5;

const rooms = new Map();        // code -> Map(id -> player)
const perIp = new Map();
let nextId = 1, total = 0;

// visible text only: no control, zero-width or direction-flipping characters
const clean = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const noLinks = (s) => s.replace(/(https?:\/\/|www\.)\S+/gi, "[link removed]");
const num = (v, lim) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0);
const r2 = (v) => Math.round(v * 100) / 100;

function frame(op, data) {
  const b = Buffer.isBuffer(data) ? data : Buffer.from(data || ""), n = b.length;
  let head;
  if (n < 126) head = Buffer.from([0x80 | op, n]);
  else if (n < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | op; head[1] = 126; head.writeUInt16BE(n, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x80 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([head, b]);
}
function send(p, obj) { raw(p, frame(1, JSON.stringify(obj))); }
function raw(p, buf) {
  if (p.sock.destroyed) return;
  if (p.sock.writableLength > 256 * 1024) return p.sock.destroy(); // far too slow to keep up
  p.sock.write(buf);
}
function toRoom(room, obj, except) { const f = frame(1, JSON.stringify(obj)); for (const p of room.values()) if (p !== except) raw(p, f); }
const pub = (p) => ({ id: p.id, name: p.name, look: p.look, s: p.s });
const near = (a, b, d) => a.s && b.s && Math.hypot(a.s[0] - b.s[0], a.s[1] - b.s[1]) < d;

function join(p, m) {
  if (p.room) return;
  const code = clean(m.room, 12).toUpperCase().replace(/[^A-Z0-9]/g, "");
  p.name = noLinks(clean(m.name, 16)) || "Player " + p.id;
  p.look = Math.abs(num(m.look, 1000)) | 0;
  // no code = the public city; when it fills up, the next one opens
  let key = code ? "p:" + code : "", room;
  if (!code) for (let i = 1; ; i++) { key = "city:" + i; room = rooms.get(key); if (!room || room.size < MAX_ROOM) break; }
  room = rooms.get(key);
  if (room && room.size >= MAX_ROOM) { send(p, { t: "full" }); return p.sock.end(frame(8)); }
  if (!room) rooms.set(key, (room = new Map()));
  send(p, { t: "in", id: p.id, name: p.name, players: [...room.values()].map(pub) });
  room.set(p.id, p); p.room = room; p.key = key;
  toRoom(room, { t: "join", p: pub(p) }, p);
}

function handle(p, m) {
  if (!m || typeof m !== "object") return;
  if (m.t === "hi") return join(p, m);
  const room = p.room; if (!room) return;
  const now = Date.now();
  if (m.t === "s" && Array.isArray(m.s)) {
    // a fresh "yes" from the driver may still be on its way to the passenger, so give it a moment
    const s = m.s, ride = p.ride && room.has(p.ride) && (s[6] === p.ride || now - p.rideAt < 1500) ? p.ride : 0;
    p.ride = ride;
    // x, y, heading, speed, on foot, height, riding with, vehicle x, y, heading, vehicle number
    p.s = [r2(num(s[0], WORLD)), r2(num(s[1], WORLD)), r2(num(s[2], 1e4)), r2(num(s[3], 80)), s[4] ? 1 : 0, r2(Math.max(0, num(s[5], 200))), ride, r2(num(s[7], WORLD)), r2(num(s[8], WORLD)), r2(num(s[9], 1e4)), Math.min(KINDS - 1, Math.max(0, num(s[10], 100) | 0))];
    p.dirty = true;
  } else if (m.t === "chat") {
    const text = noLinks(clean(m.m, 120));
    if (!text || now - p.chatAt < 700) return;
    p.chatAt = now; toRoom(room, { t: "chat", id: p.id, m: text });
  } else if (m.t === "do") {
    const g = num(m.g, GESTURES) | 0;
    if (g < 1 || now - p.doAt < 400) return;
    p.doAt = now; toRoom(room, { t: "do", id: p.id, g }, p);
  } else if (m.t === "horn") {
    if (now - p.doAt < 300) return;
    p.doAt = now; toRoom(room, { t: "horn", id: p.id }, p);
  } else if (m.t === "ask") {                       // "can I get in?"
    const d = room.get(m.to);
    if (!d || d === p || !near(p, d, 12) || d.s[4] || now - p.askAt < 1500) return;
    p.askAt = now; p.askTo = d.id; send(d, { t: "ask", id: p.id });
  } else if (m.t === "ans") {                       // the driver decides
    const g = room.get(m.to);
    if (!g || g.askTo !== p.id) return;
    g.askTo = 0;
    const taken = [...room.values()].filter((q) => q.ride === p.id).length;
    const ok = !!m.ok && now - g.askAt < 20000 && near(p, g, 25) && p.s && !p.s[4] && taken < (TWO_WHEELS.includes(p.s[10]) ? 1 : SEATS);
    if (ok) { g.ride = p.id; g.rideAt = now; }
    send(g, { t: "ans", id: p.id, ok, seat: taken });
  }
}

function leave(p) {
  if (p.gone) return; p.gone = true; total--;
  const n = (perIp.get(p.ip) || 1) - 1; if (n > 0) perIp.set(p.ip, n); else perIp.delete(p.ip);
  if (!p.room) return;
  p.room.delete(p.id);
  for (const q of p.room.values()) if (q.ride === p.id) q.ride = 0;
  if (p.room.size) toRoom(p.room, { t: "bye", id: p.id }); else rooms.delete(p.key);
}

function read(p, chunk) {
  p.buf = p.buf.length ? Buffer.concat([p.buf, chunk]) : chunk;
  while (p.buf.length >= 2) {
    const b0 = p.buf[0], b1 = p.buf[1], op = b0 & 15;
    let len = b1 & 127, o = 2;
    if (len === 126) { if (p.buf.length < 4) return; len = p.buf.readUInt16BE(2); o = 4; }
    // whole, masked, small frames only
    if (!(b0 & 0x80) || b0 & 0x70 || !(b1 & 0x80) || (b1 & 127) === 127 || len > MAX_FRAME) return p.sock.destroy();
    if (p.buf.length < o + 4 + len) return;
    const mask = p.buf.subarray(o, o + 4), data = Buffer.from(p.buf.subarray(o + 4, o + 4 + len));
    for (let i = 0; i < len; i++) data[i] ^= mask[i & 3];
    p.buf = p.buf.subarray(o + 4 + len);
    p.alive = true;
    if (op === 8) return p.sock.end(frame(8, data.subarray(0, 2)));
    if (op === 9) { raw(p, frame(10, data)); continue; }
    if (op !== 1) continue;
    const now = Date.now();                         // at most ~40 messages a second each
    p.tokens = Math.min(60, p.tokens + (now - p.tokAt) * 0.04); p.tokAt = now;
    if (--p.tokens < 0) return p.sock.destroy();
    let m; try { m = JSON.parse(data.toString("utf8")); } catch (e) { return p.sock.destroy(); }
    handle(p, m);
    if (p.sock.destroyed) return;
  }
}

function attachGameServer(server, opts) {
  const allow = (opts && opts.allowOrigin) || (() => true), trustProxy = !!(opts && opts.trustProxy);
  server.on("upgrade", (req, sock) => {
    if ((req.url || "").startsWith("/api/tod/socket")) return; // Truth or Dare has its own (lib/truthOrDare.js)
    if ((req.url || "").startsWith("/api/ems/v1/live")) return; // EMS live updates (lib/ems/live.js) use long-polling only
    sock.on("error", () => sock.destroy());
    const no = (c) => sock.end(`HTTP/1.1 ${c}\r\nConnection: close\r\n\r\n`);
    const key = req.headers["sec-websocket-key"];
    if ((req.url || "").split("?")[0] !== "/api/play") return no("404 Not Found");
    if (!key || req.headers["sec-websocket-version"] !== "13" || !/websocket/i.test(req.headers.upgrade || "")) return no("400 Bad Request");
    if (!allow(req.headers.origin)) return no("403 Forbidden");
    const fwd = trustProxy && String(req.headers["x-forwarded-for"] || "").split(",").pop().trim();
    const ip = fwd || sock.remoteAddress || "?";
    if (total >= MAX_TOTAL || (perIp.get(ip) || 0) >= MAX_PER_IP) return no("503 Service Unavailable");
    sock.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " +
      crypto.createHash("sha1").update(key + GUID).digest("base64") + "\r\n\r\n");
    sock.setNoDelay(true); sock.setTimeout(0);
    total++; perIp.set(ip, (perIp.get(ip) || 0) + 1);
    const p = { id: nextId++, sock, ip, buf: Buffer.alloc(0), alive: true, tokens: 60, tokAt: Date.now(), chatAt: 0, doAt: 0, askAt: 0, askTo: 0, ride: 0, rideAt: 0, s: null, room: null };
    all.add(p);
    sock.on("data", (d) => read(p, d));
    sock.on("close", () => { all.delete(p); leave(p); });
    sock.on("end", () => sock.end());
  });
  const all = new Set();
  // movement goes out in one batch per room, ten times a second
  setInterval(() => {
    for (const room of rooms.values()) {
      const w = [];
      for (const p of room.values()) if (p.dirty) { p.dirty = false; w.push([p.id, ...p.s]); }
      if (w.length && room.size > 1) toRoom(room, { t: "w", w });
    }
  }, TICK_MS).unref();
  setInterval(() => {
    for (const p of all) { if (!p.alive || !p.room) { p.sock.destroy(); continue; } p.alive = false; raw(p, frame(9)); }
  }, PING_MS).unref();
}

module.exports = attachGameServer;
