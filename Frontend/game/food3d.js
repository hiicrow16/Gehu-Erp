/* Haldwani Drive: the food itself, in your hand and on the counters, and the canteen's kitchen, glass cases, menu boards and lamps.
   Where things are sold and for how much comes from food.js. */
import * as THREE from "three";

export function makeFood(paintJoin) {
  const box = (sx, sy, sz, x, y, z) => new THREE.BoxGeometry(sx, sy, sz).translate(x || 0, y || 0, z || 0), cyl = (r0, r1, h, x, y, z, n) => new THREE.CylinderGeometry(r1, r0, h, n || 18).translate(x || 0, (y || 0) + h / 2, z || 0);
  const egg = (a, b, c, x, y, z) => new THREE.SphereGeometry(1, 14, 10).scale(a, b, c).translate(x || 0, y || 0, z || 0), ring = (r, t, x, y, z) => new THREE.TorusGeometry(r, t, 8, 22).rotateX(Math.PI / 2).translate(x || 0, y || 0, z || 0);
  const rnd = (i) => { const s = Math.sin(i * 127.1 + 31.7) * 43758.5; return s - Math.floor(s); };
  const plate = (r) => [[cyl(r * 0.62, r, 0.014), "#f2f2ee"], [ring(r * 0.97, 0.004, 0, 0.014), "#dcdcd6"]];
  const noodles = (r, y, hex) => Array.from({ length: 16 }, (_, i) => [new THREE.TorusGeometry(r * (0.25 + rnd(i) * 0.5), 0.0045, 5, 14, 4.4).rotateX(Math.PI / 2 + (rnd(i + 9) - 0.5) * 0.7).rotateY(i).translate((rnd(i + 3) - 0.5) * r * 0.5, y + rnd(i + 5) * 0.012, (rnd(i + 7) - 0.5) * r * 0.5), hex]);
  const wedge = (w, h, d) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2); };
  const MAKE = {
    samosa: () => [[new THREE.ConeGeometry(0.045, 0.075, 3, 3).scale(1, 1, 0.75).translate(0, 0.037, 0), "#c98a3c"], [new THREE.ConeGeometry(0.047, 0.012, 3).scale(1, 1, 0.75).translate(0, 0.004, 0), "#a86a28"]],
    sandwich: () => [[wedge(0.13, 0.075, 0.016).translate(0, 0, -0.018), "#e9c88c"], [wedge(0.125, 0.07, 0.008).translate(0, 0, -0.006), "#5f9a3c"], [wedge(0.122, 0.068, 0.008).translate(0, 0, 0.002), "#cf3f30"], [wedge(0.126, 0.07, 0.006).translate(0, 0, 0.009), "#f2d98a"], [wedge(0.13, 0.075, 0.016).translate(0, 0, 0.02), "#e9c88c"]],
    burger: () => [[cyl(0.05, 0.052, 0.018), "#c98a45"], [cyl(0.053, 0.053, 0.014, 0, 0.018), "#5a3420"], [cyl(0.056, 0.05, 0.005, 0, 0.032), "#f2b83a"], [cyl(0.052, 0.057, 0.008, 0, 0.036), "#6aa23f"], [egg(0.053, 0.034, 0.053, 0, 0.046), "#d2934b"], ...Array.from({ length: 9 }, (_, i) => [egg(0.004, 0.002, 0.003, Math.cos(i * 2.4) * 0.028 * (0.4 + rnd(i)), 0.075, Math.sin(i * 2.4) * 0.028 * (0.4 + rnd(i))), "#f7e7c0"])],
    maggi: () => [[cyl(0.04, 0.07, 0.045), "#f4f2ec"], [ring(0.069, 0.004, 0, 0.045), "#d8463a"], [cyl(0.062, 0.062, 0.004, 0, 0.034), "#e0a53a"], ...noodles(0.07, 0.04, "#f0c25a"), [egg(0.006, 0.004, 0.006, 0.02, 0.054, 0.01), "#4f8a34"], [egg(0.006, 0.004, 0.006, -0.02, 0.054, -0.015), "#d24a2c"]],
    momos: () => [...plate(0.085), ...Array.from({ length: 6 }, (_, i) => [egg(0.021, 0.018, 0.021, i ? Math.cos(i * 1.256) * 0.046 : 0, 0.03, i ? Math.sin(i * 1.256) * 0.046 : 0), "#f3ead6"]), ...Array.from({ length: 6 }, (_, i) => [new THREE.ConeGeometry(0.009, 0.012, 7).translate(i ? Math.cos(i * 1.256) * 0.046 : 0, 0.051, i ? Math.sin(i * 1.256) * 0.046 : 0), "#e6d8bb"]), [cyl(0.014, 0.018, 0.016, 0.072, 0.012, 0), "#f2f2ee"], [cyl(0.015, 0.015, 0.002, 0.072, 0.026, 0), "#c2281a"]],
    thali: () => [[cyl(0.15, 0.16, 0.012), "#c9ced4"], [ring(0.158, 0.006, 0, 0.014), "#dde1e6"], ...[["#e0a02c", 0], ["#8a3a1c", 1.1], ["#4e7d34", 2.2]].flatMap(([h, a]) => [[cyl(0.03, 0.036, 0.026, Math.cos(a) * 0.1, 0.012, Math.sin(a) * 0.1), "#d3d8de"], [cyl(0.032, 0.032, 0.003, Math.cos(a) * 0.1, 0.032, Math.sin(a) * 0.1), h]]), [egg(0.05, 0.026, 0.042, -0.06, 0.02, 0.06), "#f7f4ea"], ...[0, 1, 2].map((i) => [cyl(0.055, 0.055, 0.004, -0.05 + i * 0.006, 0.013 + i * 0.005, -0.07, 20), i % 2 ? "#e0bd84" : "#d4a866"]), [wedge(0.03, 0.02, 0.01).translate(0.02, 0.012, 0.0), "#e8e05a"]],
    patty: () => [[box(0.12, 0.035, 0.075, 0, 0.018, 0), "#d39a4c"], [box(0.112, 0.006, 0.068, 0, 0.038, 0), "#b87a30"], [box(0.004, 0.003, 0.06, 0.02, 0.043, 0), "#8f5a20"], [box(0.004, 0.003, 0.06, -0.02, 0.043, 0), "#8f5a20"]],
    cake: () => [[box(0.11, 0.028, 0.06, 0, 0.014, 0), "#5a3220"], [box(0.11, 0.008, 0.06, 0, 0.032, 0), "#f7efe2"], [box(0.11, 0.028, 0.06, 0, 0.05, 0), "#5a3220"], [box(0.114, 0.012, 0.064, 0, 0.07, 0), "#f7efe2"], [egg(0.012, 0.012, 0.012, 0.03, 0.085, 0), "#c2281a"]],
    tea: () => [[cyl(0.026, 0.034, 0.075), "#f3efe4"], [cyl(0.031, 0.031, 0.003, 0, 0.068), "#a9652c"], [ring(0.034, 0.0025, 0, 0.075), "#e2dccb"]],
    coffee: () => [[cyl(0.03, 0.039, 0.1), "#f6f3ec"], [cyl(0.034, 0.038, 0.045, 0, 0.028), "#7a4524"], [cyl(0.041, 0.04, 0.01, 0, 0.1), "#2b2523"]],
    cold: () => [[cyl(0.031, 0.031, 0.11), "#c2281a"], [cyl(0.0315, 0.0315, 0.02, 0, 0.05), "#f4f4f0"], [cyl(0.031, 0.026, 0.008, 0, 0.11), "#c9ced4"], [cyl(0.026, 0.026, 0.002, 0, 0.118), "#aab0b7"]],
    water: () => [[cyl(0.028, 0.03, 0.15), "#a9d3ea"], [cyl(0.03, 0.012, 0.025, 0, 0.15), "#a9d3ea"], [cyl(0.0305, 0.0305, 0.045, 0, 0.055), "#2f78b8"], [cyl(0.014, 0.014, 0.018, 0, 0.175), "#2563a8"]]
  };
  const made = new Map(), parts = (n) => (MAKE[n] || MAKE.samosa)();
  return { parts, geo(n) { let g = made.get(n); if (!g) made.set(n, (g = paintJoin(parts(n)))); return g; } };
}

