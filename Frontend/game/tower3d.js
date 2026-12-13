/* Haldwani Drive: draws the campus's nine-floor block, outside and in, from `tower` in campus.js.
   Walls are the same on all floors, so one copy of them moves to the floor you are on; each floor's furniture is made when you first get there.
   Windows are dark from outside and clear from inside, so you can look out over the town. */
import * as THREE from "three";

export function buildTower(k) {
  const { GB, D, low, root, ext, glz, boxL, flatL, V, dirL, put, boardL, words, GEHU, roomMat, floorMat, glowMat, canvasTex, matte, sitter } = k;
  const T = D.tower, FH = T.fh, N = T.floors, L = D.L, CE = 3.3, WHITE = "#eeebe3", MAROON = "#742327";
  const len = (w) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
  const shut = (g) => { g.traverse((m) => { m.matrixAutoUpdate = false; m.updateMatrix(); }); return g; };

  /* brick panels in a pale concrete frame */
  const brickT = canvasTex(256, 256, (g, w) => { g.fillStyle = "#cfc4b6"; g.fillRect(0, 0, w, w); const h = w / 24, b = w / 8; for (let r = 0; r < 24; r++) for (let i = -1; i < 9; i++) { const v = 205 + ((i * 37 + r * 53 + 999) % 50); g.fillStyle = `rgb(${v},${v - 6},${v - 10})`; g.fillRect(i * b + (r % 2) * b / 2 + 1, r * h + 1, b - 2, h - 2); } }, true);
  const brick = new GB();
  // the solid pieces and window holes of one bay of wall
  function bay(w, t0, t1, emit) {
    const bw = t1 - t0, z0 = w.yard ? 0.9 : 0.95, z1 = w.yard ? 2.75 : 2.5, ww = w.yard ? bw - 0.8 : Math.min(1.4, bw * 0.29), m = (t0 + t1) / 2;
    const holes = w.yard ? [[m - ww / 2, m + ww / 2]] : [[m - ww - 0.22, m - 0.22], [m + 0.22, m + ww + 0.22]];
    emit(t0, t1, 0, z0); emit(t0, t1, z1, FH); let at = t0; for (const h of holes) { emit(at, h[0], z0, z1); emit(h[0], h[1], z0, z1, true); at = h[1]; } emit(at, t1, z0, z1);
  }
  const bays = (w) => { const n = Math.max(1, Math.round(len(w) / (w.yard ? 3 : 5))), s = len(w) / n, o = []; for (let i = 0; i < n; i++) o.push([i * s, (i + 1) * s]); return o; };
  const wallQuad = (g, w, t0, t1, o, z0, z1, hex, out, uv) => { const a = D.along(w, t0, o), b = D.along(w, t1, o); g.quad(V(a, z0), V(b, z0), V(b, z1), V(a, z1), dirL(w.n[0] * out, w.n[1] * out), hex, uv ? [t0 / 2, z0 / 2, t1 / 2, z0 / 2, t1 / 2, z1 / 2, t0 / 2, z1 / 2] : null); };
  const seg = (g, w, t0, t1, o0, o1, z0, z1, c) => g.prism([D.along(w, t0, o0), D.along(w, t1, o0), D.along(w, t1, o1), D.along(w, t0, o1)].map((p) => L(p[0], p[1])), z0, z1, c, c);
  const typ = new GB(), tfl = new GB(), lampsG = new GB(), n0 = new GB(), n1 = new GB();
  for (const w of T.walls) {
    const B = bays(w), n = len(w);
    for (let f = 0; f < N; f++) {
      const z = f * FH;
      if (w.open && !f) { wallQuad(w.yard ? ext : brick, w, 0, n, 0, w.open, FH, w.yard ? WHITE : "#b98a78", 1, !w.yard); for (const t of [0.06, n - 0.06]) seg(ext, w, t - 0.1, t + 0.1, -0.34, 0.06, 0, w.open, "#1d2126"); seg(ext, w, 0, n, -0.34, 0.06, w.open - 0.1, w.open + 0.05, "#1d2126"); continue; }
      for (const [a, b] of B) bay(w, a, b, (t0, t1, z0, z1, hole) => {
        if (!hole) { if (w.yard) wallQuad(ext, w, t0, t1, 0, z + z0, z + z1, WHITE, 1); else wallQuad(brick, w, t0, t1, 0, z + z0, z + z1, "#b98a78", 1, true); return; }
        wallQuad(glz, w, t0, t1, -0.16, z + z0, z + z1, "#26323c", 1); const m = (t0 + t1) / 2; seg(ext, w, m - 0.025, m + 0.025, -0.16, -0.11, z + z0, z + z1, "#d8d5cc");
        if (low) return;
        const P = (t, o, y) => V(D.along(w, t, o), y), c = "#d8d3c8", sd = [(w.b[0] - w.a[0]) / n, (w.b[1] - w.a[1]) / n];
        ext.quad(P(t0, 0, z + z0), P(t1, 0, z + z0), P(t1, -0.3, z + z0), P(t0, -0.3, z + z0), [0, 1, 0], c); ext.quad(P(t0, 0, z + z1), P(t1, 0, z + z1), P(t1, -0.3, z + z1), P(t0, -0.3, z + z1), [0, -1, 0], c);
        for (const [t, s] of [[t0, 1], [t1, -1]]) ext.quad(P(t, 0, z + z0), P(t, -0.3, z + z0), P(t, -0.3, z + z1), P(t, 0, z + z1), dirL(sd[0] * s, sd[1] * s), c);
      });
    }
    if (!w.yard) { for (const [a] of B.concat([[n]])) seg(ext, w, Math.max(-0.2, a - 0.28), Math.min(n + 0.2, a + 0.28), 0, 0.24, w.open && a > 0.1 && a < n - 0.1 ? w.open : 0, T.par, WHITE); for (let f = 1; f <= N; f++) seg(ext, w, 0, n, 0, 0.17, f * FH - 0.34, f * FH + 0.12, f === N ? MAROON : WHITE); }
    seg(ext, w, 0, n, -0.3, 0, T.top, T.par, w.yard ? WHITE : MAROON); seg(ext, w, -0.2, n + 0.2, -0.36, 0.28, T.par, T.par + 0.1, "#fbfaf7");
    // the same walls from inside
    for (const [a, b] of B) { const g = w.open ? n1 : typ; bay(w, a, b, (t0, t1, z0, z1, hole) => { if (!hole) wallQuad(g, w, t0, t1, -0.3, z0, Math.min(z1, CE), "#f3efe6", -1); }); }
    if (w.open) wallQuad(n0, w, 0, n, -0.3, w.open, w.open < CE ? CE : w.open + 0.01, "#f3efe6", -1);
  }
  const bq = brick.mesh(k.real ? k.sf(matte({ vertexColors: true, color: "#e2d2c8" }), "brick", { s: 0.55, k: 0.85, n: 1, out: true, grime: 0.4 }) : matte({ map: brickT, vertexColors: true })); bq.castShadow = bq.receiveShadow = true; root.add(bq);
  // solid blocks that only cast the shadow, so no sun shines through the windows onto the ground behind
  for (const r of [[1.2, 148.2, 45.8, 166.4], [1.2, 176.1, 45.8, 194.3], [1.2, 166.4, 15.9, 176.1], [31.1, 166.4, 45.8, 176.1]]) { const c = L((r[0] + r[2]) / 2, (r[1] + r[3]) / 2), m = new THREE.Mesh(new THREE.BoxGeometry(r[2] - r[0], T.top - 0.5, r[3] - r[1]), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); m.position.set(c[0], T.top / 2, c[1]); m.rotation.y = -D.A; m.castShadow = true; m.userData.noDraw = true; root.add(m); }

  /* the floor everyone shares: tiles, ceiling, partitions, lamps */
  for (const r of T.decks) { flatL(tfl, r[0], r[1], r[2], r[3], 0.056, "#ddd7cb", true, 0.4); flatL(typ, r[0], r[1], r[2], r[3], CE, "#eeece6", false); for (let x = r[0] + 2.2; x < r[2] - 0.8; x += 4.2) for (let y = r[1] + 1.5; y < r[3] - 0.8; y += 4.2) if (!(x > 9 && x < 13.4 && y > 168 && y < 175)) { flatL(lampsG, x - 0.6, y - 0.6, x + 0.6, y + 0.6, CE - 0.02, "#ffffff", false); k.rooms.lamp(x, y); } }
  for (const w of T.inner) {
    const n = len(w), u = [(w.b[0] - w.a[0]) / n, (w.b[1] - w.a[1]) / n], q = (t0, t1, o, z0, z1, c) => boxL(typ, Math.min(w.a[0] + u[0] * t0, w.a[0] + u[0] * t1) - (u[1] ? o : 0), Math.min(w.a[1] + u[1] * t0, w.a[1] + u[1] * t1) - (u[0] ? o : 0), Math.max(w.a[0] + u[0] * t0, w.a[0] + u[0] * t1) + (u[1] ? o : 0), Math.max(w.a[1] + u[1] * t0, w.a[1] + u[1] * t1) + (u[0] ? o : 0), z0, z1, c);
    for (const [a, b] of D.stretches(w)) { q(a, b, 0.1, 0, CE, "#f5f1e8"); q(a, b, 0.115, 0, 0.14, "#7B2230"); q(a, b, 0.112, 1.02, 1.08, "#c9b79c"); }
    for (const [c, dw] of w.doors || []) { const lift = w.core && dw === 1.9, h = dw > 3 ? 2.95 : 2.4, f = lift ? "#8f959c" : w.core && dw > 3 ? "#e3ded3" : "#8a5a36"; q(c - dw / 2, c + dw / 2, 0.1, h, CE, "#f5f1e8"); for (const e of [-1, 1]) q(c + e * dw / 2 - 0.05, c + e * dw / 2 + 0.05, 0.14, 0, h + 0.05, f); q(c - dw / 2, c + dw / 2, 0.14, h, h + 0.1, f); }
  }

  /* stairs: two flights round a wall, all the way up */
  const st = new GB(), q = T.stair, HC = "#cfc8ba", S = 11, run = (q.from - q.to) / S, rise = FH / 2 / S;
  for (let f = 0; f < N; f++) {
    const z = f * FH, P = (x, y, h) => V([x, y], h);
    for (let i = 0; i < S; i++) {
      const a = z + (i + 0.75) * rise + 0.05, b = a + FH / 2; boxL(st, q.from - (i + 1) * run, q.y0 + 0.1, q.from - i * run, q.mid - 0.15, a - 0.28, a, i % 2 ? HC : "#d8d2c5"); boxL(st, q.to + i * run, q.mid + 0.15, q.to + (i + 1) * run, q.y1 - 0.1, b - 0.28, b, i % 2 ? HC : "#d8d2c5");
      boxL(st, q.from - i * run - 0.05, q.y0 + 0.1, q.from - i * run + 0.005, q.mid - 0.15, a - 0.02, a + 0.004, "#7B2230"); boxL(st, q.to + i * run - 0.005, q.mid + 0.15, q.to + i * run + 0.05, q.y1 - 0.1, b - 0.02, b + 0.004, "#7B2230");
    }
    boxL(st, q.x0 + 0.1, q.y0 + 0.1, q.to, q.y1 - 0.1, z + FH / 2 - 0.22, z + FH / 2 + 0.05, "#d8d2c5"); st.quad(P(q.x0, q.y0, z + FH / 2 - 0.22), P(q.to, q.y0, z + FH / 2 - 0.22), P(q.to, q.y1, z + FH / 2 - 0.22), P(q.x0, q.y1, z + FH / 2 - 0.22), [0, -1, 0], "#e6e2d8");
    st.quad(P(q.from, q.y0, z - 0.24), P(q.to, q.y0, z + FH / 2 - 0.22), P(q.to, q.mid, z + FH / 2 - 0.22), P(q.from, q.mid, z - 0.24), [0, -1, 0], "#e6e2d8"); st.quad(P(q.to, q.mid, z + FH / 2 - 0.22), P(q.from, q.mid, z + FH - 0.24), P(q.from, q.y1, z + FH - 0.24), P(q.to, q.y1, z + FH / 2 - 0.22), [0, -1, 0], "#e6e2d8");
    flatL(tfl, 0, 0, 0, 0, 0, "#ffffff", true); boxL(st, q.from, q.y0 + 0.1, q.x1, q.mid - 0.15, z - 0.1, z + 0.056, "#ddd7cb"); boxL(st, q.from, q.mid + 0.15, q.x1, q.y1 - 0.1, z + FH - 0.1, z + FH + 0.056, "#ddd7cb"); if (!f) boxL(st, q.from, q.mid + 0.15, q.x1, q.y1 - 0.1, 0, 0.056, "#ddd7cb");
    boxL(st, q.to + 0.2, q.mid + 0.05, q.from, q.mid + 0.2, z, z + 0.001, "#f3efe6");
  }
  for (const [a, b, n] of [[[q.x0 + 0.1, q.y0], [q.x0 + 0.1, q.y1], [1, 0]], [[q.x0, q.y0 + 0.11], [q.x1 - 0.1, q.y0 + 0.11], [0, 1]], [[q.x0, q.y1 - 0.11], [q.x1 - 0.1, q.y1 - 0.11], [0, -1]]]) for (let z = 0; z < T.head - 0.1; z += FH) { const z1 = Math.min(T.head, z + FH); st.quad(V(a, z), V(b, z), V(b, z1), V(a, z1), dirL(n[0], n[1]), "#f3efe6"); }
  boxL(st, q.to, q.mid - 0.15, q.x1 - 0.1, q.mid + 0.15, 0, T.head, "#f7f4ec"); boxL(st, 8.2, q.mid, q.from, q.y1 - 0.1, 0, 1.7, "#f3efe6");

  /* roof: terrace, the hut over the stairs and lifts, water tanks, landing circle */
  for (const r of T.decks) flatL(ext, r[0], r[1], r[2], r[3], T.top + 0.056, "#c3bdb1", true);
  {
    const H0 = T.top, H1 = T.head; boxL(ext, 1, 163.4, 13.1, 163.6, H0, H1, WHITE); boxL(ext, 1, 174.1, 13.1, 174.3, H0, H1, WHITE); boxL(ext, 1, 163.5, 1.2, 174.2, H0, H1, WHITE);
    const E = T.inner.find((w) => w.core && w.doors); for (const [a, b] of D.stretches(E)) { const y0 = 163.5 + a, y1 = Math.min(174.2, 163.5 + b); if (y1 > y0) boxL(ext, 12.9, y0, 13.1, y1, H0, H1, WHITE); } for (const [c, w] of E.doors) if (c < 10) boxL(ext, 12.9, 163.5 + c - w / 2, 13.1, 163.5 + c + w / 2, H0 + (w > 3 ? 2.8 : 2.4), H1, WHITE);
    boxL(ext, 1, 168.9, 13, 169.1, H0, H1, "#f3efe6"); flatL(ext, 1, 163.5, 13, 174.2, H1 - 0.02, "#e6e2d8", false); boxL(ext, 0.7, 163.1, 13.7, 174.6, H1, H1 + 0.22, "#fbfaf7"); boxL(ext, 0.8, 163.2, 13.6, 174.5, H1 - 0.5, H1, MAROON);
    boxL(ext, 12.3, q.y0 + 0.1, 12.5, q.mid - 0.15, H0, H0 + 1.1, "#742327"); for (const y of [165.4, 168.8, 172.2]) boxL(ext, 3, y, 5.4, y + 2.2, H1 + 0.5, H1 + 2.3, "#23262b"); for (let i = 0; i < 3; i++) boxL(ext, 7 + i * 2.1, 164.4, 8.8 + i * 2.1, 173, H1 + 0.55, H1 + 0.62, "#1d2c4a");
    const pad = canvasTex(256, 256, (g, w) => { g.fillStyle = "#8f8b82"; g.fillRect(0, 0, w, w); g.strokeStyle = "#f4f1e8"; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 112, 0, 7); g.stroke(); g.fillStyle = "#f4f1e8"; g.fillRect(84, 70, 20, 116); g.fillRect(152, 70, 20, 116); g.fillRect(84, 118, 88, 20); });
    const m = new THREE.Mesh(new THREE.CircleGeometry(5.6, 40).rotateX(-Math.PI / 2), matte({ map: pad })), c = L(23.5, 186.8); m.position.set(c[0], T.top + 0.075, c[1]); m.receiveShadow = true; root.add(m);
    for (const [x, y] of [[36, 152], [40, 152], [38, 190], [10, 190]]) { boxL(ext, x, y, x + 2, y + 0.5, H0 + 0.42, H0 + 0.48, "#4a3a2e"); boxL(ext, x + 0.1, y + 0.05, x + 0.2, y + 0.45, H0, H0 + 0.42, "#1d1e20"); boxL(ext, x + 1.8, y + 0.05, x + 1.9, y + 0.45, H0, H0 + 0.42, "#1d1e20"); }
  }

  /* front entrance hall */
  const f = T.foyer, hall = new GB(), hallF = new GB();
  {
    const top = 6.1, gl = (x0, y0, x1, y1, nx, ny, z0, z1) => { glz.quad(V([x0, y0], z0), V([x1, y1], z0), V([x1, y1], z1), V([x0, y0], z1), dirL(nx, ny), "#2b3a45"); };
    boxL(ext, f[0] - 0.4, f[1] - 0.6, f[2] + 0.4, f[3], top, 7.2, WHITE); boxL(ext, f[0] - 0.5, f[1] - 0.7, f[2] + 0.5, f[3], 7.2, 7.35, "#fbfaf7"); flatL(ext, f[0] - 0.4, f[1] - 0.6, f[2] + 0.4, f[3], top, "#eeece6", false);
    for (const x of [f[0], 16.2, 19.4, 25.4, 28.6, f[2] - 0.3]) boxL(ext, x, f[1], x + 0.3, f[1] + 0.3, 0, top, WHITE); for (const x of [f[0], f[2] - 0.3]) for (const y of [141.2, 144.6]) boxL(ext, x, y, x + 0.3, y + 0.3, 0, top, WHITE);
    gl(f[0], f[1] + 0.12, 19.5, f[1] + 0.12, 0, -1, 0.1, top); gl(25.5, f[1] + 0.12, f[2], f[1] + 0.12, 0, -1, 0.1, top); gl(19.5, f[1] + 0.12, 25.5, f[1] + 0.12, 0, -1, 3.4, top); gl(f[0] + 0.12, f[1], f[0] + 0.12, f[3], -1, 0, 0.1, top); gl(f[2] - 0.12, f[1], f[2] - 0.12, f[3], 1, 0, 0.1, top);
    boxL(ext, f[0], f[1] + 0.05, f[2], f[1] + 0.25, 3.35, 3.5, "#1d2126"); for (const x of [f[0] + 0.05, f[2] - 0.25]) boxL(ext, x, f[1], x + 0.2, f[3], 3.35, 3.5, "#1d2126");
    boxL(ext, 18.6, f[1] - 3, 26.4, f[1], 3.5, 3.7, "#b4b8be"); for (const x of [18.8, 26]) boxL(ext, x, f[1] - 2.9, x + 0.2, f[1] - 2.7, 0, 3.5, "#8f959c");
    flatL(hallF, f[0], f[1], f[2], f[3], 0.056, "#e6dfd2", true, 0.4); flatL(hallF, 17, 148, 30, 148.4, 0.057, "#e6dfd2", true, 0.4);
    boardL(11, 0.95, 130, words("#eeebe3", [["Graphic Era Hill University", 0.54, 0.66, "#b3202a"]]), 22.5, f[1] - 0.63, 6.66, 0, -1);
    boxL(hall, 22.4, 170.4, 24.6, 172.2, 0, 0.5, "#e9e6dd"); for (const x of [14.2, 30]) { boxL(hall, x, 140, x + 0.8, 144, 0, 0.45, "#33404f"); }
  }
  const hm = put(hallF, floorMat, { cast: false }), hb = put(hall, roomMat, { cast: false });

  /* groups */
  const all = new THREE.Group(); root.add(all);
  const meshOf = (g, m) => { const x = g.mesh(m); x.receiveShadow = false; return x; };
  for (const g of [typ, st, n0, n1]) k.rooms.tag(g);
  const A = meshOf(typ, roomMat), Bf = meshOf(tfl, floorMat), Cl = meshOf(lampsG, glowMat), M0 = meshOf(n0, roomMat), M1 = meshOf(n1, roomMat);
  function level() { const g = new THREE.Group(); g.add(new THREE.Mesh(A.geometry, roomMat), new THREE.Mesh(Bf.geometry, floorMat), new THREE.Mesh(Cl.geometry, glowMat), new THREE.Mesh(M0.geometry, roomMat), new THREE.Mesh(M1.geometry, roomMat)); all.add(g); return g; }
  const one = level(), two = level(), stairs = meshOf(st, roomMat); all.add(stairs);
  const cab = new THREE.Group(), cg = new GB(), dg = new GB(), lg = new GB();
  for (const y of [169.15, 171.6]) {
    const y1 = y + 2.3, I = [10.35, y, 12.95, y1]; flatL(cg, I[0], I[1], 13.1, I[3], 0.066, "#4b4f55", true); flatL(cg, I[0], I[1], I[2], I[3], 2.5, "#e6e6e4", false); flatL(lg, 11, y + 0.7, 12.3, y1 - 0.7, 2.49, "#ffffff", false);
    cg.quad(V([I[0], y], 0), V([I[0], y1], 0), V([I[0], y1], 2.5), V([I[0], y], 2.5), dirL(1, 0), "#c9ced4"); cg.quad(V([I[0], y + 0.02], 0), V([I[2], y + 0.02], 0), V([I[2], y + 0.02], 2.5), V([I[0], y + 0.02], 2.5), dirL(0, 1), "#b4b9c0"); cg.quad(V([I[0], y1 - 0.02], 0), V([I[2], y1 - 0.02], 0), V([I[2], y1 - 0.02], 2.5), V([I[0], y1 - 0.02], 2.5), dirL(0, -1), "#b4b9c0");
    boxL(cg, 10.4, y + 0.1, 10.46, y1 - 0.1, 0.95, 1.02, "#8f959c"); boxL(cg, 12.6, y + 0.03, 12.85, y + 0.06, 1, 1.5, "#2a2d33"); boxL(dg, 12.96, y + 0.05, 13, y + 1.13, 0.02, 2.42, "#aab0b7"); boxL(dg, 12.96, y + 1.17, 13, y1 - 0.05, 0.02, 2.42, "#aab0b7");
  }
  const doors = new THREE.Mesh(dg.mesh(roomMat).geometry, roomMat); cab.add(new THREE.Mesh(cg.mesh(roomMat).geometry, roomMat), new THREE.Mesh(lg.mesh(glowMat).geometry, glowMat), doors); all.add(cab);

  const made = [];
  function floor(i) {                                          // furniture, name boards and people of floor i
    if (made[i]) return made[i];
    const pl = T.plan[i], g = new THREE.Group(), fg = new GB(); k.rooms.furnish(fg, pl.furn, (x, y) => L(x, y), (g, f) => boxL(g, f[0], f[1], f[2], f[3], f[4], f[5], f[6]));
    g.add(fg.mesh(roomMat));
    for (const [t, x, y, a, w, z] of pl.signs) boardL(w, 0.42, 84, words("#7B2230", [[t, 0.54, 0.6, "#ffffff"]]), x, y, z, Math.cos(a), Math.sin(a), g, true);
    boardL(1.9, 0.9, 120, words("#17243A", [[i ? String(i) : "G", 0.36, 0.56, "#ffffff"], [pl.name, 0.8, 0.22, "#e1b8ad", "500"]]), 13.13, 175.1, 2.1, 1, 0, g, true);
    if (!i) boardL(6.4, 1.1, 150, words("#f5f1e8", [["Graphic Era Hill University", 0.54, 0.56, "#7B2230"]]), 31.87, 153.4, 2.5, -1, 0, g, true);
    for (const [x, y, a, look] of pl.sitters.filter((s, n) => n % (low ? 5 : 2) === 0)) { const m = sitter("sit", look, false), p = L(x, y); m.position.set(p[0], 0.52, p[1]); m.rotation.y = -(a + D.A); m.castShadow = false; g.add(m); }
    shut(g); all.add(g); return (made[i] = g);
  }
  const at = (g, y) => { if (g.position.y !== y) { g.position.y = y; g.updateMatrix(); } };
  function show(g, i) { g.visible = i >= 0 && i < N; if (!g.visible) return; at(g, i * FH); g.children[3].visible = !i; g.children[4].visible = !!i; }
  return function (x, y, z, riding, foot) {
    const p = D.toL(x, y), near = p[0] > -14 && p[0] < 60 && p[1] > 112 && p[1] < 208 && (foot || z < 4); all.visible = hm.visible = hb.visible = near; if (!near) return;
    const i = Math.max(0, Math.floor((z + 1.4) / FH)), d = z - i * FH, o = d > 0.05 ? i + 1 : d < -0.05 ? i - 1 : -1;
    show(one, i); show(two, o === i ? -1 : o); if (i < N) floor(i); if (o >= 0 && o < N) floor(o);
    for (let j = 0; j < N; j++) if (made[j]) { made[j].visible = j === i || j === o; at(made[j], j * FH); }
    stairs.visible = p[0] < 20 || z > 1; at(cab, riding ? z : Math.min(N, i) * FH); doors.visible = !!riding;
  };
}
