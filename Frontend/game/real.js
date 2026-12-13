/* Haldwani Drive: photographed surfaces, real skies, detailed trees and soft contact shadows.
   The pictures and trees live in assets/ (see assets/CREDITS.md). Surfaces are laid on by world position, so buildings made of
   plain coloured faces get real plaster, brick, tarmac or stone without needing texture coordinates of their own. */
import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const BASE = new URL("./assets/", import.meta.url).href;
// average colour of each photograph: dividing by it leaves only the texture, so the colour chosen for a wall stays the same
const MEAN = { asphalt: [0.1113, 0.1096, 0.097], brick: [0.1561, 0.0984, 0.0813], paint: [0.4153, 0.3737, 0.3584], plaster: [0.2771, 0.2505, 0.2014], concrete: [0.0917, 0.0928, 0.0873], pavers: [0.143, 0.0787, 0.0421],
  slabs: [0.2195, 0.1802, 0.1366], grass: [0.3256, 0.2397, 0.1051], field: [0.1725, 0.1226, 0.0255], marble: [0.4512, 0.3447, 0.1973], terrazzo: [0.2608, 0.16, 0.0999], bark: [0.1253, 0.1017, 0.059], wood: [0.0454, 0.0066, 0.0011] };
export const WET = { value: 0 };
const SHARP = { value: 1 };                                     // 0 turns the surface relief off on the lowest setting

const img = (n) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = BASE + n; });
// a cut-out picture whose clear parts carry the average leaf colour, so edges do not turn black in the distance
function cutout(im, w, h, cols) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h);
  const s = g.getImageData(0, 0, w, h).data, out = new Uint8Array(w * h * 4), cw = w / cols, sum = Array.from({ length: cols }, () => [0, 0, 0, 0]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (s[i + 3] > 200) { const q = sum[(x / cw) | 0]; q[0] += s[i]; q[1] += s[i + 1]; q[2] += s[i + 2]; q[3]++; } }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4, q = sum[(x / cw) | 0], a = s[i + 3] / 255; for (let k = 0; k < 3; k++) out[o + k] = s[i + k] * a + q[k] / (q[3] || 1) * (1 - a); out[o + 3] = s[i + 3]; }
  const t = new THREE.DataTexture(out, w, h); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

export async function loadReal(low) {
  const R = { tex: {}, sky: {}, leaf: {}, trees: null, atlas: null, ok: false };
  const jobs = [];
  for (const n of Object.keys(MEAN)) {
    jobs.push(img("t_" + n + ".webp").then((i) => { if (!i) return; const t = new THREE.Texture(i); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = low ? 2 : 8; t.needsUpdate = true; R.tex[n] = { map: t }; }));
    if (!low) jobs.push(img("n_" + n + ".webp").then((i) => { if (!i) return; const t = new THREE.Texture(i); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; R[n + "N"] = t; }));
  }
  for (const n of ["day", "sunset", "morning"]) jobs.push(img("sky_" + n + ".webp").then((i) => { if (!i) return; const t = new THREE.Texture(i); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; R.sky[n] = t; }));
  for (const n of ["ash", "oak", "pine"]) jobs.push(img("leaf_" + n + ".webp").then((i) => { if (i) { R.leaf[n] = cutout(i, low ? 256 : 512, low ? 256 : 512, 1); R.leaf[n].img = i; } }));
  jobs.push(img("trees.webp").then((i) => { if (i) R.atlas = cutout(i, low ? 2048 : 4096, low ? 256 : 512, 8); }));
  jobs.push(fetch(BASE + "trees.bin").then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => { R.bin = b; }).catch(() => {}));
  await Promise.all(jobs);
  R.leaf.slim = R.leaf.bush = R.leaf.ash2 = R.leaf.young = R.leaf.ash; R.leaf.oak2 = R.leaf.oak;
  for (const n in R.tex) R.tex[n].nor = R[n + "N"] || null;
  R.ok = Object.keys(R.tex).length === Object.keys(MEAN).length && !!R.atlas && !!R.bin && !!R.leaf.ash && !!R.leaf.oak && !!R.leaf.pine && !!R.sky.day && !!R.sky.sunset && !!R.sky.morning;
  return R;
}

export function setRelief(on) { SHARP.value = on ? 1 : 0; }

