/* Haldwani Drive: finding your way on foot at GEHU Haldwani. Lists every place you can go and works out walking routes,
   indoors and out, on the walls in campus.js. Each floor of the nine-floor block has its own grid; between floors you take the stairs or a lift. */
(function () {
  "use strict";
  var D = window.HDcampus; if (!D) return;
  var T = D.tower, FH = T.fh, G = 0.5, R = 0.43, X0 = 238, Y0 = 10532, W = 1010, H = 524, levels = {};
  var ORD = ["Ground floor"].concat(T.plan.slice(1).map(function (p) { return p.name; }));

  /* ---- what is solid at each height */
  function level(k) {
    if (levels[k]) return levels[k];
    var z = k * FH, near = new Map();
    var SIZE = { bus: [10.6, 2.7], truck: [7.8, 2.6], car: [4.7, 2.1], bike: [2.2, 0.9], scooter: [1.9, 0.9], cycle: [1.8, 0.7], rick: [3, 1.4] };      // parked vehicles are walked round too
    var cars = k ? [] : D.parked.map(function (v) { var q = SIZE[v[0]] || SIZE.car; return { x: v[1], y: v[2], w: q[0], h: q[1], ca: Math.cos(v[3]), sa: Math.sin(v[3]) }; });
    D.solids.concat(cars).forEach(function (b) {
      if (b.veh || b.door || (b.tw ? z > b.ht - 0.25 || z + 1.7 < (b.z0 || 0) : z > 0)) return;
      var r = Math.hypot(b.w, b.h) / 2 + R + 0.1;
      for (var i = Math.floor((b.x - r) / 8); i <= Math.floor((b.x + r) / 8); i++) for (var j = Math.floor((b.y - r) / 8); j <= Math.floor((b.y + r) / 8); j++) { var q = i * 4096 + j, l = near.get(q); if (l) l.push(b); else near.set(q, [b]); }
    });
    return (levels[k] = { k: k, z: z, near: near, memo: new Uint8Array(W * H) });
  }
  function clear(L, x, y, r) {
    var p = D.toL(x, y), q = T.stair;
    if (p[0] > q.x0 && p[0] < q.x1 - 0.2 && p[1] > q.y0 && p[1] < q.y1) return false;                  // stairs join floors: not part of any one floor
    if (L.k && !D.inTower(x, y)) return false;
    var l = L.near.get(Math.floor(x / 8) * 4096 + Math.floor(y / 8)); if (!l) return true;
    for (var i = 0; i < l.length; i++) { var b = l[i], dx = x - b.x, dy = y - b.y, u = Math.abs(dx * b.ca + dy * b.sa) - b.w / 2, v = Math.abs(-dx * b.sa + dy * b.ca) - b.h / 2; if (Math.hypot(Math.max(u, 0), Math.max(v, 0)) < r) return false; }
    return true;
  }
  function open(L, i, j) { if (i < 0 || j < 0 || i >= W || j >= H) return false; var n = j * W + i; if (!L.memo[n]) L.memo[n] = clear(L, X0 + i * G, Y0 + j * G, R) ? 1 : 2; return L.memo[n] === 1; }
  function snap(L, x, y, far) {
    var ci = Math.round((x - X0) / G), cj = Math.round((y - Y0) / G);
    for (var r = 0; r <= (far || 12); r++) { var best = null, bd = 1e9; for (var i = -r; i <= r; i++) for (var j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r && open(L, ci + i, cj + j)) { var d = i * i + j * j; if (d < bd) { bd = d; best = [ci + i, cj + j]; } } if (best) return best; }
    return null;
  }
  // can you walk straight from a to b?
  function sees(L, a, b) { var n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25); for (var i = 1; i < n; i++) if (!clear(L, a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, R - 0.03)) return false; return true; }

  /* ---- shortest walk on one floor (A*), then pulled tight */
  function notes() { return { gs: new Float32Array(W * H), from: new Int32Array(W * H), mark: new Int32Array(W * H), run: 0 }; }
  var mine = notes(), theirs = null;
  function path(k, x0, y0, x1, y1) { return search(mine, k, x0, y0, x1, y1)(1e9); }
  // a search you can do in parts: call what it returns with a number of milliseconds until it gives the way (or null: there is none); undefined means not finished.
  // most: give up after looking at this many spots
  function search(M, k, x0, y0, x1, y1, most) {
    var gs = M.gs, from = M.from, mark = M.mark, L = level(k), s = snap(L, x0, y0), t = snap(L, x1, y1, 24); if (!s || !t) return function () { return null; };
    var run = M.run += 2, pts = null, out = null, at = 0, S = s[1] * W + s[0], E = t[1] * W + t[0], hk = [], hv = [], N = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    function push(v, key) { var i = hk.length; hk.push(key); hv.push(v); while (i) { var p = (i - 1) >> 1; if (hk[p] <= key) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = key; hv[i] = v; }
    function pop() { var v = hv[0], key = hk.pop(), w = hv.pop(), n = hk.length, i = 0; if (n) { for (;;) { var c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hk[c + 1] < hk[c]) c++; if (hk[c] >= key) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = key; hv[i] = w; } return v; }
    function h(v) { var a = Math.abs(v % W - t[0]), b = Math.abs((v / W | 0) - t[1]); return (Math.max(a, b) + 0.414 * Math.min(a, b)) * 1.12; }
    gs[S] = 0; from[S] = -1; mark[S] = run; push(S, h(S));
    return function (ms) {
    var end = performance.now() + ms, tick = 0;
    while (!pts && hk.length) {
      if (++tick % 128 === 0 && performance.now() > end) return undefined;
      var v = pop(); if (v === E) break; if (mark[v] === run + 1) continue; mark[v] = run + 1; if (most && --most < 0) return null; var i = v % W, j = v / W | 0;
      for (var q = 0; q < 8; q++) { var n = N[q], a = i + n[0], b = j + n[1]; if (!open(L, a, b) || (q > 3 && (!open(L, i, b) || !open(L, a, j)))) continue; var u = b * W + a, g = gs[v] + n[2]; if (mark[u] === run + 1 || (mark[u] === run && gs[u] <= g)) continue; mark[u] = run; gs[u] = g; from[u] = v; push(u, g + h(u)); }
    }
    if (mark[E] < run) return null;
    if (!pts) { pts = []; for (var c = E; c !== -1; c = from[c]) pts.push([X0 + (c % W) * G, Y0 + (c / W | 0) * G]); pts.reverse(); out = [pts[0]]; }
    while (at < pts.length - 1) { if (performance.now() > end) return undefined; var to = Math.min(pts.length - 1, at + 160); while (to > at + 1 && !sees(L, pts[at], pts[to])) to = at + Math.max(1, Math.floor((to - at) * 0.7)); out.push(pts[to]); at = to; }
    return out;
    };
  }
  // the people's questions wait in a line and are worked on for a little while each frame
  var line = [], now = null;
  function ask(k, x0, y0, x1, y1, most, first, done) { var q = [k, x0, y0, x1, y1, most, done]; if (first) line.unshift(q); else line.push(q); if (line.length > 40) line.pop()[6](null); }
  function think(ms) {
    var end = performance.now() + ms; theirs = theirs || notes();
    do { if (!now) { var q = line.shift(); if (!q) return; now = { go: search(theirs, q[0], q[1], q[2], q[3], q[4], q[5]), done: q[6] }; } var r = now.go(Math.max(0.5, end - performance.now())); if (r === undefined) return; var d = now.done; now = null; d(r); } while (performance.now() < end);
  }
  function levelOf(x, y, z) { return D.inTower(x, y) ? Math.round((z || 0) / FH) : 0; }

  /* ---- places, by name */
  var places = [], up = D.L(14.2, 168.6);
  function add(name, group, x, y, k, lx, ly) { places.push({ name: name, group: group, kind: "campus", walk: true, x: x, y: y, k: k, z: k * FH, lx: lx === undefined ? x : lx, ly: ly === undefined ? y : ly }); }
  var SPOT = { "Physics Lab": [-20.2, 6], "Computer Lab 1": [-20.2, 20], "Computer Lab 2": [-20.2, 36], "Lecture Theatre 1": [-13.8, 4], "Lecture Theatre 2": [-13.8, 26], "Reception": [-13, 52], "Open Auditorium": [-20.4, 74], "Mechanical Lab": [-20.4, 104], "Library": [-13.4, 79], "Canteen": [-12.6, 109], "Main entrance": [6, 50], "Main lawn": [14, 28] };
  D.rooms.forEach(function (r) { var s = SPOT[r[0]]; if (!s) return; var p = D.L(s[0], s[1]), q = D.L((r[1] + r[3]) / 2, (r[2] + r[4]) / 2); add(r[0], "Main building", p[0], p[1], 0, q[0], q[1]); });
  var OUT = { "Main gate": [712, 10568], "Admission Office": [697, 10588], "Nescafe corner": [363.5, 10565], "Tuck shop": [264, 10654] };
  D.areas.forEach(function (r) { if (/petrol|midas|banquet|avenue|campus grounds/i.test(r[0])) return; var s = OUT[r[0]] || [(r[1] + r[3]) / 2, (r[2] + r[4]) / 2]; add(r[0], "Campus", s[0], s[1], 0, (r[1] + r[3]) / 2, (r[2] + r[4]) / 2); });
  var INTO = { nw: [13.6, 158], ne: [33.4, 158], e: [35.4, 171], se: [32.7, 180.6], s: [17.8, 180.6], sw: [14.5, 180.6] }, ids = Object.keys(INTO);
  T.plan.forEach(function (f, k) {
    f.rooms.slice(0, 6).forEach(function (r, i) { var s = INTO[ids[i]], p = D.L(s[0], s[1]), q = D.L((r[1] + r[3]) / 2, (r[2] + r[4]) / 2); add(r[0], "Nine-floor block, " + f.name.toLowerCase(), p[0], p[1], k, q[0], q[1]); });
    var l = D.L(23.5, 156); add(k ? "Lobby, " + f.name.toLowerCase() : "Nine-floor block entrance", "Nine-floor block", l[0], l[1], k);
  });
  var rt = D.L(23.5, 164.9); add("Roof terrace", "Nine-floor block", rt[0], rt[1], T.floors);

  // the way from where you stand to a place: only the part on your own floor, and what to do at the end of it
  function route(me, to) {
    var k = levelOf(me.x, me.y, me.z), same = k === to.k, goal = same ? to : { x: up[0], y: up[1] }, pts = path(k, me.x, me.y, goal.x, goal.y); if (!pts) return null;
    var len = 0; for (var i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return { pts: pts, len: len, foot: true, y: k * FH, k: k, note: same ? "" : "Take the stairs or lift to " + (to.k === T.floors ? "the roof" : "the " + ORD[to.k].toLowerCase()) };
  }
  // shorten a route as you walk along it; null when you have left it
  function trim(r, me) {
    if (levelOf(me.x, me.y, me.z) !== r.k) return null;
    var P = r.pts, best = null, bd = 3.2;
    for (var i = 1; i < Math.min(P.length, 5); i++) { var a = P[i - 1], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((me.x - a[0]) * dx + (me.y - a[1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(me.x - a[0] - dx * t, me.y - a[1] - dy * t); if (d < bd) { bd = d; best = [i, a[0] + dx * t, a[1] + dy * t]; } }
    if (!best) return null;
    var pts = [[best[1], best[2]]].concat(P.slice(best[0])), len = 0; for (i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return { pts: pts, len: len, foot: true, y: r.y, k: r.k, note: r.note };
  }
  // work out what is solid a little at a time while the browser is idle, so that the first routes are quick too
  var warmAt = 0; function warm(dl) { var L = level(0), t = performance.now(); while (warmAt < W * H && performance.now() - t < 6) { for (var i = 0; i < 400 && warmAt < W * H; i++, warmAt++) open(L, warmAt % W, warmAt / W | 0); } if (warmAt < W * H) later(warm); }
  function later(f) { if (window.requestIdleCallback) requestIdleCallback(f, { timeout: 400 }); else setTimeout(f, 30); }
  addEventListener("hd3d-ready", function () { later(warm); });
  window.HDguide = { warmed: function () { return warmAt / (W * H); }, places: places, path: path, ask: ask, think: think, route: route, trim: trim, levelOf: levelOf, floorNames: ORD.concat("Roof"), clear: function (k, x, y, r) { return clear(level(k), x, y, r); }, sees: function (k, a, b) { return sees(level(k), a, b); }, free: function (k, x, y) { return clear(level(k), x, y, R); } };
})();
