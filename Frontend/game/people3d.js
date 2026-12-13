/* Haldwani Drive: realistic people. Twelve photographed, rigged figures (assets/p_*.bin, see assets/CREDITS.md) share a set of
   recorded movements: walking, running, standing, talking, listening, sitting, waving. Every figure of one kind is drawn in a single
   call; their joints are worked out here and handed to the graphics chip in one small picture.
   Gestures and riding positions come from the same simple joints the older figures had (userData.limbs), so the rest of the game is unchanged. */
import * as THREE from "three";
import { ACTS, LENGTH, poseAt } from "./acts3d.js";

const BASE = new URL("./assets/", import.meta.url).href;
export const CAST = ["m006", "m013", "m024", "m022", "m025", "m171", "f007", "f008", "f017", "f014", "f110"];
const MEN = ["m006", "m013", "m024", "m022", "m025"], WOMEN = ["f007", "f008", "f017"];
const WORK = [0.86, 0.8, 0.6], TINTS = [[1, 1, 1], [0.72, 0.84, 1.12], [1.12, 0.74, 0.68], [0.78, 1.04, 0.82], [1.12, 1.0, 0.66], [0.6, 0.62, 0.68], [1.05, 0.86, 1.05], [0.86, 0.78, 0.66]];

export async function loadPeople(low) {
  const get = (n) => fetch(BASE + n).then((r) => { if (!r.ok) throw new Error(n); return r.arrayBuffer(); }), pic = (n) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = BASE + n; });
  const cast = low ? ["m006", "m024", "m025", "m171", "f007", "f017", "f110"] : CAST, out = { cast, body: {}, pic: {}, nor: {} };
  await Promise.all([get("people_anim.bin").then((b) => { out.anim = b; }), ...cast.flatMap((n) => [get("p_" + n + ".bin").then((b) => { out.body[n] = b; }), pic("p_" + n + ".webp").then((i) => { out.pic[n] = i; }), pic("pn_" + n + ".webp").then((i) => { out.nor[n] = i; })])]);
  return out;
}

