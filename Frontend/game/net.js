/* Haldwani Drive: people. Gestures, chat, name tags, and online play with everyone else in the same room.
   The server (Backend/lib/gameServer.js) only relays; each browser simulates its own player.
   game3d.js draws what is in game.peers. Works offline too: then you only greet the townspeople. */
(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var C = null, game = null, ws = null, me = 0, peers = new Map(), sendT = 0, idleT = 0, lastSent = "", retry = 0, retryTimer = 0, asking = null;
  var COLS = ["#1d6fb8", "#2f8f5b", "#d9822b", "#8a4fbf", "#c23b5a", "#11858f", "#b89a1e", "#4d5fc9"];
  var GEST = [null, { n: "Wave", s: "waves" }, { n: "Namaste", s: "says namaste" }, { n: "Dance", s: "is dancing" }, { n: "Cheer", s: "cheers" }, { n: "High five", s: "wants a high five" }];
  var DUR = [0, 2.2, 2.4, 6, 2.6, 2.2], LAG = 0.16;

  function get(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function put(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function wantOnline() { return $("input[name=net][value=online]").checked; }
  function online() { return !!(ws && ws.readyState === 1 && me); }
  function wrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }

  /* ------------------------------------------------------------------ menu */
  $("#netName").value = get("hd-name") || "Player " + (100 + (Math.random() * 900 | 0));
  $("#netRoom").value = get("hd-room");
  if (get("hd-net") === "online") $("input[name=net][value=online]").checked = true;
  function status(t, bad) { var s = $("#netStatus"); s.textContent = t; s.classList.toggle("bad", !!bad); }
  function syncMenu() {
    var on = wantOnline(); $("#netMore").hidden = !on; put("hd-net", on ? "online" : "solo");
    if (!on) { disconnect(); status(""); } else connect();
  }
  document.querySelectorAll("input[name=net]").forEach(function (r) { r.addEventListener("change", syncMenu); });
  [["#netName", "hd-name"], ["#netRoom", "hd-room"]].forEach(function (f) {
    $(f[0]).addEventListener("change", function () { put(f[1], this.value.trim()); disconnect(); connect(); });
  });

  /* ------------------------------------------------------------------ connection */
  function url() {
    var api = String(window.API_BASE || ""); if (!api) return "";
    return api.replace(/^http/, "ws").replace(/\/$/, "") + "/play";
  }
  function disconnect() {
    clearTimeout(retryTimer); retry = 0;
    if (ws) { var w = ws; ws = null; w.onclose = w.onmessage = w.onerror = null; w.close(); }
    reset();
  }
  function reset() {
    me = 0; peers.forEach(function (q) { q.live = false; drop(q); }); peers.clear(); lastSent = ""; closeAsk();
    if (game) game.peers = [];
    list();
  }
  function connect() {
    clearTimeout(retryTimer);
    if (!wantOnline() || ws) return;
    var u = url(); if (!u) { status("Online play isn't set up here.", true); return; }
    status("Connecting…");
    var w; try { w = new WebSocket(u); } catch (e) { status("This browser can't connect.", true); return; }
    ws = w;
    w.onopen = function () { tx({ t: "hi", name: $("#netName").value, room: $("#netRoom").value, look: +(get("hd-look") || 0) || newLook() }); };
    w.onmessage = function (e) { var m; try { m = JSON.parse(e.data); } catch (x) { return; } on(m); };
    w.onclose = function () {
      var was = me; ws = null; reset();
      if (!wantOnline() || retry < 0) return;
      if (was && game && game.state !== "menu") C.toast("Lost the connection. Trying again…", "bad");
      retry = Math.min(retry + 1, 6);
      status("Can't reach the game server. You can still play alone; trying again…", true);
      retryTimer = setTimeout(connect, 1500 * retry);
    };
  }
  function newLook() { var l = 1 + (Math.random() * 998 | 0); put("hd-look", String(l)); return l; }
  function tx(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }

  function add(p) {
    var q = { id: p.id, name: p.name, look: p.look, col: COLS[p.look % COLS.length], live: false, buf: [], x: 0, y: 0, a: 0, sp: 0, z: 0, k: "car", foot: false, ride: 0, car: null, g: 0, gT: 0, muted: false };
    peers.set(q.id, q); if (p.s) state(q, p.s); return q;
  }
  function drop(q) { if (q.tag) { q.tag.remove(); q.tag = null; } if (asking === q.id) closeAsk(); }
  function state(q, s) {
    var now = performance.now() / 1000, b = q.buf, l = b[b.length - 1];
    if (l && Math.hypot(s[0] - l.x, s[1] - l.y) > 60) b.length = 0;         // they jumped: don't glide across the city
    b.push({ t: now, x: s[0], y: s[1], a: s[2], sp: s[3], z: s[5] }); if (b.length > 8) b.shift();
    q.foot = !!s[4]; q.ride = s[6]; q.park = [s[7], s[8], s[9]]; q.k = C.KINDS[s[10]] || "car"; q.live = true;
  }
  function on(m) {
    if (m.t === "in") {
      me = m.id; retry = 0; m.players.forEach(add); lastSent = ""; list();
      status(m.players.length ? m.players.length + (m.players.length === 1 ? " other person is" : " other people are") + " in this room." : "Connected. Nobody else is here yet: send a friend your room code.");
      return;
    }
    if (m.t === "full") { retry = -1; status("That room is full. Pick another code.", true); return; }
    if (m.t === "join") { var n = add(m.p); C.toast(n.name + " joined"); list(); return; }
    if (m.t === "w") { m.w.forEach(function (r) { var q = peers.get(r[0]); if (q) { var was = q.live; state(q, r.slice(1)); if (!was) list(); } }); return; }
    if (m.t === "chat") { heard(m.id, m.m); return; }
    var q = peers.get(m.id); if (!q) return;
    if (m.t === "bye") { q.live = false; drop(q); peers.delete(q.id); C.toast(q.name + " left"); list(); }
    else if (m.t === "do") { q.g = m.g; q.gT = 0; if (dist(q) < 40 && !q.muted) { C.toast(q.name + " " + GEST[m.g].s); five(q); } }
    else if (m.t === "horn") { if (dist(q) < 90 && !q.muted) C.sfx(q.k === "cycle" ? "bell" : "horn"); }
    else if (m.t === "ask") { if (!q.muted) openAsk(q); else tx({ t: "ans", to: q.id, ok: false }); }
    else if (m.t === "ans") {
      if (!m.ok) { C.toast(q.name + " can't take you right now"); return; }
      if (game.state !== "play" || !game.ped.on) return;
      game.ride = q; C.syncFootUi(); C.sfx("ding"); C.toast("You're riding with " + q.name + ". F to get out.");
    }
  }
  function dist(q) { var a = C.actor(); return q.live ? Math.hypot(q.x - a.x, q.y - a.y) : 1e9; }

  /* ------------------------------------------------------------------ rides */
  function askRide(q) { if (!online()) return; tx({ t: "ask", to: q.id }); C.toast("Asked " + q.name + " for a ride"); }
  function openAsk(q) {
    if (game.ped.on || game.state !== "play") { tx({ t: "ans", to: q.id, ok: false }); return; }
    asking = q.id; $("#askText").textContent = q.name + " wants a ride"; $("#ask").hidden = false; C.sfx("ding");
    clearTimeout(openAsk.t); openAsk.t = setTimeout(function () { answer(false); }, 12000);
  }
  function closeAsk() { asking = null; clearTimeout(openAsk.t); $("#ask").hidden = true; }
  function answer(ok) { if (asking === null) return; tx({ t: "ans", to: asking, ok: ok }); closeAsk(); }
  $("#askYes").onclick = function () { answer(true); }; $("#askNo").onclick = function () { answer(false); };

  /* ------------------------------------------------------------------ gestures */
  var REPLY = {
    1: ["Hello!", "Arre, hello ji!", "Kaise ho?"], 2: ["Namaste ji", "Namaste!", "Namaskar, beta"], 3: ["Wah! Kya baat hai", "Ha ha, nice moves!"],
    4: ["Haldwani zindabad!", "Woohoo!"], 5: ["Give me five!", "Nice one!"]
  };
  function five(q) {          // both put a hand up, close together, within three seconds
    if (q.g === 5 && q.gT < 3 && game.ped.g === 5 && game.ped.gT < 3 && game.ped.on && q.foot && dist(q) < 3) { C.sfx("ding"); C.toast("High five with " + q.name + "!"); }
  }
  function gesture(g) {
    if (!game || game.state !== "play") return;
    if (!game.ped.on) { C.toast("Get out first"); return; }
    if (game.ride || (game.ped.g && game.ped.gT < 0.4)) return;
    game.ped.g = g; game.ped.gT = 0; tx({ t: "do", g: g });
    peers.forEach(function (q) { if (q.live) five(q); });
    var r = window.HD3D && window.HD3D.greet && window.HD3D.greet(game.ped.x, game.ped.y, g);   // the nearest passer-by answers
    if (r) { var l = REPLY[g]; setTimeout(function () { bubble(r, l[Math.random() * l.length | 0]); }, 450); }
  }
  GEST.forEach(function (g, i) {
    if (!g) return; var b = document.createElement("button"); b.type = "button"; b.innerHTML = "<kbd></kbd><span></span>";
    b.firstChild.textContent = i; b.lastChild.textContent = g.n; b.onclick = function () { gesture(i); b.blur(); }; $("#gestures").appendChild(b);
  });

  /* ------------------------------------------------------------------ chat */
  function heard(id, text) {
    var q = peers.get(id); if (id !== me && (!q || q.muted)) return;
    var li = document.createElement("li"), b = document.createElement("b"); b.textContent = q ? q.name : "You"; if (!q) b.style.color = "#ffd9a0";
    li.appendChild(b); li.appendChild(document.createTextNode(" " + text)); var log = $("#chatlog"); log.appendChild(li);
    while (log.children.length > 5) log.removeChild(log.firstChild);
    setTimeout(function () { li.remove(); }, 14000);
    if (q) { q.say = text; q.sayT = 6; }
  }
  $("#soChat").addEventListener("submit", function (e) {
    e.preventDefault(); var i = $("#soInput"), t = i.value.trim(); if (t) tx({ t: "chat", m: t }); i.value = ""; i.blur(); if (!panelPinned) panel(false);
  });
  $("#soInput").addEventListener("keydown", function (e) { if (e.key === "Escape") { this.blur(); panel(false); } });

  /* ------------------------------------------------------------------ the People panel */
  var panelPinned = false;
  function panel(open, focus) {
    $("#social").hidden = !open; $("#btnSocial").setAttribute("aria-expanded", String(open));
    if (open) { list(); if (focus && online()) $("#soInput").focus(); }
  }
  $("#btnSocial").onclick = function () { var o = $("#social").hidden; panelPinned = o; panel(o); this.blur(); };
  $("#soClose").onclick = function () { panel(false); };
  function list() {
    var on = online(), n = peers.size;
    $("#btnSocial").textContent = on ? "People · " + (n + 1) : "People and gestures"; $("#soChat").hidden = !on;
    $("#soTitle").textContent = on ? (n ? n + 1 + " in this room" : "Only you so far") : "Greet people";
    var ul = $("#soList"); ul.textContent = "";
    if (!on) { var li = document.createElement("li"); li.className = "none"; li.textContent = wantOnline() ? "Not connected right now." : "To meet other players, choose \"Other people\" in the main menu."; ul.appendChild(li); return; }
    peers.forEach(function (q) {
      var li = document.createElement("li"), i = document.createElement("i"), b = document.createElement("b");
      i.style.background = q.col; b.textContent = q.name; li.appendChild(i); li.appendChild(b);
      var go = document.createElement("button"); go.type = "button"; go.textContent = "Go to"; go.disabled = !q.live; go.onclick = function () { goTo(q); go.blur(); };
      var mu = document.createElement("button"); mu.type = "button"; mu.textContent = q.muted ? "Unmute" : "Mute"; mu.onclick = function () { q.muted = !q.muted; list(); };
      li.appendChild(go); li.appendChild(mu); ul.appendChild(li);
    });
  }
  function goTo(q) {
    if (!q.live || game.state !== "play") return;
    if (game.mode !== "free") { C.toast("Finish this run first, or switch to Free Roam"); return; }
    if (game.ride) return;
    if (game.car.z > 0.3) { C.toast("Land first"); return; }
    game.ped.on = false; C.placeCar(q.x, q.y); var c = game.car; c.x -= Math.cos(c.a) * 9; c.y -= Math.sin(c.a) * 9;
    C.syncFootUi(); panel(false); C.toast("You're with " + q.name);
  }

  /* ------------------------------------------------------------------ name tags and speech bubbles over people's heads */
  var bubbles = [];
  function bubble(at, text) { var el = document.createElement("div"); el.className = "tag says"; el.textContent = text; $("#tags").appendChild(el); bubbles.push({ el: el, at: at, t: 3.2 }); }
  function place(el, x, h, y, far) {
    var p = window.HD3D && window.HD3D.ok && $("#gl3d").style.display !== "none" && window.HD3D.project(x, h, y);
    var ok = p && p[2] > 0 && p[2] < far; el.style.display = ok ? "" : "none";
    if (ok) el.style.transform = "translate(" + p[0].toFixed(1) + "px," + p[1].toFixed(1) + "px) translate(-50%,-100%)";
  }
  function tags(dt) {
    peers.forEach(function (q) {
      if (!q.live) return;
      if (!q.tag) { q.tag = document.createElement("div"); q.tag.className = "tag"; q.tag.innerHTML = "<span></span><b></b>"; q.tag.lastChild.textContent = q.name; q.tag.style.setProperty("--c", q.col); $("#tags").appendChild(q.tag); }
      q.sayT = (q.sayT || 0) - dt; var s = q.sayT > 0 && !q.muted ? q.say : ""; if (q.tagS !== s) { q.tagS = s; q.tag.firstChild.textContent = s; }
      if (q.ride || game.ride === q) { q.tag.style.display = "none"; return; }
      place(q.tag, q.x, (q.foot ? 2.15 : C.VEH[q.k].h + (C.VEH[q.k].two ? 0.9 : 0.7)) + q.z, q.y, 180);
    });
    for (var i = bubbles.length - 1; i >= 0; i--) { var b = bubbles[i], p = b.at(); b.t -= dt; if (b.t <= 0 || !p) { b.el.remove(); bubbles.splice(i, 1); } else place(b.el, p[0], 2.1, p[1], 60); }
  }

  /* ------------------------------------------------------------------ every frame */
  function smooth(q, now) {
    var b = q.buf, t = now - LAG, i = b.length - 1; if (i < 0) return;
    while (i > 0 && b[i].t > t) i--;
    var p = b[i], n = b[i + 1];
    if (n && p.t <= t) {
      var k = Math.min(1, (t - p.t) / ((n.t - p.t) || 1)); if (n.t - p.t > 0.5) k = Math.max(0, 1 - (n.t - t) / 0.12);   // they had been standing still
      q.x = p.x + (n.x - p.x) * k; q.y = p.y + (n.y - p.y) * k; q.a = p.a + wrap(n.a - p.a) * k; q.sp = p.sp + (n.sp - p.sp) * k; q.z = p.z + (n.z - p.z) * k;
    } else {                                                    // nothing newer yet: carry on briefly, then stop
      var e = Math.max(0, Math.min(0.25, t - p.t)); q.x = p.x + Math.cos(p.a) * p.sp * e; q.y = p.y + Math.sin(p.a) * p.sp * e; q.a = p.a; q.z = p.z; q.sp = t - p.t > 1.5 ? 0 : p.sp;
    }
    q.car = q.ride || q.foot ? (q.park[0] || q.park[1] ? { x: q.park[0], y: q.park[1], a: q.park[2], z: C.campus && C.campus.inTower(q.park[0], q.park[1]) ? C.campus.tower.top : 0, k: q.k } : null) : { x: q.x, y: q.y, a: q.a, z: q.z, k: q.k };
  }
  function tick(dt) {
    if (!game) return;
    var now = performance.now() / 1000, P = game.ped, c = game.car, all = [];
    P.gT = (P.gT || 0) + dt; if (P.g && (P.gT > DUR[P.g] || Math.hypot(P.vx, P.vy) > 1 || !P.on)) P.g = 0;
    peers.forEach(function (q) { if (!q.live) return; q.gT += dt; if (q.g && q.gT > DUR[q.g]) q.g = 0; smooth(q, now); all.push(q); });
    all.forEach(function (q) { var d = q.ride && (q.ride === me ? c : peers.get(q.ride)); if (d) { q.x = d.x; q.y = d.y; q.a = d.a; q.z = d.z || 0; } });
    game.peers = all;
    if (asking !== null && P.on) answer(false);
    if (document.body.dataset.gs !== game.state) document.body.dataset.gs = game.state;
    if (game.state !== "menu") tags(dt);
    if (!online() || game.state === "menu") return;
    sendT += dt; idleT += dt; if (sendT < 0.095) return; sendT = 0;
    var r = function (v) { return Math.round(v * 100) / 100; }, a = P.on ? P : c;
    // signed speed along the heading, so reversing looks right on the other side
    var s = [r(a.x), r(a.y), r(wrap(a.a)), r(Math.cos(a.a) * a.vx + Math.sin(a.a) * a.vy), P.on ? 1 : 0, r(P.on ? P.z : c.z), game.ride ? game.ride.id : 0, r(c.x), r(c.y), r(wrap(c.a)), C.KINDS.indexOf(c.k)];
    var k = s.join(); if (k === lastSent && idleT < 2) return;
    lastSent = k; idleT = 0; tx({ t: "s", s: s });
  }

  addEventListener("keydown", function (e) {
    if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName || "") || !game || game.state !== "play" || e.repeat) return;
    if (asking !== null && (e.code === "KeyY" || e.code === "KeyN")) { answer(e.code === "KeyY"); return; }
    var d = /^(?:Digit|Numpad)([1-5])$/.exec(e.code); if (d) { gesture(+d[1]); return; }
    if (e.code === "Enter" && online()) { e.preventDefault(); if ($("#social").hidden) panelPinned = false; panel(true, true); }
  });

  window.HDnet = { tick: tick, askRide: askRide, horn: function () { tx({ t: "horn" }); }, wantOnline: wantOnline, online: online, gesture: gesture, peers: peers, myId: function () { return me; }, connect: connect, disconnect: disconnect };
  function ready() { C = window.HDcore; game = C.game; syncMenu(); list(); }
  if (window.HDcore) ready(); else addEventListener("hdcore-ready", ready, { once: true });
})();
