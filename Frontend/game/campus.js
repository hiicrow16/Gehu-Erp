/* Haldwani Drive: the GEHU Haldwani campus, as plain data. game.js uses it for walls you can't walk through, names and the map view; campus3d.js draws it.
   Positions and outlines of the buildings, gate, flagpole, lawns, courts, kiosks and boundary wall come from OpenStreetMap (ODbL).
   Colours and shapes follow the photos on gehu.ac.in. The canteen, open auditorium, mechanical lab, CSIT block and kiosks sit where
   Google Maps labels them, and the roofs follow its satellite view. The nine-floor block has its real shape (courtyard, front entrance, brick in
   a concrete frame, paired windows) from a photo taken while it was being built. The other rooms, all furniture and the block's floor plan are
   our own guess.
   World metres: x east, y south. The main building is turned 5 degrees, so it is laid out in its own frame, (0, 0) being its north-east corner. */
(function () {
  "use strict";
  var A = 5 * Math.PI / 180, CA = Math.cos(A), SA = Math.sin(A), OX = 326, OY = 10580, MAROON = "#8f2a2e";
  function L(x, y) { return [OX + x * CA - y * SA, OY + x * SA + y * CA]; }
  function toL(x, y) { var dx = x - OX, dy = y - OY; return [dx * CA + dy * SA, -dx * SA + dy * CA]; }

  /* ---- things you bump into. ht: height; low things don't push the camera in; veh: stops vehicles only (doorways) */
  var solids = [], roofs = [];
  function solid(x, y, w, h, a, ht, more) {
    var s = { x: x, y: y, w: w, h: h, ca: Math.cos(a), sa: Math.sin(a), r: Math.max(w, h) / 2, ht: ht, thin: true }; for (var k in more || {}) s[k] = more[k];
    solids.push(s); return s;
  }
  function box(x0, y0, x1, y1, ht, more) { var c = L((x0 + x1) / 2, (y0 + y1) / 2); return solid(c[0], c[1], Math.abs(x1 - x0), Math.abs(y1 - y0), A, ht, more); }
  function wbox(x0, y0, x1, y1, ht, more) { return solid((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, 0, ht, more); }
  function run(a, b, t, ht, more) {                  // a wall from a to b (world), in pieces short enough for the grid
    var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(len / 30)), ang = Math.atan2(dy, dx);
    for (var i = 0; i < n; i++) { var f = (i + 0.5) / n; solid(a[0] + dx * f, a[1] + dy * f, len / n + t, t, ang, ht, more); }
  }
  // at the gate: guard cabin, open gate leaves, barrier post, the kerbed planting beds and the rails of the little bridge
  wbox(713.6, 10562.8, 717.6, 10564.4, 2.9); wbox(713.7, 10564.9, 718.2, 10565, 3); wbox(713.7, 10574.5, 718.2, 10574.6, 3); wbox(711, 10564.4, 711.4, 10564.8, 1.1);
  wbox(720.2, 10561, 722.4, 10563, 0.4); wbox(720.2, 10576.6, 722.4, 10578.6, 0.4); wbox(702.2, 10573.95, 711, 10575.2, 0.4); wbox(722.6, 10561.9, 727.2, 10562.3, 1.15); wbox(722.6, 10577.2, 727.2, 10577.6, 1.15);
  function roof(x0, y0, x1, y1, ht) { var c = L((x0 + x1) / 2, (y0 + y1) / 2); roofs.push({ x: c[0], y: c[1], w: x1 - x0, h: y1 - y0, ca: CA, sa: SA, ht: ht }); }

  /* ---- main building. Outer walls go round it; `doors` are [distance along the wall, width] */
  var W = -39, NW = -33, E = 1, SE = 18.6, H = 7.9, CEIL = 4.2, DOOR = 2.7;
  var outer = [
    { a: [W, 0], b: [E, 0], n: [0, -1], doors: [[22, 3.2]], portal: true },
    { a: [E, 0], b: [E, 60], n: [1, 0], doors: [[50, 5]], plain: [41, 60] },
    { a: [E, 60], b: [SE, 60], n: [0, -1], plain: [0, 3] },
    { a: [SE, 60], b: [SE, 128], n: [1, 0] },
    { a: [SE, 128], b: [-14.8, 128], n: [0, 1] },
    { a: [-14.8, 128], b: [-14.8, 119.5], n: [-1, 0], plain: [0, 9] },
    { a: [-14.8, 119.5], b: [W, 119.5], n: [0, 1], doors: [[2.2, 2.4]] },
    { a: [W, 119.5], b: [W, 44], n: [-1, 0], doors: [[45.5, 2.4], [68, 2.4]], slim: true },
    { a: [W, 44], b: [NW, 44], n: [0, -1], plain: [0, 6] },
    { a: [NW, 44], b: [NW, 12], n: [-1, 0] },
    { a: [NW, 12], b: [W, 12], n: [0, 1], plain: [0, 6] },
    { a: [W, 12], b: [W, 0], n: [-1, 0], slim: true }
  ];
  var inner = [
    { a: [-19, 0], b: [-19, 44], doors: [[6, 1.8], [20, 1.8], [36, 1.8]] }, { a: [-19, 60], b: [-19, 119.5], doors: [[14, 2.4], [44, 2.4]] },
    { a: [-15, 0], b: [-15, 44], doors: [[4, 1.8], [26, 1.8]] }, { a: [-15, 60], b: [-15, 119.5], doors: [[19, 2.4], [49, 2.4]] },
    { a: [NW, 12], b: [-19, 12] }, { a: [NW, 28], b: [-19, 28] }, { a: [NW, 44], b: [-19, 44] }, { a: [W, 60], b: [-19, 60] }, { a: [W, 98], b: [-19, 98] },
    { a: [-15, 22], b: [E, 22] }, { a: [-15, 44], b: [E, 44] }, { a: [-15, 60], b: [E, 60] }, { a: [-15, 98], b: [SE, 98] }
  ];
  // the solid stretches between doors
  function stretches(w) {
    var len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), out = [], at = 0;
    (w.doors || []).slice().sort(function (p, q) { return p[0] - q[0]; }).forEach(function (d) { out.push([at, d[0] - d[1] / 2]); at = d[0] + d[1] / 2; });
    out.push([at, len]); return out.filter(function (s) { return s[1] - s[0] > 0.02; });
  }
  function along(w, t, o) { var dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], len = Math.hypot(dx, dy), n = w.n || [0, 0]; return [w.a[0] + dx / len * t + n[0] * (o || 0), w.a[1] + dy / len * t + n[1] * (o || 0)]; }
  outer.forEach(function (w) {
    stretches(w).forEach(function (s) { var p = along(w, s[0], -0.15), q = along(w, s[1], -0.15); run(L(p[0], p[1]), L(q[0], q[1]), 0.3, H); });
    (w.doors || []).forEach(function (d) { var p = along(w, d[0] - d[1] / 2), q = along(w, d[0] + d[1] / 2); run(L(p[0], p[1]), L(q[0], q[1]), 0.6, H, { veh: true }); });
  });
  inner.forEach(function (w) { stretches(w).forEach(function (s) { var p = along(w, s[0]), q = along(w, s[1]); run(L(p[0], p[1]), L(q[0], q[1]), 0.2, CEIL); }); });
  var slabs = [[W, 0, E, 12], [NW, 12, E, 44], [W, 44, E, 60], [W, 60, SE, 98], [W, 98, -15, 119.5], [-15, 98, SE, 128]];
  slabs.forEach(function (r) { roof(r[0], r[1], r[2], r[3], H); });

  /* ---- entrance porch: four piers and a deep flat roof */
  var porch = { x0: 1.2, y0: 41.5, x1: 13, y1: 57.5, y: [5.6, 7.9], piers: [[1.4, 41.7, 3.2, 43.7], [1.4, 55.3, 3.2, 57.3], [10.6, 41.7, 12.8, 43.9], [10.6, 55.1, 12.8, 57.3]] };
  porch.piers.forEach(function (p) { box(p[0], p[1], p[2], p[3], 7); });
  roof(porch.x0, porch.y0, porch.x1, porch.y1, 7.9);

  /* ---- the other buildings (solid) */
  // the nine-floor block: a square ring of rooms round an open courtyard, a front entrance hall, stairs, two lifts and a roof terrace
  var FH = 3.5, TN = 9, TOP = FH * TN, PAR = TOP + 1.1, HEAD = TOP + 3.1;
  var tower = { x0: 1, y0: 148, x1: 46, y1: 194.5, floors: TN, fh: FH, top: TOP, par: PAR, head: HEAD, yard: [16, 166.5, 31, 176], foyer: [13, 138, 32, 148], stair: { x0: 5.8, x1: 13, y0: 163.5, y1: 169, from: 12.6, to: 8.2, mid: 166.25 }, lift: [10.2, 169.2, 13, 174],
    walls: [                                                   // outside and courtyard walls; `open` is the height of a ground floor doorway
      { a: [1, 148], b: [17, 148], n: [0, -1] }, { a: [17, 148], b: [30, 148], n: [0, -1], open: 3.4 }, { a: [30, 148], b: [46, 148], n: [0, -1] }, { a: [46, 148], b: [46, 194.5], n: [1, 0] }, { a: [46, 194.5], b: [1, 194.5], n: [0, 1] }, { a: [1, 194.5], b: [1, 148], n: [-1, 0] },
      { a: [16, 166.5], b: [22, 166.5], n: [0, 1], yard: true }, { a: [22, 166.5], b: [25, 166.5], n: [0, 1], yard: true, open: 3 }, { a: [25, 166.5], b: [31, 166.5], n: [0, 1], yard: true }, { a: [31, 166.5], b: [31, 176], n: [-1, 0], yard: true }, { a: [31, 176], b: [16, 176], n: [0, -1], yard: true }, { a: [16, 176], b: [16, 166.5], n: [1, 0], yard: true }],
    inner: [                                                   // the same on every floor
      { a: [15, 148], b: [15, 163.5], doors: [[10, 1.8]] }, { a: [1, 163.5], b: [15, 163.5] }, { a: [32, 148], b: [32, 163.5], doors: [[10, 1.8]] }, { a: [32, 163.5], b: [46, 163.5] }, { a: [34, 163.5], b: [34, 179], doors: [[7.5, 1.8]] },
      { a: [1, 179], b: [46, 179], doors: [[13.5, 1.8], [16.8, 1.8], [31.7, 1.8]] }, { a: [16, 179], b: [16, 194.5] }, { a: [31, 179], b: [31, 194.5] },
      { a: [13, 163.5], b: [13, 179], doors: [[2.75, 4.9], [6.85, 1.9], [9.1, 1.9], [13.2, 1.2]], core: true }, { a: [1, 174.2], b: [13, 174.2], core: true }, { a: [1, 169], b: [13, 169], core: true }, { a: [10.2, 169], b: [10.2, 174.2], core: true }, { a: [5.8, 163.5], b: [5.8, 169], core: true }] };
  var tw = { tw: true };
  tower.walls.forEach(function (w) { var p = along(w, 0, -0.15), q = along(w, Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), -0.15); run(L(p[0], p[1]), L(q[0], q[1]), 0.3, PAR, { tw: true, z0: w.open || 0 }); if (w.open && !w.yard) run(L(p[0], p[1]), L(q[0], q[1]), 0.6, 3.4, { tw: true, veh: true }); });
  tower.inner.forEach(function (w) { stretches(w).forEach(function (s) { var p = along(w, s[0]), q = along(w, s[1]); run(L(p[0], p[1]), L(q[0], q[1]), 0.2, w.core ? HEAD : TOP, tw); }); });
  run(L(1, 163.5), L(13, 163.5), 0.2, HEAD, { tw: true, z0: TOP });
  // between the flights, under the first one, a rail where the stairs end, between the lifts
  (function () { var q = tower.stair; box(q.to, q.mid - 0.15, 13, q.mid + 0.15, HEAD, tw); box(q.to, q.mid, 12.6, q.y1, 1.9, tw); box(12.3, q.y0, 12.9, q.mid, TOP + 1.1, { tw: true, z0: TOP }); box(10.2, 171.42, 13, 171.58, HEAD, tw); })();
  (function () { var f = tower.foyer; [[f[0], f[1], f[0] + 0.3, f[3]], [f[2] - 0.3, f[1], f[2], f[3]], [f[0], f[1], 19.5, f[1] + 0.3], [25.5, f[1], f[2], f[1] + 0.3]].forEach(function (b) { box(b[0], b[1], b[2], b[3], 7.2); }); box(19.5, f[1] - 0.2, 25.5, f[1] + 0.4, 3.4, { veh: true }); roof(f[0], f[1], f[2], f[3], 7.2); })();
  tower.decks = [[1, 148, 46, 163.5], [1, 163.5, 5.8, 169], [1, 169, 13, 179], [13, 163.5, 16, 179], [31, 163.5, 46, 179], [16, 163.5, 31, 166.5], [16, 176, 31, 179], [1, 179, 46, 194.5]];
  tower.decks.forEach(function (r) { roof(r[0], r[1], r[2], r[3], TOP); });
  function inTower(p) { return p[0] > 1 && p[0] < 46 && p[1] > 148 && p[1] < 194.5 && !(p[0] > 16 && p[0] < 31 && p[1] > 166.5 && p[1] < 176); }
  // the floor under someone whose feet are at height z
  function floorAt(x, y, z) {
    if (x < 300 || x > 365 || y < 10715 || y > 10785) return 0;
    var p = toL(x, y), q = tower.stair, k, h, f = 0; if (!inTower(p)) return 0;
    if (p[0] > q.x0 && p[0] < q.x1 && p[1] > q.y0 && p[1] < q.y1) {
      var t = Math.max(0, Math.min(1, (q.from - p[0]) / (q.from - q.to))) * FH / 2, down = p[1] > q.mid;
      for (k = 0; k < TN; k++) { h = k * FH + (down ? FH - t : t); if (h <= z + 0.5) f = h; }
      return f;
    }
    for (k = 1; k <= TN; k++) if (k * FH <= z + 0.5) f = k * FH;
    return f;
  }
  // doors you open and close: every room doorway except the main entrance, the stairs and the lifts
  var doors = [];
  function door(w, c, dw, h, z) {
    var m = along(w, c, w.n ? -0.15 : 0), p = L(m[0], m[1]), flat = Math.abs(w.b[1] - w.a[1]) < 0.01, a = A + (flat ? 0 : Math.PI / 2), s = solid(p[0], p[1], dw, 0.12, a, z + h, { door: true, tw: !!z || w.up, z0: z });
    doors.push({ x: p[0], y: p[1], a: a, w: dw, h: h, z: z, s: s, open: false, t: 0, dir: 1, hold: 0 });
  }
  inner.forEach(function (w) { (w.doors || []).forEach(function (d) { door(w, d[0], d[1], 2.5, 0); }); });
  outer.forEach(function (w) { (w.doors || []).forEach(function (d) { if (d[1] < 3) door(w, d[0], d[1], 2.7, 0); }); });
  for (var dk = 0; dk < TN; dk++) tower.inner.forEach(function (w) { w.up = true; (w.doors || []).forEach(function (d) { if (!w.core || d[1] < 1.5) door(w, d[0], d[1], 2.4, dk * FH); }); });
  function liftAt(x, y) { var p = toL(x, y), r = tower.lift; return p[0] > r[0] && p[0] < r[2] - 0.1 && p[1] > r[1] - 0.1 && p[1] < r[3] + 0.1; }
  var blocks = [
    { id: "admission", x0: 703.5, y0: 10578, x1: 715.5, y1: 10598, ht: 4.6 },
    { id: "arches", x0: 683, y0: 10606, x1: 703.5, y1: 10619.5, ht: 8 },
    { id: "bakery", x0: 715.6, y0: 10576.6, x1: 720.6, y1: 10581.6, ht: 3.3 },
    { id: "nescafe", x0: 361.5, y0: 10559, x1: 366.5, y1: 10563, ht: 3 },
    { id: "tuck", x0: 264.5, y0: 10652, x1: 269, y1: 10658, ht: 3 },
    { id: "shrine", x0: 709.5, y0: 10560, x1: 712, y1: 10562.4, ht: 4 },
    { id: "midas", x0: 784, y0: 10579, x1: 803, y1: 10612, ht: 13.5 },
    { id: "banquet", x0: 656, y0: 10734, x1: 673, y1: 10757, ht: 7.5 },
    { id: "pumpshop", x0: 797, y0: 10520, x1: 805, y1: 10546, ht: 4 }
  ];
  blocks.forEach(function (b) { wbox(b.x0, b.y0, b.x1, b.y1, b.ht, { thin: false }); });

  /* ---- boundary wall and gates */
  var wall = [
    [[719, 10563.4], [675, 10559], [669, 10559.6], [562, 10548.6], [513, 10545], [380, 10535.4], [353.5, 10537.6], [352, 10557], [349, 10559.5], [282, 10563.6], [248, 10565.4], [250, 10603], [252, 10617], [250, 10644], [243, 10723], [297, 10726], [308.4, 10726.8]],
    [[297, 10726], [294, 10744], [305, 10745], [303, 10773], [309, 10774]], [[355, 10778], [452, 10789], [466, 10742], [359, 10732], [364, 10705], [364, 10637], [369, 10593], [368.6, 10568], [369.5, 10546.6], [446, 10551], [539, 10558.6], [673, 10571.5], [675, 10621], [719, 10624], [720.6, 10581.6]],
    [[313.2, 10727], [314.4, 10727]]
  ];
  wall.forEach(function (l) { for (var i = 1; i < l.length; i++) run(l[i - 1], l[i], 0.25, 2.1); });
  var gate = { x: 719, y0: 10564, y1: 10575.4 };       // the red main gate across the drive
  wbox(718.3, 10563.2, 719.7, 10564.8, 6); wbox(718.3, 10574.8, 719.7, 10576.4, 6);
  [[313.5, 10578.5]].forEach(function () {});

  /* ---- grounds */
  var flag = [338, 10629]; solid(flag[0], flag[1], 0.5, 0.5, 0, 3);
  var sign = L(8.6, 19); solid(sign[0], sign[1], 0.7, 8.4, A, 1.9);        // "I love GEHU", facing the lawn and the drive
  var courts = { basket: [[259, 10583], [278, 10584], [276, 10615.5], [257, 10614]], volley: [[259.5, 10567.5], [276.5, 10568.5], [276, 10580.5], [258.6, 10579.5]], cricket: [[258, 10618.5], [272.5, 10619], [270.5, 10641.5], [256.5, 10640.5]] };
  [[268.5, 10584.4], [266.4, 10613.9]].forEach(function (p) { solid(p[0], p[1], 0.4, 0.4, 0, 3); });
  var drive = [[702, 10567], [685, 10566], [562, 10553], [380, 10540], [358, 10542], [356, 10563], [347, 10621], [345, 10639], [338, 10711]];
  var trees = [], hedges = [], lamps = [], benches = [], pots = [], kerbs = [];
  function T(x, y, r, k) { trees.push({ x: x, y: y, r: r, k: k || "mango" }); }
  function Tl(x, y, r, k) { var p = L(x, y); T(p[0], p[1], r, k); }
  // the avenue from the gate: trees and kerbs on both sides, lamps on one
  (function () {
    var pts = drive.slice(0, 4), k = 0;
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
      for (var t = 4; t < len - 3; t += 8.5, k++) {
        var x = a[0] + ux * t, y = a[1] + uy * t; if (x > 690) continue;
        T(x + uy * 4.2, y - ux * 4.2, 2.1 + (k * 7 % 5) * 0.14, k % 4 === 3 ? "slim" : "mango"); T(x - uy * 3.9, y + ux * 3.9, 2.2 + (k * 3 % 5) * 0.14, k % 5 === 2 ? "slim" : "mango");
        if (k % 4 === 1) lamps.push([x - uy * 3.6 + ux * 4, y + ux * 3.6 + uy * 4, Math.atan2(-ux, uy)]);
      }
    }
  })();
  kerbs.push([[683, 10562.9], [562.2, 10550.1], [380, 10537.1], [355.2, 10539.3], [353.2, 10560]], [[684, 10569.1], [561.6, 10556], [380, 10543], [366, 10544.2]]);
  var front = [[334.6, 10568], [349.6, 10568], [349.6, 10572], [342.4, 10614.6], [336.8, 10616.4], [333.6, 10613.6]];            // the lawn with the sign on it
  kerbs.push(front.concat([front[0]]));
  var isle = [[13.8, 43.6], [18.6, 43.6], [19.4, 49], [18.6, 54.4], [13.8, 54.4]].map(function (p) { return L(p[0], p[1]); }); kerbs.push(isle.concat([isle[0]]));      // the flag island
  var east = [[359, 10599], [366, 10600], [361.6, 10638], [361.6, 10703], [346, 10701.6], [351.6, 10640]]; kerbs.push(east.concat([east[0]]));
  var north = [[287.5, 10571], [306, 10570], [304.8, 10577], [288, 10576.5]], north2 = [[313.6, 10569.6], [330, 10569], [329.4, 10577.6], [312.8, 10577]]; kerbs.push(north.concat([north[0]]), north2.concat([north2[0]]));
  [[isle[0], isle[1]], [isle[3], isle[4]], [isle[4], isle[0]], [[335.4, 10569.6], [348.6, 10569.6]], [[334.8, 10580], [334.2, 10611]], [north[0], north[1]], [north2[0], north2[1]], [[361.4, 10642], [361.4, 10700]]].forEach(function (h) { hedges.push(h); });
  [14.4, 16.4, 18.6, 20.8, 23].forEach(function (y, i) { Tl(7, y, 1.5 + i % 2 * 0.25, "bush"); });        // shrubs behind the sign
  for (var or = 0; or < 4; or++) for (var oc = 0; oc < 13; oc++) T(376 + oc * 6.2 + or % 2 * 2, 10668 + or * 13 + (oc * 7 % 3), 2.7 + (oc * 5 + or) % 4 * 0.15, "mango");       // the orchard east of the wall
  Tl(13, 5, 2.4, "norfolk"); Tl(10.6, 26.6, 2.7, "norfolk"); Tl(17.5, 52.4, 1.3, "norfolk"); Tl(16, 45.4, 1.2, "bush"); Tl(17.6, 50.2, 1, "bush"); Tl(14.8, 53, 1.2, "champa"); Tl(13.6, 32, 1.9, "champa"); Tl(19, 12, 2, "mango"); Tl(10, 9, 1, "ball"); Tl(17, 20, 0.9, "ball"); Tl(15.6, 27, 1, "ball"); Tl(18, 4, 1.1, "ball"); Tl(12, 34.4, 0.9, "ball");
  [[2.6, 13], [2.6, 17], [2.6, 21], [2.6, 25], [2.6, 29]].forEach(function (p) { Tl(p[0], p[1], 1, "palm"); });
  [[358, 10612, 2.4], [355, 10640, 2.6], [358, 10664, 2.2], [353, 10682, 2.8], [358, 10694, 2.2]].forEach(function (t) { T(t[0], t[1], t[2], "mango"); });
  [[290, 10573], [302, 10572.5], [317, 10572], [326, 10572]].forEach(function (t, i) { T(t[0], t[1], 1.1, i % 2 ? "ball" : "champa"); });
  [[253, 10650], [251, 10668], [250, 10684], [248.5, 10700], [247.6, 10714], [262, 10716], [280, 10718]].forEach(function (t, i) { T(t[0], t[1], 3 + i % 3 * 0.4, i % 3 === 1 ? "slim" : "mango"); });
  [[679, 10580], [679, 10592], [680, 10602], [686.6, 10586], [710, 10606], [713, 10616], [707, 10622]].forEach(function (t, i) { T(t[0], t[1], i === 6 ? 2 : 3.4, i % 3 === 1 ? "slim" : "mango"); });
  [[385, 10745], [410, 10749], [436, 10752], [455, 10755], [372, 10772], [400, 10777], [430, 10780], [448, 10782]].forEach(function (t, i) { T(t[0], t[1], 3, i % 2 ? "slim" : "mango"); });
  [[6.75, 8], [6.75, 30], [20.65, 74], [20.65, 96], [20.65, 112]].forEach(function (p) { var q = L(p[0], p[1]); lamps.push([q[0], q[1], A]); });
  lamps.push([330.5, 10561.3, 1.57], [288, 10563.8, 1.57], [349.2, 10581.8, 0]);
  benches.push([356.5, 10620, 3.14], [354.5, 10652, 3.14], [352, 10690, 3.14], [343, 10577, 2.9], [340, 10604, 2.9]);
  benches.forEach(function (b) { solid(b[0], b[1], 0.7, 1.8, b[2], 0.9); });
  trees.forEach(function (t) { if (t.k === "mango" || t.k === "slim" || t.k === "norfolk") solid(t.x, t.y, 0.45, 0.45, 0, 1.9); });        // trunks
  for (var pi = 0; pi < 7; pi++) { pots.push(L(-21.4 - (pi % 2) * 0.6, -1.6 - pi * 1.3), L(-12.6 + (pi % 2) * 0.6, -1.6 - pi * 1.3)); }
  for (pi = 0; pi < 13; pi++) pots.push([690.3, 10575.6 + pi * 2], [700.9, 10575.6 + pi * 2]);              // both sides of the path to the Admission Office
  wbox(689, 10573.2, 690, 10574.2, 3); wbox(700.6, 10573.2, 701.6, 10574.2, 3);

  /* ---- inside: plain boxes, [x0, y0, x1, y1, bottom, top, colour]. `solidRow` makes a piece you can't walk through */
  var furn = [], sitters = [], panels = [], signs = [];
  function F(x0, y0, x1, y1, z0, z1, col, tag) { furn.push(tag ? [x0, y0, x1, y1, z0, z1, col, tag] : [x0, y0, x1, y1, z0, z1, col]); }
  var base = null;                                                        // height of the block's floor being furnished
  function S(x0, y0, x1, y1, ht) { if (base === null) box(x0, y0, x1, y1, ht); else box(x0, y0, x1, y1, base + ht, { tw: true, z0: base }); }
  function chair(x, y, d, col) {                              // seat corner, and which side the back is on: 0 west, 1 east, 2 north, 3 south
    var w = 0.45, q = 0.04, P = "part"; furn.push([x, y, x + w, y + w, 0.42, 0.48, col, "shape", x, y, d]);      // drawn as a shaped chair, or on phones as these boxes
    F(x, y, x + w, y + w, 0.42, 0.48, col, P); F(x + 0.2, y + 0.2, x + 0.25, y + 0.25, 0.05, 0.42, "#6d7278", P); F(x + 0.06, y + 0.2, x + 0.39, y + 0.25, 0.02, 0.06, "#6d7278", P); F(x + 0.2, y + 0.06, x + 0.25, y + 0.39, 0.02, 0.06, "#6d7278", P);
    if (d < 2) F(d ? x + w - q : x, y, d ? x + w : x + q, y + w, 0.48, 0.95, col, P); else F(x, d > 2 ? y + w - q : y, x + w, d > 2 ? y + w : y + q, 0.48, 0.95, col, P);
  }
  var fans = [];                                                          // ceiling fans: [x, y, height of the blades]
  function fan(x, y) { fans.push([x, y, base === null ? 3.35 : base + 2.74]); }
  function fans4(a, b, c, d) { [0.3, 0.74].forEach(function (u) { [0.32, 0.76].forEach(function (v) { fan(a + (c - a) * u, b + (d - b) * v); }); }); }
  function projector(x, y) { var t = base === null ? CEIL : 3.3; F(x - 0.2, y - 0.16, x + 0.2, y + 0.16, t - 0.55, t - 0.42, "#e9eaec"); F(x - 0.03, y - 0.2, x + 0.05, y - 0.15, t - 0.52, t - 0.45, "#2b3a55"); F(x - 0.02, y - 0.02, x + 0.02, y + 0.02, t - 0.42, t, "#8f959c"); }
  function sit(x, y, a, look) { sitters.push([x, y, a, look]); }
  function theatre(y0) {                                                      // red benches, white desk fronts, striped walls: as in the photo
    F(-9.6, y0 + 0.12, -3.4, y0 + 0.2, 1.1, 3.3, "#f7f8f6"); F(-9.75, y0 + 0.1, -3.25, y0 + 0.16, 1, 3.4, "#23262b"); F(-5, y0 + 2.1, -3.2, y0 + 2.8, 0, 1, "#8a5a36"); S(-5, y0 + 2.1, -3.2, y0 + 2.8, 1);
    for (var r = 0; r < 9; r++) {
      var y = y0 + 5.6 + r * 1.7;
      [[-12.4, -7.8], [-6.2, -1.2]].forEach(function (b, q) {
        F(b[0], y, b[1], y + 0.38, 0.7, 0.76, "#efeeea"); F(b[0], y - 0.02, b[1], y + 0.04, 0.12, 0.74, "#f3f2ee"); F(b[0], y + 0.62, b[1], y + 1, 0.42, 0.48, "#83393a"); F(b[0], y + 0.98, b[1], y + 1.04, 0.5, 0.95, "#83393a");
        S(b[0], y, b[1], y + 1.04, 0.95);
        for (var s = 0; s < 4; s++) if ((r * 5 + s * 3 + q * 2 + (y0 > 5 ? 1 : 0)) % 4 === 0) sit(b[0] + 0.7 + s * 1.15, y + 0.78, -Math.PI / 2, (r * 3 + s + q) % 6);
      });
    }
    var C = ["#a5313b", "#4a6fa0", "#8b9099", "#a5313b", "#6f87a8", "#8b9099"];
    for (var i = 0; i < 20; i++) for (var j = 0; j < 4; j++) { var c = C[(i * 3 + j * 5) % 6], z = 2.75 + j * 0.32; if (i * 1.05 < 20.6) { F(0.6, y0 + 0.6 + i * 1.05, 0.68, y0 + 1.63 + i * 1.05, z, z + 0.3, c); F(-14.88, y0 + 0.6 + i * 1.05, -14.8, y0 + 1.63 + i * 1.05, z, z + 0.3, C[(i * 5 + j) % 6]); } }
  }
  theatre(0.1); theatre(22.2);
  [4, 11, 18, 26, 33, 40].forEach(function (y) { fan(-11.5, y); fan(-3.4, y); }); [17, 24, 33, 40].forEach(function (y) { fan(-29, y); fan(-23, y); }); [5].forEach(function (y) { fan(-34, y); fan(-25, y); }); projector(-6.5, 5); projector(-6.5, 27); chair(-4.4, 1.3, 2, "#1d2024"); chair(-4.4, 23.4, 2, "#1d2024");
  [66, 75, 84, 93].forEach(function (y) { fan(-9.6, y); fan(-2.4, y); fan(10, y); }); [103, 112, 121].forEach(function (y) { fan(-9, y); fan(0, y); fan(10, y); }); [49, 56].forEach(function (y) { fan(-28, y); fan(-8, y); });
  function pcs(x0, x1, y, n) {                                            // a white bench with blue dividers, black monitors and chairs, as in the lab photo
    var st = (x1 - x0) / n; F(x0, y, x1, y + 0.75, 0.7, 0.75, "#f1f2f3"); F(x0, y + 0.06, x1, y + 0.1, 0.12, 0.7, "#b9bec6"); F(x0, y - 0.03, x1, y + 0.02, 0.62, 1.14, "#5fc4d6"); S(x0, y, x1, y + 0.75, 1.2);
    for (var s = 0; s < n; s++) { var x = x0 + (s + 0.5) * st - 0.28; F(x, y + 0.14, x + 0.56, y + 0.18, 0.86, 1.2, "#15181d"); F(x + 0.03, y + 0.181, x + 0.53, y + 0.186, 0.89, 1.17, s % 3 ? "#3f78b8" : "#d9e6ee"); F(x + 0.08, y + 0.4, x + 0.48, y + 0.54, 0.75, 0.77, "#2a2d33"); chair(x + 0.06, y + 1.05, 3, "#1d2024"); if ((Math.round(y * 2) + s) % 4 === 0) sit(x + 0.28, y + 1.26, -Math.PI / 2, (Math.round(y) + s) % 6); }
  }
  function pcLab(y0, n) { for (var r = 0; r < n; r++) pcs(-31.6, -21.8, y0 + 2 + r * 2.7, 7); }
  pcLab(12.2, 5); pcLab(28.2, 5);
  for (var r = 0; r < 3; r++) { var by = 2 + r * 3.3; F(-37.6, by, -21.6, by + 1.1, 0, 0.9, "#7d5a3c"); F(-37.7, by - 0.05, -21.5, by + 1.15, 0.9, 0.95, "#3a3d42"); S(-37.6, by, -21.6, by + 1.1, 1.2); for (var q = 0; q < 8; q++) F(-36.8 + q * 2, by + 0.35, -36.4 + q * 2, by + 0.7, 0.95, 1.2 + (q % 3) * 0.1, ["#c9a24b", "#4a6fa0", "#a5313b", "#d8dadd"][(q + r) % 4]); }      // physics benches
  // library: shelves to the east, reading tables to the west
  var BOOK = ["#7B2230", "#2c5d9e", "#3c7a5a", "#d0a045", "#6a4a8f", "#e9e6dd", "#b5483c", "#33404f"];
  for (r = 0; r < 11; r++) {
    var sy = 63.4 + r * 3; F(3.6, sy, 16.8, sy + 0.6, 0, 0.12, "#6b4a30"); F(3.6, sy + 0.27, 16.8, sy + 0.33, 0, 2.25, "#6b4a30"); S(3.6, sy, 16.8, sy + 0.6, 2.3);
    for (var sh = 0; sh < 4; sh++) { F(3.6, sy, 16.8, sy + 0.6, 0.12 + sh * 0.53, 0.15 + sh * 0.53, "#7d5a3c"); for (q = 0; q < 22; q++) if ((q * 7 + r * 3 + sh * 5) % 9) F(3.7 + q * 0.59, sy + 0.04, 4.24 + q * 0.59, sy + 0.56, 0.15 + sh * 0.53, 0.5 + sh * 0.53 + (q % 3) * 0.04, BOOK[(q * 3 + r + sh * 2) % 8], "book"); }
    F(3.6, sy, 16.8, sy + 0.6, 2.2, 2.26, "#6b4a30");
  }
  for (r = 0; r < 6; r++) [[-12.2, -7.4], [-5, -0.2]].forEach(function (t, k) {
    var y = 64 + r * 5.6; F(t[0], y, t[1], y + 1.4, 0.7, 0.76, "#a87a4a"); F(t[0] + 0.2, y + 0.2, t[0] + 0.3, y + 1.2, 0, 0.7, "#6b4a30"); F(t[1] - 0.3, y + 0.2, t[1] - 0.2, y + 1.2, 0, 0.7, "#6b4a30"); S(t[0], y, t[1], y + 1.4, 0.8);
    for (var s = 0; s < 4; s++) { var x = t[0] + 0.4 + s * 1.1; chair(x, y - 0.75, 2, "#7B2230"); chair(x, y + 1.7, 3, "#7B2230"); if ((r + s * 2 + k) % 4 === 0) { sit(x + 0.22, y - 0.5, Math.PI / 2, (r + s) % 6); F(x + 0.05, y + 0.15, x + 0.4, y + 0.4, 0.76, 0.79, "#f5f2ea"); } if ((r * 3 + s + k) % 5 === 1) sit(x + 0.22, y + 1.92, -Math.PI / 2, (r + s + 3) % 6); }
  });
  F(-14, 95, -8, 95.8, 0, 1.05, "#7B2230"); S(-14, 95, -8, 95.8, 1.1);
  // open auditorium: rows facing a stage under the red roof
  function rows(x0, x1, y0, n, gap) { for (var r = 0; r < n; r++) { var y = y0 + r * gap; F(x0, y, x1, y + 0.5, 0.4, 0.48, "#7B2230"); F(x0, y - 0.06, x1, y, 0.48, 1, "#7B2230"); for (var x = x0; x <= x1 + 0.01; x += (x1 - x0) / 10) F(x - 0.03, y, x + 0.03, y + 0.46, 0, 0.62, "#3a3d42"); S(x0, y - 0.06, x1, y + 0.5, 1); for (var s = 0; s < 8; s++) if ((r * 3 + s * 2) % 5 === 0) sit(x0 + 0.4 + s * (x1 - x0) / 8.4, y + 0.26, Math.PI / 2, (r + s) % 6); } }
  rows(-36.6, -29.8, 62, 6, 1.7); rows(-28.2, -21.4, 62, 6, 1.7); rows(-36.6, -29.8, 76.4, 6, 1.7); rows(-28.2, -21.4, 76.4, 6, 1.7);
  F(-37.6, 90.4, -20.4, 97.8, 0, 0.8, "#6b4a30"); S(-37.6, 90.4, -20.4, 97.8, 0.8); F(-34, 97.7, -24, 97.78, 1.5, 3.9, "#f7f8f6"); F(-38.6, 97.6, -34.2, 97.8, 0.8, 4.1, "#7B2230"); F(-23.8, 97.6, -19.4, 97.8, 0.8, 4.1, "#7B2230"); F(-23, 91.4, -22.2, 92.1, 0.8, 1.95, "#8a5a36");
  // mechanical lab: lathes, and vices on benches
  for (r = 0; r < 3; r++) for (q = 0; q < 4; q++) {
    var tx = -37 + q * 4.3, ty = 101.6 + r * 5.2, mc = ["#3c6a5a", "#4a6fa0", "#3c6a5a"][r]; if (q === 3) continue;
    if (r < 2) { F(tx, ty, tx + 2.6, ty + 0.8, 0, 0.75, mc); F(tx, ty + 0.05, tx + 0.7, ty + 0.75, 0.75, 1.35, mc); F(tx + 0.7, ty + 0.3, tx + 2, ty + 0.5, 1, 1.12, "#b4b8be"); F(tx + 2, ty + 0.15, tx + 2.5, ty + 0.65, 0.75, 1.25, mc); F(tx + 1.1, ty + 0.1, tx + 1.5, ty + 0.75, 0.75, 1.02, "#33363b"); S(tx, ty, tx + 2.6, ty + 0.8, 1.35); }
    else { F(tx, ty, tx + 2.8, ty + 1, 0.82, 0.9, "#7d5a3c"); F(tx + 0.1, ty + 0.1, tx + 0.2, ty + 0.9, 0, 0.82, "#4b4d50"); F(tx + 2.6, ty + 0.1, tx + 2.7, ty + 0.9, 0, 0.82, "#4b4d50"); F(tx + 0.3, ty + 0.1, tx + 0.6, ty + 0.4, 0.9, 1.15, "#2c5d9e"); F(tx + 1.9, ty + 0.1, tx + 2.2, ty + 0.4, 0.9, 1.15, "#2c5d9e"); S(tx, ty, tx + 2.8, ty + 1, 1); }
  }
  // canteen: counter, menu boards and tables under two red roofs
  F(17, 101, 17.8, 125, 0, 1.05, "#83393a"); F(16.9, 100.9, 17.9, 125.1, 1.05, 1.1, "#e9e6dd"); S(17, 101, 17.8, 125, 1.1); F(18.12, 102, 18.2, 124, 2.2, 3.4, "#2a1d16");
  for (q = 0; q < 8; q++) { F(18.08, 102.4 + q * 2.7, 18.12, 104.6 + q * 2.7, 2.35, 3.25, ["#e1a10f", "#f3ecd8", "#c0392b"][q % 3]); F(17.1, 102.6 + q * 2.7, 17.6, 103.6 + q * 2.7, 1.1, 1.13, "#c9ccd2"); }
  box(17.95, 102, 18.4, 124, 3.45, { tw: true, z0: 2.2, thin: false });                                    // the menu boards: keeps the camera from going behind them
  function table4(tx, ty, n) { F(tx, ty, tx + 1.3, ty + 1.3, 0.7, 0.75, "#f0eee8"); F(tx + 0.6, ty + 0.6, tx + 0.7, ty + 0.7, 0, 0.7, "#4b4d50"); S(tx, ty, tx + 1.3, ty + 1.3, 0.8); [[-0.65, 0.45], [1.5, 0.45], [0.45, -0.65], [0.45, 1.5]].forEach(function (c, i) { chair(tx + c[0], ty + c[1], i, i % 2 ? "#c0392b" : "#33363b"); if ((n + i * 2) % 5 === 0) { sit(tx + c[0] + 0.21, ty + c[1] + 0.21, [0, Math.PI, Math.PI / 2, -Math.PI / 2][i], (n + i) % 6); F(tx + 0.5, ty + 0.5, tx + 0.6, ty + 0.6, 0.75, 0.88, "#f5f2ea"); } }); }
  for (r = 0; r < 5; r++) for (q = 0; q < 6; q++) table4(-10.4 + q * 4.2, 100.4 + r * 5.2, r * 3 + q);
  // reception
  F(-12.6, 56.2, -5.4, 57, 0, 1.1, "#7B2230"); for (q = 0; q < 12; q++) F(-12.5 + q * 0.6, 56.17, -12.06 + q * 0.6, 56.2, 0.12, 1.02, "#8a5a36"); F(-11.4, 56.4, -10.84, 56.44, 1.27, 1.6, "#15181d"); F(-7.4, 56.4, -6.84, 56.44, 1.27, 1.6, "#15181d"); F(-9.4, 56.3, -8.9, 56.6, 1.16, 1.2, "#f5f2ea"); F(-12.7, 56.05, -5.3, 57.1, 1.1, 1.16, "#efe9dc"); S(-12.6, 56.2, -5.4, 57, 1.15);
  [[-2.6, 45.2], [-6.4, 45.2], [-28, 45.2], [-32, 45.2], [-28, 58], [-32, 58]].forEach(function (p) { F(p[0], p[1], p[0] + 2.6, p[1] + 0.9, 0, 0.45, "#33404f"); F(p[0], p[1] < 50 ? p[1] - 0.2 : p[1] + 0.9, p[0] + 2.6, p[1] < 50 ? p[1] : p[1] + 1.1, 0, 0.95, "#33404f"); S(p[0], p[1] - 0.2, p[0] + 2.6, p[1] + 1.1, 0.95); });
  [[-18.9, 8], [-18.9, 24], [-18.9, 68], [-18.9, 92]].forEach(function (p) { F(p[0], p[1], p[0] + 0.06, p[1] + 3, 1.2, 2.5, "#b98a55"); for (var i = 0; i < 6; i++) F(p[0] + 0.06, p[1] + 0.15 + (i % 3) * 0.95, p[0] + 0.07, p[1] + 0.85 + (i % 3) * 0.95, i < 3 ? 1.3 : 1.9, i < 3 ? 1.8 : 2.4, ["#f5f2ea", "#f7d774", "#cfe3f2"][i % 3]); });        // notice boards

  // square pillars hold up the wide rooms
  [[1.4, 69], [1.4, 80], [1.4, 91], [-29.3, 73.2], [4.2, 108.2], [4.2, 118.6], [-22.5, 47.8], [-30.5, 47.8], [-22.5, 56.2], [-30.5, 56.2]].forEach(function (p) { F(p[0], p[1], p[0] + 0.6, p[1] + 0.6, 0, CEIL, "#f5f1e8"); F(p[0] - 0.03, p[1] - 0.03, p[0] + 0.63, p[1] + 0.63, 0, 0.9, "#7B2230"); S(p[0], p[1], p[0] + 0.6, p[1] + 0.6, CEIL); });
  // name boards: [text, x, y (own frame), facing angle (own frame), width, height above the floor]
  function nameDoor(t, x, y, a) { signs.push([t, x, y, a, 2.6, 3.05]); }
  nameDoor("Physics Lab", -18.88, 6, 0); nameDoor("Computer Lab 1", -18.88, 20, 0); nameDoor("Computer Lab 2", -18.88, 36, 0); nameDoor("Open Auditorium", -18.88, 74, 0); nameDoor("Mechanical Lab", -18.88, 104, 0);
  nameDoor("Lecture Theatre 1", -15.12, 4, Math.PI); nameDoor("Lecture Theatre 2", -15.12, 26, Math.PI); nameDoor("Library", -15.12, 79, Math.PI); nameDoor("Canteen", -15.12, 109, Math.PI);

  /* ---- inside the nine-floor block: each floor's rooms, by kind */
  var RECT = { nw: [1, 148, 15, 163.5], ne: [32, 148, 46, 163.5], e: [34, 163.5, 46, 179], se: [31, 179, 46, 194.5], s: [16, 179, 31, 194.5], sw: [1, 179, 16, 194.5] };
  var DOORS = { nw: [15.12, 158, 0], ne: [31.88, 158, Math.PI], e: [33.88, 171, Math.PI], se: [32.7, 178.88, -Math.PI / 2], s: [17.8, 178.88, -Math.PI / 2], sw: [14.5, 178.88, -Math.PI / 2] };
  var main = { furn: furn, sitters: sitters, signs: signs, fans: fans }, r2, c2;
  function shelf(x0, x1, y) { F(x0, y, x1, y + 0.5, 0, 0.12, "#6b4a30"); F(x0, y + 0.45, x1, y + 0.5, 0, 2.25, "#6b4a30"); S(x0, y, x1, y + 0.5, 2.3); for (var h = 0; h < 4; h++) { F(x0, y, x1, y + 0.5, 0.12 + h * 0.53, 0.15 + h * 0.53, "#7d5a3c"); for (var i = 0; x0 + i * 0.5 < x1 - 0.5; i++) if ((i * 7 + h * 5) % 9) F(x0 + 0.04 + i * 0.5, y + 0.05, x0 + 0.5 + i * 0.5, y + 0.42, 0.15 + h * 0.53, 0.5 + h * 0.53 + (i % 3) * 0.04, BOOK[(i * 3 + h * 2) % 8], "book"); } }
  var KIND = {
    class: function (a, b, c, d, n) {
      var m = (a + c) / 2 + (b > 178 && a < 5 ? -1 : 1.5); F(m - 2.6, b + 0.27, m + 2.6, b + 0.34, 0.95, 2.5, "#f7f8f6"); F(m - 2.7, b + 0.24, m + 2.7, b + 0.29, 0.88, 2.57, "#23262b"); F(m - 4.2, b + 1.4, m - 3.1, b + 2, 0, 1, "#8a5a36"); S(m - 4.2, b + 1.4, m - 3.1, b + 2, 1); chair(m - 3.9, b + 0.75, 2, "#1d2024"); projector(m, b + 3.4); fans4(a, b, c, d); F(m + 3, b + 0.27, m + 4, b + 0.31, 1.2, 2.2, "#3f6f5c"); F(m + 3.12, b + 0.31, m + 3.45, b + 0.315, 1.65, 2.08, "#f5f2ea"); F(m + 3.55, b + 0.31, m + 3.9, b + 0.315, 1.4, 1.95, "#f0e3a8");
      for (r2 = 0; r2 < 6; r2++) for (c2 = 0; c2 < 2; c2++) { var y = b + 4.2 + r2 * 1.75, x = a + 2.4 + c2 * (c - a - 3.6) / 2, w = (c - a - 3.6) / 2 - 1.3; F(x, y, x + w, y + 0.42, 0.7, 0.75, "#d8c9ad"); F(x, y, x + w, y + 0.04, 0.15, 0.7, "#c4b391"); F(x, y + 0.68, x + w, y + 1.02, 0.4, 0.46, "#83393a"); F(x, y + 1.02, x + w, y + 1.07, 0.46, 0.9, "#83393a"); S(x, y, x + w, y + 1.07, 0.9); for (var i = 0; i < 4; i++) if ((r2 * 3 + i * 2 + c2 + n) % 5 === 0) sit(x + 0.5 + i * (w - 1) / 3, y + 0.82, -Math.PI / 2, (r2 + i + n) % 6); }
    },
    pc: function (a, b, c, d) { fans4(a, b, c, d); projector((a + c) / 2, b + 2.2); for (r2 = 0; r2 < 4; r2++) { pcs(a + 2.4, a + (c - a) / 2 - 0.3, b + 3 + r2 * 2.8, 3); pcs(a + (c - a) / 2 + 1, c - 1.4, b + 3 + r2 * 2.8, 3); } },
    lab: function (a, b, c, d, n) { fans4(a, b, c, d); for (r2 = 0; r2 < 4; r2++) { var y = b + 3.2 + r2 * 2.9, x0 = a + 2.6, x1 = c - 1.4; F(x0, y, x1, y + 1.1, 0.82, 0.9, "#3a3d42"); F(x0 + 0.1, y + 0.1, x1 - 0.1, y + 1, 0, 0.82, "#e4ded2"); S(x0, y, x1, y + 1.1, 1.3); for (var i = 0; i < 5; i++) { var x = x0 + 0.5 + i * (x1 - x0 - 1) / 5; F(x, y + 0.15, x + 0.6, y + 0.5, 0.9, 1.25, "#c9ccd2"); F(x + 0.05, y + 0.5, x + 0.35, y + 0.51, 0.98, 1.2, "#2f8f5a"); F(x + 0.8, y + 0.4, x + 1.05, y + 0.8, 0.9, 0.96, ["#c0392b", "#2c5d9e", "#e1a10f"][(i + r2) % 3]); if ((i + r2 + n) % 3 === 0) { F(x, y + 1.3, x + 0.36, y + 1.66, 0.42, 0.48, "#33363b"); F(x + 0.15, y + 1.45, x + 0.2, y + 1.5, 0, 0.42, "#6d7278"); sit(x + 0.18, y + 1.48, -Math.PI / 2, (i + r2) % 6); } } } },
    office: function (a, b, c, d, n) { fans4(a, b, c, d); for (r2 = 0; r2 < 3; r2++) for (c2 = 0; c2 < 3; c2++) { var x = a + 2.6 + c2 * (c - a - 3.4) / 3, y = b + 3.4 + r2 * 3.6; F(x, y, x + 1.8, y + 0.85, 0.7, 0.76, "#a87a4a"); F(x + 0.05, y + 0.05, x + 1.75, y + 0.1, 0.1, 0.7, "#8a5f38"); S(x, y, x + 1.8, y + 0.85, 1.2); F(x + 0.6, y + 0.2, x + 1.2, y + 0.24, 0.84, 1.2, "#15181d"); F(x + 1.4, y + 0.25, x + 1.65, y + 0.55, 0.76, 0.84, "#f5f2ea"); chair(x + 0.65, y + 1.05, 3, "#1d2024"); chair(x + 0.65, y - 0.75, 2, "#33404f"); if ((r2 * 2 + c2 + n) % 3 !== 1) sit(x + 0.87, y + 1.26, -Math.PI / 2, (r2 + c2 + n) % 6); } for (c2 = 0; c2 < 5; c2++) F(a + 2.6 + c2 * 1.5, d - 0.9, a + 3.9 + c2 * 1.5, d - 0.4, 0, 1.9, "#b9bec6"); S(a + 2.6, d - 0.9, a + 9.9, d - 0.4, 1.9); },
    read: function (a, b, c, d, n) { fans4(a, b, c, d); for (r2 = 0; r2 < 4; r2++) { var y = b + 3 + r2 * 2.9; F(a + 2.6, y, c - 1.5, y + 1.2, 0.7, 0.76, "#a87a4a"); F(a + 2.8, y + 0.2, a + 2.9, y + 1, 0, 0.7, "#6b4a30"); F(c - 1.8, y + 0.2, c - 1.7, y + 1, 0, 0.7, "#6b4a30"); S(a + 2.6, y, c - 1.5, y + 1.2, 0.8); for (var i = 0; i < 6; i++) { var x = a + 3 + i * (c - a - 5) / 6; chair(x, y - 0.6, 2, "#7B2230"); chair(x, y + 1.35, 3, "#7B2230"); if ((i + r2 * 2 + n) % 4 === 0) { sit(x + 0.22, y - 0.36, Math.PI / 2, (i + r2) % 6); F(x + 0.05, y + 0.2, x + 0.4, y + 0.45, 0.76, 0.79, "#f5f2ea"); } } } shelf(a + 1.4, c - 1.2, d - 1); },
    lounge: function (a, b, c, d, n) { for (r2 = 0; r2 < 3; r2++) for (c2 = 0; c2 < 2; c2++) { var x = a + 2.8 + c2 * 5.6, y = b + 3.2 + r2 * 4; F(x, y, x + 2.4, y + 0.8, 0.1, 0.45, "#3c7a8a"); F(x, y - 0.2, x + 2.4, y, 0.1, 0.95, "#3c7a8a"); S(x, y - 0.2, x + 2.4, y + 0.8, 0.95); F(x + 0.5, y + 1.3, x + 1.9, y + 2, 0.36, 0.42, "#a87a4a"); F(x + 0.6, y + 1.4, x + 1.8, y + 1.9, 0, 0.36, "#8a5f38"); S(x + 0.5, y + 1.3, x + 1.9, y + 2, 0.5); if ((r2 + c2 + n) % 2 === 0) { sit(x + 0.6, y + 0.4, Math.PI / 2, (r2 + n) % 6); sit(x + 1.7, y + 0.4, Math.PI / 2, (r2 + c2 + 3) % 6); } } },
    cafe: function (a, b, c, d, n) { fans4(a, b, c, d); for (r2 = 0; r2 < 3; r2++) for (c2 = 0; c2 < 3; c2++) table4(a + 2 + c2 * 3.8, b + 1.8 + r2 * 3.9, r2 * 3 + c2 + n); F(a + 1, d - 1.6, a + 8, d - 0.9, 0, 1.05, "#6b4a30"); F(a + 0.9, d - 1.7, a + 8.1, d - 0.8, 1.05, 1.1, "#efe9dc"); S(a + 1, d - 1.6, a + 8, d - 0.9, 1.1); },
    meet: function (a, b, c, d, n) { var x0 = a + 3.6, x1 = c - 2.8, y0 = b + 4.6, y1 = d - 4; F(x0, y0, x1, y1, 0.7, 0.77, "#8a5f38"); F(x0 + 1.2, y0 + 1.2, x1 - 1.2, y1 - 1.2, 0, 0.7, "#6b4a30"); S(x0, y0, x1, y1, 0.8); for (var i = 0; i < 6; i++) { var x = x0 + 0.4 + i * (x1 - x0 - 1.2) / 5; chair(x, y0 - 0.75, 2, "#1d2024"); chair(x, y1 + 0.3, 3, "#1d2024"); if ((i + n) % 3 === 0) { sit(x + 0.22, y0 - 0.5, Math.PI / 2, i % 6); sit(x + 0.22, y1 + 0.52, -Math.PI / 2, (i + 2) % 6); } } var m = (a + c) / 2 + 1; F(m - 2.4, b + 0.27, m + 2.4, b + 0.33, 1, 2.6, "#f7f8f6"); },
    studio: function (a, b, c, d) { F(a + 3, d - 0.6, c - 1.5, d - 0.4, 0, 3.1, "#2f8f5a"); F(a + 5, d - 3, a + 8.6, d - 2.2, 0, 1, "#7B2230"); F(a + 4.9, d - 3.1, a + 8.7, d - 2.1, 1, 1.06, "#efe9dc"); S(a + 5, d - 3, a + 8.6, d - 2.2, 1.06); chair(a + 5.8, d - 1.8, 3, "#1d2024"); chair(a + 7.4, d - 1.8, 3, "#1d2024"); sit(a + 6, d - 1.55, -Math.PI / 2, 2); sit(a + 7.6, d - 1.55, -Math.PI / 2, 4); [[a + 4, d - 7], [a + 7, d - 7.6], [a + 10, d - 7]].forEach(function (p) { F(p[0], p[1], p[0] + 0.08, p[1] + 0.08, 0, 1.3, "#23262b"); F(p[0] - 0.3, p[1] - 0.12, p[0] + 0.38, p[1] + 0.2, 1.3, 1.65, "#23262b"); F(p[0] - 0.1, p[1] + 0.2, p[0] + 0.18, p[1] + 0.42, 1.38, 1.58, "#4b4d50"); S(p[0] - 0.3, p[1] - 0.2, p[0] + 0.4, p[1] + 0.4, 1.6); }); pcs(a + 3, a + 9, b + 2.4, 4); }
  };
  var PLAN = [
    { name: "Ground floor", nw: ["cafe", "Cafe"], ne: ["office", "Help Desk"], e: ["office", "Accounts"], se: ["class", "Classroom 1"], s: ["lounge", "Student Lounge"], sw: ["class", "Classroom 2"] },
    { name: "1st floor", nw: ["class", "Classroom 101"], ne: ["class", "Classroom 102"], e: ["office", "Faculty Room 103"], se: ["class", "Classroom 104"], s: ["class", "Classroom 105"], sw: ["class", "Classroom 106"] },
    { name: "2nd floor", nw: ["class", "Classroom 201"], ne: ["class", "Classroom 202"], e: ["office", "Faculty Room 203"], se: ["class", "Classroom 204"], s: ["meet", "Seminar Room 205"], sw: ["class", "Classroom 206"] },
    { name: "3rd floor", nw: ["pc", "Computer Lab 301"], ne: ["pc", "Computer Lab 302"], e: ["office", "IT Support"], se: ["pc", "Computer Lab 304"], s: ["lounge", "Project Space"], sw: ["pc", "Computer Lab 306"] },
    { name: "4th floor", nw: ["lab", "Electronics Lab"], ne: ["lab", "Electrical Lab"], e: ["office", "Lab Office"], se: ["lab", "Communication Lab"], s: ["class", "Classroom 405"], sw: ["lab", "Robotics Lab"] },
    { name: "5th floor", nw: ["read", "Reading Hall"], ne: ["read", "Reference Section"], e: ["pc", "Digital Library"], se: ["read", "Quiet Study"], s: ["meet", "Group Study"], sw: ["read", "Journals"] },
    { name: "6th floor", nw: ["office", "Computer Science Faculty"], ne: ["office", "Management Faculty"], e: ["meet", "Meeting Room"], se: ["office", "Engineering Faculty"], s: ["class", "Classroom 605"], sw: ["office", "Humanities Faculty"] },
    { name: "7th floor", nw: ["studio", "TV Studio"], ne: ["pc", "Editing Room"], e: ["office", "Media Office"], se: ["class", "Classroom 704"], s: ["meet", "Seminar Room 705"], sw: ["class", "Classroom 706"] },
    { name: "8th floor", nw: ["meet", "Board Room"], ne: ["office", "Placement Cell"], e: ["meet", "Interview Room"], se: ["lounge", "Alumni Lounge"], s: ["office", "Exam Cell"], sw: ["office", "Dean's Office"] }];
  tower.plan = PLAN.map(function (pl, k) {
    furn = []; sitters = []; signs = []; fans = []; base = k * FH; var rms = [];
    Object.keys(RECT).forEach(function (id, i) { var q = RECT[id], o = DOORS[id], m = pl[id]; KIND[m[0]](q[0], q[1], q[2], q[3], k * 3 + i); rms.push([m[1], q[0], q[1], q[2], q[3]]); signs.push([m[1], o[0], o[1], o[2], 2.2, 2.82]); });
    if (!k) { F(26.4, 152, 30.6, 152.8, 0, 1.1, "#7B2230"); F(26.3, 151.85, 30.7, 152.9, 1.1, 1.16, "#efe9dc"); S(26.4, 152, 30.6, 152.8, 1.15); }
    else [[16.4, 150], [28, 150]].forEach(function (p) { F(p[0], p[1], p[0] + 2.6, p[1] + 0.9, 0, 0.45, "#33404f"); F(p[0], p[1] - 0.2, p[0] + 2.6, p[1], 0, 0.95, "#33404f"); S(p[0], p[1] - 0.2, p[0] + 2.6, p[1] + 0.9, 0.95); });
    rms.push(["Stairs", 5.8, 163.5, 13, 169], ["Lift", 10.2, 169, 13, 174.2], ["Washrooms", 1, 174.2, 13, 179], ["Lobby", 15, 148, 32, 163.5]); if (!k) rms.push(["Courtyard", 16, 166.5, 31, 176]);
    return { name: pl.name, furn: furn, sitters: sitters, signs: signs, fans: fans, rooms: rms };
  });
  furn = main.furn; sitters = main.sitters; signs = main.signs; fans = main.fans; base = null;
  box(22.4, 170.4, 24.6, 172.2, 0.6);                                                                      // the planter in the courtyard

  /* ---- names shown on screen as you walk: own-frame rooms first, then world rectangles */
  var rooms = [["Physics Lab", W, 0, -19, 12], ["Computer Lab 1", NW, 12, -19, 28], ["Computer Lab 2", NW, 28, -19, 44], ["Lecture Theatre 1", -15, 0, E, 22], ["Lecture Theatre 2", -15, 22, E, 44], ["Main corridor", -19, 0, -15, 44], ["Reception", W, 44, E, 60],
    ["Open Auditorium", W, 60, -19, 98], ["Mechanical Lab", W, 98, -19, 119.5], ["Main corridor", -19, 60, -15, 119.5], ["Library", -15, 60, SE, 98], ["Canteen", -15, 98, SE, 128], ["Main entrance", 1, 39, 20, 59.5], ["Main lawn", 6, -12, 24, 38], ["Entrance hall", 13, 138, 32, 148], ["Nine-floor block", -2, 134, 50, 198]];
  var areas = [["Main gate", 708, 10560, 730, 10578], ["Admission Office", 692, 10574, 720, 10602], ["Campus avenue", 372, 10534, 708, 10575], ["Basketball court", 255, 10581.5, 280, 10616], ["Volleyball court", 255, 10564, 280, 10581.5], ["Cricket nets", 254, 10616, 275, 10643], ["Nescafe corner", 357, 10554, 370, 10567], ["Parking", 355, 10567, 370, 10594], ["Tuck shop", 258, 10646, 274, 10662], ["Campus grounds", 359, 10730, 466, 10790], ["Midas Square", 762, 10576, 806, 10614], ["Petrol pump", 760, 10500, 810, 10563]];
  var poly = null;
  function inPoly(x, y) { var c = false; for (var i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) if ((poly[i + 1] > y) !== (poly[j + 1] > y) && x < (poly[j] - poly[i]) * (y - poly[i + 1]) / (poly[j + 1] - poly[i + 1]) + poly[i]) c = !c; return c; }
  function inside(x, y) { return x > 235 && x < 728 && y > 10525 && y < 10795 && !!poly && inPoly(x, y); }
  function indoors(x, y) { var p = toL(x, y); return slabs.some(function (r) { return p[0] > r[0] && p[0] < r[2] && p[1] > r[1] && p[1] < r[3]; }) || inTower(p) || (p[0] > 13 && p[0] < 32 && p[1] > 138 && p[1] <= 148); }
  // kept clear of the game's made-up houses and trees
  function reserved(x, y, m) {
    if (x < 220 || x > 830 || y < 10480 || y > 10810) return false;
    for (var k = 0; k < 9; k++) if (inside(x + (k % 3 - 1) * m, y + ((k / 3 | 0) - 1) * m)) return true;
    return (x > 756 - m && x < 812 + m && y > 10498 - m && y < 10616 + m) || (x > 652 - m && x < 678 + m && y > 10730 - m && y < 10762 + m);
  }
  function place(x, y, z) {
    if (x < 235 || x > 812 || y < 10495 || y > 10795) return null;
    var p = toL(x, y), i, r;
    if (p[0] > 1 && p[0] < 46 && p[1] > 148 && p[1] < 194.5) {
      var k = Math.round((z || 0) / FH - 0.1), pl = tower.plan[k]; if (k >= TN) return "Roof terrace";
      if (pl) { for (i = 0; i < pl.rooms.length; i++) { r = pl.rooms[i]; if (p[0] > r[1] && p[0] < r[3] && p[1] > r[2] && p[1] < r[4]) return r[0] + ", " + pl.name.toLowerCase(); } return "Corridor, " + pl.name.toLowerCase(); }
    } for (i = 0; i < rooms.length; i++) { r = rooms[i]; if (p[0] > r[1] && p[0] < r[3] && p[1] > r[2] && p[1] < r[4]) return r[0]; }
    for (i = 0; i < areas.length; i++) { r = areas[i]; if (x > r[1] && x < r[3] && y > r[2] && y < r[4]) return r[0]; }
    return inside(x, y) ? "GEHU campus" : null;
  }
  // where students walk: straight lines, clear of walls
  var walks = [[L(-17, -10), L(-17, 58)], [L(-17, 61), L(-17, 118)], [L(5, 50), L(-37.6, 51.5)], [L(4.2, 2), L(4.2, 38)], [[684, 10568], [565, 10555.4]], [[560, 10551], [384, 10538.6]], [[352, 10600], [343, 10690]], [L(5, 133), L(42, 133)], [L(22.5, 130), L(22.5, 162)], [L(14.5, 165), L(32.5, 165)], [[335, 10708], [333.4, 10714]], [[695.6, 10577], [695.6, 10603]], [[282.4, 10572], [281.4, 10612]], [[354, 10565], [290, 10568.6]], [L(-13, 46.5), L(-24.4, 46.5)], [L(-13.6, 62), L(-13.6, 92)], [L(-37.8, 62), L(-37.8, 88)], [L(-13.4, 99.4), L(-13.4, 126)], [[740, 10572], [741, 10606]]];
  tower.walks = [[L(14.5, 164.9), L(14.5, 177.6)], [L(14.5, 177.6), L(32.4, 177.6)], [L(32.5, 165), L(32.5, 177.6)], [L(14.5, 165), L(32.5, 165)], [L(23.5, 151), L(23.5, 164.8)], [L(20, 152), L(20, 163)]];
  // people with a place of their own: [role, x, y, heading, gesture, height]. Groups stand in a ring and talk.
  var posts = [];
  function post(role, p, a, g, z) { posts.push({ role: role, x: p[0], y: p[1], a: a, g: g || 0, z: z || 0, s: null }); posts[posts.length - 1].s = solid(p[0], p[1], 0.42, 0.42, 0, (z || 0) + 1.7, { thin: true, tw: !!z, z0: z || 0 }); }
  post("guard", [716.4, 10573.4], -0.3); post("guard", [712.7, 10564.1], 0.6); post("guard", L(1.9, 46.7), A); post("guard", L(18.9, 139.4), A - Math.PI / 2);
  [104, 110.5, 117].forEach(function (y) { post("canteen", L(18.05, y), A + Math.PI); }); post("canteen", L(5, 163.05), A - Math.PI / 2);
  post("faculty", L(-7.6, 2.2), A + Math.PI / 2, 6); post("faculty", L(-7.6, 24.4), A + Math.PI / 2, 6);
  T9().forEach(function (q) { post("faculty", L(q[0], q[1]), A + Math.PI / 2, 6, q[2]); });
  function T9() { var o = []; tower.plan.forEach(function (f, k) { if (!/Class/.test(f.rooms[3][0])) return; o.push([39.6, 181.2, k * FH]); }); return o; }
  [[341, 10590, 3], [289, 10578.6, 3], [364.4, 10589.6, 3], [289, 10594, 4], [693, 10597, 3], L(9, 130.5).concat(4), L(36, 135.5).concat(3), L(8, 47).concat(3)].forEach(function (g, i) { for (var q = 0; q < g[2]; q++) { var a = q * 6.283 / g[2] + i; post("student", [g[0] + Math.cos(a) * 0.85, g[1] + Math.sin(a) * 0.85], a + Math.PI, q === i % g[2] ? 6 : q % 2 ? 0 : 6); } });
  post("canteen", [364.4, 10562.1], Math.PI / 2, 0, 0.3); post("canteen", [268.1, 10655], 0); post("canteen", [716.5, 10577.5], Math.PI);          // in the kiosks
  // walks that go through doors, from one place to another: worked out by guide.js the first time they are needed
  var trips = [[0, L(5, 50), L(-12.6, 4)], [0, L(5, 50), L(-12.6, 26)], [0, L(-17, 40), L(-20.6, 20)], [0, L(5, 50), L(-13, 79)], [0, L(5, 50), L(-12, 109)], [0, L(-17, 90), L(-20.6, 74)], [0, [364, 10568.6], L(5, 50)], [0, [281, 10577], L(-13.5, 52)], [0, L(22.5, 133), L(6, 50)], [0, L(23.5, 155), L(13, 158)], [0, [360, 10580], L(5, 50)]];
  for (dk = 0; dk < TN; dk++) trips.push([dk, L(23.5, 155), L(32.7, 180.8)], [dk, L(14, 172), L(13.4, 158)], [dk, L(23.5, 165), L(17.8, 180.8)], [dk, L(32.5, 165), L(35.6, 171)]);
  // always waiting here when you arrive: [vehicle, x, y, heading, colour]
  var parked = [["bus", 350.4, 10575.6, 1.727, "#e0a010"], ["bus", 348.5, 10588, 1.727, "#e0a010"], ["bus", 346.6, 10600.4, 1.727, "#e0a010"],      // where the satellite view shows them
    ["bus", 349.2, 10648, 1.668, "#e0a010"], ["bus", 348, 10660.4, 1.668, "#e0a010"], ["bus", 346.8, 10672.8, 1.668, "#e0a010"], ["bus", 345.6, 10685.2, 1.668, "#e0a010"], ["bus", 262, 10669, 0.09, "#e0a010"], ["bus", 261.7, 10673.4, 0.09, "#e0a010"], ["car", 358.8, 10572, 0, "#f2f2f2"], ["car", 358.8, 10576, 0, "#8a8d93"], ["jeep", 358.8, 10580, 0, "#23262b"], ["scooter", 366, 10571, 3.14, "#b23a3a"], ["bike", 366, 10573, 3.14, "#23262b"], ["scooter", 366, 10575, 3.14, "#d9d6cc"], ["bike", 366, 10577, 3.14, "#1f3f6b"], ["cycle", 366, 10579, 3.14, "#1f5a8f"], ["bike", 366, 10581, 3.14, "#8a2b2b"], ["scooter", 366, 10583, 3.14, "#3c7a8a"]];

  /* ---- every seat you can sit on: [x, y, facing, height of its floor]. Seats with someone on them are left out */
  var seats = [];
  function seat(x, y, z, a, taken, bench) { if (taken.some(function (q) { return Math.hypot(q[0] - x, q[1] - y) < 0.4; })) return; var p = L(x, y); seats.push({ x: p[0], y: p[1], z: z, a: a + A, used: null, ok: true, bench: !!bench }); }
  function chairs(list, z, taken) { list.forEach(function (f) { if (f[7] === "shape") seat(f[0] + 0.21, f[1] + 0.21, z, [0, Math.PI, Math.PI / 2, -Math.PI / 2][f[10]], taken); }); }
  chairs(main.furn, 0, main.sitters); tower.plan.forEach(function (f, k) { chairs(f.furn, k * FH, f.sitters); });
  [0.1, 22.2].forEach(function (y0) { for (var r = 0; r < 9; r++) [-12.4, -6.2].forEach(function (x) { for (var q = 0; q < 4; q++) seat(x + 0.7 + q * 1.15, y0 + 5.6 + r * 1.7 + 0.78, 0, -Math.PI / 2, main.sitters); }); });       // lecture theatres
  [[-36.6, 62], [-28.2, 62], [-36.6, 76.4], [-28.2, 76.4]].forEach(function (o) { for (var r = 0; r < 6; r++) for (var q = 0; q < 8; q++) seat(o[0] + 0.4 + q * 6.8 / 8.4, o[1] + r * 1.7 + 0.26, 0, Math.PI / 2, main.sitters); });          // open auditorium

  /* ---- the 2D map view: a floor plan */
  function path2(ctx, pts) { ctx.beginPath(); pts.forEach(function (p, i) { ctx[i ? "lineTo" : "moveTo"](p[0], p[1]); }); }
  function rectL(x0, y0, x1, y1) { return [L(x0, y0), L(x1, y0), L(x1, y1), L(x0, y1)]; }
  function draw2d(ctx, z) {
    function fill(p, c) { path2(ctx, p); ctx.closePath(); ctx.fillStyle = c; ctx.fill(); }
    [front, isle, east, north, north2].forEach(function (p) { fill(p, "#a9bf7d"); });
    var gr = window.HDcampus.grounds; if (gr) gr.draw(ctx);
    fill(courts.basket, "#73879a"); fill(courts.volley, "#c98a5a"); fill(courts.cricket, "#b9a878");
    slabs.forEach(function (r) { fill(rectL(r[0], r[1], r[2], r[3]), "#efe9df"); });
    furn.forEach(function (f) { if (f[5] > 0.4 && f[4] < 1 && (f[2] - f[0]) * (f[3] - f[1]) > 0.5) fill(rectL(f[0], f[1], f[2], f[3]), f[6]); });
    ctx.lineCap = "butt"; ctx.strokeStyle = MAROON;
    outer.concat(inner).forEach(function (w) { ctx.lineWidth = w.n ? 0.7 : 0.3; stretches(w).forEach(function (s) { var p = along(w, s[0]), q = along(w, s[1]); path2(ctx, [L(p[0], p[1]), L(q[0], q[1])]); ctx.stroke(); }); });
    var fl = tower.plan[Math.max(0, Math.min(TN - 1, Math.round((z || 0) / FH)))]; fill(rectL(tower.foyer[0], tower.foyer[1], tower.foyer[2], tower.foyer[3]), "#f7f3ea"); fill(rectL(1, 148, 46, 194.5), "#efe9df"); fill(rectL(16, 166.5, 31, 176), "#a9bf7d");
    fl.furn.forEach(function (f) { if (f[5] > 0.4 && f[4] < 1 && (f[2] - f[0]) * (f[3] - f[1]) > 0.5) fill(rectL(f[0], f[1], f[2], f[3]), f[6]); }); ctx.strokeStyle = MAROON;
    tower.walls.concat(tower.inner).forEach(function (w) { ctx.lineWidth = w.n ? 0.6 : 0.3; (w.open ? [] : stretches(w)).forEach(function (s) { var p = along(w, s[0]), q = along(w, s[1]); path2(ctx, [L(p[0], p[1]), L(q[0], q[1])]); ctx.stroke(); }); });
    fill(rectL(porch.x0, porch.y0, porch.x1, porch.y1), "rgba(255,255,255,.75)");
    blocks.forEach(function (b) { fill([[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]], "#e6d6cd"); });
    ctx.strokeStyle = "#8d7f70"; ctx.lineWidth = 0.4; wall.forEach(function (l) { path2(ctx, l); ctx.stroke(); });
    ctx.fillStyle = "rgba(95,127,67,.85)"; ctx.beginPath(); trees.forEach(function (t) { ctx.moveTo(t.x + t.r, t.y); ctx.arc(t.x, t.y, t.r, 0, 6.283); }); ctx.fill(); ctx.lineCap = "round";
  }

  window.HDcampus = { MAROON: MAROON, A: A, L: L, toL: toL, solids: solids, roofs: roofs, outer: outer, inner: inner, stretches: stretches, along: along, slabs: slabs, H: H, CEIL: CEIL, DOOR: DOOR, porch: porch, tower: tower, blocks: blocks, wall: wall, gate: gate, flag: flag, sign: sign, courts: courts, drive: drive, lawns: [front, isle, east, north, north2],
    trees: trees, hedges: hedges, lamps: lamps, benches: benches, pots: pots, kerbs: kerbs, furn: furn, sitters: sitters, signs: signs, walks: walks, parked: parked, inside: inside, indoors: indoors, reserved: reserved, place: place, floorAt: floorAt, liftAt: liftAt, inTower: function (x, y) { return inTower(toL(x, y)); }, draw2d: draw2d, setPoly: function (p) { poly = p; },
    start: { name: "GEHU campus, main entrance", x: 349, y: 10604, a: 2.7, foot: true }, gatePoint: [708, 10567.6], gateStart: { name: "GEHU campus, main gate", x: 721.5, y: 10569.6, a: 3.16, foot: true, walk: true }, doors: doors, posts: posts, trips: trips, fans: main.fans, rooms: rooms, areas: areas, seats: seats };
})();
