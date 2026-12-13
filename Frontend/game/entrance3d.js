/* Haldwani Drive: the main entrance in detail: gate portal, gate leaves, guard cabin, barrier, footpath, planting beds,
   and the porch of the main building. The portal's shape, colours and lettering follow photographs; small fittings are estimates. */
import * as THREE from "three";

// building blocks shared with the rest of the campus: rounded tubes, boxes with bevelled edges, any three.js shape
export function kitOf(GB) {
  const v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
  // a smooth round bar from p to q; r may taper to r2
  function tube(g, p, q, r, hex, seg, r2) {
    const a = new THREE.Vector3(...p), d = new THREE.Vector3(...q).sub(a), L = d.length() || 1; d.divideScalar(L); const u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), w = u.clone().cross(d), N = seg || 8, o = g.p.length / 3; c.set(hex);
    for (let i = 0; i <= N; i++) { const t = i / N * 6.28319, x = Math.cos(t), y = Math.sin(t); n.set(u.x * x + w.x * y, u.y * x + w.y * y, u.z * x + w.z * y); for (const e of [0, 1]) { const R = e ? (r2 === undefined ? r : r2) : r; g.p.push(a.x + d.x * L * e + n.x * R, a.y + d.y * L * e + n.y * R, a.z + d.z * L * e + n.z * R); g.n.push(n.x, n.y, n.z); g.c.push(c.r, c.g, c.b); g.u.push(i / N, e); } }
    for (let i = 0; i < N; i++) { const k = o + i * 2; g.i.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  // three.js geometry placed by a matrix
  function shape(g, geo, m, hex) {
    const P = geo.attributes.position, Q = geo.attributes.normal, o = g.p.length / 3, nm = new THREE.Matrix3().getNormalMatrix(m); c.set(hex);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); n.fromBufferAttribute(Q, i).applyMatrix3(nm).normalize(); g.p.push(v.x, v.y, v.z); g.n.push(n.x, n.y, n.z); g.c.push(c.r, c.g, c.b); g.u.push(0, 0); }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) g.i.push(o + geo.index.getX(i)); else for (let i = 0; i < P.count; i++) g.i.push(o + i);
  }
  // a box whose edges catch the light. at(x, y) turns plan coordinates into world [x, z]
  function bevel(g, at, x0, y0, x1, y1, z0, z1, hex, b) {
    b = Math.min(b === undefined ? 0.03 : b, (x1 - x0) * 0.3, (y1 - y0) * 0.3, (z1 - z0) * 0.3);
    const R = (i) => [[x0 + i + b, y0 + i], [x1 - i - b, y0 + i], [x1 - i, y0 + i + b], [x1 - i, y1 - i - b], [x1 - i - b, y1 - i], [x0 + i + b, y1 - i], [x0 + i, y1 - i - b], [x0 + i, y0 + i + b]].map((p) => at(p[0], p[1]));
    const A = R(0), T = R(b), cx = A.reduce((s, p) => s + p[0], 0) / 8, cz = A.reduce((s, p) => s + p[1], 0) / 8;
    for (let i = 0; i < 8; i++) {
      const p = A[i], q = A[(i + 1) % 8], t = T[i], s = T[(i + 1) % 8], ex = q[0] - p[0], ez = q[1] - p[1], l = Math.hypot(ex, ez) || 1; let nx = ez / l, nz = -ex / l; if (nx * ((p[0] + q[0]) / 2 - cx) + nz * ((p[1] + q[1]) / 2 - cz) < 0) { nx = -nx; nz = -nz; }
      g.quad([p[0], z0 + b, p[1]], [q[0], z0 + b, q[1]], [q[0], z1 - b, q[1]], [p[0], z1 - b, p[1]], [nx, 0, nz], hex); g.quad([p[0], z1 - b, p[1]], [q[0], z1 - b, q[1]], [s[0], z1, s[1]], [t[0], z1, t[1]], [nx * 0.7, 0.7, nz * 0.7], hex); g.quad([p[0], z0 + b, p[1]], [q[0], z0 + b, q[1]], [s[0], z0, s[1]], [t[0], z0, t[1]], [nx * 0.7, -0.7, nz * 0.7], hex);
    }
    for (const [y, u] of [[z1, 1], [z0, -1]]) for (let i = 1; i < 7; i += 2) g.quad([T[0][0], y, T[0][1]], [T[i][0], y, T[i][1]], [T[i + 1][0], y, T[i + 1][1]], [T[Math.min(7, i + 2)][0], y, T[Math.min(7, i + 2)][1]], [0, u, 0], hex);
  }
  // cladding panels with fine dark joints over a box
  function clad(g, at, x0, y0, x1, y1, z0, z1, hex, nx, ny, nz, joint) {
    const j = 0.009; bevel(g, at, x0 + 0.03, y0 + 0.03, x1 - 0.03, y1 - 0.03, z0, z1, joint || "#2a0a0c", 0.005);
    for (let k = 0; k < nz; k++) { const a = z0 + (z1 - z0) * k / nz + j, b = z0 + (z1 - z0) * (k + 1) / nz - j;
      for (let i = 0; i < nx; i++) { const p = x0 + (x1 - x0) * i / nx + (i ? j : 0), q = x0 + (x1 - x0) * (i + 1) / nx - (i < nx - 1 ? j : 0); bevel(g, at, p, y0, q, y0 + 0.035, a, b, hex, 0.008); bevel(g, at, p, y1 - 0.035, q, y1, a, b, hex, 0.008); }
      for (let i = 0; i < ny; i++) { const p = y0 + (y1 - y0) * i / ny + (i ? j : 0.036), q = y0 + (y1 - y0) * (i + 1) / ny - (i < ny - 1 ? j : 0.036); bevel(g, at, x0, p, x0 + 0.035, q, a, b, hex, 0.008); bevel(g, at, x1 - 0.035, p, x1, q, a, b, hex, 0.008); } }
  }
  return { tube, shape, bevel, clad };
}

