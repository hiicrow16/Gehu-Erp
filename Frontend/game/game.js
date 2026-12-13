/* Haldwani Drive - an open-city driving game on the real street map of Haldwani.
   Map: game/haldwani-map.json, built from OpenStreetMap (© OpenStreetMap contributors, ODbL).
   Units are metres; x grows east, y grows south. Plain JS, no dependencies. */
(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var canvas = $("#gw"), ctx = canvas.getContext("2d");
  var mini = $("#mini"), mctx = mini.getContext("2d");
  var big = $("#bigmap"), bctx = big.getContext("2d");
  var isTouch = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
  var reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ------------------------------------------------------------------ constants */
  var ROAD_W = [15, 13, 11, 9.5, 7.5, 5.5];                     // trunk, primary, secondary, tertiary, residential, service
  var ROAD_FILL = ["#5a5e67", "#5d616a", "#62666f", "#686c74", "#72757c", "#7e8187"];
  var ROAD_EDGE = ["#3a3d44", "#3c3f46", "#40434a", "#45484f", "#4c4f56", "#56595f"];
  var ROUTE_W = [1, 1, 1.05, 1.15, 1.35, 1.9];                   // GPS prefers bigger roads
  var CELL = 64, SC = 16;                                      // SC: finer cells for the campus walls
  var ROOF = ["#e8dcc8", "#dccaa9", "#cfae8e", "#c2c3c8", "#e6e2da", "#d9b9b2", "#d6cdb8", "#bfae9d", "#e2d3bd"];
  var KIND_COL = { campus: "#7B2230", station: "#1E2E48", bus: "#1E2E48", sight: "#b06a10", fun: "#6a3d8f", hospital: "#c0392b", college: "#2f6b4f", police: "#1d4e89", market: "#b06a10", area: "#56595f", pin: "#7B2230" };
  // every vehicle you can drive. Speeds in m/s (x3.6 = km/h). pts + r: circles along its length used for bumps; h: height; cam: camera distance;
  // on: you get "on" it, not "in"; two: two wheels (leans, and a hard crash throws you off); snd: engine pitch, pitch per m/s, volume
  var VEH = {
    car:     { n: "Car", len: 4.5, wid: 2.0, h: 1.45, pts: [-1.2, 1.2], r: 1.05, max: 34, top: 46, off: 11, acc: 9.5, turn: 1, cam: 1, snd: [38, 2.6, 1] },
    sport:   { n: "Sports car", len: 4.4, wid: 2.0, h: 1.3, pts: [-1.2, 1.2], r: 1.05, max: 46, top: 60, off: 12, acc: 14, turn: 1.08, cam: 1, snd: [52, 3, 1.1] },
    jeep:    { n: "Jeep", len: 4.0, wid: 1.9, h: 1.9, pts: [-1.05, 1.05], r: 1, max: 30, top: 38, off: 22, acc: 9, turn: 1, cam: 1.08, snd: [32, 2.4, 1] },
    bike:    { n: "Motorbike", len: 2.1, wid: 0.8, h: 1.2, pts: [-0.6, 0.6], r: 0.45, max: 36, top: 48, off: 14, acc: 12, turn: 1.15, cam: 0.74, on: true, two: true, snd: [56, 3.4, 0.9] },
    scooter: { n: "Scooter", len: 1.8, wid: 0.7, h: 1.1, pts: [-0.5, 0.5], r: 0.42, max: 20, top: 25, off: 8, acc: 6.5, turn: 1.2, cam: 0.7, on: true, two: true, snd: [72, 3, 0.6] },
    cycle:   { n: "Bicycle", len: 1.75, wid: 0.6, h: 1.1, pts: [-0.5, 0.5], r: 0.38, max: 6.5, top: 11, off: 5, acc: 3.2, turn: 1.2, cam: 0.68, on: true, two: true, snd: [0, 0, 0] },
    rick:    { n: "E-rickshaw", len: 2.8, wid: 1.4, h: 2.1, pts: [-0.7, 0.7], r: 0.75, max: 11, top: 14, off: 6, acc: 4.5, turn: 1.1, cam: 0.92, snd: [110, 5, 0.35] },
    bus:     { n: "Bus", len: 10.5, wid: 2.5, h: 3, pts: [-4, -2, 0, 2, 4], r: 1.28, max: 22, top: 26, off: 8, acc: 5, turn: 0.62, cam: 2, snd: [26, 1.8, 1.2] },
    truck:   { n: "Truck", len: 7.6, wid: 2.4, h: 3, pts: [-2.6, -0.9, 0.9, 2.6], r: 1.24, max: 22, top: 26, off: 11, acc: 5, turn: 0.7, cam: 1.75, snd: [24, 1.9, 1.2] },
    tractor: { n: "Tractor", len: 3.4, wid: 1.9, h: 2.3, pts: [-0.75, 0.75], r: 0.95, max: 10, top: 13, off: 10, acc: 4, turn: 0.95, cam: 1.05, on: true, snd: [22, 4, 1.2] },
    heli:    { n: "Helicopter", len: 4.6, wid: 2.1, h: 2.4, pts: [-1, 1], r: 1.2, max: 46, top: 46, off: 46, acc: 9, turn: 1, cam: 2.05, fly: true, snd: [44, 0.5, 1.5] }
  };
  var KINDS = Object.keys(VEH);                                  // the order is also the number sent to other players: only add at the end
  var CEILING = 130;                                             // how high a helicopter may go

  /* ------------------------------------------------------------------ state */
  var M = null;                 // raw map
  var NX = [], NY = [];         // graph nodes
  var E = [];                   // edges: {a,b,xs,ys,cum,len,c,name}
  var ADJ = [];                 // node -> [edge ids]
  var S = null;                 // segment typed arrays
  var nSeg = 0, segStamp, stamp = 1;
  var grid = new Map();
  var CAMP = window.HDcampus, solidAt = new Map();   // the GEHU campus (campus.js) and its walls per grid cell
  var cells = new Map();        // generated buildings/trees per cell
  var bounds = { x0: 0, y0: 0, x1: 0, y1: 0 };
  var targets = [];             // snapped landmarks and areas

  var W = 0, H = 0, DPR = 1;
  var keys = {};
  var game = {
    state: "menu", mode: "free", cash: +(localStorage.getItem("hd-cash") || 0),
    car: { x: 0, y: 0, z: 0, a: 0, vx: 0, vy: 0, vz: 0, steer: 0, boost: 1, bumpT: 0, k: "car", col: "#8d2235", rotor: 0 },   // what you drive, or last drove
    ped: { on: false, x: 0, y: 0, a: 0, vx: 0, vy: 0, z: 0, vz: 0, hitT: 0 },
    cam: { x: 0, y: 0, s: 4 },
    mission: null, route: null, routeT: 0, wp: null,
    peers: [], ride: null,          // other people online (net.js) and the one whose car you're riding in
    parked: [],                     // empty vehicles standing about, yours for the taking
    look: { fp: localStorage.getItem("hd-fp") === "1", pitch: 0, locked: false },     // on foot: first person, up/down angle, mouse captured
    npcs: [], t: 0, road: null, area: "", sound: localStorage.getItem("hd-sound") !== "off"
  };

  /* ------------------------------------------------------------------ helpers */
  function key(cx, cy) { return (cx + 4000) * 8192 + (cy + 4000); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function fmtTime(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
  function km(m) { return m >= 1000 ? (m / 1000).toFixed(1) + " km" : Math.round(m / 10) * 10 + " m"; }
  function toast(msg, cls) {
    var el = document.createElement("div"); el.className = "toast " + (cls || ""); el.textContent = msg;
    var box = $("#toasts"); box.appendChild(el); while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(function () { el.classList.add("out"); setTimeout(function () { el.remove(); }, 400); }, 2200);
  }

  /* ------------------------------------------------------------------ map build */
  function build(map) {
    M = map;
    // 1. graph: a node wherever ways share a point, plus way ends
    var cnt = new Map();
    M.roads.forEach(function (r) {
      var p = r[2], last = "";
      for (var i = 0; i < p.length; i += 2) { var k = p[i] + "," + p[i + 1]; if (k === last) continue; last = k; cnt.set(k, (cnt.get(k) || 0) + 1); }
    });
    var nid = new Map();
    function node(x, y) {
      var k = x + "," + y, id = nid.get(k);
      if (id === undefined) { id = NX.length; nid.set(k, id); NX.push(x); NY.push(y); ADJ.push([]); }
      return id;
    }
    var segs = [];
    function edge(a, b, xs, ys, c, name) {
      var cum = [0], len = 0;
      for (var i = 1; i < xs.length; i++) { len += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]); cum.push(len); }
      if (len < 0.5) return;
      var id = E.length;
      E.push({ a: a, b: b, xs: xs, ys: ys, cum: cum, len: len, c: c, name: name });
      ADJ[a].push(id); if (b !== a) ADJ[b].push(id);
      for (var j = 1; j < xs.length; j++) segs.push(xs[j - 1], ys[j - 1], xs[j], ys[j], c, id, j - 1);
    }
    M.roads.forEach(function (r) {
      var p = r[2], xs = [], ys = [];
      for (var i = 0; i < p.length; i += 2) { if (xs.length && xs[xs.length - 1] === p[i] && ys[ys.length - 1] === p[i + 1]) continue; xs.push(p[i]); ys.push(p[i + 1]); }
      if (xs.length < 2) return;
      var cx = [xs[0]], cy = [ys[0]], start = node(xs[0], ys[0]);
      for (var j = 1; j < xs.length; j++) {
        cx.push(xs[j]); cy.push(ys[j]);
        if (j === xs.length - 1 || cnt.get(xs[j] + "," + ys[j]) > 1) {
          var end = node(xs[j], ys[j]);
          edge(start, end, cx, cy, r[0], r[1]);
          cx = [xs[j]]; cy = [ys[j]]; start = end;
        }
      }
    });
    // 2. segments in typed arrays + spatial grid
    nSeg = segs.length / 7;
    S = { ax: new Float32Array(nSeg), ay: new Float32Array(nSeg), bx: new Float32Array(nSeg), by: new Float32Array(nSeg), c: new Uint8Array(nSeg), e: new Int32Array(nSeg), k: new Int32Array(nSeg) };
    segStamp = new Int32Array(nSeg);
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (var i = 0; i < nSeg; i++) {
      var o = i * 7, ax = segs[o], ay = segs[o + 1], bx = segs[o + 2], by = segs[o + 3];
      S.ax[i] = ax; S.ay[i] = ay; S.bx[i] = bx; S.by[i] = by; S.c[i] = segs[o + 4]; S.e[i] = segs[o + 5]; S.k[i] = segs[o + 6];
      x0 = Math.min(x0, ax, bx); y0 = Math.min(y0, ay, by); x1 = Math.max(x1, ax, bx); y1 = Math.max(y1, ay, by);
      var pad = ROAD_W[S.c[i]] / 2 + 2;
      var gx0 = Math.floor((Math.min(ax, bx) - pad) / CELL), gx1 = Math.floor((Math.max(ax, bx) + pad) / CELL);
      var gy0 = Math.floor((Math.min(ay, by) - pad) / CELL), gy1 = Math.floor((Math.max(ay, by) + pad) / CELL);
      for (var gx = gx0; gx <= gx1; gx++) for (var gy = gy0; gy <= gy1; gy++) {
        var kk = key(gx, gy), list = grid.get(kk); if (!list) grid.set(kk, list = []); list.push(i);
      }
    }
    bounds = { x0: x0 - 300, y0: y0 - 300, x1: x1 + 300, y1: y1 + 300 };
    // 3. GPS targets snapped onto drivable roads
    M.marks.forEach(function (m) { addTarget(m[0], m[1], m[2], m[3]); });
    M.areas.forEach(function (a) { addTarget(a[0], "area", a[1], a[2]); });
    if (CAMP) {
      CAMP.setPoly(M.campus);
      CAMP.solids.forEach(function (b) {
        var ex = Math.abs(b.w / 2 * b.ca) + Math.abs(b.h / 2 * b.sa) + 2, ey = Math.abs(b.w / 2 * b.sa) + Math.abs(b.h / 2 * b.ca) + 2;
        for (var gx = Math.floor((b.x - ex) / SC); gx <= Math.floor((b.x + ex) / SC); gx++) for (var gy = Math.floor((b.y - ey) / SC); gy <= Math.floor((b.y + ey) / SC); gy++) {
          var kk = key(gx, gy), l = solidAt.get(kk); if (!l) solidAt.set(kk, l = []); l.push(b);
        }
      });
      var t = targetByName("GEHU Haldwani Campus"); if (t) { t.x = CAMP.gatePoint[0]; t.y = CAMP.gatePoint[1]; }      // you arrive at the main gate
    }
  }
  function addTarget(name, kind, x, y) {
    var n = nearestSeg(x, y, 600, 4);
    if (!n) return;
    targets.push({ name: name, kind: kind, x: n.px, y: n.py, rx: x, ry: y });
  }

  /* nearest road segment (class <= maxC) within r metres */
  function nearestSeg(x, y, r, maxC) {
    if (maxC === undefined) maxC = 5;
    stamp++;
    var best = null, bd = r * r;
    var gx0 = Math.floor((x - r) / CELL), gx1 = Math.floor((x + r) / CELL), gy0 = Math.floor((y - r) / CELL), gy1 = Math.floor((y + r) / CELL);
    for (var gx = gx0; gx <= gx1; gx++) for (var gy = gy0; gy <= gy1; gy++) {
      var list = grid.get(key(gx, gy)); if (!list) continue;
      for (var j = 0; j < list.length; j++) {
        var i = list[j]; if (segStamp[i] === stamp) continue; segStamp[i] = stamp;
        if (S.c[i] > maxC) continue;
        var ax = S.ax[i], ay = S.ay[i], dx = S.bx[i] - ax, dy = S.by[i] - ay, L2 = dx * dx + dy * dy || 1;
        var t = clamp(((x - ax) * dx + (y - ay) * dy) / L2, 0, 1), px = ax + dx * t, py = ay + dy * t;
        var d = (x - px) * (x - px) + (y - py) * (y - py);
        if (d < bd) { bd = d; best = { i: i, d: 0, px: px, py: py, t: t }; }
      }
    }
    if (best) best.d = Math.sqrt(bd);
    return best;
  }
  function segsInRect(x0, y0, x1, y1, cb) {
    stamp++;
    var gx0 = Math.floor(x0 / CELL), gx1 = Math.floor(x1 / CELL), gy0 = Math.floor(y0 / CELL), gy1 = Math.floor(y1 / CELL);
    for (var gx = gx0; gx <= gx1; gx++) for (var gy = gy0; gy <= gy1; gy++) {
      var list = grid.get(key(gx, gy)); if (!list) continue;
      for (var j = 0; j < list.length; j++) { var i = list[j]; if (segStamp[i] !== stamp) { segStamp[i] = stamp; cb(i); } }
    }
  }
  function along(n) { var e = E[S.e[n.i]], k = S.k[n.i]; return e.cum[k] + (e.cum[k + 1] - e.cum[k]) * n.t; }

  /* ------------------------------------------------------------------ procedural buildings and trees, generated per cell on demand */
  function cell(cx, cy) {
    var k = key(cx, cy), c = cells.get(k);
    if (c) return c;
    c = { b: [], t: [] }; cells.set(k, c);
    var r = rng(cx * 73856093 ^ cy * 19349663);
    var list = grid.get(k) || [];
    var dens = [0.3, 0.5, 0.65, 0.75, 0.8, 0.3];
    for (var j = 0; j < list.length; j++) {
      var i = list[j], ax = S.ax[i], ay = S.ay[i], bx = S.bx[i], by = S.by[i];
      var mx = (ax + bx) / 2, my = (ay + by) / 2;
      if (Math.floor(mx / CELL) !== cx || Math.floor(my / CELL) !== cy) continue;   // each segment handled by one cell
      var sc = S.c[i], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
      if (L < 12) continue;
      var ux = dx / L, uy = dy / L, n = Math.floor(L / 19);
      for (var q = 0; q < n; q++) for (var side = -1; side <= 1; side += 2) {
        if (r() > dens[sc]) continue;
        var w = 9 + r() * 10, d = 8 + r() * 10, off = ROAD_W[sc] / 2 + 3 + d / 2;
        var t = (q + 0.5) / n, x = ax + dx * t + -uy * side * off, y = ay + dy * t + ux * side * off;
        if (!clearOfRoads(x, y, w, d, ux, uy)) continue;
        var rad = Math.max(w, d) * 0.45, clash = false;
        forNearBuildings(x, y, 1, function (o) { if (!clash && Math.hypot(o.x - x, o.y - y) < (rad + o.r) * 0.95) clash = true; }, c);
        if (clash || (CAMP && CAMP.reserved(x, y, 11))) continue;
        c.b.push({ x: x, y: y, w: w, h: d, ca: ux, sa: uy, r: rad, col: ROOF[(r() * ROOF.length) | 0], tall: r() < 0.25 });
      }
    }
    var nt = (r() * 7) | 0;
    for (var m = 0; m < nt; m++) {
      var tx = (cx + r()) * CELL, ty = (cy + r()) * CELL, nr = nearestSeg(tx, ty, 16);
      if ((nr && nr.d < ROAD_W[S.c[nr.i]] / 2 + 3) || (CAMP && CAMP.reserved(tx, ty, 2))) continue;
      var hit = false; forNearBuildings(tx, ty, 0, function (o) { if (Math.hypot(o.x - tx, o.y - ty) < o.r + 3) hit = true; }, c);
      if (!hit) c.t.push({ x: tx, y: ty, r: 2.2 + r() * 2.4, g: r() < 0.5 ? "#6f8f4e" : "#5f7f43" });
    }
    return c;
  }
  // a building may not touch any road: test its centre and four corners
  function clearOfRoads(x, y, w, d, ca, sa) {
    var hw = w / 2, hh = d / 2, pts = [[0, 0], [-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh], [0, -hh], [hw, 0], [0, hh], [-hw, 0]];
    for (var i = 0; i < pts.length; i++) {
      var px = x + pts[i][0] * ca - pts[i][1] * sa, py = y + pts[i][0] * sa + pts[i][1] * ca;
      var n = nearestSeg(px, py, 40);
      if (n && n.d < ROAD_W[S.c[n.i]] / 2 + (i ? 1.5 : Math.min(w, d) / 2 + 1.5)) return false;
    }
    return true;
  }
  // campus walls within about m metres
  function nearSolids(x, y, m, cb) {
    if (!CAMP || x < 200 || x > 840 || y < 10460 || y > 10830) return;
    stamp++;
    for (var gx = Math.floor((x - m) / SC); gx <= Math.floor((x + m) / SC); gx++) for (var gy = Math.floor((y - m) / SC); gy <= Math.floor((y + m) / SC); gy++) {
      var l = solidAt.get(key(gx, gy)); if (l) for (var i = 0; i < l.length; i++) if (l[i].seen !== stamp) { l[i].seen = stamp; cb(l[i]); }
    }
  }
  // visit buildings near a point; `extra` is a cell still being generated
  function forNearBuildings(x, y, ring, cb, extra) {
    var cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    for (var gx = cx - ring; gx <= cx + ring; gx++) for (var gy = cy - ring; gy <= cy + ring; gy++) {
      var c = cells.get(key(gx, gy)); if (c) for (var i = 0; i < c.b.length; i++) cb(c.b[i]);
    }
    nearSolids(x, y, ring ? 12 : 0, cb);
    if (extra && !cells.has(key(cx, cy))) for (var j = 0; j < extra.b.length; j++) cb(extra.b[j]);
  }

  /* ------------------------------------------------------------------ GPS (A*) */
  function Heap() { this.k = []; this.v = []; }
  Heap.prototype.push = function (val, pri) {
    var k = this.k, v = this.v, i = k.length; k.push(pri); v.push(val);
    while (i > 0) { var p = (i - 1) >> 1; if (k[p] <= pri) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = pri; v[i] = val;
  };
  Heap.prototype.pop = function () {
    var k = this.k, v = this.v, top = v[0], lk = k.pop(), lv = v.pop(), n = k.length;
    if (n) {
      var i = 0;
      for (;;) { var l = 2 * i + 1, r = l + 1, m = i; var mk = lk;
        if (l < n && k[l] < mk) { m = l; mk = k[l]; } if (r < n && k[r] < mk) m = r;
        if (m === i) break; k[i] = k[m]; v[i] = v[m]; i = m; }
      k[i] = lk; v[i] = lv;
    }
    return top;
  };
  Heap.prototype.minKey = function () { return this.k.length ? this.k[0] : Infinity; };

  function findRoute(sx, sy, tx, ty) {
    var s = nearestSeg(sx, sy, 300, 5), t = nearestSeg(tx, ty, 300, 5);
    if (!s || !t) return null;
    var es = E[S.e[s.i]], et = E[S.e[t.i]], as = along(s), at = along(t);
    var pts;
    if (S.e[s.i] === S.e[t.i]) {                       // same edge: walk along it
      pts = edgeSlice(es, as, at); pts.unshift([s.px, s.py]); pts.push([t.px, t.py]);
      return mkRoute(pts);
    }
    var g = new Map(), prev = new Map(), heap = new Heap(), best = Infinity, bestNode = -1;
    function h(n) { return Math.hypot(NX[n] - t.px, NY[n] - t.py); }
    function relax(n, cost, from) { if (cost < (g.has(n) ? g.get(n) : Infinity)) { g.set(n, cost); prev.set(n, from); heap.push(n, cost + h(n)); } }
    relax(es.a, as * ROUTE_W[es.c], -1); relax(es.b, (es.len - as) * ROUTE_W[es.c], -1);
    var goalA = et.a, goalB = et.b, ow = ROUTE_W[et.c], guard = 0;
    while (heap.k.length && guard++ < 200000) {
      if (heap.minKey() >= best) break;
      var u = heap.pop(), gu = g.get(u);
      if (u === goalA && gu + at * ow < best) { best = gu + at * ow; bestNode = u; }
      if (u === goalB && gu + (et.len - at) * ow < best) { best = gu + (et.len - at) * ow; bestNode = u; }
      var adj = ADJ[u];
      for (var j = 0; j < adj.length; j++) {
        var e = E[adj[j]]; if (e.c > 5) continue;
        var v = e.a === u ? e.b : e.a;
        relax(v, gu + e.len * ROUTE_W[e.c], adj[j]);
      }
    }
    if (bestNode < 0) return null;
    // rebuild: node chain back to the start edge
    var chain = [], n = bestNode;
    while (prev.get(n) !== -1) { var eid = prev.get(n), ee = E[eid]; chain.push([eid, n]); n = ee.a === n ? ee.b : ee.a; }
    pts = [[s.px, s.py]];
    pts = pts.concat(edgeSlice(es, as, n === es.a ? 0 : es.len)); pts.push([NX[n], NY[n]]);
    for (var c = chain.length - 1; c >= 0; c--) {
      var ed = E[chain[c][0]], to = chain[c][1];
      pts = pts.concat(edgeSlice(ed, to === ed.a ? ed.len : 0, to === ed.a ? 0 : ed.len)); pts.push([NX[to], NY[to]]);
    }
    pts = pts.concat(edgeSlice(et, bestNode === et.a ? 0 : et.len, at));
    pts.push([t.px, t.py]);
    return mkRoute(pts);
  }
  function edgeSlice(e, from, to) {
    var out = [], i;
    if (from <= to) { for (i = 0; i < e.xs.length; i++) if (e.cum[i] > from && e.cum[i] < to) out.push([e.xs[i], e.ys[i]]); }
    else { for (i = e.xs.length - 1; i >= 0; i--) if (e.cum[i] < from && e.cum[i] > to) out.push([e.xs[i], e.ys[i]]); }
    return out;
  }
  function mkRoute(pts) { var len = 0; for (var i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return { pts: pts, len: len }; }

  function line(o, p) { o.beginPath(); for (var i = 0; i < p.length; i += 2) o[i ? "lineTo" : "moveTo"](p[i], p[i + 1]); }

  /* ------------------------------------------------------------------ traffic */
  var NPC_TYPES = [
    { t: "car", len: 4.2, wid: 1.9, sp: [9, 15], w: 38 },
    { t: "rick", len: 2.8, wid: 1.4, sp: [5, 8], w: 18 },
    { t: "bus", len: 10.5, wid: 2.5, sp: [8, 12], w: 7 },
    { t: "bike", len: 2.1, wid: 0.8, sp: [10, 16], w: 15 },
    { t: "scooter", len: 1.8, wid: 0.7, sp: [7, 12], w: 13 },
    { t: "cycle", len: 1.75, wid: 0.6, sp: [3, 5], w: 8 },
    { t: "jeep", len: 4, wid: 1.9, sp: [8, 13], w: 7 },
    { t: "truck", len: 7.6, wid: 2.4, sp: [7, 11], w: 6 },
    { t: "tractor", len: 3.4, wid: 1.9, sp: [4, 6], w: 3 }
  ];
  var CAR_COLS = ["#f2f2f2", "#c9ccd2", "#2d2f36", "#b23a3a", "#2c5d9e", "#d9a441", "#3c7a5a", "#8a8d93"];
  var PAINT = { rick: ["#2f7d45", "#2c5d9e"], bus: ["#ece9e0"], truck: ["#c9542b", "#2f6f8f", "#b9892b"], tractor: ["#b3322c", "#2c5d9e"], jeep: ["#4a5a3c", "#23262b", "#8a2b2b", "#d9d6cc"], sport: ["#c8201f", "#e0b21c", "#1f4fa8"],
    bike: ["#23262b", "#8a2b2b", "#1f3f6b", "#3d4a3a"], scooter: ["#d9d6cc", "#b23a3a", "#3c7a8a", "#23262b"], cycle: ["#b23a3a", "#1f5a8f", "#23262b", "#2f7d45"], heli: ["#b3322c", "#1f4fa8", "#e8e4da"] };
  function paintFor(k) { var l = PAINT[k] || CAR_COLS; return l[(Math.random() * l.length) | 0]; }
  function pickType(r) { var tot = 0, i; for (i = 0; i < NPC_TYPES.length; i++) tot += NPC_TYPES[i].w; var x = r * tot; for (i = 0; i < NPC_TYPES.length; i++) { x -= NPC_TYPES[i].w; if (x <= 0) return NPC_TYPES[i]; } return NPC_TYPES[0]; }

  function viewR() { return R3() ? 170 : Math.hypot(W, H) / 2 / (game.cam.s || 4); }
  function spawnNPC(minD, maxD) {
    var car = actor(), ang = Math.random() * Math.PI * 2;
    if (minD === undefined) { minD = viewR() + 15; maxD = minD + 140; }
    var dist = minD + Math.random() * (maxD - minD);
    var x = car.x + Math.cos(ang) * dist, y = car.y + Math.sin(ang) * dist;
    var n = nearestSeg(x, y, 80, 4); if (!n) return;
    if (Math.hypot(n.px - car.x, n.py - car.y) < Math.max(25, minD * 0.8)) return;
    if (Math.random() < 0.08) { // a cow, Haldwani style: stands about on the road
      game.npcs.push({ cow: true, x: n.px + (Math.random() - 0.5) * 3, y: n.py + (Math.random() - 0.5) * 3, a: Math.random() * 6.28, r: 1.3, hold: 0, len: 2.3, wid: 0.95 });
      return;
    }
    var e = S.e[n.i], ty = pickType(Math.random());
    if (E[e].c > 3 && (ty.t === "bus" || ty.t === "truck")) ty = NPC_TYPES[0];
    game.npcs.push({ e: e, dir: Math.random() < 0.5 ? 1 : -1, s: along(n), sp: ty.sp[0] + Math.random() * (ty.sp[1] - ty.sp[0]), v: 0, type: ty,
      col: paintFor(ty.t), hold: 0, x: n.px, y: n.py, a: 0 });
  }
  function posOnEdge(e, s) {
    var cum = e.cum, i = 1;
    while (i < cum.length - 1 && cum[i] < s) i++;
    var t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
    return { x: e.xs[i - 1] + (e.xs[i] - e.xs[i - 1]) * t, y: e.ys[i - 1] + (e.ys[i] - e.ys[i - 1]) * t, a: Math.atan2(e.ys[i] - e.ys[i - 1], e.xs[i] - e.xs[i - 1]) };
  }
  function updateNPCs(dt) {
    var car = actor(), list = game.npcs;
    var want = isTouch ? 16 : 24;
    if (list.length < want && Math.random() < 0.5) spawnNPC();
    for (var i = list.length - 1; i >= 0; i--) {
      var n = list[i];
      if (Math.hypot(n.x - car.x, n.y - car.y) > viewR() + 320) { list.splice(i, 1); continue; }
      if (n.cow) { // cows amble very slowly
        n.hold -= dt; if (n.hold < 0) { n.hold = 2 + Math.random() * 5; n.a += (Math.random() - 0.5) * 1.5; }
        n.x += Math.cos(n.a) * 0.25 * dt; n.y += Math.sin(n.a) * 0.25 * dt; continue;
      }
      var e = E[n.e];
      // brake for whatever is just ahead (player or another vehicle)
      var fx = Math.cos(n.a), fy = Math.sin(n.a), block = false;
      var ahead = function (ox, oy) { var dx = ox - n.x, dy = oy - n.y, f = dx * fx + dy * fy, l = Math.abs(-dx * fy + dy * fx); return f > 0 && f < n.type.len / 2 + 9 && l < 2.6; };
      if (!(car.z > 3) && ahead(car.x, car.y)) block = true;
      if (game.ped.on && ahead(game.car.x, game.car.y)) block = true;
      for (var pk = 0; pk < game.parked.length && !block; pk++) if (game.parked[pk].mine && ahead(game.parked[pk].x, game.parked[pk].y)) block = true;   // something you left in the road
      for (var j = 0; j < list.length && !block; j++) if (list[j] !== n && ahead(list[j].x, list[j].y)) block = true;
      if (n.hold > 0) { n.hold -= dt; block = true; }
      n.v += ((block ? 0 : n.sp) - n.v) * Math.min(1, dt * (block ? 4 : 0.8));
      n.s += n.v * dt * n.dir;
      if (n.s > e.len || n.s < 0) {         // reached a junction: choose another road
        var node = n.s > e.len ? e.b : e.a, opts = ADJ[node].filter(function (id) { return id !== n.e && E[id].c <= 4; });
        if (!opts.length) { n.dir *= -1; n.s = clamp(n.s, 0, e.len); }
        else {
          var ne = opts[(Math.random() * opts.length) | 0], ed = E[ne];
          n.e = ne; n.dir = ed.a === node ? 1 : -1; n.s = n.dir > 0 ? 0 : ed.len; e = ed;
        }
      }
      var p = posOnEdge(e, clamp(n.s, 0, e.len)), a = n.dir > 0 ? p.a : p.a + Math.PI;
      var lane = ROAD_W[e.c] * 0.24;           // India drives on the left
      n.x = p.x + Math.sin(a) * lane; n.y = p.y - Math.cos(a) * lane;
      var da = Math.atan2(Math.sin(a - n.a), Math.cos(a - n.a)); n.a += da * Math.min(1, dt * 8);
    }
  }

  /* ------------------------------------------------------------------ player physics */
  function updateCar(dt) {
    var c = game.car, V = VEH[c.k], fx = Math.cos(c.a), fy = Math.sin(c.a), rx = -fy, ry = fx;
    if (V.fly) { updateHeli(dt); return; }
    c.z = c.vz = 0;
    var vf = c.vx * fx + c.vy * fy, vr = c.vx * rx + c.vy * ry;
    var gas = keys.gas ? 1 : 0, brk = keys.brake ? 1 : 0, hand = keys.hand, boosting = keys.boost && c.boost > 0.02 && gas;
    var near = nearestSeg(c.x, c.y, 20);
    var onRoad = near && near.d < ROAD_W[S.c[near.i]] / 2 + 1.6;
    game.road = onRoad ? near : null;
    var top = onRoad ? (boosting ? V.top : V.max) : V.off, rev = V.two ? -2 : -9, rough = V.off > 15 || V.off / V.max > 0.8 ? 0.3 : 1.1;   // jeeps and tractors shrug off rough ground
    // engine and brakes
    if (gas) vf += V.acc * (boosting ? 1.58 : 1) * dt * (vf < top ? 1 : 0);
    if (brk) vf -= (vf > 0.5 ? 18 : 6) * dt;
    if (vf < rev) vf = rev;
    if (vf > top) vf -= (vf - top) * Math.min(1, dt * 2.2);
    vf -= vf * (onRoad ? 0.16 : rough * Math.min(1, V.acc / 9.5)) * dt;
    if (!gas && !brk) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 1.2 * dt);
    // steering: needs speed, softer at the top end
    var steerIn = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    c.steer += (steerIn - c.steer) * Math.min(1, dt * 9);
    var sp = Math.abs(vf), turn = c.steer * 2.5 * V.turn * Math.min(1, sp / 5) * (1 - 0.45 * Math.min(1, sp / 40)) * (hand ? 1.35 : 1);
    c.a += turn * dt * (vf >= 0 ? 1 : -1);
    // grip: tyres kill sideways slide unless drifting
    vr *= Math.exp(-(hand ? 1.2 : onRoad ? 9 : 5) * dt);
    if (hand) vf -= vf * 0.6 * dt;
    fx = Math.cos(c.a); fy = Math.sin(c.a); rx = -fy; ry = fx;
    c.vx = fx * vf + rx * vr; c.vy = fy * vf + ry * vr;
    c.x += c.vx * dt; c.y += c.vy * dt;
    c.boost = clamp(c.boost + (boosting ? -0.28 : 0.07) * dt, 0, 1);
    c.drift = hand && sp > 8 && c.k !== "cycle";
    c.x = clamp(c.x, bounds.x0, bounds.x1); c.y = clamp(c.y, bounds.y0, bounds.y1);
    var ivx = c.vx, ivy = c.vy; c.fall = 0;
    collide(); if (CAMP && CAMP.grounds) c.z = CAMP.grounds.bumpAt(c.x, c.y);             // over the speed breakers
    c.bumpT -= dt;
    if (c.fall > 8.5 && V.two) throwOff(ivx, ivy);
  }
  // helicopter: Space climbs, Shift comes down, W/S fly forward and back, A/D turn. It hovers when you let go.
  function updateHeli(dt) {
    var c = game.car, fx = Math.cos(c.a), fy = Math.sin(c.a), V = VEH.heli;
    var vf = c.vx * fx + c.vy * fy, vr = -c.vx * fy + c.vy * fx;
    c.rotor = Math.min(1, (c.rotor || 0) + dt / 1.8);
    var floor = roofUnder(c), down = c.z <= floor + 0.03, lift = c.rotor > 0.85;
    var want = !lift || down ? 0 : keys.gas ? V.max : keys.brake ? -14 : 0;
    vf += (want - vf) * Math.min(1, dt * (down ? 5 : want ? 0.75 : 0.9)); vr *= Math.exp(-(down ? 5 : 1.1) * dt);
    c.steer += (((keys.right ? 1 : 0) - (keys.left ? 1 : 0)) - c.steer) * Math.min(1, dt * 5);
    if (lift) c.a += c.steer * 1.25 * dt;
    var vz = lift ? (keys.hand ? 8 : 0) - (keys.boost ? 7 : 0) : -4;
    c.vz += (vz - c.vz) * Math.min(1, dt * 2.4); c.z += c.vz * dt;
    if (c.z > CEILING) { c.z = CEILING; c.vz = 0; }
    if (c.z < floor) { if (c.vz < -6.2 && c.bumpT <= 0) { c.bumpT = 1; sfx("crash"); toast("Hard landing!", "bad"); } c.z = floor; c.vz = 0; }
    fx = Math.cos(c.a); fy = Math.sin(c.a);
    c.vx = fx * vf - fy * vr; c.vy = fy * vf + fx * vr;
    c.x = clamp(c.x + c.vx * dt, bounds.x0, bounds.x1); c.y = clamp(c.y + c.vy * dt, bounds.y0, bounds.y1);
    c.drift = false; game.road = null;
    if (c.z < 3) { var near = nearestSeg(c.x, c.y, 20); if (near && near.d < ROAD_W[S.c[near.i]] / 2 + 1.6) game.road = near; }
    collide(); c.bumpT -= dt;
  }
  // how tall game3d.js draws a building (same sums as buildChunk there)
  function roofH(b) {
    if (b.ht) return b.ht;
    var s = Math.sin(b.x * 12.9898 + b.y * 78.233) * 43758.5453, h1 = s - Math.floor(s);
    return (b.ht = (b.tall ? 3 + Math.floor(h1 * 4) : 1 + Math.floor(h1 * 2.6)) * 3.2 + 1.2);
  }
  function roofUnder(c) {
    var f = 0;
    forNearBuildings(c.x, c.y, 1, function (b) {
      if (b.thin) return;
      var dx = c.x - b.x, dy = c.y - b.y, h = roofH(b);
      if (c.z > h - 1 && h > f && Math.abs(dx * b.ca + dy * b.sa) < b.w / 2 + 0.9 && Math.abs(-dx * b.sa + dy * b.ca) < b.h / 2 + 0.9) f = h;
    });
    if (CAMP && c.y > 10500 && c.y < 10830) CAMP.roofs.forEach(function (b) {
      var dx = c.x - b.x, dy = c.y - b.y; if (c.z > b.ht - 1.2 && b.ht > f && Math.abs(dx * b.ca + dy * b.sa) < b.w / 2 + 0.9 && Math.abs(-dx * b.sa + dy * b.ca) < b.h / 2 + 0.9) f = b.ht;
    });
    return f;
  }
  // push a vehicle out of buildings; `hit(nx, ny)` is told the direction of every push
  function offBuildings(c, hit) {
    var V = VEH[c.k], R = V.r;
    forNearBuildings(c.x, c.y, 1, function (b) {
      var dx = c.x - b.x, dy = c.y - b.y; if (Math.hypot(dx, dy) > Math.hypot(b.w, b.h) / 2 + V.len / 2 + 1 || c.z > roofH(b) - 1 || (b.z0 && c.z + 2.4 < b.z0)) return;
      for (var i = 0; i < V.pts.length; i++) {
        var o = { x: c.x + Math.cos(c.a) * V.pts[i], y: c.y + Math.sin(c.a) * V.pts[i] }, x = o.x, y = o.y, n = pushBox(o, R, b.x, b.y, b.w / 2, b.h / 2, b.ca, b.sa);
        if (n) { c.x += o.x - x; c.y += o.y - y; if (hit) hit(n[0], n[1]); }
      }
    });
  }
  // the same against another vehicle or a cow (circles of radius r at `pts` along it)
  function offOther(c, o, pts, r, hit) {
    var V = VEH[c.k], R = V.r + r, oc = Math.cos(o.a), os = Math.sin(o.a);
    if (Math.hypot(c.x - o.x, c.y - o.y) > V.len / 2 + pts[pts.length - 1] + R) return;
    for (var i = 0; i < V.pts.length; i++) for (var j = 0; j < pts.length; j++) {
      var dx = c.x + Math.cos(c.a) * V.pts[i] - o.x - oc * pts[j], dy = c.y + Math.sin(c.a) * V.pts[i] - o.y - os * pts[j], d = Math.hypot(dx, dy);
      if (d >= R || d < 0.001) continue;
      c.x += dx / d * (R - d); c.y += dy / d * (R - d); hit(dx / d, dy / d);
    }
  }
  function collide() {
    var c = game.car;
    function bounce(nx, ny, k, keep, loud) {                   // returns how hard it was
      var vn = c.vx * nx + c.vy * ny; if (vn >= 0) return 0;
      c.vx -= k * vn * nx; c.vy -= k * vn * ny; c.vx *= keep; c.vy *= keep; c.fall = Math.max(c.fall || 0, -vn);
      if (-vn > loud) crash(); return -vn;
    }
    offBuildings(c, function (nx, ny) { bounce(nx, ny, 1.5, 0.55, 7); });
    game.peers.forEach(function (q) { var k = q.car; if (k && Math.abs((k.z || 0) - c.z) < 2.5) offOther(c, k, VEH[k.k].pts, VEH[k.k].r, function (nx, ny) { bounce(nx, ny, 1.4, 1, 4); }); });
    if (c.z > 2.6) return;                                     // flying over the traffic
    game.parked.forEach(function (k) { offOther(c, k, VEH[k.k].pts, VEH[k.k].r, function (nx, ny) { bounce(nx, ny, 1.4, 0.7, 5); }); });
    game.npcs.forEach(function (n) {
      offOther(c, n, n.cow ? [0] : VEH[n.type.t].pts, n.cow ? n.r : VEH[n.type.t].r, function (nx, ny) {
        var v = bounce(nx, ny, 1.6, 0.5, 1e9); if (!v) return; n.hold = 2.5;
        if (v > 4 && c.bumpT <= 0) {
          c.bumpT = 1.5; sfx("crash");
          var fine = n.cow ? 50 : 20;
          if (game.mode !== "free") { game.cash = Math.max(0, game.cash - fine); saveCash(); toast((n.cow ? "Mind the cow! −₹" : "Bump! −₹") + fine, "bad"); }
          else toast(n.cow ? "Mind the cow!" : "Bump!", "bad");
        }
      });
    });
  }
  function crash() { if (game.car.bumpT <= 0) { game.car.bumpT = 0.8; sfx("crash"); } }

  /* ------------------------------------------------------------------ on foot: get out, walk, run, jump, get back in */
  function actor() { return game.ped.on ? game.ped : game.car; }
  function vname(k) { return VEH[k].n.toLowerCase(); }
  // metres from the player to the side of a vehicle
  function gap(v, k) {
    var p = game.ped, V = VEH[k], dx = p.x - v.x, dy = p.y - v.y, ca = Math.cos(v.a), sa = Math.sin(v.a);
    return Math.hypot(Math.max(0, Math.abs(dx * ca + dy * sa) - V.len / 2), Math.max(0, Math.abs(-dx * sa + dy * ca) - V.wid / 2));
  }
  // the closest vehicle you could take: the one you left, a parked one, or one in (slow) traffic -> { v, k, npc, d } or null
  function nearVeh() {
    var best = null, bd = 1.7;
    if (!game.ped.on || game.ride || game.ped.lift) return null;
    function look(v, k, npc) { var d = Math.abs((v.z || 0) - game.ped.z) > 1.2 ? 9 : gap(v, k); if (d < bd) { bd = d; best = { v: v, k: k, npc: npc, d: d }; } }
    look(game.car, game.car.k);
    game.parked.forEach(function (v) { look(v, v.k); });
    game.npcs.forEach(function (n) { if (!n.cow && n.v < 6) look(n, n.type.t, true); });
    return best;
  }
  function leaveBehind(v) {
    game.parked.push({ x: v.x, y: v.y, z: v.z || 0, a: v.a, k: v.k, col: v.col, mine: true });
    var m = game.parked.filter(function (q) { return q.mine; }); if (m.length > 8) game.parked.splice(game.parked.indexOf(m[0]), 1);
  }
  function take(n) {
    var c = game.car, v = n.v;
    if (v !== c) {
      leaveBehind(c);
      var l = n.npc ? game.npcs : game.parked, at = l.indexOf(v); if (at >= 0) l.splice(at, 1);
      c.x = v.x; c.y = v.y; c.a = v.a; c.k = n.k; c.col = v.col; c.boost = 1; c.rotor = 0;
      if (n.npc && window.HD3D && window.HD3D.stepOut) window.HD3D.stepOut(v.x - Math.sin(v.a) * 1.8, v.y + Math.cos(v.a) * 1.8, v.a);       // the driver walks off
    }
    c.z = v.z || 0; c.vz = c.vx = c.vy = c.steer = 0; c.bumpT = 0;
    game.ped.on = false; game.ped.g = 0;
    var V = VEH[c.k];
    if (V.fly) toast(isTouch ? "Hold Up to take off, Down to land." : "Hold Space to take off, Shift to come down. W A S D to fly.");
    else toast((n.npc ? "You borrowed the " : "You're " + (V.on ? "on" : "in") + " the ") + vname(c.k) + (c.k === "cycle" ? ". " + (isTouch ? "Sprint" : "Shift") + " to pedal hard" : ""));
  }
  // you come off a two-wheeler in a hard crash
  function throwOff(vx, vy) {
    var c = game.car, p = game.ped;
    p.on = true; p.lift = null; p.x = c.x; p.y = c.y; p.a = c.a; p.z = 1.2; p.vz = 3.2; p.vx = vx * 0.4; p.vy = vy * 0.4; p.hitT = 2; c.vx = c.vy = 0; c.steer = 0; c.drift = false;
    keys = {}; syncFootUi(); sfx("crash"); toast("You fell off the " + vname(c.k) + "!", "bad"); if (window.HDlife) window.HDlife.hurt(Math.min(60, 6 + Math.hypot(vx, vy) * 1.1), "crash");
  }
  var footTold = false;
  function toggleFoot() {
    if (game.state !== "play") return;
    var p = game.ped, c = game.car, V = VEH[c.k];
    if (game.ride) { if (game.ride.z > 1.5) { toast("Wait until you land"); return; } leaveRide("You got out"); return; }
    if (!p.on) {
      var deck = V.fly && c.z > 0.3 && CAMP && Math.abs(CAMP.floorAt(c.x, c.y, c.z) - c.z) < 0.2 ? c.z : 0;       // the nine-floor block's roof has a way down
      if (V.fly && c.z > 0.3 && !deck) { toast(c.z <= roofUnder(c) + 0.1 ? "You're on a roof. Land on the ground to get out." : "Land first, then get out"); return; }
      if (Math.hypot(c.vx, c.vy) > 3) { toast("Slow down to get " + (V.on ? "off" : "out")); return; }
      c.vx = c.vy = c.vz = 0; c.z = deck; c.steer = 0; c.drift = false;
      var rx = -Math.sin(c.a), ry = Math.cos(c.a), o = V.wid / 2 + 0.7, f = c.k === "bus" ? 4 : c.k === "truck" ? 2.6 : -0.3;              // right-hand drive: the driver's door is on the right
      p.x = c.x + rx * o + Math.cos(c.a) * f; p.y = c.y + ry * o + Math.sin(c.a) * f;
      p.a = c.a; p.vx = p.vy = p.vz = 0; p.z = deck; p.lift = null; p.on = true; p.hitT = 0;
      pedCollide();
      if (footTold) toast("On foot");
      else { footTold = true; toast(isTouch ? "On foot. Walk up to any vehicle and tap Get in." : "On foot. Shift runs, Space jumps. Walk up to any vehicle and press F to take it."); }
    } else {
      var n = nearVeh(), lift = rideNear();
      if (lift && (!n || Math.hypot(lift.x - p.x, lift.y - p.y) < n.d + 1)) { window.HDnet.askRide(lift); return; }
      if (!n) { toast("Walk up to a vehicle first" + (game.mode === "free" ? ", or choose one under Vehicles" : "")); return; }
      take(n);
    }
    keys = {};
    syncFootUi();
  }
  // pick any vehicle from the list (Free Roam)
  function summon(k) {
    if (game.state !== "play" || !VEH[k]) return;
    if (game.mode !== "free") { toast("Choosing a vehicle works in Free Roam. Here, take any you find on the street."); return; }
    if (game.ride) { toast("Get out of your friend's vehicle first"); return; }
    var c = game.car, p = game.ped, V = VEH[k];
    if (!p.on) {
      if (c.z > 0.3) { toast("Land on the ground first"); return; }
      if (Math.hypot(c.vx, c.vy) > 3) { toast("Stop first"); return; }
      c.k = k; c.col = paintFor(k); c.boost = 1; c.rotor = 0; c.vx = c.vy = c.z = c.vz = 0; offBuildings(c);
      syncFootUi(); toast("You're " + (V.on ? "on" : "in") + " the " + vname(k) + (V.fly ? ". " + (isTouch ? "Up" : "Space") + " to take off" : ""));
      return;
    }
    if (p.z > 0.5 || (CAMP && CAMP.indoors(p.x, p.y))) { toast("Go outside first, then choose a vehicle"); return; }
    var d = V.wid / 2 + 1.3, v = { x: p.x + Math.cos(p.a) * d, y: p.y + Math.sin(p.a) * d, z: 0, a: p.a + Math.PI / 2, k: k, col: paintFor(k) };
    for (var i = 0; i < 3; i++) offBuildings(v);
    leaveBehind(v); pedCollide();
    toast(V.n + " is here. " + (isTouch ? "Tap the button" : "Press F") + " to get " + (V.on ? "on" : "in"));
  }

  /* ------------------------------------------------------------------ vehicles parked around town */
  var parkT = 0;
  function tryPark(minD, maxD) {
    var a = actor(), ang = Math.random() * 6.283, d = minD + Math.random() * (maxD - minD), n = nearestSeg(a.x + Math.cos(ang) * d, a.y + Math.sin(ang) * d, 60, 4);
    if (!n || Math.hypot(n.px - a.x, n.py - a.y) < minD) return;
    var c = S.c[n.i], pool = ["scooter", "bike", "cycle", "scooter", "bike"];
    if (c <= 2) pool.push("car", "jeep", "rick", "car");
    if (c <= 1) pool.push("tractor", "truck");
    if (c <= 2 && game.mode === "free") pool.push("sport");
    var k = pool[(Math.random() * pool.length) | 0], V = VEH[k], h = Math.atan2(S.by[n.i] - S.ay[n.i], S.bx[n.i] - S.ax[n.i]) + (Math.random() < 0.5 ? Math.PI : 0), off = ROAD_W[c] / 2 - V.wid / 2 + (V.two ? 0.3 : 0.15);
    var x = n.px + Math.sin(h) * off, y = n.py - Math.cos(h) * off, m = nearestSeg(x, y, 12);          // at the left edge of the road, clear of junctions
    if (!m || m.d < off - 0.2) return;
    if (game.parked.concat(game.npcs, [game.car]).some(function (q) { return Math.hypot(q.x - x, q.y - y) < 8; })) return;
    game.parked.push({ x: x, y: y, z: 0, a: h + (V.two ? 0.25 : 0), k: k, col: paintFor(k) });
  }
  // a helicopter needs open ground: no road, house, tree or river within reach of the blades
  function nearLine(r, x, y, lim) {
    for (var j = 0; j + 3 < r.length; j += 2) {
      var ax = r[j], ay = r[j + 1], dx = r[j + 2] - ax, dy = r[j + 3] - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      if (Math.hypot(x - ax - dx * t, y - ay - dy * t) < lim) return true;
    }
    return false;
  }
  function tryHeli(minD, maxD) {
    var a = actor();
    for (var i = 0; i < 12; i++) {
      var ang = Math.random() * 6.283, d = minD + Math.random() * (maxD - minD), x = a.x + Math.cos(ang) * d, y = a.y + Math.sin(ang) * d, n = nearestSeg(x, y, 45);
      if (!n || n.d < ROAD_W[S.c[n.i]] / 2 + 6 || (CAMP && CAMP.reserved(x, y, 8))) continue;
      var cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), ok = true;
      for (var gx = cx - 1; gx <= cx + 1 && ok; gx++) for (var gy = cy - 1; gy <= cy + 1 && ok; gy++) {
        var ce = cell(gx, gy);
        ok = !ce.b.some(function (b) { return Math.hypot(b.x - x, b.y - y) < Math.hypot(b.w, b.h) / 2 + 6; }) && !ce.t.some(function (t) { return Math.hypot(t.x - x, t.y - y) < t.r + 5; });
      }
      if (ok) ok = !M.rivers.some(function (r) { return nearLine(r, x, y, 45); }) && !M.rail.some(function (r) { return nearLine(r, x, y, 12); });
      if (ok) { game.parked.push({ x: x, y: y, z: 0, a: Math.atan2(n.py - y, n.px - x), k: "heli", col: paintFor("heli") }); return; }
    }
  }
  function updateParked(dt, now) {
    parkT -= dt; if (parkT > 0 && !now) return; parkT = 0.4;
    var a = actor(), l = game.parked, street = 0, heli = false;
    if (CAMP) {                                                // buses and bikes that wait on campus
      var cd = Math.hypot(a.x - 400, a.y - 10600);
      if (cd > 480) game.campFull = false;
      else if (cd < 400 && !game.campFull) { game.campFull = true; CAMP.parked.forEach(function (v) { if (Math.hypot(v[1] - a.x, v[2] - a.y) > 4) l.push({ x: v[1], y: v[2], z: 0, a: v[3], k: v[0], col: v[4], camp: true }); }); }
    }
    for (var i = l.length - 1; i >= 0; i--) {
      var d = Math.hypot(l[i].x - a.x, l[i].y - a.y); if (d > (l[i].mine ? 900 : 420)) { l.splice(i, 1); continue; }
      if (l[i].k === "heli") heli = true; else if (!l[i].mine && !l[i].camp) street++;
    }
    for (var t = 0, want = isTouch ? 9 : 16; t < (now ? 60 : 3) && street < want; t++) { var was = l.length; tryPark(now ? 10 : 70, now ? 150 : 260); street += l.length - was; }
    if (game.mode === "free" && !heli && game.car.k !== "heli") tryHeli(25, 220);
  }
  // a driving player close enough to ask for a lift
  function rideNear() {
    var p = game.ped, best = null, bd = 5;
    if (p.on && !game.ride) game.peers.forEach(function (q) { if (!q.live || q.foot || q.ride) return; var d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = q; } });
    return best;
  }
  function leaveRide(why) {
    var q = game.ride, p = game.ped; if (!q) return;
    game.ride = null; p.on = true; p.vx = p.vy = p.z = p.vz = 0; p.a = q.a;
    var o = VEH[q.k].wid / 2 + 1.1; p.z = q.z > 1.5 ? q.z : 0;
    p.x = q.x + Math.sin(q.a) * o; p.y = q.y - Math.cos(q.a) * o;       // passengers get out on the left
    pedCollide(); keys = {}; syncFootUi(); toast(why);
  }
  function updateRide() {
    var q = game.ride, p = game.ped;
    if (!q.live || q.foot) { leaveRide(q.live ? q.name + " got out" : "Your driver left the game"); return; }
    p.x = q.x; p.y = q.y; p.a = q.a; p.vx = Math.cos(q.a) * q.sp; p.vy = Math.sin(q.a) * q.sp; p.z = 0;
    var near = nearestSeg(p.x, p.y, 20); game.road = near && near.d < ROAD_W[S.c[near.i]] / 2 + 1.6 ? near : null;
  }
  var FREE = { run: 1, walk: 1, jump: true };
  function updatePed(dt) {
    var p = game.ped, LF = window.HDlife, lim = LF ? LF.limits() : FREE; if (lim.seat) { p.vx = p.vy = p.vz = 0; game.road = null; return; }       // sitting down
    if (p.lift) { var dz = p.lift.to - p.z, st = 5.5 * dt; p.vx = p.vy = p.vz = 0; if (Math.abs(dz) <= st) { p.z = p.lift.to; p.lift = null; sfx("ding"); } else p.z += Math.sign(dz) * st; p.fl = p.z; game.road = null; return; }
    var ground = CAMP ? CAMP.floorAt(p.x, p.y, p.z) : 0;
    var side = game.look.fp || game.look.locked ? (keys.sr ? 1 : 0) - (keys.sl ? 1 : 0) : 0;         // A and D step sideways once you look with the mouse
    var turn = side ? 0 : (keys.right && !(keys.sr && game.look.fp) ? 1 : 0) - (keys.left && !(keys.sl && game.look.fp) ? 1 : 0), fwd = (keys.gas ? 1 : 0) - (keys.brake ? 1 : 0);
    var air = p.z > ground + 0.01;
    if (lim.still || lim.glide) { fwd = side = 0; if (lim.still) turn = 0; }
    p.a += turn * (fwd ? 2.4 : 3.0) * dt;
    var rush = keys.boost && lim.run > 0, sp = fwd > 0 ? (rush ? 2 + 4.4 * lim.run : 2.0) * lim.walk : fwd < 0 ? -1.4 * lim.walk : 0;         // how fast you can still run depends on your stamina
    var k = Math.min(1, dt * (air ? 1.2 : lim.glide ? 2.6 : 9));
    var ss = side * (rush ? 1.9 + 2.7 * lim.run : 1.9) * lim.walk, nn = fwd && side ? 0.78 : 1;
    p.vx += ((Math.cos(p.a) * sp - Math.sin(p.a) * ss) * nn - p.vx) * k; p.vy += ((Math.sin(p.a) * sp + Math.cos(p.a) * ss) * nn - p.vy) * k;
    if (keys.hand && !air && !p.jumpHeld && lim.jump && !lim.still) { p.vz = 4.4; p.jumpHeld = true; if (LF) LF.jumped(); }
    if (!keys.hand) p.jumpHeld = false;
    p.vz -= 13 * dt; p.z += p.vz * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    p.x = clamp(p.x, bounds.x0, bounds.x1); p.y = clamp(p.y, bounds.y0, bounds.y1);
    pedCollide();
    if (CAMP) ground = CAMP.floorAt(p.x, p.y, p.z);               // floors and stairs of the nine-floor block
    if (p.z <= ground || (!air && p.vz <= 0 && p.z - ground < 0.3)) { var hard = -p.vz; p.z = ground; if (p.vz < 0) p.vz = 0; if (hard > 8 && LF) LF.landed(hard); }
    p.fl = ground;
    p.hitT -= dt;
    var near = nearestSeg(p.x, p.y, 20);
    game.road = near && near.d < ROAD_W[S.c[near.i]] / 2 + 1.6 ? near : null;
  }
  // push a circle out of an oriented box (cx, cy, half sizes, angle cos/sin); returns the push normal or null
  function pushBox(p, R, bx, by, hx, hy, ca, sa) {
    var dx = p.x - bx, dy = p.y - by, lx = dx * ca + dy * sa, ly = -dx * sa + dy * ca;
    var qx = clamp(lx, -hx, hx), qy = clamp(ly, -hy, hy), ex = lx - qx, ey = ly - qy, d = Math.hypot(ex, ey);
    if (d >= R) return null;
    if (d < 0.001) { if (hx - Math.abs(lx) < hy - Math.abs(ly)) { ex = Math.sign(lx) || 1; ey = 0; } else { ex = 0; ey = Math.sign(ly) || 1; } d = 0; }
    else { ex /= d; ey /= d; }
    var nx = ex * ca - ey * sa, ny = ex * sa + ey * ca;
    p.x += nx * (R - d); p.y += ny * (R - d);
    return [nx, ny];
  }
  function pedCollide() {
    var p = game.ped, c = game.car, R = 0.38;
    forNearBuildings(p.x, p.y, 1, function (b) { if (!b.veh && !b.off && !(b.tw && (p.z > b.ht - 0.25 || p.z + 1.7 < (b.z0 || 0)))) pushBox(p, R, b.x, b.y, b.w / 2, b.h / 2, b.ca, b.sa); });
    var solid = function (v, k) { var V = VEH[k]; var dz = p.z - (v.z || 0); return dz < V.h * 0.9 && dz > -2 ? pushBox(p, R, v.x, v.y, V.len / 2, V.wid / 2, Math.cos(v.a), Math.sin(v.a)) : null; };   // jump onto the bonnet and you clear it
    if (p.hitT < 1.2) solid(c, c.k);                            // (not while you are still falling off it)
    game.parked.forEach(function (v) { solid(v, v.k); });
    game.peers.forEach(function (q) {
      if (q.car) {
        var hit = solid(q.car, q.car.k);
        if (hit && !q.foot && Math.abs(q.sp) > 4 && p.hitT <= 0) { p.hitT = 1.5; p.vx += hit[0] * 5; p.vy += hit[1] * 5; p.vz = 2.5; sfx("crash"); toast(q.name + " nearly ran you over!", "bad"); }
      }
      if (!q.foot || q.ride) return;
      var dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy); if (d < 0.6 && d > 0.001) { p.x += dx / d * (0.6 - d); p.y += dy / d * (0.6 - d); }
    });
    game.npcs.forEach(function (n) {
      if (n.cow) { var dx = p.x - n.x, dy = p.y - n.y, d = Math.hypot(dx, dy), r = n.r * 0.85 + R; if (d < r && d > 0.001) { p.x += dx / d * (r - d); p.y += dy / d * (r - d); } return; }
      var hit = solid(n, n.type.t);
      if (hit && n.v > 4 && p.hitT <= 0) {                     // a moving vehicle shoves you aside
        p.hitT = 1.5; p.vx += hit[0] * 5; p.vy += hit[1] * 5; p.vz = 2.5; n.hold = 2.5; sfx("crash"); toast("Watch the traffic!", "bad"); if (window.HDlife) window.HDlife.hurt(8 + n.v * 2.4, "traffic", n);
      }
    });
  }
  /* ------------------------------------------------------------------ doors on campus */
  function nearDoor() {
    var p = game.ped; if (!CAMP || !p.on || game.ride || p.lift) return null;
    var best = null, bd = 2.1; CAMP.doors.forEach(function (d) { if (Math.abs(d.z - p.z) > 1) return; var dx = d.x - p.x, dy = d.y - p.y, q = Math.hypot(dx, dy); if (q < bd && (q < 1 || Math.cos(p.a) * dx + Math.sin(p.a) * dy > 0.35 * q)) { bd = q; best = d; } });
    return best;
  }
  // who: the one opening it, so it swings away from them. hold: seconds until it closes by itself (people), 0 = stays open
  function openDoor(d, who, hold) {
    if (d.open) { if (hold && d.hold) d.hold = Math.max(d.hold, hold); else if (!hold) d.hold = 0; return; }
    d.dir = (who.x - d.x) * -Math.sin(d.a) + (who.y - d.y) * Math.cos(d.a) > 0 ? -1 : 1; d.open = true; d.s.off = true; d.hold = hold || 0; d.snd = 1;
  }
  function inDoorway(d, p) { var dx = p.x - d.x, dy = p.y - d.y; return Math.abs((p.z || 0) - d.z) < 2 && Math.abs(dx * Math.cos(d.a) + dy * Math.sin(d.a)) < d.w / 2 + 0.3 && Math.abs(-dx * Math.sin(d.a) + dy * Math.cos(d.a)) < 0.6; }
  function useDoor(d) { if (!d.open) openDoor(d, game.ped, 0); else if (inDoorway(d, game.ped)) toast("Step out of the doorway first"); else { d.open = false; d.snd = 2; } }
  function updateDoors(dt) {
    var a = actor();
    CAMP.doors.forEach(function (d) {
      if (d.open && d.hold > 0) { d.hold -= dt; if (d.hold <= 0) { d.hold = 0; if (inDoorway(d, a)) d.hold = 0.6; else { d.open = false; d.snd = 2; } } }
      else if (d.open && Math.hypot(a.x - d.x, a.y - d.y) > 30) d.open = false;
      var to = d.open ? 1 : 0; if (d.t !== to) d.t = to > d.t ? Math.min(1, d.t + dt * 2.4) : Math.max(0, d.t - dt * 2.4);
      if (!d.open && d.s.off && !inDoorway(d, a)) d.s.off = false;
    });
  }
  function interact() { var d = nearDoor(), LF = window.HDlife; if (LF && LF.use(d)) return true; if (d) { useDoor(d); return true; } return false; }

  function syncFootUi() {
    var on = game.ped.on, cl = document.body.classList; if (!on) freeMouse();
    cl.toggle("on-foot", on); cl.toggle("riding", !!game.ride);
    cl.toggle("flying", !on && !!VEH[game.car.k].fly); cl.toggle("cycling", !on && game.car.k === "cycle");
    last.prompt = null;                                         // the button's words follow in updateHUD
  }
  function saveCash() { try { localStorage.setItem("hd-cash", String(Math.round(game.cash))); } catch (e) {} }

  /* ------------------------------------------------------------------ missions */
  function targetByName(n) { for (var i = 0; i < targets.length; i++) if (targets[i].name === n) return targets[i]; return null; }
  function randomTarget(minD, maxD, from, avoid) {
    var pool = targets.filter(function (t) { var d = Math.hypot(t.x - from.x, t.y - from.y); return d > minD && d < maxD && t !== avoid && t.kind !== "campus"; });
    return pool.length ? pool[(Math.random() * pool.length) | 0] : null;
  }
  function setTarget(t, allow) {
    game.mission.target = t;
    var a0 = actor();
    game.route = findRoute(a0.x, a0.y, t.x, t.y); game.routeT = 0;
    var len = game.route ? game.route.len : Math.hypot(t.x - a0.x, t.y - a0.y) * 1.4;
    if (allow) game.mission.time = len / allow + 25;
    game.mission.dist0 = len;
  }
  function defaultStart(mode) { return mode === "campus" ? targetByName("Haldwani Railway Station") : (targetByName("I Love Haldwani Sign") || targets[0]); }
  // start = {name, x, y} chosen in the start picker (GPS, a searched place or the default)
  function startMode(mode, start) {
    game.mode = mode; game.npcs = []; game.wp = null; game.ped.on = false; game.ride = null; game.parked = []; game.campFull = false;
    var c = game.car; c.k = "car"; c.col = "#8d2235"; c.rotor = 0; syncFootUi();
    start = start || defaultStart(mode);
    placeCar(start.x, start.y, start.snap || 300);
    game.startName = start.name;
    if (mode === "campus") {
      game.mission = { type: "campus", stage: "drive", t0: game.t, from: start.name };
      setTarget(targetByName("GEHU Haldwani Campus"), 15.5);
      toast("From " + start.name + " to the GEHU campus. Go!");
    } else if (mode === "jobs") {
      game.mission = { type: "jobs", stage: "pickup", done: 0 };
      newJob();
    } else {
      game.mission = { type: "free" }; game.route = null;
      toast(isTouch ? "Free roam. Tap Vehicles to choose what to drive." : "Free roam. G for any vehicle, M for the map.");
    }
    faceRoute();
    if (start.foot) {                                          // begin on foot, with your car beside you
      var fp = game.ped; c.x = start.x + 1.6; c.y = start.y - 8; c.a = 1.65;
      fp.on = true; fp.x = start.x; fp.y = start.y; fp.a = start.a; fp.vx = fp.vy = fp.z = fp.vz = 0; fp.lift = null; fp.hitT = 0; keys = {}; syncFootUi();
      if (start.walk) { c.x = start.x + 9; c.y = start.y + 7; } toast(isTouch ? "Welcome to GEHU Haldwani. Drag to look around. Open the map to find any room." : "Welcome to GEHU Haldwani. Click to look with the mouse, V changes the view, M finds any room.");
    }
    game.cam.x = c.x; game.cam.y = c.y;
    if (window.HDlife) window.HDlife.reset();
    for (var k = 0; k < 40 && game.npcs.length < 14; k++) spawnNPC(30, viewR() + 60);   // streets already busy
    updateParked(0, true);
    setState("play");
  }
  function placeCar(x, y, r) {
    var c = game.car, n = nearestSeg(x, y, r || 300);
    c.x = n ? n.px : x; c.y = n ? n.py : y; c.vx = c.vy = c.z = c.vz = 0; c.steer = 0; c.boost = 1;
    if (n) c.a = Math.atan2(S.by[n.i] - S.ay[n.i], S.bx[n.i] - S.ax[n.i]);
  }
  // point the car along the first stretch of the GPS route
  function faceRoute() {
    var r = game.route, c = game.car; if (!r) return;
    for (var i = 1; i < r.pts.length; i++) { var dx = r.pts[i][0] - c.x, dy = r.pts[i][1] - c.y; if (Math.hypot(dx, dy) > 8) { c.a = Math.atan2(dy, dx); return; } }
  }
  function newJob() {
    var m = game.mission, from = randomTarget(250, 2200, game.car) || randomTarget(0, 1e9, game.car);
    m.stage = "pickup"; m.from = from; m.to = null;
    setTarget(from, 11);
  }
  function reached(t) { var a = actor(); return Math.hypot(a.x - t.x, a.y - t.y) < 22 && Math.hypot(a.vx, a.vy) < 14; }
  function updateMission(dt) {
    var m = game.mission; if (!m || game.state !== "play") return;
    if (m.type === "free") {
      if (game.wp && game.wp.walk && game.ped.on && !game.ride) { walkGuide(dt); return; }
      if (game.wp && reached(game.wp)) { toast("You've arrived: " + game.wp.name, "good"); sfx("ding"); game.wp = null; game.route = null; }
    } else {
      m.time -= dt;
      if (m.type === "campus") {
        if (reached(m.target)) {
          var took = game.t - m.t0, best = +(localStorage.getItem("hd-best-campus") || 0), rec = !best || took < best;
          if (rec) try { localStorage.setItem("hd-best-campus", String(took)); } catch (e) {}
          var pay = Math.round(150 + Math.max(0, m.time) * 2); game.cash += pay; saveCash(); sfx("ding");
          showCard(rec ? "New record" : "Made it", "On time for class.", m.from + " to GEHU in " + fmtTime(took) + (rec ? ". That's your best yet." : ". Your best is " + fmtTime(best) + ".") + " You earned ₹" + pay + ".", "Race again", function () { startMode("campus", lastStart); });
          return;
        }
        if (m.time <= 0) { sfx("crash"); showCard("Late", "The bell rang.", "You were " + km(distLeft()) + " from campus. Try the bypass, use your boost and drift the corners.", "Try again", function () { startMode("campus", lastStart); }); return; }
      } else if (m.type === "jobs") {
        if (m.time <= 0) { toast("Too slow, the passenger left.", "bad"); sfx("crash"); newJob(); return; }
        if (m.stage !== "wait" && reached(m.target)) {
          if (m.stage === "pickup") {
            var to = randomTarget(900, 4800, m.from, m.from) || randomTarget(300, 1e9, m.from, m.from);
            m.stage = "drop"; m.to = to; sfx("ding"); toast("Passenger on board. To " + to.name + "!");
            setTarget(to, 12.5);
          } else {
            var payJ = Math.round(m.dist0 / 1000 * 55 + Math.max(0, m.time) * 1.5 + 20);
            game.cash += payJ; saveCash(); m.done++; sfx("ding");
            var bestJ = +(localStorage.getItem("hd-best-jobs") || 0); if (m.done > bestJ) try { localStorage.setItem("hd-best-jobs", String(m.done)); } catch (e) {}
            toast("Ride complete +₹" + payJ, "good");
            setTimeout(function () { if (game.mission === m) newJob(); }, 600);
            m.stage = "wait"; m.time = 99;
          }
        }
      }
    }
    // keep the GPS fresh
    game.routeT -= dt;
    var tgt = m.type === "free" ? game.wp : m.target;
    if (tgt && game.routeT <= 0 && m.stage !== "wait") { game.routeT = 1.4; game.route = findRoute(actor().x, actor().y, tgt.x, tgt.y); }
  }
  // on foot on campus the GPS is a walking route, indoors and out
  function walkGuide(dt) {
    var p = game.ped, w = game.wp, k = HDguide.levelOf(p.x, p.y, p.z);
    if (k === w.k && Math.hypot(p.x - w.x, p.y - w.y) < 1.3) { toast("You've arrived: " + w.name, "good"); sfx("ding"); game.wp = null; game.route = null; return; }
    game.routeT -= dt; if (game.routeT > 0 || p.lift) return; game.routeT = 0.5;
    if (Math.abs(p.z - k * CAMP.tower.fh) > 0.3) return;                                     // on the stairs: keep going
    var kept = game.route && game.route.foot && game.route.to === w && HDguide.trim(game.route, p);       // still on the line: keep it, even on the grass strip beside the wall
    if (kept) game.route = kept; else if (CAMP.inside(p.x, p.y) || Math.hypot(p.x - 715, p.y - 10570) < 40) game.route = HDguide.route(p, w); else game.route = findRoute(p.x, p.y, CAMP.gatePoint[0], CAMP.gatePoint[1]);
    if (game.route) game.route.to = w;
  }
  function distLeft() { return game.route ? game.route.len : 0; }

  /* ------------------------------------------------------------------ rendering */
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2);
    W = innerWidth; H = innerHeight;
    canvas.width = W * DPR; canvas.height = H * DPR;
  }
  function render() {
    var c = game.car, me = actor(), cam = game.cam, sp = Math.hypot(me.vx, me.vy);
    var base = clamp(Math.min(W, H) / (W < 700 ? 105 : 170), 2.6, 6.5);
    var want = base * (1 - 0.38 * Math.min(1, sp / 40));
    cam.s += (want - cam.s) * 0.05;
    var look = 1.1;
    cam.x += (me.x + me.vx * look - cam.x) * 0.12; cam.y += (me.y + me.vy * look - cam.y) * 0.12;
    var s = cam.s, x0 = cam.x - W / 2 / s, y0 = cam.y - H / 2 / s, x1 = cam.x + W / 2 / s, y1 = cam.y + H / 2 / s;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = "#cfd3b8"; ctx.fillRect(0, 0, W, H);
    ctx.setTransform(DPR * s, 0, 0, DPR * s, DPR * (W / 2 - cam.x * s), DPR * (H / 2 - cam.y * s));
    ctx.lineCap = ctx.lineJoin = "round";
    // ground texture: field patches
    var cx0 = Math.floor(x0 / CELL) - 1, cx1 = Math.floor(x1 / CELL) + 1, cy0 = Math.floor(y0 / CELL) - 1, cy1 = Math.floor(y1 / CELL) + 1;
    for (var gx = cx0; gx <= cx1; gx++) for (var gy = cy0; gy <= cy1; gy++) {
      var h = (gx * 92821 ^ gy * 68917) & 7;
      if (h < 3) { ctx.fillStyle = h === 0 ? "#c7cdab" : h === 1 ? "#d5d6bd" : "#c9cfae"; ctx.fillRect(gx * CELL, gy * CELL, CELL, CELL); }
    }
    // river
    M.rivers.forEach(function (r) { line(ctx, r); ctx.strokeStyle = "#e4d9b7"; ctx.lineWidth = 150; ctx.stroke(); ctx.strokeStyle = "#8dbbd5"; ctx.lineWidth = 62; ctx.stroke(); });
    // GEHU campus ground
    var atCampus = CAMP && x1 > 220 && x0 < 830 && y1 > 10480 && y0 < 10820;
    if (M.campus) { ctx.beginPath(); for (var i = 0; i < M.campus.length; i += 2) ctx[i ? "lineTo" : "moveTo"](M.campus[i], M.campus[i + 1]); ctx.closePath(); ctx.fillStyle = "rgba(123,34,48,.16)"; ctx.fill(); ctx.strokeStyle = "#7B2230"; ctx.lineWidth = 1.5; ctx.stroke(); }
    // roads: edges then fills, small roads first
    var paths = [[], [], [], [], [], []];
    segsInRect(x0 - 20, y0 - 20, x1 + 20, y1 + 20, function (i) { paths[S.c[i]].push(i); });
    var cl, k, list;
    for (cl = 5; cl >= 0; cl--) { list = paths[cl]; if (!list.length) continue; ctx.beginPath(); for (k = 0; k < list.length; k++) { var q = list[k]; ctx.moveTo(S.ax[q], S.ay[q]); ctx.lineTo(S.bx[q], S.by[q]); } ctx.strokeStyle = ROAD_EDGE[cl]; ctx.lineWidth = ROAD_W[cl] + 2.2; ctx.stroke(); }
    for (cl = 5; cl >= 0; cl--) { list = paths[cl]; if (!list.length) continue; ctx.beginPath(); for (k = 0; k < list.length; k++) { var q2 = list[k]; ctx.moveTo(S.ax[q2], S.ay[q2]); ctx.lineTo(S.bx[q2], S.by[q2]); } ctx.strokeStyle = ROAD_FILL[cl]; ctx.lineWidth = ROAD_W[cl]; ctx.stroke(); }
    // centre lines on main roads
    ctx.setLineDash([4, 6]); ctx.strokeStyle = "rgba(245,226,160,.75)"; ctx.lineWidth = 0.35; ctx.lineCap = "butt";
    ctx.beginPath(); for (cl = 0; cl <= 2; cl++) for (k = 0; k < paths[cl].length; k++) { var q3 = paths[cl][k]; ctx.moveTo(S.ax[q3], S.ay[q3]); ctx.lineTo(S.bx[q3], S.by[q3]); } ctx.stroke();
    ctx.setLineDash([]); ctx.lineCap = "round";
    // railway
    M.rail.forEach(function (r) { line(ctx, r); ctx.strokeStyle = "#6d6a63"; ctx.lineWidth = 4; ctx.stroke(); ctx.setLineDash([0.6, 1.6]); ctx.strokeStyle = "#4a463f"; ctx.lineWidth = 6; ctx.lineCap = "butt"; ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = "round"; });
    // GPS route
    if (game.route) {
      ctx.beginPath(); game.route.pts.forEach(function (p, j) { ctx[j ? "lineTo" : "moveTo"](p[0], p[1]); });
      ctx.strokeStyle = "rgba(216,165,172,.55)"; ctx.lineWidth = 4.5; ctx.stroke();
      ctx.strokeStyle = "rgba(123,34,48,.85)"; ctx.lineWidth = 1.6; ctx.setLineDash([3, 3]); ctx.lineDashOffset = -game.t * 8; ctx.stroke(); ctx.setLineDash([]);
    }
    // target marker
    var tgt = currentTarget();
    if (tgt) {
      var pulse = reduceMotion ? 0.5 : (game.t * 0.8) % 1;
      ctx.beginPath(); ctx.arc(tgt.x, tgt.y, 6 + pulse * 18, 0, 6.283); ctx.strokeStyle = "rgba(123,34,48," + (1 - pulse) + ")"; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.beginPath(); ctx.arc(tgt.x, tgt.y, 22, 0, 6.283); ctx.fillStyle = "rgba(123,34,48,.14)"; ctx.fill(); ctx.strokeStyle = "rgba(123,34,48,.6)"; ctx.lineWidth = 0.8; ctx.stroke();
    }
    // buildings (shadow, roof, ridge) and trees
    var blds = [], trees = [];
    for (gx = cx0; gx <= cx1; gx++) for (gy = cy0; gy <= cy1; gy++) { var ce = cell(gx, gy); blds.push.apply(blds, ce.b); trees.push.apply(trees, ce.t); }
    // batched: one fill per colour instead of one per building
    var bx0 = x0 - 20, bx1 = x1 + 20, by0 = y0 - 20, by1 = y1 + 20;
    blds = blds.filter(function (b) { return b.x > bx0 && b.x < bx1 && b.y > by0 && b.y < by1; });
    ctx.beginPath(); blds.forEach(function (b) { quad(b, b.tall ? 2.6 : 1.5, b.tall ? 3.4 : 2, 0); }); ctx.fillStyle = "rgba(40,40,30,.22)"; ctx.fill();
    ROOF.forEach(function (col) { ctx.beginPath(); var any = false; blds.forEach(function (b) { if (b.col === col) { quad(b, 0, 0, 0); any = true; } }); if (any) { ctx.fillStyle = col; ctx.fill(); } });
    ctx.beginPath(); blds.forEach(function (b) { quad(b, 0, 0, b.tall ? 2.4 : 1.6); }); ctx.fillStyle = "rgba(255,255,255,.16)"; ctx.fill();
    ctx.beginPath(); trees.forEach(function (t) { ctx.moveTo(t.x + 1.2 + t.r, t.y + 1.6); ctx.arc(t.x + 1.2, t.y + 1.6, t.r, 0, 6.283); }); ctx.fillStyle = "rgba(40,50,20,.22)"; ctx.fill();
    ["#6f8f4e", "#5f7f43"].forEach(function (gcol) { ctx.beginPath(); trees.forEach(function (t) { if (t.g === gcol) { ctx.moveTo(t.x + t.r, t.y); ctx.arc(t.x, t.y, t.r, 0, 6.283); } }); ctx.fillStyle = gcol; ctx.fill(); });
    if (atCampus) CAMP.draw2d(ctx, game.ped.on ? game.ped.z : 0);
    // landmark pins and names sit under the traffic
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawLabels(s);
    ctx.setTransform(DPR * s, 0, 0, DPR * s, DPR * (W / 2 - cam.x * s), DPR * (H / 2 - cam.y * s));
    // vehicles
    game.npcs.forEach(function (n) {
      if (n.x < x0 - 15 || n.x > x1 + 15 || n.y < y0 - 15 || n.y > y1 + 15) return;
      if (n.cow) drawCow(n); else drawVehicle(n.x, n.y, n.a, n.type.len, n.type.wid, n.col, n.type.t);
    });
    if (c.drift) { ctx.fillStyle = "rgba(30,30,30,.18)"; for (var sk = -1; sk <= 1; sk += 2) { ctx.beginPath(); ctx.arc(c.x - Math.cos(c.a) * 1.6 - Math.sin(c.a) * 0.8 * sk, c.y - Math.sin(c.a) * 1.6 + Math.cos(c.a) * 0.8 * sk, 0.45, 0, 6.283); ctx.fill(); } }
    game.parked.forEach(function (v) { if (v.x > x0 - 15 && v.x < x1 + 15 && v.y > y0 - 15 && v.y < y1 + 15) drawVehicle(v.x, v.y, v.a, VEH[v.k].len, VEH[v.k].wid, v.col, v.k); });
    drawVehicle(c.x, c.y, c.a, VEH[c.k].len, VEH[c.k].wid, c.col, c.k === "car" ? "player" : c.k, c.z, c.rotor);
    game.peers.forEach(function (q) {
      if (q.car) drawVehicle(q.car.x, q.car.y, q.car.a, VEH[q.car.k].len, VEH[q.car.k].wid, q.col, q.car.k, q.car.z, q.foot ? 0 : 1);
      if (q.foot && !q.ride) { ctx.fillStyle = q.col; ctx.beginPath(); ctx.arc(q.x, q.y, 0.55, 0, 6.283); ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 0.2; ctx.stroke(); }
    });
    if (game.ped.on && !game.ride) { var pp = game.ped; ctx.fillStyle = "#17243A"; ctx.beginPath(); ctx.arc(pp.x, pp.y, 0.55 + pp.z * 0.12, 0, 6.283); ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 0.2; ctx.stroke(); ctx.beginPath(); ctx.moveTo(pp.x, pp.y); ctx.lineTo(pp.x + Math.cos(pp.a) * 0.9, pp.y + Math.sin(pp.a) * 0.9); ctx.stroke(); }
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (tgt) edgeArrow(tgt, s);
  }
  function drawLabels(s) {
    var cam = game.cam;
    ctx.font = "600 12px 'Public Sans', system-ui, sans-serif"; ctx.textBaseline = "middle";
    targets.forEach(function (t) {
      if (t.kind === "area") return;
      var sx = (t.x - cam.x) * s + W / 2, sy = (t.y - cam.y) * s + H / 2;
      if (sx < -100 || sx > W + 100 || sy < -40 || sy > H + 40) return;
      ctx.fillStyle = KIND_COL[t.kind] || "#333"; ctx.beginPath(); ctx.arc(sx, sy, 6, 0, 6.283); ctx.fill(); ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
      var tw = ctx.measureText(t.name).width; ctx.fillStyle = "rgba(23,36,58,.85)"; ctx.fillRect(sx + 10, sy - 10, tw + 12, 20); ctx.fillStyle = "#fff"; ctx.fillText(t.name, sx + 16, sy + 0.5);
    });
  }
  function quad(b, ox, oy, inset) {
    var hw = b.w / 2 - inset, hh = b.h / 2 - inset, ca = b.ca, sa = b.sa;
    ctx.moveTo(b.x + ox + (-hw) * ca - (-hh) * sa, b.y + oy + (-hw) * sa + (-hh) * ca);
    ctx.lineTo(b.x + ox + hw * ca - (-hh) * sa, b.y + oy + hw * sa + (-hh) * ca);
    ctx.lineTo(b.x + ox + hw * ca - hh * sa, b.y + oy + hw * sa + hh * ca);
    ctx.lineTo(b.x + ox + (-hw) * ca - hh * sa, b.y + oy + (-hw) * sa + hh * ca);
    ctx.closePath();
  }
  function drawVehicle(x, y, a, len, wid, col, kind, z, rotor) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    if (kind === "heli") {
      var up = z || 0, g = 1 + up / 260; ctx.fillStyle = "rgba(0,0,0,.2)"; ctx.beginPath(); ctx.ellipse(up * 0.08 + 0.4, up * 0.12 + 0.5, 2.4, 1.1, 0, 0, 6.283); ctx.fill(); ctx.scale(g, g);
      ctx.fillStyle = col; ctx.fillRect(-6, -0.18, 5, 0.36); ctx.fillRect(-6.2, -0.7, 0.4, 1.4); ctx.beginPath(); ctx.ellipse(0, 0, 2.2, 1.05, 0, 0, 6.283); ctx.fill();
      ctx.fillStyle = "rgba(20,28,40,.8)"; ctx.beginPath(); ctx.ellipse(1.1, 0, 0.9, 0.75, 0, 0, 6.283); ctx.fill();
      ctx.rotate(rotor ? game.t * 14 : 0.6); ctx.strokeStyle = "rgba(30,30,34,.75)"; ctx.lineWidth = 0.28; ctx.beginPath(); ctx.moveTo(-4.8, 0); ctx.lineTo(4.8, 0); ctx.moveTo(0, -4.8); ctx.lineTo(0, 4.8); ctx.stroke();
      ctx.restore(); return;
    }
    ctx.fillStyle = "rgba(0,0,0,.25)"; rr(-len / 2 + 0.3, -wid / 2 + 0.5, len, wid, 0.6); ctx.fill();
    ctx.fillStyle = col; rr(-len / 2, -wid / 2, len, wid, wid < 1 ? 0.3 : 0.55); ctx.fill();
    if (wid < 1) { ctx.fillStyle = "#222"; ctx.beginPath(); ctx.arc(-0.1, 0, 0.32, 0, 6.283); ctx.fill(); ctx.restore(); return; }
    ctx.fillStyle = kind === "bus" ? "#2c5d9e" : "rgba(20,28,40,.78)";
    if (kind === "bus") { ctx.fillRect(-len / 2 + 0.6, -wid / 2 + 0.15, len - 1.2, 0.35); ctx.fillRect(-len / 2 + 0.6, wid / 2 - 0.5, len - 1.2, 0.35); }
    else if (kind === "truck") { ctx.fillStyle = "#5d4632"; ctx.fillRect(-len / 2 + 0.2, -wid / 2 + 0.15, len * 0.66, wid - 0.3); }
    else if (kind === "rick") { ctx.fillStyle = "#e3c14a"; rr(-len / 2 + 0.3, -wid / 2 + 0.1, len * 0.62, wid - 0.2, 0.4); ctx.fill(); }
    else { rr(len * 0.08, -wid / 2 + 0.22, len * 0.2, wid - 0.44, 0.25); ctx.fill(); rr(-len * 0.38, -wid / 2 + 0.25, len * 0.14, wid - 0.5, 0.2); ctx.fill(); }
    if (kind === "player") { ctx.fillStyle = "#fff"; ctx.fillRect(-len / 2 + 0.6, -0.12, len * 0.35, 0.24); }
    ctx.fillStyle = "#fff6c8"; ctx.fillRect(len / 2 - 0.25, -wid / 2 + 0.2, 0.25, 0.35); ctx.fillRect(len / 2 - 0.25, wid / 2 - 0.55, 0.25, 0.35);
    ctx.restore();
  }
  function drawCow(n) {
    ctx.save(); ctx.translate(n.x, n.y); ctx.rotate(n.a);
    ctx.fillStyle = "rgba(0,0,0,.2)"; ctx.beginPath(); ctx.ellipse(0.2, 0.3, 1.2, 0.55, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#f1ede4"; ctx.beginPath(); ctx.ellipse(0, 0, 1.15, 0.5, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#8a7a66"; ctx.beginPath(); ctx.arc(-0.3, 0.15, 0.22, 0, 6.283); ctx.fill();
    ctx.fillStyle = "#e9e3d6"; ctx.beginPath(); ctx.ellipse(1.25, 0, 0.38, 0.28, 0, 0, 6.283); ctx.fill();
    ctx.restore();
  }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function edgeArrow(t, s) {
    var cam = game.cam, sx = (t.x - cam.x) * s + W / 2, sy = (t.y - cam.y) * s + H / 2, m = 46;
    var top = isTouch ? 170 : m, bot = isTouch ? 250 : m;      // keep clear of the HUD and touch controls
    if (sx > m && sx < W - m && sy > top && sy < H - bot) return;
    var cy = (top + H - bot) / 2, dx = sx - W / 2, dy = sy - cy;
    var k = Math.min((W / 2 - m) / Math.abs(dx || 1e-6), (dy < 0 ? cy - top : H - bot - cy) / Math.abs(dy || 1e-6));
    var ax = W / 2 + dx * k, ay = cy + dy * k, a = Math.atan2(dy, dx);
    ctx.save(); ctx.translate(ax, ay); ctx.rotate(a);
    ctx.fillStyle = "#7B2230"; ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-10, -11); ctx.lineTo(-5, 0); ctx.lineTo(-10, 11); ctx.closePath(); ctx.fill();
    ctx.restore();
    var d = game.route ? game.route.len : Math.hypot(t.x - actor().x, t.y - actor().y);
    ctx.font = "600 12px 'Public Sans', system-ui, sans-serif"; var txt = km(d), tw = ctx.measureText(txt).width;
    var lx = clamp(ax - Math.cos(a) * 34 - tw / 2, 8, W - tw - 8), ly = clamp(ay - Math.sin(a) * 30, 14, H - 14);
    ctx.fillStyle = "rgba(23,36,58,.85)"; ctx.fillRect(lx - 6, ly - 10, tw + 12, 20); ctx.fillStyle = "#fff"; ctx.fillText(txt, lx, ly + 0.5);
  }
  function currentTarget() { var m = game.mission; if (!m) return null; if (m.type === "free") return game.wp; return m.stage === "wait" ? null : m.target; }

  // the campus plan of one floor, drawn once and kept for the small map
  var plan = null, planK = -1;
  function planOf(k) { if (planK !== k) { planK = k; plan = plan || document.createElement("canvas"); plan.width = 970; plan.height = 1060; var g = plan.getContext("2d"); g.setTransform(4, 0, 0, 4, -235 * 4, -10530 * 4); CAMP.draw2d(g, k * CAMP.tower.fh); } return plan; }
  var miniTick = 0;
  function renderMini() {
    if ((miniTick++ & 1) && !isTouch) return;
    var c = actor(), sz = mini.width, close = CAMP && game.ped.on && !game.ride && CAMP.inside(c.x, c.y), s = close ? 1.15 : 0.14, R = sz / 2 / s;
    mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.fillStyle = "#cfd3b8"; mctx.fillRect(0, 0, sz, sz);
    mctx.setTransform(s, 0, 0, s, sz / 2 - c.x * s, sz / 2 - c.y * s);
    mctx.lineCap = "round";
    M.rivers.forEach(function (r) { line(mctx, r); mctx.strokeStyle = "#8dbbd5"; mctx.lineWidth = 70; mctx.stroke(); });
    var byC = [[], [], []];
    segsInRect(c.x - R, c.y - R, c.x + R, c.y + R, function (i) { var cl = S.c[i]; byC[cl <= 1 ? 0 : cl <= 3 ? 1 : 2].push(i); });
    [[2, "#f4f4ee", 9], [1, "#ffffff", 16], [0, "#f2c46d", 24]].forEach(function (g) {
      mctx.beginPath(); byC[g[0]].forEach(function (i) { mctx.moveTo(S.ax[i], S.ay[i]); mctx.lineTo(S.bx[i], S.by[i]); });
      mctx.strokeStyle = g[1]; mctx.lineWidth = g[2] * (close ? 0.45 : 1); mctx.stroke();
    });
    if (close) { var pl = planOf(HDguide.levelOf(c.x, c.y, c.z)); mctx.drawImage(pl, 235, 10530, pl.width / 4, pl.height / 4); }
    if (game.route) { mctx.beginPath(); game.route.pts.forEach(function (p, j) { mctx[j ? "lineTo" : "moveTo"](p[0], p[1]); }); mctx.strokeStyle = "#7B2230"; mctx.lineWidth = close ? 3 : 16; mctx.stroke(); }
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    var t = currentTarget();
    if (t) {
      var dx = (t.x - c.x) * s, dy = (t.y - c.y) * s, d = Math.hypot(dx, dy), lim = sz / 2 - 10;
      if (d > lim) { dx *= lim / d; dy *= lim / d; }
      mctx.fillStyle = "#7B2230"; mctx.beginPath(); mctx.arc(sz / 2 + dx, sz / 2 + dy, 7, 0, 6.283); mctx.fill(); mctx.strokeStyle = "#fff"; mctx.lineWidth = 2; mctx.stroke();
    }
    var marks = game.parked.filter(function (v) { return v.k === "heli"; }); if (game.ped.on && !game.ride) marks.push(game.car);
    marks.forEach(function (v) {
      var vx = (v.x - c.x) * s, vy = (v.y - c.y) * s; if (Math.hypot(vx, vy) > sz / 2 - 10) return;
      mctx.fillStyle = "#17243A"; mctx.beginPath(); mctx.arc(sz / 2 + vx, sz / 2 + vy, 8, 0, 6.283); mctx.fill(); mctx.fillStyle = "#fff"; mctx.font = "700 11px sans-serif"; mctx.textAlign = "center"; mctx.textBaseline = "middle"; mctx.fillText(v.k === "heli" ? "H" : "P", sz / 2 + vx, sz / 2 + vy + 0.5);
    });
    if (window.HD3D && window.HD3D.mobs && close) window.HD3D.mobs.list.forEach(function (q) {                  // guards, and whoever is after you
      var mad = q.st === "fight" || q.st === "chase"; if (!q.live || !(mad || q.kind === "guard") || Math.abs((q.zb || 0) - (c.z || 0)) > 1.5) return; var gx = (q.x - c.x) * s, gy = (q.y - c.y) * s; if (Math.hypot(gx, gy) > sz / 2 - 6) return;
      mctx.fillStyle = mad ? "#c0281c" : "#2563a8"; mctx.beginPath(); mctx.arc(sz / 2 + gx, sz / 2 + gy, mad ? 5 : 4, 0, 6.283); mctx.fill(); mctx.strokeStyle = "#fff"; mctx.lineWidth = 1.5; mctx.stroke();
    });
    game.peers.forEach(function (q) {
      var px = (q.x - c.x) * s, py = (q.y - c.y) * s, pd = Math.hypot(px, py), pl = sz / 2 - 9; if (pd > pl) { px *= pl / pd; py *= pl / pd; }
      mctx.fillStyle = q.col; mctx.beginPath(); mctx.arc(sz / 2 + px, sz / 2 + py, 6, 0, 6.283); mctx.fill(); mctx.strokeStyle = "#fff"; mctx.lineWidth = 2; mctx.stroke();
    });
    mctx.save(); mctx.translate(sz / 2, sz / 2); mctx.rotate(c.a);
    mctx.fillStyle = "#17243A"; mctx.beginPath(); mctx.moveTo(10, 0); mctx.lineTo(-7, -7); mctx.lineTo(-3, 0); mctx.lineTo(-7, 7); mctx.closePath(); mctx.fill(); mctx.strokeStyle = "#fff"; mctx.lineWidth = 1.5; mctx.stroke();
    mctx.restore();
  }

  /* ------------------------------------------------------------------ big map */
  var bigView = null;
  function openMap() {
    if (game.state !== "play") return;
    setState("map");
    var r = big.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    big.width = Math.max(1, r.width * dpr); big.height = Math.max(1, r.height * dpr);
    if (!bigView) bigView = { s: 0 };
    bigView.dpr = dpr; bigView.cx = actor().x; bigView.cy = actor().y;
    var a = actor(), onCampus = CAMP && (CAMP.inside(a.x, a.y) || Math.hypot(a.x - 715, a.y - 10570) < 40); mapFloor = onCampus ? HDguide.levelOf(a.x, a.y, a.z) : 0;
    if (onCampus) showCampus(); else { bigView.s = big.height / 6500; drawBig(); }                      // about 6.5 km tall on open
    $("#mapFind").value = ""; fillList("");
  }
  var mapFloor = 0;
  function campusView() { return CAMP && bigView && bigView.s > 0.55 * bigView.dpr; }
  function showCampus() { var a = actor(), here = CAMP.inside(a.x, a.y); bigView.cx = here ? clamp(a.x, 290, 690) : 330; bigView.cy = 10650; if (mapFloor && here) { bigView.cx = 336; bigView.cy = 10752; bigView.s = big.height / 66; } else bigView.s = Math.min(big.height / 290, big.width / 230); syncFloors(); drawBig(); }
  function syncFloors() { $("#mapFloor").value = String(mapFloor); }
  if (CAMP) {
    HDguide.floorNames.slice(0, 9).forEach(function (n, i) { var o = document.createElement("option"); o.value = i; o.textContent = n; $("#mapFloor").appendChild(o); });
    $("#mapFloor").onchange = function () { mapFloor = +this.value; if (mapFloor || campusView()) { var q = CAMP.L(23.5, 168); bigView.cx = q[0]; bigView.cy = q[1]; bigView.s = big.height / 66; } drawBig(); };
    $("#mapCampus").onclick = showCampus; $("#mapCity").onclick = function () { bigView.cx = actor().x; bigView.cy = actor().y; bigView.s = big.height / 6500; drawBig(); };
    $("#mapFind").oninput = function () { fillList(this.value); };
  }
  function fillList(q) {
    var ul = $("#mapList"), a = actor(); q = q.trim().toLowerCase();
    ul.innerHTML = "";
    var camp = !CAMP ? [] : q ? HDguide.places.filter(function (p) { return (p.name + " " + p.group).toLowerCase().indexOf(q) >= 0; }) : CAMP.inside(a.x, a.y) ? HDguide.places.filter(function (p) { return !p.k; }) : [];
    camp.slice(0, 40).forEach(function (t) {
      var li = document.createElement("li"), b = document.createElement("button"), sm = document.createElement("span"); b.type = "button"; b.innerHTML = '<i style="background:' + KIND_COL.campus + '"></i>';
      sm.textContent = t.group; b.appendChild(document.createTextNode(t.name)); b.appendChild(sm); b.onclick = function () { setWaypoint(t); }; li.appendChild(b); ul.appendChild(li);
    });
    if (q && !camp.length && !targets.some(function (t) { return t.name.toLowerCase().indexOf(q) >= 0; })) { var no = document.createElement("li"); no.className = "none"; no.textContent = "Nothing found. Try library, canteen, 301 or Mukhani."; ul.appendChild(no); }
    targets.filter(function (t) { return t.kind !== "area"; }).concat(targets.filter(function (t) { return t.kind === "area"; }).sort(function (a, b) { return a.name.localeCompare(b.name); }))
      .filter(function (t) { return !q || t.name.toLowerCase().indexOf(q) >= 0; }).forEach(function (t) {
        var li = document.createElement("li"), b = document.createElement("button");
        b.type = "button"; b.innerHTML = '<i style="background:' + (KIND_COL[t.kind] || "#555") + '"></i>';
        b.appendChild(document.createTextNode(t.name + "  ·  " + km(Math.hypot(t.x - actor().x, t.y - actor().y))));
        b.onclick = function () { setWaypoint(t); };
        li.appendChild(b); ul.appendChild(li);
      });
  }
  function w2b(x, y) { var v = bigView; return [big.width / 2 + (x - v.cx) * v.s, big.height / 2 + (y - v.cy) * v.s]; }
  function b2w(px, py) { var v = bigView; return [v.cx + (px - big.width / 2) / v.s, v.cy + (py - big.height / 2) / v.s]; }
  function drawBig() {
    var v = bigView, s = v.s, d = v.dpr, x0 = v.cx - big.width / 2 / s, x1 = v.cx + big.width / 2 / s, y0 = v.cy - big.height / 2 / s, y1 = v.cy + big.height / 2 / s;
    bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.fillStyle = "#cfd3b8"; bctx.fillRect(0, 0, big.width, big.height);
    bctx.setTransform(s, 0, 0, s, big.width / 2 - v.cx * s, big.height / 2 - v.cy * s);
    bctx.lineCap = bctx.lineJoin = "round";
    M.rivers.forEach(function (r) { line(bctx, r); bctx.strokeStyle = "#e4d9b7"; bctx.lineWidth = Math.max(150, 10 * d / s); bctx.stroke(); bctx.strokeStyle = "#8dbbd5"; bctx.lineWidth = Math.max(62, 5 * d / s); bctx.stroke(); });
    if (M.campus) { bctx.beginPath(); for (var i = 0; i < M.campus.length; i += 2) bctx[i ? "lineTo" : "moveTo"](M.campus[i], M.campus[i + 1]); bctx.closePath(); bctx.fillStyle = "rgba(123,34,48,.45)"; bctx.fill(); }
    var by = [[], [], []];
    segsInRect(x0, y0, x1, y1, function (q) { var c = S.c[q]; by[c <= 1 ? 0 : c <= 3 ? 1 : 2].push(q); });
    [[2, "#f6f6f0", 0.9], [1, "#ffffff", 2], [0, "#f2c46d", 3.2]].forEach(function (g) {
      bctx.beginPath(); by[g[0]].forEach(function (q) { bctx.moveTo(S.ax[q], S.ay[q]); bctx.lineTo(S.bx[q], S.by[q]); });
      bctx.strokeStyle = g[1]; bctx.lineWidth = Math.max(ROAD_W[g[0] * 2], g[2] * d / s); bctx.stroke();
    });
    M.rail.forEach(function (r) { line(bctx, r); bctx.strokeStyle = "#555"; bctx.lineWidth = 1.5 * d / s; bctx.setLineDash([6 * d / s, 4 * d / s]); bctx.stroke(); bctx.setLineDash([]); });
    if (campusView()) CAMP.draw2d(bctx, mapFloor * CAMP.tower.fh);
    if (game.route && !(game.route.foot && campusView() && game.route.k !== mapFloor && game.route.k)) { bctx.beginPath(); game.route.pts.forEach(function (p, j) { bctx[j ? "lineTo" : "moveTo"](p[0], p[1]); }); bctx.strokeStyle = "#7B2230"; bctx.lineWidth = 4 * d / s; bctx.stroke(); }
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.textBaseline = "middle";
    var showAreas = s > 0.05 * d;
    if (campusView()) {
      var used = [], fs = Math.round(Math.min(13, 9 + s / d * 0.6)) * d; bctx.font = "600 " + fs + "px 'Public Sans', system-ui, sans-serif"; bctx.textAlign = "center"; bctx.lineJoin = "round";
      HDguide.places.forEach(function (p) {
        if (p.k !== mapFloor && !(p.k === 0 && !/^Nine/.test(p.group)) || /^Lobby/.test(p.name)) return; if (p.k === 0 && /^Nine-floor block,/.test(p.group) && s < 3.4 * d) return;
        var q = w2b(p.lx, p.ly), w = bctx.measureText(p.name).width / 2 + 3 * d, h = fs * 0.62; if (used.some(function (u) { return Math.abs(u[0] - q[0]) < u[2] + w && Math.abs(u[1] - q[1]) < u[3] + h; })) { q[1] += h * 2; if (used.some(function (u) { return Math.abs(u[0] - q[0]) < u[2] + w && Math.abs(u[1] - q[1]) < u[3] + h; })) return; } used.push([q[0], q[1], w, h]);
        bctx.strokeStyle = "rgba(255,255,255,.9)"; bctx.lineWidth = 4 * d; bctx.strokeText(p.name, q[0], q[1]); bctx.fillStyle = "#5c1520"; bctx.fillText(p.name, q[0], q[1]);
      }); bctx.textAlign = "left";
    }
    targets.forEach(function (t) {
      var q = w2b(t.x, t.y), area = t.kind === "area";
      if (area && !showAreas) return;
      if (q[0] < -200 || q[0] > big.width + 20 || q[1] < -20 || q[1] > big.height + 20) return;
      bctx.fillStyle = KIND_COL[t.kind] || "#555"; bctx.beginPath(); bctx.arc(q[0], q[1], (area ? 3 : 6) * d, 0, 6.283); bctx.fill();
      bctx.font = (area ? "" : "600 ") + (12 * d) + "px 'Public Sans', system-ui, sans-serif";
      if (!area) {
        bctx.strokeStyle = "#fff"; bctx.lineWidth = 2 * d; bctx.stroke();
        var tw = bctx.measureText(t.name).width; bctx.fillStyle = "rgba(23,36,58,.86)"; bctx.fillRect(q[0] + 10 * d, q[1] - 10 * d, tw + 10 * d, 20 * d);
        bctx.fillStyle = "#fff"; bctx.fillText(t.name, q[0] + 15 * d, q[1]);
      } else { bctx.fillStyle = "rgba(23,36,58,.8)"; bctx.fillText(t.name, q[0] + 7 * d, q[1]); }
    });
    var t = currentTarget(); if (t) { var qt = w2b(t.x, t.y); bctx.strokeStyle = "#7B2230"; bctx.lineWidth = 3 * d; bctx.beginPath(); bctx.arc(qt[0], qt[1], 12 * d, 0, 6.283); bctx.stroke(); }
    game.peers.forEach(function (q) {
      var qp = w2b(q.x, q.y);
      bctx.fillStyle = q.col; bctx.beginPath(); bctx.arc(qp[0], qp[1], 7 * d, 0, 6.283); bctx.fill(); bctx.strokeStyle = "#fff"; bctx.lineWidth = 2 * d; bctx.stroke();
      bctx.font = "600 " + (12 * d) + "px 'Public Sans', system-ui, sans-serif"; bctx.fillStyle = "#17243A"; bctx.fillText(q.name, qp[0] + 11 * d, qp[1]);
    });
    var p = w2b(actor().x, actor().y);
    bctx.save(); bctx.translate(p[0], p[1]); bctx.rotate(actor().a); bctx.scale(d * 1.5, d * 1.5);
    bctx.fillStyle = "#7B2230"; bctx.beginPath(); bctx.moveTo(10, 0); bctx.lineTo(-7, -7); bctx.lineTo(-3, 0); bctx.lineTo(-7, 7); bctx.closePath(); bctx.fill(); bctx.strokeStyle = "#fff"; bctx.lineWidth = 1.5; bctx.stroke();
    bctx.restore();
    // scale bar
    var bar = 1000, px = bar * s; while (px > 220 * d) { bar /= 2; px = bar * s; } while (px < 60 * d) { bar *= 2; px = bar * s; }
    bctx.fillStyle = "rgba(23,36,58,.85)"; bctx.fillRect(14 * d, big.height - 34 * d, px + 16 * d, 22 * d);
    bctx.fillStyle = "#fff"; bctx.fillRect(22 * d, big.height - 20 * d, px, 2 * d); bctx.font = (11 * d) + "px 'Public Sans', system-ui, sans-serif"; bctx.fillText(km(bar), 22 * d, big.height - 27 * d);
  }
  // zoom with wheel or pinch, pan by dragging, click/tap to set the GPS
  var drag = null, pointers = new Map();
  function zoomAt(px, py, f) {
    var w = b2w(px, py); bigView.s = clamp(bigView.s * f, big.height / 30000, 14 * bigView.dpr);
    bigView.cx = w[0] - (px - big.width / 2) / bigView.s; bigView.cy = w[1] - (py - big.height / 2) / bigView.s; drawBig();
  }
  function evPos(ev) { var r = big.getBoundingClientRect(); return [(ev.clientX - r.left) * bigView.dpr, (ev.clientY - r.top) * bigView.dpr]; }
  big.addEventListener("wheel", function (ev) { if (!bigView) return; ev.preventDefault(); var p = evPos(ev); zoomAt(p[0], p[1], Math.exp(-ev.deltaY * 0.0015)); }, { passive: false });
  big.addEventListener("pointerdown", function (ev) {
    if (!bigView) return; big.setPointerCapture(ev.pointerId); pointers.set(ev.pointerId, evPos(ev));
    drag = { p: evPos(ev), moved: 0, pinch: pointers.size === 2 ? pinchDist() : 0 };
  });
  function pinchDist() { var a = Array.from(pointers.values()); return a.length === 2 ? Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]) : 0; }
  big.addEventListener("pointermove", function (ev) {
    if (!drag || !pointers.has(ev.pointerId)) return;
    var p = evPos(ev), prevP = pointers.get(ev.pointerId); pointers.set(ev.pointerId, p);
    if (pointers.size === 2) {
      var dnow = pinchDist(); if (drag.pinch) { var a = Array.from(pointers.values()); zoomAt((a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2, dnow / drag.pinch); } drag.pinch = dnow; drag.moved = 99; return;
    }
    var dx = p[0] - prevP[0], dy = p[1] - prevP[1]; drag.moved += Math.abs(dx) + Math.abs(dy);
    bigView.cx -= dx / bigView.s; bigView.cy -= dy / bigView.s; drawBig();
  });
  function endPointer(ev) {
    pointers.delete(ev.pointerId);
    if (!drag || pointers.size) return;
    var d = drag; drag = null;
    if (d.moved > 8 * bigView.dpr || ev.type === "pointercancel") return;
    pickAt(evPos(ev));
  }
  big.addEventListener("pointerup", endPointer); big.addEventListener("pointercancel", endPointer);
  function pickAt(p) {
    var best = null, bd = 26 * bigView.dpr;
    if (campusView()) HDguide.places.forEach(function (t) { if (t.k !== mapFloor && !(t.k === 0 && !/^Nine/.test(t.group))) return; var q = w2b(t.lx, t.ly), dd = Math.hypot((q[0] - p[0]) * 0.6, q[1] - p[1]); if (dd < bd) { bd = dd; best = t; } });
    if (best) { setWaypoint(best); return; }
    targets.forEach(function (t) { var q = w2b(t.x, t.y), dd = Math.hypot(q[0] - p[0], q[1] - p[1]); if (dd < bd) { bd = dd; best = t; } });
    if (!best) {
      var w = b2w(p[0], p[1]), n = nearestSeg(w[0], w[1], Math.max(60, 30 / bigView.s), 4);
      if (!n) return;
      best = { name: E[S.e[n.i]].name || "Dropped pin", kind: "pin", x: n.px, y: n.py };
    }
    setWaypoint(best);
  }
  function setWaypoint(t) {
    if (game.mission && game.mission.type !== "free") { toast("Finish this run first, or pick Free Roam for your own GPS.", "bad"); return; }
    var me = actor();
    if (t.walk && game.ped.on && !game.ride) { game.wp = t; game.route = null; game.routeT = 0; if (HDguide.levelOf(me.x, me.y, me.z) !== t.k || Math.hypot(me.x - t.x, me.y - t.y) >= 1.3) walkGuide(0.01); toast("Walking to " + t.name + ". Follow the line on the ground."); closeMap(); return; }
    game.wp = t; game.route = findRoute(me.x, me.y, t.x, t.y); game.routeT = 1.4;
    toast("GPS set: " + t.name + " · " + km(game.route ? game.route.len : 0));
    closeMap();
  }
  function closeMap() { if (game.state === "map") setState("play"); }

  /* ------------------------------------------------------------------ HUD */
  var hudEls = { mKind: $("#mKind"), mText: $("#mText"), mTime: $("#mTime"), cash: $("#cash"), speed: $("#speed"), road: $("#road"), area: $("#area"), boost: $("#boostBar"), vname: $("#vname") };
  var areaT = 0, last = {};
  function setText(k, v) { if (last[k] !== v) { last[k] = v; hudEls[k].textContent = v; } }
  function updateHUD(dt) {
    var c = actor(), m = game.mission;
    setText("speed", String(Math.round(Math.hypot(c.vx, c.vy) * 3.6)));
    setText("cash", Math.round(game.cash).toLocaleString("en-IN"));
    hudEls.boost.style.setProperty("--b", game.car.boost.toFixed(3));
    var pr = $("#prompt"), V = VEH[game.car.k], near = nearVeh(), lift = rideNear(); if (lift && near && Math.hypot(lift.x - c.x, lift.y - c.y) >= near.d + 1) lift = null;
    var dr = nearDoor(), N = near && VEH[near.k], lf = window.HDlife ? window.HDlife.offer(dr) : null, say = lf ? lf[0] : dr ? dr.open ? "Close the door" : "Open the door" : lift ? "Ask " + lift.name + " for a ride" : !near ? "" : N.fly ? "Fly the helicopter" : (near.npc ? "Take" : N.on ? "Get on" : "Get in") + " the " + vname(near.k);
    if (last.prompt !== say) {
      last.prompt = say; pr.hidden = !say; pr.lastChild.textContent = " " + say; pr.firstChild.textContent = lf || dr ? "E" : "F";
      $("#btnFoot").textContent = lf ? lf[0].split(",")[0] || "Wait" : dr ? dr.open ? "Close door" : "Open door" : game.ride || !game.ped.on ? (V.on && !game.ride ? "Get off" : "Get out") : lift ? "Ask for a ride" : N && N.on ? "Get on" : "Get in";
    }
    setText("vname", game.ride ? "Passenger" : game.ped.on ? "On foot" : V.fly ? Math.round(game.car.z) + " m up" : V.n);
    var r = game.road, name = r ? (E[S.e[r.i]].name || ["Highway", "Main road", "Road", "Road", "Lane", "Service road"][S.c[r.i]]) : !game.ped.on && game.car.z > 3 ? "In the air" : "Off road";
    var spot = CAMP && (game.ped.on || game.car.z < 3) ? CAMP.place(c.x, c.y, c.z) : null;
    var cab = CAMP && game.ped.on && !game.ride && CAMP.liftAt(c.x, c.y), lk = cab ? c.lift ? "go" : "f" + Math.round(c.z / CAMP.tower.fh) : "";
    if (last.lift !== lk) { last.lift = lk; $("#lift").hidden = !cab; liftBtns.forEach(function (b, i) { b.disabled = lk === "go"; b.classList.toggle("on", lk === "f" + i); }); }
    setText("road", spot || name);
    areaT -= dt;
    if (areaT <= 0) {
      areaT = 0.8; var bd = 2600, an = "Haldwani";
      M.areas.forEach(function (a) { var d = Math.hypot(a[1] - c.x, a[2] - c.y); if (d < bd) { bd = d; an = a[0]; } });
      var g = targetByName("GEHU Haldwani Campus"); if (g && (CAMP ? CAMP.inside(c.x, c.y) || Math.hypot(c.x - g.x, c.y - g.y) < 60 : Math.hypot(c.x - g.rx, c.y - g.ry) < 500)) an = "GEHU Haldwani Campus";
      setText("area", an);
    }
    if (!m) return;
    if (m.type === "free") {
      setText("mKind", "Free roam");
      setText("mText", game.wp ? (game.wp.walk && game.ped.on && game.route && game.route.note ? game.route.note + " for " + game.wp.name : "GPS: " + game.wp.name) + " · " + (game.route && game.route.foot ? Math.max(1, Math.round(distLeft())) + " m" : km(distLeft())) : "Go anywhere, in anything you find.");
      setText("mTime", "");
    } else {
      var kind = m.type === "campus" ? "Campus Run" : "City Rides · " + m.done + " done";
      var txt = m.type === "campus" ? "Reach GEHU Haldwani Campus · " + km(distLeft())
        : m.stage === "pickup" ? "Pick up a passenger at " + m.target.name + " · " + km(distLeft())
        : m.stage === "drop" ? "Drop them at " + m.target.name + " · " + km(distLeft()) : "Finding your next passenger…";
      setText("mKind", kind); setText("mText", txt);
      setText("mTime", m.stage === "wait" ? "" : fmtTime(m.time));
      hudEls.mTime.classList.toggle("low", m.time < 20 && m.stage !== "wait");
    }
  }

  /* ------------------------------------------------------------------ sound (WebAudio, generated) */
  var AC = null, eng = null;
  function audioInit() {
    if (AC || !game.sound) return;
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      var o = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain();
      o.type = "sawtooth"; f.type = "lowpass"; f.frequency.value = 420; g.gain.value = 0;
      o.connect(f); f.connect(g); g.connect(AC.destination); o.start();
      eng = { o: o, g: g };
    } catch (e) { AC = null; }
  }
  function engineSound() {
    if (!eng) return;
    var on = game.sound && game.state === "play", sp = Math.hypot(game.car.vx, game.car.vy), idle = game.ped.on, n = VEH[game.car.k].snd, fly = VEH[game.car.k].fly;
    eng.o.frequency.setTargetAtTime(Math.max(10, n[0] + sp * n[1] + (keys.gas && !idle ? n[0] * 0.35 : 0)), AC.currentTime, 0.08);
    var vol = (idle ? 0.008 : 0.028) * n[2]; if (fly) vol = 0.04 * (game.car.rotor || 0) * (0.55 + 0.45 * Math.sin(performance.now() * 0.075));   // blades chopping the air
    eng.g.gain.setTargetAtTime(on ? vol : 0, AC.currentTime, fly ? 0.01 : 0.1);
  }
  function tone(freq, dur, type, vol, when) {
    if (!AC || !game.sound) return;
    var o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + (when || 0);
    o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function sfx(n) {
    if (n === "bell") { tone(2100, 0.5, "sine", 0.07); tone(2100, 0.5, "sine", 0.07, 0.16); }
    else if (n === "horn") { tone(392, 0.35, "square", 0.05); tone(494, 0.35, "square", 0.04); }
    else if (n === "ding") { tone(880, 0.25, "sine", 0.12); tone(1318, 0.4, "sine", 0.1, 0.12); }
    else if (n === "crash") { tone(90, 0.25, "square", 0.08); tone(60, 0.3, "sawtooth", 0.06); }
  }

  /* ------------------------------------------------------------------ states and UI */
  function setState(s) {
    game.state = s;
    $("#menu").hidden = s !== "menu";
    $("#hud").hidden = s === "menu";
    $("#mapOv").hidden = s !== "map";
    $("#cardOv").hidden = s !== "card" && s !== "pause";
    $("#touch").hidden = !(isTouch && s === "play");
    if (s !== "play") { keys = {}; garage(false); settings(false); freeMouse(); }
    if (s === "menu") refreshBest();
  }
  function showCard(eyebrow, title, text, primary, onPrimary) {
    $("#cardEyebrow").textContent = eyebrow; $("#cardTitle").textContent = title; $("#cardText").textContent = text;
    var p = $("#cardPrimary"); p.textContent = primary; p.onclick = onPrimary;
    setState("card"); p.focus();
  }
  function pause() {
    if (game.state !== "play") return;
    showCard("Paused", "Take a breather.", "You're at " + $("#area").textContent + ". Cash so far: ₹" + Math.round(game.cash).toLocaleString("en-IN") + ".", "Resume", function () { setState("play"); });
    game.state = "pause"; freeMouse();
  }
  function refreshBest() {
    var b = +(localStorage.getItem("hd-best-campus") || 0), j = +(localStorage.getItem("hd-best-jobs") || 0);
    $("#bestCampus").textContent = b ? "Your best: " + fmtTime(b) : "";
    $("#bestJobs").textContent = j ? "Most rides in a session: " + j : "";
  }
  $("#cardSecondary").onclick = function () { closePicker(); setState("menu"); };
  $("#btnPause").onclick = pause;
  $("#btnFoot").onclick = function () { if (!interact()) toggleFoot(); };
  $("#btnMap").onclick = openMap; $("#btnFind").onclick = function () { openMap(); if (!isTouch) $("#mapFind").focus(); };
  $("#mapClose").onclick = closeMap;
  var muteBtn = $("#btnMute");
  function syncMute() { muteBtn.setAttribute("aria-pressed", String(game.sound)); muteBtn.setAttribute("aria-label", game.sound ? "Sound on" : "Sound off"); }
  muteBtn.onclick = function () { game.sound = !game.sound; try { localStorage.setItem("hd-sound", game.sound ? "on" : "off"); } catch (e) {} if (game.sound) audioInit(); syncMute(); };
  syncMute();
  Array.prototype.forEach.call(document.querySelectorAll(".mode"), function (b) {
    b.disabled = true;
    b.addEventListener("click", function () { var m = b.getAttribute("data-mode"); if (m === "walk") { pickMode = "free"; go(CAMP.gateStart); } else openPicker(m); });
  });

  /* keyboard */
  var KEYMAP = { ArrowUp: "gas", KeyW: "gas", ArrowDown: "brake", KeyS: "brake", ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", Space: "hand", ShiftLeft: "boost", ShiftRight: "boost" };
  addEventListener("keydown", function (e) {
    if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName || "")) return;      // typing a name or a chat message
    if (e.code === "Escape" || e.code === "KeyP") { if (game.state === "play") pause(); else if (game.state === "map") closeMap(); else if (game.state === "pause") setState("play"); return; }
    if (/^Digit\d$/.test(e.code) && goLift(+e.code.slice(5))) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (e.code === "KeyM") { if (game.state === "play") openMap(); else if (game.state === "map") closeMap(); return; }
    if (e.code === "KeyC" && game.state === "play") { camBtn.click(); return; }
    if (e.code === "KeyT" && game.state === "play") { timeBtn.click(); return; }
    if (e.code === "KeyV" && game.state === "play") { if (game.ped.on && !game.ride && R3()) { if (!e.repeat) setFirst(!game.look.fp); } else viewBtn.click(); return; }
    if (e.code === "KeyO" && game.state === "play" && !e.repeat) { settings($("#settings").hidden); return; }
    if (e.code === "KeyG" && game.state === "play" && !e.repeat) { garage($("#garage").hidden); return; }
    if (game.state !== "play") return;
    if (e.code === "KeyH" && !e.repeat && !game.ped.on) { sfx(game.car.k === "cycle" ? "bell" : "horn"); if (window.HDnet) window.HDnet.horn(); }
    if (e.code === "KeyE" && !e.repeat && interact()) { e.preventDefault(); return; }
    if ((e.code === "KeyF" || e.code === "KeyE") && !e.repeat) { toggleFoot(); e.preventDefault(); return; }
    if (e.code === "KeyA") keys.sl = true; if (e.code === "KeyD") keys.sr = true;
    var k = KEYMAP[e.code]; if (k) { keys[k] = true; e.preventDefault(); }
  });
  addEventListener("keyup", function (e) { if (e.code === "KeyA") keys.sl = false; if (e.code === "KeyD") keys.sr = false; var k = KEYMAP[e.code]; if (k) keys[k] = false; });
  addEventListener("blur", function () { keys = {}; });
  document.addEventListener("visibilitychange", function () { if (document.hidden) pause(); });

  /* looking round on foot: click to use the mouse (Esc lets it go), or drag with a finger */
  function freeMouse() { if (document.pointerLockElement) document.exitPointerLock(); }
  function setFirst(on) { game.look.fp = on; game.look.pitch = 0; try { localStorage.setItem("hd-fp", on ? "1" : "0"); } catch (e) {} toast(on ? "First person" : "Third person"); syncSettings(); }
  function lookBy(dx, dy) { var p = game.ped; if (!p.on || game.ride) return; p.a += dx; game.look.pitch = clamp(game.look.pitch - dy, -1.25, 1.25); }
  (function () {
    var el = $("#gl3d"), d = null;
    el.addEventListener("pointerdown", function (e) {
      if (game.state !== "play" || !game.ped.on || game.ride || !R3()) return;
      garage(false); settings(false);
      d = { id: e.pointerId, x: e.clientX, y: e.clientY };
      if (e.pointerType === "mouse" && !game.look.locked && el.requestPointerLock) { try { var r = el.requestPointerLock(); if (r && r.catch) r.catch(function () {}); } catch (x) {} }     // refused: dragging still works
    });
    addEventListener("pointermove", function (e) { if (game.look.locked || !d || e.pointerId !== d.id) return; lookBy((e.clientX - d.x) * 0.0052, (e.clientY - d.y) * 0.0042); d.x = e.clientX; d.y = e.clientY; });
    function end(e) { if (d && e.pointerId === d.id) d = null; } addEventListener("pointerup", end); addEventListener("pointercancel", end);
    document.addEventListener("pointerlockchange", function () { game.look.locked = document.pointerLockElement === el; if (game.look.locked && !game.ped.on) freeMouse(); });
    document.addEventListener("mousemove", function (e) { if (game.look.locked && game.state === "play") lookBy(clamp(e.movementX, -150, 150) * 0.0023, clamp(e.movementY, -150, 150) * 0.002); });
  })();
  /* the Settings panel: time, weather, picture quality, view */
  function settings(open) { $("#settings").hidden = !open; $("#btnSet").setAttribute("aria-expanded", String(open)); if (open) { garage(false); $("#social").hidden = true; freeMouse(); syncSettings(); } }
  var SETS = { setTime: ["Morning", "Day", "Sunset", "Night"], setSky: ["Clear", "Cloudy", "Rain", "Fog"], setGfx: ["Auto", "Low", "Medium", "High", "Ultra"], setEye: ["First person", "Third person"] };
  Object.keys(SETS).forEach(function (id) { SETS[id].forEach(function (n) { var b = document.createElement("button"); b.type = "button"; b.textContent = n; b.onclick = function () { var r = R3(); if (id === "setEye") setFirst(n === "First person"); else if (r) { if (id === "setTime") { r.setTime(n); timeBtn.textContent = n; } else if (id === "setSky") r.setWeather(n); else r.setQuality(n); } syncSettings(); b.blur(); }; $("#" + id).appendChild(b); }); });
  function syncSettings() { var r = R3(), now = { setTime: r && r.timeName(), setSky: r && r.weather(), setGfx: r && r.qualityName(), setEye: game.look.fp ? "First person" : "Third person" }; Object.keys(SETS).forEach(function (id) { Array.prototype.forEach.call($("#" + id).children, function (b) { b.setAttribute("aria-pressed", String(b.textContent === now[id])); b.disabled = !r; }); }); }
  $("#btnSet").onclick = function () { settings($("#settings").hidden); this.blur(); }; $("#setClose").onclick = function () { settings(false); };
  $("#btnVeh").addEventListener("click", function () { settings(false); }); $("#btnSocial").addEventListener("click", function () { settings(false); });

  /* the lift in the nine-floor block: its buttons show while you stand in it */
  var liftBtns = [];
  function goLift(k) { var p = game.ped; if (game.state !== "play" || !CAMP || !p.on || p.lift || k > CAMP.tower.floors || !CAMP.liftAt(p.x, p.y)) return false; if (Math.abs(p.z - k * CAMP.tower.fh) > 0.1) p.lift = { to: k * CAMP.tower.fh }; keys = {}; return true; }
  if (CAMP) for (var lf = 0; lf <= CAMP.tower.floors; lf++) (function (k) {
    var b = document.createElement("button"), top = k === CAMP.tower.floors; b.type = "button"; b.textContent = k === 0 ? "G" : top ? "Roof" : k; b.setAttribute("aria-label", k === 0 ? "Ground floor" : top ? "Roof" : "Floor " + k); b.onclick = function () { goLift(k); b.blur(); }; liftBtns.push(b); $("#liftFloors").appendChild(b);
  })(lf);
  /* the Vehicles panel */
  function garage(open) { $("#garage").hidden = !open; $("#btnVeh").setAttribute("aria-expanded", String(open)); $("#garageNote").hidden = game.mode === "free"; if (open) $("#social").hidden = true; }
  KINDS.forEach(function (k) {
    var b = document.createElement("button"), i = document.createElement("span"); b.type = "button"; b.textContent = VEH[k].n; i.textContent = Math.round(VEH[k].top * 3.6) + " km/h"; b.appendChild(i);
    b.onclick = function () { summon(k); garage(false); b.blur(); }; $("#garageList").appendChild(b);
  });
  $("#btnVeh").onclick = function () { garage($("#garage").hidden); this.blur(); };
  $("#garageClose").onclick = function () { garage(false); };
  $("#btnSocial").addEventListener("click", function () { garage(false); });

  /* touch */
  if (isTouch) document.body.classList.add("is-touch");
  Array.prototype.forEach.call(document.querySelectorAll("#touch button[data-k]"), function (b) {
    var k = b.getAttribute("data-k");
    function on(e) { e.preventDefault(); keys[k] = true; b.classList.add("on"); if (b.setPointerCapture && e.pointerId !== undefined) try { b.setPointerCapture(e.pointerId); } catch (x) {} }
    function off(e) { e.preventDefault(); keys[k] = false; b.classList.remove("on"); }
    b.addEventListener("pointerdown", on); b.addEventListener("pointerup", off); b.addEventListener("pointercancel", off); b.addEventListener("lostpointercapture", off);
    b.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  });

  /* ------------------------------------------------------------------ 3D view (game3d.js, three.js) with the 2D map view as fallback */
  var view3d = localStorage.getItem("hd-view") !== "2d", gl3d = $("#gl3d");
  function R3() { return view3d && window.HD3D && window.HD3D.ok ? window.HD3D : null; }
  var viewBtn = $("#btnView"), camBtn = $("#btnCam"), timeBtn = $("#btnTime");
  function syncView() {
    var has = !!(window.HD3D && window.HD3D.ok);
    var narrow = innerWidth < 640;
    viewBtn.textContent = view3d && has ? (narrow ? "2D" : "2D map view") : (narrow ? "3D" : "3D view");
    camBtn.textContent = narrow ? "Cam" : "Camera";
    viewBtn.hidden = !has; camBtn.hidden = timeBtn.hidden = !(view3d && has);
    if (has && window.HD3D.timeName) timeBtn.textContent = window.HD3D.timeName();
  }
  viewBtn.onclick = function () { view3d = !view3d; try { localStorage.setItem("hd-view", view3d ? "3d" : "2d"); } catch (e) {} syncView(); };
  camBtn.onclick = function () { if (R3()) toast("Camera: " + R3().cycleCamera()); };
  timeBtn.onclick = function () { if (R3()) { var n = R3().cycleTime(); timeBtn.textContent = n; toast(n === "Night" ? "Night falls over Haldwani" : n === "Sunset" ? "Golden hour" : n === "Morning" ? "Early morning" : "Daytime"); } };
  addEventListener("hd3d-ready", syncView); addEventListener("resize", syncView);
  addEventListener("hd3d-failed", function () { syncView(); });

  /* ------------------------------------------------------------------ start picker: GPS, a searched place, or the default */
  var pickMode = "free", lastStart = null, places = null;
  function ll2xy(lat, lon) { var o = M.origin, K = 111320, KX = K * Math.cos(o[0] * Math.PI / 180); return [(lon - o[1]) * KX, (o[0] - lat) * K]; }
  function placeList() {
    if (places) return places;
    places = targets.map(function (t) { return { name: t.name, kind: t.kind === "area" ? "Area" : "Landmark", x: t.x, y: t.y }; });
    var longest = {};
    E.forEach(function (e) { if (e.name && e.c <= 4 && (!longest[e.name] || e.len > longest[e.name].len)) longest[e.name] = e; });
    Object.keys(longest).forEach(function (n) { var e = longest[n], p = posOnEdge(e, e.len / 2); places.push({ name: n, kind: "Road", x: p.x, y: p.y }); });
    return places;
  }
  function openPicker(mode) {
    pickMode = mode;
    $("#modes").hidden = true; $("#startPick").hidden = false;
    $("#spMode").textContent = { campus: "Campus Run", jobs: "City Rides", free: "Free Roam" }[mode];
    $("#spCampus").hidden = !CAMP || mode !== "free";
    var d = defaultStart(mode); $("#spDefault").querySelector("span").textContent = d.name;
    $("#spMsg").textContent = ""; $("#spMsg").className = "sp-msg";
    $("#spInput").value = ""; renderResults("");
    if (!isTouch) setTimeout(function () { $("#spInput").focus(); }, 50);
  }
  $("#spCampus").onclick = function () { go(CAMP.start); };
  function closePicker() { $("#modes").hidden = false; $("#startPick").hidden = true; }
  function go(start) { lastStart = start; closePicker(); audioInit(); if (AC && AC.state === "suspended") AC.resume(); startMode(pickMode, start); }
  function spMsg(t, bad) { var m = $("#spMsg"); m.textContent = t; m.className = "sp-msg" + (bad ? " bad" : " ok"); }
  function renderResults(q) {
    var ul = $("#spResults"); ul.innerHTML = "";
    q = q.trim().toLowerCase();
    var coord = q.match(/^(-?\d{1,2}\.\d+)\s*[, ]\s*(-?\d{2,3}\.\d+)$/);
    var list = [];
    if (coord) {
      var xy = ll2xy(+coord[1], +coord[2]);
      list.push({ name: "Coordinates " + (+coord[1]).toFixed(4) + ", " + (+coord[2]).toFixed(4), kind: "Point", x: xy[0], y: xy[1], coord: true });
    } else if (q) {
      list = placeList().filter(function (p) { return p.name.toLowerCase().indexOf(q) >= 0; })
        .sort(function (a, b) { return a.name.toLowerCase().indexOf(q) - b.name.toLowerCase().indexOf(q) || a.name.length - b.name.length; }).slice(0, 8);
      if (!list.length) { var li0 = document.createElement("li"); li0.className = "none"; li0.textContent = "No place called \"" + q + "\" on the map. Try an area (Mukhani, Heera Nagar), a road (Nainital Road) or a landmark."; ul.appendChild(li0); return; }
    } else {
      list = ["Haldwani Railway Station", "Mangal Parao", "Laxmi Cineplex", "MBPG College", "Mukhani", "Kathgodam Railway Station"].map(function (n) { return placeList().filter(function (p) { return p.name === n; })[0]; }).filter(Boolean);
    }
    list.forEach(function (p) {
      var li = document.createElement("li"), b = document.createElement("button");
      b.type = "button"; b.innerHTML = "<b></b><span></span>"; b.firstChild.textContent = p.name; b.lastChild.textContent = p.kind;
      b.onclick = function () { pickPlace(p); };
      li.appendChild(b); ul.appendChild(li);
    });
  }
  function pickPlace(p) {
    var n = nearestSeg(p.x, p.y, p.coord ? 1500 : 400);
    if (!n) { spMsg("That point is outside the game map (it covers Haldwani, from Kathgodam down to the GEHU campus). Pick a place in the city.", true); return; }
    go({ name: p.coord ? "your chosen point" : p.name, x: n.px, y: n.py });
  }
  $("#spInput").addEventListener("input", function () { renderResults(this.value); });
  $("#spInput").addEventListener("keydown", function (e) { if (e.key === "Enter") { var f = $("#spResults button"); if (f) f.click(); } });
  $("#spDefault").onclick = function () { go(null); };
  $("#spBack").onclick = closePicker;
  $("#spGps").onclick = function () {
    if (!("geolocation" in navigator)) { spMsg("This browser can't share your location. Type a place instead.", true); return; }
    if (!window.isSecureContext) { spMsg("Location only works on a secure (https) page. Type a place instead.", true); return; }
    var btn = $("#spGps"); btn.disabled = true; spMsg("Finding you… allow location access when your browser asks.");
    navigator.geolocation.getCurrentPosition(function (pos) {
      btn.disabled = false;
      var xy = ll2xy(pos.coords.latitude, pos.coords.longitude), n = nearestSeg(xy[0], xy[1], 1500);
      if (!n) {
        var cx = ll2xy(29.2183, 79.5130), km = Math.hypot(xy[0] - cx[0], xy[1] - cx[1]) / 1000;
        spMsg("You're about " + (km >= 10 ? Math.round(km) : km.toFixed(1)) + " km from Haldwani, outside the game map. Type a place in Haldwani instead, or use the default start.", true);
        return;
      }
      if (window.HDnet && window.HDnet.wantOnline()) {          // never show other players where you really are
        var ap = null, ad = 1e9; targets.forEach(function (t) { var d = Math.hypot(t.x - n.px, t.y - n.py); if (d < ad) { ad = d; ap = t; } });
        go({ name: ap.name, x: ap.x, y: ap.y }); return;
      }
      spMsg("Found you. Starting near your location.");
      go({ name: "your location", x: n.px, y: n.py });
    }, function (err) {
      btn.disabled = false;
      spMsg(err.code === 1 ? "Location permission was blocked. Allow it in your browser settings, or type a place instead." : "Couldn't get your location (" + (err.message || "timeout") + "). Type a place instead.", true);
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  };

  /* ------------------------------------------------------------------ loop */
  var prev = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - prev) / 1000 || 0); prev = now;
    if (!M) return;
    if (game.state === "play") {
      game.t += dt;
      // fixed sub-steps keep collisions solid at high speed
      var steps = Math.ceil(dt / 0.012), h = dt / steps;
      for (var i = 0; i < steps; i++) { if (game.ride) updateRide(); else if (game.ped.on) updatePed(h); else updateCar(h); }
      if (game.ped.on && game.car.rotor) game.car.rotor = Math.max(0, game.car.rotor - dt / 4);   // blades wind down after you leave
      updateNPCs(dt);
      updateParked(dt);
      if (CAMP) updateDoors(dt);
      updateMission(dt);
      if (window.HDlife) window.HDlife.tick(dt);
      updateHUD(dt);
      renderMini();
    }
    if (window.HDnet) window.HDnet.tick(dt);
    if (game.state !== "menu") {
      var r3 = R3();
      canvas.style.display = r3 ? "none" : ""; gl3d.style.display = r3 ? "" : "none";
      if (r3) r3.render(dt); else render();
    }
    engineSound();
  }

  /* ------------------------------------------------------------------ boot */
  addEventListener("resize", function () { resize(); if (game.state === "map") openMap(); });
  resize();
  fetch("game/haldwani-map.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (map) {
    build(map);
    var s = targetByName("I Love Haldwani Sign") || targets[0];
    placeCar(s.x, s.y); game.cam.x = game.car.x; game.cam.y = game.car.y;
    $("#loading").textContent = "Map ready: " + E.length.toLocaleString("en-IN") + " real road sections loaded. Choose a mode to start.";
    Array.prototype.forEach.call(document.querySelectorAll(".mode"), function (b) { b.disabled = false; });
    refreshBest();
    window.HDcore = { M: M, S: S, nSeg: nSeg, E: E, CELL: CELL, ROAD_W: ROAD_W, game: game, targets: targets, cell: cell, segsInRect: segsInRect, grid: grid, key: key, bounds: bounds,
      campus: CAMP, nearestSeg: nearestSeg, currentTarget: currentTarget, forNearBuildings: forNearBuildings,
      VEH: VEH, KINDS: KINDS, toast: toast, sfx: sfx, placeCar: placeCar, syncFootUi: syncFootUi, actor: actor, openDoor: openDoor, audio: function () { return AC; }, keys: function () { return keys; }, isTouch: isTouch, reduceMotion: reduceMotion };
    dispatchEvent(new Event("hdcore-ready"));
    syncView();
    var qm = location.search.match(/[?&]mode=(campus|jobs|free)/); if (qm) openPicker(qm[1]);
  }).catch(function (e) {
    var l = $("#loading"); l.classList.add("err"); l.textContent = "Couldn't load the map (" + e.message + "). Check your connection and reload the page.";
  });
  requestAnimationFrame(frame);

  // debugging hooks for testing in the browser console
  window.HD = { near: function () { var c = game.car, out = []; forNearBuildings(c.x, c.y, 1, function (b) { var d = Math.hypot(b.x - c.x, b.y - c.y); if (d < 20) out.push([d.toFixed(1), b.w.toFixed(1), b.h.toFixed(1)]); }); var n = nearestSeg(c.x, c.y, 30); return { b: out, road: n && [n.d.toFixed(2), S.c[n.i]] }; }, bench: function (n, drive) { var t0 = performance.now(); if (drive) keys.gas = true; for (var i = 0; i < n; i++) { game.t += 1 / 60; for (var j = 0; j < 2; j++) (game.ride ? updateRide : game.ped.on ? updatePed : updateCar)(1 / 120); updateNPCs(1 / 60); updateParked(1 / 60); if (CAMP) updateDoors(1 / 60); updateMission(1 / 60); if (window.HDlife) window.HDlife.tick(1 / 60); updateHUD(1 / 60); renderMini(); render(); } keys.gas = false; return (performance.now() - t0) / n; }, game: game, startMode: startMode, summon: summon, toggleFoot: toggleFoot, nearVeh: nearVeh, nearDoor: nearDoor, interact: interact, setFirst: setFirst, setWaypoint: setWaypoint, openMap: openMap, doors: CAMP && CAMP.doors, keys: function () { return keys; }, targets: function () { return targets; }, findRoute: function (a, b, c, d) { return findRoute(a, b, c, d); } };
})();