export function makeCrowd(R, k) {
  const { scene, low, mat } = k, NB = 23, MAXN = low ? 36 : 110, FAR = low ? 60 : 110, txt = (b, n) => JSON.parse(new TextDecoder().decode(new Uint8Array(b, 0, n)));
  const head = txt(R.anim, 12288), clips = {}; for (const n in head.clips) { const c = head.clips[n]; clips[n] = { d: new Int16Array(R.anim, 12288 + c.o, c.n * (3 + NB * 4)), n: c.n, fps: c.fps, len: c.n / c.fps }; }
  const data = new Float32Array(MAXN * NB * 12), tex = new THREE.DataTexture(data, NB * 3, MAXN, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const U = { bones: { value: tex }, lamp: { value: 0 } }, kinds = {};
  const VP = "#include <common>\nattribute vec4 skI; attribute vec4 skW; attribute float row; attribute vec3 tint; uniform sampler2D bones; varying vec3 vTint; vec4 bR[3];\nvoid blendBones(){ int y = int( row + 0.5 ); bR[0] = bR[1] = bR[2] = vec4( 0.0 ); for ( int i = 0; i < 4; i ++ ) { float w = skW[ i ]; if ( w > 0.0 ) { int x = int( skI[ i ] + 0.5 ) * 3; bR[0] += w * texelFetch( bones, ivec2( x, y ), 0 ); bR[1] += w * texelFetch( bones, ivec2( x + 1, y ), 0 ); bR[2] += w * texelFetch( bones, ivec2( x + 2, y ), 0 ); } } }";
  const bend = (s) => { s.uniforms.bones = U.bones; s.vertexShader = s.vertexShader.replace("#include <common>", VP).replace("#include <beginnormal_vertex>", "blendBones(); vTint = tint; vec3 objectNormal = normalize( vec3( dot( bR[0].xyz, normal ), dot( bR[1].xyz, normal ), dot( bR[2].xyz, normal ) ) );").replace("#include <begin_vertex>", (s.vertexShader.includes("beginnormal_vertex") && s.vertexShader.indexOf("beginnormal_vertex") < s.vertexShader.indexOf("begin_vertex") && !/#ifdef USE_DISPLACEMENTMAP\s+#include <beginnormal_vertex>/.test(s.vertexShader) ? "" : "blendBones(); ") + "vec4 p4 = vec4( position, 1.0 ); vec3 transformed = vec3( dot( bR[0], p4 ), dot( bR[1], p4 ), dot( bR[2], p4 ) );"); };
  const V3 = THREE.Vector3, Q = THREE.Quaternion, M4 = THREE.Matrix4;

  for (const n of R.cast) {
    const b = R.body[n], h = txt(b, 16384); let o = 16384; const take = (T, c) => { const a = new T(b, o, c); o += Math.ceil(c * T.BYTES_PER_ELEMENT / 4) * 4; return a; };
    const P = take(Int16Array, h.n * 3), N = take(Int8Array, h.n * 3), T = take(Uint16Array, h.n * 2), I = take(Uint8Array, h.n * 4), W = take(Uint8Array, h.n * 4), x0 = take(Uint16Array, h.i0), x1 = take(Uint16Array, h.i1);
    const pos = new Float32Array(h.n * 3); for (let i = 0; i < pos.length; i++) pos[i] = P[i] / 100;
    const at = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(N, 3, true), uv: new THREE.BufferAttribute(T, 2, true), skI: new THREE.BufferAttribute(I, 4), skW: new THREE.BufferAttribute(W, 4, true) };
    const map = new THREE.Texture(R.pic[n]); map.colorSpace = THREE.SRGBColorSpace; map.flipY = false; map.anisotropy = 4; map.needsUpdate = true; const nor = new THREE.Texture(R.nor[n]); nor.flipY = false; nor.anisotropy = 4; nor.needsUpdate = true;
    const m = low ? new THREE.MeshLambertMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ map, normalMap: nor, roughness: 0.78, alphaTest: 0.4, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      bend(s); s.uniforms.lamp = U.lamp; if (low) s.uniforms.normalMap = { value: nor };
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vTint; uniform float lamp;" + (low ? " uniform sampler2D normalMap;" : "")).replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= mix( vec3( 1.0 ), vTint, texture2D( normalMap, vMapUv ).b );")
        .replace("#include <normal_fragment_maps>", low ? "" : "{ vec3 mn = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0; mn.z = sqrt( max( 0.1, 1.0 - dot( mn.xy, mn.xy ) ) ); normal = normalize( tbn * mn ); }")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.78, 0.5 ) * lamp * ( 0.6 + 0.4 * normal.y );")
        .replace("#include <lights_fragment_maps>", "#include <lights_fragment_maps>\n#if defined( USE_ENVMAP ) && defined( RE_IndirectDiffuse )\n iblIrradiance *= 0.3;\n#endif");
    };
    m.customProgramCacheKey = () => "crowd" + low;
    const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); dm.onBeforeCompile = bend; dm.customProgramCacheKey = () => "crowdD";
    const lod = [x0, x1].map((ix) => {
      const g = new THREE.InstancedBufferGeometry(); for (const a in at) g.setAttribute(a, at[a]); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.instanceCount = 0;
      const row = new THREE.InstancedBufferAttribute(new Float32Array(MAXN), 1), tint = new THREE.InstancedBufferAttribute(new Float32Array(MAXN * 3), 3); row.setUsage(THREE.DynamicDrawUsage); tint.setUsage(THREE.DynamicDrawUsage); g.setAttribute("row", row); g.setAttribute("tint", tint);
      const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.castShadow = q.receiveShadow = true; q.customDepthMaterial = dm; q.visible = false; scene.add(q); return q;
    });
    const child = h.par.map((_, i) => h.par.indexOf(i)); child[2] = 3; child[5] = 6;             // the next joint along, for pointing a limb
    kinds[n] = { h, lod, g: h.g, inv: h.inv.map((a) => new M4().fromArray(a || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])), pos: h.pos.map((p) => new V3(...p)), quat: h.quat.map((q) => new Q(...q)), child, root: new M4().fromArray(h.root), skip: h.inv.map((a) => !a) };
  }

  /* ---- one person: a group with the old, unseen joints, plus what movement they are in */
  const all = new Set(), SEG = [null, null, null, null, null, null, null, null]; let born = 0;
  const bagGeo = (() => { const s = new THREE.Shape(), w = 0.15, t = 0.21, r = 0.07; s.moveTo(-w + r, -t); s.lineTo(w - r, -t); s.quadraticCurveTo(w, -t, w, -t + r); s.lineTo(w, t - r * 1.6); s.quadraticCurveTo(w, t, w - r * 1.6, t); s.lineTo(-w + r * 1.6, t); s.quadraticCurveTo(-w, t, -w, t - r * 1.6); s.lineTo(-w, -t + r); s.quadraticCurveTo(-w, -t, -w + r, -t); const e = (d, b) => new THREE.ExtrudeGeometry(s, { depth: d, bevelSize: b, bevelThickness: b, bevelSegments: 4, curveSegments: 8 }); return [e(0.09, 0.035), e(0.035, 0.02).scale(0.78, 0.48, 1).translate(0, -0.08, 0.125)]; })();
  const lidGeo = new THREE.SphereGeometry(0.135, 24, 16, 0, 6.2832, 0, 1.95).scale(1.08, 1.12, 0.94), visGeo = new THREE.SphereGeometry(0.137, 20, 10, -0.95, 1.9, 1.1, 0.75).scale(1.1, 1.12, 0.95);
  const capGeo = [new THREE.SphereGeometry(0.112, 24, 10, 0, 6.2832, 0, 1.5).scale(1.06, 0.72, 0.98), new THREE.CylinderGeometry(0.11, 0.12, 0.012, 24, 1, false, 0.2, 2.74).translate(0.035, 0, 0)];
  function human(o) {
    const g = new THREE.Group(), body = new THREE.Group(), L = [], i = born++; g.add(body); const joint = (p, x, y, z) => { const j = new THREE.Group(); j.position.set(x, y, z); p.add(j); L.push(j); return j; };
    for (const z of [-0.095, 0.095]) joint(joint(body, 0, 0.95, z), 0, -0.45, 0); for (const z of [-0.215, 0.215]) joint(joint(body, 0, 1.43, z), 0, -0.27, 0);
    const role = o.role || (o.cap === "#1f2838" ? "guard" : o.cap ? "cook" : null), has = (l) => l.filter((n) => kinds[n]);
    const n = o.me ? "m024" : role === "guard" ? "m171" : role === "cook" ? (i % 2 && kinds.m025 ? "m025" : "f110") : role === "staff" ? has(["m025", "m013", "m006"])[i % has(["m025", "m013", "m006"]).length] : role === "faculty" ? has(o.long ? ["f014", "f017"] : ["m025", "m013"])[i % has(o.long ? ["f014", "f017"] : ["m025", "m013"]).length] : has(o.long ? WOMEN : MEN)[i % has(o.long ? WOMEN : MEN).length];
    const P = { g, n, K: kinds[n], clip: "idle", t: Math.random() * 8, rate: 1, old: null, oldT: 0, mix: 1, arms: 0, legs: 0, wa: 0, wl: 0, size: 0.95 + ((i * 7919) % 100) / 1000, act: null, aw: 0, al: 0, am: 1, av: null, as: null, ao: new Float32Array(LENGTH), sk: 0, tint: role === "staff" ? WORK : o.me || role === "guard" || role === "cook" ? TINTS[0] : TINTS[(i * 5 + 3) % TINTS.length], seat: false, kit: [], still: false, at: -1 };
    const add = (bone, geo, m, x, y, z, r) => { const q = new THREE.Mesh(geo, m); q.castShadow = true; q.matrixAutoUpdate = false; g.add(q); P.kit.push({ bone, q, off: new M4().makeRotationY(r || 0).setPosition(x, y, z) }); };
    if (o.bag) { add(4, bagGeo[0], mat(o.bag), -0.12, 0.02, 0, -Math.PI / 2); add(4, bagGeo[1], mat(o.bag), -0.12, 0.02, 0, -Math.PI / 2); }
    if (o.helmet) { add(6, lidGeo, mat(o.helmet, "paint"), 0.015, 0.1, 0); add(6, visGeo, mat("#14181d", "glass"), 0.015, 0.1, 0); }
    if (role === "guard") { add(6, capGeo[0], mat("#1b2436"), 0.012, 0.135, 0); add(6, capGeo[1], mat("#10141d"), 0.05, 0.14, 0); }
    g.userData = { body, limbs: L, ph: Math.random() * 6, person: P }; all.add(P); return g;
  }
  // where the arms go for a namaste and for pointing: left upper arm, left forearm, right upper arm, right forearm (x ahead, y up, z right)
  const SIGN = { 2: [[0.38, -0.92, -0.12], [0.5, 0.62, 0.62], [0.38, -0.92, 0.12], [0.5, 0.62, -0.62]], 5: [[0.02, -1, -0.12], [0.18, -0.98, 0], [0.97, 0.04, 0.2], [0.99, 0.1, 0.02]] };
  const play = (P, n) => { if (P.clip === n) return; P.old = P.clip; P.oldT = P.t; P.mix = 0; const run = /walk|run/; P.t = run.test(n) && run.test(P.clip) ? P.t / clips[P.K.g + "_" + P.clip].len * clips[P.K.g + "_" + n].len : n === "wave" ? 0 : Math.random() * 6; P.clip = n; };
  // what the person is doing now; `ease` is the old joint code, which still drives jumps and gestures
  function pose(g, sp, z, gst, gt, dt, ease) {
    const P = g.userData.person, v = Math.abs(sp), air = z > 0.02; all.add(P); ease();
    const clip = air ? "idle" : v > 2.3 ? "run" : v > 0.1 ? "walk" : gst === 1 ? "wave" : gst === 6 ? "talk" : gst === 0 && P.chat ? "listen" : "idle"; if (gst === 6) P.chat = true; play(P, clip);
    P.rate = clip === "walk" ? Math.min(1.7, v / 1.05) * Math.sign(sp) : clip === "run" ? Math.min(1.75, Math.max(0.8, v / 3)) * Math.sign(sp) : 1;
    P.wa = air || (gst > 1 && gst < 6 && v < 0.1) ? 1 : 0; P.wl = air || (gst === 3 && v < 0.1) ? 1 : 0; P.seat = false; P.sk = 0; P.sign = SIGN[gst] && P.wa ? SIGN[gst] : null;
  }
  function seated(g, clip, arms) { const P = g.userData.person; P.seat = true; P.clip = clip || "sit"; P.arms = P.wa = arms === undefined ? 1 : arms; P.legs = P.wl = 1; P.t = Math.random() * 7; }

  // start, or with null stop, one of the movements in acts3d.js. `now` is the game's clock, so everything stops when you pause
  function act(g, name, walking) {
    const P = g.userData.person; if (!P) return; P.walk = !!walking; if ((P.act && P.act.n) === (name || null)) return;
    if (P.av) { P.as = P.as || new Float32Array(LENGTH); P.as.set(P.ao); P.am = P.aw > 0.05 ? 0 : 1; } P.act = name ? { n: name, t0: k.now() } : null; if (name) P.av = name;
  }
  const actT = (P) => k.now() - P.act.t0;
  function redo(g, name) { const P = g.userData.person; if (!P) return; if (P.act && P.act.n === name) { P.act.t0 = k.now(); return; } act(g, name); }
  // put something in a person's right hand (null takes it away)
  function hold(g, mesh) { const P = g.userData.person; if (!P || P.held === mesh) return; if (P.held) { g.remove(P.held); P.kit = P.kit.filter((t) => t.q !== P.held); } P.held = mesh || null; if (mesh) { mesh.matrixAutoUpdate = false; g.add(mesh); P.kit.push({ bone: 14, q: mesh, off: new M4().makeTranslation(0.05, 0.02, -0.02) }); } }
  // sitting down on a chair or bench whose seat is at the height of the group
  function sitDown(g, clip) { const P = g.userData.person; all.add(P); if (P.clip !== clip) play(P, clip); P.seat = true; P.sk = 1; P.wa = P.wl = 0; P.rate = 1; }
  const AV = new Float32Array(LENGTH), LOW = [[17, 0.09], [21, 0.09], [1, 0.12], [4, 0.13], [6, 0.1], [16, 0.07], [20, 0.07], [10, 0.04], [14, 0.04], [9, 0.05], [13, 0.05]], Z1 = new V3(0, 0, 1), Y1 = new V3(0, 1, 0), X1 = new V3(1, 0, 0), qs = new Q(), qt = new Q(), LIMB = { 8: 0, 9: 3, 12: 6, 13: 9, 15: 12, 16: 15, 19: 18, 20: 21 };
  function actNow(P, dt) {
    const A = P.act && ACTS[P.act.n], done = A && !A.hold && actT(P) > A.len; if (done) P.act = null; const on = P.act ? 1 : 0, s = Math.min(1, dt * (on ? 16 : 7));
    P.aw += (on - P.aw) * s; P.al += ((on && !(A && A.arms && (P.walk || P.seat)) && !(P.walk && A && A.arms !== undefined) ? 1 : 0) - P.al) * s; if (P.am < 1) P.am = Math.min(1, P.am + dt * 11); if (!on && P.aw < 0.01) { P.aw = P.al = 0; P.av = null; }
  }
  /* ---- working out the joints */
  const rot = Array.from({ length: NB }, () => new Q()), gp = Array.from({ length: NB }, () => new V3()), gq = Array.from({ length: NB }, () => new Q()), q1 = new Q(), q2 = new Q(), qr = new Q(), v1 = new V3(), v2 = new V3(), v3 = new V3(), m1 = new M4(), m2 = new M4(), one = new V3(1, 1, 1), TURN = new Q().setFromAxisAngle(new V3(0, 1, 0), Math.PI / 2), rp = new V3(), rp2 = new V3(), E1 = new Q(), DN = new V3(0, -1, 0);
  const AIM = { 15: 0, 16: 1, 19: 2, 20: 3, 8: 4, 9: 5, 12: 6, 13: 7 };                   // bone -> old joint
  function sample(c, t, out, p, w) {
    const S = 3 + NB * 4, f = ((t % c.len) + c.len) % c.len * c.fps, a = Math.floor(f) % c.n, b = (a + 1) % c.n, u = f - Math.floor(f), A = a * S, B = b * S, d = c.d;
    v1.set(d[A] + (d[B] - d[A]) * u, d[A + 1] + (d[B + 1] - d[A + 1]) * u, d[A + 2] + (d[B + 2] - d[A + 2]) * u).multiplyScalar(0.01); if (w >= 1) p.copy(v1); else p.lerp(v1, w);
    for (let i = 0; i < NB; i++) { const x = A + 3 + i * 4, y = B + 3 + i * 4; q1.set(d[x], d[x + 1], d[x + 2], d[x + 3]); q2.set(d[y], d[y + 1], d[y + 2], d[y + 3]); if (q1.dot(q2) < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w); q1.slerp(q2, u).normalize(); if (w >= 1) out[i].copy(q1); else out[i].slerp(q1, w); }
  }
  const FIST = /^(guard|block|jab|cross|hook|kick|dodge)$/;
  function solve(P, row, org) {
    const K = P.K, c = clips[K.g + "_" + P.clip]; let w = 1;
    if (P.mix < 1 && P.old) { sample(clips[K.g + "_" + P.old], P.oldT, rot, rp, 1); w = P.mix * P.mix * (3 - 2 * P.mix); sample(c, P.t, rot, rp, w); } else sample(c, P.t, rot, rp, 1);
    const L = P.g.userData.limbs, B = P.g.userData.body, hip = K.pos[0].y / (K.g === "m" ? 97 : 92);
    if (P.arms > 0.01 || P.legs > 0.01) for (let i = 0; i < 8; i += 2) { const a = SEG[i] || (SEG[i] = new V3()), b = SEG[i + 1] || (SEG[i + 1] = new V3()); E1.copy(B.quaternion).multiply(L[i].quaternion); a.copy(DN).applyQuaternion(E1); E1.multiply(L[i + 1].quaternion); b.copy(DN).applyQuaternion(E1); if (P.sign && i > 3) { a.set(...P.sign[i - 4]).normalize(); b.set(...P.sign[i - 3]).normalize(); } }
    const X = P.aw > 0.01 && P.av; let aw = P.aw, al = P.al;
    if (X) { if (P.act) poseAt(P.act.n, actT(P), AV); else AV.set(P.ao); if (P.am < 1 && P.as) { const u = P.am * P.am * (3 - 2 * P.am); for (let i = 0; i < LENGTH; i++) AV[i] = P.as[i] + (AV[i] - P.as[i]) * u; } P.ao.set(AV); const T = ACTS[P.av]; if (T.arms && P.seat) al = 0; }
    // every joint in the person's own space: metres, facing along x
    for (let i = 0; i < NB; i++) {
      const p = K.h.par[i]; if (p < 0) { K.root.decompose(v2, q2, v3); gq[i].copy(TURN).multiply(q2).multiply(rot[i]); gp[i].copy(rp).multiplyScalar(0.01).applyQuaternion(q2).applyQuaternion(TURN); continue; }
      gp[i].copy(K.pos[i]).multiplyScalar(0.01).applyQuaternion(gq[p]).add(gp[p]); gq[i].copy(gq[p]).multiply(K.skip[i] ? K.quat[i] : rot[i]);
      const s = AIM[i]; if (s !== undefined) { const a = s < 4 ? P.legs : P.arms; if (a > 0.01) { v1.copy(K.pos[K.child[i]]).applyQuaternion(gq[i]).normalize(); qr.setFromUnitVectors(v1, SEG[s]); if (a < 1) qr.slerp(q1.identity(), 1 - a);gq[i].premultiply(qr); } }
      if (X) {
        if (i > 1 && i < 5) { qs.setFromAxisAngle(Y1, AV[24] * aw / 3).premultiply(qt.setFromAxisAngle(Z1, -AV[25] * aw / 3)).premultiply(qt.setFromAxisAngle(X1, AV[26] * aw / 3)); gq[i].premultiply(qs); }
        else if (i === 6) gq[i].premultiply(qs.setFromAxisAngle(Z1, -AV[28] * aw));
        const j = LIMB[i]; if (j !== undefined) { const w2 = j < 12 ? aw : al; if (w2 > 0.01) { v1.copy(K.pos[K.child[i]]).applyQuaternion(gq[i]).normalize(); v2.set(AV[j], AV[j + 1], AV[j + 2]).normalize(); qr.setFromUnitVectors(v1, v2); if (w2 < 1) qr.slerp(q1.identity(), 1 - w2); gq[i].premultiply(qr); } }
      }
    }
    const hop = P.seat ? 0 : B.position.y; v3.set(0, hop, 0); if (P.seat) v3.set(-gp[1].x, 0.97 - gp[1].y, -gp[1].z); if (P.sk) v3.set(-gp[1].x, 0.09 - gp[1].y, -gp[1].z);
    // a fall tips the whole body about the feet; then the lowest part of it is put on the ground
    if (X && !P.seat && (al > 0.01 || Math.abs(AV[27]) > 0.01)) {
      qs.setFromAxisAngle(Z1, AV[27] * aw); if (Math.abs(AV[27]) > 0.001) for (let i = 0; i < NB; i++) { gp[i].applyQuaternion(qs); gq[i].premultiply(qs); }
      let up = -9; for (const [b, r] of LOW) up = Math.max(up, r - gp[b].y); v3.y += up * Math.max(al, Math.min(1, Math.abs(AV[27] * aw)));
    }
    const fist = X && FIST.test(P.av) ? aw : 0;                    // the hand closes: shorter and thicker
    P.g.matrixWorld.decompose(v2, qr, one); const sc = P.seat ? one.x : P.size;
    for (let i = 0, o = row * NB * 12; i < NB; i++, o += 12) {
      gp[i].add(v3); m1.compose(gp[i], gq[i], (i === 10 || i === 14) && fist > 0.01 ? one.set(0.01 - 0.0042 * fist, 0.01 + 0.002 * fist, 0.01 + 0.0035 * fist) : one.set(0.01, 0.01, 0.01)).multiply(K.inv[i]); m2.compose(v1.copy(v2).sub(org), qr, one.set(sc, sc, sc)).multiply(m1); const e = m2.elements;
      data[o] = e[0]; data[o + 1] = e[4]; data[o + 2] = e[8]; data[o + 3] = e[12]; data[o + 4] = e[1]; data[o + 5] = e[5]; data[o + 6] = e[9]; data[o + 7] = e[13]; data[o + 8] = e[2]; data[o + 9] = e[6]; data[o + 10] = e[10]; data[o + 11] = e[14];
    }
    one.set(1, 1, 1);
    for (const t of P.kit) { const b = t.bone, up = v1.copy(K.pos[K.child[b]] || K.pos[b]); qr.identity(); if (b === 6) { up.copy(gp[6]).sub(gp[5]).normalize(); } else up.copy(gp[5]).sub(gp[4]).normalize(); qr.setFromUnitVectors(v2.set(0, 1, 0), up); m1.compose(v1.copy(gp[b]).multiplyScalar(sc), qr, one); t.q.matrix.multiplyMatrices(m1, t.off); t.q.matrixWorldNeedsUpdate = true; }
  }
  const org = new V3(), list = [], fr = new THREE.Frustum(), sph = new THREE.Sphere(new V3(), 1.6), pm = new M4();
  return {
    human, pose, seated, act, redo, hold, sitDown, has: true, night(n) { U.lamp.value = n * 0.3; }, count: 0, all,
    update(dt, cam) {
      fr.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); org.set(Math.round(cam.position.x), 0, Math.round(cam.position.z)); list.length = 0;
      for (const P of all) {
        let on = true, top = P.g; for (let q = P.g; q; q = q.parent) { if (!q.visible) { on = false; break; } top = q; } if (on && top !== scene) { if (++P.lost > 600) all.delete(P); on = false; } if (!on) continue; P.lost = 0;
        P.g.updateWorldMatrix(true, false); const e = P.g.matrixWorld.elements, d = Math.hypot(e[12] - cam.position.x, e[13] + 1 - cam.position.y, e[14] - cam.position.z); if (d > FAR) continue;
        if (P.act || P.aw > 0) actNow(P, dt);
        P.t += dt * P.rate; if (P.mix < 1) { P.mix = Math.min(1, P.mix + dt * 4.5); P.oldT += dt; } const s = Math.min(1, dt * 9); P.arms += (P.wa - P.arms) * s; P.legs += (P.wl - P.legs) * s;
        sph.center.set(e[12], e[13] + 0.9, e[14]); if (!fr.intersectsSphere(sph) && d > 14) continue; list.push([d, P]);
      }
      list.sort((a, b) => a[0] - b[0]); const n = Math.min(MAXN, list.length), near = low ? 6 : 16; for (const q in kinds) kinds[q].c = [0, 0];
      for (let i = 0; i < n; i++) { const [d, P] = list[i], l = d < near ? 0 : 1, j = P.K.c[l]++, a = P.K.lod[l].geometry.attributes; solve(P, i, org); a.row.array[j] = i; a.tint.array.set(P.tint, j * 3); }
      for (const q in kinds) kinds[q].lod.forEach((m, l) => { const c = kinds[q].c[l]; m.visible = c > 0; m.geometry.instanceCount = c; m.position.copy(org); if (c) { m.geometry.attributes.row.needsUpdate = true; m.geometry.attributes.tint.needsUpdate = true; } });
      tex.needsUpdate = true; this.count = n;
    }
  };
}