export function buildEntrance(k) {
  const { GB, D, real, low, root, ext, gloss, steel, pane, glz, lampG, leaf, roadG, paver, V, L, dirL, matte, canvasTex, leafCard, crown, words, board, K, signs } = k;
  const { tube, shape, bevel, clad } = K, W = (x, y) => [x, y], RED = "#b3141c", M = new THREE.Matrix4();
  const box = (g, x0, y0, x1, y1, z0, z1, hex, b) => bevel(g, W, x0, y0, x1, y1, z0, z1, hex, b), lbox = (g, x0, y0, x1, y1, z0, z1, hex, b) => bevel(g, (x, y) => L(x, y), x0, y0, x1, y1, z0, z1, hex, b);

  // letters that stand off the surface: the same cut-out drawn in layers one behind the other
  function letters(w, h, px, lines, x, y, z, ry, deep, glow) {
    const t = canvasTex(Math.round(px * w / h), px, (g, W2, H2) => { g.clearRect(0, 0, W2, H2); g.textAlign = "center"; g.textBaseline = "middle"; for (const [s, yy, size, col, f, sp] of lines) { let q = size * H2; g.letterSpacing = (sp || 0) * q + "px"; g.font = (f || "700") + " " + q + "px 'Source Serif 4', Georgia, serif"; const m = g.measureText(s).width; if (m > W2 * 0.96) { q *= W2 * 0.96 / m; g.font = (f || "700") + " " + q + "px 'Source Serif 4', Georgia, serif"; } g.fillStyle = col; g.fillText(s, W2 / 2, yy * H2); } });
    const grp = new THREE.Group(), face = matte({ map: t, alphaTest: 0.5, emissiveMap: t, emissive: "#ffffff", emissiveIntensity: 0 }), side = matte({ map: t, alphaTest: 0.5, color: "#8d8a86" }), n = low ? 2 : 6; signs.push(face); face.userData.glow = glow || 1;
    for (let i = 0; i < n; i++) { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), i === n - 1 ? face : side); q.position.z = deep * (i + 1) / n; q.castShadow = i === 0; q.receiveShadow = true; grp.add(q); }
    grp.position.set(x, y, z); grp.rotation.y = ry; root.add(grp); return grp;
  }

  /* ---------------------------------------------------------------- the red portal */
  const gx = D.gate.x, ZA = 10564, ZB = 10575.6;
  for (const z of [ZA, ZB]) {
    box(ext, gx - 0.78, z - 0.88, gx + 0.78, z + 0.88, 0, 0.12, "#5b5d60", 0.02); box(gloss, gx - 0.74, z - 0.84, gx + 0.74, z + 0.84, 0.12, 0.62, "#2b2d30", 0.015);      // granite foot
    clad(gloss, W, gx - 0.7, z - 0.8, gx + 0.7, z + 0.8, 0.62, 5.02, RED, 1, 1, 4); box(steel, gx - 0.715, z - 0.815, gx + 0.715, z + 0.815, 0.62, 0.68, "#c9ccd0", 0.01);
  }
  clad(gloss, W, gx - 0.7, 10562.8, gx + 0.7, 10576.8, 5.02, 7.36, RED, 1, 10, 2); box(gloss, gx - 0.78, 10562.7, gx + 0.78, 10576.9, 7.36, 7.5, "#f2f0ec", 0.02); box(gloss, gx - 0.74, 10562.76, gx + 0.74, 10576.84, 4.94, 5.02, "#f2f0ec", 0.01);
  for (let i = 0; i < 7; i++) { const z = 10565.9 + i * 1.3; shape(steel, new THREE.CylinderGeometry(0.11, 0.11, 0.03, 16), M.makeTranslation(gx, 4.93, z), "#c9ccd0"); shape(lampG, new THREE.CircleGeometry(0.085, 16).rotateX(Math.PI / 2), M.makeTranslation(gx, 4.91, z), "#ffffff"); }
  for (const s of [-1, 1]) {
    letters(11.6, 2, 512, [["Graphic Era", 0.27, 0.42, "#ffffff"], ["HILL UNIVERSITY", 0.65, 0.23, "#ffffff", "700", 0.06], ["HALDWANI CAMPUS", 0.9, 0.14, "#ffe9c9", "600", 0.12]], gx + s * 0.7, 6.2, 10569.8, s * Math.PI / 2, 0.06);
    for (const z of [10565.4, 10569.8, 10574.2]) { tube(steel, [gx + s * 0.7, 7.5, z], [gx + s * 1.35, 7.75, z], 0.018, "#3a3d41", 6); M.makeRotationFromEuler(new THREE.Euler(0, 0, s * 0.9)).setPosition(gx + s * 1.4, 7.72, z); shape(steel, new THREE.BoxGeometry(0.2, 0.06, 0.3), M, "#2a2c30"); }        // the lamps that light the lettering
  }
  // camera on the corner of the portal, and a round clock-like ring plate on each pillar face
  for (const z of [ZA + 0.3, ZB - 0.3]) { tube(steel, [gx - 0.7, 4.4, z], [gx - 1, 4.45, z], 0.02, "#e8e8e6", 6); tube(steel, [gx - 1.22, 4.36, z], [gx - 0.94, 4.46, z], 0.05, "#ecebe7", 10); }

  /* gate leaves swung open: steel tube frame, pressed sheet below, bars with spear points above, ring emblem */
  for (const z of [10564.95, 10574.55]) {
    const x0 = 713.75, x1 = 718.15, BK = "#1b1c1f", hi = 3.15; for (const x of [x0, (x0 + x1) / 2, x1]) tube(steel, [x, 0.12, z], [x, hi + 0.1, z], 0.05, BK, 10); for (const y of [0.17, 1.25, hi - 0.3]) tube(steel, [x0, y, z], [x1, y, z], 0.04, BK, 8);
    box(steel, x0 + 0.04, z - 0.012, x1 - 0.04, z + 0.012, 0.18, 1.24, "#202226", 0.002); for (let i = 0; i < 14; i++) box(steel, x0 + 0.2 + i * 0.3, z - 0.028, x0 + 0.3 + i * 0.3, z + 0.028, 0.26, 1.16, "#26282d", 0.012);
    for (let i = 1; i < 34; i++) { const x = x0 + i * (x1 - x0) / 34, top = hi + (i % 2 ? 0.02 : 0.14); tube(steel, [x, 1.25, z], [x, top, z], 0.011, BK, 5); if (!low) tube(steel, [x, top, z], [x, top + 0.12, z], 0.022, "#b99a4a", 5, 0.001); }
    for (const c of [(x0 * 3 + x1) / 4, (x0 + x1 * 3) / 4]) { M.makeTranslation(c, 2.05, z); shape(steel, new THREE.TorusGeometry(0.52, 0.035, 8, 36), M, "#d9dadb"); shape(steel, new THREE.TorusGeometry(0.34, 0.018, 6, 30), M, "#b99a4a"); }
    for (const y of [0.5, 2.6]) tube(steel, [x1 + 0.04, y - 0.1, z], [x1 + 0.04, y + 0.1, z], 0.07, BK, 10); M.makeRotationX(0).setPosition(x0 + 0.1, 0.07, z); shape(steel, new THREE.CylinderGeometry(0.07, 0.07, 0.05, 14).rotateX(Math.PI / 2), M, "#3b3d41");
  }

  /* guard cabin */
  {
    const x0 = 713.6, y0 = 10562.8, x1 = 717.6, y1 = 10564.4, WH = "#f1efe9";
    box(ext, x0 - 0.12, y0 - 0.12, x1 + 0.12, y1 + 0.12, 0, 0.16, "#77797b", 0.02); box(ext, x0, y0, x1, y1, 0.16, 2.75, WH, 0.02); box(gloss, x0 - 0.012, y0 - 0.012, x1 + 0.012, y1 + 0.012, 0.16, 0.95, "#8f2a2c", 0.004);
    box(ext, x0 - 0.45, y0 - 0.35, x1 + 0.45, y1 + 0.45, 2.75, 2.93, "#e9e6df", 0.02); box(ext, x0 - 0.45, y0 - 0.35, x1 + 0.45, y1 + 0.45, 2.93, 3.02, RED, 0.01);
    const win = (a, b, z, out) => { box(steel, a, z - 0.05, b, z + 0.05, 1.08, 2.28, "#dfe2e5", 0.01); for (const [p, q] of [[a + 0.06, (a + b) / 2 - 0.02], [(a + b) / 2 + 0.02, b - 0.06]]) box(glz, p, z - 0.058, q, z + 0.058, 1.14, 2.22, "#1d2730", 0.002); box(ext, a - 0.08, z + (out > 0 ? 0 : -0.14), b + 0.08, z + (out > 0 ? 0.14 : 0), 1.0, 1.06, "#cfccc4", 0.01); };
    win(x0 + 0.5, x0 + 2.1, y1, 1); box(steel, x0 - 0.05, y0 + 0.35, x0 + 0.05, y1 - 0.3, 0.16, 2.25, "#dfe2e5", 0.01); box(glz, x0 - 0.058, y0 + 0.43, x0 + 0.058, y1 - 0.38, 0.95, 2.17, "#1d2730", 0.002); box(gloss, x0 - 0.056, y0 + 0.43, x0 + 0.056, y1 - 0.38, 0.22, 0.9, "#b9bdc1", 0.004);
    box(gloss, x1 - 0.95, y1, x1 - 0.2, y1 + 0.26, 1.9, 2.4, "#e7e7e3", 0.03); for (let i = 0; i < 8; i++) box(steel, x1 - 0.9, y1 + 0.255, x1 - 0.4, y1 + 0.27, 1.96 + i * 0.05, 1.98 + i * 0.05, "#8d9196", 0.002);
    board(1.5, 0.34, 96, words("#17243A", [["SECURITY", 0.54, 0.62, "#ffffff"]]), x0 + 1.3, 2.52, y1 + 0.02, 0, 1);
    // board with the visitors' rules on two posts, and the speed limit
    for (const z of [10576.4, 10577.9]) tube(steel, [712.4, 0, z], [712.4, 2.4, z], 0.035, "#8e9297", 8); board(1.7, 1.1, 320, words("#f6f5f1", [["VISITORS", 0.17, 0.17, "#b3141c"], ["Please report at the gate", 0.4, 0.105, "#17181b", "600"], ["and carry an identity card", 0.56, 0.105, "#17181b", "600"], ["Wear a helmet. Drive slowly.", 0.8, 0.1, "#17243A", "600"]]), 712.46, 1.78, 10577.15, 1, 0);
    tube(steel, [722.6, 0, 10577.6], [722.6, 2.5, 10577.6], 0.032, "#8e9297", 8); const s = canvasTex(256, 256, (g) => { g.clearRect(0, 0, 256, 256); g.fillStyle = "#c01822"; g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(128, 128, 94, 0, 7); g.fill(); g.fillStyle = "#111"; g.font = "800 116px 'Public Sans', Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("20", 128, 136); });
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.34, 32), matte({ map: s })); d.position.set(722.64, 2.35, 10577.6); d.rotation.y = Math.PI / 2; d.castShadow = true; root.add(d); const bk = new THREE.Mesh(new THREE.CircleGeometry(0.34, 32), matte({ color: "#9a9ea3" })); bk.position.set(722.56, 2.35, 10577.6); bk.rotation.y = -Math.PI / 2; root.add(bk);
  }

  /* boom barrier, raised; speed breaker; arrows and the stop line */
  {
    const bx = 711.2, bz = 10564.6; box(gloss, bx - 0.2, bz - 0.2, bx + 0.2, bz + 0.2, 0, 1.06, "#e5a21b", 0.03); box(steel, bx - 0.215, bz - 0.215, bx + 0.215, bz + 0.215, 0, 0.1, "#2a2c30", 0.01); const a = 1.36; for (let i = 0; i < 9; i++) tube(gloss, [bx, 0.92 + Math.sin(a) * i * 0.56, bz + 0.1 + Math.cos(a) * i * 0.56], [bx, 0.92 + Math.sin(a) * (i + 1) * 0.56, bz + 0.1 + Math.cos(a) * (i + 1) * 0.56], 0.045, i % 2 ? "#f2f0ec" : "#c01822", 8);
    const z0 = 10565.1, z1 = 10574.5, n = 24; for (let i = 0; i < n; i++) { const a0 = z0 + (z1 - z0) * i / n, a1 = z0 + (z1 - z0) * (i + 1) / n, col = i % 2 ? "#d9a81e" : "#1f2124", P = [[-0.24, 0.034], [-0.14, 0.075], [0, 0.092], [0.14, 0.075], [0.24, 0.034]]; for (let j = 0; j < 4; j++) { const [u, h] = P[j], [w, e] = P[j + 1]; roadG.quad([721.6 + u, h, a0], [721.6 + w, e, a0], [721.6 + w, e, a1], [721.6 + u, h, a1], [-(e - h) * 4, 1, 0], col); } }
    const mark = (x0, y0, x1, y1) => roadG.quad([x0, 0.045, y0], [x1, 0.045, y0], [x1, 0.045, y1], [x0, 0.045, y1], [0, 1, 0], "#dcd8ca"); mark(709.6, 10563.6, 709.9, 10571.2);
    for (const [x, z, s] of [[704.5, 10565, -1], [706.5, 10569.4, 1]]) { mark(Math.min(x, x + s * 1.8), z - 0.08, Math.max(x, x + s * 1.8), z + 0.08); const t = x + s * 1.8; roadG.quad([t, 0.045, z - 0.28], [t, 0.045, z + 0.28], [t + s * 0.75, 0.045, z], [t + s * 0.75, 0.045, z], [0, 1, 0], "#dcd8ca"); }
    for (let x = 688; x < 703; x += 3.4) mark(x, 10566.95, x + 1.6, 10567.07);
  }

  /* footpath beside the drive, bollards with a chain, and the bridge over the canal */
  {
    const y0 = 10572, y1 = 10573.7, x0 = 702, x1 = 711.4; paver.quad([x0, 0.15, y0], [x1, 0.15, y0], [x1, 0.15, y1], [x0, 0.15, y1], [0, 1, 0], "#ffffff", [x0 * 0.35, y0 * 0.35, x1 * 0.35, y0 * 0.35, x1 * 0.35, y1 * 0.35, x0 * 0.35, y1 * 0.35]);
    for (let x = x0; x < x1 - 0.1; x += 0.94) { box(ext, x, y0 - 0.16, x + 0.92, y0, 0, 0.17, "#c9c5bb", 0.025); box(ext, x, y1, x + 0.92, y1 + 0.1, 0, 0.16, "#bdb9ae", 0.02); } box(ext, x1, y0 - 0.16, x1 + 0.14, y1 + 0.1, 0, 0.17, "#c9c5bb", 0.025);
    for (let i = 0; i < 6; i++) { const x = x0 + 0.5 + i * 2, z = y0 + 0.22; tube(steel, [x, 0.14, z], [x, 0.92, z], 0.05, "#d7d9db", 12); shape(steel, new THREE.SphereGeometry(0.062, 12, 8), M.makeTranslation(x, 0.95, z), "#d7d9db"); tube(steel, [x, 0.7, z], [x, 0.76, z], 0.053, "#b3141c", 12); if (i < 5) for (let j = 0; j < 8; j++) { const s = (t) => 0.82 - Math.sin(t * Math.PI) * 0.16; tube(steel, [x + j * 0.25, s(j / 8), z], [x + (j + 1) * 0.25, s((j + 1) / 8), z], 0.012, "#8e9297", 5); } }
    for (const z of [10562.1, 10577.4]) { box(ext, 722.6, z - 0.16, 727.2, z + 0.16, 0, 0.42, "#b9b5aa", 0.03); for (let i = 0; i < 5; i++) { const x = 722.9 + i * 1; tube(steel, [x, 0.42, z], [x, 1.15, z], 0.03, i % 2 ? "#1f2124" : "#d9a81e", 8); } for (const y of [0.78, 1.15]) tube(steel, [722.8, y, z], [727, y, z], 0.026, "#d9a81e", 8); }
  }

  /* flower beds either side of the portal: brick edge, soil, low shrubs and marigolds */
  const bed = (x0, y0, x1, y1, seed) => {
    const t = 0.13, BR = "#9c5743"; box(ext, x0, y0, x1, y0 + t, 0, 0.3, BR, 0.02); box(ext, x0, y1 - t, x1, y1, 0, 0.3, BR, 0.02); box(ext, x0, y0 + t, x0 + t, y1 - t, 0, 0.3, BR, 0.02); box(ext, x1 - t, y0 + t, x1, y1 - t, 0, 0.3, BR, 0.02); box(ext, x0 + t, y0 + t, x1 - t, y1 - t, 0, 0.22, "#4a3726", 0.01);
    const R = (i) => { const s = Math.sin(i * 91.7 + seed * 37.1) * 43758.5; return s - Math.floor(s); }, n = low ? 14 : 46; for (let i = 0; i < n; i++) { const x = x0 + 0.3 + R(i) * (x1 - x0 - 0.6), z = y0 + 0.3 + R(i + 200) * (y1 - y0 - 0.6), h = 0.22 + R(i + 400) * 0.22; leafCard(leaf, x, 0.22 + h * 0.5, z, 0.5, h * 1.5, R(i + 600) * 6.28, 0.25, [x, 0, z], i % 3 ? "#5f8a3a" : "#4e7a34"); if (!low) for (let j = 0; j < 3; j++) { const fx = x + (R(i * 7 + j) - 0.5) * 0.3, fz = z + (R(i * 5 + j + 50) - 0.5) * 0.3; shape(ext, FL, M.makeScale(0.045, 0.03, 0.045).setPosition(fx, 0.26 + h, fz), ["#e8890f", "#f2b61c", "#c8243a"][(i + j) % 3]); } }
  }, FL = new THREE.IcosahedronGeometry(1, 1);
  bed(720.2, 10561, 722.4, 10563, 1); bed(720.2, 10576.6, 722.4, 10578.6, 2); bed(702.2, 10573.95, 711, 10575.2, 3);

  /* ---------------------------------------------------------------- porch of the main building: clad piers, glazed front, stone floor, lights in the ceiling */
  {
    const p = D.porch, at = (x, y) => L(x, y), WH = "#f6f4ef", J = "#8e8b85", [z0, z1] = p.y;
    for (const q of p.piers) { clad(gloss, at, q[0], q[1], q[2], q[3], 0.5, z0, WH, 2, 2, 4, J); lbox(gloss, q[0] - 0.05, q[1] - 0.05, q[2] + 0.05, q[3] + 0.05, 0, 0.5, "#26282b", 0.02); lbox(steel, q[0] - 0.015, q[1] - 0.015, q[2] + 0.015, q[3] + 0.015, 0.5, 0.53, "#c9ccd0", 0.005); }
    clad(gloss, at, p.x1 - 0.5, p.y0, p.x1, p.y1, z0, z1, WH, 1, 9, 2, J); clad(gloss, at, p.x0, p.y0, p.x1 - 0.5, p.y0 + 0.5, z0, z1, WH, 7, 1, 2, J); clad(gloss, at, p.x0, p.y1 - 0.5, p.x1 - 0.5, p.y1, z0, z1, WH, 7, 1, 2, J);
    lbox(gloss, p.x0, p.y0 - 0.05, p.x1 + 0.05, p.y1 + 0.05, z1, z1 + 0.14, "#e2dfd8", 0.03); for (const r of [[p.x1 - 0.06, p.y0 - 0.02, p.x1 + 0.02, p.y1 + 0.02], [p.x0, p.y0 - 0.02, p.x1 - 0.06, p.y0 + 0.06], [p.x0, p.y1 - 0.06, p.x1 - 0.06, p.y1 + 0.02]]) lbox(gloss, ...r, z0 - 0.07, z0, "#b3141c", 0.01);   // a red line around the edge only, so the timber ceiling shows
    // boarded ceiling with round lights
    for (let y = p.y0 + 0.5, i = 0; y < p.y1 - 0.6; y += 0.5, i++) lbox(ext, p.x0, y + 0.01, p.x1 - 0.5, y + 0.49, z0 + 0.28, z0 + 0.34, i % 2 ? "#a77a4e" : "#b08457", 0.008);
    for (const x of [3.4, 6.4, 9.4]) for (const y of [44, 47, 50, 53]) { const w = L(x, y + 1); shape(steel, new THREE.CylinderGeometry(0.16, 0.16, 0.04, 18), M.makeTranslation(w[0], z0 + 0.27, w[1]), "#d7d9db"); shape(lampG, new THREE.CircleGeometry(0.13, 18).rotateX(Math.PI / 2), M.makeTranslation(w[0], z0 + 0.245, w[1]), "#ffffff"); }
    // glazed front on both sides of the doorway, and over it
    const X = 1.08, bars = (a, b, top) => { lbox(pane, X, a, X + 0.02, b, 0.14, top, "#9fb8bd", 0.001); for (const y of [a, (a + b) / 2, b]) lbox(steel, X - 0.04, y - 0.035, X + 0.08, y + 0.035, 0, top, "#34383d", 0.006); for (const z of [0.1, 2.5, top]) lbox(steel, X - 0.04, a, X + 0.08, b, z - 0.045, z + 0.045, "#34383d", 0.006); };
    bars(44.2, 47.4, 3.55); bars(52.6, 55.8, 3.55); lbox(gloss, X - 0.05, 43.9, X + 0.14, 56.1, 3.6, 4.35, "#b3141c", 0.02);
    for (const [a, b] of [[45.7, 47.35], [52.65, 54.3]]) { lbox(pane, X + 0.1, a, X + 0.13, b, 0.06, 2.46, "#a9c6ca", 0.001); for (const y of [a + 0.08, b - 0.08]) tube(steel, V([X + 0.17, y], 0.8), V([X + 0.17, y], 1.6), 0.016, "#d7d9db", 8); }         // the door leaves, slid open
    const w = L(X + 0.16, 50), n = dirL(1, 0); letters(6.6, 0.56, 160, [["Graphic Era Hill University", 0.54, 0.74, "#ffffff"]], w[0], 3.98, w[1], Math.atan2(n[0], n[2]), 0.03);
    letters(9.6, 2, 512, [["Graphic Era", 0.27, 0.4, "#b3141c"], ["Hill University", 0.62, 0.32, "#17181b"], ["HALDWANI CAMPUS", 0.89, 0.13, "#b3141c", "600", 0.1]], ...((q) => [q[0], 6.78, q[1]])(L(p.x1 + 0.01, 49.5)), Math.atan2(n[0], n[2]), 0.07);
    const m = dirL(0, -1); letters(7.4, 1.6, 420, [["Graphic Era", 0.27, 0.4, "#b3141c"], ["Hill University", 0.62, 0.32, "#17181b"], ["HALDWANI CAMPUS", 0.89, 0.13, "#b3141c", "600", 0.1]], ...((q) => [q[0], 6.8, q[1]])(L(7, p.y0 - 0.01)), Math.atan2(m[0], m[2]), 0.07);
    // two shallow steps of dark stone under the porch floor
    lbox(gloss, 1, 41.2, 13.3, 57.8, 0, 0.055, "#4a4c50", 0.01); for (let i = 0; i < 12; i++) for (let j = 0; j < 16; j++) lbox(gloss, 1.04 + i * 1.02, 41.26 + j * 1.032, 2.03 + i * 1.02, 42.27 + j * 1.032, 0.05, 0.062, (i * 7 + j * 5) % 4 ? "#cfc9bd" : "#c2bbae", 0.003);
    for (const y of [43.3, 56.7]) { lbox(gloss, 1.3, y - 0.36, 2.02, y + 0.36, 0, 0.62, "#f2f0ec", 0.05); const c = L(1.66, y); crown(leaf, c[0], 1.1, c[1], 0.42, 0.55, low ? 8 : 20, 0.5, "#5d8a3c", y); }
  }
}
