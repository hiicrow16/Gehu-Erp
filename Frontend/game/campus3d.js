/* Haldwani Drive: draws the GEHU Haldwani campus laid out in campus.js. Everything is merged into a few meshes.
   Returns { update(x, y), night(n) }: rooms and furniture are only drawn when you are near the main building. */
import * as THREE from "three";
import { buildTower } from "./tower3d.js";
import { buildEntrance, kitOf } from "./entrance3d.js";
import { interiors } from "./interior3d.js";
import { buildGrounds } from "./grounds3d.js";
import { dressCounters } from "./food3d.js";

export function buildCampus(k) {
  const { sf, real, forest, GB, C, D, low, scene, matte, plainMat, grassTex, leafMat, leafCard, crown, addGeo, trunkGeo, canvasTex, sitter, lampMat } = k;
  const L = D.L, A = D.A, CA = Math.cos(A), SA = Math.sin(A), MAROON = "#742327", WHITE = "#f4f2ed", DARK = "#1d2126", COPE = "#fbfaf7";
  const root = new THREE.Group(), inside = new THREE.Group(); scene.add(root); root.add(inside);
  const dirL = (x, y) => [x * CA - y * SA, 0, x * SA + y * CA];
  const V = (p, y) => { const w = L(p[0], p[1]); return [w[0], y, w[1]]; };
  const boxL = (g, x0, y0, x1, y1, z0, z1, side, top) => g.prism([L(x0, y0), L(x1, y0), L(x1, y1), L(x0, y1)], z0, z1, side, top === undefined ? side : top);
  const under = (g, p, y, hex) => g.quad([p[0][0], y, p[0][1]], [p[1][0], y, p[1][1]], [p[2][0], y, p[2][1]], [p[3][0], y, p[3][1]], [0, -1, 0], hex);       // the underside of anything you can look up at
  const boxW = (g, x0, y0, x1, y1, z0, z1, side, top) => { const p = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; g.prism(p, z0, z1, side, top === undefined ? side : top); if (z0 > 1.6) under(g, p, z0, side); };
  const flatL = (g, x0, y0, x1, y1, z, hex, up, uv) => g.quad(V([x0, y0], z), V([x1, y0], z), V([x1, y1], z), V([x0, y1], z), [0, up ? 1 : -1, 0], hex, uv ? [x0 * uv, y0 * uv, x1 * uv, y0 * uv, x1 * uv, y1 * uv, x0 * uv, y1 * uv] : null);
  const nearOnly = [];                                // furniture: drawn only within `near` metres of you
  const put = (g, m, o) => {
    if (g.empty) return null; const whole = o && o.whole;
    if (!whole && (g.i.length > 9000 || (o && o.near))) { const w = new THREE.Group(); ((o && o.to) || root).add(w); for (const c of g.cells((o && o.cell) || 42)) { const q = put(c, m, { to: w, whole: true, cast: o ? o.cast : undefined }); if (o && o.near) nearOnly.push([q, q.geometry.boundingSphere.center, q.geometry.boundingSphere.radius, o.near]); } return w; }
    const q = g.mesh(m); q.castShadow = !(o && o.cast === false); q.receiveShadow = true; ((o && o.to) || root).add(q); return q; };

  /* ---- materials */
  const K = kitOf(GB), rooms = interiors({ D, real: real ? { tex: k.pics } : null, low, K, shape: K.shape, tube: K.tube }), indoor = rooms.indoor;
  const roomMat = indoor({}), glass = real && !low ? new THREE.MeshStandardMaterial({ vertexColors: true, emissive: "#ffcf8a", emissiveIntensity: 0, roughness: 0.07, metalness: 0.55 }) : matte({ vertexColors: true, emissive: "#ffcf8a", emissiveIntensity: 0 });
  // glossy cladding and polished stone, metalwork, and clear panes
  const glossMat = real && !low ? new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.16 }) : builtMat0(), steelMat = real && !low ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.6 }) : matte({ vertexColors: true });
  const paneMat = real && !low ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.32, depthWrite: false }) : matte({ vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false });
  function builtMat0() { return matte({ vertexColors: true }); }
  const tileTex = canvasTex(256, 256, (g, w) => { g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, w); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = 236 + ((i * 7 + j * 5) % 4) * 5; g.fillStyle = `rgb(${v},${v},${v - 4})`; g.fillRect(i * 64 + 1, j * 64 + 1, 62, 62); } }, true);
  const checkTex = canvasTex(256, 256, (g, w) => { const c = ["#c98f7c", "#e8d9c0", "#b9c2a6", "#dcb8a2"]; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = c[(i + j * 3) % 4]; g.fillRect(i * 32, j * 32, 32, 32); g.strokeStyle = "rgba(70,50,40,.35)"; g.strokeRect(i * 32, j * 32, 32, 32); } }, true);
  const shiny = (o) => real && !low ? new THREE.MeshStandardMaterial(Object.assign({ roughness: 1 }, o)) : matte(o);
  const floorMat = indoor({ map: tileTex }, true), paveMat = real ? sf(shiny({ map: checkTex, vertexColors: true, color: "#c9c4ba" }), "concrete", { s: 0.5, k: 0.6, n: 1.4, out: true, mix: true }) : matte({ map: checkTex, vertexColors: true });
  const builtMat = k.builtMat || plainMat, stoneMat = real ? sf(shiny({ vertexColors: true }), "concrete", { s: 0.3, k: 0.75, n: 1, out: true, mix: true }) : plainMat, turfMat = k.lawnMat({ vertexColors: true }) || matte({ map: grassTex, vertexColors: true });

  /* ---- text and picture boards */
  const boards = [];
  function board(w, h, px, draw, x, y, z, nx, nz, to, glow) {          // world position of the centre and the way it faces
    const t = canvasTex(Math.round(px * w / h), px, draw), m = matte({ map: t, emissiveMap: t, emissive: "#ffffff", emissiveIntensity: glow ? 0.3 : 0 }); if (!glow) boards.push(m);
    const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); q.position.set(x, y, z); q.rotation.y = Math.atan2(nx, nz); q.receiveShadow = true; (to || root).add(q); return q;
  }
  const words = (bg, lines) => (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.textAlign = "center"; g.textBaseline = "middle";
    for (const [t, y, size, col, font] of lines) { let s = size * h; g.font = (font || "700") + " " + s + "px 'Source Serif 4', Georgia, serif"; const m = g.measureText(t).width; if (m > w * 0.94) { s *= w * 0.94 / m; g.font = (font || "700") + " " + s + "px 'Source Serif 4', Georgia, serif"; } g.fillStyle = col; g.fillText(t, w / 2, y * h); }
  };
  const boardL = (w, h, px, draw, lx, ly, z, nx, ny, to, glow) => { const p = L(lx, ly), n = dirL(nx, ny); return board(w, h, px, draw, p[0], z, p[1], n[0], n[2], to, glow); };
  const GEHU = [["Graphic Era", 0.27, 0.36, "#b3202a"], ["Hill University", 0.6, 0.3, "#17181b"], ["HALDWANI CAMPUS", 0.86, 0.13, "#b3202a", "600"]];

  const ext = new GB(), glz = new GB(), ins = new GB(), flo = new GB(), cei = new GB(), pave = new GB(), green = new GB(), leaf = new GB(), lampG = new GB(), bright = new GB(), views = new GB(), hedge = new GB(), gloss = new GB(), steel = new GB(), pane = new GB(), roadG = new GB(), paver = new GB();

  /* ---------------------------------------------------------------- ground: lawns, paving, kerbs */
  {
    const tri = (pts, y, hex, g) => { const v = pts.map((p) => new THREE.Vector2(p[0], p[1])); for (const t of THREE.ShapeUtils.triangulateShape(v, [])) { const [a, b, c] = t.map((i) => pts[i]); g.quad([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [c[0], y, c[1]], [0, 1, 0], hex, [a[0] * 0.2, a[1] * 0.2, b[0] * 0.2, b[1] * 0.2, c[0] * 0.2, c[1] * 0.2, c[0] * 0.2, c[1] * 0.2]); } };
    const turf = new GB(), P = []; for (let i = 0; i < C.M.campus.length - 2; i += 2) P.push([C.M.campus[i], C.M.campus[i + 1]]);
    tri(P, 0.01, real ? "#8a945c" : "#b3bd93", turf); for (const l of D.lawns) tri(l, 0.05, real ? "#74904a" : "#a9bc85", turf);
    put(turf, turfMat, { cast: false });
    const yard = new GB(), tar = new GB(), TAR = real ? "#66686b" : "#77797b";             // plain tarmac and concrete
    const strip = (pts, w, y, hex, g) => { for (let i = 1; i < pts.length; i++) g.strip(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], w, y, hex, w / 2, 0.25); };
    flatL(yard, -39, 119.5, 40, 148, 0.031, "#a9a59b", true); flatL(tar, 1, 39, 24, 59.6, 0.036, TAR, true); 
    strip([[684, 10567], [719, 10567.6]], 9, 0.033, TAR, tar); flatL(yard, -44.6, -9, -39, 122, 0.03, "#9b978c", true);
    put(yard, stoneMat, { cast: false }); put(tar, k.roadMat, { cast: false });
    const farm = new GB(), fq = (p, hex) => farm.quad(...p.map((q) => [q[0], 0.012, q[1]]), [0, 1, 0], hex, p.flatMap((q) => [q[0] * 0.2, q[1] * 0.2])); fq([[371, 10583], [468, 10592], [466, 10636], [367, 10630]], "#8fae6c"); fq([[367, 10631], [466, 10637], [465, 10658], [366, 10656]], "#9c8468"); fq([[371, 10550], [470, 10560], [468, 10591], [371, 10582]], "#a89272"); fq([[361, 10735], [464, 10745], [451, 10787], [357, 10776]], "#b0a08a"); put(farm, turfMat, { cast: false });
    const ck = (x0, y0, x1, y1, z) => flatL(pave, x0, y0, x1, y1, z, "#ffffff", true, 0.35);
    ck(1, 0.5, 7, 39, 0.054); ck(13.2, 39, 20, 43, 0.045); strip([[693, 10577], [693, 10603]], 17, 0.047, "#ffffff", pave);
    put(pave, paveMat, { cast: false });
    for (const line of D.kerbs) for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, n = Math.max(1, Math.round(len / 1.1));
      for (let s = 0; s < n; s++) { if (D.grounds.dropped(a[0] + ux * len * (s + 0.5) / n, a[1] + uz * len * (s + 0.5) / n)) continue; const x0 = a[0] + ux * len * s / n, z0 = a[1] + uz * len * s / n, x1 = a[0] + ux * len * (s + 1) / n, z1 = a[1] + uz * len * (s + 1) / n, w = 0.13; ext.prism([[x0 - uz * w, z0 + ux * w], [x1 - uz * w, z1 + ux * w], [x1 + uz * w, z1 - ux * w], [x0 + uz * w, z0 - ux * w]], 0, 0.22, s % 2 ? "#f3f1ea" : "#232427", s % 2 ? "#f3f1ea" : "#232427"); }
    }
  }

  /* ---------------------------------------------------------------- main building: white walls, a deep maroon band with a white edge, slanted fins */
  {
    const H = D.H, B0 = 5.1;
    for (const w of D.outer) {
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), n = w.n, P = (t, o) => D.along(w, t, o);
      const seg = (g, t0, t1, o0, o1, z0, z1, c, top) => g.prism([P(t0, o0), P(t1, o0), P(t1, o1), P(t0, o1)].map((p) => L(p[0], p[1])), z0, z1, c, top === undefined ? c : top);
      const face = (g, t0, t1, o, z0, z1, c, out) => g.quad(V(P(t0, o), z0), V(P(t1, o), z0), V(P(t1, o), z1), V(P(t0, o), z1), dirL(n[0] * out, n[1] * out), c);
      for (const [a, b] of D.stretches(w)) { seg(ext, a, b, -0.28, 0, 0, H - 0.2, WHITE); face(ins, a, b, -0.3, 0, D.CEIL, "#f3efe6", -1); seg(ext, a, b, 0, 0.06, 0, 0.45, "#8f8a82"); }
      for (const [c, dw] of w.doors || []) { seg(ext, c - dw / 2, c + dw / 2, -0.28, 0, D.DOOR, H - 0.2, WHITE); face(ins, c - dw / 2, c + dw / 2, -0.3, D.DOOR, D.CEIL, "#f3efe6", -1); for (const e of [-1, 1]) seg(ext, c + e * dw / 2 - 0.06, c + e * dw / 2 + 0.06, -0.34, 0.06, 0, D.DOOR + 0.08, DARK); seg(ext, c - dw / 2, c + dw / 2, -0.34, 0.06, D.DOOR, D.DOOR + 0.12, DARK); }
      const j = w.slim ? 0.2 : 0.5, flat = (t) => w.plain && t > w.plain[0] && t < w.plain[1];
      seg(ext, -j, len + j, 0, j, B0, H - 0.25, MAROON); seg(ext, -j - 0.12, len + j + 0.12, -0.4, j + 0.12, H - 0.25, H, COPE);
      face(ext, -j, len + j, j - 0.01, B0, B0 + 0.01, "#571a1d", 1); ext.quad(V(P(-j, 0), B0), V(P(len + j, 0), B0), V(P(len + j, j), B0), V(P(-j, j), B0), [0, -1, 0], "#571a1d");
      const N = Math.max(1, Math.round(len / 5)), st = len / N, door = (t, m) => (w.doors || []).some((d) => Math.abs(d[0] - t) < d[1] / 2 + m);
      for (let i = 0; i <= N; i++) {
        const t = Math.min(len - 0.3, Math.max(0.3, i * st));
        if (!w.slim && !flat(t) && !door(t, w.portal ? 3.4 : 0.6)) {        // a fin: deep at the foot, leaning back to the wall under the band
          const a = 0.28, q = [[0, 0], [1.15, 0], [0.55, B0], [0, B0]], at = (s, p) => V(P(t + s, p[0]), p[1]), side = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len];
          for (const s of [-a, a]) ext.quad(at(s, q[0]), at(s, q[1]), at(s, q[2]), at(s, q[3]), dirL(side[0] * Math.sign(s), side[1] * Math.sign(s)), MAROON);
          const f = dirL(n[0], n[1]); ext.quad(at(-a, q[1]), at(a, q[1]), at(a, q[2]), at(-a, q[2]), [f[0], 0.12, f[2]], "#7d272b");
        }
        if (i === N || flat(t + st / 2)) continue;
        const c = (i + 0.5) * st, hw = Math.min(1.5, st / 2 - 0.75); if (door(c, hw + (w.portal ? 2.4 : 0.3))) continue;
        seg(ext, c - hw - 0.1, c + hw + 0.1, 0, 0.05, 1.0, 2.75, "#dcd8cf"); face(glz, c - hw, c + hw, 0.07, 1.1, 2.65, "#26313b", 1); for (const e of [-0.33, 0.33]) seg(ext, c + hw * e - 0.03, c + hw * e + 0.03, 0.05, 0.1, 1.1, 2.65, "#c9c5bc");
        face(views, c - hw, c + hw, -0.315, 1.1, 2.65, "#ffffff", -1);
        for (const [a, b, y0, y1] of [[c - hw - 0.08, c + hw + 0.08, 2.65, 2.73], [c - hw - 0.08, c - hw, 1.1, 2.65], [c + hw, c + hw + 0.08, 1.1, 2.65], [c - hw * 0.33 - 0.03, c - hw * 0.33 + 0.03, 1.1, 2.65], [c + hw * 0.33 - 0.03, c + hw * 0.33 + 0.03, 1.1, 2.65]]) seg(ins, a, b, -0.37, -0.3, y0, y1, "#c9ccd2"); seg(ins, c - hw - 0.16, c + hw + 0.16, -0.46, -0.3, 1.04, 1.1, "#efe9dc");
        if (!w.slim) seg(ext, c - st / 2 + 0.4, c + st / 2 - 0.4, 0, 0.16, 3.3, 4.9, "#faf9f5");           // the pale panels above the windows
      }
      if (w.portal) {                                // north entrance: a white frame with a glass canopy
        const c = w.doors[0][0]; for (const e of [-1, 1]) { seg(ext, c + e * 3.9 - 0.7, c + e * 3.9 + 0.7, 0, 1.1, 0, 8.5, COPE); face(glz, c + e * 2.4 - 0.75, c + e * 2.4 + 0.75, 0.06, 0.3, 3.4, "#1f2931", 1); }
        seg(ext, c - 4.6, c + 4.6, 0, 1.1, 4.6, 8.7, COPE); seg(ext, c - 3.2, c + 3.2, 0, 0.1, 3.5, 4.6, "#2a333b"); seg(glz, c - 3.4, c + 3.4, 0.4, 3, 3.5, 3.58, "#7fa39a"); for (const e of [-3, -1, 1, 3]) seg(ext, c + e - 0.04, c + e + 0.04, 0.2, 2.9, 3.36, 3.5, "#b4b8be");
      }
    }
    for (const r of D.slabs) { boxL(ext, r[0] + 0.1, r[1], r[2] - 0.1, r[3], H - 0.75, H - 0.6, "#bdb8ad"); flatL(cei, r[0], r[1], r[2], r[3], D.CEIL, "#eeece6", false); }
    flatL(flo, -39, 0, 1, 12, 0.056, "#d9d2c5", true, 0.4); flatL(flo, -33, 12, 1, 44, 0.056, "#d9d2c5", true, 0.4); flatL(flo, -39, 44, 1, 60, 0.056, "#efe9df", true, 0.4); flatL(flo, -39, 60, 18.6, 98, 0.056, "#d6cdbd", true, 0.4); flatL(flo, -39, 98, 18.6, 119.5, 0.056, "#d6cdbd", true, 0.4); flatL(flo, -14.8, 119.5, 18.6, 128, 0.056, "#d6cdbd", true, 0.4);
    flatL(flo, -14.9, 0.1, 0.9, 43.9, 0.058, "#8d9096", true, 0.4); flatL(flo, -38.9, 60.1, -19.1, 97.9, 0.058, "#a8767a", true, 0.4);
    // roofs as the satellite view shows them: red tin over the open auditorium and the canteen, grey ribbed sheets over the mechanical lab
    const RED = "#8c4a40", vv = (x, y, z) => V([x, y], z), gable = (x0, x1, y0, y1, e, r, c) => { const m = (x0 + x1) / 2; ext.quad(vv(x0, y0, e), vv(x0, y1, e), vv(m, y1, r), vv(m, y0, r), [-0.2, 1, 0], c); ext.quad(vv(x1, y0, e), vv(x1, y1, e), vv(m, y1, r), vv(m, y0, r), [0.2, 1, 0], c); for (const [y, n] of [[y0, -1], [y1, 1]]) ext.quad(vv(x0, y, e), vv(x1, y, e), vv(m, y, r), vv(m, y, r), dirL(0, n), WHITE); for (let y = y0 + 1.5; y < y1; y += 1.5) for (const [a, b, n] of [[x0, m, -1], [x1, m, 1]]) ext.quad(vv(a, y, e + 0.03), vv(a, y + 0.1, e + 0.03), vv(b, y + 0.1, r + 0.03), vv(b, y, r + 0.03), [0.2 * n, 1, 0], "#7b3f37"); };
    gable(-39.6, -18.6, 64, 98.3, 8, 10.2, RED); gable(-15.4, 1.9, 98, 128.6, 8, 9.9, RED); gable(1.9, 19.2, 98, 119, 8, 9.9, RED);
    for (let i = 0; i < 5; i++) gable(-39.2 + i * 4, -35.2 + i * 4, 98.5, 119.8, 7.95, 8.7, i % 2 ? "#bdb9b0" : "#aaa69d");
    boxL(ext, -33, 0.7, -18, 11.6, H - 0.7, H + 0.55, WHITE, RED); boxL(ext, -10.6, 13, -6.6, 16.4, H - 0.7, H + 1.2, WHITE, RED); boxL(ext, -26, 43.6, -13, 55, H - 0.7, H + 1.7, WHITE, "#b8b2a6"); boxL(ext, -32.6, 14, -23, 42, H - 0.7, H + 0.4, WHITE, "#aaa499");
    for (const [x, y] of [[-8, 28], [4, 70], [-12, 82], [8, 90]]) { boxL(ext, x, y, x + 2.2, y + 2.2, H - 0.6, H + 1.1, "#c9c5bc"); for (let i = 0; i < 3; i++) boxL(ext, x + 4 + i * 2.2, y, x + 5.9 + i * 2.2, y + 3.2, H - 0.3, H - 0.22, "#1d2c4a"); }      // plant rooms and solar panels
  }

  /* ---------------------------------------------------------------- porch, flag and the two signs */
  {
    boardL(6.4, 1.3, 160, words("#fbfaf7", [["Graphic Era Hill University", 0.5, 0.42, "#b3202a"]]), -17, -1.13, 6.6, 0, -1);
    const f = D.flag; boxW(ext, f[0] - 0.7, f[1] - 0.7, f[0] + 0.7, f[1] + 0.7, 0, 0.5, "#e9e6dd"); K.bevel(gloss, (x, y) => [x, y], f[0] - 0.45, f[1] - 0.45, f[0] + 0.45, f[1] + 0.45, 0.5, 0.8, "#d8d4ca", 0.03); K.tube(steel, [f[0], 0.8, f[1]], [f[0], 12, f[1]], 0.06, "#e3e6e9", 12, 0.035); K.shape(steel, new THREE.SphereGeometry(0.08, 12, 10), new THREE.Matrix4().makeTranslation(f[0], 12.06, f[1]), "#c9a13a");
    const t = canvasTex(192, 128, (g, w, h) => { ["#ff9933", "#ffffff", "#138808"].forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * h / 3, w, h / 3 + 1); }); g.strokeStyle = "#000080"; g.lineWidth = 2; g.beginPath(); g.arc(w / 2, h / 2, 17, 0, 7); g.stroke(); for (let i = 0; i < 24; i++) { g.lineWidth = 1; g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 + Math.cos(i * 0.2618) * 17, h / 2 + Math.sin(i * 0.2618) * 17); g.stroke(); } });
    const geo = new THREE.PlaneGeometry(2.7, 1.8, 10, 1).translate(1.4, 0, 0), q = geo.attributes.position; for (let i = 0; i < q.count; i++) q.setZ(i, Math.sin(q.getX(i) * 2.6) * 0.14); geo.computeVertexNormals();
    const flag = new THREE.Mesh(geo, matte({ map: t, side: THREE.DoubleSide })); flag.position.set(f[0], 10.8, f[1]); flag.rotation.y = -0.5; flag.castShadow = true; root.add(flag);

    // I love GEHU: white letters on steel legs, with a red heart
    const sh = (pts) => { const s = new THREE.Shape(); pts.forEach((a, i) => (i ? s.lineTo(a[0], a[1]) : s.moveTo(a[0], a[1]))); return s; }, W = 1.7, HH = 1.9, b = 0.52;
    const G = new THREE.Shape(); G.absarc(0.95, 0.95, 0.95, 0.75, Math.PI * 2 - 0.05, false); G.lineTo(1.9, 1.05); G.lineTo(1.0, 1.05); G.lineTo(1.0, 0.66); G.lineTo(1.36, 0.66); G.absarc(0.95, 0.95, 0.48, Math.PI * 2 - 0.65, 0.75, true);
    const U = new THREE.Shape(); U.moveTo(0, HH); U.lineTo(0, 0.85); U.absarc(0.85, 0.85, 0.85, Math.PI, 0, false); U.lineTo(W, HH); U.lineTo(W - b, HH); U.lineTo(W - b, 0.85); U.absarc(0.85, 0.85, 0.85 - b, 0, Math.PI, true); U.lineTo(b, HH);
    const heart = new THREE.Shape(); heart.moveTo(0, -1); heart.bezierCurveTo(-0.5, -0.5, -1.15, -0.1, -1.1, 0.45); heart.bezierCurveTo(-1.05, 1.05, -0.25, 1.1, 0, 0.5); heart.bezierCurveTo(0.25, 1.1, 1.05, 1.05, 1.1, 0.45); heart.bezierCurveTo(1.15, -0.1, 0.5, -0.5, 0, -1);
    const letters = [[G, -4], [sh([[0, 0], [W, 0], [W, 0.48], [b, 0.48], [b, 0.72], [1.45, 0.72], [1.45, 1.18], [b, 1.18], [b, 1.42], [W, 1.42], [W, HH], [0, HH]]), -1.9], [sh([[0, 0], [b, 0], [b, 0.72], [W - b, 0.72], [W - b, 0], [W, 0], [W, HH], [W - b, HH], [W - b, 1.18], [b, 1.18], [b, HH], [0, HH]]), 0.15], [U, 2.2], [sh([[0, 0], [1.15, 0], [1.15, 0.4], [0.84, 0.4], [0.84, 1.6], [1.15, 1.6], [1.15, 2], [0, 2], [0, 1.6], [0.31, 1.6], [0.31, 0.4], [0, 0.4]]), -1.95, 2.1]];
    const g = new THREE.Group(), exw = (s, d) => new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 14 }), white = matte({ color: "#eef0f0" }), red = matte({ color: "#c01822" });
    for (const [s, x, y] of letters) { const m = new THREE.Mesh(exw(s, 0.34), white); m.position.set(x, 0.5 + (y || 0), -0.17); m.castShadow = true; g.add(m); }
    const hm = new THREE.Mesh(exw(heart, 0.3), red); hm.position.set(0.45, 3.65, -0.15); hm.rotation.z = -0.35; hm.castShadow = true; g.add(hm);
    for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, i % 4 === 2 ? 2.9 : 0.6, 0.07), white); m.position.set(-3.7 + i * 0.9, i % 4 === 2 ? 1.45 : 0.3, -0.25); g.add(m); }
    g.position.set(D.sign[0], 0, D.sign[1]); g.rotation.y = -A + Math.PI / 2; root.add(g);
  }

  /* ---------------------------------------------------------------- gate, admission office, kiosks and the neighbours */
  const B = {}; for (const b of D.blocks) B[b.id] = b;
  {
  }
  function windows(b, side, y0, n, w, h) { const W = b.x1 - b.x0, Dp = b.y1 - b.y0; for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; if (side === "n" || side === "s") { const x = b.x0 + W * f, z = side === "n" ? b.y0 : b.y1; boxW(ext, x - w / 2 - 0.1, z - 0.06, x + w / 2 + 0.1, z + 0.06, y0 - 0.1, y0 + h + 0.1, "#dcd8cf"); boxW(glz, x - w / 2, z - 0.09, x + w / 2, z + 0.09, y0, y0 + h, "#26313b"); for (const e of w > 1.8 ? [-0.17, 0.17] : [0]) boxW(ext, x + e * w - 0.03, z - 0.11, x + e * w + 0.03, z + 0.11, y0, y0 + h, "#d4d6d8"); boxW(ext, x - w / 2 - 0.18, z - 0.17, x + w / 2 + 0.18, z + 0.17, y0 - 0.17, y0 - 0.1, "#cfc9bd"); boxW(ext, x - w / 2 - 0.22, z - 0.34, x + w / 2 + 0.22, z + 0.34, y0 + h + 0.16, y0 + h + 0.23, "#e9e5dc"); } else { const z = b.y0 + Dp * f, x = side === "w" ? b.x0 : b.x1; boxW(ext, x - 0.06, z - w / 2 - 0.1, x + 0.06, z + w / 2 + 0.1, y0 - 0.1, y0 + h + 0.1, "#dcd8cf"); boxW(glz, x - 0.09, z - w / 2, x + 0.09, z + w / 2, y0, y0 + h, "#26313b"); for (const e of w > 1.8 ? [-0.17, 0.17] : [0]) boxW(ext, x - 0.11, z + e * w - 0.03, x + 0.11, z + e * w + 0.03, y0, y0 + h, "#d4d6d8"); boxW(ext, x - 0.17, z - w / 2 - 0.18, x + 0.17, z + w / 2 + 0.18, y0 - 0.17, y0 - 0.1, "#cfc9bd"); boxW(ext, x - 0.34, z - w / 2 - 0.22, x + 0.34, z + w / 2 + 0.22, y0 + h + 0.16, y0 + h + 0.23, "#e9e5dc"); } } }
  // a white arcade of n arches; m(u, h, o) places a point: u along it, o out from it
  function arcade(m, nrm, u0, n, w, h, top, hex) {
    const bx = (a, b, o0, o1, z0, z1, c) => { const p = m(a, 0, o0), q = m(b, 0, o1); boxW(ext, Math.min(p[0], q[0]), Math.min(p[2], q[2]), Math.max(p[0], q[0]), Math.max(p[2], q[2]), z0, z1, c); };
    for (let i = 0; i <= n; i++) bx(u0 + i * w - 0.22, u0 + i * w + 0.22, -0.2, 0.2, 0, h, hex);
    for (let i = 0; i < n; i++) { const c = u0 + (i + 0.5) * w, r = w / 2 - 0.22, K = low ? 8 : 20; for (let j = 0; j < K; j++) { const a = Math.PI * j / K, b = Math.PI * (j + 1) / K, p = [c - Math.cos(a) * r, h + Math.sin(a) * r], q = [c - Math.cos(b) * r, h + Math.sin(b) * r]; ext.quad(m(p[0], p[1], 0.2), m(q[0], q[1], 0.2), m(q[0], top, 0.2), m(p[0], top, 0.2), nrm, hex); ext.quad(m(p[0], p[1], 0.2), m(q[0], q[1], 0.2), m(q[0], q[1], -0.2), m(p[0], p[1], -0.2), [0, -1, 0], "#dedad0"); } }
    bx(u0 - 0.2, u0 + n * w + 0.2, -0.2, 0.2, top - 0.02, top + 0.35, hex);
  }
  // a tiled hip roof with a red edge
  function hip(x0, z0, x1, z1, y, h, hex) {
    boxW(ext, x0, z0, x1, z1, y - 0.22, y, "#96453a"); const X = x1 - x0 > z1 - z0, r = Math.min(x1 - x0, z1 - z0) / 2, p = X ? [x0 + r, (z0 + z1) / 2] : [(x0 + x1) / 2, z0 + r], q = X ? [x1 - r, (z0 + z1) / 2] : [(x0 + x1) / 2, z1 - r];
    const A = [x0, y, z0], Bq = [x1, y, z0], Cq = [x1, y, z1], Dq = [x0, y, z1], P = [p[0], y + h, p[1]], Q = [q[0], y + h, q[1]], k = r / h, F = (a, b, c, d, n) => ext.quad(a, b, c, d, n, hex);
    if (X) { F(A, Bq, Q, P, [0, k, -1]); F(Dq, Cq, Q, P, [0, k, 1]); F(A, Dq, P, P, [-1, k, 0]); F(Bq, Cq, Q, Q, [1, k, 0]); } else { F(A, Dq, Q, P, [-1, k, 0]); F(Bq, Cq, Q, P, [1, k, 0]); F(A, Bq, P, P, [0, k, -1]); F(Dq, Cq, Q, Q, [0, k, 1]); }
  }
  {
    const b = B.arches;
    const W2 = "#f8f7f3";            // the Admission Office itself is in grounds3d.js
    for (const x of [689.5, 701.1]) { const at = (x, y) => [x, y], q = (d, z0, z1, c, b) => K.bevel(ext, at, x - d, 10573.7 - d, x + d, 10573.7 + d, z0, z1, c, b); q(0.58, 0, 0.35, "#6d6a66", 0.03); q(0.5, 0.35, 2.55, W2, 0.04); q(0.56, 2.45, 2.55, W2, 0.02); q(0.64, 2.55, 2.7, W2, 0.03); q(0.55, 2.7, 2.84, W2, 0.04); q(0.3, 2.84, 2.92, W2, 0.03); const s = new THREE.Mesh(new THREE.SphereGeometry(0.36, 28, 20), matte({ color: W2 })); s.position.set(x, 3.2, 10573.7); s.castShadow = true; root.add(s); }       // the gateposts with ball tops
    boxW(ext, 687.4, 10573.6, 687.5, 10573.7, 0, 2.4, "#4b4d50"); board(2, 1.2, 200, words("#22409a", [["Graphic Era Hill University", 0.22, 0.14, "#ffffff", "500"], ["ADMISSION BLOCK", 0.55, 0.22, "#ffffff"], ["Haldwani campus", 0.82, 0.13, "#dfe6ff", "500"]]), 687.45, 2.3, 10573.56, 0, -1);
    boxW(ext, b.x0, b.y0, b.x1, b.y1, 0, 7.2, W2); hip(b.x0 - 0.8, b.y0 - 2.6, b.x1 + 0.8, b.y1 + 0.8, 7.4, 2.6, "#8f4a3a"); boxW(ext, b.x0 - 0.1, b.y0 - 2.2, b.x1 + 0.1, b.y0, 3.75, 4, "#e9e5dc"); arcade((u, h, o) => [u, h, b.y0 - 2 - o], [0, 0, -1], b.x0 + 0.25, 7, 2.86, 2, 3.5, W2);
    for (let i = 0; i < 7; i++) { const c = b.x0 + 1.7 + i * 2.86, z = b.y0 - 0.04; boxW(glz, c - 0.55, z - 0.04, c + 0.55, z, 4.6, 5.9, "#26313b"); { const z2 = z - 0.05; boxW(ext, c - 0.66, z2 - 0.05, c - 0.55, z2, 4.5, 5.9, "#dcd8cf"); boxW(ext, c + 0.55, z2 - 0.05, c + 0.66, z2, 4.5, 5.9, "#dcd8cf"); boxW(ext, c - 0.03, z2 - 0.04, c + 0.03, z2, 4.6, 6.4, "#d4d6d8"); boxW(ext, c - 0.55, z2 - 0.04, c + 0.55, z2, 5.86, 5.92, "#d4d6d8"); for (let j = 0; j < 14; j++) { const p = Math.PI * j / 14, q = Math.PI * (j + 1) / 14, R = (t, r) => [c - Math.cos(t) * r, 5.9 + Math.sin(t) * r, z2 - 0.05]; ext.quad(R(p, 0.55), R(q, 0.55), R(q, 0.66), R(p, 0.66), [0, 0, -1], "#dcd8cf"); } }
      for (let j = 0; j < 14; j++) { const p = Math.PI * j / 14, q = Math.PI * (j + 1) / 14; glz.quad([c, 5.9, z - 0.04], [c - Math.cos(p) * 0.55, 5.9 + Math.sin(p) * 0.55, z - 0.04], [c - Math.cos(q) * 0.55, 5.9 + Math.sin(q) * 0.55, z - 0.04], [c, 5.9, z - 0.04], [0, 0, -1], "#26313b"); } }
    for (const s of ["w", "e", "s"]) { windows(b, s, 4.7, s === "s" ? 6 : 4, 1.3, 1.6); windows(b, s, 1, s === "s" ? 6 : 4, 1.3, 1.6); } windows(b, "n", 1, 6, 1.3, 1.6); boxW(ext, b.x0 + 8.6, b.y0 - 0.1, b.x0 + 11, b.y0, 0, 2.5, "#3a2a22");
    // a hut you can look into: thin walls, a shelf of goods at the back, and an opening over the counter on the side (nx, nz) faces, from a to b along it
    const hut = (q, hex, z0, z1, nx, nz, a, b, sill, head) => {
      const T = 0.1, IN = "#d9cdb8", X = nx > 0 ? q.x1 : q.x0, wall = (s0, s1, h0, h1) => nx ? boxW(ext, Math.min(X, X - nx * T), s0, Math.max(X, X - nx * T), s1, h0, h1, hex) : boxW(ext, s0, q.y1 - T, s1, q.y1, h0, h1, hex), u0 = nx ? q.y0 : q.x0, u1 = nx ? q.y1 : q.x1;
      wall(u0, a, z0, z1); wall(b, u1, z0, z1); wall(a, b, z0, sill); wall(a, b, head, z1); boxW(ext, q.x0, q.y0, q.x1, q.y1, z0 - 0.02, z0 + 0.02, "#8d8a84"); boxW(ext, q.x0, q.y0, q.x1, q.y1, z1 - 0.04, z1, IN);
      if (nx) { boxW(ext, q.x0, q.y0, q.x1, q.y0 + T, z0, z1, hex); boxW(ext, q.x0, q.y1 - T, q.x1, q.y1, z0, z1, hex); const B0 = nx > 0 ? q.x0 : q.x1 - T; boxW(ext, B0, q.y0, B0 + T, q.y1, z0, z1, hex); } else { boxW(ext, q.x0, q.y0, q.x0 + T, q.y1, z0, z1, hex); boxW(ext, q.x1 - T, q.y0, q.x1, q.y1, z0, z1, hex); boxW(ext, q.x0, q.y0, q.x1, q.y0 + T, z0, z1, hex); }
      const F = nx ? X - nx * 1.75 : q.y1 - 1.75, put1 = (s0, s1, d0, d1, h0, h1, c) => nx ? boxW(ext, Math.min(F - nx * d0, F - nx * d1), s0, Math.max(F - nx * d0, F - nx * d1), s1, h0, h1, c) : boxW(ext, s0, F - d1, s1, F - d0, h0, h1, c);          // the inner back wall with its shelves
      put1(u0 + T, u1 - T, 0.35, 0.4, z0, z1, IN); for (const h of [z0 + 0.95, z0 + 1.4, z0 + 1.85]) { put1(a, b, 0, 0.35, h, h + 0.04, "#7d5a3a"); for (let i = 0, s = a + 0.1; s < b - 0.2; i++, s += 0.27) if ((i * 7 + Math.round(h * 10)) % 5) put1(s, s + 0.17, 0.08, 0.26, h + 0.04, h + 0.18 + (i * 3 % 4) * 0.045, ["#b3202a", "#e6a92c", "#f2efe6", "#2f7a3f", "#2563a8", "#d9772b"][(i * 5 + Math.round(h * 10)) % 6]); }
    };
    const kiosk = (q, hex, name, nx, nz) => { hut(q, hex, 0, q.ht - 0.3, nx, nz, q.y0 + (q.y1 - q.y0) * 0.1, q === B.bakery ? 10577.95 : q.y1 - (q.y1 - q.y0) * 0.1, 1, q.ht - 1.02); boxW(ext, q.x0 - 0.5, q.y0 - 0.5, q.x1 + 0.5, q.y1 + 0.5, q.ht - 0.3, q.ht, "#f0eee8"); const cx = (q.x0 + q.x1) / 2, cz = (q.y0 + q.y1) / 2, X = cx + nx * ((q.x1 - q.x0) / 2 + 0.06), Z = cz + nz * ((q.y1 - q.y0) / 2 + 0.06), w = nx ? q.y1 - q.y0 : q.x1 - q.x0; board(w * 0.94, 0.66, 110, words(hex, [[name, 0.53, 0.62, "#ffffff"]]), X, q.ht - 0.72, Z, nx, nz); boxW(ext, X - (nx ? 0.3 : w * 0.42), Z - (nz ? 0.3 : w * 0.42), X + (nx ? 0.3 : w * 0.42), Z + (nz ? 0.3 : w * 0.42), 0.9, 1, "#e9e6dd"); };
    kiosk(B.tuck, "#a8392f", "Tuck Shop", 1, 0); boxW(ext, B.tuck.x0 - 0.6, B.tuck.y0 - 0.6, B.tuck.x1 + 0.6, B.tuck.y1 + 0.6, B.tuck.ht, B.tuck.ht + 0.12, "#a8392f");
    { const n = B.nescafe, WD = "#8a4a2c"; boxW(ext, n.x0 - 0.3, n.y0 - 0.3, n.x1 + 0.3, n.y1 + 0.5, 0, 0.3, "#2a2b2d"); hut(n, WD, 0.3, 2.9, 0, 1, n.x0 + 1.7, n.x1 - 0.2, 1.2, 2.7); for (let x = n.x0 + 0.1; x < n.x1; x += 0.2) { const o = x > n.x0 + 1.66 && x < n.x1 - 0.2; boxW(ext, x, n.y1, x + 0.02, n.y1 + 0.012, 0.3, o ? 1.1 : 2.9, "#6b3820"); if (o) boxW(ext, x, n.y1, x + 0.02, n.y1 + 0.012, 2.7, 2.9, "#6b3820"); }
      const e = [[n.x0 - 1.1, n.y0 - 0.8, 3.5], [n.x1 + 1.1, n.y0 - 0.8, 3.1], [n.x1 + 1.1, n.y1 + 1.3, 3.1], [n.x0 - 1.1, n.y1 + 1.3, 3.5]], P = (o) => e.map((p) => [p[0], p[2] + o, p[1]]); ext.quad(...P(0.2), [0, 1, 0], "#23262b"); ext.quad(...P(0), [0, -1, 0], "#e9e0cf"); for (let i = 0; i < 4; i++) { const a = e[i], c = e[(i + 1) % 4], nn = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]][i]; ext.quad([a[0], a[2], a[1]], [c[0], c[2], c[1]], [c[0], c[2] + 0.2, c[1]], [a[0], a[2] + 0.2, a[1]], nn, "#23262b"); } for (let i = 0; i < 12; i++) { const x = n.x0 - 1 + i * 0.6, y = 3.72 - (x - n.x0 + 1.1) / 7.2 * 0.4; boxW(ext, x, n.y0 - 0.8, x + 0.08, n.y1 + 1.3, y - 0.02, y + 0.05, "#33363b"); }
      boxW(ext, n.x0 + 1.6, n.y1, n.x1 - 0.1, n.y1 + 0.35, 1.1, 1.2, "#1d1e20"); board(3.4, 0.62, 130, words("#1d1e20", [["NESCAFE", 0.54, 0.86, "#ffffff", "800"]]), (n.x0 + n.x1) / 2 + 0.2, 4.05, n.y1 + 1.1, 0, 1); boxW(ext, n.x0 + 1, n.y1 + 1, n.x1 - 0.5, n.y1 + 1.08, 3.3, 4.4, "#1d1e20");
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.42, 28), matte({ color: "#1d1e20" })); disc.position.set(n.x0 + 0.8, 2.2, n.y1 + 0.03); root.add(disc); } kiosk(B.bakery, "#8a4a3a", "Primrose Bakery", -1, 0);
    const s = B.shrine; boxW(ext, s.x0, s.y0, s.x1, s.y1, 0, 2.2, "#f2a65a"); boxW(ext, s.x0 + 0.5, s.y0 + 0.5, s.x1 - 0.5, s.y1 - 0.5, 0.5, 1.9, "#7B2230"); for (let i = 0; i < 6; i++) { const q = i * 0.17; boxW(ext, s.x0 + q, s.y0 + q, s.x1 - q, s.y1 - q, 2.2 + i * 0.42, 2.62 + i * 0.42, i % 2 ? "#e8863a" : "#f7c58a"); } boxW(ext, s.x0 + 0.4, s.y1 - 0.02, s.x1 - 0.4, s.y1 + 0.02, 0.4, 1.8, "#5a1a22");

    const m = B.midas; boxW(glz, m.x0 + 0.2, m.y0 + 0.2, m.x1 - 0.2, m.y1 - 0.2, 0, 13, "#31475a"); for (let f = 0; f <= 4; f++) boxW(ext, m.x0, m.y0, m.x1, m.y1, f * 3.2 - (f ? 0.4 : 0), f * 3.2 + 0.5, f === 4 ? "#c98a2b" : "#e4ded2"); for (let i = 0; i <= 6; i++) boxW(ext, m.x0 - 0.1, m.y0 + i * 5.45 - 0.3, m.x0 + 0.3, m.y0 + i * 5.45 + 0.3, 0, 13.3, "#e4ded2"); board(16, 1.8, 160, words("#1d3a5f", [["Midas Square", 0.53, 0.62, "#ffffff"]]), m.x0 - 0.15, 11.6, 10595.5, -1, 0); boxW(ext, 763, 10577.6, 783.6, 10611.6, 0, 0.04, "#8b8c8c");
    const q = B.banquet; boxW(ext, q.x0, q.y0, q.x1, q.y1, 0, 7, "#f0dcb8"); boxW(ext, q.x0 - 0.3, q.y0 - 0.3, q.x1 + 0.3, q.y1 + 0.3, 7, 7.5, "#96453a"); windows(q, "n", 1.2, 4, 2, 4); windows(q, "e", 1.2, 5, 2, 4); board(13, 1.1, 110, words("#7B2230", [["Mahalakshmi Banquet Hall", 0.53, 0.6, "#f7d774"]]), 664.5, 6.2, q.y0 - 0.2, 0, -1);
    boxW(ext, 762, 10503, 806, 10560, 0, 0.03, "#9b978c"); boxW(ext, B.pumpshop.x0, B.pumpshop.y0, B.pumpshop.x1, B.pumpshop.y1, 0, 4, "#f0eee8"); windows(B.pumpshop, "w", 1, 3, 2, 1.7); boxW(ext, 772, 10520, 790, 10546, 5.24, 6.1, "#f3d21a", "#e9e6dd"); boxW(ext, 771.9, 10519.9, 790.1, 10546.1, 5.2, 5.5, "#1f4fa8");       // petrol pump canopy
    for (const X of [777, 785]) for (const Z of [10526, 10540]) { boxW(ext, X - 0.25, Z - 0.25, X + 0.25, Z + 0.25, 0, 5.2, "#e9e6dd"); boxW(ext, X - 0.4, Z + 1, X + 0.4, Z + 2, 0.1, 1.9, "#f3d21a"); boxW(glz, X - 0.42, Z + 1.2, X + 0.42, Z + 1.8, 1.2, 1.7, "#20262c"); } board(9, 0.8, 100, words("#1f4fa8", [["Petrol Pump", 0.53, 0.7, "#ffffff"]]), 771.85, 5.75, 10533, -1, 0);
  }
  for (const l of D.wall) for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, w = (t, h0, h1, c) => { const p = [[a[0] - uz * t, a[1] + ux * t], [b[0] - uz * t, b[1] + ux * t], [b[0] + uz * t, b[1] - ux * t], [a[0] + uz * t, a[1] - ux * t]]; ext.prism(p, h0, h1, c, c); if (h0 > 1.6) under(ext, p, h0, c); }; w(0.12, 0.3, 1.95, "#ece5d8"); w(0.16, 0, 0.3, "#8f887c"); w(0.19, 1.95, 2.03, "#a04c3f"); w(0.14, 2.03, 2.1, "#8f4238"); const n = Math.max(1, Math.round(len / 3.2)), at = (u, v) => [a[0] + ux * u - uz * v, a[1] + uz * u + ux * v]; for (let i = 0; i <= n; i++) { const t = Math.min(len - 0.16, Math.max(0.16, len * i / n)); ext.prism([at(t - 0.16, -0.18), at(t + 0.16, -0.18), at(t + 0.16, 0.18), at(t - 0.16, 0.18)], 0, 2.12, "#e6dece", "#96453a"); const cap = [at(t - 0.21, -0.23), at(t + 0.21, -0.23), at(t + 0.21, 0.23), at(t - 0.21, 0.23)]; ext.prism(cap, 2.12, 2.2, "#96453a", "#a04c3f"); under(ext, cap, 2.12, "#96453a"); } }

  /* ---------------------------------------------------------------- courts */
  {
    const court = (p, draw, px, py) => { const t = canvasTex(px, py, draw), g = new GB(); g.quad([p[0][0], 0.045, p[0][1]], [p[1][0], 0.045, p[1][1]], [p[2][0], 0.045, p[2][1]], [p[3][0], 0.045, p[3][1]], [0, 1, 0], "#ffffff", [0, 1, 1, 1, 1, 0, 0, 0]); put(g, matte({ map: t, vertexColors: true }), { cast: false }); };
    court(D.courts.basket, (g, w, h) => { g.fillStyle = "#5b6b7a"; g.fillRect(0, 0, w, h); const m = 26; g.fillStyle = "#73879a"; g.fillRect(m, m, w - 2 * m, h - 2 * m); g.strokeStyle = "#f4f4ee"; g.lineWidth = 5; g.strokeRect(m, m, w - 2 * m, h - 2 * m); g.beginPath(); g.moveTo(m, h / 2); g.lineTo(w - m, h / 2); g.stroke(); g.fillStyle = "#a8423c"; g.beginPath(); g.arc(w / 2, h / 2, 46, 0, 7); g.fill(); g.stroke(); for (const s of [0, 1]) { const y = s ? h - m : m, d = s ? -1 : 1; g.fillStyle = "#a8423c"; g.fillRect(w / 2 - 50, Math.min(y, y + d * 150), 100, 150); g.strokeRect(w / 2 - 50, Math.min(y, y + d * 150), 100, 150); g.beginPath(); g.arc(w / 2, y + d * 40, 170, s ? Math.PI : 0, s ? 0 : Math.PI); g.stroke(); } }, 480, 800);
    court(D.courts.volley, (g, w, h) => { g.fillStyle = "#b98a5e"; g.fillRect(0, 0, w, h); g.strokeStyle = "#f4f4ee"; g.lineWidth = 5; g.strokeRect(24, 24, w - 48, h - 48); g.beginPath(); g.moveTo(w / 2, 24); g.lineTo(w / 2, h - 24); g.stroke(); }, 512, 360);
    court(D.courts.cricket, (g, w, h) => { g.fillStyle = "#8fae62"; g.fillRect(0, 0, w, h); g.fillStyle = "#c9b184"; for (const x of [0.25, 0.75]) g.fillRect(w * x - 26, 20, 52, h - 40); g.strokeStyle = "#fff"; g.lineWidth = 3; for (const x of [0.25, 0.75]) for (const y of [60, h - 60]) { g.beginPath(); g.moveTo(w * x - 26, y); g.lineTo(w * x + 26, y); g.stroke(); } }, 256, 400);
    for (const [x, z, s] of [[268.5, 10584.4, 1], [266.4, 10613.9, -1]]) {          // hoops
      boxW(ext, x - 0.12, z - 0.12, x + 0.12, z + 0.12, 0, 3.6, "#e9e9e6"); boxW(ext, x - 0.08, Math.min(z, z + s * 1.5), x + 0.08, Math.max(z, z + s * 1.5), 3.45, 3.6, "#e9e9e6"); boxW(ext, x - 0.9, z + s * 1.5 - 0.03, x + 0.9, z + s * 1.5 + 0.03, 2.9, 4, "#f7f7f4"); boxW(ext, x - 0.3, z + s * 1.5 - 0.05, x + 0.3, z + s * 1.5 + 0.05, 3.05, 3.5, "#c0392b"); boxW(ext, x - 0.27, z + s * 1.5 - 0.06, x + 0.27, z + s * 1.5 + 0.06, 3.11, 3.44, "#f7f7f4");
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.02, 6, 18).rotateX(Math.PI / 2), matte({ color: "#e0552b" })); r.position.set(x, 3.05, z + s * 1.8); root.add(r);
    }
    const net = matte({ map: canvasTex(256, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = "#f4f4f0"; g.lineWidth = 2; for (let i = 0; i <= w; i += 10) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); } for (let i = 0; i <= h; i += 10) { g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } g.lineWidth = 8; g.beginPath(); g.moveTo(0, 3); g.lineTo(w, 3); g.stroke(); }), transparent: true, side: THREE.DoubleSide });
    for (const z of [10567.6, 10580.4]) boxW(ext, 267.7, z - 0.06, 267.82, z + 0.06, 0, 2.5, "#e9e9e6"); const nm = new THREE.Mesh(new THREE.PlaneGeometry(12.8, 1), net); nm.position.set(267.76, 1.95, 10574); nm.rotation.y = Math.PI / 2; root.add(nm);
    for (const x of [257.6, 264.6, 271.6]) for (const z of [10619.5, 10629.5, 10640]) boxW(ext, x - 0.05, z - 0.05, x + 0.05, z + 0.05, 0, 3, "#5d6166"); for (const x of [257.6, 264.6, 271.6]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(20.5, 3), net.clone()); w.material.opacity = 0.4; w.position.set(x, 1.5, 10629.7); w.rotation.y = Math.PI / 2; root.add(w); }
    for (const x of [261, 268.2]) for (const s of [-0.12, 0, 0.12]) boxW(ext, x + s - 0.018, 10622, x + s + 0.018, 10622.04, 0, 0.71, "#e8d9b0");
  }

  /* ---------------------------------------------------------------- planting, lamps, benches, pots */
  const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
  const frond = (x, y, z, a, len, w, drop, hex) => { const c = new THREE.Color(hex), ca = Math.cos(a), sa = Math.sin(a), i = leaf.p.length / 3; for (const [u, v] of [[0, -1], [1, -1], [1, 1], [0, 1]]) { leaf.p.push(x + ca * u * len - sa * v * w, y - u * len * drop, z + sa * u * len + ca * v * w); leaf.n.push(ca * 0.4, 0.8, sa * 0.4); leaf.c.push(c.r, c.g, c.b); leaf.u.push(0.51 + u * 0.48, (v + 1) / 2); } leaf.i.push(i, i + 1, i + 2, i, i + 2, i + 3); };
  const wood = [], HUE = ["#ffffff", "#eef5d8", "#dfeac6", "#f6f3d2"];
  for (const t of D.trees) {
    if (forest && t.k !== "palm") {
      const q = hash(t.x, t.y), K = { norfolk: ["pine", 3.9, 0.82], ball: ["bush", 1.75, 0.62], bush: ["bush", 1.35, 0.95], champa: ["ash", 2.5, 0.95], slim: ["slim", 3.9, 1.1], young: ["young", 2.7, 1] }[t.k] || [["oak", 2.5, 1.15], ["ash", 2.5, 1], ["oak2", 2.6, 1.1], ["ash2", 2.5, 1.05]][(q * 4) | 0];
      wood.push({ x: t.x, z: t.y, k: K[0], h: (t.k === "mango" || !t.k ? 2.2 : 0) + t.r * K[1] * (0.9 + q * 0.2) * (t.k === "mango" || !t.k ? 0.8 : 1), w: K[2], a: q * 40, c: HUE[(q * 4) | 0] }); continue;
    }
    const h = hash(t.x, t.y), r = t.r, col = (b) => "#" + new THREE.Color(b).offsetHSL((h - 0.5) * 0.04, 0, (h - 0.5) * 0.06).getHexString();
    if (t.k === "norfolk") {                         // the tiered pine beside the sign
      const H = r * 3.6; addGeo(green, trunkGeo, 0.8, H, 0.8, t.x, H / 2, t.y, "#5d4a38"); const n = low ? 7 : 12;
      for (let q = 0; q < n; q++) { const f = q / (n - 1), len = r * (1.15 - f * 0.95), y = H * (0.16 + f * 0.82); for (let s = 0; s < (low ? 6 : 11); s++) frond(t.x, y + (s % 2) * 0.12, t.y, s * (low ? 1.047 : 0.571) + q * 0.5, len, len * (low ? 0.26 : 0.15), -0.04 + f * -0.25, col("#3f6a42")); }
    } else if (t.k === "ball") { addGeo(green, trunkGeo, 0.4, r, 0.4, t.x, r / 2, t.y, "#6d5640"); crown(leaf, t.x, r * 0.95, t.y, r * 0.72, r * 0.72, low ? 10 : 22, r * 0.8, col("#7f9c3c"), h * 9);
    } else if (t.k === "bush") crown(leaf, t.x, r * 0.5, t.y, r, r * 0.6, low ? 8 : 16, r * 0.9, col("#5f8440"), h * 9);
    else if (t.k === "palm") { for (let q = 0; q < (low ? 7 : 12); q++) { const a = q * 2.4 + h * 6; frond(t.x, 1.5 + (q % 3) * 0.45, t.y, a, 1.5, 0.34, 0.15 + (q % 3) * 0.2, col("#5f8f45")); } addGeo(green, trunkGeo, 0.5, 1.8, 0.5, t.x, 0.9, t.y, "#7a6a48");
    } else if (t.k === "champa") { addGeo(green, trunkGeo, 0.7, r * 1.3, 0.7, t.x, r * 0.65, t.y, "#8d7a62"); crown(leaf, t.x, r * 1.5, t.y, r, r * 0.65, low ? 10 : 20, r * 0.9, col("#5d8a45"), h * 7); for (let q = 0; q < 12; q++) { const a = q * 2.4; leafCard(leaf, t.x + Math.cos(a) * r * 0.85, r * 1.55 + Math.sin(q * 5) * r * 0.45, t.y + Math.sin(a) * r * 0.85, r * 0.2, r * 0.2, a, 0.3, [t.x, r, t.y], "#ffffff"); }
    } else if (t.k === "slim") { const th = 3 + r * 1.4; addGeo(green, trunkGeo, 0.8, th + r, 0.8, t.x, (th + r) / 2, t.y, "#b8ab92"); crown(leaf, t.x, th + r * 0.9, t.y, r * 0.75, r * 1.7, low ? 9 : 18, r * 1.05, col("#64884a"), h * 5);
    } else { const th = 2.2 + r * 0.5; addGeo(green, trunkGeo, 1, th + r * 0.5, 1, t.x, (th + r * 0.5) / 2, t.y, "#6d5640"); crown(leaf, t.x, th + r * 0.75, t.y, r, r * 0.85, low ? 12 : 26, r * 1.1, col("#5c8040"), h * 7); }
  }
  for (const [a, b] of D.hedges.concat(D.grounds.hedges)) {                   // clipped hedges with leafy tops
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, w = 0.35; hedge.prism([[a[0] - uz * w, a[1] + ux * w], [b[0] - uz * w, b[1] + ux * w], [b[0] + uz * w, b[1] - ux * w], [a[0] + uz * w, a[1] - ux * w]], 0, 0.6, "#2c4218", "#35501d");
    if (!low) for (let t = 0.1; t < len; t += 0.2) { const q = hash(t, a[0]), x = a[0] + ux * t, z = a[1] + uz * t, hue = q < 0.3 ? "#86a844" : q < 0.6 ? "#5f8a35" : "#74993c"; for (const s of [-0.36, 0.36]) leafCard(leaf, x - uz * s, 0.16 + q * 0.3, z + ux * s, 0.5, 0.5, Math.atan2(uz, ux) + (q - 0.5) * 0.7, 0.14 * Math.sign(s), [x, 0.1, z], hue); leafCard(leaf, x - uz * (q - 0.5) * 0.5, 0.62, z + ux * (q - 0.5) * 0.5, 0.5, 0.62, Math.atan2(uz, ux) + q * 3, 1.25, [x, 0.1, z], hue); }
    if (!low) for (const [e, d] of [[a, -1], [b, 1]]) for (let i = 0; i < 9; i++) { const v = ((i % 3) - 1) * 0.24, y = 0.14 + (i / 3 | 0) * 0.2, q = hash(i, e[0]); leafCard(leaf, e[0] + ux * d * 0.04 - uz * v, y, e[1] + uz * d * 0.04 + ux * v, 0.46, 0.42, Math.atan2(uz, ux) + 1.571 + (q - 0.5) * 0.6, 0.12, [e[0] - ux * d, 0.1, e[1] - uz * d], q < 0.35 ? "#86a844" : "#648f37"); }      // leafy ends
    for (let t = 0.25; t < len; t += low ? 1 : 0.42) { const x = a[0] + ux * t, z = a[1] + uz * t; for (const s of [-0.3, 0.3]) leafCard(leaf, x - uz * s, 0.52 + hash(t, s) * 0.16, z + ux * s, 0.72, 0.6, Math.atan2(uz, ux) + (hash(t, s * 3) - 0.5), 0.3 * Math.sign(s), [x, 0.2, z], hash(t, 4) < 0.35 ? "#b6c24a" : "#6f9a3c"); }
  }
  if (forest) forest.add("campus", wood, root);
  const pools = [];
  for (const [x, z, a] of D.lamps) {                 // curved grey lamp posts
    K.shape(steel, new THREE.CylinderGeometry(0.17, 0.19, 0.06, 14), new THREE.Matrix4().makeTranslation(x, 0.03, z), "#7d8388"); K.tube(steel, [x, 0, z], [x, 0.9, z], 0.085, "#8d9399", 12); K.tube(steel, [x, 0.9, z], [x, 6.4, z], 0.065, "#a4aab0", 12, 0.045); const ca = Math.cos(a), sa = Math.sin(a); let p = [0, 6.4]; for (let i = 1; i <= 5; i++) { const t = i / 5 * 1.45, q = [(1 - Math.cos(t)) * 1.5, 6.4 + Math.sin(t) * 1.1]; K.tube(steel, [x + ca * p[0], p[1], z + sa * p[0]], [x + ca * q[0], q[1], z + sa * q[0]], 0.04, "#a4aab0", 8); p = q; }
    const lx = x + ca * 1.6, lz = z + sa * 1.6; { const M = new THREE.Matrix4().makeRotationY(-a).setPosition(lx, 7.44, lz); K.shape(steel, new THREE.BoxGeometry(0.66, 0.07, 0.24), M, "#4a4e53"); K.shape(lampG, new THREE.BoxGeometry(0.5, 0.02, 0.18), M.setPosition(lx, 7.4, lz), "#ffffff"); } pools.push([lx, lz]);
  }
  for (const [x, z] of D.pots) { const y = D.floorAt(x, z, 0); addGeo(ext, trunkGeo, 1.1, 0.45, 1.1, x, y + 0.23, z, "#b5573f"); crown(leaf, x, y + 0.75, z, 0.4, 0.4, low ? 4 : 8, 0.5, "#6a9040", hash(x, z) * 5); }

  /* ---------------------------------------------------------------- rooms */
  {
    for (const w of D.inner) {
      const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), u = [(w.b[0] - w.a[0]) / len, (w.b[1] - w.a[1]) / len], q = (g, t0, t1, o, z0, z1, c) => boxL(g, Math.min(w.a[0] + u[0] * t0, w.a[0] + u[0] * t1) - (u[1] ? o : 0), Math.min(w.a[1] + u[1] * t0, w.a[1] + u[1] * t1) - (u[0] ? o : 0), Math.max(w.a[0] + u[0] * t0, w.a[0] + u[0] * t1) + (u[1] ? o : 0), Math.max(w.a[1] + u[1] * t0, w.a[1] + u[1] * t1) + (u[0] ? o : 0), z0, z1, c);
      for (const [a, b] of D.stretches(w)) { q(ins, a, b, 0.1, 0, D.CEIL, "#f5f1e8"); q(ins, a, b, 0.115, 0, 0.14, "#7B2230"); q(ins, a, b, 0.112, 1.02, 1.08, "#c9b79c"); }
      for (const [c, dw] of w.doors || []) { q(ins, c - dw / 2, c + dw / 2, 0.1, 2.5, D.CEIL, "#f5f1e8"); for (const e of [-1, 1]) q(ins, c + e * dw / 2 - 0.05, c + e * dw / 2 + 0.05, 0.14, 0, 2.55, "#8a5a36"); q(ins, c - dw / 2, c + dw / 2, 0.14, 2.5, 2.6, "#8a5a36"); }
    }
    const fg = new GB(); rooms.furnish(fg, D.furn, (x, y) => L(x, y), (g, f) => boxL(g, f[0], f[1], f[2], f[3], f[4], f[5], f[6])); rooms.tag(ins); put(fg, roomMat, { to: inside, cast: false, near: 46, cell: 16 });
    const lightAt = (x, y) => { flatL(bright, x - 0.6, y - 0.6, x + 0.6, y + 0.6, D.CEIL - 0.02, "#ffffff", false); rooms.lamp(x, y); };
    for (const r of D.slabs) for (let x = r[0] + 2.6; x < r[2] - 1; x += 4.4) for (let y = r[1] + 2.6; y < r[3] - 1; y += 4.4) lightAt(x, y); for (let y = 3; y < 118; y += 4.4) lightAt(-17, y);
    put(ins, roomMat, { to: inside, cast: false }); put(flo, floorMat, { to: inside, cast: false }); put(views, rooms.viewMat, { to: inside, cast: false });
    for (const [t, x, y, a, w, z] of D.signs) boardL(w, 0.5, 84, words("#7B2230", [[t, 0.54, 0.62, "#ffffff"]]), x, y, z, Math.cos(a), 0, inside, true);
    boardL(9, 1.7, 220, words("#f5f1e8", [["Graphic Era Hill University", 0.36, 0.42, "#7B2230"], ["Haldwani campus", 0.78, 0.24, "#17243A", "500"]]), -9, 59.86, 2.75, 0, -1, inside, true);
    boardL(6.8, 0.9, 120, words("#f7f8f6", [["Open Auditorium", 0.54, 0.6, "#7B2230"]]), -29, 97.6, 3.2, 0, -1, inside, true);
    boardL(5.4, 1.5, 200, words("#f7f8f6", [["Data structures", 0.3, 0.26, "#17243A", "500"], ["Stacks, queues and trees", 0.66, 0.2, "#4a6fa0", "400"]]), -6.5, 0.33, 2.3, 0, 1, inside, true); boardL(5.4, 1.5, 200, words("#f7f8f6", [["Operating systems", 0.3, 0.26, "#17243A", "500"], ["Process scheduling", 0.66, 0.2, "#4a6fa0", "400"]]), -6.5, 22.43, 2.3, 0, 1, inside, true);
    for (const [x, y, a, look] of low ? D.sitters.filter((s, i) => i % 3 === 0) : D.sitters) { const m = sitter("sit", look, false), p = L(x, y); m.position.set(p[0], 0.52, p[1]); m.rotation.y = -(a + A); m.castShadow = false; inside.add(m); }
  }
  const bm = new THREE.MeshBasicMaterial({ vertexColors: true });
  const block = buildTower({ rooms, GB, D, low, root, ext, glz, boxL, flatL, V, dirL, put, boardL, words, GEHU, sf, real, roomMat, floorMat, glowMat: bm, canvasTex, matte, sitter });
  buildEntrance({ GB, D, real, low, root, ext, gloss, steel, pane, glz, lampG, leaf, roadG, paver, V, L, dirL, matte, canvasTex, leafCard, crown, words, board, K, signs: boards });
  buildGrounds({ GB, D, real, low, root, forest, put, ext, gloss, steel, pane, glz, lampG, leaf, hedge, sf, shiny, stoneMat, roadMat: k.roadMat, matte, canvasTex, leafCard, crown, words, board, boxW, K, V, L, B, windows, hip, arcade, pools, boards });
  for (const p of [[731, 10569], [722, 10569], [712, 10568], [702, 10567.5], [702, 10581], [702, 10588.5], [702, 10596], [687, 10603.4], [695, 10603.4]]) pools.push(p);      // the gate's floodlights on the road
  put(roadG, k.roadMat, { cast: false }); put(paver, paveMat, { cast: false }); put(gloss, glossMat); put(steel, steelMat); put(pane, paneMat, { cast: false, whole: true }).renderOrder = 2;
  put(ext, builtMat); put(glz, glass, { cast: false }); put(cei, roomMat, { cast: false }); put(green, plainMat); put(hedge, real ? sf(matte({ vertexColors: true }), "grass", { s: 1.4, k: 0.9, n: 1.6, out: true }) : plainMat); put(leaf, leafMat); put(lampG, lampMat, { cast: false });
  put(bright, bm, { to: inside, cast: false, whole: true }).receiveShadow = false;
  const pg = new GB(), R = 7; for (const [x, z] of pools) pg.quad([x - R, 0.07, z - R], [x + R, 0.07, z - R], [x + R, 0.07, z + R], [x - R, 0.07, z + R], [0, 1, 0], "#ffffff", [0, 0, 1, 0, 1, 1, 0, 1]); const pm = pg.mesh(k.poolMat); pm.renderOrder = 1; root.add(pm);

  /* a canal runs between the campus and the highway */
  { const g = new GB(), c = [[739, 10397], [733, 10470], [725, 10566.8], [724.4, 10574], [717, 10683], [709, 10871], [708, 10898]]; for (let i = 1; i < c.length; i++) g.strip(c[i - 1][0], c[i - 1][1], c[i][0], c[i][1], 2.4, 0.016, "#5f7f86", 1); put(g, plainMat, { cast: false }); }

  root.traverse((m) => { m.matrixAutoUpdate = false; m.updateMatrix(); });
  const roomLight = new THREE.HemisphereLight("#fffaf0", "#cfc8ba", 0); scene.add(roomLight); let dark = 0;      // after dark, the ceiling panels light the people in the rooms too
  return {
    roomMat, rooms,
    // food on the counters, the kitchen, menus and lamps (food3d.js)
    dress: (paintJoin, food) => dressCounters({ D, food, paintJoin, roomMat, plainMat, glassMat: paneMat, inside, root, boardL, board, L, dirL, low, lamp: rooms.lamp, tag3(g) { const n = g.attributes.position.count, u = new Float32Array(n * 2); rooms.tag({ c: g.attributes.color.array, u }); g.setAttribute("uv", new THREE.BufferAttribute(u, 2)); return g; } }),
    update(x, y, z, riding, foot) { block(x, y, z, riding, foot); roomLight.intensity = dark && z < 31 && D.indoors(x, y) ? dark * 2.4 : 0; const p = D.toL(x, y), near = p[0] > -75 && p[0] < 60 && p[1] > -45 && p[1] < 165; root.visible = Math.hypot(x - 480, y - 10640) < 900; if (inside.visible !== near) inside.visible = near; if (near) for (const [m, c, r, d] of nearOnly) m.visible = Math.hypot(c.x - x, c.z - y) < d + r; },
    night(n) { dark = n; rooms.night(n); glass.emissiveIntensity = n * 0.55; bm.color.setScalar(1); for (const m of boards) m.emissiveIntensity = n * (m.userData.glow ? 0.9 : 0.4); pm.visible = n > 0; }
  };
}