/* the canteen and the other counters, finished: called once with the campus builder's own tools */
export function dressCounters(k) {
  const { D, food, paintJoin, tag3, roomMat, plainMat, glassMat, inside, root, boardL, board, L, dirL, lamp, low } = k, F = window.HDfood, A = D.A;
  const indoors = [], outdoors = [], panes = [], bulbs = [], M = new THREE.Matrix4(), turn = new THREE.Matrix4();
  const at = (x, y, z, a, s) => { const p = L(x, y); return M.makeRotationY(-(a || 0) - A).scale(new THREE.Vector3(s || 1, s || 1, s || 1)).setPosition(p[0], z, p[1]).clone(); };
  const put = (to, list, m) => { for (const [g, hex] of list) to.push([(g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m), hex]); };
  const box = (x0, y0, x1, y1, z0, z1, hex, to) => put(to || indoors, [[new THREE.BoxGeometry(x1 - x0, z1 - z0, y1 - y0), hex]], at((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
  const cyl = (x, y, z, r0, r1, h, hex, to, n) => put(to || indoors, [[new THREE.CylinderGeometry(r1, r0, h, n || 18).translate(0, h / 2, 0), hex]], at(x, y, z));
  const STEEL = "#b4b8be", DARK = "#33363b";

  // menu board with prices, as a picture
  const menu = (title, ids, bg) => (g, w, h) => {
    g.fillStyle = bg || "#1b1512"; g.fillRect(0, 0, w, h); g.strokeStyle = "#e1a10f"; g.lineWidth = h * 0.012; g.strokeRect(h * 0.03, h * 0.03, w - h * 0.06, h - h * 0.06); g.textBaseline = "middle";
    g.textAlign = "center"; g.fillStyle = "#f2c14e"; g.font = "700 " + h * 0.15 + "px 'Source Serif 4', Georgia, serif"; g.fillText(title, w / 2, h * 0.15);
    const cols = ids.length > 5 ? 2 : 1, rows = Math.ceil(ids.length / cols), rh = h * 0.68 / rows, cw = (w - h * 0.16) / cols; g.font = "600 " + Math.min(rh * 0.62, h * 0.13) + "px 'Source Serif 4', Georgia, serif";
    ids.forEach((id, i) => { const it = F.items[id], x = h * 0.08 + Math.floor(i / rows) * cw, y = h * 0.28 + (i % rows + 0.5) * rh; g.textAlign = "left"; g.fillStyle = "#fbf6ea"; g.fillText(it.n, x + h * 0.04, y); g.textAlign = "right"; g.fillStyle = "#f2c14e"; g.fillText(it.p ? "₹" + it.p : "Free", x + cw - h * 0.06, y); });
  };
  const FULL = F.counters[0].items;
  // main counter: five lit boards behind it, glass cases with food, tills, pendant lamps
  for (let q = 0; q < 5; q++) boardL(4.2, 1.15, low ? 150 : 300, q === 2 ? (g, w, h) => { g.fillStyle = "#7B2230"; g.fillRect(0, 0, w, h); g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fff"; g.font = "700 " + h * 0.4 + "px 'Source Serif 4', Georgia, serif"; g.fillText("GEHU Canteen", w / 2, h * 0.4); g.fillStyle = "#f2c14e"; g.font = "600 " + h * 0.16 + "px 'Source Serif 4', Georgia, serif"; g.fillText("Order here", w / 2, h * 0.76); } : menu(q % 2 ? "Drinks" : "Meals and snacks", q % 2 ? ["tea", "coffee", "cold", "water"] : ["samosa", "sandwich", "burger", "maggi", "momos", "thali"]), 18.06, 104.2 + q * 4.45, 2.8, -1, 0, inside, true);
  const show = ["samosa", "burger", "sandwich", "momos", "thali", "maggi"];
  for (let q = 0; q < 8; q++) {                                    // one case between every two trays
    const y = 101.5 + q * 2.95; if ([104, 110.5, 117].some((t) => Math.abs(t - y - 0.75) < 0.95)) continue;
    box(17.02, y, 17.72, y + 1.5, 1.1, 1.14, STEEL); box(17.02, y, 17.72, y + 1.5, 1.62, 1.65, STEEL); for (const a of [y, y + 1.47]) for (const x of [17.02, 17.69]) box(x, a, x + 0.03, a + 0.03, 1.14, 1.62, STEEL);
    box(17.02, y, 17.03, y + 1.5, 1.14, 1.62, "#cfe0e6", panes); box(17.02, y, 17.72, y + 0.01, 1.14, 1.62, "#cfe0e6", panes); box(17.02, y + 1.49, 17.72, y + 1.5, 1.14, 1.62, "#cfe0e6", panes);
    const n = show[q % show.length], step = n === "thali" ? 0.46 : 0.24; for (let a = y + 0.2; a < y + 1.35; a += step) for (const x of n === "thali" ? [17.36] : [17.2, 17.5]) put(indoors, food.parts(n), at(x, a, 1.145, a * 7, n === "samosa" ? 1.25 : 1.1));
  }
  for (let q = 0; q < 8; q++) { const n = show[(q + 2) % show.length]; for (let j = 0; j < (n === "thali" ? 2 : 4); j++) put(indoors, food.parts(n), at(17.35, 102.75 + q * 2.7 + j * (n === "thali" ? 0.45 : 0.23), 1.13, j, 1.05)); }        // open trays
  for (const y of [105, 111.5, 118]) {                             // a till and a card reader at each serving place
    box(17.3, y, 17.7, y + 0.42, 1.1, 1.2, "#15181d"); put(indoors, [[new THREE.BoxGeometry(0.03, 0.26, 0.38).rotateZ(-0.3), "#15181d"], [new THREE.BoxGeometry(0.005, 0.22, 0.33).translate(0.018, 0, 0).rotateZ(-0.3), "#3f78b8"]], at(17.46, y + 0.21, 1.35)); box(17.1, y + 0.1, 17.2, y + 0.26, 1.1, 1.13, DARK);
  }
  const pendant = (x, y, z, to) => { cyl(x, y, z + 0.2, 0.006, 0.006, D.CEIL - z - 0.2, DARK, to, 6); cyl(x, y, z, 0.2, 0.05, 0.2, "#c0392b", to, 24); cyl(x, y, z - 0.015, 0.075, 0.075, 0.05, "#ffe2ac", bulbs, 14); };
  for (let q = 0; q < 6; q++) { pendant(16.4, 101.98 + q * 4.45, 3.45); if (lamp) lamp(16.4, 101.98 + q * 4.45); } for (let q = 0; q < 7; q++) { pendant(-5 + q * 2.9, 124.2, 2.5); if (lamp) lamp(-5 + q * 2.9, 124.2); }

  // the kitchen: burners under pots, pans, a tiled wall, shelves with jars, gas cylinders
  box(-6, 127.7, 13, 127.715, 0.9, 1.22, "#8f959b"); for (let x = -6; x < 13; x += 0.2) for (let z = 0.91; z < 1.1; z += 0.15) box(x + 0.004, 127.69, x + 0.196, 127.7, z + 0.004, z + 0.146, (Math.round(x * 5) + Math.round(z * 6.6)) % 4 ? "#dfe9ec" : "#4f8f9c");
  for (let q = 0; q < 4; q++) { const x = -4.6 + q * 0.95; cyl(x, 127.35, 0.9, 0.15, 0.15, 0.03, DARK); if (q !== 2) { cyl(x, 127.35, 0.94, 0.19, 0.2, 0.26, "#c9ccd2", null, 24); cyl(x, 127.35, 1.17, 0.185, 0.185, 0.01, ["#c8832c", "#e8dcb8", 0, "#8a3a1c"][q], null, 24); cyl(x, 127.35, 1.2, 0.205, 0.205, 0.012, "#b4b8be", null, 24); } else { cyl(x, 127.35, 0.94, 0.12, 0.2, 0.05, "#15181d", null, 24); box(x - 0.5, 127.33, x - 0.18, 127.37, 0.97, 0.99, "#15181d"); } }
  for (const z of [1.38, 1.82]) box(5.3, 127.36, 8.8, 127.64, z, z + 0.04, "#9a6f45"); for (const x of [5.3, 7.03, 8.76]) box(x, 127.4, x + 0.04, 127.64, 0.9, 1.86, STEEL);
  for (let q = 0; q < 7; q++) { cyl(5.6 + q * 0.48, 127.5, 1.42, 0.09, 0.09, 0.22, ["#c0392b", "#e1a10f", "#efe9dc", "#5f8a3c"][q % 4]); cyl(5.6 + q * 0.48, 127.5, 1.64, 0.092, 0.092, 0.03, DARK); cyl(5.6 + q * 0.48, 127.5, 1.86, 0.11, 0.11, 0.02 + (q % 3) * 0.06, "#f7f8f6"); }
  for (const x of [-5.6, 12.2]) { cyl(x, 127.1, 0, 0.16, 0.16, 0.55, "#b3322c", null, 20); cyl(x, 127.1, 0.55, 0.16, 0.06, 0.08, "#b3322c", null, 20); cyl(x, 127.1, 0.62, 0.07, 0.07, 0.07, DARK); }
  ["thali", "maggi", "momos", "samosa", "thali", "momos", "maggi", "samosa"].forEach((n, i) => { for (let j = 0; j < (n === "thali" ? 3 : 5); j++) put(indoors, food.parts(n), at(-5.2 + i * 2.35 + j * (n === "thali" ? 0.42 : 0.24), 124.86, 1.1, j, 1.1)); });
  for (let q = 0; q < 6; q++) { const y = 103.2 + q * 3.4; put(indoors, food.parts("water"), at(-14.5, y, 0.86, 0, 1)); }
  boardL(5.2, 1.0, low ? 150 : 260, menu("Hot from the kitchen", F.counters[3].items), 3.5, 124.55, 2.95, 0, -1, inside, true); for (const x of [1.2, 5.8]) box(x, 124.57, x + 0.04, 124.61, 3.4, D.CEIL, DARK);

  // the cafe in the nine-floor block, and the kiosks outdoors
  { const list = ["sandwich", "patty", "cake", "burger"]; list.forEach((n, i) => { for (let j = 0; j < 4; j++) put(indoors, food.parts(n), at(2.5 + i * 1.5 + j * 0.2 + (i > 1 ? 1 : 0), 162.25, 1.1, j, 1.1)); }); boardL(4.6, 1.1, low ? 150 : 280, menu("Cafe", F.counters[4].items), 5.4, 163.36, 2.45, 0, -1, root, true); box(7.9, 162.05, 8.5, 162.5, 1.1, 1.5, "#15181d"); box(8, 162.02, 8.4, 162.05, 1.2, 1.4, STEEL); }
  const kiosk = (x, z, y, n, a) => put(outdoors, food.parts(n), turn.makeRotationY(-a).setPosition(x, y, z).clone());
  for (let i = 0; i < 6; i++) kiosk(269.2, 10653.2 + i * 0.5, 1, ["samosa", "patty", "cold"][i % 3], i); for (let i = 0; i < 6; i++) kiosk(715.4, 10577.5 + i * 0.5, 1, ["cake", "patty", "burger"][i % 3], i);
  board(1.5, 1.05, low ? 130 : 260, menu("Tuck shop", F.counters[6].items, "#3a1512"), 269.14, 1.75, 10657.2, 1, 0); board(1.5, 1.05, low ? 130 : 260, menu("Bakery", F.counters[7].items, "#33201a"), 715.46, 1.75, 10580.6, -1, 0);

  const mesh = (list, m, to, tagged) => { if (!list.length) return null; let g = paintJoin(list); if (tagged) g = tag3(g); const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = !tagged; to.add(q); return q; };
  const group = new THREE.Group(); root.add(group); mesh(indoors, roomMat, group, true); mesh(outdoors, plainMat, root); const p = mesh(panes, glassMat, group); if (p) { p.renderOrder = 3; p.castShadow = false; } const b = mesh(bulbs, new THREE.MeshBasicMaterial({ vertexColors: true }), group); if (b) b.castShadow = b.receiveShadow = false;
  return { update(me) { const p = D.toL(me.x, me.y); group.visible = p[0] > -60 && p[0] < 60 && p[1] > 40 && p[1] < 205; } };
}
