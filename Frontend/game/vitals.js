/* Haldwani Drive: staying alive on campus. Your health, hunger and stamina, falling and being hit, the death screen and waking up again,
   buying and eating food, sitting down, talking to people, your side of a fight, how alert campus security is, and the clock.
   What the other people do is in mobs3d.js; what can be bought is in food.js. Works in 2D view too, but fights need the 3D view. */
(function () {
  "use strict";
  var C = null, game = null, D = window.HDcampus, F = window.HDfood || { items: {}, counters: [] };
  var $ = function (s) { return document.querySelector(s); }, clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; }, wrap = function (a) { return Math.atan2(Math.sin(a), Math.cos(a)); };
  function load(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) {} }

  /* everything that can be tuned, in one place */
  var RULE = {
    starveMin: 26,            // minutes of play for a full stomach to empty
    regenAfter: 8, regen: 1.7,        // health comes back this many seconds after the last hit, this much a second, if you are not hungry
    starveHurt: 0.45,         // health lost each second with an empty stomach
    sprint: 8.5, jump: 8, rest: 15, walkRest: 9,        // stamina a second, or each
    cost: { jab: 4, cross: 5, hook: 7, kick: 10, dodge: 13 }, hurt: { jab: 9, cross: 11, hook: 15, kick: 18 }, reach: { jab: 1.45, cross: 1.5, hook: 1.4, kick: 1.75 },
    fallFrom: 8.4, fallHurt: 7.4,     // landing speed (m/s) that starts to hurt, and how much each extra m/s hurts
    levels: [12, 30, 55, 85], calm: 2.6, fine: 100, pocket: 500, hourSecs: 90
  };
  var V = { hp: 100, hunger: 100, stam: 100, tired: false, dead: 0, downT: 0, safe: 0, heat: 0, level: 0, lastHurt: 99, lastFight: 99, lastCrime: 99, act: null, next: null, combo: 0, block: false, dodge: 0, seat: null, food: null, serving: null, hands: false,
    shop: null, talk: null, shake: 0, flash: 0, from: 0, rest: 0, combat: load("hd-combat", "on") !== "off", clock: load("hd-clock", "on") !== "off", hour: 11, stats: { deaths: 0, meals: 0, downs: 0 }, seen: false };
  try { var old = JSON.parse(load("hd-life", "null")); if (old) { V.hp = clamp(+old.hp || 100, 25, 100); V.hunger = clamp(+old.hunger, 0, 100) || 0; } } catch (e) {}
  if (load("hd-cash", null) === null) save("hd-cash", RULE.pocket);

  function R() { return window.HD3D && window.HD3D.ok ? window.HD3D : null; }
  function mobs() { var r = R(); return r && r.mobs; }
  function snd(n, x, y, z, v) { if (window.HDsound && window.HDsound.fx) window.HDsound.fx(n, x, y, z, v); }
  function pose(n, again) { var r = R(); if (r && r.heroAct) r.heroAct(n, again); V.pose = n; if (n && game) game.ped.g = 0; }          // a blow or a fall ends a wave or a dance
  function walking() { return C && game.ped.on && !game.ride; }
  function canAct() { return walking() && game.state === "play" && !V.dead && V.downT <= 0 && !V.seat && !V.shop && !V.talk && !game.ped.lift; }

  /* ------------------------------------------------------------------ what the walking code in game.js asks for every step */
  var LIM = { still: false, seat: false, run: 1, walk: 1, jump: true, glide: false };
  function limits() {
    LIM.still = !!V.dead || V.downT > 0 || V.hands || !!V.shop || !!V.talk; LIM.seat = !!V.seat && !V.dead; LIM.glide = V.dodge > 0 || V.slide > 0;
    LIM.run = V.food || V.block || V.serving ? 0 : V.tired ? 0.42 : V.stam < 25 ? 0.62 + 0.38 * V.stam / 25 : 1;
    LIM.walk = V.act ? 0.35 : V.block ? 0.55 : V.hp < 20 ? 0.8 : 1; LIM.jump = V.stam > 6 && !V.block && !V.act && V.dodge <= 0; return LIM;
  }
  function spend(n) { V.stam = Math.max(0, V.stam - n); V.rest = 0.9; if (V.stam <= 0 && !V.tired) { V.tired = true; snd("pant"); } }
  function jumped() { spend(RULE.jump); }
  function landed(v) { if (v > RULE.fallFrom && !V.safe) { var d = (v - RULE.fallFrom) * RULE.fallHurt; hurt(d, "fall"); if (!V.dead && d > 22) knockDown(1.6); } }

  /* ------------------------------------------------------------------ being hurt */
  var WHY = { fall: "You fell too far.", traffic: "You were hit by a vehicle.", crash: "That crash was too much.", hunger: "You hadn't eaten for too long.", fight: "You were knocked out.", guard: "Campus security knocked you out." };
  // from: {x, y} of whatever did it. o: {melee, knock, down, name}. Returns "miss", "block" or "hit"
  function hurt(d, why, from, o) {
    o = o || {}; if (V.dead || V.safe > 0 || game.state !== "play") return "miss"; var p = game.ped, A = C.actor();
    if (o.melee) {
      if (V.dodge > 0.1 || V.downT > 0) return "miss"; V.lastFight = 0; standUp();
      var dir = Math.atan2(from.y - p.y, from.x - p.x), ahead = Math.cos(wrap(dir - p.a)) > 0.2;
      if (V.block && ahead) { spend(d * 1.1); if (V.stam > 0) { V.hp = Math.max(1, V.hp - d * 0.15); p.vx -= Math.cos(dir) * 1.4; p.vy -= Math.sin(dir) * 1.4; V.slide = 0.2; V.shake = Math.max(V.shake, 0.25); snd("block"); V.lastHurt = 0; return "block"; } V.block = false; C.toast("Your guard is broken", "bad"); }
      p.vx -= Math.cos(dir) * (o.knock || 2.4); p.vy -= Math.sin(dir) * (o.knock || 2.4); V.slide = 0.25; V.from = wrap(dir - p.a); V.fromT = 1;
    } else if (from) { V.from = wrap(Math.atan2(from.y - A.y, from.x - A.x) - A.a); V.fromT = 1; }
    V.hp -= d; V.lastHurt = why === "hunger" ? V.lastHurt : 0;
    if (why !== "hunger") { V.flash = Math.min(1, V.flash + 0.35 + d / 45); V.shake = Math.max(V.shake, Math.min(1, 0.3 + d / 40)); V.act = null; dropFood(); closeTalk(); closeShop(); snd(o.melee ? "hit" : "thud"); snd("hurt"); }
    if (V.hp <= 0) { V.hp = 0; die(why, from); return "hit"; }
    if (walking() && why !== "hunger") { if (o.down) knockDown(1.5, from); else if (d > 3) { pose(o.low ? "belly" : V.hit2 ? "hit2" : "hit", true); V.hit2 = !V.hit2; V.reel = 0.34; } }
    return "hit";
  }
  function knockDown(t, from) { V.downT = t + 1.45; V.upAt = 1.45; V.act = null; V.block = false; V.face = facing(from); pose(V.face ? "fallF" : "fall", true); snd("fall"); }
  function facing(from) { if (!from) return false; var p = game.ped; return Math.cos(wrap(Math.atan2(from.y - p.y, from.x - p.x) - p.a)) < -0.2; }           // hit from behind: you fall on your face

  /* ------------------------------------------------------------------ dying and waking up */
  function outOfVehicle() {
    var p = game.ped, c = game.car; if (game.ride) { p.x = game.ride.x; p.y = game.ride.y; game.ride = null; p.on = true; C.syncFootUi(); return; }
    if (p.on) return; var o = C.VEH[c.k].wid / 2 + 0.8; p.on = true; p.lift = null; p.x = c.x - Math.sin(c.a) * o; p.y = c.y + Math.cos(c.a) * o; p.z = c.z || 0; p.a = c.a; p.vx = c.vx * 0.3; p.vy = c.vy * 0.3; p.vz = 0; c.vx = c.vy = 0; C.syncFootUi();
  }
  function die(why, from) {
    if (V.dead) return; V.dead = 0.001; V.why = why; V.stats.deaths++; outOfVehicle(); standUp(); dropFood(); closeShop(); closeTalk(); V.act = null; V.next = null; V.block = false; V.downT = 0; V.hands = false; V.food = null;
    for (var k in C.keys()) C.keys()[k] = false; V.wasFp = game.look.fp; game.look.fp = false; game.look.pitch = 0; pose(facing(from) ? "fallF" : "fall", true); snd("death"); if (document.pointerLockElement) document.exitPointerLock();
    var m = mobs(); if (m) m.playerDown(); document.body.classList.add("dying");
  }
  function deathScreen() {
    $("#deathWhy").textContent = WHY[V.why] || "You collapsed."; var home = nearHome();
    $("#deathWhere").textContent = game.mode === "campus" || !home ? "You'll wake up by your vehicle, at the side of the nearest road." : "You'll wake up at the university's main entrance, with full health."; $("#death").hidden = false; $("#deathGo").focus();
  }
  function nearHome() { var a = C.actor(); return !!D && game.mode !== "campus" && Math.hypot(a.x - D.start.x, a.y - D.start.y) < 900; }
  function respawn() {
    if (!V.dead || V.waking) return; V.waking = true; fade(function () {
      var p = game.ped, home = nearHome(); $("#death").hidden = true; document.body.classList.remove("dying");
      V.hp = 100; V.stam = 100; V.hunger = Math.max(V.hunger, 60); V.tired = false; V.heat = 0; V.level = 0; V.safe = 5; V.flash = 0; V.shake = 0; V.lastHurt = 99; V.lastFight = 99; game.look.fp = !!V.wasFp; game.look.pitch = 0;
      if (game.cash < 100) { game.cash = 100; saveCash(); C.toast("The university office lent you some money for food"); }
      if (home) { p.x = D.start.x; p.y = D.start.y; p.a = D.start.a; p.z = p.vx = p.vy = p.vz = 0; p.fl = 0; p.lift = null; p.hitT = 0; }
      else { if (game.car.k === "heli") game.car.rotor = 0; C.placeCar(game.ped.x, game.ped.y); p.on = false; C.syncFootUi(); }
      var m = mobs(); if (m) m.calmAll(); V.dead = 0; V.waking = false; pose(null); snd("respawn"); C.toast(home ? "You're back at the main entrance" : "You're back on your feet", "good"); store();
    });
  }
  function fade(mid) { var f = $("#fade"); f.classList.add("on"); setTimeout(function () { mid(); setTimeout(function () { f.classList.remove("on"); }, 120); }, 420); }
  function saveCash() { save("hd-cash", Math.round(game.cash)); }
  function store() { save("hd-life", JSON.stringify({ hp: Math.round(Math.max(25, V.hp)), hunger: Math.round(V.hunger) })); }

  /* ------------------------------------------------------------------ your side of a fight */
  var NEXT = ["jab", "cross", "hook"], HIT = { jab: 0.16, cross: 0.2, hook: 0.27, kick: 0.3 }, LEN = { jab: 0.36, cross: 0.44, hook: 0.6, kick: 0.74 };
  function attack(kind) {
    if (!V.combat || !canAct() || V.dodge > 0 || V.reel > 0 || !mobs()) return false; if (V.hands) V.hands = false;
    if (V.act) { if (V.act.t > V.act.len * 0.4) V.next = kind; return true; }
    if (V.food) dropFood(); if (V.lastSwing > 0.9) V.combo = 0; var n = kind === "kick" ? "kick" : NEXT[V.combo++ % 3], weak = V.stam < RULE.cost[n];
    if (!V.told) { V.told = true; C.toast(C.isTouch ? "Kick, Block and Dodge have their own buttons" : "R kicks, right click blocks, Q dodges, X gives up"); }
    var p = game.ped, t = mobs().aim(p, 2.6); V.aim = t; V.act = { n: n, t: 0, hit: HIT[n], len: LEN[n], weak: weak, done: false }; if (t) { var td = Math.hypot(t.x - p.x, t.y - p.y), ta = Math.atan2(t.y - p.y, t.x - p.x), step = clamp(td - (n === "kick" ? 1.3 : 1.02), 0, 1) / HIT[n] * 1.5; if (step > 0.3) { p.vx = Math.cos(ta) * Math.min(5, step); p.vy = Math.sin(ta) * Math.min(5, step); V.slide = HIT[n]; } }          // a step into the blow
    spend(RULE.cost[n]); V.lastSwing = 0; V.block = false; pose(n, true); snd("whoosh"); mobs().threat(p, t); return true;
  }
  function land() {
    var a = V.act, p = game.ped, n = a.n, r = mobs().strike(p, { reach: RULE.reach[n], dmg: RULE.hurt[n] * (a.weak ? 0.5 : 1) * (0.9 + Math.random() * 0.2), kick: n === "kick", heavy: n === "hook", name: n });
    if (r) { V.lastFight = 0; V.shake = Math.max(V.shake, r === "block" ? 0.12 : n === "kick" || n === "hook" ? 0.28 : 0.18); if (window.navigator.vibrate && C.isTouch) navigator.vibrate(25); }
  }
  function dodge() {
    if (!V.combat || !canAct() || V.dodge > 0 || V.stam < RULE.cost.dodge * 0.6) return false; var p = game.ped, k = C.keys(), f = (k.gas ? 1 : 0) - (k.brake ? 1 : 0), s = (k.sr || k.right ? 1 : 0) - (k.sl || k.left ? 1 : 0); if (!f && !s) f = -1;
    var a = p.a + Math.atan2(s, f), v = 6.2; p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; V.dodge = 0.46; V.act = null; V.next = null; V.block = false; spend(RULE.cost.dodge); dropFood(); pose("dodge", true); snd("whoosh"); return true;
  }
  function blockOn(on) { if (on && (!V.combat || !canAct() || V.stam < 2)) return; if (on) { V.lastFight = Math.min(V.lastFight, 3); dropFood(); V.act = null; } V.block = on; }
  function surrender() { if (!walking() || V.dead) return; V.hands = !V.hands; if (V.hands) { V.act = null; V.block = false; V.handsT = 0; C.toast("You put your hands up"); } }
  // security has you: a small fine, and they walk you to the gate
  function busted() {
    if (V.dead || V.held) return; V.held = true; fade(function () {
      var g = D.gateStart, p = game.ped, fine = Math.min(RULE.fine, Math.round(game.cash)); p.x = g.x; p.y = g.y; p.a = g.a; p.z = p.vx = p.vy = p.vz = 0; p.lift = null; game.cash -= fine; saveCash(); p.g = 0; V.heat = 0; V.level = 0; V.hands = false; V.held = false; V.lastFight = 99; pose(null); var m = mobs(); if (m) m.calmAll();
      C.toast("Security walked you to the main gate" + (fine ? " and fined you ₹" + fine : "") + "."); });
  }

  /* ------------------------------------------------------------------ campus security: how alert it is */
  var LV = ["", "Security is watching", "Security warning", "Security is after you", "Campus alert"];
  function crime(n) { if (V.dead) return; var top = D && D.inside(C.actor().x, C.actor().y) ? 100 : RULE.levels[1] - 1; V.heat = Math.min(top, V.heat + n); V.lastCrime = 0; }
  function updateAlert(dt) {
    var m = mobs(), seen = m && m.seen; V.seen = seen; V.lastCrime += dt;
    if (V.heat > 0 && V.lastCrime > 7 && !(seen && V.level > 2)) V.heat = Math.max(0, V.heat - RULE.calm * (V.level > 2 ? 1.5 : 1) * dt);
    var l = 0; for (var i = 0; i < 4; i++) if (V.heat >= RULE.levels[i] - (V.level > i ? 8 : 0)) l = i + 1;
    if (l !== V.level) { var up = l > V.level; V.level = l; if (up && l > 1) { C.toast(l === 2 ? "A guard wants a word with you" : l === 3 ? C.isTouch ? "Security is after you. Run, or tap Give up." : "Security is after you. Run, or press X to give up." : "The whole campus is on alert", "bad"); snd(l > 2 ? "whistle" : "warn"); } else if (!l) C.toast("The campus has calmed down", "good"); if (m) m.alert(l, up); }
  }

  /* ------------------------------------------------------------------ food */
  function nearCounter() { var p = game.ped, best = null, bd = 1.75; F.counters.forEach(function (c) { var d = Math.hypot(c.x - p.x, c.y - p.y); if (Math.abs(p.z - c.z) < 1 && d < bd) { bd = d; best = c; } }); return best; }
  function openShop(c) {
    V.shop = c; var l = $("#shopList"); l.textContent = ""; $("#shopTitle").textContent = c.n; shopCash();
    c.items.forEach(function (id) {
      var it = F.items[id], b = document.createElement("button"), n = document.createElement("b"), w = document.createElement("span"), p = document.createElement("em"); b.type = "button"; n.textContent = it.n; p.textContent = it.p ? "₹" + it.p : "Free"; b.dataset.id = id;
      w.textContent = "Hunger +" + it.hunger + (it.stamina ? ", stamina +" + it.stamina : "") + (it.health ? ", health +" + it.health : ""); b.appendChild(n); b.appendChild(p); b.appendChild(w); b.onclick = function () { buy(id); }; l.appendChild(b);
    });
    shopCash(); $("#shop").hidden = false; stop(); if (document.pointerLockElement) document.exitPointerLock(); game.ped.a = c.a; l.firstChild.focus(); snd("tap");
  }
  function shopCash() { $("#shopCash").textContent = "You have ₹" + Math.round(game.cash).toLocaleString("en-IN"); Array.prototype.forEach.call($("#shopList").children, function (b) { b.classList.toggle("poor", F.items[b.dataset.id].p > game.cash); }); }
  function closeShop() { if (!V.shop) return; V.shop = null; $("#shop").hidden = true; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
  function buy(id) {
    var it = F.items[id], c = V.shop; if (!it || !c) return false; if (game.cash < it.p) { C.toast("You need ₹" + it.p + " for that. Drinking water is free; City Rides pays.", "bad"); return false; }
    game.cash -= it.p; saveCash(); closeShop(); V.serving = { id: id, t: 1.5, c: c }; snd("coin"); var m = mobs(); if (m) m.serve(c, id); return true;
  }
  function eat(id) { var it = F.items[id]; V.serving = null; V.food = { id: id, it: it, t: 0, len: it.way === "drink" ? 4.2 : 4.75, bite: 0.3 }; var r = R(); if (r && r.heroHold) r.heroHold(id); pose(it.way === "drink" ? "drink" : "eat", true); C.toast(it.n + (V.hunger + it.hunger >= 99 ? ". That will fill you up." : ". Enjoy!")); }
  function dropFood() { if (V.serving) { game.cash += F.items[V.serving.id].p; saveCash(); } V.serving = null;          // not handed over yet: money back
    if (!V.food) return; V.food = null; var r = R(); if (r && r.heroHold) r.heroHold(null); if (!V.dead) pose(null); }
  function updateFood(dt) {
    if (V.serving) { V.serving.t -= dt; if (V.serving.t <= 0) { if (walking() && Math.hypot(game.ped.x - V.serving.c.x, game.ped.y - V.serving.c.y) < 4) eat(V.serving.id); else { game.cash += F.items[V.serving.id].p; saveCash(); C.toast("You left before your food was ready. You got your money back."); V.serving = null; } } return; }
    var f = V.food; if (!f) return; var s = dt / f.len; f.t += dt; V.hunger = Math.min(100, V.hunger + f.it.hunger * s); if (f.it.stamina) V.stam = Math.min(100, V.stam + f.it.stamina * s); if (f.it.health) V.hp = Math.min(100, V.hp + f.it.health * s);
    if ((f.bite -= dt) < 0) { f.bite = f.it.way === "drink" ? 1.4 : 0.95; snd(f.it.way === "drink" ? "sip" : "chew"); } if (f.t >= f.len) { V.stats.meals++; dropFood(); store(); }
  }

  /* ------------------------------------------------------------------ sitting down */
  function nearSeat() { var p = game.ped, best = null, bd = 1.25; if (!D || !D.seats || (D.inside && !D.inside(p.x, p.y))) return null; for (var i = 0; i < D.seats.length; i++) { var s = D.seats[i], dx = s.x - p.x, dy = s.y - p.y; if (s.used || dx > 1.3 || dx < -1.3 || Math.abs(s.z - p.z) > 0.8) continue; var d = Math.hypot(dx, dy); if (d < bd && (d < 0.6 || Math.cos(p.a) * dx + Math.sin(p.a) * dy > 0.1 * d)) { bd = d; best = s; } } return best; }
  function sitOn(s) { var p = game.ped; V.seat = s; s.used = "me"; V.backTo = [p.x, p.y]; p.x = s.x; p.y = s.y; p.z = s.z; p.vx = p.vy = p.vz = 0; p.a = s.a; V.act = null; V.block = false; stop(); snd("sit"); }
  function standUp() {
    var s = V.seat, p = game.ped; if (!s) return; V.seat = null; s.used = null; var k = window.HDguide ? window.HDguide.levelOf(s.x, s.y, s.z) : 0, ok = false;
    [0, 0.6, -0.6, 1.2, -1.2, 1.57, -1.57, 2.4, -2.4].some(function (o) { return [0.7, 0.95].some(function (d) { var x = s.x + Math.cos(s.a + o) * d, y = s.y + Math.sin(s.a + o) * d; if (!window.HDguide || window.HDguide.free(k, x, y)) { p.x = x; p.y = y; ok = true; } return ok; }); }); if (!ok && V.backTo) { p.x = V.backTo[0]; p.y = V.backTo[1]; } p.vx = p.vy = 0;
  }

  /* ------------------------------------------------------------------ talking */
  function openTalk(m) {
    var t = mobs().talkTo(m); if (!t) return false; V.talk = { m: m }; stop(); if (document.pointerLockElement) document.exitPointerLock(); $("#talk").hidden = false; tell(t); return true;
  }
  function tell(t) {
    $("#talkWho").textContent = t.who; $("#talkText").textContent = t.say; var l = $("#talkBtns"); l.textContent = ""; V.talk.o = t.ask;
    t.ask.forEach(function (q, i) { var b = document.createElement("button"), k = document.createElement("kbd"); b.type = "button"; k.textContent = i + 1; b.appendChild(k); b.appendChild(document.createTextNode(" " + q.q)); b.onclick = function () { choose(i); }; l.appendChild(b); }); snd("voice", V.talk.m.x, V.talk.m.y, V.talk.m.zb || 0);
  }
  function choose(i) { var q = V.talk && V.talk.o[i]; if (!q) return; var m = V.talk.m; if (q.go) { closeTalk(); var pl = window.HDguide && window.HDguide.places.find(function (x) { return x.name === q.go; }); if (pl && window.HD) window.HD.setWaypoint(pl); return; } if (q.end) { closeTalk(); if (q.end === "up") surrender(); return; } tell(mobs().answer(m, q)); }
  function closeTalk() { if (!V.talk) return; var m = V.talk.m; V.talk = null; $("#talk").hidden = true; if (mobs()) mobs().talkEnd(m); }
  function stop() { var k = C.keys(); for (var i in k) k[i] = false; game.ped.vx = game.ped.vy = 0; }

  // what E does right now: returns [words, action, how near] or null. Doors are handled by game.js, which passes the nearest one
  function offer(door) {
    if (!walking() || V.dead || V.downT > 0 || game.ped.lift) return null; if (V.shop || V.talk) return ["", null, 0]; if (V.seat) return ["Stand up", standUp, 0]; if (V.hands) return null; if (V.serving) return ["", null, 0];
    var p = game.ped, c = nearCounter(); if (c && !V.food) return ["See the menu, " + c.n.toLowerCase(), function () { openShop(c); }, 0];
    if (door) return null; var m = mobs(), t = m && V.lastFight > 3 && !V.food ? m.talkable(p) : null; if (t) return ["Talk to the " + m.roleOf(t), function () { openTalk(t); }, 1];
    var s = nearSeat(); return s ? ["Sit down", function () { sitOn(s); }, 1] : null;
  }
  function use(door) { var o = offer(door); if (!o) return false; if (o[1]) o[1](); return true; }

  /* ------------------------------------------------------------------ every frame */
  var lastV = 0, storeT = 0, clockT = -1, HOUR = { Morning: 7.5, Day: 11, Sunset: 17.5, Night: 20 };
  function updateClock(dt) {
    var r = R(), n = r ? r.timeName() : "Day"; if (n !== V.tod) { V.tod = n; if (!V.turning) V.hour = HOUR[n]; V.turning = false; }
    if (!V.clock) return; V.hour = (V.hour + dt / RULE.hourSecs) % 24; var h = V.hour, want = h >= 6 && h < 9.5 ? "Morning" : h >= 9.5 && h < 16.75 ? "Day" : h >= 16.75 && h < 18.75 ? "Sunset" : "Night";
    if (r && want !== n && !V.dead) { V.turning = true; V.tod = want; r.setTime(want); V.turning = false; var b = $("#btnTime"); if (b) b.textContent = want; }
  }
  function tick(dt) {
    if (!C) return; var p = game.ped, A = C.actor(), k = C.keys(), foot = walking(), sp = Math.hypot(A.vx, A.vy);
    V.lastHurt += dt; V.lastFight += dt; V.lastSwing = (V.lastSwing || 0) + dt; V.safe = Math.max(0, V.safe - dt); V.slide = Math.max(0, (V.slide || 0) - dt); V.reel = Math.max(0, (V.reel || 0) - dt);
    V.flash = Math.max(0, V.flash - dt * 1.5); V.shake = Math.max(0, V.shake - dt * 2.6); V.fromT = Math.max(0, (V.fromT || 0) - dt * 0.9);
    if (V.dead) { V.dead += dt; if (V.dead > 1.7 && $("#death").hidden && !V.waking) deathScreen(); if (V.dead > 14) respawn(); var md = mobs(); if (md && md.frame) md.frame(dt); hud(dt); return; }
    // hunger, then health and stamina that depend on it
    var work = foot && sp > 3 ? 1.7 : foot ? 1 : 0.6; V.hunger = Math.max(0, V.hunger - 100 / (RULE.starveMin * 60) * work * dt); var hungry = V.hunger < 25, empty = V.hunger <= 0.5;
    if (empty) hurt(RULE.starveHurt * dt, "hunger"); else if (V.lastHurt > RULE.regenAfter && V.hunger > 35 && V.hp < 100) { V.hp = Math.min(100, V.hp + RULE.regen * (V.seat ? 1.8 : 1) * dt); V.hunger = Math.max(0, V.hunger - 0.05 * dt); }
    if (V.dead) { hud(dt); return; }
    var sprint = foot && !V.seat && k.boost && (k.gas || k.sl || k.sr) && sp > 2.6 && p.z <= (p.fl || 0) + 0.1;
    if (sprint) { spend(RULE.sprint * dt); } else { V.rest = Math.max(0, V.rest - dt); if (V.rest <= 0) V.stam = Math.min(100, V.stam + (V.seat ? RULE.rest * 1.6 : sp > 0.6 ? RULE.walkRest : RULE.rest) * (V.hunger < 8 ? 0.3 : hungry ? 0.55 : 1) * (V.block ? 0.3 : 1) * dt); }
    if (V.tired && V.stam > 28) V.tired = false; if (V.tired && !V.toldTired) { V.toldTired = true; C.toast("Out of breath. Walk or stand still to recover."); }
    if (hungry && !V.toldHungry) { V.toldHungry = true; C.toast("You're getting hungry. The canteen, cafe and kiosks sell food.", "bad"); } if (V.hunger > 35) V.toldHungry = false;
    if (empty && !V.toldEmpty) { V.toldEmpty = true; C.toast("You're starving and losing health. Eat something!", "bad"); } if (V.hunger > 10) V.toldEmpty = false;
    // a hard stop at speed hurts inside a vehicle too
    if (!foot && !game.ride) { if (lastV - sp > 9 && game.car.bumpT > 0) hurt((lastV - sp - 8) * 2, "crash"); lastV = sp; } else lastV = 0; if (V.dead) { hud(dt); return; }
    // the fight
    if (V.downT > 0) { V.downT -= dt; if (V.downT <= V.upAt && V.pose !== "up" && V.pose !== "upF") pose(V.face ? "upF" : "up", true); if (V.downT <= 0) pose(null); }
    V.dodge = Math.max(0, V.dodge - dt); var a = V.act;
    if (a) { a.t += dt; if (V.aim && V.aim.hp > 0 && a.t < a.hit) p.a += wrap(Math.atan2(V.aim.y - p.y, V.aim.x - p.x) - p.a) * Math.min(1, dt * 14); if (!a.done && a.t >= a.hit) { a.done = true; if (foot && mobs()) land(); } if (a.t >= a.len) { V.act = null; if (V.next) { var n = V.next; V.next = null; attack(n); } } }
    if (!foot) { V.block = false; V.hands = false; } if (V.block && V.stam <= 0) V.block = false; if (V.hands) { V.handsT += dt; if (V.handsT > 1 && (k.gas || k.brake || k.hand || k.boost)) V.hands = false; }
    if (foot && V.downT <= 0 && !V.act && V.dodge <= 0 && V.reel <= 0) { var want = V.hands ? "handsup" : V.food ? V.food.it.way === "drink" ? "drink" : "eat" : V.block ? "block" : V.combat && V.lastFight < 4 && sp < 3 && !V.seat ? "guard" : null; if (V.pose !== want) pose(want); }
    if (V.seat && (k.gas || k.brake || k.hand) && !V.food) { if (V.sitT > 0.5) standUp(); } V.sitT = V.seat ? (V.sitT || 0) + dt : 0;
    if (V.shop && Math.hypot(V.shop.x - p.x, V.shop.y - p.y) > 3) closeShop(); if (V.talk && Math.hypot(V.talk.m.x - p.x, V.talk.m.y - p.y) > 4.5) closeTalk();
    updateFood(dt); updateAlert(dt); updateClock(dt);
    if ((storeT += dt) > 6) { storeT = 0; store(); } hud(dt);
  }

  /* ------------------------------------------------------------------ what you see */
  var seenH = {}, beat = 0;
  function bar(id, v, low) { var q = Math.round(v); if (seenH[id] === q + "" + low) return; seenH[id] = q + "" + low; var e = $(id); e.style.setProperty("--v", v / 100); e.setAttribute("aria-valuenow", q); e.classList.toggle("low", !!low); e.querySelector("em").textContent = q; }
  function put(id, t) { if (seenH[id] !== t) { seenH[id] = t; $(id).textContent = t; } }
  function hud(dt) {
    bar("#vHp", V.hp, V.hp < 30); bar("#vFood", V.hunger, V.hunger < 25); bar("#vStam", V.stam, V.tired);
    var h = Math.floor(V.hour), m = Math.floor((V.hour - h) * 60 / 5) * 5; put("#clock", (h % 12 || 12) + ":" + (m < 10 ? "0" : "") + m + (h < 12 ? " am" : " pm"));
    if (seenH.lv !== V.level) { seenH.lv = V.level; var a = $("#alert"); a.hidden = !V.level; a.dataset.l = V.level; $("#alertText").textContent = LV[V.level]; Array.prototype.forEach.call(a.querySelectorAll("i"), function (q, i) { q.classList.toggle("on", i < V.level); }); }
    var low = V.dead ? 0.6 : V.hp < 30 ? (1 - V.hp / 30) * 0.5 + 0.2 : 0, pulse = low && !C.reduceMotion && !V.dead ? 0.78 + 0.22 * Math.sin(game.t * 5) : 1, o = Math.min(1, Math.max(V.flash, low * pulse)).toFixed(2); if (seenH.o !== o) { seenH.o = o; $("#hurt").style.opacity = o; }
    var fr = V.fromT > 0 ? V.fromT.toFixed(2) : "0"; if (seenH.fr !== fr) { seenH.fr = fr; var e = $("#hurtFrom"); e.style.opacity = fr; e.style.transform = "translate(-50%,-50%) rotate(" + V.from + "rad)"; }
    if (V.hp < 30 && !V.dead && (beat -= dt) < 0) { beat = 0.5 + V.hp / 45; snd("heart"); }
    var fight = V.combat && walking() && (V.lastFight < 12 || V.level > 1 || V.block || (mobs() && mobs().close)), cl = document.body.classList; if (seenH.fight !== !!fight) { seenH.fight = !!fight; cl.toggle("fighting", !!fight); } if (seenH.combat !== V.combat) { seenH.combat = V.combat; cl.toggle("combat", V.combat); }
    var up = V.level > 2 && walking() && !V.dead; if (seenH.up !== up) { seenH.up = up; $("#btnHands").hidden = !up || !C.isTouch; }
    bubbles(dt);
  }
  var says = [];
  function say(m, text, secs) { var o = says.find(function (q) { return q.m === m; }); if (!o) { if (says.length > 4) { says[0].e.remove(); says.shift(); } o = { m: m, e: document.createElement("div") }; o.e.className = "tag says npc"; $("#tags").appendChild(o.e); says.push(o); } o.e.textContent = text; o.t = secs || 2.6; }
  function bubbles(dt) { var r = R(); for (var i = says.length - 1; i >= 0; i--) { var o = says[i], m = o.m; o.t -= dt; if (o.t <= 0 || !r || !m.live) { o.e.remove(); says.splice(i, 1); continue; } var s = r.project(m.x, (m.zb || 0) + (m.st === "down" ? 0.8 : 2.02), m.y), on = s[2] > 0 && s[2] < 32; o.e.style.visibility = on ? "" : "hidden"; if (on) o.e.style.transform = "translate(" + s[0].toFixed(1) + "px," + s[1].toFixed(1) + "px) translate(-50%,-100%)"; } }

  /* ------------------------------------------------------------------ keys, mouse, buttons */
  addEventListener("keydown", function (e) {
    if (!C || game.state !== "play" || /^(INPUT|TEXTAREA)$/.test(e.target.tagName || "")) return; var c = e.code, eat1 = function () { e.preventDefault(); e.stopImmediatePropagation(); };
    if (V.dead) { if (c === "Escape" || c === "KeyP" || c === "Tab") return; if ((c === "Enter" || c === "KeyE" || c === "Space") && !$("#death").hidden) respawn(); eat1(); return; }
    if (V.shop) { if (c === "Escape" || (c === "KeyE" && !e.repeat)) { closeShop(); eat1(); } else if (c === "ArrowDown" || c === "ArrowUp") { var l = Array.prototype.slice.call($("#shopList").children), i = l.indexOf(document.activeElement); l[(i + (c === "ArrowDown" ? 1 : -1) + l.length) % l.length].focus(); eat1(); } else if (!/^(Enter|Space|Tab|KeyM|KeyP)$/.test(c)) eat1(); return; }
    if (V.talk) { var d = /^(?:Digit|Numpad)([1-4])$/.exec(c); if (d) { choose(+d[1] - 1); eat1(); } else if (c === "Escape" || (c === "KeyE" && !e.repeat)) { closeTalk(); eat1(); } else if (!/^(Enter|Space|Tab|KeyM|KeyP)$/.test(c)) eat1(); return; }
    if (V.downT > 0 && /^(KeyF|KeyE)$/.test(c)) { eat1(); return; } if (e.repeat || e.ctrlKey || e.metaKey || !walking()) return;
    if (c === "KeyJ") attack("punch"); else if (c === "KeyR" || c === "KeyK") attack("kick"); else if (c === "KeyQ") dodge(); else if (c === "KeyL") blockOn(true); else if (c === "KeyX" && V.level > 1) surrender();
  }, true);
  addEventListener("keyup", function (e) { if (e.code === "KeyL") blockOn(false); }, true);
  addEventListener("blur", function () { V.block = false; });
  addEventListener("mousedown", function (e) { if (!C || !game.look.locked || game.state !== "play") return; if (e.button === 0) attack("punch"); else if (e.button === 2) blockOn(true); });
  addEventListener("mouseup", function (e) { if (e.button === 2) blockOn(false); });
  addEventListener("contextmenu", function (e) { if (e.target && e.target.closest && e.target.closest("#gl3d")) e.preventDefault(); });
  function buttons() {
    $("#deathGo").onclick = respawn; $("#shopClose").onclick = closeShop; $("#talkClose").onclick = closeTalk; $("#btnHands").onclick = surrender;
    Array.prototype.forEach.call(document.querySelectorAll("#fight button"), function (b) { var k = b.dataset.f; b.addEventListener("pointerdown", function (e) { e.preventDefault(); b.classList.add("on"); if (k === "block") blockOn(true); else if (k === "dodge") dodge(); else attack(k); }); ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) { b.addEventListener(n, function () { b.classList.remove("on"); if (k === "block") blockOn(false); }); }); b.addEventListener("contextmenu", function (e) { e.preventDefault(); }); });
    [["#setFight", "combat", "hd-combat"], ["#setClock", "clock", "hd-clock"]].forEach(function (s) {
      ["On", "Off"].forEach(function (n) { var b = document.createElement("button"); b.type = "button"; b.textContent = n; b.onclick = function () { V[s[1]] = n === "On"; save(s[2], n === "On" ? "on" : "off"); sync(); if (s[1] === "combat" && n === "Off") { V.heat = 0; V.act = null; V.block = false; if (mobs()) mobs().calmAll(true); } b.blur(); }; $(s[0]).appendChild(b); });
      function sync() { Array.prototype.forEach.call($(s[0]).children, function (b) { b.setAttribute("aria-pressed", String((b.textContent === "On") === V[s[1]])); }); } sync();
    });
  }
  // a new game starts, or a mode: stand up, calm down, keep health and hunger
  function reset() { if (!C) return; standUp(); dropFood(); closeShop(); closeTalk(); V.dead = 0; V.waking = false; V.held = false; V.downT = 0; V.heat = 0; V.level = 0; V.act = null; V.block = false; V.hands = false; V.safe = 2; V.flash = 0; V.hp = Math.max(40, V.hp); V.hunger = Math.max(15, V.hunger); $("#death").hidden = true; document.body.classList.remove("dying"); pose(null); if (mobs()) mobs().calmAll(); }
  function ready() { C = window.HDcore; game = C.game; if (!game.cash && load("hd-cash", "0") === String(RULE.pocket)) game.cash = RULE.pocket; buttons(); }
  window.HDlife = { V: V, RULE: RULE, limits: limits, jumped: jumped, landed: landed, hurt: hurt, offer: offer, use: use, tick: tick, reset: reset, crime: crime, busted: busted, say: say, attack: attack, dodge: dodge, block: blockOn, surrender: surrender, buy: buy, openShop: openShop, closeShop: closeShop, choose: choose, closeTalk: closeTalk, respawn: respawn, sit: sitOn, stand: standUp, snd: snd };
  if (window.HDcore) ready(); else addEventListener("hdcore-ready", ready, { once: true });
})();
