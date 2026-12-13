/* Haldwani Drive: what people on campus do. Students, visitors, teachers, canteen staff, cleaners and guards each have their own health,
   temper and errands: they queue for food, sit and eat, sweep, patrol, chat. When there is trouble they watch, run, hide their heads,
   call security or stand their ground; guards come and look, warn you, chase you. Afterwards everyone goes back to what they were doing.
   game3d.js moves people who are simply walking; anyone with a state (p.st) is moved here. Far-away people think less often. */
import * as THREE from "three";

export const KIND = {
  student: { hp: 60, fierce: 0.3, dmg: 6, run: 5.1, name: "student" }, visitor: { hp: 55, fierce: 0.2, dmg: 6, run: 4.6, name: "visitor" }, teacher: { hp: 55, fierce: 0.08, dmg: 5, run: 4.4, name: "teacher" },
  cook: { hp: 70, fierce: 0.4, dmg: 7, run: 4.4, name: "canteen staff" }, staff: { hp: 70, fierce: 0.35, dmg: 7, run: 4.6, name: "campus staff" }, guard: { hp: 110, fierce: 1, dmg: 10, run: 5.7, name: "guard" }
};
const pick = (a) => a[Math.random() * a.length | 0], rnd = (a, b) => a + Math.random() * (b - a), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), FH = 3.5;
const SAY = {
  hi: ["Hi!", "Hello!", "Hey, good to see you", "Namaste"], hey: ["Hey! What are you doing?", "Are you mad?", "Stop it!", "Leave me alone!"], run: ["Run!", "Somebody help!", "Get away!", "Help!"], brave: ["You want a fight?", "Big mistake", "Come on then!"],
  call: ["Security! Come quickly!", "Hello, security? There's a fight here"], look: ["What's going on here?", "Everything all right here?"], warn: ["Stop that right now.", "This is your last warning.", "Calm down, or I'll take you to the gate.", "No fighting on campus."], chase: ["Stop! Security!", "You there, stop!", "Don't run!"], lost: ["Lost them…", "Where did they go?"], yield: ["All right, all right!", "Enough, I'm leaving"], up: ["Ow… my head", "What happened?"], watch: ["Did you see that?", "Whoa"], calm: ["Good. Keep it that way."]
};

