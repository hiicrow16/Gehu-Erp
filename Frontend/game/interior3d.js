/* Haldwani Drive: how the campus rooms look inside. Rooms are lit by their own ceiling panels, so this keeps a small plan of where the
   panels are and uses it for two things: pools of light on floors and walls, and their shine in polished floors, tables and seats.
   Furniture arrives from campus.js as plain boxes; here it gets soft edges, shaped chairs, single books and real timber. */
import * as THREE from "three";

const WOOD = ["#8a5a36", "#7d5a3c", "#6b4a30", "#a87a4a", "#8a5f38", "#b98a55", "#d8c9ad", "#c4b391", "#6f4728"], METAL = ["#6d7278", "#8f959c", "#b4b8be", "#4b4d50", "#c9ccd2", "#b9bec6", "#c9ced4", "#b4b9c0", "#aab0b7"],
  CLOTH = ["#83393a", "#33404f", "#3c7a8a", "#c0392b", "#33363b"], SCREEN = ["#3f78b8", "#d9e6ee", "#2f8f5a"], GLOSS = ["#efe9dc", "#efeeea", "#f1f2f3", "#f0eee8", "#3a3d42", "#15181d", "#f7f8f6", "#5fc4d6"];

export function interiors(k) {
  const { D, real, low, K, shape, tube } = k, X0 = -42, Y0 = -6, W = 104, H = 208, S = 4;          // the plan covers the main building and the nine-floor block
  const plan = document.createElement("canvas"); plan.width = W * S; plan.height = H * S; const pg = plan.getContext("2d"); pg.fillStyle = "#000"; pg.fillRect(0, 0, plan.width, plan.height); pg.fillStyle = "#fff";
  const tex = new THREE.CanvasTexture(plan); tex.flipY = false; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  const O = D.L(0, 0), wood = real && real.tex.wood, stone = real && real.tex.terrazzo, U = { lamps: { value: tex }, dark: { value: 0 }, woodT: { value: wood ? wood.map : null }, stoneT: { value: stone ? stone.map : null } };
  const kindOf = new Map(), c = new THREE.Color(), key = (r, g, b) => r.toFixed(3) + g.toFixed(3) + b.toFixed(3);
  [[WOOD, 1], [METAL, 2], [CLOTH, 3], [SCREEN, 4], [GLOSS, 5]].forEach(([l, n]) => l.forEach((h) => { c.set(h); kindOf.set(key(c.r, c.g, c.b), n); }));
  // writes what each face is made of into its unused texture coordinates
  function tag(g) { for (let i = 0; i < g.c.length / 3; i++) { g.u[i * 2] = kindOf.get(key(g.c[i * 3], g.c[i * 3 + 1], g.c[i * 3 + 2])) || 0; g.u[i * 2 + 1] = 0; } return g; }

  const HEAD = `varying vec3 vP; varying vec3 vN; varying vec3 vQ; varying float vK; uniform sampler2D lamps, woodT, stoneT; uniform float dark;
vec2 planAt(vec2 w){ vec2 d = w - vec2(${O[0].toFixed(3)}, ${O[1].toFixed(3)}); return (vec2(d.x * ${Math.cos(D.A).toFixed(6)} + d.y * ${Math.sin(D.A).toFixed(6)}, -d.x * ${Math.sin(D.A).toFixed(6)} + d.y * ${Math.cos(D.A).toFixed(6)}) - vec2(${X0}.0, ${Y0}.0)) / vec2(${W}.0, ${H}.0); }
float pool(vec2 w, float l){ return textureLod(lamps, planAt(w), l).r; }
vec3 grainOf(sampler2D t, float s, vec3 m){ vec3 a = abs(vN); vec2 q = a.y > 0.6 ? vQ.xz : a.x > a.z ? vQ.zy : vQ.xy; return texture2D(t, q * s).rgb / m; }`;
  const BODY = (floor) => `{
  vec3 N = normalize(vN), E = normalize(cameraPosition - vP); if (dot(N, E) < 0.0) N = -N;
  float ly = planAt(vP.xz).y * ${H}.0 + ${Y0}.0, up = ly > 147.0 ? floor((vP.y + 0.1) / ${D.tower.fh.toFixed(2)}) * ${D.tower.fh.toFixed(2)} + 3.3 : ly > 137.0 ? 6.1 : ${D.CEIL.toFixed(2)}, hi = up - vP.y;
  float gloss = 0.0, lod = 3.0; vec3 base = diffuseColor.rgb;
  ${floor ? `vec3 st = ${stone ? "grainOf(stoneT, 0.45, vec3(0.2608, 0.16, 0.0999))" : "vec3(1.0)"}; base *= mix(vec3(1.0), st, 0.35); gloss = 1.0; lod = 1.2;`
    : `float k = floor(vK + 0.5);
  if (k == 1.0) { ${wood ? "vec3 g = grainOf(woodT, 0.7, vec3(0.0454, 0.0066, 0.0011)); float pale = smoothstep(0.25, 0.6, base.g); base *= mix(mix(0.45, 0.86, pale), 1.0, clamp(g.r, 0.0, 1.6)) * mix(1.15, 1.0, pale);" : ""} gloss = 0.5; lod = 2.6; }
  else if (k == 2.0) { gloss = 1.6; lod = 3.2; } else if (k == 3.0) { gloss = 0.16; lod = 4.0; } else if (k == 4.0) { gloss = 0.6; lod = 1.0; } else if (k == 5.0) { gloss = 0.7; lod = 2.0; }`}
  // light arriving from the panels: bright below them, softer on walls, least on faces turned to the floor
  float near = pool(vP.xz + N.xz * 0.9, 3.6), wide = pool(vP.xz + N.xz * 1.4, 5.0);
  float lit = N.y > 0.5 ? 0.46 + 2.1 * near + 1.2 * wide : N.y < -0.5 ? 0.5 + 1.1 * near : 0.4 + 0.05 * abs(N.x) + (1.1 * near + 1.9 * wide) * smoothstep(-0.2, 1.3, hi);
  if (abs(N.y) < 0.5) lit *= mix(0.74, 1.0, smoothstep(0.0, 0.8, up - hi)) * mix(0.7, 1.0, smoothstep(0.0, 0.55, hi));
  vec3 col = base * lit * 0.93 * vec3(1.0, 0.982, 0.945);
  ${floor ? "" : "if (k == 4.0) col = base * 1.25;"}
  if (gloss > 0.0) {
    vec3 R = reflect(-E, N); float F = 0.035 + 0.75 * pow(1.0 - max(dot(N, E), 0.0), 4.0), s = 0.0;
    if (R.y > 0.04 && hi > 0.05) { float t = hi / R.y; s = pool(vP.xz + R.xz * t, lod + clamp(t * 0.12, 0.0, 2.5)) * smoothstep(30.0, 8.0, t); }
    col = mix(col, vec3(0.62, 0.6, 0.56) * lit, F * min(gloss, 1.0) * 0.55) + vec3(1.0, 0.97, 0.92) * s * F * gloss * 5.0;
  }
  diffuseColor.rgb = col;
}`;
  function indoor(o, floor) {
    const m = new THREE.MeshBasicMaterial(Object.assign({ vertexColors: true }, o));
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vP; varying vec3 vN; varying vec3 vQ; varying float vK;").replace("#include <project_vertex>", "#include <project_vertex>\n{ vec4 q = vec4(transformed, 1.0); vec3 n = normal; vQ = position;\n#ifdef USE_INSTANCING\n q = instanceMatrix * q; n = mat3(instanceMatrix) * n;\n#endif\n q = modelMatrix * q; vP = q.xyz; vN = mat3(modelMatrix) * n; vK = uv.x; }");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + HEAD).replace("#include <color_fragment>", "#include <color_fragment>\n" + BODY(floor));
    };
    m.customProgramCacheKey = () => "indoor2" + !!floor; return m;
  }
  // what you see through the windows: sky, a line of trees, the ground. It shifts as you move, like a real view
  const viewMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  viewMat.onBeforeCompile = (s) => {
    s.uniforms.dark = U.dark; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vP;").replace("#include <project_vertex>", "#include <project_vertex>\nvP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vP; uniform float dark; float h1(float x){ return fract(sin(x * 127.1) * 43758.5); } float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); } float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = dot(i, vec2(1.0, 57.0)); return mix(mix(h1(a), h1(a + 1.0), f.x), mix(h1(a + 57.0), h1(a + 58.0), f.x), f.y); }")
      .replace("#include <color_fragment>", `{ vec3 d = normalize(vP - cameraPosition); float a = atan(d.z, d.x), e = d.y / max(length(d.xz), 0.05);
  float crown = 0.02 + 0.13 * n1(a * 7.0) + 0.05 * n1(a * 31.0) + 0.02 * n1(a * 110.0); vec3 sky = mix(vec3(0.86, 0.92, 0.96), vec3(0.42, 0.62, 0.86), clamp(e * 1.4, 0.0, 1.0));
  vec2 q = vec2(a, e) * 18.0; float lf = 0.5 * n2(q) + 0.3 * n2(q * 2.7 + 5.0) + 0.2 * n2(q * 7.0 + 9.0); vec3 tree = mix(vec3(0.03, 0.045, 0.018), vec3(0.17, 0.2, 0.085), smoothstep(0.25, 0.75, lf) * (0.55 + 0.45 * clamp(e / crown, 0.0, 1.0))); tree = mix(tree, sky, 0.18); vec3 land = mix(vec3(0.2, 0.28, 0.1), vec3(0.34, 0.33, 0.3), smoothstep(-0.12, -0.3, e));
  vec3 v = mix(tree, sky, smoothstep(crown - 0.012, crown + 0.012, e)); v = mix(land, v, smoothstep(-0.05, -0.03, e)); diffuseColor.rgb = mix(v * 1.25, vec3(0.012, 0.016, 0.028), dark); }`);
  };
  viewMat.customProgramCacheKey = () => "winview";

  /* ---- furniture */
  const tubeL = (g, at, a, b, r, hex, n, r2) => { const p = at(a[0], a[1]), q = at(b[0], b[1]); tube(g, [p[0], a[2], p[1]], [q[0], b[2], q[1]], r, hex, n || 6, r2); };
  function chair(g, at, x, y, d, hex) {
    const cx = x + 0.225, cy = y + 0.225, B = [[-1, 0], [1, 0], [0, -1], [0, 1]][d], P = (u, v) => [cx - B[1] * u + B[0] * v, cy + B[0] * u + B[1] * v], office = hex === "#1d2024", MET = office ? "#4b4d50" : "#8f959c";
    K.bevel(g, at, x + 0.01, y + 0.01, x + 0.44, y + 0.44, 0.415, 0.475, hex, 0.028);
    // the back: a shell that curves round you and leans away
    const C = 4, Rw = [[0.56, 0.2], [0.76, 0.225], [0.95, 0.255]], pt = (i, j, o) => { const t = i / C * 2 - 1, p = P(t * (0.2 - (j === 2 ? 0.02 : 0)), Rw[j][1] - t * t * 0.05 + o), w = at(p[0], p[1]); return [w[0], Rw[j][0], w[1]]; }, o0 = at(cx, cy), o1 = at(cx + B[0], cy + B[1]), bx = o1[0] - o0[0], bz = o1[1] - o0[1];
    for (let i = 0; i < C; i++) { for (let j = 0; j < 2; j++) { g.quad(pt(i, j, 0), pt(i + 1, j, 0), pt(i + 1, j + 1, 0), pt(i, j + 1, 0), [-bx, 0.1, -bz], hex); g.quad(pt(i, j, 0.028), pt(i + 1, j, 0.028), pt(i + 1, j + 1, 0.028), pt(i, j + 1, 0.028), [bx, 0, bz], hex); } g.quad(pt(i, 2, 0), pt(i + 1, 2, 0), pt(i + 1, 2, 0.028), pt(i, 2, 0.028), [0, 1, 0], hex); }
    for (const u of [-0.11, 0.11]) { const a = P(u, 0.16), b = P(u, 0.225); tubeL(g, at, [a[0], a[1], 0.43], [b[0], b[1], 0.66], 0.011, MET, 5); }
    if (office) { tubeL(g, at, [cx, cy, 0.08], [cx, cy, 0.42], 0.026, MET, 8); for (let i = 0; i < 5; i++) { const a = i * 1.2566 + 0.3, e = [cx + Math.cos(a) * 0.25, cy + Math.sin(a) * 0.25]; tubeL(g, at, [cx, cy, 0.11], [e[0], e[1], 0.06], 0.018, "#1d2024", 5, 0.012); tubeL(g, at, [e[0], e[1] - 0.012, 0.03], [e[0], e[1] + 0.012, 0.03], 0.03, "#15181d", 7); } }
    else for (const u of [-0.17, 0.17]) for (const v of [-0.17, 0.17]) { const a = P(u, v), b = P(u * 1.18, v * 1.18); tubeL(g, at, [a[0], a[1], 0.43], [b[0], b[1], 0.005], 0.013, MET, 5); }
  }
  // a run of books of different sizes between two shelf uprights, spines out on both sides
  function books(g, at, f, n) {
    let x = f[0]; const rnd = (s) => { const v = Math.sin(s * 91.7 + n * 13.3) * 43758.5; return v - Math.floor(v); }; let i = 0; const COL = ["#7B2230", "#2c5d9e", "#3c7a5a", "#d0a045", "#6a4a8f", "#e9e6dd", "#b5483c", "#33404f", "#1f2a38", "#8a6a4a"];
    while (x < f[2] - 0.02) { const w = Math.min(f[2] - x, 0.028 + rnd(i) * 0.045), h = (f[5] - f[4]) * (0.72 + rnd(i + 50) * 0.28), y0 = f[1] + 0.02 + rnd(i + 99) * 0.05, col = rnd(i + 7) < 0.45 ? f[6] : COL[(rnd(i + 31) * COL.length) | 0], y1 = f[3] - 0.02 - rnd(i + 77) * 0.05;
      const p = [at(x, y0), at(x + w - 0.003, y0), at(x + w - 0.003, y1), at(x, y1)], q = (a, b, nrm) => g.quad([a[0], f[4], a[1]], [b[0], f[4], b[1]], [b[0], f[4] + h, b[1]], [a[0], f[4] + h, a[1]], nrm, col); q(p[0], p[1], [p[0][0] - p[3][0], 0, p[0][1] - p[3][1]]); q(p[3], p[2], [p[3][0] - p[0][0], 0, p[3][1] - p[0][1]]);
      g.quad([p[0][0], f[4] + h, p[0][1]], [p[1][0], f[4] + h, p[1][1]], [p[2][0], f[4] + h, p[2][1]], [p[3][0], f[4] + h, p[3][1]], [0, 1, 0], "#e6e0d0"); x += w; i++; }
  }
  function furnish(g, list, at, box) {
    list.forEach((f, n) => {
      const t = f[7]; if (low || !K) { if (!t || t !== "shape") box(g, f); return; }
      if (t === "part") return; if (t === "shape") { chair(g, at, f[8], f[9], f[10], f[6]); return; } if (t === "book") { books(g, at, f, n); return; }
      const m = Math.min(f[2] - f[0], f[3] - f[1], f[5] - f[4]); if (m < 0.02) { box(g, f); return; }
      K.bevel(g, at, f[0], f[1], f[2], f[3], f[4], f[5], f[6], f[6] === "#3c7a8a" || (f[6] === "#33404f" && m > 0.1) ? 0.07 : Math.min(0.014, m * 0.25));
      if (f[6] === "#15181d") { const x = (f[0] + f[2]) / 2, y = (f[1] + f[3]) / 2; K.bevel(g, at, x - 0.03, y - 0.03, x + 0.03, y - 0.005, f[4] - 0.1, f[4] + 0.1, "#15181d", 0.006); K.bevel(g, at, x - 0.12, y - 0.08, x + 0.12, y + 0.08, f[4] - 0.11, f[4] - 0.098, "#15181d", 0.004); }
    });
    return tag(g);
  }
  return { indoor, viewMat, tag, furnish, lamp(x, y) { pg.fillRect((x - X0 - 0.6) * S, (y - Y0 - 0.6) * S, 1.2 * S, 1.2 * S); tex.needsUpdate = true; }, night(n) { U.dark.value = n; } };
}
