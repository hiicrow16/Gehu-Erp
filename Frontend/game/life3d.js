/* Haldwani Drive: the moving parts of the campus. Doors that swing, ceiling fans, the guards, teachers, canteen staff and
   groups of students who have a place of their own, people on the benches, and the rain. Data comes from campus.js. */
import * as THREE from "three";

export function makeLife(k) {
  const { D, C, GB, low, scene, roomMat, plainMat, makeHuman, makePed, animHuman, sitter, SKIN, lod } = k;
  const FH = D.tower.fh, M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), scl = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const boxG = (g, x0, y0, z0, x1, y1, z1, c) => g.prism([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y0, y1, c, c);
  const many = (g, mat, n) => { const m = new THREE.InstancedMesh(g.mesh(mat).geometry, mat, n); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };

  /* ---- doors: one leaf shape, 1 m wide and 1 m high, stretched to fit; wide doorways get two */
  const leafG = new GB(); {
    const W = "#9a6a42", W2 = "#86592f", S = "#c3c8ce", t = 0.022;
    boxG(leafG, 0, 0, -t, 0.14, 1, t, W); boxG(leafG, 0.86, 0, -t, 1, 1, t, W); boxG(leafG, 0.14, 0, -t, 0.86, 0.1, t, W); boxG(leafG, 0.14, 0.94, -t, 0.86, 1, t, W); boxG(leafG, 0.14, 0.5, -t, 0.86, 0.58, t, W);
    boxG(leafG, 0.14, 0.1, -t * 0.55, 0.86, 0.5, t * 0.55, W2); boxG(leafG, 0.14, 0.58, -t * 0.4, 0.86, 0.94, t * 0.4, "#5d747f");                                     // panel below, glass above
    for (const s of [-1, 1]) { boxG(leafG, 0.895, 0.36, s * 0.05 - 0.012, 0.93, 0.56, s * 0.05 + 0.012, S); boxG(leafG, 0.02, 0.02, s * t - 0.003, 0.98, 0.085, s * t + 0.003, S); }       // pull handle, kick plate
  }
  const leaves = []; for (const d of D.doors) { const n = d.w > 1.75 ? 2 : 1; for (let i = 0; i < n; i++) leaves.push({ d, i, w: d.w / n - 0.03 }); }
  const dm = many(k.tag(leafG), roomMat, leaves.length);
  let key = "";
  function doors(me) {
    const lv = Math.round((me.z || 0) / 1.75), kNow = lv + ":" + D.doors.map((d) => (d.t ? d.t.toFixed(3) : 0)).join(); if (kNow === key) return; key = kNow;
    leaves.forEach((l, j) => {
      const d = l.d; if (Math.abs(d.z - (me.z || 0)) > 2.6) { dm.setMatrixAt(j, ZERO); return; }
      const e = d.t * d.t * (3 - 2 * d.t), th = d.dir * e * 1.5, s = l.i ? 1 : -1, ang = l.i ? d.a + Math.PI - th : d.a + th, h = d.w / 2 - 0.02;
      pos.set(d.x + Math.cos(d.a) * h * s, d.z + 0.03, d.y + Math.sin(d.a) * h * s); Q.setFromAxisAngle(UP, -ang); scl.set(l.w, d.h - 0.05, 1); dm.setMatrixAt(j, M4.compose(pos, Q, scl));
    });
    dm.instanceMatrix.needsUpdate = true;
  }

  /* ---- ceiling fans */
  const fanG = new GB(); {
    boxG(fanG, -0.015, 0, -0.015, 0.015, 0.56, 0.015, "#d9d6cd"); fanG.prism(Array.from({ length: 10 }, (_, i) => [Math.cos(i * 0.628) * 0.13, Math.sin(i * 0.628) * 0.13]), -0.05, 0.05, "#c9b48c", "#c9b48c"); fanG.prism(Array.from({ length: 8 }, (_, i) => [Math.cos(i * 0.785) * 0.07, Math.sin(i * 0.785) * 0.07]), 0.46, 0.56, "#e6e2d8", "#e6e2d8");
    for (let b = 0; b < 3; b++) { const a = b * 2.094, c = Math.cos(a), s = Math.sin(a), P = (u, v) => [c * u - s * v, s * u + c * v]; fanG.prism([P(0.12, -0.05), P(0.66, -0.075), P(0.66, 0.075), P(0.12, 0.05)], -0.012, 0.002, "#efece4", "#efece4"); }
  }
  const FMAX = Math.max(D.fans.length, ...D.tower.plan.map((p) => p.fans.length)), fm = many(k.tag(fanG), roomMat, FMAX); let spin = 0;
  const fansAt = new Map(); for (const l of [D.fans, ...D.tower.plan.map((p) => p.fans)]) fansAt.set(l, l.map((f) => { const p = D.L(f[0], f[1]); return [p[0], p[1], f[2], l === D.fans ? 1.5 : 1]; }));
  function fans(dt, me) {
    const p = D.toL(me.x, me.y), inT = p[1] > 132 && p[1] < 200 && p[0] > -4 && p[0] < 50, list = fansAt.get(inT ? (D.tower.plan[Math.max(0, Math.round((me.z || 0) / FH))] || { fans: null }).fans : p[0] > -60 && p[0] < 40 && p[1] > -25 && p[1] < 145 ? D.fans : null);
    fm.visible = !!list; if (!list) return; spin += dt * (C.reduceMotion ? 1.5 : 11); fm.count = list.length;
    list.forEach((f, i) => { pos.set(f[0], f[2], f[1]); Q.setFromAxisAngle(UP, spin + i * 1.3); scl.set(1, f[3], 1); fm.setMatrixAt(i, M4.compose(pos, Q, scl)); }); fm.instanceMatrix.needsUpdate = true;
  }

  /* ---- people who stay in one place */
  const pick = (a, i) => a[i % a.length], posts = D.posts.map((p, i) => ({ p, i, g: null, m: null, live: false, x: p.x, y: p.y, zb: p.z, a: p.a, t: i * 1.7 }));
  let mobs = null;
  function person(o) {
    const r = o.p.role, skin = pick(SKIN, o.i * 3 + 1);
    if (r === "guard") return makeHuman({ top: "#7f95ad", legs: "#1f2838", skin, sleeves: true, shoes: "#15161a", cap: "#1f2838" });
    if (r === "canteen") return makeHuman({ top: "#ece8de", legs: "#3a3a3d", skin, kurta: true, sleeves: o.i % 2 === 0, cap: "#f4f2ec" });
    if (r === "faculty") { const w = o.i % 2; return makeHuman({ role: "faculty", top: pick(["#dfe5ee", "#7a3b52", "#c9d6c4", "#3f5f7d"], o.i), legs: w ? "#e8e2d4" : "#2b2f3a", skin, kurta: !!w, long: !!w, sleeves: true, shoes: "#231f1c" }); }
    return makePed(true);
  }
  function people(dt, me) {
    for (const o of posts) {
      const p = o.p, d = Math.hypot(o.x - me.x, o.y - me.y), on = o.st ? d < 230 : d < (low ? 35 : 60) && (p.z || D.inTower(p.x, p.y) ? Math.abs(p.z - (me.z || 0)) < 1.8 : true);
      if (!on) { if (o.g) o.g.visible = false; o.live = false; if (o.st) mobs.calm(Object.assign(o, o.home || {})); continue; } o.live = true;
      if (!o.g) { o.g = o.m = person(o); o.g.position.set(p.x, 0.06 + p.z, p.y); scene.add(o.g); }
      if (mobs && mobs.step(o, dt)) continue; o.x = p.x; o.y = p.y; o.zb = p.z; o.g.position.set(p.x, 0.06 + p.z, p.y);
      lod(o.g, d); o.t += dt; const wary = (p.role === "guard" || p.role === "canteen") && d < 4.5, want = wary ? Math.atan2(me.y - p.y, me.x - p.x) : p.a; o.a += Math.atan2(Math.sin(want - o.a), Math.cos(want - o.a)) * Math.min(1, dt * 3);
      o.g.rotation.y = -o.a; animHuman(o.g, 0, 0, p.g === 6 && (o.t * 0.11 + o.i * 0.37) % 1 > 0.45 ? 6 : 0, o.t, dt);       // they take turns to speak
    }
  }
  D.benches.forEach((b, i) => { if (low && i > 2) return; for (const v of i % 3 === 2 ? [0.1] : [-0.4, 0.42]) { const m = sitter("sit", (i * 2 + (v > 0 ? 1 : 4)) % 6, false, "sit"); m.position.set(b[0] - Math.sin(b[2]) * v, 0.5, b[1] + Math.cos(b[2]) * v); m.rotation.y = -b[2]; scene.add(m); } });

  /* ---- rain: streaks that fall around the camera, kept out of the rooms */
  const N = low ? 900 : 2600, rp = new Float32Array(N * 6), rs = new Float32Array(N * 2); for (let i = 0; i < N; i++) { const x = Math.random() * 36, y = Math.random() * 18, z = Math.random() * 36; rp.set([x, y, z, x, y, z], i * 6); rs[i * 2 + 1] = 1; }
  const rg = new THREE.BufferGeometry(); rg.setAttribute("position", new THREE.BufferAttribute(rp, 3)); rg.setAttribute("tip", new THREE.BufferAttribute(rs, 1));
  const ru = { cam: { value: new THREE.Vector3() }, t: { value: 0 }, col: { value: new THREE.Color("#c9d5e2") } };
  const rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ uniforms: ru, transparent: true, depthWrite: false, fog: false,
    vertexShader: "uniform vec3 cam; uniform float t; attribute float tip; varying float a; void main(){ vec3 p = position; p.y -= t * 13.0; p.x += t * 1.3; p = cam + mod(p - cam, vec3(36.0, 18.0, 36.0)) - vec3(18.0, 8.0, 18.0); p += tip * vec3(-0.05, 0.5, 0.0); a = 0.42 * (1.0 - tip * 0.75) * smoothstep(0.4, 1.6, distance(p, cam)); if (p.y < 0.0) a = 0.0; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }",
    fragmentShader: "uniform vec3 col; varying float a; void main(){ gl_FragColor = vec4(col, a); \n#include <colorspace_fragment>\n }" }));
  rain.frustumCulled = false; rain.visible = false; rain.renderOrder = 5; scene.add(rain);
  const covered = (x, y, z) => D.indoors(x, y) && z < (D.inTower(x, y) ? D.tower.top : D.H);

  return {
    covered, posts, join(m) { mobs = m; for (const o of posts) m.enlist(o, { guard: "guard", canteen: "cook", faculty: "teacher" }[o.p.role] || "student", true); },
    update(dt, me, cam, wet, night) {
      const near = me.x > 200 && me.x < 800 && me.y > 10480 && me.y < 10830; dm.visible = near; if (near) { doors(me); fans(dt, me); } else fm.visible = false;
      people(dt, me);
      rain.visible = wet && !covered(cam.x, cam.z, cam.y); if (rain.visible) { ru.cam.value.copy(cam); ru.t.value = (ru.t.value + dt) % 360; ru.col.value.set(night ? "#5d6a80" : "#c9d5e2"); }
    }
  };
}