export function makeMobs(k) {
  const { C, D, crowd, animHuman, lod, low, food, plainMat, paintJoin, puff } = k, game = C.game, G = window.HDguide, L = D ? D.L : null, LIFE = () => window.HDlife;
  const list = [], STAIR = D ? L(14.2, 168.6) : [0, 0]; let talkT = 0, tick = 0, seeT = 0, pathMs = 0;
  const me = () => game.ped, campus = (x, y) => !!D && D.inside(x, y), lev = (p) => (D && D.inTower(p.x, p.y) ? Math.round((p.zb || 0) / FH) : 0), myLev = () => (G ? G.levelOf(me().x, me().y, me().z) : 0);
  const A = crowd || { act() {}, redo() {}, hold() {}, sitDown() {} }, person = (p) => p.m && p.m.userData.person;
  const geo = { broom: paintJoin([[new THREE.CylinderGeometry(0.012, 0.012, 1.3, 8).translate(0, -0.3, 0), "#b98a55"], [new THREE.CylinderGeometry(0.03, 0.11, 0.34, 12).translate(0, -1.06, 0), "#d0a045"], [new THREE.CylinderGeometry(0.034, 0.034, 0.05, 12).translate(0, -0.9, 0), "#c0392b"]]), phone: paintJoin([[new THREE.BoxGeometry(0.014, 0.15, 0.07).translate(0, 0.05, 0), "#15181d"], [new THREE.BoxGeometry(0.004, 0.135, 0.062).translate(0.009, 0.05, 0), "#3f78b8"]]) };
  const thing = (n) => { const m = new THREE.Mesh(geo[n] || food.geo(n), plainMat); m.castShadow = !low; return m; };
  function hand(p, n) { if (p.held === n) return; p.held = n; A.hold(p.m, n ? thing(n) : null); }
  function act(p, n, again) { if (p.pose === n && !again) return; p.pose = n; if (again && n) A.redo(p.m, n); else A.act(p.m, n, false); }
  const say = (p, w, chance) => { if (Math.random() < (chance || 1) && LIFE()) { LIFE().say(p, pick(SAY[w])); LIFE().snd("voice", p.x, p.y, p.zb || 0); } };

  /* ---- everyone starts here */
  function enlist(p, kind, post) { const K = KIND[kind]; Object.assign(p, { kind, K, hp: K.hp, max: K.hp, st: null, stT: 0, post: !!post, home: null, way: null, wayT: 0, kx: 0, ky: 0, cd: 0, stun: 0, mad: null, pose: null, held: null, seat: null, hi: rnd(5, 30), stuck: 0, zb: p.zb || 0, blockT: 0, tied: 0 }); list.push(p); return p; }
  const usable = (p) => p.m && (p.post ? p.live : p.live);
  function set(p, st, t) { p.st = st; p.stT = 0; p.len = t || 0; p.way = null; p.stuck = 0; p.said = false; }
  // step away from the daily routine, remembering where to come back to
  function leave(p) {
    if (p.seat) { p.seat.used = null; p.seat = null; } if (p.counter) p.counter = null; if (!p.home && p.st !== "job") p.home = { x: p.x, y: p.y, a: p.a, zb: p.zb || 0 }; if (p.post && p.p.s) p.p.s.off = true; hand(p, null); act(p, null); p.talk = 0; p.g = 0; p.job = null;
  }
  function calm(p) { hand(p, null); act(p, null); p.st = null; p.home = null; p.mad = null; p.stun = 0; p.tied = 0; if (p.post && p.p.s) p.p.s.off = false; p.cool = rnd(4, 12); }
  function release(p) { if (p.seat) { p.seat.used = null; p.seat = null; } p.sits = null; p.counter = null; p.job = null; p.swing = null; p.kx = p.ky = 0; if (p.m) calm(p); }
  function homeward(p) { hand(p, null); act(p, null); if (p.home) set(p, "back"); else if (campus(p.x, p.y) && !lev(p)) newJob(p); else calm(p); }

  /* ---- moving about without walking through things */
  function free(p, x, y) {
    if (campus(x, y)) return G.clear(lev(p), x, y, 0.3); let ok = true;
    C.forNearBuildings(x, y, 0, (b) => { if (!ok || b.veh || b.off || b.door || b.tw) return; const dx = x - b.x, dy = y - b.y, u = Math.max(0, Math.abs(dx * b.ca + dy * b.sa) - b.w / 2), v = Math.max(0, Math.abs(-dx * b.sa + dy * b.ca) - b.h / 2); if (Math.hypot(u, v) < 0.3) ok = false; }); return ok;
  }
  function shift(p, dx, dy) { const x = p.x + dx, y = p.y + dy; if (free(p, x, y) || !free(p, p.x, p.y)) { p.x = x; p.y = y; return true; } if (Math.abs(dx) > 1e-4 && free(p, x, p.y)) { p.x = x; return true; } if (Math.abs(dy) > 1e-4 && free(p, p.x, y)) { p.y = y; return true; } return false; }
  const sees = (p, x, y) => (campus(p.x, p.y) && campus(x, y) ? G.sees(lev(p), [p.x, p.y], [x, y]) : true);
  const ways = new Map();
  function wayTo(p, x, y, hurry) {
    const key = lev(p) + "|" + Math.round(p.x) + "," + Math.round(p.y) + "|" + Math.round(x * 2) + "," + Math.round(y * 2), w = ways.get(key); if (w) return w;
    if (p.asked && p.asked.w) { const a = p.asked; p.asked = null; if (Math.hypot(a.x - x, a.y - y) < (hurry ? 8 : 1)) { if (ways.size > 500) ways.clear(); if (!hurry) ways.set(key, a.w); return a.w; } }
    if (!p.asked) { const a = p.asked = { x, y, w: null }; G.ask(lev(p), p.x, p.y, x, y, hurry ? 45000 : 30000, hurry, (r) => { a.w = r || []; }); } return null;
  }
  // one step towards a place; returns the speed actually made. p.near: how far it still is
  function go(p, x, y, v, dt, stop, hurry) {
    const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy); p.near = d; if (d < (stop || 0.25)) return 0; let tx = x, ty = y;
    if (campus(p.x, p.y) && campus(x, y)) {
      p.seeT = (p.seeT || 0) - dt; if (p.seeT <= 0 || p.straight === undefined) { p.seeT = hurry ? 0.25 : 0.6; p.straight = d < 60 && sees(p, x, y); }
      if (p.straight) p.way = null; else {
        const end = p.way && p.way[p.way.length - 1]; p.wayT -= dt; if (!p.way || p.stuck > 1.4 || (hurry && p.wayT <= 0 && Math.hypot(p.wx - x, p.wy - y) > 3)) { const w = wayTo(p, x, y, hurry); if (w) { p.way = w.length ? w : null; p.wi = 1; p.wayT = 1; p.wx = x; p.wy = y; p.stuck = 0; if (!w.length) p.lostWay = true; } else if (!p.way) return 0; }
        if (p.way) { while (p.wi < p.way.length - 1 && Math.hypot(p.way[p.wi][0] - p.x, p.way[p.wi][1] - p.y) < 0.4) p.wi++; if (p.wi < p.way.length && !(p.wi === p.way.length - 1 && Math.hypot(end ? end[0] - p.x : 9, end ? end[1] - p.y : 9) < 0.4)) { tx = p.way[p.wi][0]; ty = p.way[p.wi][1]; } }
      }
    }
    const ex = tx - p.x, ey = ty - p.y, e = Math.hypot(ex, ey) || 1, P = me(); if (!hurry && P.on && Math.abs((P.z || 0) - p.zb) < 1) { const qx = P.x - p.x, qy = P.y - p.y, q = Math.hypot(qx, qy); if (q < 0.95 && qx * ex + qy * ey > 0.3 * q * e) { p.a += wrap(Math.atan2(ey, ex) - p.a) * Math.min(1, dt * 7); return 0; } }
    const s = Math.min(v * dt, e), ox = p.x, oy = p.y; shift(p, ex / e * s, ey / e * s); const made = Math.hypot(p.x - ox, p.y - oy); p.stuck = made < s * 0.4 ? p.stuck + dt : Math.max(0, p.stuck - dt * 2);
    if (D && campus(p.x, p.y) && (p.doorT = (p.doorT || 0) - dt) < 0) { p.doorT = 0.12; for (const q of D.doors) { const a = q.x - p.x, b = q.y - p.y; if (a * a + b * b < 2.8 && Math.abs(q.z - p.zb) < 1) C.openDoor(q, p, 1.8); } }
    const want = Math.atan2(ey, ex); p.a += wrap(want - p.a) * Math.min(1, dt * (hurry ? 11 : 7)); return made / dt;
  }
  const face = (p, a, dt, r) => { p.a += wrap(a - p.a) * Math.min(1, dt * (r || 7)); };
  const toMe = (p) => Math.atan2(me().y - p.y, me().x - p.x), dMe = (p) => Math.hypot(me().x - p.x, me().y - p.y), level0 = (p) => Math.abs((me().z || 0) - (p.zb || 0)) < 1.4;

  /* ---- daily errands: a list of small steps, then another list */
  const SPOT = D ? {
    guard: [[716, 10569], [701, 10568], [694, 10603], [384, 10541], [357.6, 10568], [349, 10600], [346, 10640], [342, 10690], L(6, 50), L(-13, 52), L(-17, 20), L(-17, 90), L(22.5, 133), L(23.5, 155)],
    staff: [L(5, 50), L(-17, 30), L(-17, 80), L(-17, 108), L(-12.6, 112), L(22.5, 143), [351, 10640], [359, 10600], [352, 10680], [697, 10574], [340, 10712], L(14.5, 170)],
    visitor: [[697, 10588], L(6, 50), L(-9, 53), [351, 10572], [348, 10612], [341, 10640], [290, 10572], L(22.5, 133)], student: [L(-9, 53), L(5, 48), [349, 10584], [281, 10578], [286, 10600], L(9, 133), L(30, 133), [345, 10650], L(-4, 130.5)], teacher: [L(-9, 53), L(5, 50), L(-17, 25), L(-17, 70), L(22.5, 133), L(23.5, 155), [697, 10588]]
  } : {};
  const within = (p, l, r) => l.filter((s) => { const d = Math.hypot((s.x !== undefined ? s.x : s[0]) - p.x, (s.x !== undefined ? s.y : s[1]) - p.y); return d < (r || 85) && d > 2; });
  const seatsNear = (x, y, r) => D.seats.filter((s) => !s.used && s.z === 0 && s.ok && Math.hypot(s.x - x, s.y - y) < r);
  function newJob(p) {
    p.home = null; set(p, "job"); const S = [], kind = p.kind, r = Math.random(); p.job = { S, i: 0, t: 0 }; if (D && G.warmed() < 1) { S.push({ watch: 1, t: rnd(2, 5) }); return; }          // the map of solid things is not finished
    const buy = () => { const c = within(p, window.HDfood.counters.filter((q) => q.id !== "kitchen" && q.id !== "cafe")); if (!c.length) return false; const q = pick(c), id = pick(q.items.filter((i) => i !== "water")), it = window.HDfood.items[id], back = 0.1 + 0.9 * Math.min(3, list.filter((o) => o !== p && o.counter === q).length); p.counter = q; S.push({ go: [q.x - Math.cos(q.a) * back, q.y - Math.sin(q.a) * back] }, { buy: q, id, t: rnd(2.5, 4) }); const st = seatsNear(q.x, q.y, 22); if (st.length && Math.random() < 0.8) { const s = pick(st); s.used = p; p.seat = s; S.push({ go: [s.x, s.y], to: s }, { sit: s, t: rnd(14, 26), eat: id }); } else S.push({ go: [q.x + rnd(-4, 4) - Math.cos(q.a) * 3, q.y + rnd(-3, 3) - Math.sin(q.a) * 3] }, { act: it.way, hold: id, t: 8 }); return true; };
    const bench = () => { const st = seatsNear(p.x, p.y, 75).filter((s) => Math.hypot(s.x - p.x, s.y - p.y) > 3 && (s.bench || Math.random() < 0.15)); if (!st.length) return false; const s = pick(st); s.used = p; p.seat = s; S.push({ go: [s.x, s.y], to: s }, { sit: s, t: rnd(15, 45) }); return true; };
    if (kind === "guard") { const s = within(p, SPOT.guard, 110); if (s.length) S.push({ go: pick(s) }, { watch: 1, t: rnd(6, 14) }); }
    else if (kind === "staff") { const s = within(p, SPOT.staff); if (s.length) S.push({ go: pick(s), hold: "broom" }, { act: "sweep", hold: "broom", t: rnd(12, 24) }); }
    else if (!(r < 0.38 && buy()) && !(r < 0.68 && bench())) { const s = within(p, SPOT[kind] || SPOT.student); if (s.length) { S.push({ go: pick(s) }, { watch: 1, t: rnd(2, 8) }); if (Math.random() < 0.3) S.push({ act: "phone", hold: "phone", t: rnd(5, 10) }); } }
    if (!S.length) S.push({ watch: 1, t: 3 });
  }
  function doJob(p, dt) {
    const J = p.job; if (!J || J.i >= J.S.length) { if (p.seat) { p.seat.used = null; p.seat = null; } p.counter = null; newJob(p); return 0; } const s = J.S[J.i], next = () => { J.i++; J.t = 0; p.way = null; p.straight = undefined; p.stuck = 0; };
    if (s.go) { hand(p, s.hold || (J.S[J.i + 1] && J.S[J.i + 1].eat) || null); act(p, null); const stop = s.to ? 0.75 : 0.3, v = go(p, s.go[0], s.go[1], p.sp || 1.2, dt, stop); J.t += dt; if (p.near <= stop + 0.05 || (p.stuck > 1 && p.near < 1.3)) next(); else if (p.stuck > 5 || p.lostWay || J.t > 150) { p.lostWay = false; J.i = 99; } return v; }
    J.t += dt;
    if (s.sit) {
      const q = s.sit, f = Math.min(1, J.t / 0.7), e = f * f * (3 - 2 * f); if (J.t < dt * 1.5 || !J.from) J.from = [p.x, p.y]; p.x = J.from[0] + (q.x - J.from[0]) * e; p.y = J.from[1] + (q.y - J.from[1]) * e; face(p, q.a, dt, 8); p.sits = f > 0.45 ? q : null; if (s.eat && J.t < s.t * 0.75) { hand(p, s.eat); act(p, p.sits ? window.HDfood.items[s.eat].way : null); } else { hand(p, null); act(p, null); }
      if (J.t > s.t) { p.sits = null; q.used = null; p.seat = null; J.from = null; hand(p, null); act(p, null); const t = [0, 0.7, -0.7, 1.5, -1.5, 2.4, -2.4].map((o) => [q.x + Math.cos(q.a + o) * 0.75, q.y + Math.sin(q.a + o) * 0.75]).find((o) => G.clear(0, o[0], o[1], 0.3)); if (t) { p.x = t[0]; p.y = t[1]; } next(); } return 0;
    }
    if (s.buy) { face(p, s.buy.a, dt); if (!s.done && J.t > s.t - 1.4) { s.done = true; serve(s.buy, s.id); } if (J.t > s.t) { hand(p, s.id); p.counter = null; next(); } return 0; }
    if (s.act) { hand(p, s.hold || null); act(p, s.act); if (J.t > s.t) { if (s.act !== "sweep") hand(p, null); act(p, null); next(); } return 0; }
    face(p, p.look0 === undefined ? p.a : p.look0 + Math.sin(J.t * 0.5) * 0.9, dt, 1.5); if (J.t < 0.1) p.look0 = p.a; if (J.t > s.t) { p.look0 = undefined; next(); } return 0;
  }
  // a cook hands something over the counter
  function serve(c) { let b = null, bd = 6; for (const p of list) if (p.kind === "cook" && usable(p) && !p.st) { const d = Math.hypot(p.x - c.x, p.y - c.y); if (d < bd) { bd = d; b = p; } } if (b) { b.busy = 1.7; act(b, "serve", true); } }

  /* ---- trouble */
  // others notice: force 1 a scuffle, 2 someone hurt
  function alarm(x, y, z, force, not) {
    let caller = list.some((p) => p.st === "call");
    for (const p of list) {
      if (p === not || !usable(p) || Math.abs((p.zb || 0) - z) > 1.5 || (p.st && p.st !== "job" && p.st !== "watch" && p.st !== "back")) continue; const d = Math.hypot(p.x - x, p.y - y); if (d > 26 || !(d < 6 || sees(p, x, y))) continue;
      p.tx = x; p.ty = y; if (p.kind === "guard") { if (LIFE() && LIFE().V.level < 2) { leave(p); set(p, "look"); p.said = false; } continue; }
      if (p.kind === "cook") { if (d < 9) { if (!p.home) p.home = { x: p.x, y: p.y, a: p.a, zb: 0 }; if (!caller && Math.random() < 0.6) { set(p, "call", 3.4); caller = true; } else set(p, d < 3.5 ? "cower" : "watch", rnd(3, 6)); } continue; }
      const r = Math.random(), seated = !!p.seat && p.sits; if (p.st === "watch" && d > 5 && force < 2) continue; leave(p);
      if (d > 7 && !caller && (p.kind === "teacher" || p.kind === "staff" || r < 0.18)) { set(p, "call", 3.6); caller = true; } else if (d < 8 ? r < 0.7 : r < 0.28) { set(p, "flee", rnd(4, 8)); if (Math.random() < 0.3) say(p, "run"); } else if (d < 6 && r < 0.85) set(p, "cower", rnd(3, 5)); else { set(p, "watch", rnd(4, 9)); if (Math.random() < 0.15) say(p, "watch"); } if (seated) p.sits = null;
    }
  }
  function drop(p, secs) { const P = me(), behind = Math.cos(wrap(toMe(p) - p.a)) < -0.2; p.fellF = behind; act(p, behind ? "fallF" : "fall", true); set(p, "down", secs); p.zt = 0; if (LIFE()) LIFE().snd("fall", p.x, p.y, p.zb); if (puff) puff(p.x, p.y, "#b9ab94", 0.5, 0.6); void P; }
  // who you would hit, for turning towards them
  function aim(P, reach) { let b = null, bs = 1e9; for (const p of list) { if (!usable(p) || p.st === "down" || Math.abs((p.zb || 0) - P.z) > 1) continue; const d = dMe(p), w = Math.abs(wrap(Math.atan2(p.y - P.y, p.x - P.x) - P.a)); if (d > reach || w > 1.1) continue; const s = d + w * 1.2; if (s < bs) { bs = s; b = p; } } return b; }
  function threat(P, t) { for (const p of list) if (usable(p) && p.st === "fight" && dMe(p) < 2.4 && p.stun <= 0 && !p.swing && Math.random() < (p.kind === "guard" ? 0.42 : 0.26)) { p.blockT = 0.55; act(p, "block"); } if (!t) return; if (!t.st || t.st === "job") { t.flinch = 1; } }
  function strike(P, o) {
    const t = aim(P, o.reach); if (!t || !sees(t, P.x, P.y)) return null; const dir = Math.atan2(t.y - P.y, t.x - P.x), H = LIFE(); if (Math.abs(wrap(dir - P.a)) > 0.75) return null;
    if (t.blockT > 0 && Math.cos(wrap(toMe(t) - t.a)) > 0.3) { t.hp -= o.dmg * 0.2; t.kx += Math.cos(dir) * 1.2; t.ky += Math.sin(dir) * 1.2; H.snd("block", t.x, t.y, t.zb); t.cd = Math.min(t.cd, 0.35); return "block"; }
    const first = !t.st || t.st === "job" || t.st === "chat" || t.st === "watch"; if (first) leave(t); t.hp -= o.dmg; t.stun = 0.42; t.swing = null; const kn = o.kick ? 4.2 : o.heavy ? 3 : 2; t.kx += Math.cos(dir) * kn; t.ky += Math.sin(dir) * kn; H.snd(o.kick ? "kick" : "hit", t.x, t.y, t.zb); if (puff && !low) puff(t.x - Math.cos(dir) * 0.2, t.y - Math.sin(dir) * 0.2, "#d8cfc0", 0.22, 0.3);
    if (t.mad === null) t.mad = Math.random() < t.K.fierce; H.crime(t.kind === "guard" ? 24 : 11); alarm(t.x, t.y, t.zb || 0, t.hp <= 0 ? 2 : 1, t);
    if (t.hp <= 0) { t.hp = 0; H.V.stats.downs++; H.crime(12); drop(t, rnd(8, 13)); t.out = true; return "down"; }
    if (Math.random() < (o.kick ? 0.3 : o.heavy ? 0.26 : 0.05)) { drop(t, rnd(0.9, 1.6)); return "down"; }
    act(t, o.kick ? "belly" : Math.random() < 0.5 ? "hit" : "hit2", true); if (t.st !== "fight" && t.st !== "chase") { if (t.mad) { set(t, "fight"); say(t, "brave"); } else { set(t, "flee", rnd(6, 10)); say(t, "hey"); } } else if (t.kind !== "guard" && t.hp < t.max * 0.28) { set(t, "flee", 8); say(t, "yield"); } return "hit";
  }

  /* ---- what each state does; returns the walking speed */
  function flee(p, dt) {
    const d = dMe(p); if (!p.fa || (p.faT -= dt) < 0 || p.stuck > 0.35) {                // the most open way that leads away
      const away = toMe(p) + Math.PI; let best = away, bs = -9; for (let i = -3; i <= 3; i++) { const a = away + i * 0.45 + rnd(-0.1, 0.1); let r = 0; while (r < 8 && free(p, p.x + Math.cos(a) * (r + 0.7), p.y + Math.sin(a) * (r + 0.7))) r += 0.7; const s = r - Math.abs(i) * 0.9; if (s > bs) { bs = s; best = a; } } p.fa = best; p.faT = rnd(0.6, 1.1); if (bs < 1 && d < 3 && p.stuck > 0.3) { set(p, "cower", rnd(3, 5)); return 0; } p.stuck = 0;
    }
    const v = p.K.run * (p.stT > 5 ? 0.8 : 1), s = v * dt, ox = p.x, oy = p.y; shift(p, Math.cos(p.fa) * s, Math.sin(p.fa) * s); const m = Math.hypot(p.x - ox, p.y - oy); if (m < s * 0.5) p.stuck += dt; face(p, p.fa, dt, 10); for (const q of D ? D.doors : []) if (Math.abs(q.x - p.x) < 1.6 && Math.abs(q.y - p.y) < 1.6 && Math.abs(q.z - p.zb) < 1) C.openDoor(q, p, 1.5);
    if (p.stT > p.len && d > 13) { p.hp = Math.max(p.hp, p.max * 0.5); homeward(p); } return m / dt;
  }
  const fighting = () => list.filter((p) => p.swing || (p.st === "fight" && p.turn)).length;
  function fight(p, dt) {
    const P = me(), H = LIFE(), d = dMe(p), guard = p.kind === "guard", V = H.V;
    if (!P.on || V.dead || !V.combat) { set(p, "watch", 4); act(p, null); return 0; } if (!level0(p)) { if (guard) set(p, "chase"); else homeward(p); return 0; }
    if (guard && V.hands) { act(p, null); if (d < 1.5) { H.busted(); return 0; } return go(p, P.x, P.y, 1.8, dt, 1.3, true); }
    if (guard && V.level < 3 && !p.swing) { set(p, "warn", 7); act(p, null); return 0; } if (!guard && d > 9) { p.tied += dt; if (p.tied > 2.5) { p.tied = 0; say(p, "hey", 0.5); p.mad = null; homeward(p); return 0; } } else p.tied = 0; if (guard && d > 4) { set(p, "chase"); return 0; }
    if (!guard && !p.swing && (V.hp < 35 || (V.lastSwing > 8 && p.stT > 8))) { p.mad = null; p.tied = 0; act(p, null); say(p, "yield"); homeward(p); return 0; }          // you have stopped, or had enough: they leave it at that
    p.blockT = Math.max(0, p.blockT - dt); p.cd -= dt;
    if (p.swing) {
      const w = p.swing; w.t += dt; face(p, toMe(p), dt, w.t < w.hit ? 9 : 2);
      if (!w.done && w.t >= w.hit) { w.done = true; H.snd("whoosh", p.x, p.y, p.zb); if (d < w.reach && Math.abs(wrap(toMe(p) - p.a)) < 0.7 && sees(p, P.x, P.y)) H.hurt(p.K.dmg * w.pow * rnd(0.85, 1.15), guard ? "guard" : "fight", p, { melee: true, knock: w.n === "kick" || w.n === "shove" ? 4 : 2.2, low: w.n === "kick", down: w.n === "kick" && Math.random() < 0.22 }); }
      if (w.t > w.len) { p.swing = null; p.cd = rnd(0.9, guard ? 1.7 : 2.3); act(p, "guard"); } return 0;
    }
    if (p.blockT <= 0) act(p, "guard"); face(p, toMe(p), dt, 8); const turn = p.turn || fighting() < 2; p.turn = turn && d < 3.5;
    if (!turn || p.cd > 0.5) {                                                             // wait your turn: keep a little distance and step round
      const r = turn ? 1.7 : 3.1, s = Math.sin(p.stT * 0.7 + p.max) > 0 ? 1 : -1, a = toMe(p), f = d > r + 0.25 ? 1 : d < r - 0.25 ? -1 : 0, v = 0.9; shift(p, (Math.cos(a) * f - Math.sin(a) * s * 0.6) * v * dt, (Math.sin(a) * f + Math.cos(a) * s * 0.6) * v * dt); return f < 0 ? -0.8 : 0.8;
    }
    if (d > 1.35) return go(p, P.x, P.y, d > 3 ? 4.2 : 2.1, dt, 1.2, true); if (d < 0.75) { shift(p, -Math.cos(p.a) * 1.4 * dt, -Math.sin(p.a) * 1.4 * dt); return -1; }
    if (p.cd <= 0 && V.downT <= 0) { const n = pick(guard ? ["shove", "cross", "jab", "kick"] : ["jab", "cross", "jab", "hook", "kick"]), T = { jab: [0.16, 0.4, 1.5, 0.85], cross: [0.2, 0.48, 1.55, 1], hook: [0.27, 0.64, 1.45, 1.3], kick: [0.3, 0.78, 1.8, 1.35], shove: [0.2, 0.55, 1.5, 0.6] }[n]; p.swing = { n, t: 0, hit: T[0], len: T[1], reach: T[2], pow: T[3], done: false }; act(p, n, true); p.blockT = 0; }
    return 0;
  }
  function chase(p, dt) {
    const P = C.actor(), H = LIFE(), V = H.V, d = Math.hypot(P.x - p.x, P.y - p.y), k0 = lev(p), k1 = G ? G.levelOf(P.x, P.y, P.z) : 0, fast = V.level > 3 ? 6.15 : 5.5;
    if (V.dead || V.level < 3) { if (V.level < 3 && !V.dead) say(p, "lost", 0.5); homeward(p); return 0; } if (Math.random() < dt * 0.22 && d < 30) say(p, "chase");
    if (k0 !== k1) {                                                                        // up or down the stairs after you
      if (Math.hypot(p.x - STAIR[0], p.y - STAIR[1]) < 1.3) { p.lvT = (p.lvT || 0) + dt; if (p.lvT > 2.6 * Math.abs(k0 - k1)) { p.lvT = 0; p.zb = k1 * FH; p.x = STAIR[0]; p.y = STAIR[1]; p.way = null; p.straight = undefined; } return 0; } p.lvT = 0; return go(p, STAIR[0], STAIR[1], fast, dt, 0.6, true);
    }
    if (!campus(P.x, P.y)) { if (!campus(p.x, p.y) || d > 45) { say(p, "lost"); homeward(p); return 0; } }
    if (p.sight) { p.tx = P.x; p.ty = P.y; p.blind = 0; } else p.blind = (p.blind || 0) + dt;
    if (p.sight && d < 1.6 && me().on) { set(p, "fight"); p.cd = rnd(0.3, 0.8); return 0; } if (p.wind === undefined || game.t - p.ranT > 15) p.wind = 10; p.ranT = game.t; p.wind -= dt; const v = go(p, p.tx, p.ty, (d > 14 ? fast : Math.min(fast, 5.9)) * (p.wind < 0 ? 0.64 : 1), dt, 1.1, true);
    if (p.blind > 1.5 && p.near < 1.4) { face(p, p.a + Math.sin(p.stT * 1.4) * 1.2, dt, 2); if (p.blind > 9) { say(p, "lost", 0.6); homeward(p); } return 0; } if (p.blind > 22) homeward(p); return v;
  }
  function act1(p, dt) {
    const H = LIFE(), V = H.V, d = dMe(p), guard = p.kind === "guard"; p.stT += dt; const over = p.stT > p.len;
    switch (p.st) {
      case "job": return doJob(p, dt);
      case "chat": face(p, toMe(p), dt); return 0;
      case "watch": act(p, null); face(p, p.tx !== undefined && d > 8 ? Math.atan2(p.ty - p.y, p.tx - p.x) : toMe(p), dt, 5); if (d < 4 && V.lastFight < 3 && !guard && p.kind !== "cook") { set(p, "flee", rnd(4, 7)); return 0; } if (over) homeward(p); return 0;
      case "flee": return flee(p, dt);
      case "cower": act(p, "cower"); if (over) { act(p, null); if (d < 8 && p.kind !== "cook") set(p, "flee", 5); else homeward(p); } return 0;
      case "call": if (d < 5 && p.kind !== "cook" && V.lastFight < 4) { hand(p, null); act(p, null); set(p, "flee", 6); return 0; } hand(p, "phone"); act(p, "phone"); face(p, toMe(p), dt, 3); if (!p.said) { p.said = true; say(p, "call"); } if (over) { hand(p, null); act(p, null); H.crime(16); set(p, "watch", 5); } return 0;
      case "down": if (over) { if (p.out) p.hp = p.max * 0.45; act(p, p.fellF ? "upF" : "up", true); set(p, "up", 1.45); } return 0;
      case "up": if (!over) return 0; act(p, null); if (guard) set(p, V.level > 2 ? "chase" : "warn", 7); else if (p.mad && !p.out && d < 8) set(p, "fight"); else { if (p.out) say(p, "up"); set(p, "flee", 5); } p.out = false; return 0;
      case "fight": return fight(p, dt);
      case "chase": return chase(p, dt);
      case "look": { if (V.level > 2) { set(p, "chase"); return 0; } const v = go(p, p.tx, p.ty, p.stT < 1 ? 1.6 : 2.2, dt, 3, true); if (d < 9 && !p.said) { p.said = true; say(p, "look"); } if (p.near <= 3.1 || d < 3.2) { if (V.level > 1 && d < 14) set(p, "warn", 8); else { face(p, toMe(p), dt); p.len += dt; if (p.len > 6) homeward(p); } return 0; } if (p.stT > 40) homeward(p); return v; }
      case "warn": {                                                                       // a guard steps up to you and says so
        if (V.level > 2) { set(p, "chase"); return 0; } if (d > 25 || V.dead || !level0(p)) { homeward(p); return 0; } face(p, toMe(p), dt); if (d > 2.3) return go(p, me().x, me().y, d > 6 ? 3 : 1.8, dt, 2.1, true); p.g = 5; p.gt += dt; if (!p.said || p.stT - p.said > 3.4) { p.said = p.stT; say(p, "warn"); } if (over) { p.g = 0; say(p, "calm", 0.6); homeward(p); } return 0; }
      case "back": { const h = p.home; if (!h) { calm(p); return 0; } if (Math.abs(h.zb - p.zb) > 1) { if (d > 18 || !level0(p)) { p.x = h.x; p.y = h.y; p.zb = h.zb; } else return go(p, STAIR[0], STAIR[1], 1.4, dt, 1); } const v = go(p, h.x, h.y, 1.35, dt, p.post ? 0.12 : 0.5); if (p.near < (p.post ? 0.14 : 0.55) || (p.lostWay && d > 12) || p.stT > 120 || (d > 45 && !sees(p, me().x, me().y))) { p.lostWay = false; if (p.path) { p.ox = p.x - h.x; p.oy = p.y - h.y; } else { p.x = h.x; p.y = h.y; } if (p.post) { p.x = h.x; p.y = h.y; } calm(p); } return v; }
    } calm(p); return 0;
  }

  /* ---- called for every person, every frame. true: handled here */
  function step(p, dt) {
    if (p.busy > 0) { p.busy -= dt; if (p.busy <= 0) act(p, null); }
    const d = dMe(p); if (p.hp < p.max && !p.st) p.hp = Math.min(p.max, p.hp + 4 * dt);
    if (!p.st) {                                                                            // a hello in passing
      p.hi -= dt; if (p.kind === "cook" && !p.busy) { p.wT = (p.wT || rnd(0, 9)) + dt; act(p, d > 4.5 && p.wT % 14 < 7 ? "cook" : null); }
      if (p.hi <= 0 && talkT <= 0 && d < 2.6 && level0(p) && me().on && !(p.talk > 0) && LIFE() && LIFE().V.lastFight > 20) { p.hi = rnd(40, 80); talkT = 9; if (Math.cos(wrap(toMe(p) - p.a)) > 0.2) say(p, "hi"); } return false;
    }
    // people far off think less often
    if (d > 45 && p.st !== "chase" && p.st !== "look") { p.owe = (p.owe || 0) + dt; if ((tick + (p.no || (p.no = list.indexOf(p) + 1))) % 4) { lod(p.m, d); return true; } dt = Math.min(0.2, p.owe); } p.owe = 0;
    let v = 0; if (p.stun > 0) p.stun -= dt; else v = act1(p, dt); if (!p.st) { animHuman(p.m, 0, 0, 0, 0, dt); p.m.position.set(p.x, 0.06 + (p.zb || 0), p.y); p.m.rotation.y = -p.a; lod(p.m, d); return true; }
    if (Math.abs(p.kx) + Math.abs(p.ky) > 0.05) { shift(p, p.kx * dt, p.ky * dt); const f = Math.exp(-dt * 7); p.kx *= f; p.ky *= f; }
    const sits = p.st === "job" && p.sits, P = me();
    if (!sits && p.st !== "down" && p.st !== "up") { if (P.on && d < 0.62 && d > 0.01 && level0(p)) shift(p, (p.x - P.x) / d * (0.62 - d) * 0.8, (p.y - P.y) / d * (0.62 - d) * 0.8); if (p.st === "fight" || p.st === "chase" || p.st === "warn") for (const q of list) if (q !== p && q.st && usable(q) && q.st !== "down") { const ex = p.x - q.x, ey = p.y - q.y, e = Math.hypot(ex, ey); if (e < 0.75 && e > 0.01) shift(p, ex / e * (0.75 - e) * 0.5, ey / e * (0.75 - e) * 0.5); } }
    const u = person(p); if (u) u.walk = Math.abs(v) > 0.12;
    if (sits && u) { A.sitDown(p.m, "sit"); p.m.position.set(p.x, 0.5 + (p.zb || 0), p.y); } else { animHuman(p.m, v, 0, v ? 0 : p.st === "warn" ? 5 : p.st === "chat" ? 6 : 0, p.gt || 0, dt); p.m.position.set(p.x, 0.06 + (p.zb || 0), p.y); }
    if (p.blob === undefined) p.blob = p.m.children.find((q) => q.renderOrder === 1) || null; if (p.blob) p.blob.visible = !sits && p.st !== "down"; p.gt = (p.gt || 0) + dt;
    p.m.rotation.y = -p.a; lod(p.m, d); return true;
  }
  function frame(dt) {
    if (D) { const t = performance.now(); G.think(2.5); pathMs = Math.max(pathMs, performance.now() - t); }
    tick++; talkT -= dt; const H = LIFE(); if (!H) return; let seen = false, close = false, n = 0;
    if ((seeT -= dt) < 0) { seeT = 0.28; const P = C.actor(), kk = myLev(); for (const p of list) if (p.kind === "guard" && usable(p) && p.st !== "down") { const d = Math.hypot(P.x - p.x, P.y - p.y); p.sight = d < 38 && lev(p) === kk && (d < 9 || Math.cos(wrap(Math.atan2(P.y - p.y, P.x - p.x) - p.a)) > -0.1) && (!campus(P.x, P.y) || sees(p, P.x, P.y)); if (p.sight) seen = true; } api.seen = seen; }
    for (const p of list) if (p.st === "fight" || p.st === "chase") { n++; if (dMe(p) < 12) close = true; } api.close = close; api.busyN = n;
  }
  // the alert level changed
  function alert(l, up) {
    const P = C.actor(); if (!up || l < 2) return; const g = list.filter((p) => p.kind === "guard" && (p.post || p.live) && !p.spare && p.st !== "down" && !(p.st === "fight")).map((p) => [Math.hypot(p.x - P.x, p.y - P.y), p]).filter((q) => q[0] < (l > 3 ? 220 : 130)).sort((a, b) => a[0] - b[0]);
    for (const [, p] of l === 2 ? g.slice(0, 1) : g.slice(0, l === 3 ? 2 : 4)) { leave(p); p.tx = P.x; p.ty = P.y; p.blind = 0; set(p, l === 2 ? "look" : "chase"); if (l > 2) p.mad = true; }
    if (l > 2 && k.backup) k.backup(l > 3 ? 2 : g.length < 2 ? 1 : 0);
  }
  function calmAll(soft) { for (const p of list) { if (!p.st || p.st === "job") continue; p.hp = p.max; p.swing = null; if (p.seat) { p.seat.used = null; p.seat = null; } if (p.home && !soft) { p.x = p.home.x; p.y = p.home.y; p.zb = p.home.zb; p.a = p.home.a; calm(p); } else if (p.home) { act(p, null); set(p, "back"); } else { act(p, null); hand(p, null); if (p.spare) { p.live = false; p.m.visible = false; } p.st = null; if (campus(p.x, p.y) && !lev(p) && !p.post) newJob(p); } } }
  function playerDown() { for (const p of list) if (p.st === "fight" || p.st === "chase" || p.st === "warn") { p.swing = null; act(p, null); p.tx = me().x; p.ty = me().y; set(p, "watch", 6); } }

  /* ---- talking to you */
  const BYE = { q: "Bye", end: true }, ASK = { food: { q: "Where can I eat?", k: "food" }, college: { q: "How is it here?", k: "life" }, place: { q: "How do I get to the library?", k: "library" }, office: { q: "Where is the Admission Office?", k: "office" }, safe: { q: "Is everything calm today?", k: "safe" }, sorry: { q: "Sorry, it won't happen again", k: "sorry" }, up: { q: "I give up", end: "up" } };
  const OPEN = { student: ["Hey! Are you new here?", "Hi. I'm waiting for my next class.", "Hello! Nice weather for a walk, isn't it?"], visitor: ["Hello. I'm just looking around the campus.", "Hi. My cousin wants to study here."], teacher: ["Hello. Shouldn't you be in class?", "Good to see you. How are your studies going?"], cook: ["Hungry? Have a look at the menu."], staff: ["Hello. Mind the wet floor.", "Hello. Busy day, keeping all this clean."], guard: ["Good day. Keep your ID card with you, please.", "Everything is quiet. How can I help?"] };
  const LIFEOF = { student: ["It's good. The canteen gets crowded at lunch, so come early.", "Exams are close, so the library is full. Otherwise I like it."], visitor: ["Big place! I had to ask for the way twice."], teacher: ["Busy, as always. The labs keep the students occupied."], staff: ["Quiet in the morning, full by noon."], guard: ["Mostly calm. People just forget their ID cards."], cook: ["Samosas sell out first."] };
  function talkable(P) { let b = null, bd = 2.1; for (const p of list) { if (!usable(p) || p.kind === "cook" || !(p.st === null || p.st === "job" || p.st === "warn") || Math.abs((p.zb || 0) - P.z) > 1) continue; const dx = p.x - P.x, dy = p.y - P.y, d = Math.hypot(dx, dy); if (d < bd && Math.cos(P.a) * dx + Math.sin(P.a) * dy > 0.45 * d) { bd = d; b = p; } } return b; }
  const asks = (p) => (p.kind === "guard" ? [ASK.safe, ASK.office, ASK.food, BYE] : p.kind === "visitor" ? [ASK.college, ASK.food, BYE] : [ASK.food, ASK.college, p.kind === "student" ? ASK.place : ASK.office, BYE]);
  function talkTo(p) { const V = LIFE().V; p.was = p.st; if (p.kind === "guard" && V.level > 1) { p.st = "chat"; return { who: "Guard", say: "Stop right there. What was that about?", ask: [ASK.sorry, ASK.up] }; } p.st = "chat"; p.stT = 0; p.gt = 0; return { who: p.K.name[0].toUpperCase() + p.K.name.slice(1), say: pick(OPEN[p.kind]), ask: asks(p) }; }
  function answer(p, q) {
    const who = p.K.name[0].toUpperCase() + p.K.name.slice(1), V = LIFE().V, f = (say, ask) => ({ who, say, ask }), others = asks(p).filter((a) => a !== q);
    if (q.k === "food") return f("The canteen is in the main building, at the far end of the corridor. There's a Nescafe corner near the parking as well.", [{ q: "Show me the canteen", go: "Canteen" }, { q: "Show me Nescafe", go: "Nescafe corner" }, BYE]);
    if (q.k === "library") return f("Main building, off the corridor, next to the canteen. Keep your voice down in there!", [{ q: "Show me the way", go: "Library" }, BYE]);
    if (q.k === "office") return f("Near the main gate, the low building with the garden path.", [{ q: "Show me the way", go: "Admission Office" }, BYE]);
    if (q.k === "sorry") { V.heat = Math.min(V.heat, 14); p.was = "back"; if (!p.home) p.was = null; return f("All right. But I'm keeping an eye on you.", [BYE]); }
    if (q.k === "safe") return f("All calm. If someone bothers you, come to me. And no fighting, or you leave through that gate.", others); return f(pick(LIFEOF[p.kind] || LIFEOF.student), others);
  }
  function talkEnd(p) { if (p.st !== "chat") return; p.st = p.was || null; p.stT = 0; p.hi = 60; if (p.st === "warn") p.len = 4; if (p.st === null && p.home) set(p, "back"); }
  const api = { list, enlist, step, frame, aim, threat, strike, alarm, alert, calmAll, playerDown, serve, talkable, talkTo, answer, talkEnd, newJob, leave, release, set, drop, calm, roleOf: (p) => p.K.name, seen: false, close: false, busyN: 0, SPOT, pathMs: () => pathMs, free };
  return api;
}

