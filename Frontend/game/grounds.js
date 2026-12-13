/* Haldwani Drive: the outdoor campus as plain data, laid over campus.js: roads, crossings, speed breakers, footpaths, parking, beds,
   signs, street furniture, and the steps and ramp of the Admission Office. game.js bumps into it, guide.js walks round it, grounds3d.js draws it.
   Road lines are those of OpenStreetMap. Kerbs, hedges, beds, zigzag paving, the eight-sided planter, globe lamps, benches and glass
   canopies follow the photos on gehu.ac.in/haldwani/gallery. Footpaths beside the avenue, crossings, bays, signs, bins and cabinets are our own additions. */
(function () {
  "use strict";
  var D = window.HDcampus; if (!D) return;
  var L = D.L, A = D.A;
  function solid(x, y, w, h, a, ht, more) { var s = { x: x, y: y, w: w, h: h, ca: Math.cos(a), sa: Math.sin(a), r: Math.max(w, h) / 2, ht: ht, thin: true }; for (var k in more || {}) s[k] = more[k]; D.solids.push(s); return s; }
  function run(a, b, t, ht) { var dx = b[0] - a[0], dy = b[1] - a[1], n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 24)), l = Math.hypot(dx, dy) / n, g = Math.atan2(dy, dx); for (var i = 0; i < n; i++) solid(a[0] + dx * (i + 0.5) / n, a[1] + dy * (i + 0.5) / n, l, t, g, ht); }
  // round off the corners of a line
  function round(p, r) {
    var o = [p[0]];
    for (var i = 1; i < p.length - 1; i++) {
      var a = p[i - 1], b = p[i], c = p[i + 1], la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), q = Math.min(r, la * 0.48, lc * 0.48);
      var s = [b[0] + (a[0] - b[0]) / la * q, b[1] + (a[1] - b[1]) / la * q], e = [b[0] + (c[0] - b[0]) / lc * q, b[1] + (c[1] - b[1]) / lc * q];
      for (var j = 0; j <= 8; j++) { var t = j / 8, u = 1 - t; o.push([u * u * s[0] + 2 * u * t * b[0] + t * t * e[0], u * u * s[1] + 2 * u * t * b[1] + t * t * e[1]]); }
    }
    o.push(p[p.length - 1]); return o;
  }
  // a point `s` metres along a line, `d` metres to its right: [x, y, heading]
  function at(p, s, d) { for (var i = 1; i < p.length; i++) { var dx = p[i][0] - p[i - 1][0], dy = p[i][1] - p[i - 1][1], l = Math.hypot(dx, dy); if (s <= l || i === p.length - 1) { dx /= l || 1; dy /= l || 1; return [p[i - 1][0] + dx * s - dy * (d || 0), p[i - 1][1] + dy * s + dx * (d || 0), Math.atan2(dy, dx)]; } s -= l; } }
  function len(p) { var s = 0; for (var i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return s; }

  /* ---- roads: the avenue that becomes the main drive, and the one round the north and west of the building */
  var main = round([[684, 10566], [562, 10553], [380, 10540], [358, 10542], [356, 10563], [338.2, 10709.5]], 7), side = round([[356, 10563], [284, 10567], [273.2, 10692]], 7), ML = len(main);
  var roads = [{ p: main, w: 6.1, mid: true }, { p: side, w: 5, mid: false }];
  function where(p, x, y) { var best = 0, bd = 1e9, n = len(p); for (var s = 0; s < n; s += 0.5) { var q = at(p, s), d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = s; } } return best; }
  var CORNER = where(main, 358, 10545), S0 = where(main, 356, 10566);          // where the avenue turns, and where the drive begins
  // raised crossings and speed breakers: [x, y, heading, half width of the road, length along it]
  var bumps = [40, 150, 250].map(function (s) { var q = at(main, s); return [q[0], q[1], q[2], 2.9, 0.9]; }); [where(main, 349, 10617), where(main, 341.5, 10682)].forEach(function (s) { var q = at(main, s); bumps.push([q[0], q[1], q[2], 2.9, 0.9]); });
  [60].forEach(function (s) { var q = at(side, s); bumps.push([q[0], q[1], q[2], 2.4, 0.9]); });
  function zebra(p, s, hw) { var q = at(p, s); return [q[0], q[1], q[2], hw, 2.8]; }
  var zebras = [zebra(main, where(main, 351.9, 10595.7), 3.05), zebra(main, where(main, 347.2, 10634.5), 3.05), zebra(side, where(side, 310, 10565.5), 2.5)];

  /* ---- footpaths: [line, width, surface] */
  var paths = [
    { p: at2(main, 6, CORNER - 22, -5.3).concat([[369.2, 10544.4], [366.9, 10546.4], [365.2, 10551.5], [361.6, 10555.6], [360.4, 10558.5], [360.4, 10566.6]]), w: 1.3, k: "slab" },
    { p: round([[684.4, 10571.1], [685.6, 10573.5], [686.4, 10577.2]], 2), w: 1.3, k: "slab" },
    { p: round([[364.9, 10592.6], [363.6, 10601], [361.8, 10612], [359.8, 10622], [358.4, 10632], [357.6, 10642], [357, 10653], [355, 10664], [355.6, 10674], [356.2, 10684], [355, 10694], [351.6, 10700.2], [349.4, 10702]], 5), w: 1.5, k: "slab" },
    { p: [[363.9, 10598.6], [359, 10597.2], [354.9, 10596.3]], w: 1.5, k: "slab" }, { p: [[358.2, 10633.6], [354, 10634.6], [350.2, 10634.9]], w: 1.5, k: "slab" },
    { p: round([[348.9, 10595.6], [345.4, 10596.4], [342, 10598], [338.6, 10600.2]], 3), w: 1.5, k: "slab" },
    { p: at2(side, 11, 66, -3.25), w: 1.2, k: "slab" }, { p: at2(side, 80, 122, -3.3), w: 1.1, k: "slab" }
  ];
  function at2(p, s0, s1, d) { var o = []; for (var s = s0; s < s1; s += 7) o.push(at(p, s, d).slice(0, 2)); o.push(at(p, s1, d).slice(0, 2)); return o; }
  var pads = [{ x: 337.6, y: 10600.9, r: 2.5 }];                                       // the round spot in front of "I love GEHU"

  /* ---- the paved corner by the Nescafe kiosk: car bays along the drive, two-wheelers along the wall, an eight-sided planter. u: along the drive, v: away from it */
  var dir = at(main, S0 + 12)[2], du = [Math.cos(dir), Math.sin(dir)], dv = [du[1], -du[0]], O = at(main, where(main, 355.5, 10567)); if (dv[0] < 0) dv = [-dv[0], -dv[1]];
  function P(u, v) { return [O[0] + du[0] * u + dv[0] * v, O[1] + du[1] * u + dv[1] * v]; }
  var heading = Math.atan2(dv[1], dv[0]), bays = [], i, q;
  for (i = 0; i < 6; i++) bays.push({ k: i === 5 ? "easy" : "car", p: [P(1.4 + i * 2.75, 3.25), P(4.15 + i * 2.75, 3.25), P(4.15 + i * 2.75, 8.15), P(1.4 + i * 2.75, 8.15)], c: P(2.775 + i * 2.75, 5.75), a: heading });
  for (i = 0; i < 14; i++) { var bx = 365.95 - i * 0.012, by = 10569.2 + i * 1.12; bays.push({ k: "bike", p: [[bx, by], [bx, by + 1.12], [bx + 2.35, by + 1.12], [bx + 2.35, by]], c: [bx + 1.15, by + 0.56], a: Math.PI }); }
  for (i = 0; i < 9; i++) { by = 10573.2 + i * 1.05; if (by > 10578.4 && by < 10581.6) continue; bays.push({ k: "bike", p: [[675.5, by], [675.5, by + 1.05], [677.75, by + 1.05], [677.75, by]], c: [676.55, by + 0.52], a: 0, gate: true }); }
  var planter = { x: P(20.6, 6)[0], y: P(20.6, 6)[1], r: 1.75 }; solid(planter.x, planter.y, 3.1, 3.1, 0, 0.6); solid(planter.x, planter.y, 3.1, 3.1, Math.PI / 4, 0.6);
  var plaza = [P(-1.2, 3.05), P(25.2, 3.05), [368.5, 10592.8], [368.6, 10567.2]];
  // buses keep their places; the third one moves up 3 m so the crossing to the lawn is clear
  D.parked.forEach(function (v) { if (v[0] === "bus" && Math.abs(v[2] - 10600.4) < 1) { v[1] = 346.05; v[2] = 10604; } });
  D.parked = D.parked.filter(function (v) { return v[0] === "bus"; });
  [["car", 0, "#f2f2f2"], ["car", 1, "#8a8d93"], ["jeep", 3, "#23262b"], ["car", 4, "#7d1f2a"]].forEach(function (v) { q = bays[v[1]]; D.parked.push([v[0], q.c[0], q.c[1], q.a, v[2]]); });
  ["scooter", "bike", "", "scooter", "bike", "cycle", "", "bike", "scooter", "", "bike", "cycle"].forEach(function (k, n) { if (k) { q = bays[6 + n]; D.parked.push([k, q.c[0], q.c[1], q.a, ["#b23a3a", "#23262b", "#d9d6cc", "#1f3f6b", "#1f5a8f", "#3c7a8a"][n % 6]]); } });
  [["car", 771, 10582.8, "#e6e3da"], ["car", 771.4, 10594, "#2c4a6e"], ["jeep", 771.2, 10602.4, "#5d6a4a"]].forEach(function (v) { D.parked.push([v[0], v[1], v[2], 0.02, v[3]]); });       // in front of Midas Square
  ["bike", "scooter", "", "bike", "scooter", "bike"].forEach(function (k, n) { q = bays[20 + n]; if (k && q) D.parked.push([k, q.c[0], q.c[1], q.a, ["#1c1d20", "#c9ccd0", "", "#5b1c22", "#29405c", "#2d2f33"][n]]); });
  var busBays = D.parked.filter(function (v) { return v[0] === "bus"; }).map(function (v) { return [v[1], v[2], v[3]]; });

  /* ---- clipped hedges behind the avenue kerbs, with gaps so people on foot can cross */
  var hedges = [];
  [[3.5, 8, CORNER - 26, 54, 2.6], [-3.5, 8, CORNER - 24, 41, 2.6]].forEach(function (h) { for (var s = h[1]; s < h[2]; s += h[3]) { var e = Math.min(h[2], s + h[3] - h[4]), n = Math.max(1, Math.ceil((e - s) / 10)); for (var j = 0; j < n; j++) { var a = at(main, s + (e - s) * j / n, h[0]), b = at(main, s + (e - s) * (j + 1) / n, h[0]); hedges.push([[a[0], a[1]], [b[0], b[1]]]); run(a, b, 0.6, 0.62); } } });

  /* ---- planted beds: four corners and what grows there. Along the building they are in its own frame. */
  var beds = [];
  function bedL(x0, y0, x1, y1, k) { beds.push({ p: [L(x0, y0), L(x1, y0), L(x1, y1), L(x0, y1)], k: k }); var c = L((x0 + x1) / 2, (y0 + y1) / 2); solid(c[0], c[1], x1 - x0, y1 - y0, A, 0.5); }
  function bedR(x, y, w, h, a, k) { var c = Math.cos(a), s = Math.sin(a), f = function (u, v) { return [x + u * c - v * s, y + u * s + v * c]; }; beds.push({ p: [f(-w / 2, -h / 2), f(w / 2, -h / 2), f(w / 2, h / 2), f(-w / 2, h / 2)], k: k }); solid(x, y, w, h, a, 0.5); }
  bedL(1.12, 1.4, 2.75, 38.4, "shrub"); bedL(18.75, 61.4, 20.2, 122, "shrub"); bedL(-38.4, -1.75, -24.6, -0.35, "shrub"); bedL(-10.8, -1.75, 0.2, -0.35, "shrub"); bedL(1.6, 146.5, 12.4, 147.8, "flower"); bedL(32.6, 146.5, 45.4, 147.8, "flower");
  bedL(6.6, 13.4, 7.4, 24.4, "flower");                                                  // at the foot of the big letters, behind them
  [[343.4, 10606.6, 0.85, 12, 0.17], [346.2, 10583, 0.8, 18, 0.17]].forEach(function (b) { bedR(b[0], b[1], b[2], b[3], b[4], "gold"); });
  bedR(363.2, 10640, 1.1, 10, 0.12, "flower"); bedR(351.3, 10664, 0.9, 9, 0.12, "flower"); bedR(359.9, 10674.5, 1.1, 9, 0, "flower"); bedR(348.4, 10691, 0.9, 8, 0.12, "gold");
  // clipped balls and young trees on the lawns
  var balls = [[344.6, 10576, 0.62], [343.5, 10588.6, 0.7], [341.4, 10592.2, 0.55], [340.6, 10606.8, 0.66], [339.2, 10612.6, 0.6], [337.2, 10574.4, 0.6], [361.3, 10604.4, 0.6], [357, 10606, 0.7], [355.6, 10627, 0.65], [361.2, 10629, 0.6], [360.4, 10652, 0.65], [359, 10660, 0.55], [352.4, 10672, 0.6], [359.4, 10687, 0.65], [351, 10697.6, 0.55], [297, 10574.4, 0.6], [321, 10574.6, 0.6], [326.5, 10575.6, 0.55]];
  [[346.4, 10579.4, 1.25], [340.2, 10579.6, 1.3], [355.4, 10616, 1.2], [361.4, 10623.6, 1.3], [353, 10647, 1.2], [360.8, 10667, 1.3], [298, 10574.8, 1.1], [324, 10573.6, 1.1], [planter.x, planter.y, 1.15]].forEach(function (t, n) { D.trees.push({ x: t[0], y: t[1], r: t[2], k: "young" }); if (n < 8) solid(t[0], t[1], 0.3, 0.3, 0, 1.9); });

  /* ---- street furniture */
  var benches = [[336.2, 10604.6, 0.7], [361.1, 10606.6, 3.2], [361.9, 10617.6, 3.3], [355.9, 10637.4, 0.15], [359.3, 10646.4, 3.2], [353, 10668.6, 0.1], [358.1, 10678.6, 3.1], [352.9, 10689.4, 0], [279.1, 10586.8, 3.1], [278.4, 10594, 3.1], [277.4, 10606.4, 3.1], [696.15, 10603.6, -1.57], [690.4, 10603.6, -1.57]];
  benches.forEach(function (b) { solid(b[0], b[1], 0.7, 1.8, b[2], 0.9); });
  var bins = [[365.3, 10590.2, 3], [368, 10563.2, 3.1], [360.6, 10602.9, 3.2], [358.9, 10643.2, 3.2], [356.9, 10671.4, 3.1], [341.6, 10605.2, 2.4], [277.1, 10610.4, 3.1], [701.6, 10604.4, -1.57], [346.2, 10709.2, -1.9], [355.2, 10712.4, 3.1], [333.2, 10569.2, -1.5]];
  [30, 112, 196, 226].forEach(function (s) { var b = at(main, s, -6.15); bins.push([b[0], b[1], b[2] + Math.PI / 2]); });
  bins.forEach(function (b) { solid(b[0], b[1], 0.5, 1.15, b[2], 1.05); });
  // low lamps with white globes, as in the photo of the gate
  var globes = []; [[5, 3.5], [5, -3.5]].forEach(function (g) { var b = at(main, g[0], g[1]); globes.push([b[0], b[1]]); }); globes.push([685.2, 10578.4], [685.2, 10588], [685.2, 10598], [687.6, 10604.4], [363.9, 10593.7], [355.2, 10600.4], [357.6, 10625], [355.9, 10650], [357.6, 10668.4], [353.2, 10699], [340.6, 10597.4]);
  globes.forEach(function (g) { solid(g[0], g[1], 0.24, 0.24, 0, 3); }); D.lamps.forEach(function (l) { solid(l[0], l[1], 0.26, 0.26, 0, 4); });
  // round tables with umbrellas
  var tables = [[362.2, 10566.4], [365.2, 10566.5], [271.4, 10652.6], [271.6, 10656.8]]; tables.forEach(function (t) { solid(t[0], t[1], 0.95, 0.95, 0, 0.8); });
  // electrical cabinets: [x, y, way they face]
  var cabinets = [[368, 10596.4, Math.PI], [367.2, 10599, Math.PI], [676.1, 10592.6, 0], [354.3, 10722, Math.PI], [284.6, 10729.2, 0]]; cabinets.forEach(function (c) { solid(c[0], c[1], 0.5, 1.2, c[2], 1.5); });
  // finger posts: where they stand and what they point to
  var posts = [
    { x: 348.4, y: 10569, to: [["Main Entrance", 334.6, 10631], ["Sports Courts", 268, 10585], ["Main Gate", 420, 10543]] }, { x: 352.8, y: 10638.4, to: [["Main Entrance", 334.6, 10631], ["Nine-floor Block", 337, 10719], ["Parking", 361, 10585]] },
    { x: 683.6, y: 10574.4, to: [["Admission Office", 702, 10588], ["Academic Building", 560, 10552], ["Exit", 719, 10569.6]] }, { x: 347.6, y: 10712.4, to: [["Nine-floor Block", 337, 10720], ["Canteen", 320, 10690], ["Main Entrance", 334.6, 10631]] }];
  posts.forEach(function (p) { solid(p.x, p.y, 0.2, 0.2, 0, 2.6); });
  // plates on posts: [kind, x, y, way they face]
  var plates = [["park", 360.2, 10567.6, -1.9], ["bike", 365.6, 10567.9, 2.2], ["bus", 352.8, 10642.2, -2.2], ["out", P(24.6, 3.6)[0], P(24.6, 3.6)[1], 3], ["bike", 678.4, 10572.6, -0.8]];
  bumps.forEach(function (b, n) { if (n === 5) return; var s = where(main, b[0], b[1]), o = at(main, Math.max(0, s - 7), n < 3 ? 3.55 : -3.6), e = at(main, Math.min(ML, s + 7), n < 3 ? -3.55 : 3.6); if (n < 3) { plates.push(["hump", o[0], o[1], o[2] + Math.PI], ["hump", e[0], e[1], e[2]]); } });
  zebras.slice(0, 2).forEach(function (z) { plates.push(["walk", z[0] + Math.sin(z[2]) * 3.7 + Math.cos(z[2]) * -2.3, z[1] - Math.cos(z[2]) * 3.7 + Math.sin(z[2]) * -2.3, z[2] + Math.PI]); });
  plates.forEach(function (p) { solid(p[1], p[2], 0.14, 0.14, 0, 2.4); });
  // square planters on the forecourt of the nine-floor block
  var tubs = [L(10.4, 134.6), L(34.8, 134.6), L(33.8, 128.4), L(36.6, 124.4)]; tubs.forEach(function (t) { solid(t[0], t[1], 1.5, 1.5, A, 0.75); });
  var notice = [[341.8, 10710.4, -1.48], [304.6, 10571.3, -1.57]]; notice.forEach(function (n) { solid(n[0], n[1], 0.2, 2.1, n[2], 2.1); });

  /* ---- Admission Office: a raised veranda with steps in the middle and a ramp at the far end */
  var ver = { x0: 701.35, x1: 703.5, y0: 10577.7, y1: 10598.3, h: 0.28, step: [10586.4, 10590.6], ramp: 10602.2 };
  function heightAt(x, y) {
    if (x > 700.5 && x < 703.6 && y > 10577.6 && y < 10602.3) { if (y < ver.y1) { if (x >= ver.x0) return ver.h; if (x > 701 && y > ver.step[0] && y < ver.step[1]) return ver.h / 2; } else if (x > ver.x0) return ver.h * (ver.ramp - y) / (ver.ramp - ver.y1); return 0; }
    if (x < 265 || x > 690) return 0;
    for (var i = 0; i < bumps.length; i++) { var b = bumps[i], dx = x - b[0], dy = y - b[1]; if (dx * dx + dy * dy > 16) continue; var u = Math.abs(dx * Math.cos(b[2]) + dy * Math.sin(b[2])), v = Math.abs(-dx * Math.sin(b[2]) + dy * Math.cos(b[2])); if (u < b[4] / 2 && v < b[3]) return 0.075 * Math.cos(u / b[4] * Math.PI); }
    return 0;
  }
  // the rail along the veranda and beside the ramp
  [[[ver.x0 + 0.1, ver.y0 + 0.2], [ver.x0 + 0.1, ver.step[0]]], [[ver.x0 + 0.1, ver.step[1]], [ver.x0 + 0.1, ver.ramp]], [[ver.x0 + 0.1, ver.y0 + 0.2], [ver.x1, ver.y0 + 0.2]]].forEach(function (r) { run(r[0], r[1], 0.12, 1.2); });
  D.pots = D.pots.filter(function (p) { return !(p[0] > 700 && p[1] > ver.step[0] - 0.6 && p[1] < ver.step[1] + 0.6) && !(p[0] > 700 && p[1] < 10577); });

  // true on anything paved or planted, so the lawn grass keeps off it
  var lines = roads.map(function (r) { return [r.p, r.w / 2 + 0.2]; }).concat(paths.map(function (p) { return [p.p, p.w / 2 + 0.12]; }));
  var grid = {};
  function paved(x, y) { var i = Math.round(x * 3), j = Math.round(y * 3), k = i * 100003 + j; return grid[k] === undefined ? (grid[k] = pavedAt(i / 3, j / 3)) : grid[k]; }
  function pavedAt(x, y) {
    var i, j; for (i = 0; i < lines.length; i++) { var p = lines[i][0], w = lines[i][1]; for (j = 1; j < p.length; j++) { var a = p[j - 1], b = p[j], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); if (Math.abs(x - a[0] - dx * t) < w && Math.abs(y - a[1] - dy * t) < w && Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) < w) return true; } }
    for (i = 0; i < pads.length; i++) if (Math.hypot(x - pads[i].x, y - pads[i].y) < pads[i].r + 0.1) return true;
    return beds.some(function (b) { return hit(b.p, x, y); }) || hit(plaza, x, y);
  }
  function hit(p, x, y) { var c = false; for (var i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; }

  var floorAt = D.floorAt; D.floorAt = function (x, y, z) { return floorAt(x, y, z) || ((z || 0) < 1.5 && x > 265 && x < 704 && y > 10535 && y < 10715 ? heightAt(x, y) : 0); };

  /* ---- the map: roads, paths, parking */
  function draw(ctx) {
    function line(p, w, c) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); p.forEach(function (q, i) { ctx[i ? "lineTo" : "moveTo"](q[0], q[1]); }); ctx.stroke(); }
    function fill(p, c) { ctx.fillStyle = c; ctx.beginPath(); p.forEach(function (q, i) { ctx[i ? "lineTo" : "moveTo"](q[0], q[1]); }); ctx.closePath(); ctx.fill(); }
    ctx.lineCap = ctx.lineJoin = "round"; roads.forEach(function (r) { line(r.p, r.w + 0.6, "#8f8d88"); line(r.p, r.w, "#c9c7c2"); });
    fill(plaza, "#dcc0b2"); paths.forEach(function (p) { line(p.p, p.w, "#efe6d3"); }); pads.forEach(function (p) { ctx.fillStyle = "#efe6d3"; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill(); });
    beds.forEach(function (b) { fill(b.p, "#7f9f58"); }); hedges.forEach(function (h) { line(h, 0.6, "#6f9150"); });
    ctx.lineCap = "butt"; zebras.forEach(function (z) { ctx.save(); ctx.translate(z[0], z[1]); ctx.rotate(z[2]); ctx.fillStyle = "#ffffff"; for (var v = -z[3] + 0.2; v < z[3] - 0.3; v += 1) ctx.fillRect(-z[4] / 2, v, z[4], 0.5); ctx.restore(); });
    bays.forEach(function (b) { ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 0.14; ctx.beginPath(); b.p.forEach(function (q, i) { ctx[i ? "lineTo" : "moveTo"](q[0], q[1]); }); ctx.closePath(); ctx.stroke(); });
    ctx.fillStyle = "#1f4fa8"; ctx.font = "700 3.2px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("P", 364.6, 10580);
  }
  // where a footpath crosses a line of kerbstones the kerb is dropped
  function dropped(x, y) { return paths.some(function (p) { return p.p.some(function (b, i) { if (!i) return false; var a = p.p[i - 1], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) < p.w / 2 + 0.3; }); }); }
  // concrete lay-bys for the buses: the edge on the lawn's side, from north to south, and which side of the drive
  var laybys = [{ p: [[349.6, 10567.4], [349.6, 10572], [342.4, 10614.6]], s: 1 }, { p: [[351.4, 10641.5], [347, 10690.8]], s: -1 }];
  benches.forEach(function (b) { [-0.42, 0.42].forEach(function (v) { D.seats.push({ x: b[0] - Math.sin(b[2]) * v, y: b[1] + Math.cos(b[2]) * v, z: 0, a: b[2], used: null, ok: true, bench: true }); }); });
  D.grounds = { dropped: dropped, laybys: laybys, tubs: tubs, roads: roads, at: at, len: len, where: where, bumps: bumps, zebras: zebras, paths: paths, pads: pads, plaza: plaza, bays: bays, busBays: busBays, planter: planter, hedges: hedges, beds: beds, balls: balls, benches: benches, bins: bins, globes: globes, tables: tables, cabinets: cabinets, posts: posts, plates: plates, notice: notice, ver: ver, paved: paved, hit: hit, draw: draw, bumpAt: function (x, y) { return x > 703 ? 0 : heightAt(x, y); }, S0: S0, CORNER: CORNER };
})();
