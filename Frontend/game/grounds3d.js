/* Haldwani Drive: draws the outdoor campus planned in grounds.js: roads and their markings, paths, the paved corner with its bays, beds,
   hedges, street furniture and signs, the Admission Office and the fittings on the outside of the buildings.
   It fills the same merged meshes as campus3d.js, plus a few of its own (paint, marks on the ground, flowers, sign plates). */
import * as THREE from "three";

export function buildGrounds(k) {
  const { GB, D, real, low, root, forest, put, ext, gloss, steel, pane, glz, lampG, leaf, hedge, sf, shiny, stoneMat, roadMat, matte, canvasTex, leafCard, crown, words, board, boxW, K, V, L, B, windows, hip, arcade, pools, boards } = k;
  const G = D.grounds, { tube, shape, bevel } = K, W = (x, y) => [x, y], M = () => new THREE.Matrix4(), WHITE = "#f8f7f3", MAROON = "#742327";
  const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
  const turn = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a); return (u, v) => [x + c * u - s * v, y + s * u + c * v]; };
  const ball = new THREE.SphereGeometry(1, low ? 12 : 20, low ? 8 : 14), drum = new THREE.CylinderGeometry(1, 1, 1, low ? 12 : 20);
  const put3 = (g, geo, x, y, z, sx, sy, sz, hex) => shape(g, geo, M().makeScale(sx, sy, sz).setPosition(x, y, z), hex);

  /* ---- ribbons that follow a line, with proper joins at the corners */
  const normal = (q, r) => { const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; return [-(r[1] - q[1]) / l, (r[0] - q[0]) / l]; };
  function edge(p, i, d) {
    const a = p[i - 1], b = p[i], c = p[i + 1]; let m;
    if (!a) m = normal(b, c); else if (!c) m = normal(a, b);
    else { const u = normal(a, b), v = normal(b, c), s = [u[0] + v[0], u[1] + v[1]], l = Math.hypot(s[0], s[1]) || 1, t = [s[0] / l, s[1] / l], f = 1 / Math.max(0.5, t[0] * u[0] + t[1] * u[1]); m = [t[0] * f, t[1] * f]; }
    return [b[0] + m[0] * d, b[1] + m[1] * d];
  }
  const UP = [0, 1, 0], at3 = (p, y) => [p[0], y, p[1]];
  function ribbon(g, p, d0, d1, y, hex, uv) { uv = uv || 0.25; for (let i = 1; i < p.length; i++) { const q = [edge(p, i - 1, d0), edge(p, i, d0), edge(p, i, d1), edge(p, i - 1, d1)]; g.quad(...q.map((v) => at3(v, y)), UP, hex, q.flatMap((v) => [v[0] * uv, v[1] * uv])); } }
  function kerb(g, p, d, w, h, hex) {
    ribbon(g, p, d - w / 2, d + w / 2, h, hex);
    for (let i = 1; i < p.length; i++) for (const s of [-1, 1]) { const a = edge(p, i - 1, d + s * w / 2), b = edge(p, i, d + s * w / 2), n = normal(a, b); g.quad(at3(a, 0), at3(b, 0), at3(b, h), at3(a, h), [n[0] * s, 0, n[1] * s], hex); }
  }
  const cut = (p, s0, s1, st) => { const o = []; for (let s = s0; s < s1; s += st || 2) o.push(G.at(p, s).slice(0, 2)); o.push(G.at(p, s1).slice(0, 2)); return o; };
  const quadAt = (g, f, u0, v0, u1, v1, y, hex) => { const q = [f(u0, v0), f(u1, v0), f(u1, v1), f(u0, v1)]; g.quad(...q.map((v) => at3(v, y)), UP, hex, q.flatMap((v) => [v[0] * 0.5, v[1] * 0.5])); };

  const tar = new GB(), slab = new GB(), zig = new GB(), soil = new GB(), paint = new GB(), mark = new GB(), bloom = new GB(), plate = new GB(), curbs = new GB();
  const main = G.roads[0].p, side = G.roads[1].p, ML = G.len(main), SL = G.len(side), TAR = real ? "#5d5f62" : "#77797b", RY = 0.056, PAINT = "#ecebe4", YEL = "#e2b62c";

  /* ---- worn paint, and the marks on the ground */
  const wear = canvasTex(512, 512, (g, w) => { g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, w); g.globalCompositeOperation = "destination-out"; for (let i = 0; i < 2600; i++) { g.globalAlpha = 0.25 + hash(i, 5) * 0.6; const r = 0.5 + Math.pow(hash(i, 3), 4) * 7; g.beginPath(); g.ellipse(hash(i, 1) * w, hash(i, 2) * w, r, r * 0.6, hash(i, 4) * 3, 0, 7); g.fill(); } }, true);
  const CELL = { crack: 0, patch: 1, hole: 2, grate: 3, oil: 4, P: 5, bike: 6, chair: 7 };
  const marks = canvasTex(2048, 256, (g) => {
    const cell = (i, f) => { g.save(); g.beginPath(); g.rect(i * 256, 0, 256, 256); g.clip(); g.translate(i * 256, 0); f(); g.restore(); };
    cell(0, () => {
      g.strokeStyle = "rgba(18,18,20,.8)"; g.lineCap = "round";
      const walk = (x, y, a, n, w) => { for (let i = 0; i < n; i++) { const b = a + (hash(i, x) - 0.5) * 1.5, X = x + Math.cos(b) * 13, Y = y + Math.sin(b) * 13; g.lineWidth = w * (1 - i / n * 0.6); g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); if (w > 1.8 && i % 4 === 2) walk(X, Y, a + (hash(i, 9) < 0.5 ? 1.1 : -1.1), 5, 1.5); x = X; y = Y; } };
      walk(12, 120, 0.05, 17, 2.8);
    });
    cell(1, () => { g.fillStyle = "rgba(38,39,42,.5)"; g.beginPath(); for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283, q = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), r = 100 / q * (0.93 + hash(i, 3) * 0.1); g[i ? "lineTo" : "moveTo"](128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } g.closePath(); g.fill(); g.strokeStyle = "rgba(14,14,16,.7)"; g.lineWidth = 5; g.stroke(); });
    cell(2, () => { g.fillStyle = "#4a4b4d"; g.beginPath(); g.arc(128, 128, 118, 0, 7); g.fill(); g.fillStyle = "#34363a"; g.beginPath(); g.arc(128, 128, 100, 0, 7); g.fill(); g.strokeStyle = "#5c5f64"; g.lineWidth = 7; for (let i = -4; i < 5; i++) { const h = Math.sqrt(9200 - (i * 20) ** 2); g.beginPath(); g.moveTo(128 + i * 20, 128 - h); g.lineTo(128 + i * 20, 128 + h); g.stroke(); } g.fillStyle = "#17181a"; for (const s of [-1, 1]) g.fillRect(118 + s * 62, 120, 20, 16); g.strokeStyle = "#17181a"; g.lineWidth = 4; g.beginPath(); g.arc(128, 128, 101, 0, 7); g.stroke(); });
    cell(3, () => { g.fillStyle = "#5a5c5f"; g.fillRect(6, 40, 244, 176); g.fillStyle = "#0d0e10"; for (let i = 0; i < 11; i++) g.fillRect(20 + i * 20, 56, 11, 144); g.strokeStyle = "#333538"; g.lineWidth = 5; g.strokeRect(8, 42, 240, 172); });
    cell(4, () => { for (let i = 0; i < 9; i++) { const x = 128 + (hash(i, 1) - 0.5) * 110, y = 128 + (hash(i, 2) - 0.5) * 100, r = 24 + hash(i, 3) * 44, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, "rgba(16,15,18,.42)"); q.addColorStop(1, "rgba(16,15,18,0)"); g.fillStyle = q; g.fillRect(0, 0, 256, 256); } });
    const ink = () => { g.strokeStyle = g.fillStyle = "#f4f3ec"; g.lineWidth = 15; g.lineCap = g.lineJoin = "round"; };
    cell(5, () => { ink(); g.font = "800 210px 'Public Sans', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("P", 128, 140); });
    cell(6, () => { ink(); for (const x of [62, 194]) { g.beginPath(); g.arc(x, 160, 40, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(62, 160); g.lineTo(100, 98); g.lineTo(164, 98); g.lineTo(128, 160); g.closePath(); g.moveTo(194, 160); g.lineTo(158, 74); g.lineTo(184, 70); g.moveTo(84, 84); g.lineTo(112, 84); g.stroke(); });
    cell(7, () => { g.fillStyle = "#1f4fa8"; g.fillRect(14, 14, 228, 228); ink(); g.beginPath(); g.arc(112, 52, 13, 0, 7); g.fill(); g.beginPath(); g.moveTo(112, 80); g.lineTo(116, 136); g.lineTo(164, 136); g.lineTo(184, 190); g.moveTo(114, 104); g.lineTo(152, 104); g.moveTo(92, 112); g.arc(116, 156, 48, 4, 0.7, true); g.stroke(); });
  });
  const decal = (n, x, y, a, w, h, yy) => { const u = CELL[n] / 8, f = turn(x, y, a), t = yy || RY + 0.005; mark.quad(at3(f(-w / 2, h / 2), t), at3(f(w / 2, h / 2), t), at3(f(w / 2, -h / 2), t), at3(f(-w / 2, -h / 2), t), UP, "#ffffff", [u + 0.002, 0, u + 0.123, 0, u + 0.123, 1, u + 0.002, 1]); };

  /* ---------------------------------------------------------------- roads */
  for (const r of G.roads) ribbon(tar, r.p, -r.w / 2, r.w / 2, RY, TAR);
  for (const s of [-1, 1]) {                          // dirt along the edge, and the edge line
    ribbon(tar, main, s * 3.05, s * 2.7, RY + 0.001, real ? "#4d4e50" : "#6b6d6f");
    for (const [a, b] of [[4, G.CORNER - 12], [G.CORNER + 30, ML - 4]]) ribbon(paint, cut(main, a, b, 4), s * 2.72, s * 2.62, RY + 0.006, PAINT);
  }
  const skip = (s, p) => G.bumps.concat(G.zebras).some((b) => { const q = G.at(p, s); return Math.hypot(q[0] - b[0], q[1] - b[1]) < 4.4; });
  for (let s = 12; s < ML - 6; s += 5) if (!skip(s + 1, main) && Math.abs(s - G.S0 + 4) > 5) ribbon(paint, cut(main, s, s + 2.2, 1.1), -0.06, 0.06, RY + 0.006, PAINT);
  function arrow(p, s, d, back, bend) {              // an arrow on the road, in the lane `d` metres right of the middle
    const q = G.at(p, s, d), f = turn(q[0], q[1], q[2] + (back ? Math.PI : 0)), y = RY + 0.006, tri = (a, b, c) => paint.quad(at3(f(...a), y), at3(f(...b), y), at3(f(...c), y), at3(f(...c), y), UP, PAINT, [a, b, c, c].flatMap((v) => [v[0] * 0.4, v[1] * 0.4]));
    quadAt(paint, f, -1.5, -0.07, 0.5, 0.07, y, PAINT);
    if (bend) { quadAt(paint, f, 0.36, Math.min(0, bend * 0.55), 0.5, Math.max(0, bend * 0.55), y, PAINT); tri([0.12, bend * 0.5], [0.74, bend * 0.5], [0.43, bend * 1.05]); } else tri([0.45, -0.3], [0.45, 0.3], [1.5, 0]);
  }
  // India drives on the left: coming in from the gate, the left lane is the one with d < 0
  for (const s of [22, 90, 170, 232, 290]) { arrow(main, s, -1.4, false); arrow(main, s + 9, 1.4, true); }
  for (const s of [G.S0 + 22, G.S0 + 58, G.S0 + 100]) { arrow(main, s, -1.4, false); arrow(main, s + 7, 1.4, true); }
  arrow(main, G.CORNER - 18, -1.4, false, -1); arrow(side, 14, -1.15, false); arrow(side, 22, 1.15, true); arrow(side, 92, -1.15, false); arrow(side, 100, 1.15, true);
  { const q = G.at(side, 4.4), f = turn(q[0], q[1], q[2]); for (let i = 0; i < 4; i++) quadAt(paint, f, 0, 0.35 + i * 0.52, 0.22, 0.7 + i * 0.52, RY + 0.008, PAINT); }      // give way where the side road meets the drive
  for (const z of G.zebras) {
    const f = turn(z[0], z[1], z[2]), h = z[3], e = z[4] / 2; for (let v = -h + 0.22; v < h - 0.3; v += 1) quadAt(paint, f, -e, v, e, v + 0.52, RY + 0.007, "#f3f2ec");
    for (const s of [-1, 1]) {
      quadAt(paint, f, s * (e + 0.95) - 0.13, s > 0 ? 0.12 : -h + 0.3, s * (e + 0.95) + 0.13, s > 0 ? h - 0.3 : -0.12, RY + 0.007, PAINT);
      const a = s > 0 ? h : -h - 0.8; quadAt(slab, f, -e - 0.2, a, e + 0.2, a + 0.8, RY + 0.002, "#b7b1a4"); for (let i = 0; i < 7; i++) quadAt(slab, f, -e + i * 0.4, s * (h + 0.28) - 0.14, -e + 0.3 + i * 0.4, s * (h + 0.28) + 0.14, 0.07, YEL);       // dropped kerb with yellow tactile blocks
    }
  }
  for (const b of G.bumps) {                          // rounded rubber speed breakers in yellow and black
    const f = turn(b[0], b[1], b[2]), n = Math.round(b[3] * 2 / 0.48), w = b[3] * 2 / n, N = 8, u = (t) => (t / N - 0.5) * b[4], h = (t) => RY + 0.075 * Math.sin(t / N * Math.PI);
    for (let i = 0; i < n; i++) for (let j = 0; j < N; j++) { const v0 = -b[3] + i * w, v1 = v0 + w, sl = -0.075 * Math.PI * Math.cos((j + 0.5) / N * Math.PI) / b[4], q = turn(0, 0, b[2])(sl, 0); slab.quad(at3(f(u(j), v0), h(j)), at3(f(u(j + 1), v0), h(j + 1)), at3(f(u(j + 1), v1), h(j + 1)), at3(f(u(j), v1), h(j)), [q[0], 1, q[1]], i % 2 ? "#2a2b2d" : YEL); }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) quadAt(paint, f, s * (1.3 + i * 0.6) - 0.09, -b[3] + 0.4, s * (1.3 + i * 0.6) + 0.09, b[3] - 0.4, RY + 0.006, PAINT);
  }
  for (let i = 0; i < 46; i++) { const s = 6 + (i + hash(i, 7) * 0.7) * (ML - 12) / 46, q = G.at(main, s, (hash(i, 2) - 0.5) * 4.2), n = hash(i, 3); if (!skip(s, main)) decal(n < 0.62 ? "crack" : n < 0.85 ? "oil" : "patch", q[0], q[1], q[2] + (n < 0.85 ? (hash(i, 4) - 0.5) * 2.4 : 0), 1.6 + hash(i, 5) * 1.5, 1.4 + hash(i, 6) * 1.2, RY + 0.003 + (i % 3) * 0.0006); }
  for (let i = 0; i < 12; i++) { const s = 8 + (i + hash(i, 17) * 0.6) * (SL - 20) / 12, q = G.at(side, s, (hash(i, 12) - 0.5) * 3); decal(i % 3 ? "crack" : "patch", q[0], q[1], i % 3 ? hash(i, 13) * 6 : q[2], 2, 1.7, RY + 0.003); }
  for (const s of [62, 138, 212, 300, G.S0 + 14, G.S0 + 92]) { const q = G.at(main, s, 0.75); decal("hole", q[0], q[1], q[2], 0.72, 0.72); }
  for (const s of [28, 76, 128, 176, 226, 272, 316]) for (const d of [-2.84, 2.84]) { const q = G.at(main, s, d); decal("grate", q[0], q[1], q[2], 0.62, 0.42); }
  for (const s of [G.S0 + 34, G.S0 + 76, G.S0 + 112]) { const q = G.at(main, s, 2.84); decal("grate", q[0], q[1], q[2], 0.62, 0.42); }

  for (const b of G.laybys) {                         // concrete slabs between the drive and the lawn, where the buses stand
    const n = Math.ceil(G.len(b.p) / 3), row = (i) => { const q = G.at(b.p, G.len(b.p) * i / n), r = G.at(main, G.where(main, q[0] + b.s * 4, q[1]), b.s * 3.0); return [[q[0], q[1]], [r[0], r[1]]]; };
    for (let i = 0, a = row(0); i < n; i++) { const c = row(i + 1), m = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], e = (p, q) => m(p, q, 0.012); slab.quad(at3(a[0], 0.053), at3(a[1], 0.053), at3(e(c[1], a[1]), 0.053), at3(e(c[0], a[0]), 0.053), UP, hash(i, 3) < 0.5 ? "#a39d92" : "#aaa499", [a[0], a[1], c[1], c[0]].flatMap((v) => [v[0] * 0.25, v[1] * 0.25])); slab.quad(at3(e(c[0], a[0]), 0.053), at3(e(c[1], a[1]), 0.053), at3(c[1], 0.053), at3(c[0], 0.053), UP, "#6d685f"); a = c; }
  }

  /* ---------------------------------------------------------------- footpaths */
  const JOINT = real ? "#9a948a" : "#bdb6a8";
  for (const p of G.paths) {
    ribbon(slab, p.p, -p.w / 2, p.w / 2, 0.062, real ? "#b3aca0" : "#cfc8ba"); const n = Math.floor(G.len(p.p) / 0.62);
    for (let i = 1; i < n; i++) { const q = G.at(p.p, i * 0.62), f = turn(q[0], q[1], q[2]); quadAt(slab, f, -0.012, -p.w / 2, 0.012, p.w / 2, 0.0655, JOINT); if (hash(i, p.w) < 0.12) quadAt(slab, f, 0.012, -p.w / 2, 0.608, p.w / 2, 0.064, "#a59d8f"); }
    ribbon(slab, p.p, -0.012, 0.012, 0.0655, JOINT); for (const s of [-1, 1]) kerb(curbs, p.p, s * (p.w / 2 + 0.05), 0.1, 0.075, "#cfc9bc");
  }
  for (const p of G.pads) for (let ring = 0; ring < 4; ring++) { const r0 = p.r * ring / 4, r1 = p.r * (ring + 1) / 4, n = 8 + ring * 8; for (let i = 0; i < n; i++) { const a = i / n * 6.283, b = (i + 0.94) / n * 6.283, q = (r, t) => [p.x + Math.cos(t) * r, 0.072, p.y + Math.sin(t) * r]; slab.quad(q(r0, a), q(r0, b), q(r1 - 0.03, b), q(r1 - 0.03, a), UP, (i + ring) % 2 ? "#b4725c" : "#d9ccb2"); } }

  /* ---------------------------------------------------------------- the paved corner: zigzag blocks, bays, planter */
  const zigTex = canvasTex(512, 512, (g, w) => {
    const s = w / 8, c = ["#7c3a36", "#d9c8a8", "#86423c", "#cdb994"];
    for (let r = -2; r < 10; r++) for (let i = 0; i < 8; i++) { const up = i % 2, x = i * s, y = r * s; g.fillStyle = c[((r % 4) + 4) % 4]; g.beginPath(); g.moveTo(x, y + (up ? 0 : s)); g.lineTo(x + s, y + (up ? s : 0)); g.lineTo(x + s, y + (up ? 2 * s : s)); g.lineTo(x, y + (up ? s : 2 * s)); g.closePath(); g.fill(); g.strokeStyle = "rgba(50,34,28,.5)"; g.lineWidth = 2.5; g.stroke(); }
    for (let i = 0; i < 900; i++) { g.fillStyle = hash(i, 1) < 0.5 ? "rgba(40,28,24,.09)" : "rgba(255,246,226,.08)"; g.fillRect(hash(i, 2) * w, hash(i, 3) * w, 14, 9); }
  }, true);
  const zigMat = real ? sf(shiny({ map: zigTex, vertexColors: true }), "concrete", { s: 0.5, k: 0.5, n: 1.2, out: true, mix: true }) : matte({ map: zigTex, vertexColors: true });
  const Z = G.plaza, ZIG = "#d8d4cc"; zig.quad(...Z.map((p) => at3(p, 0.05)), UP, ZIG, Z.flatMap((p) => [p[0] * 0.42, p[1] * 0.42]));
  for (const [x0, y0, x1, y1] of [[2.95, 0.5, 6.1, 39], [-21, -10.3, -13, 0]]) zig.quad(V([x0, y0], 0.06), V([x1, y0], 0.06), V([x1, y1], 0.06), V([x0, y1], 0.06), UP, ZIG, [x0, y0, x1, y0, x1, y1, x0, y1].map((v) => v * 0.42));      // the walk along the front and the north entrance, in the same blocks
  kerb(curbs, [Z[1], Z[0]], 0, 0.14, 0.066, "#cfc9bc");
  const line = (a, b, w) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); quadAt(paint, turn(a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0])), 0, -w / 2, l, w / 2, 0.057, "#f6f5ef"); };
  for (const b of G.bays) {
    const [p, q, r, s] = b.p;
    if (b.gate) { quadAt(slab, W, p[0] - 0.1, p[1], r[0], q[1], 0.058, "#a9a59b"); for (const y of [p[1], q[1]]) quadAt(paint, W, p[0], y - 0.03, r[0], y + 0.03, 0.063, "#f6f5ef"); continue; }
    if (b.k === "bike") { line(p, s, 0.06); line(q, r, 0.06); line(s, r, 0.06); continue; }
    line(p, s, 0.1); line(q, r, 0.1); line(s, r, 0.1); const f = turn(b.c[0], b.c[1], b.a); bevel(curbs, f, 1.98, -0.85, 2.12, 0.85, 0.05, 0.17, "#e6c52e", 0.02);
    if (b.k === "easy") decal("chair", b.c[0], b.c[1], b.a + Math.PI / 2, 1.5, 1.5, 0.059); else decal("oil", b.c[0], b.c[1], 0, 1.5, 1.5, 0.056);
  }
  { const b = G.bays[2]; decal("P", b.c[0], b.c[1], b.a + Math.PI / 2, 1.5, 1.5, 0.059); } for (const i of [8, 12, 18]) { const b = G.bays[i]; decal("bike", b.c[0] - 1.9, b.c[1], -Math.PI / 2, 1, 1, 0.059); }
  for (const [x, y, a] of G.busBays) { const f = turn(x, y, a); for (const v of [-1.65, 1.65]) quadAt(paint, f, -5.9, v - 0.06, 5.9, v + 0.06, RY + 0.006, YEL); for (const u of [-5.9, 5.8]) quadAt(paint, f, u, -1.65, u + 0.1, 1.65, RY + 0.006, YEL); }

  /* ---------------------------------------------------------------- planting */
  const petals = canvasTex(256, 128, (g) => { for (const o of [0, 128]) for (let i = 0; i < 19; i++) { const x = o + 14 + hash(i, 1) * 100, y = 14 + hash(i, 2) * 100, r = 8 + hash(i, 3) * 6; g.fillStyle = i % 5 ? "#ffffff" : "#d8d8d8"; for (let q = 0; q < 5; q++) { const a = q * 1.2566 + i; g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.62, r * 0.42, a, 0, 7); g.fill(); } g.fillStyle = "#caa02a"; g.beginPath(); g.arc(x, y, r * 0.3, 0, 7); g.fill(); } });
  function tuft(x, y, z, hex, s) { const q = hash(x, z); crown(leaf, x, y + s * 0.35, z, s * 0.62, s * 0.5, low ? 3 : 6, s * 0.95, q < 0.5 ? "#5f8a3a" : "#6f9840", q * 7); for (let i = 0; i < (low ? 2 : 4); i++) { const a = i * 1.57 + q * 6; leafCard(bloom, x + Math.cos(a) * s * 0.24, y + s * (0.62 + hash(i, x) * 0.25), z + Math.sin(a) * s * 0.24, s * 0.8, s * 0.8, a + 1.2, 0.9, [x, y - 0.2, z], hex); } }
  {                                                  // the eight-sided planter
    const P = G.planter, ring = (r, y0, y1, hex) => { for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * 6.283, b = (i + 1.5) / 8 * 6.283, p = (t, q) => [P.x + Math.cos(t) * q, P.y + Math.sin(t) * q], m = (a + b) / 2; ext.quad(at3(p(a, r), y0), at3(p(b, r), y0), at3(p(b, r), y1), at3(p(a, r), y1), [Math.cos(m), 0, Math.sin(m)], hex); ext.quad(at3(p(a, r), y1), at3(p(b, r), y1), at3(p(b, r - 0.3), y1), at3(p(a, r - 0.3), y1), UP, hex); soil.quad([P.x, 0.4, P.y], at3(p(a, r - 0.2), 0.4), at3(p(b, r - 0.2), 0.4), at3(p(b, r - 0.2), 0.4), UP, "#5b4332"); } };
    ring(P.r + 0.08, 0, 0.42, WHITE); ring(P.r + 0.16, 0.42, 0.5, "#a04c3f"); for (let i = 0; i < 14; i++) tuft(P.x + Math.cos(i * 0.449) * 1.2, 0.42, P.y + Math.sin(i * 0.449) * 1.2, i % 3 ? "#d8982a" : "#c9344a", 0.34);
  }
  const wood = [];
  for (const b of G.beds) {
    const p = b.p, a = p[0], u = [p[1][0] - a[0], p[1][1] - a[1]], v = [p[3][0] - a[0], p[3][1] - a[1]], lu = Math.hypot(...u), lv = Math.hypot(...v), P = (s, t) => [a[0] + u[0] * s / lu + v[0] * t / lv, a[1] + u[1] * s / lu + v[1] * t / lv];
    soil.quad(...p.map((q) => at3(q, 0.13)), UP, "#5a4333", p.flatMap((q) => [q[0] * 0.6, q[1] * 0.6])); for (let i = 0; i < 4; i++) kerb(curbs, [p[i], p[(i + 1) % 4]], 0, 0.12, 0.2, b.k === "gold" ? "#e9e6dd" : "#a65a48");
    const long = Math.max(lu, lv), wide = Math.min(lu, lv), Q = (s, t) => lu > lv ? P(s, t) : P(t, s);
    if (b.k === "shrub") for (let s = 0.5, n = 0; s < long - 0.3; s += 0.95, n++) {           // golden and green shrubs, with a fuller bush every few
      const h = hash(s, long), q = Q(s, wide * 0.55 + (h - 0.5) * 0.2); if (n % 4 === 2 && forest) wood.push({ x: q[0], z: q[1], k: "bush", h: 0.95 + h * 0.4, w: 0.8, a: h * 40, c: h < 0.5 ? "#ffffff" : "#f1f5c8" }); else crown(leaf, q[0], 0.42, q[1], 0.5, 0.42 + h * 0.2, low ? 6 : 13, 0.62, n % 3 ? "#5d8738" : "#b3b63f", h * 9);
      if (n % 5 === 0) { const t = Q(s + 0.45, wide * 0.5); tuft(t[0], 0.12, t[1], ["#d24a6a", "#e6a92c", "#f2f0ea"][n % 3], 0.42); }
    } else for (let s = 0.25; s < long - 0.1; s += 0.42) for (let t = 0.24; t < wide - 0.1; t += 0.36) { const q = Q(s + (hash(s, t) - 0.5) * 0.14, t + (hash(t, s) - 0.5) * 0.1); if (b.k === "gold") crown(leaf, q[0], 0.3, q[1], 0.27, 0.24, low ? 3 : 7, 0.36, hash(s, 3) < 0.6 ? "#c9bf3c" : "#9fae3a", s); else tuft(q[0], 0.12, q[1], ["#e0a526", "#d4552c", "#c93a5c", "#f0ece4"][Math.floor(s / 2.2) % 4], 0.4); }
  }
  for (const [x, z, r] of G.balls) { put3(hedge, ball, x, r * 0.98, z, r * 0.86, r * 0.84, r * 0.86, "#34501f"); const n = low ? 30 : 110; for (let i = 0; i < n; i++) { const fy = 1 - 1.86 * (i + 0.5) / n, rr = Math.sqrt(1 - fy * fy), a = i * 2.39996; leafCard(leaf, x + Math.cos(a) * rr * r * 0.88, r * 0.98 + fy * r * 0.86, z + Math.sin(a) * rr * r * 0.88, r * 0.5, r * 0.5, a + 1.57, -fy * 1.1, [x, r, z], hash(i, x) < 0.3 ? "#93ad48" : "#62893a"); } }
  for (let s = 8; s < G.CORNER - 26; s += 5.5) { const q = G.at(main, s + hash(s, 2) * 3, (s / 5.5 | 0) % 2 ? 7.4 + hash(s, 6) * 0.6 : 4.7), h = hash(q[0], q[1]); if (!G.paved(q[0], q[1])) crown(leaf, q[0], 0.3 + h * 0.15, q[1], 0.55 + h * 0.35, 0.42 + h * 0.3, low ? 6 : 13, 0.75, h < 0.35 ? "#8a9a45" : "#587d38", h * 8); }   // undergrowth between the avenue trees

  /* ---------------------------------------------------------------- street furniture */
  const IRON = "#1b1c1e";
  for (const [x, z, a] of D.benches.concat(G.benches)) {   // black iron ends with curved arms, wooden slats
    const f = turn(x, z, a), y0 = D.floorAt(x, z, 0); for (let i = 0; i < 5; i++) bevel(ext, f, -0.17 + i * 0.095, -0.86, -0.09 + i * 0.095, 0.86, y0 + 0.43, y0 + 0.46, "#6f4a2f", 0.008);
    for (let i = 0; i < 4; i++) { const o = -0.21 - i * 0.035, h = y0 + 0.53 + i * 0.105; bevel(ext, f, o - 0.015, -0.86, o + 0.015, 0.86, h, h + 0.08, "#6f4a2f", 0.008); }
    for (const v of [-0.74, 0.74]) for (const l of [[[0.3, 0], [0.27, 0.43], [-0.2, 0.43], [-0.36, 0.98]], [[-0.27, 0.66], [0.05, 0.7], [0.24, 0.66], [0.31, 0.56], [0.27, 0.43]], [[-0.2, 0.43], [-0.3, 0]]]) for (let i = 1; i < l.length; i++) tube(steel, at3(f(l[i - 1][0], v), y0 + l[i - 1][1]), at3(f(l[i][0], v), y0 + l[i][1]), 0.02, IRON, 6);
  }
  for (const [x, z, a] of G.bins) {                  // a green and a blue bin hung on one frame
    const f = turn(x, z, a); for (const v of [-0.58, 0, 0.58]) tube(steel, at3(f(0, v), 0), at3(f(0, v), 1.02), 0.022, "#8d9399", 6); tube(steel, at3(f(0, -0.58), 1.02), at3(f(0, 0.58), 1.02), 0.022, "#8d9399", 6);
    for (const [v, c] of [[-0.29, "#2f7a3f"], [0.29, "#2563a8"]]) { const p = f(0, v); shape(gloss, new THREE.CylinderGeometry(0.22, 0.17, 0.62, 16), M().makeTranslation(p[0], 0.56, p[1]), c); put3(gloss, drum, p[0], 0.875, p[1], 0.235, 0.03, 0.235, c); put3(ext, drum, p[0], 0.893, p[1], 0.16, 0.008, 0.16, "#141517"); }
  }
  for (const [x, z] of G.globes) { shape(steel, new THREE.CylinderGeometry(0.09, 0.15, 0.3, 12), M().makeTranslation(x, 0.15, z), IRON); tube(steel, [x, 0.3, z], [x, 2.75, z], 0.045, IRON, 10, 0.035); put3(steel, drum, x, 1, z, 0.06, 0.05, 0.06, IRON); put3(steel, drum, x, 2.78, z, 0.1, 0.07, 0.1, IRON); put3(lampG, ball, x, 2.99, z, 0.2, 0.2, 0.2, "#ffffff"); pools.push([x, z]); }
  for (const [x, z] of G.tables) {                   // round tables under umbrellas, with three stools
    tube(steel, [x, 0, z], [x, 2.45, z], 0.025, "#d9dcdf", 8); put3(ext, drum, x, 0.74, z, 0.5, 0.04, 0.5, "#efece4"); put3(steel, drum, x, 0.03, z, 0.26, 0.06, 0.26, "#3c3f43");
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, b = (i + 1) / 8 * 6.283, p = (t, r, y) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r], m = (a + b) / 2, c = i % 2 ? "#f2efe6" : "#a8242c"; ext.quad(p(a, 1.25, 2.02), p(b, 1.25, 2.02), [x, 2.5, z], [x, 2.5, z], [Math.cos(m) * 0.35, 1, Math.sin(m) * 0.35], c); ext.quad(p(a, 1.25, 2.0), p(b, 1.25, 2.0), [x, 2.47, z], [x, 2.47, z], [0, -1, 0], c); ext.quad(p(a, 1.25, 2.02), p(b, 1.25, 2.02), p(b, 1.25, 1.88), p(a, 1.25, 1.88), [Math.cos(m), 0, Math.sin(m)], c); }
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + x, sx = x + Math.cos(a) * 0.78, sz = z + Math.sin(a) * 0.78; put3(gloss, drum, sx, 0.45, sz, 0.17, 0.035, 0.17, "#a8242c"); for (let q = 0; q < 3; q++) tube(steel, [sx + Math.cos(q * 2.1) * 0.09, 0.44, sz + Math.sin(q * 2.1) * 0.09], [sx + Math.cos(q * 2.1) * 0.17, 0, sz + Math.sin(q * 2.1) * 0.17], 0.012, "#3c3f43", 5); }
  }

  /* ---------------------------------------------------------------- one picture holds every small sign */
  const AT = low ? 512 : 1024, AW = AT * 2, PX = low ? 100 : 210, cv = document.createElement("canvas"); cv.width = AW; cv.height = AT; const cx = cv.getContext("2d"), slots = {}; let sx = 2, sy = 2, sh = 0; cx.fillStyle = "#8d9399"; cx.fillRect(0, 0, AW, AT);
  function slot(key, w, h, draw) {
    if (slots[key]) return slots[key]; const pw = Math.round(w * PX), ph = Math.round(h * PX); if (sx + pw + 2 > AW) { sx = 2; sy += sh + 3; sh = 0; } if (sy + ph > AT) console.warn("sign sheet is full:", key);
    cx.save(); cx.translate(sx, sy); cx.beginPath(); cx.rect(0, 0, pw, ph); cx.clip(); cx.textAlign = "center"; cx.textBaseline = "middle"; draw(cx, pw, ph); cx.restore();
    const r = slots[key] = [sx / AW, 1 - (sy + ph) / AT, (sx + pw) / AW, 1 - sy / AT]; sx += pw + 3; sh = Math.max(sh, ph); return r;
  }
  function face(key, w, h, draw, x, y, z, a, off) { const r = slot(key, w, h, draw), c = Math.cos(a), s = Math.sin(a), q = (u, v) => [x + c * off + s * u, y + v, z + s * off - c * u]; plate.quad(q(-w / 2, -h / 2), q(w / 2, -h / 2), q(w / 2, h / 2), q(-w / 2, h / 2), [c, 0, s], "#ffffff", [r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]]); }
  const text = (g, t, x, y, size, col, w, weight) => { const F = (s) => (weight || 700) + " " + s + "px 'Public Sans', Arial, sans-serif"; g.font = F(size); const m = g.measureText(t).width; if (m > w) g.font = F(size * w / m); g.fillStyle = col; g.fillText(t, x, y); };
  const finger = (t, right) => (g, w, h) => {
    g.fillStyle = "#14532d"; g.fillRect(0, 0, w, h); g.strokeStyle = "#fff"; g.lineWidth = Math.max(1, h * 0.05); g.strokeRect(h * 0.08, h * 0.08, w - h * 0.16, h - h * 0.16); const X = right ? w - h * 0.6 : h * 0.6, d = right ? 1 : -1;
    g.lineWidth = h * 0.1; g.beginPath(); g.moveTo(X - d * h * 0.28, h / 2); g.lineTo(X + d * h * 0.24, h / 2); g.moveTo(X, h * 0.28); g.lineTo(X + d * h * 0.25, h / 2); g.lineTo(X, h * 0.72); g.stroke(); text(g, t, w / 2 - d * h * 0.36, h * 0.54, h * 0.5, "#ffffff", w - h * 1.6);
  };
  for (const p of G.posts) {
    tube(steel, [p.x, 0, p.y], [p.x, 2.95, p.y], 0.04, "#2b2d30", 10); put3(steel, ball, p.x, 2.98, p.y, 0.06, 0.06, 0.06, "#c9a13a"); put3(steel, drum, p.x, 0.05, p.y, 0.13, 0.1, 0.13, "#2b2d30");
    p.to.forEach(([t, x, y], i) => { const a = Math.atan2(y - p.y, x - p.x), h = 2.72 - i * 0.28, f = turn(p.x, p.y, a), m = f(0.66, 0); bevel(steel, f, 0.04, -0.012, 1.28, 0.012, h - 0.11, h + 0.11, "#14532d", 0.004); face(t + ">", 1.2, 0.2, finger(t, true), m[0], h, m[1], a + Math.PI / 2, 0.016); face(t + "<", 1.2, 0.2, finger(t, false), m[0], h, m[1], a - Math.PI / 2, 0.016); });
  }
  const blue = (d) => (g, w, h) => { g.fillStyle = "#1a4ea6"; g.fillRect(0, 0, w, h); g.strokeStyle = "#fff"; g.lineWidth = w * 0.03; g.strokeRect(w * 0.04, w * 0.04, w * 0.92, h - w * 0.08); d(g, w, h); };
  const parking = (t) => [0.6, 0.78, blue((g, w, h) => { text(g, "P", w / 2, h * 0.4, w * 0.72, "#fff", w); text(g, t, w / 2, h * 0.83, w * 0.13, "#fff", w * 0.86); })];
  const PLATE = {
    park: parking("CAR PARKING"), bus: parking("BUSES ONLY"), bike: parking("TWO-WHEELERS"), out: [0.6, 0.5, (g, w, h) => { g.fillStyle = "#14532d"; g.fillRect(0, 0, w, h); text(g, "IN / OUT", w / 2, h * 0.5, h * 0.36, "#fff", w * 0.86); }],
    walk: [0.6, 0.6, blue((g, w) => { g.fillStyle = "#fff"; g.beginPath(); g.moveTo(w * 0.5, w * 0.14); g.lineTo(w * 0.86, w * 0.82); g.lineTo(w * 0.14, w * 0.82); g.closePath(); g.fill(); g.strokeStyle = g.fillStyle = "#17181b"; g.lineWidth = w * 0.045; g.lineCap = "round"; g.beginPath(); g.arc(w * 0.5, w * 0.36, w * 0.045, 0, 7); g.fill(); g.beginPath(); g.moveTo(w * 0.5, w * 0.43); g.lineTo(w * 0.49, w * 0.58); g.lineTo(w * 0.41, w * 0.75); g.moveTo(w * 0.49, w * 0.58); g.lineTo(w * 0.59, w * 0.75); g.moveTo(w * 0.39, w * 0.54); g.lineTo(w * 0.5, w * 0.46); g.lineTo(w * 0.6, w * 0.55); g.stroke(); })],
    hump: [0.62, 0.62, (g, w) => { g.fillStyle = "#f4f3ee"; g.fillRect(0, 0, w, w); g.fillStyle = "#c8202b"; g.beginPath(); g.moveTo(w * 0.5, w * 0.03); g.lineTo(w * 0.98, w * 0.9); g.lineTo(w * 0.02, w * 0.9); g.closePath(); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(w * 0.5, w * 0.2); g.lineTo(w * 0.83, w * 0.81); g.lineTo(w * 0.17, w * 0.81); g.closePath(); g.fill(); g.fillStyle = "#17181b"; g.beginPath(); g.arc(w * 0.5, w * 0.7, w * 0.13, Math.PI, 0); g.fill(); g.fillRect(w * 0.28, w * 0.69, w * 0.44, w * 0.05); }]
  };
  for (const [n, x, z, a] of G.plates) { const [w, h, d] = PLATE[n], y = 2.5 - h / 2; tube(steel, [x, 0, z], [x, 2.52, z], 0.028, "#9aa0a6", 8); bevel(steel, turn(x, z, a), 0.028, -w / 2, 0.045, w / 2, y - h / 2, y + h / 2, "#7d8388", 0.004); face(n, w, h, d, x, y, z, a, 0.05); }
  const note = (n) => (g, w, h) => {
    g.fillStyle = n ? "#2f5d46" : "#b08d5e"; g.fillRect(0, 0, w, h);
    for (const [t, x, y, c] of [["Notice", 0.02, 0.04, "#fff"], ["Sports week", 0.35, 0.05, "#ffe9a8"], ["Bus timings", 0.68, 0.04, "#dff0ff"], ["Library hours", 0.05, 0.53, "#ffe1d6"], ["Clubs", 0.37, 0.55, "#e6ffd9"], ["Lost and found", 0.68, 0.52, "#fff"]]) { g.fillStyle = c; g.fillRect(x * w, y * h, w * 0.28, h * 0.41); text(g, t, (x + 0.14) * w, (y + 0.07) * h, h * 0.065, "#17181b", w * 0.25); g.fillStyle = "rgba(40,40,50,.45)"; for (let i = 0; i < 5; i++) g.fillRect((x + 0.03) * w, (y + 0.14 + i * 0.05) * h, w * (0.14 + hash(i, x) * 0.08), h * 0.014); g.fillStyle = "#c8202b"; g.beginPath(); g.arc((x + 0.14) * w, (y + 0.015) * h, h * 0.013, 0, 7); g.fill(); }
  };
  G.notice.forEach(([x, z, a], i) => { const f = turn(x, z, a); for (const v of [-1, 1]) tube(steel, at3(f(0, v), 0), at3(f(0, v), 2.1), 0.04, "#3c3f43", 8); bevel(gloss, f, -0.05, -1.02, 0.04, 1.02, 0.85, 2.02, MAROON, 0.015); face("note" + i, 1.86, 1.02, note(i), x, 1.435, z, a, 0.05); bevel(ext, f, -0.3, -1.2, 0.35, 1.2, 2.1, 2.16, "#a04c3f", 0.02); });
  for (const [x, z, a] of G.cabinets) {              // electrical cabinets on a concrete plinth
    const f = turn(x, z, a); bevel(ext, f, -0.3, -0.65, 0.3, 0.65, 0, 0.2, "#a9a59b", 0.02); bevel(gloss, f, -0.22, -0.56, 0.22, 0.56, 0.2, 1.42, "#8f979c", 0.02); bevel(gloss, f, -0.28, -0.62, 0.28, 0.62, 1.42, 1.48, "#7c8489", 0.015);
    for (const v of [-0.54, 0.02]) { bevel(gloss, f, 0.22, v, 0.235, v + 0.52, 0.26, 1.36, "#9aa2a7", 0.006); for (let i = 0; i < 5; i++) bevel(ext, f, 0.235, v + 0.1, 0.24, v + 0.42, 0.34 + i * 0.05, 0.36 + i * 0.05, "#3c4144", 0.002); const h = v + (v < 0 ? 0.44 : 0.04); bevel(steel, f, 0.235, h, 0.26, h + 0.03, 0.8, 0.95, "#2b2d30", 0.004); }
    const p = f(0, -0.28); face("danger", 0.26, 0.26, (g, w) => { g.fillStyle = "#f3c915"; g.fillRect(0, 0, w, w); g.fillStyle = "#17181b"; g.beginPath(); [[0.56, 0.1], [0.3, 0.52], [0.47, 0.52], [0.4, 0.88], [0.7, 0.42], [0.52, 0.42]].forEach((q, i) => g[i ? "lineTo" : "moveTo"](q[0] * w, q[1] * w)); g.fill(); }, p[0], 1.12, p[1], a, 0.242);
  }

  /* ---------------------------------------------------------------- fittings on the buildings: coolers, downpipes, tanks, wall lamps */
  function fitAC(x, z, a, y) {
    const f = turn(x, z, a), p = f(0.41, -0.1); bevel(gloss, f, 0.08, -0.42, 0.4, 0.42, y, y + 0.58, "#e4e5e2", 0.02);
    shape(ext, new THREE.CylinderGeometry(0.23, 0.23, 0.02, 18), M().makeRotationY(-a).multiply(M().makeRotationZ(Math.PI / 2)).setPosition(p[0], y + 0.29, p[1]), "#2d3033"); for (let i = 0; i < 4; i++) bevel(steel, f, 0.412, -0.32, 0.425, 0.12, y + 0.12 + i * 0.11, y + 0.13 + i * 0.11, "#b9bdc0", 0.003);
    for (const v of [-0.3, 0.3]) bevel(steel, f, 0, v - 0.02, 0.42, v + 0.02, y - 0.05, y, "#6c7277", 0.005); tube(ext, at3(f(0.06, 0.48), y + 0.1), at3(f(0.06, 0.48), 0.3), 0.02, "#d9d6cc", 6);
  }
  function pipe(x, z, h) { tube(ext, [x, 0.12, z], [x, h, z], 0.05, "#d9d4c8", 8); for (let y = 0.7; y < h; y += 1.7) put3(steel, drum, x, y, z, 0.065, 0.04, 0.065, "#8d9399"); }
  function wallLamp(x, y, z, a) { const f = turn(x, z, a), p = f(0.16, 0); bevel(steel, f, 0, -0.06, 0.05, 0.06, y - 0.1, y + 0.1, "#2b2d30", 0.01); bevel(steel, f, 0.04, -0.09, 0.26, 0.09, y + 0.07, y + 0.1, "#2b2d30", 0.008); put3(lampG, ball, p[0], y + 0.02, p[1], 0.07, 0.07, 0.07, "#ffffff"); }
  function tank(x, z, y, hex) { put3(gloss, drum, x, y + 0.75, z, 0.62, 1.3, 0.62, hex); for (let i = 0; i < 4; i++) put3(gloss, drum, x, y + 0.3 + i * 0.3, z, 0.645, 0.05, 0.645, hex); shape(gloss, new THREE.CylinderGeometry(0.2, 0.62, 0.22, 20), M().makeTranslation(x, y + 1.51, z), hex); put3(gloss, drum, x, y + 1.66, z, 0.2, 0.08, 0.2, hex); bevel(ext, W, x - 0.7, z - 0.7, x + 0.7, z + 0.7, y - 0.1, y + 0.1, "#b9b2a6", 0.02); }
  for (const [x, y, h, c] of [[-30, 5, 0.65, "#1d1f22"], [-28, 5, 0.65, "#f0efe9"], [-21, 48.5, 1.8, "#1d1f22"], [-18.6, 48.5, 1.8, "#f0efe9"]]) { const p = L(x, y); tank(p[0], p[1], D.H + h, c); }
  D.outer.forEach((w, n) => {
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), nm = Math.max(1, Math.round(len / 5)), st = len / nm, a = Math.atan2(w.n[1], w.n[0]) + D.A, P = (t, o) => { const q = D.along(w, t, o); return L(q[0], q[1]); }, near = (t, m) => (w.doors || []).some((d) => Math.abs(d[0] - t) < d[1] / 2 + m) || (w.plain && t > w.plain[0] - 0.5 && t < w.plain[1] + 0.5);
    for (let i = 0; i < nm; i++) {
      const t = (i + 0.5) * st; if (near(t, 2.6)) continue; const p = P(t + st / 2 - 0.55, 0.02);
      if (!low && !w.slim && i % 2 === n % 2) wallLamp(p[0], 3.05, p[1], a); if (i % 4 === 3 && !near(t + st / 2 - 0.4, 0.6)) { const q = P(t + st / 2 - 0.42, 0.06); pipe(q[0], q[1], 5); } if (i % 3 === 1 && w.n[0] < 0.5 && len > 12) { const r = P(t, 0.04); fitAC(r[0], r[1], a, 2.82); }
    }
  });

  /* ---------------------------------------------------------------- Admission Office, after the photograph: a raised veranda, round columns, a steel and glass canopy */
  {
    const a = B.admission, v = G.ver, box = (g, x0, y0, x1, y1, z0, z1, c, b) => bevel(g, W, x0, y0, x1, y1, z0, z1, c, b), X = a.x0, H = 4.1, RAIL = "#c9ced3", GREY = "#6c7277";
    boxW(ext, a.x0, a.y0, a.x1, a.y1, 0, H, WHITE); boxW(ext, a.x0 - 0.04, a.y0 - 0.04, a.x1 + 0.04, a.y1 + 0.04, 0, 0.5, "#b9b2a6"); hip(a.x0 - 0.7, a.y0 - 0.7, a.x1 + 0.7, a.y1 + 0.7, H + 0.18, 2, "#8f4a3a");
    for (const s of ["n", "e", "s"]) windows(a, s, 1.1, s === "e" ? 5 : 3, 1.7, 1.5);
    for (const c of [10580, 10583.6, 10593.4, 10596.6]) { box(ext, X - 0.06, c - 0.95, X + 0.02, c + 0.95, 1.1, 2.75, "#dcd8cf", 0.02); box(glz, X - 0.09, c - 0.85, X - 0.05, c + 0.85, 1.2, 2.65, "#1d262d", 0.005); for (const e of [-0.28, 0.28]) box(gloss, X - 0.11, c + e - 0.02, X - 0.08, c + e + 0.02, 1.2, 2.65, "#c9ccd0", 0.004); }
    box(gloss, X - 0.1, 10587, X + 0.02, 10590, v.h, 2.9, "#c9ccd0", 0.02); for (const [c, h] of [[10587.78, 0.5], [10589.22, -0.54]]) { box(glz, X - 0.13, c - 0.64, X - 0.09, c + 0.64, v.h + 0.06, 2.8, "#1a2329", 0.006); box(steel, X - 0.2, c + h, X - 0.16, c + h + 0.04, 1, 1.6, "#d4d8dc", 0.008); }      // glazed doors
    boxW(slab, v.x0, v.y0, v.x1, v.y1, 0, v.h, "#b3aca0"); for (let y = v.y0; y < v.y1 - 0.1; y += 0.7) for (let i = 0; i < 3; i++) quadAt(slab, W, v.x0 + i * 0.715 + 0.01, y + 0.01, v.x0 + i * 0.715 + 0.705, Math.min(v.y1, y + 0.69), v.h + 0.004, (Math.round(y / 0.7) + i) % 2 ? "#c9908a" : "#a9b89a");
    boxW(slab, 701, v.step[0], v.x0, v.step[1], 0, v.h / 2, "#a39b8e"); boxW(slab, v.x0 - 0.02, v.y0, v.x0 + 0.06, v.y1, v.h - 0.03, v.h + 0.006, "#8e5048");
    { const l = v.ramp - v.y1, q = (x, y, z) => [x, y, z]; slab.quad(q(v.x0, v.h, v.y1), q(v.x1, v.h, v.y1), q(v.x1, 0.06, v.ramp), q(v.x0, 0.06, v.ramp), [0, l, v.h], "#b3aca0"); slab.quad(q(v.x0, v.h, v.y1), q(v.x0, 0.06, v.ramp), q(v.x0, 0, v.ramp), q(v.x0, 0, v.y1), [-1, 0, 0], "#a39b8e"); for (let i = 1; i < 9; i++) { const z = v.y1 + l * i / 9, y = v.h + (0.06 - v.h) * i / 9 + 0.004; slab.quad(q(v.x0 + 0.2, y, z), q(v.x1 - 0.1, y, z), q(v.x1 - 0.1, y - 0.004, z + 0.06), q(v.x0 + 0.2, y - 0.004, z + 0.06), UP, "#8d867a"); } }
    const rail = (p, q, h0, h1) => { const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 1.3)); for (const r of [0.45, 0.72, 1]) tube(steel, [p[0], h0 + r, p[1]], [q[0], h1 + r, q[1]], r === 1 ? 0.026 : 0.015, RAIL, 8); for (let i = 0; i <= n; i++) { const t = i / n, x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t, h = h0 + (h1 - h0) * t; tube(steel, [x, h, z], [x, h + 1, z], 0.022, RAIL, 8); } }, x1 = v.x0 + 0.1;
    rail([x1, v.y0 + 0.2], [x1, v.step[0]], v.h, v.h); rail([x1, v.step[1]], [x1, v.y1], v.h, v.h); rail([x1, v.y1], [x1, v.ramp], v.h, 0.03); rail([x1, v.y0 + 0.2], [v.x1, v.y0 + 0.2], v.h, v.h);
    for (let i = 0; i < 7; i++) { const z = v.y0 + 0.35 + i * (v.y1 - v.y0 - 0.7) / 6, x = v.x0 + 0.34; put3(ext, drum, x, v.h + 1.2, z, 0.14, 2.4, 0.14, WHITE); put3(ext, drum, x, v.h + 0.06, z, 0.2, 0.12, 0.2, "#e4dfd4"); put3(ext, drum, x, v.h + 2.36, z, 0.19, 0.1, 0.19, "#e4dfd4"); tube(steel, [X, 3.14, z], [v.x0 - 0.55, 2.74, z], 0.035, GREY, 8); }
    for (const t of [0.04, 0.5, 0.97]) { const x = X + (v.x0 - 0.55 - X) * t, y = 3.2 - 0.4 * t; tube(steel, [x, y, v.y0 - 0.2], [x, y, v.y1 + 0.2], 0.022, GREY, 6); }
    for (let i = 0; i < 12; i++) { const w = (v.y1 - v.y0 + 0.5) / 12, z0 = v.y0 - 0.25 + i * w, z1 = z0 + w - 0.03; pane.quad([X, 3.22, z0], [X, 3.22, z1], [v.x0 - 0.65, 2.81, z1], [v.x0 - 0.65, 2.81, z0], [-0.18, 1, 0], "#a9c6c2"); pane.quad([X, 3.21, z0], [X, 3.21, z1], [v.x0 - 0.65, 2.8, z1], [v.x0 - 0.65, 2.8, z0], [0.18, -1, 0], "#8fb3ad"); }
    arcade((u, h, o) => [v.x0 + 0.34 - o, h, u], [-1, 0, 0], v.y1 + 0.25, 1, 3.3, 2, 3.75, WHITE); boxW(ext, v.x0 + 0.1, v.y1 + 0.05, v.x1, v.y1 + 3.75, 3.95, 4.08, "#96453a");                  // the single arch, over the ramp
    bevel(ext, W, X - 0.05, 10585.8, X, 10591.2, 3.33, 4.03, "#e9e6dd", 0.02); board(5.2, 0.62, 120, words("#1f3f8f", [["Admission Office", 0.54, 0.66, "#ffffff"]]), X - 0.07, 3.68, 10588.5, -1, 0);
    for (const [z, c, t, i] of [[10581.8, "#c8202b", "Admissions", "#ffffff"], [10585.6, "#f4f4f2", "Courses", "#b3202a"], [10591.5, "#f4f4f2", "Scholarships", "#b3202a"], [10595, "#c8202b", "Enquiry", "#ffffff"]]) { face("po" + t, 0.74, 1.1, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); text(g, "GEHU", w / 2, h * 0.2, h * 0.14, i, w * 0.8, 800); g.fillStyle = i; g.globalAlpha = 0.85; g.fillRect(w * 0.14, h * 0.32, w * 0.72, h * 0.28); g.globalAlpha = 1; text(g, t, w / 2, h * 0.72, h * 0.1, i, w * 0.84); text(g, "Ask at the desk", w / 2, h * 0.86, h * 0.06, i, w * 0.84, 500); }, X, 1.85, z, Math.PI, 0.03); bevel(steel, W, X - 0.025, z - 0.4, X, z + 0.4, 1.27, 2.43, "#8d9399", 0.005); }
    fitAC(a.x1, 10581, 0, 2.95); fitAC(a.x1, 10594, 0, 2.95); for (const z of [a.y0 + 0.2, a.y1 - 0.2]) pipe(a.x1 + 0.07, z, H); for (const z of [10584, 10593]) wallLamp(X - 0.02, 3.5, z, Math.PI);
  }
  {                                                  // the two-storey block with arches: balcony rail, downpipes, coolers, lamps
    const b = B.arches, z = b.y0 - 2.1, DK = "#3c3f43"; for (const h of [4.45, 4.75, 5]) tube(steel, [b.x0, h, z], [b.x1, h, z], h === 5 ? 0.03 : 0.016, DK, 8); for (let x = b.x0; x <= b.x1 + 0.01; x += (b.x1 - b.x0) / 16) tube(steel, [x, 4, z], [x, 5, z], 0.02, DK, 6); for (const x of [b.x0, b.x1]) for (const h of [4.45, 5]) tube(steel, [x, h, z], [x, h, b.y0], 0.02, DK, 6);
    for (const x of [b.x0 + 0.3, b.x0 + 7.2, b.x1 - 0.3]) pipe(x, b.y0 - 0.07, 7); for (const x of [b.x0 + 4, b.x0 + 14]) fitAC(x, b.y1, Math.PI / 2, 2.9); for (let i = 0; i < 7; i++) wallLamp(b.x0 + 1.7 + i * 2.86, 3.1, b.y0 - 0.02, -Math.PI / 2);
    for (let i = 0; i < 8; i++) { const x = b.x0 + 0.25 + i * 2.86; bevel(ext, W, x - 0.3, b.y0 - 2.3, x + 0.3, b.y0 - 1.72, 0, 0.35, "#d2ccbf", 0.02); bevel(ext, W, x - 0.28, b.y0 - 2.28, x + 0.28, b.y0 - 1.74, 1.92, 2.06, "#e4dfd4", 0.02); }
  }

  /* ---------------------------------------------------------------- kiosks, finished on every side */
  {
    const n = B.nescafe, DK = "#1d1e20", PL = "#6b3820"; for (let z = n.y0 + 0.1; z < n.y1; z += 0.2) for (const x of [n.x0 - 0.012, n.x1]) boxW(ext, x, z, x + 0.012, z + 0.02, 0.3, 2.9, PL); for (let x = n.x0 + 0.1; x < n.x1; x += 0.2) boxW(ext, x, n.y0 - 0.012, x + 0.02, n.y0, 0.3, 2.9, PL);
    for (const x of [n.x0, n.x1]) for (const z of [n.y0, n.y1]) bevel(ext, W, x - 0.07, z - 0.07, x + 0.07, z + 0.07, 0.3, 3.05, "#4d2817", 0.015);
    bevel(gloss, W, n.x1, n.y0 + 1.1, n.x1 + 0.04, n.y0 + 3, 1.2, 2.5, "#c9ccd0", 0.01); bevel(glz, W, n.x1 + 0.03, n.y0 + 1.18, n.x1 + 0.05, n.y0 + 2.92, 1.28, 2.42, "#3a2a1c", 0.004); bevel(ext, W, n.x0 + 0.5, n.y0 - 0.05, n.x0 + 1.4, n.y0, 0.3, 2.4, "#3a2016", 0.01); put3(steel, ball, n.x0 + 1.28, 1.3, n.y0 - 0.09, 0.035, 0.035, 0.035, "#d4d8dc"); fitAC(n.x1 - 1.2, n.y0, -Math.PI / 2, 2.05);
    face("menu", 1.5, 1.15, (g, w, h) => { g.fillStyle = DK; g.fillRect(0, 0, w, h); text(g, "HOT & COLD", w / 2, h * 0.13, h * 0.13, "#f2d7a0", w * 0.8); ["Coffee", "Tea", "Cold coffee", "Maggi", "Sandwich"].forEach((t, i) => text(g, t, w / 2, h * (0.32 + i * 0.14), h * 0.1, "#fff", w * 0.8, 500)); }, n.x0, 1.9, (n.y0 + n.y1) / 2, Math.PI, 0.03); bevel(steel, W, n.x0 - 0.022, n.y0 + 1.2, n.x0, n.y1 - 1.2, 1.28, 2.52, "#4d2817", 0.005);
    for (let i = 0; i < 7; i++) put3(gloss, drum, n.x0 + 2 + i * 0.4, 1.28, n.y1 + 0.17, 0.05, 0.16 + (i % 3) * 0.05, 0.05, ["#b3202a", "#e6a92c", "#f2efe6", "#2f7a3f"][i % 4]); for (const x of [n.x0 + 1.6, n.x1 - 0.1]) wallLamp(x, 2.75, n.y1 + 0.02, Math.PI / 2);
    for (const [q, nx, c1] of [[B.tuck, 1, "#a8392f"], [B.bakery, -1, "#8a4a3a"]]) {      // striped awning, barred side windows, back door, jars on the counter
      const X = nx > 0 ? q.x1 : q.x0, X2 = X + nx * 1.15, N = 10, dy = (q.y1 - q.y0 + 0.2) / N, xm = (q.x0 + q.x1) / 2, ym = (q.y0 + q.y1) / 2, bx = nx > 0 ? q.x0 : q.x1;
      for (let i = 0; i < N; i++) { const a = q.y0 - 0.1 + i * dy, c = i % 2 ? "#f4f1e8" : c1; ext.quad([X, q.ht - 0.99, a], [X, q.ht - 0.99, a + dy], [X2, q.ht - 1.11, a + dy], [X2, q.ht - 1.11, a], [nx * 0.3, 1, 0], c); ext.quad([X, q.ht - 1.01, a], [X, q.ht - 1.01, a + dy], [X2, q.ht - 1.13, a + dy], [X2, q.ht - 1.13, a], [0, -1, 0], c); ext.quad([X2, q.ht - 1.11, a], [X2, q.ht - 1.11, a + dy], [X2, q.ht - 1.24, a + dy], [X2, q.ht - 1.24, a], [nx, 0, 0], c); }
      for (const [z, s] of [[q.y0, -1], [q.y1, 1]]) { const o = (d) => [Math.min(z, z + s * d), Math.max(z, z + s * d)]; bevel(ext, W, xm - 0.65, o(0.06)[0], xm + 0.65, o(0.06)[1], 1.1, 2.1, "#e4dfd4", 0.015); bevel(glz, W, xm - 0.55, o(0.09)[0], xm + 0.55, o(0.09)[1], 1.2, 2, "#26313b", 0.004); for (let i = 0; i < 5; i++) tube(steel, [xm - 0.44 + i * 0.22, 1.2, z + s * 0.11], [xm - 0.44 + i * 0.22, 2, z + s * 0.11], 0.01, DK, 5); }
      bevel(ext, W, Math.min(bx, bx - nx * 0.05), ym - 0.45, Math.max(bx, bx - nx * 0.05), ym + 0.45, 0, 2.1, "#4a3a2e", 0.01); fitAC(bx, q.y0 + 0.9, nx > 0 ? Math.PI : 0, q.ht - 1.2); for (let i = 0; i < 6; i++) bevel(gloss, W, X + nx * 0.2 - 0.12, q.y0 + 0.7 + i * 0.5, X + nx * 0.2 + 0.12, q.y0 + 1 + i * 0.5, 1, 1.22, ["#e6a92c", "#2f7a3f", "#b3202a", "#2563a8"][i % 4], 0.01);
    }
  }

  /* ---------------------------------------------------------------- the forecourt of the nine-floor block and the ground by the tuck shop */
  {
    const J = "#7d776c", f = (u, v) => L(u, v); for (let x = 20; x <= 40; x += 2.5) quadAt(slab, f, x - 0.015, 119.6, x + 0.015, 148, 0.036, J); for (let y = 122; y < 148; y += 2.5) quadAt(slab, f, 1, y - 0.015, 40, y + 0.015, 0.036, J);
    for (const [x0, y0, x1, y1] of [[18.8, 129.4, 26.2, 138]]) for (let x = x0; x < x1 - 0.1; x += 0.6) for (let y = y0; y < y1 - 0.1; y += 0.6) quadAt(slab, f, x + 0.012, y + 0.012, x + 0.588, y + 0.588, 0.04, (Math.round((x - x0) / 0.6) + Math.round((y - y0) / 0.6)) % 2 ? "#8e5348" : "#b7a88c");       // a carpet of blocks up to the doors
    G.tubs.forEach(([x, z], i) => { const q = turn(x, z, D.A); bevel(ext, q, -0.72, -0.72, 0.72, 0.72, 0, 0.5, "#c9c2b4", 0.03); bevel(ext, q, -0.78, -0.78, 0.78, 0.78, 0.5, 0.58, "#8e5048", 0.02); soil.quad(...[[-0.64, -0.64], [0.64, -0.64], [0.64, 0.64], [-0.64, 0.64]].map((p) => at3(q(...p), 0.59)), UP, "#5a4333"); if (forest) wood.push({ x, z, y: 0.55, k: "bush", h: 1.15, w: 0.85, a: i * 9, c: "#f1f5c8" }); for (let j = 0; j < 8; j++) { const p = q(Math.cos(j * 0.785) * 0.5, Math.sin(j * 0.785) * 0.5); tuft(p[0], 0.56, p[1], i % 2 ? "#e0a526" : "#d24a6a", 0.34); } });
    const t = B.tuck; for (let x = t.x1 + 0.05; x < t.x1 + 3.9; x += 0.65) for (let z = t.y0 - 0.6; z < t.y1 + 0.5; z += 0.65) quadAt(slab, W, x + 0.012, z + 0.012, x + 0.638, z + 0.638, 0.064, hash(x, z) < 0.5 ? "#b4a993" : "#a89c86");
    const n = B.nescafe; for (let x = n.x0 - 1.7; x < n.x1 + 1.2; x += 0.65) for (let z = n.y1 + 0.5; z < 10567.3; z += 0.65) quadAt(slab, W, x + 0.012, z + 0.012, x + 0.638, z + 0.638, 0.058, hash(x, z) < 0.5 ? "#b4a993" : "#a89c86");
  }

  /* ---------------------------------------------------------------- the neighbours: Midas Square, the petrol pump, the banquet hall */
  {
    const m = B.midas, FR = "#2b3138", bays = 6, bw = (m.y1 - m.y0) / bays; for (let i = 0; i < bays; i++) for (let j = 1; j < 4; j++) { const z = m.y0 + (i + j / 4) * bw; boxW(steel, m.x0 + 0.13, z - 0.03, m.x0 + 0.2, z + 0.03, 0.5, 12.6, FR); } for (let s = 0; s < 2; s++) for (let x = m.x0 + 1.4; x < m.x1 - 0.5; x += 1.5) { const z = s ? m.y1 - 0.2 : m.y0 + 0.13; boxW(steel, x - 0.03, z, x + 0.03, z + 0.07, 0.5, 12.6, FR); }
    ["Stationery", "Photocopy", "Entrance", "Cafe", "Mobile Shop", "Clinic"].forEach((t, i) => { const z = m.y0 + (i + 0.5) * bw, c = ["#8a2430", "#1f5a8f", "#23282e", "#5d3a1f", "#2f6b4f", "#1d4e89"][i]; bevel(steel, W, m.x0 - 0.2, z - 2, m.x0, z + 2, 2.55, 3.25, c, 0.02); face("shop" + i, 1.9, 0.33, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); text(g, t, w / 2, h * 0.54, h * 0.62, "#ffffff", w * 0.9); }, m.x0, 2.9, z, Math.PI, 0.215); if (i !== 2) for (let y = 0; y < 5; y++) bevel(gloss, W, m.x0 - 0.02, z - 1.7, m.x0 + 0.12, z + 1.7, 0.5 + y * 0.09, 0.57 + y * 0.09, "#9aa0a6", 0.01); });
    { const z = m.y0 + 2.5 * bw; bevel(ext, W, m.x0 - 1.9, z - 2.3, m.x0, z + 2.3, 3.35, 3.55, "#c98a2b", 0.03); for (const e of [-2.1, 2.1]) tube(steel, [m.x0 - 1.7, 0, z + e], [m.x0 - 1.7, 3.35, z + e], 0.07, "#c9ced3", 12); bevel(ext, W, m.x0 - 1.4, z - 2, m.x0, z + 2, 0, 0.16, "#b9b2a6", 0.02); for (const e of [-0.72, 0.72]) bevel(glz, W, m.x0 + 0.02, z + e - 0.68, m.x0 + 0.08, z + e + 0.68, 0.2, 2.45, "#1a2329", 0.01); }
    for (const [x, z] of [[m.x0 + 3, m.y0 + 4], [m.x0 + 5, m.y0 + 4]]) tank(x, z, 13.4, "#1d1f22"); for (let i = 0; i < 4; i++) bevel(gloss, W, m.x0 + 3, m.y0 + 12 + i * 2.4, m.x0 + 4.4, m.y0 + 13.4 + i * 2.4, 13.3, 14.3, "#d4d6d4", 0.03);
    for (let i = 0; i < 9; i++) quadAt(paint, W, 767.6, 10580.9 + i * 2.9, 773.8, 10581.02 + i * 2.9, 0.05, "#f2f1ea"); for (const z of [10577.6, 10611.6]) kerb(curbs, [[763.4, z], [783.6, z]], 0, 0.16, 0.16, "#cfc9bc");
    for (const X of [777, 785]) for (const Z of [10526, 10540]) {      // pump islands: raised kerb, meter, nozzles and hoses
      bevel(ext, W, X - 0.8, Z - 1.1, X + 0.8, Z + 2.8, 0, 0.17, "#d8d4c8", 0.03); for (const s of [-1, 1]) { bevel(gloss, W, X + s * 0.42 - 0.02, Z + 1.14, X + s * 0.42 + 0.02, Z + 1.86, 1.15, 1.75, "#15181b", 0.01); for (const e of [1.2, 1.5, 1.8]) bevel(steel, W, X + s * 0.46 - 0.04, Z + e - 0.05, X + s * 0.46 + 0.04, Z + e + 0.05, 0.72, 1.04, ["#2f7a3f", "#23262b", "#b3202a"][Math.round((e - 1.2) / 0.3)], 0.012); let p = [X + s * 0.46, 0.75, Z + 1.2]; for (let q = 1; q < 7; q++) { const a = q / 6, r = [X + s * (0.46 + Math.sin(a * 3.14) * 0.16), 0.75 - Math.sin(a * 3.14) * 0.42 + a * 0.6, Z + 1.2 - a * 0.14]; tube(ext, p, r, 0.018, "#17181b", 6); p = r; } } bevel(gloss, W, X - 0.46, Z + 0.94, X + 0.46, Z + 2.06, 1.9, 2.12, "#1f4fa8", 0.03); bevel(ext, W, X - 0.2, Z - 0.95, X + 0.2, Z - 0.6, 0.17, 0.75, "#b3202a", 0.03);
    }
    for (let x = 774; x < 790; x += 4) for (let z = 10523; z < 10546; z += 5) bevel(lampG, W, x - 0.5, z - 0.2, x + 0.5, z + 0.2, 5.15, 5.2, "#ffffff", 0.01);
    tube(steel, [768, 0, 10548], [768, 6.2, 10548], 0.09, "#c9ced3", 12); bevel(gloss, W, 767.88, 10546.9, 768.12, 10549.1, 3.6, 6.2, "#1f4fa8", 0.03); for (const a of [0, Math.PI]) face("fuel", 1.9, 0.9, (g, w, h) => { g.fillStyle = "#f3d21a"; g.fillRect(0, 0, w, h); text(g, "PETROL PUMP", w / 2, h * 0.3, h * 0.24, "#17181b", w * 0.9, 800); text(g, "Petrol   Diesel   Air", w / 2, h * 0.7, h * 0.18, "#17181b", w * 0.9); }, 768, 5.3, 10548, a, 0.13);
    const q = B.banquet, GOLD = "#c9962f"; for (let i = 0; i <= 4; i++) { const x = q.x0 + (q.x1 - q.x0) * i / 4, s = i === 0 ? 0.3 : i === 4 ? -0.3 : 0; bevel(ext, W, x + s - 0.3, q.y0 - 0.14, x + s + 0.3, q.y0, 0, 7, "#fbeccb", 0.02); bevel(ext, W, x + s - 0.38, q.y0 - 0.2, x + s + 0.38, q.y0, 6.3, 6.6, GOLD, 0.02); bevel(ext, W, x + s - 0.38, q.y0 - 0.2, x + s + 0.38, q.y0, 0, 0.5, "#b98f5c", 0.02); } bevel(ext, W, q.x0 - 0.1, q.y0 - 0.12, q.x1 + 0.1, q.y0, 0.9, 1.02, GOLD, 0.01); for (let i = 0; i < 5; i++) { const z = q.y0 + 0.4 + i * (q.y1 - q.y0 - 0.8) / 4; bevel(ext, W, q.x1, z - 0.3, q.x1 + 0.14, z + 0.3, 0, 7, "#fbeccb", 0.02); }
  }

  /* ---------------------------------------------------------------- the meshes of this module */
  const over = (m, n) => { m.polygonOffset = true; m.polygonOffsetFactor = -n; m.polygonOffsetUnits = -n * 2; return m; };
  put(tar, roadMat, { cast: false }); put(slab, stoneMat, { cast: false }); put(curbs, stoneMat, { cast: false }); put(zig, zigMat, { cast: false }); put(soil, stoneMat, { cast: false });
  put(mark, over(matte({ map: marks, vertexColors: true, transparent: true, depthWrite: false }), 2), { cast: false }); put(paint, over(matte({ map: wear, vertexColors: true, transparent: true, depthWrite: false }), 3), { cast: false });
  put(bloom, matte({ map: petals, vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide }), { cast: false });
  const st = new THREE.CanvasTexture(cv); st.colorSpace = THREE.SRGBColorSpace; st.anisotropy = 8; const sm = matte({ map: st, vertexColors: true, emissiveMap: st, emissive: "#ffffff", emissiveIntensity: 0 }); boards.push(sm); put(plate, sm, { cast: false });
  if (forest) forest.add("grounds", wood, root);
}