/* Lay a photographed surface over a material.
   s: repeats per metre, k: how strongly its colours show (0..1), n: depth of the relief, rough: multiplies the photographed roughness,
   out: gets wet in the rain, mix: second, much larger copy that breaks up the repeat, grime: dirt near the ground, sky: share of soft sky light taken from the reflection map */
export function surface(R, m, name, o) {
  const t = R.tex[name]; if (!t) return m;
  o = Object.assign({ s: 0.5, k: 1, n: 1, rough: 1, rot: 0 }, o);
  const relief = !!t.nor && o.n > 0, std = !!m.isMeshStandardMaterial, mean = MEAN[name], prev = m.onBeforeCompile, key = [name, o.s, o.k, o.n, o.rough, o.rot, !!o.out, !!o.mix, o.grime || 0, o.local ? 1 : 0, o.gate || ""].join();
  m.onBeforeCompile = (s, r) => {
    if (prev) prev.call(m, s, r);
    s.uniforms.sfMap = { value: t.map }; if (relief) s.uniforms.sfNor = { value: t.nor }; s.uniforms.sfWet = WET; s.uniforms.sfOn = SHARP;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 sfP; varying vec3 sfN;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n{ vec4 q = vec4( transformed, 1.0 ); vec3 qn = normal;\n#ifdef USE_INSTANCING\n q = instanceMatrix * q; qn = mat3( instanceMatrix ) * qn;\n#endif\n" + (o.local ? "sfP = q.xyz; sfN = qn; }" : "sfP = ( modelMatrix * q ).xyz; sfN = mat3( modelMatrix ) * qn; }"));
    const c = Math.cos(o.rot).toFixed(5), n = Math.sin(o.rot).toFixed(5), f = (v) => Number(v).toFixed(5);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 sfP; varying vec3 sfN; uniform sampler2D sfMap; uniform sampler2D sfNor; uniform float sfWet; uniform float sfOn; float sfR = 1.0; vec2 sfG = vec2( 0.0 ); vec3 sfA; float sfW = 0.0;")
      .replace("#include <color_fragment>", ["#include <color_fragment>", "{",
        "  sfA = abs( sfN ); vec2 uv = sfA.y > max( sfA.x, sfA.z ) ? mat2( " + c + ", " + n + ", -" + n + ", " + c + " ) * sfP.xz : ( sfA.x > sfA.z ? sfP.zy : sfP.xy ); uv *= " + f(o.s) + ";",
        "  vec3 tx = texture2D( sfMap, uv ).rgb / vec3( " + mean.map(f).join(", ") + " );",
        o.mix ? "  vec3 t2 = texture2D( sfMap, uv * 0.137 + 0.31 ).rgb / vec3( " + mean.map(f).join(", ") + " ); tx = mix( tx, tx * ( 0.45 + 0.55 * t2 ), 0.85 );" : "",
        "  float sfK = " + f(o.k) + (o.gate || "") + "; diffuseColor.rgb *= mix( vec3( 1.0 ), min( tx, vec3( 2.6 ) ), sfK );",
        o.grime ? "  if ( sfA.y < 0.6 ) { float st = texture2D( sfMap, vec2( uv.x * 0.6, uv.y * 0.045 ) ).g / " + f(mean[1]) + "; float lowd = exp( - max( sfP.y, 0.0 ) * 2.2 ); diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.62, 0.56, 0.48 ), clamp( lowd * 0.55 + ( 1.0 - st ) * 0.55, 0.0, 1.0 ) * " + f(o.grime) + " ); }" : "",
        relief ? "  vec3 nr = texture2D( sfNor, uv ).rgb; sfG = ( nr.rg * 2.0 - 1.0 ) * " + f(o.n) + " * sfOn; sfR = clamp( nr.b * " + f(o.rough) + ", 0.04, 1.0 );" : "  sfR = " + f(o.rough) + " * 0.8;",
        o.out ? "  if ( sfWet > 0.0 ) { float up = smoothstep( 0.6, 0.95, sfN.y ); vec2 pq = sfP.xz * 0.23; float pud = sin( pq.x + 1.7 * sin( pq.y * 0.7 ) ) * sin( pq.y * 1.3 + 1.1 * sin( pq.x * 0.6 ) ); sfW = sfWet * up; float p = smoothstep( 0.25, 0.6, pud ) * sfW; diffuseColor.rgb *= 1.0 - 0.38 * sfWet * mix( 0.45, 1.0, up ) - 0.12 * p; sfR = mix( mix( sfR, sfR * 0.45, sfW ), 0.04, p ); sfG *= 1.0 - p; }" : "",
        "}"].join("\n"))
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>" + (relief ? "\n{ vec3 w = normalize( sfN ), a = abs( w ); vec3 tt = a.y > max( a.x, a.z ) ? vec3( " + c + ", 0.0, -" + n + " ) : ( a.x > a.z ? vec3( 0.0, 0.0, 1.0 ) : vec3( 1.0, 0.0, 0.0 ) ), bb = a.y > max( a.x, a.z ) ? vec3( " + n + ", 0.0, " + c + " ) : vec3( 0.0, 1.0, 0.0 ); normal = normalize( normal + mat3( viewMatrix ) * ( tt * sfG.x + bb * sfG.y ) ); }" : ""))
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor *= sfR;");
    if (std) s.fragmentShader = s.fragmentShader.replace("#include <lights_fragment_maps>", "#include <lights_fragment_maps>\n#if defined( USE_ENVMAP ) && defined( RE_IndirectDiffuse )\n iblIrradiance *= 0.3;\n#endif");
  };
  const pk = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null, own = pk && pk !== THREE.Material.prototype.customProgramCacheKey ? String(prev && prev !== THREE.Material.prototype.onBeforeCompile ? pk() : "") : "";
  m.customProgramCacheKey = () => "sf" + key + own;
  return m;
}

/* ---------------------------------------------------------------- trees: full models close by, lighter ones further out, photographs of them beyond */
export function makeForest(R, k) {
  const { scene, plantMat, low } = k, head = JSON.parse(new TextDecoder().decode(new Uint8Array(R.bin, 0, 4096))), off = 4096;
  const ORDER = Object.keys(head), kinds = {}, cells = new Map(), MAX = low ? 14 : 160;
  const U = { ctr: { value: new THREE.Vector2(1e9, 1e9) }, near: { value: 0 } };
  const geo = (q) => {
    const g = new THREE.BufferGeometry(), src = new Int16Array(R.bin, off + q.p, q.n * 3), p = new Float32Array(q.n * 3); for (let i = 0; i < p.length; i++) p[i] = src[i] / 20000;       // a tree one unit tall
    g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(R.bin, off + q.nn, q.n * 3), 3, true)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(R.bin, off + q.u, q.n * 2), 2));
    g.setIndex(new THREE.BufferAttribute(q.big ? new Uint32Array(R.bin, off + q.ix, q.i) : new Uint16Array(R.bin, off + q.ix, q.i), 1)); return g;
  };
  // the lighter version: fewer, larger sprays of leaves on the main branches only
  const thin = (g, every, grow) => {
    const P = g.attributes.position.array, N = g.attributes.normal.array, T = g.attributes.uv.array, n = Math.floor(P.length / 24), p = [], nn = [], t = [], ix = [];
    for (let l = 0; l < n; l += every) {
      let cx = 0, cy = 0, cz = 0; for (let v = 0; v < 8; v++) { cx += P[(l * 8 + v) * 3] / 8; cy += P[(l * 8 + v) * 3 + 1] / 8; cz += P[(l * 8 + v) * 3 + 2] / 8; }
      const b = p.length / 3; for (let v = 0; v < 8; v++) { const i = (l * 8 + v) * 3; p.push(cx + (P[i] - cx) * grow, cy + (P[i + 1] - cy) * grow, cz + (P[i + 2] - cz) * grow); nn.push(N[i], N[i + 1], N[i + 2]); t.push(T[(l * 8 + v) * 2], T[(l * 8 + v) * 2 + 1]); }
      const I = g.index.array; for (let v = 0; v < 12; v++) ix.push(b + I[l * 12 + v] - l * 8);
    }
    const o = new THREE.BufferGeometry(); o.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); o.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(nn), 3, true)); o.setAttribute("uv", new THREE.Float32BufferAttribute(t, 2)); o.setIndex(ix); return o;
  };
  const barkMat = surfaceBark(R, low);
  for (const n of ORDER) {
    const h = head[n], lf = geo(h.l), br = geo(h.b), br1 = br.clone(); br1.setIndex(new THREE.BufferAttribute(br.index.array.slice(0, Math.floor(br.index.count * (n === "pine" ? 0.5 : 0.3) / 3) * 3), 1));
    const mat = plantMat({ map: R.leaf[n], alphaTest: 0.34, vertexColors: false }, "transformed.xz += w * 0.004;");
    const im = (g, m, cnt) => { const q = new THREE.InstancedMesh(g, m, cnt); q.count = 0; q.castShadow = true; q.receiveShadow = true; q.frustumCulled = false; q.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(q); return q; };
    const A = low ? 4 : 26; kinds[n] = { S: h.S, col: h.col, full: [im(lf, mat, A), im(br, barkMat, A)], lite: [im(thin(lf, n === "pine" ? 3 : 4, n === "pine" ? 1.6 : 1.85), mat, MAX), im(br1, barkMat, MAX)] };
  }
  // far away: a photograph of the tree that always turns to face you
  const cardMat = new THREE.MeshLambertMaterial({ map: R.atlas, alphaTest: 0.4, vertexColors: true });
  cardMat.onBeforeCompile = (s) => {
    s.uniforms.trCtr = U.ctr; s.uniforms.trNear = U.near;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 card; uniform vec2 trCtr; uniform float trNear; vec3 trR;")
      .replace("#include <beginnormal_vertex>", "vec2 trV = normalize( cameraPosition.xz - position.xz ); trR = vec3( trV.y, 0.0, - trV.x ); vec3 objectNormal = normalize( vec3( trV.x, 0.75, trV.y ) + trR * card.x * 0.8 );")
      .replace("#include <begin_vertex>", "vec3 transformed = position + step( trNear, distance( position.xz, trCtr ) ) * ( trR * card.x * card.z + vec3( 0.0, card.y * 2.0 * card.z, 0.0 ) );");
  };
  const c = new THREE.Color(), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pv = new THREE.Vector3(), sv = new THREE.Vector3();
  let dirty = true, lx = 1e9, lz = 1e9;
  return {
    ORDER,
    // list: { x, z, h (height), k (kind), a (turn), w (width factor), c (tint) }
    add(key, list, group) {
      if (!list.length) return; cells.set(key, list); dirty = true;
      const p = [], cd = [], u = [], col = [], ix = [], nor = [];
      for (const t of list) { const K = kinds[t.k], o = p.length / 3, s = K.S * t.h / 10; c.set(t.c || "#ffffff").multiplyScalar(1.25); for (const [a, b] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { p.push(t.x, t.y || 0, t.z); nor.push(0, 1, 0); cd.push(a * (t.w || 1), b, s); u.push((K.col + 0.5 + a * 0.498) / ORDER.length, b); col.push(c.r, c.g, c.b); } ix.push(o, o + 1, o + 2, o, o + 2, o + 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("card", new THREE.Float32BufferAttribute(cd, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(ix); g.computeBoundingSphere(); g.boundingSphere.radius += 14;
      const m = new THREE.Mesh(g, cardMat); m.receiveShadow = false; m.userData.far = true; group.add(m); return m;
    },
    remove(key) { if (cells.delete(key)) dirty = true; },
    // L: { full, lite } distances in metres
    update(x, z, L, force) {
      if (!dirty && !force && Math.hypot(x - lx, z - lz) < 5) return; lx = x; lz = z; dirty = false;
      const list = []; cells.forEach((ts) => { const f = ts[0]; if (Math.hypot(f.x - x, f.z - z) > 1200) return; for (const t of ts) { const d = Math.hypot(t.x - x, t.z - z); if (d < L.lite) list.push([d, t]); } });
      list.sort((a, b) => a[0] - b[0]); const n = {}; let cut = L.lite;
      for (const k in kinds) n[k] = [0, 0];
      for (const [d, t] of list) {
        const K = kinds[t.k], i = d < L.full && n[t.k][0] < K.full[0].instanceMatrix.count ? 0 : 1, set = i ? K.lite : K.full; if (n[t.k][i] >= set[0].instanceMatrix.count) { cut = d; break; }
        const w = t.h * (t.w || 1); m4.compose(pv.set(t.x, (t.y || 0) - 0.04, t.z), q4.setFromAxisAngle(up, t.a || 0), sv.set(w, t.h, w)); const j = n[t.k][i]++;
        set[0].setMatrixAt(j, m4); set[1].setMatrixAt(j, m4); set[0].setColorAt(j, c.set(t.c || "#ffffff")); set[1].setColorAt(j, c.setRGB(1, 1, 1));
      }
      for (const k in kinds) [kinds[k].full, kinds[k].lite].forEach((s, i) => s.forEach((m) => { m.count = n[k][i]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }));
      U.ctr.value.set(x, z); U.near.value = cut;
    }
  };
}
function surfaceBark(R, low) { const m = new THREE.MeshLambertMaterial({ map: R.tex.bark.map, color: "#cdbfae" }); const t = R.tex.bark.map; if (!low && R.tex.bark.nor) { m.normalMap = null; } t.needsUpdate = true; return m; }

/* ---------------------------------------------------------------- soft shade where things meet: worked out at half size from the depth picture, then smoothed */
export function makeContact(camera) {
  const VS = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }", mk = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), a = mk(), b = mk();
  const q = (u, fs) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: "varying vec2 vUv;\n" + fs, depthTest: false, depthWrite: false, toneMapped: false }));
  const px = new THREE.Vector2(), pr = new THREE.Vector4();
  const ao = q({ d: { value: null }, px: { value: px }, pr: { value: pr } }, [
    "uniform sampler2D d; uniform vec2 px; uniform vec4 pr;",                                  // pr: near, far, half width and half height of the view at 1 m
    "float Z(vec2 u){ float z = texture2D(d, u).x * 2.0 - 1.0; return 2.0 * pr.x * pr.y / (pr.y + pr.x - z * (pr.y - pr.x)); }",
    "vec3 P(vec2 u){ float z = Z(u); return vec3((u * 2.0 - 1.0) * pr.zw * z, z); }",
    "void main(){ vec3 p = P(vUv); if (p.z > 110.0) { gl_FragColor = vec4(1.0, p.z, 0.0, 1.0); return; }",
    "  vec3 r = P(vUv + vec2(px.x, 0.0)) - p, l = p - P(vUv - vec2(px.x, 0.0)), t = P(vUv + vec2(0.0, px.y)) - p, o = p - P(vUv - vec2(0.0, px.y));",
    "  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(o.z) ? t : o)); if (n.z > 0.0) n = -n;",
    "  float R = 0.85 + p.z * 0.012, rr = min(R / (p.z * pr.w) * 0.5, 0.22), a0 = 6.2832 * fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584)))), s = 0.0;",
    "  for (int i = 0; i < 11; i++) { float f = (float(i) + 0.6) / 11.0, a = a0 + float(i) * 2.39996; vec2 u = vUv + vec2(cos(a) * pr.w / pr.z, sin(a)) * rr * f; vec3 v = P(u) - p; float q = dot(v, v); s += max(dot(v, n) - 0.012 * p.z * 0.35 - 0.015, 0.0) / (q + 0.05) * smoothstep(R * R * 1.6, 0.0, q) * sqrt(q + 0.01); }",
    "  float c = clamp(1.0 - s * 2.4 / 11.0, 0.0, 1.0); gl_FragColor = vec4(mix(c, 1.0, smoothstep(60.0, 110.0, p.z)), p.z, 0.0, 1.0); }"].join("\n"));
  const bl = q({ t: { value: null }, d: { value: new THREE.Vector2() } }, "uniform sampler2D t; uniform vec2 d; void main(){ vec2 c = texture2D(t, vUv).rg; float s = c.r, w = 1.0; for (int i = 1; i <= 3; i++) for (int j = -1; j <= 1; j += 2) { vec2 q = texture2D(t, vUv + d * float(i * j)).rg; float k = (1.0 - float(i) * 0.22) * exp(- abs(q.g - c.g) * 14.0 / (c.g + 0.6)); s += q.r * k; w += k; } gl_FragColor = vec4(s / w, c.g, 0.0, 1.0); }");
  return {
    texture: a.texture,
    size(w, h) { const x = Math.max(1, w >> 1), y = Math.max(1, h >> 1); a.setSize(x, y); b.setSize(x, y); px.set(1 / x, 1 / y); },
    render(renderer, depth) {
      const t = Math.tan(camera.fov * Math.PI / 360); pr.set(camera.near, camera.far, t * camera.aspect, t);
      ao.material.uniforms.d.value = depth; renderer.setRenderTarget(a); ao.render(renderer);
      const u = bl.material.uniforms; u.t.value = a.texture; u.d.value.set(px.x, 0); renderer.setRenderTarget(b); bl.render(renderer); u.t.value = b.texture; u.d.value.set(0, px.y); renderer.setRenderTarget(a); bl.render(renderer);
    }
  };
}