/* your own arms, seen from inside: the same movements as the figure others see */
export function makeArms(k) {
  const { scene, poseAt, ACTS, LENGTH, low, paintJoin, plainMat } = k, g = new THREE.Group(), O = new Float32Array(LENGTH), V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), parts = [];
  const limb = (r0, r1, h, hex) => [new THREE.CapsuleGeometry(1, 1, 1, 1), hex, r0, r1, h], cyl = (r0, r1, h, y, n) => new THREE.CylinderGeometry(r1, r0, h, n || 14).translate(0, y + h / 2, 0), ball = (a, b, c, x, y, z) => new THREE.SphereGeometry(1, 12, 9).scale(a, b, c).translate(x, y, z); void limb;
  const SK = "#a8714a", SL = "#7B2230", CU = "#5f1823", upper = paintJoin([[cyl(0.062, 0.05, 0.29, 0), SL], [ball(0.05, 0.05, 0.05, 0, 0.29, 0), SL]]);
  const fore = (s) => paintJoin([[cyl(0.05, 0.037, 0.22, 0), SL], [cyl(0.039, 0.036, 0.03, 0.215), CU], [cyl(0.027, 0.03, 0.04, 0.24), SK], [ball(0.04, 0.05, 0.034, 0, 0.318, 0), SK], ...[-1, 0, 1, 2].map((i) => [ball(0.026, 0.017, 0.0125, 0.017, 0.35 - Math.abs(i - 0.5) * 0.004, (i - 0.5) * 0.019), SK]), [ball(0.015, 0.031, 0.014, 0.026, 0.316, -0.032 * s), SK]]);
  for (const s of [-1, 1]) { const a = new THREE.Mesh(upper, plainMat), b = new THREE.Mesh(fore(s), plainMat); g.add(a, b); parts.push([s, a, b]); } g.visible = false; scene.add(g); let held = null, name = null, t0 = 0, on = 0; const q = new THREE.Quaternion(), d = V(), e = V();
  void low;
  return {
    play(n, now) { if (n) { name = n; t0 = now; } else name = null; this.on = !!n; }, hold(m) { if (held) g.remove(held); held = m; if (m) g.add(m); }, on: false,
    update(show, cam, now, dt, bob) {
      on += ((show && name ? 1 : 0) - on) * Math.min(1, dt * 12); g.visible = show && on > 0.02; if (!g.visible) return; const n = name && !/fall|up|cower/.test(name) ? name : "guard"; poseAt(n, name ? now - t0 : 0, O); g.position.copy(cam.position); g.quaternion.copy(cam.quaternion); const turn = O[24], lean = O[25], A = ACTS[n]; void A;
      for (const [s, a, b] of parts) { const i = s < 0 ? 0 : 6, rot = (v, j) => { const x = O[j], y = O[j + 1], z = O[j + 2], c = Math.cos(turn * 0.55), m = Math.sin(turn * 0.55); return v.set(z * c - x * m * -1 * 0.5, y, -(x * c + z * m * -0.5)).normalize(); }; a.position.set(s * 0.2, -0.2 - (1 - on) * 0.5 + (bob || 0), -0.1 - Math.max(0, lean) * 0.25 - s * turn * -0.12); rot(d, i); a.quaternion.copy(q.setFromUnitVectors(UP, d)); e.copy(a.position).addScaledVector(d, 0.29); rot(d, i + 3); b.position.copy(e); b.quaternion.copy(q.setFromUnitVectors(UP, d)); if (s > 0 && held) { held.position.copy(e).addScaledVector(d, 0.335); held.position.y += 0.03; held.rotation.set(0.15, 0.5, 0); } }
    }
  };
}
