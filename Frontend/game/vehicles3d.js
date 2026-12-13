/* Haldwani Drive: 3D models of everything you can drive, and the people who sit on them.
   Vehicles face +x and +z is their right-hand side. make(kind, colour, { mine }) returns a group whose userData tells game3d.js how to animate it:
   body (tilts), wheels (spin), front (steer), r (wheel radius), lean (two-wheelers), tail (brake light), rotor + tailRotor, rider, pillion, crank (bicycle). */
import * as THREE from "three";
import { makeWheelGeo, split } from "./car3d.js";

export function makeVehicles(k) {
  const { low, mat, plainMat, paintJoin, fuse, box, wheel, blob, part, makeCar, makeHuman, SKIN } = k;
  const SEG = low ? 8 : 14, V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]), UP = new THREE.Vector3(0, 1, 0);
  const BLACK = "#1b1c1f", STEEL = "#b4b8be", DARK = "#33363b", SEAT = "#26231f";

  /* ---- small pieces */
  // a block; anything thicker than a panel gets rounded edges
  const slab = (sx, sy, sz, x, y, z) => {
    if (low || Math.min(sx, sy, sz) < 0.09) return new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
    const b = Math.min(0.03, Math.min(sx, sy, sz) * 0.22), s = new THREE.Shape(), a = sx / 2 - b, h = sy / 2 - b; s.moveTo(-a, -h); s.lineTo(a, -h); s.lineTo(a, h); s.lineTo(-a, h); s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: sz - b * 2, bevelSize: b, bevelThickness: b, bevelSegments: 2 }).translate(x, y, z - sz / 2 + b);
  };
  // a flat-fronted cab bent into a gentle curve, seen from above
  const bow = (g, x0, x1, hw, amt) => {
    if (low) return g; const q = split(g, 0.42), p = q.attributes.position;
    for (let i = 0; i < p.count; i++) { const t = Math.max(0, Math.min(1, (p.getX(i) - x0) / (x1 - x0))), e = Math.min(1.1, Math.abs(p.getZ(i)) / hw); p.setX(i, p.getX(i) - amt * e * e * e * t); }
    q.computeVertexNormals(); return q;
  };
  // rounded lamp glass, sized like a slab but lying across the vehicle
  const lampShape = (sx, sy, sz, x, y, z) => {
    if (Math.abs(sy - sz) < 0.01) return new THREE.CylinderGeometry(sy / 2, sy / 2, sx, 28).rotateZ(Math.PI / 2).translate(x, y, z);
    const s = new THREE.Shape(), a = sz / 2, h = sy / 2, r = Math.min(a, h) * 0.55; s.moveTo(-a + r, -h); s.lineTo(a - r, -h); s.quadraticCurveTo(a, -h, a, -h + r); s.lineTo(a, h - r); s.quadraticCurveTo(a, h, a - r, h); s.lineTo(-a + r, h); s.quadraticCurveTo(-a, h, -a, h - r); s.lineTo(-a, -h + r); s.quadraticCurveTo(-a, -h, -a + r, -h);
    return new THREE.ExtrudeGeometry(s, { depth: sx, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -sx / 2).rotateY(Math.PI / 2).translate(x, y, z);
  };
  function rod(a, b, r, r2) {                       // a round bar from a to b
    const p = V3(a), d = V3(b).sub(p), L = d.length();
    return new THREE.CylinderGeometry(r2 === undefined ? r : r2, r, L, low ? 6 : 10).translate(0, L / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())).translate(p.x, p.y, p.z);
  }
  const egg = (sx, sy, sz, x, y, z) => new THREE.SphereGeometry(1, SEG + 2, SEG).scale(sx, sy, sz).translate(x, y, z);
  // a side profile (x, y points) given a width: bodywork with softened edges
  function side(pts, w, bev, z) {
    const s = new THREE.Shape(); pts.forEach((p, i) => (p.length === 4 ? s.quadraticCurveTo(...p) : i ? s.lineTo(...p) : s.moveTo(...p))); s.closePath();
    const b = bev === undefined ? Math.min(0.05, w * 0.3) : bev;
    return new THREE.ExtrudeGeometry(s, { depth: w - b * 2, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * 0.7, bevelOffset: -b * 0.7, bevelSegments: low ? 1 : 3, curveSegments: 8 }).translate(0, 0, (z || 0) - (w - b * 2) / 2);
  }
  const both = (f) => [f(-1), f(1)];
  const cache = new Map();
  const once = (key, f) => { let g = cache.get(key); if (!g) cache.set(key, (g = f())); return g; };
  const add = (p, g, m, shadow) => { const q = new THREE.Mesh(g, m); q.castShadow = shadow !== false; p.add(q); return q; };
  const group = (p, x, y, z) => { const g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); p.add(g); return g; };

  // spoked or alloy wheel for two-wheelers, sized in metres
  function thinWheel(parent, kind, r, tyre, x) {
    const g = once("w" + kind + r, () => {
      const l = [[new THREE.TorusGeometry(r - tyre, tyre, low ? 6 : 10, low ? 18 : 30), BLACK], [new THREE.TorusGeometry(r - tyre * 2.1, tyre * 0.35, 5, low ? 18 : 30), STEEL], [new THREE.CylinderGeometry(0.035, 0.035, 0.12, 8).rotateX(Math.PI / 2), STEEL]];
      const n = kind === "spoke" ? 14 : 5, t = kind === "spoke" ? 0.0035 : 0.018;
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, z = kind === "spoke" ? (i % 2 ? 0.04 : -0.04) : 0; l.push([rod([0, 0, z], [Math.cos(a) * (r - tyre * 1.8), Math.sin(a) * (r - tyre * 1.8), 0], t), kind === "spoke" ? STEEL : DARK]); }
      if (kind !== "spoke") l.push([new THREE.CylinderGeometry(r * 0.48, r * 0.48, 0.02, 16).rotateX(Math.PI / 2).translate(0, 0, 0.07), STEEL]);     // brake disc
      return paintJoin(l);
    });
    const p = group(parent, x, r, 0); p.userData.spin = add(p, g, plainMat); return p;
  }

  /* ---- people sitting down: a normal figure with the joints bent, so it matches everyone who walks */
  const POSE = {         // lean forward, thigh, knee, shoulder, elbow, arms out
    bike: [0.3, 1.5, -1.75, 0.86, 0.08, 0.14], scooter: [0.22, 1.42, -1.25, 0.93, 0.08, 0.08], cycle: [0.5, 1.25, -1.2, 0.08, 0.66, 0.02],
    sit: [-0.02, 1.5, -1.4, 0.85, 0.6, 0.0], back: [0.06, 1.35, -1.6, 0.45, 0.9, 0.0]
  };
  function bend(h, pose) {                          // returns a group whose origin is the seat
    const [lean, hip, knee, sh, el, out] = POSE[pose], L = h.userData.limbs, g = new THREE.Group();
    g.add(h); h.position.y = -0.88; h.userData.body.rotation.z = 0; g.rotation.z = -lean;
    L[0].rotation.z = L[2].rotation.z = hip + lean; L[1].rotation.z = L[3].rotation.z = knee; L[4].rotation.z = L[6].rotation.z = sh + lean; L[5].rotation.z = L[7].rotation.z = el;
    L[4].rotation.x = out; L[6].rotation.x = -out; L[0].rotation.x = 0.12; L[2].rotation.x = -0.12;
    return g;
  }
  const OUTFIT = [["#b5483c", "#2b2f3a"], ["#2c5d9e", "#4a4a4d"], ["#e9e6dd", "#2a4060"], ["#3c7a5a", "#5d4c3f"], ["#d0a045", "#2b2f3a"], ["#6a4a8f", "#e8e2d4"]];
  function sitter(pose, look, helmet, clip) {
    if (k.crowd) { const mine = look === "me", n = mine ? 0 : look, h = k.crowd.human({ me: mine, long: !mine && n % 3 === 1 && !helmet, helmet: helmet || null, bag: mine ? "#1f2a38" : null }), g = bend(h, pose); k.crowd.seated(h, clip || "sit", clip ? 0 : 1); return g; }             // everyone in one mesh: traffic is full of riders
    const g = once("p" + pose + look + helmet, () => {
      const o = OUTFIT[look % OUTFIT.length], mine = look === "me", h = makeHuman(mine ? { top: "#7B2230", legs: "#2c3e5c", skin: "#a8714a", shoes: "#e4e2dc", bag: "#1f2a38", sleeves: true } : { top: o[0], legs: o[1], skin: SKIN[look % SKIN.length], sleeves: look % 2 === 0 });
      const r = bend(h, pose); r.updateMatrixWorld(true);
      const p = [], n = [], c = [], v = new THREE.Vector3(), nm = new THREE.Matrix3();
      r.traverse((m) => {
        if (!m.isMesh || m.material !== plainMat) return; nm.getNormalMatrix(m.matrixWorld); const a = m.geometry.attributes;
        for (let i = 0; i < a.position.count; i++) { v.fromBufferAttribute(a.position, i).applyMatrix4(m.matrixWorld); p.push(v.x, v.y, v.z); v.fromBufferAttribute(a.normal, i).applyMatrix3(nm).normalize(); n.push(v.x, v.y, v.z); c.push(a.color.getX(i), a.color.getY(i), a.color.getZ(i)); }
      });
      if (helmet) {                                  // helmet and dark visor around the head
        const q = new THREE.Vector3(0.02, 0.8, 0).applyEuler(r.rotation), hg = paintJoin([[egg(0.165, 0.172, 0.15, q.x, q.y + 0.02, 0), helmet], [egg(0.125, 0.055, 0.13, q.x + 0.048, q.y + 0.02, 0), "#14181d"]]).attributes;
        p.push(...hg.position.array); n.push(...hg.normal.array); c.push(...hg.color.array);
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
      return geo;
    });
    const m = new THREE.Mesh(g, plainMat); m.castShadow = true; return m;
  }
  function seat(root, body, pose, x, y, z, o, helmet, back) {
    const r = root.userData.rider = sitter(pose, o.look, helmet); r.position.set(x, y, z); r.visible = !!o.ridden; body.add(r);
    if (back) { const p = root.userData.pillion = sitter("back", 2, false); p.position.set(back[0], back[1], back[2]); p.visible = false; body.add(p); }
  }
  const shoe = (u, kind) => { if (!low) for (const w of u.wheels) w.userData.spin.geometry = once("wh" + kind, () => makeWheelGeo(paintJoin, kind)); };        // steel wheels instead of alloys
  const wiper = (x, y, z, dx, dy, dz) => [[rod([x, y, z], [x + dx * 0.5, y + dy * 0.5, z + dz * 0.5], 0.012), BLACK], [rod([x + dx * 0.3, y + dy * 0.3, z + dz * 0.1], [x + dx, y + dy, z + dz], 0.009), BLACK]];
  const lights = (root, body, o, head, tail) => {
    if (low) add(body, once("hl" + head, () => paintJoin(head.map((a) => [slab(...a), "#ffffff"]))), mat("#fffbe8", "glow"), false);
    else {                                          // chrome ring, silver bowl, a small bright bulb and a glass dome
      add(body, once("hb" + head, () => paintJoin([...head.flatMap((a) => [[lampShape(a[0], a[1] * 1.2, a[2] * (a[1] === a[2] ? 1.2 : 1.12), a[3], a[4], a[5]), "#8d9299"], [lampShape(a[0] * 1.15, a[1], a[2], a[3], a[4], a[5]), "#dfe3e6"]]), ...tail.map((a) => [lampShape(a[0] * 0.9, a[1] * 1.15, a[2] * 1.15, a[3], a[4], a[5]), BLACK])])), plainMat, false);
      add(body, once("hl" + head, () => paintJoin(head.map((a) => [lampShape(a[0] * 1.4, a[1] * 0.42, Math.min(a[2], a[1]) * 0.42, a[3], a[4], a[5]), "#ffffff"]))), mat("#fffbe8", "glow"), false);
      add(body, once("hg" + head, () => paintJoin(head.map((a) => [egg(a[0] * 1.15, a[1] * 0.5, a[2] * 0.5, a[3], a[4], a[5]), "#59636d"]))), k.lens(), false);
    }
    root.userData.tail = o.mine ? new THREE.MeshBasicMaterial({ color: "#7a1010" }) : mat("#8a1515", "glow");
    add(body, once("tl" + tail, () => paintJoin(tail.map((a) => [(low ? slab : lampShape)(...a), "#ffffff"]))), root.userData.tail, false);
  };
  function start(r) { const root = new THREE.Group(), body = group(root); root.userData = { body, wheels: [], front: [], r }; return [root, body, root.userData]; }

  /* ---- two wheels: everything sits in `body`, which leans into corners about the ground */
  function bike(col, o) {
    const [root, body, u] = start(0.31); u.lean = 0.55; u.steer = 0.16;
    add(body, once("bike", () => paintJoin([
      [rod([0.42, 0.92, 0], [0.12, 0.42, 0], 0.03), DARK], [rod([0.42, 0.9, 0], [-0.35, 0.72, 0], 0.028), DARK], [rod([0.12, 0.42, 0], [-0.3, 0.42, 0], 0.03), DARK], [rod([-0.3, 0.42, 0], [-0.4, 0.74, 0], 0.028), DARK],
      ...both((z) => [rod([-0.28, 0.4, z * 0.09], [-0.7, 0.31, z * 0.09], 0.022), DARK]), ...both((z) => [rod([-0.62, 0.36, z * 0.11], [-0.46, 0.76, z * 0.11], 0.022), STEEL]),        // swing arm and rear springs
      [egg(0.21, 0.17, 0.14, 0.0, 0.47, 0), "#4a4d52"], [rod([0.08, 0.5, 0], [0.16, 0.74, 0], 0.085), "#8d9197"], ...[0, 1, 2, 3].map((i) => [slab(0.2, 0.012, 0.21, 0.1 + i * 0.02, 0.56 + i * 0.045, 0), "#a7abb1"]),       // engine with cooling fins
      [rod([0.2, 0.62, 0.06], [0.22, 0.36, 0.12], 0.024), STEEL], [rod([0.22, 0.36, 0.12], [-0.2, 0.33, 0.14], 0.026), STEEL], [rod([-0.18, 0.33, 0.14], [-0.78, 0.43, 0.16], 0.042, 0.05), STEEL],                        // exhaust
      [side([[-0.02, 0.8], [-0.36, 0.8], [-0.4, 0.83], [-0.78, 0.9], [-0.8, 0.84], [-0.4, 0.75], [0.0, 0.74]], 0.25), SEAT], [slab(0.1, 0.1, 0.02, -0.83, 0.62, 0), "#e9e6dd"], ...both((z) => [rod([-0.04, 0.34, z * 0.1], [-0.04, 0.34, z * 0.25], 0.016), BLACK]),
      [side([[-0.4, 0.62], [-0.68, 0.67, -0.9, 0.6], [-0.98, 0.5], [-0.97, 0.55, -0.88, 0.68], [-0.66, 0.75, -0.4, 0.68]], 0.13, 0.01), BLACK]
    ])), plainMat);
    add(body, once("bikep", () => fuse([side([[0.42, 0.96], [0.36, 1.05, 0.2, 1.04], [0.02, 1.0, -0.06, 0.84], [-0.04, 0.79], [0.36, 0.84]], 0.28, 0.07), ...both((z) => side([[-0.08, 0.74], [-0.4, 0.74], [-0.34, 0.55], [-0.14, 0.55]], 0.04, 0.012, z * 0.11))])), mat(col, "paint"));
    const f = group(body, 0.42, 0, 0);               // fork, handlebar, lamp and front wheel turn together
    add(f, once("bikef", () => paintJoin([...both((z) => [rod([0.27, 0.31, z * 0.085], [0.0, 1.0, z * 0.085], 0.022), STEEL]), [rod([-0.04, 1.04, -0.36], [-0.04, 1.04, 0.36], 0.015), BLACK], ...both((z) => [rod([-0.04, 1.04, z * 0.25], [-0.04, 1.04, z * 0.38], 0.024), BLACK]),
      ...both((z) => [rod([-0.03, 1.04, z * 0.26], [0.0, 1.17, z * 0.33], 0.007), BLACK]), ...both((z) => [egg(0.015, 0.045, 0.06, 0, 1.2, z * 0.34), BLACK]), [egg(0.1, 0.1, 0.1, 0.1, 0.92, 0), BLACK], [egg(0.05, 0.05, 0.06, 0.02, 1.07, 0), DARK]])), plainMat);
    add(f, once("bikem", () => fuse([side([[0.02, 0.6], [0.1, 0.68, 0.27, 0.67], [0.5, 0.64, 0.58, 0.44], [0.5, 0.6, 0.27, 0.64], [0.12, 0.64, 0.04, 0.56]], 0.11, 0.01)])), mat(col, "paint"));
    lights(root, body, o, [[0.03, 0.12, 0.12, 0.61, 0.92, 0]], [[0.04, 0.06, 0.12, -0.8, 0.82, 0]]);
    u.front = [f]; u.wheels = [thinWheel(f, "alloy", 0.31, 0.055, 0.27), thinWheel(body, "alloy", 0.31, 0.062, -0.69)];
    seat(root, body, "bike", -0.22, 0.86, 0, o, o.look === "me" ? "#22262c" : ["#22262c", "#b23a3a", "#e9e6dd"][(o.look || 0) % 3], [-0.58, 0.93, 0]);
    blob(root, 2.3, 0.9); return root;
  }
  function scooter(col, o) {
    const [root, body, u] = start(0.23); u.lean = 0.45; u.steer = 0.2;
    add(body, once("scp", () => fuse([
      side([[-0.12, 0.3], [-0.2, 0.62, -0.26, 0.68], [-0.62, 0.74], [-0.88, 0.7], [-0.9, 0.5], [-0.8, 0.46, -0.76, 0.4], [-0.6, 0.52, -0.42, 0.38], [-0.4, 0.28]], 0.36, 0.09),             // rear body over the wheel
      side([[0.3, 0.26], [0.36, 0.5, 0.28, 0.86], [0.34, 0.9], [0.44, 0.84, 0.46, 0.5], [0.42, 0.28]], 0.36, 0.05)])), mat(col, "paint"));                                                  // leg shield
    add(body, once("sc", () => paintJoin([[side([[-0.2, 0.7], [-0.3, 0.76], [-0.5, 0.78], [-0.86, 0.82], [-0.88, 0.76], [-0.5, 0.71]], 0.27, 0.04), SEAT], [slab(0.62, 0.05, 0.32, 0.05, 0.27, 0), "#4b4d50"], [slab(0.5, 0.012, 0.26, 0.06, 0.3, 0), BLACK],
      [egg(0.16, 0.1, 0.07, -0.5, 0.26, -0.1), "#54575c"], [rod([-0.4, 0.24, 0.12], [-0.85, 0.34, 0.15], 0.04, 0.045), DARK], [slab(0.02, 0.12, 0.18, -0.93, 0.5, 0), "#e9e6dd"], [rod([-0.86, 0.84, -0.13], [-0.86, 0.84, 0.13], 0.014), STEEL], ...both((z) => [rod([-0.6, 0.8, z * 0.14], [-0.87, 0.84, z * 0.13], 0.012), STEEL])])), plainMat);
    const f = group(body, 0.42, 0, 0);
    add(f, once("scf", () => paintJoin([[rod([0.18, 0.23, 0.05], [-0.08, 0.95, 0], 0.025), DARK], [rod([-0.1, 1.0, -0.33], [-0.1, 1.0, 0.33], 0.016), BLACK], ...both((z) => [rod([-0.1, 1.0, z * 0.23], [-0.1, 1.0, z * 0.35], 0.023), BLACK]), ...both((z) => [rod([-0.09, 1.0, z * 0.2], [-0.07, 1.18, z * 0.28], 0.007), BLACK]), ...both((z) => [egg(0.014, 0.05, 0.055, -0.07, 1.22, z * 0.28), BLACK])])), plainMat);
    add(f, once("scm", () => fuse([side([[-0.03, 0.96], [-0.02, 1.06, -0.08, 1.07], [-0.16, 1.06], [-0.15, 0.95]], 0.24, 0.04), side([[-0.04, 0.4], [0.06, 0.52, 0.2, 0.5], [0.38, 0.47, 0.42, 0.34], [0.34, 0.45, 0.18, 0.45], [0.06, 0.46, 0.0, 0.34]], 0.13, 0.02)])), mat(col, "paint"));
    lights(root, body, o, [[0.03, 0.07, 0.13, 0.42, 1.01, 0]], [[0.03, 0.07, 0.2, -0.91, 0.62, 0]]);
    u.front = [f]; u.wheels = [thinWheel(f, "alloy", 0.23, 0.05, 0.18), thinWheel(body, "alloy", 0.23, 0.052, -0.6)];
    seat(root, body, "scooter", -0.29, 0.8, 0, o, (o.look || 0) % 3 === 1 ? false : "#e9e6dd", [-0.7, 0.84, 0]);
    blob(root, 2, 0.85); return root;
  }
  function cycle(col, o) {
    const [root, body, u] = start(0.34); u.lean = 0.4; u.steer = 0.2; const R = 0.34;
    add(body, once("cy" + col, () => paintJoin([[rod([0.36, 0.84, 0], [-0.16, 0.8, 0], 0.016), col], [rod([0.37, 0.76, 0], [-0.06, 0.3, 0], 0.018), col], [rod([-0.06, 0.3, 0], [-0.19, 0.92, 0], 0.016), col], ...both((z) => [rod([-0.06, 0.3, z * 0.03], [-0.53, R, z * 0.06], 0.011), col]), ...both((z) => [rod([-0.16, 0.79, z * 0.02], [-0.53, R, z * 0.06], 0.01), col]),
      [egg(0.14, 0.035, 0.075, -0.22, 0.95, 0), SEAT], [rod([0.38, 0.7, 0], [0.355, 0.94, 0], 0.02), col], [new THREE.TorusGeometry(R + 0.03, 0.02, 4, 16, 2.2).scale(1, 1, 1.6).rotateZ(0.75).translate(-0.53, R, 0), BLACK],
      ...both((z) => [rod([-0.4, 0.74, z * 0.07], [-0.74, 0.74, z * 0.07], 0.008), STEEL]), [slab(0.36, 0.012, 0.13, -0.57, 0.75, 0), DARK], [slab(0.46, 0.05, 0.015, -0.29, 0.35, 0.07), BLACK]])), plainMat);
    const f = group(body, 0.38, 0, 0);
    add(f, once("cyf" + col, () => paintJoin([...both((z) => [rod([0.16, R, z * 0.05], [0.0, 0.7, z * 0.04], 0.012), col]), [rod([-0.02, 0.9, 0], [-0.03, 1.02, 0], 0.013), STEEL], [rod([-0.03, 1.02, -0.22], [-0.03, 1.02, 0.22], 0.012), STEEL], ...both((z) => [rod([-0.03, 1.02, z * 0.2], [-0.15, 1.02, z * 0.27], 0.018), BLACK]),
      [new THREE.TorusGeometry(R + 0.03, 0.02, 4, 14, 1.7).scale(1, 1, 1.6).rotateZ(0.9).translate(0.16, R, 0), BLACK], [egg(0.028, 0.028, 0.028, -0.02, 1.05, 0.08), STEEL]])), plainMat);
    const cr = u.crank = group(body, -0.06, 0.3, 0);
    add(cr, once("cyc", () => paintJoin([[new THREE.TorusGeometry(0.09, 0.008, 5, 18).translate(0, 0, 0.06), STEEL], [rod([0, 0, 0.08], [0.165, 0, 0.08], 0.011), STEEL], [rod([0, 0, -0.08], [-0.165, 0, -0.08], 0.011), STEEL], [slab(0.09, 0.022, 0.09, 0.165, 0, 0.14), BLACK], [slab(0.09, 0.022, 0.09, -0.165, 0, -0.14), BLACK]])), plainMat);
    root.userData.tail = null;
    u.front = [f]; u.wheels = [thinWheel(f, "spoke", R, 0.02, 0.16), thinWheel(body, "spoke", R, 0.02, -0.53)];
    // the cyclist's legs really pedal, so this rider keeps their joints
    const out = OUTFIT[(o.look || 0) % OUTFIT.length] || OUTFIT[0], h = makeHuman(o.look === "me" ? { me: true, top: "#7B2230", legs: "#2c3e5c", skin: "#a8714a", shoes: "#e4e2dc", bag: "#1f2a38", sleeves: true } : { top: out[0], legs: out[1], skin: SKIN[(o.look || 0) % SKIN.length] });
    h.children.filter((m) => m.isMesh).forEach((m) => h.remove(m));       // no ground shadow under a floating figure
    const r = u.rider = bend(h, "cycle"); r.position.set(-0.24, 1.02, 0); r.visible = !!o.ridden; body.add(r); u.legs = h.userData.limbs; if (k.crowd) k.crowd.seated(h, "sit", 1);
    const p = u.pillion = sitter("back", 2, false); p.position.set(-0.62, 0.84, 0); p.visible = false; body.add(p);
    blob(root, 2, 0.6); return root;
  }
  // put the cyclist's feet on the pedals at crank angle a
  function pedal(u, a) {
    u.crank.rotation.z = -a;
    [0, 2].forEach((i, s) => {                       // left leg on the far side of the crank
      const q = -a + (s ? 0 : Math.PI), fx = -0.06 + Math.cos(q) * 0.165 + 0.24 - 0.04, fy = 0.3 + Math.sin(q) * 0.165 - 1.09 + 0.1;       // ankle relative to the hip
      const A = 0.45, B = 0.46, d = Math.min(A + B - 0.01, Math.hypot(fx, fy)), k = Math.acos((A * A + B * B - d * d) / (2 * A * B)), h = Math.acos((A * A + d * d - B * B) / (2 * A * d));
      u.legs[i].rotation.z = Math.atan2(fx, -fy) + h + POSE.cycle[0]; u.legs[i + 1].rotation.z = k - Math.PI;
    });
  }

  /* ---- four wheels */
  function sport(col, o) {
    const root = makeCar(col, 4.4, 1.96, o.mine), u = root.userData; u.body.scale.set(1, 0.86, 1);
    add(u.body, once("spoiler", () => paintJoin([[side([[-1.8, 1.24], [-2.2, 1.3], [-2.2, 1.27], [-1.8, 1.21]], 1.7, 0.01), BLACK], ...both((z) => [slab(0.12, 0.24, 0.03, -1.98, 1.1, z * 0.6), BLACK]), [slab(1.4, 0.008, 0.2, 1.3, 0.985, 0.22), BLACK], [slab(0.12, 0.05, 1.86, 2.2, 0.3, 0), BLACK]])), plainMat);
    return root;
  }
  function jeep(col, o) {
    const [root, body, u] = start(0.4), w = 1.72;
    add(body, once("jeepp", () => fuse([
      side([[-1.85, 0.5], [-1.85, 1.08], [0.55, 1.08], [0.62, 1.1], [1.72, 1.04], [1.8, 0.98], [1.8, 0.56], [1.66, 0.56], [1.55, 0.92, 1.18, 0.92], [0.82, 0.92, 0.72, 0.5], [-0.72, 0.5], [-0.82, 0.92, -1.18, 0.92], [-1.54, 0.92, -1.62, 0.5]], w, 0.05),
      side([[-1.8, 1.72], [-1.78, 1.82], [0.3, 1.82], [0.36, 1.74], [0.3, 1.7]], w * 0.96, 0.03), ...both((z) => side([[0.36, 1.74], [0.66, 1.08], [0.56, 1.08], [0.26, 1.74]], 0.07, 0.01, z * w * 0.45)), ...[-1.78, -0.62].flatMap((x) => both((z) => slab(0.09, 0.7, 0.06, x, 1.42, z * w * 0.45)))])), mat(col, "paint"));
    if (!low) add(body, once("jeepx", () => paintJoin([
      ...both((z) => [rod([0.75, 1.1, z * 0.62], [1.66, 1.055, z * 0.58], 0.012), DARK]), [slab(0.03, 0.02, 1.34, 0.72, 1.105, 0), DARK], ...both((z) => [slab(0.09, 0.03, 0.04, 1.5, 1.07, z * 0.7), BLACK]),                    // bonnet edges and catches
      ...wiper(0.67, 1.1, -0.5, -0.16, 0.36, 0.34), ...wiper(0.67, 1.1, 0.2, -0.16, 0.36, 0.34),
      ...[0.5, -0.42, -1.1].flatMap((x) => both((z) => [slab(0.01, 0.5, 0.01, x, 0.82, z * (w / 2 + 0.001)), "#0c0d0f"])), ...[0.12, -0.8].flatMap((x) => both((z) => [slab(0.16, 0.035, 0.04, x - 0.36, 0.95, z * (w / 2 + 0.015)), BLACK])),
      ...both((z) => [rod([-1.7, 1.86, z * 0.72], [0.22, 1.86, z * 0.72], 0.02), BLACK]), ...[-1.5, -0.7, 0.1].flatMap((x) => [[rod([x, 1.86, -0.72], [x, 1.86, 0.72], 0.016), BLACK]]),                                        // roof rack
      ...both((z) => [lampShape(0.04, 0.07, 0.07, 1.805, 0.66, z * 0.66), "#e08a1c"]), [rod([2.02, 0.74, -0.42], [2.02, 0.74, 0.42], 0.026), BLACK], ...both((z) => [rod([2.02, 0.74, z * 0.42], [1.94, 0.6, z * 0.5], 0.026), BLACK]),
      ...both((z) => [lampShape(0.05, 0.11, 0.11, 2.0, 0.6, z * 0.5), "#d9dde0"]), [slab(0.02, 0.36, 1.46, 1.795, 0.82, 0), "#24262a"]])), plainMat);
    add(body, once("jeepg", () => fuse([side([[-1.74, 1.08], [-1.74, 1.72], [0.3, 1.72], [0.59, 1.08]], w * 0.88, 0.01)])), mat("#141c26", "glass"), false);
    add(body, once("jeep", () => paintJoin([...[1.18, -1.18].flatMap((x) => both((z) => [side([[x - 0.56, 0.62], [x - 0.5, 0.98], [x + 0.5, 0.98], [x + 0.56, 0.62], [x + 0.46, 0.64], [x + 0.42, 0.9], [x - 0.42, 0.9], [x - 0.46, 0.64]], 0.22, 0.02, z * (w / 2 + 0.05)), BLACK])),
      [slab(0.16, 0.2, 1.66, 1.92, 0.58, 0), BLACK], [slab(0.12, 0.18, 1.6, -1.9, 0.56, 0), BLACK], ...both((z) => [slab(1.3, 0.06, 0.16, 0, 0.42, z * (w / 2 + 0.04)), BLACK]), ...[-3, -2, -1, 0, 1, 2, 3].map((i) => [slab(0.03, 0.26, 0.05, 1.81, 0.82, i * 0.11), BLACK]),
      [new THREE.CylinderGeometry(0.39, 0.39, 0.22, 20).rotateZ(Math.PI / 2).translate(-2.0, 1.12, 0.2), BLACK], [new THREE.CylinderGeometry(0.2, 0.2, 0.235, 16).rotateZ(Math.PI / 2).translate(-2.0, 1.12, 0.2), "#9ea2a8"], ...both((z) => [slab(0.1, 0.16, 0.16, 0.5, 1.18, z * (w / 2 + 0.1)), BLACK]), [slab(0.02, 0.1, 0.44, 2.005, 0.6, 0), "#f1f1ec"], [slab(0.01, 0.12, 1.5, 0.6, 1.0, 0), BLACK]])), plainMat);
    lights(root, body, o, both((z) => [0.05, 0.19, 0.19, 1.8, 0.84, z * 0.6]), both((z) => [0.04, 0.2, 0.1, -1.87, 0.92, z * 0.76]));
    u.wheels = [wheel(root, 0.4, 0.27, 1.18, -0.82), wheel(root, 0.4, 0.27, 1.18, 0.82), wheel(root, 0.4, 0.27, -1.18, -0.82), wheel(root, 0.4, 0.27, -1.18, 0.82)]; u.front = u.wheels.slice(0, 2); shoe(u, "steel");
    blob(root, 4.8, 3); return root;
  }
  function rick(col, o) {                            // e-rickshaw
    const [root, body, u] = start(0.27);
    add(body, once("rickp", () => fuse([side([[-1.3, 0.42], [-1.36, 1.0], [-1.28, 1.04], [-0.95, 0.72], [0.35, 0.5], [0.35, 0.42]], 1.22, 0.04), side([[0.86, 0.5], [1.0, 1.16], [1.12, 1.2], [1.3, 1.05, 1.36, 0.6], [1.3, 0.42], [0.9, 0.42]], 1.04, 0.08)])), mat(col, "paint"));
    add(body, once("rick", () => paintJoin([[slab(2.5, 0.08, 1.16, 0.0, 0.4, 0), DARK], [side([[-1.42, 1.98], [-1.3, 2.1, 0, 2.12], [1.2, 2.1, 1.32, 1.96], [1.28, 1.93], [0, 2.04], [-1.4, 1.93]], 1.36, 0.02), "#e0b93a"], ...[[-1.28, 0.58], [1.1, 0.5], [-0.05, 0.6]].flatMap(([x, z]) => both((s) => [rod([x, 0.45, z * s], [x, 1.98, z * s], 0.018), STEEL])),
      [slab(0.42, 0.12, 1.1, -0.92, 0.82, 0), "#7B2230"], [slab(0.1, 0.5, 1.1, -1.2, 1.12, 0), "#7B2230"], [slab(0.34, 0.12, 0.9, 0.28, 0.82, 0), "#33363b"], [slab(0.3, 0.36, 0.8, 0.28, 0.6, 0), DARK], ...both((z) => [rod([-1.1, 1.1, z * 0.59], [-0.1, 1.1, z * 0.59], 0.014), STEEL]),
      [rod([0.98, 1.0, 0], [0.84, 1.24, 0], 0.016), DARK], [rod([0.82, 1.25, -0.3], [0.82, 1.25, 0.3], 0.016), BLACK], [slab(0.02, 0.1, 0.36, 1.35, 0.5, 0), "#f1f1ec"]])), plainMat);
    if (!low) add(body, once("rickx", () => paintJoin([
      ...both((z) => [rod([1.18, 1.24, z * 0.5], [1.1, 1.88, z * 0.5], 0.016), STEEL]), [rod([1.18, 1.24, -0.5], [1.18, 1.24, 0.5], 0.016), STEEL], ...wiper(1.2, 1.26, 0, -0.05, 0.4, 0.22),
      [side([[0.72, 0.5], [0.78, 0.64, 1.02, 0.65], [1.28, 0.64, 1.34, 0.46], [1.3, 0.45], [1.22, 0.6, 1.02, 0.61], [0.82, 0.6, 0.75, 0.48]], 0.2, 0.02), BLACK], ...both((z) => [lampShape(0.04, 0.06, 0.06, 1.3, 1.02, z * 0.4), "#e08a1c"]),
      ...both((z) => [rod([1.12, 1.4, z * 0.5], [1.2, 1.46, z * 0.68], 0.008), BLACK]), ...both((z) => [egg(0.02, 0.075, 0.05, 1.2, 1.48, z * 0.7), BLACK]), [rod([-1.38, 0.5, -0.5], [-1.38, 0.5, 0.5], 0.02), STEEL], ...[-0.3, 0, 0.3].map((z) => [slab(0.02, 0.03, 0.16, -1.365, 0.9, z), "#e9e6dd"])])), plainMat);
    add(body, once("rickw", () => new THREE.BoxGeometry(0.02, 0.62, 1.0).rotateZ(0.12).translate(1.14, 1.56, 0)), k.clear, false);
    lights(root, body, o, [[0.06, 0.17, 0.17, 1.33, 0.86, 0]], both((z) => [0.04, 0.1, 0.1, -1.36, 0.76, z * 0.48]));
    u.wheels = [wheel(root, 0.27, 0.1, 1.02, 0), wheel(root, 0.27, 0.1, -0.9, -0.56), wheel(root, 0.27, 0.1, -0.9, 0.56)]; u.front = [u.wheels[0]];
    seat(root, body, "sit", 0.24, 0.96, 0, o, false, [-0.9, 0.96, -0.25]);
    blob(root, 3.3, 2); return root;
  }
  function bus(col, o) {                             // state roadways bus: the front is bent slightly, so everything on it is bent with `F`
    const F = (g) => bow(g, 4.4, 5.15, 1.23, 0.2);
    const [root, body, u] = start(0.5), len = 10.4, w = 2.46, wins = [];
    add(body, once("busp", () => fuse([F(side([[-5.2, 0.55], [-5.2, 3.0], [-5.1, 3.12, -4.8, 3.14], [4.6, 3.14], [5.0, 3.12, 5.08, 2.9], [5.2, 1.5], [5.2, 0.5], [4.15, 0.5], [4.15, 1.06, 3.6, 1.08], [3.05, 1.06, 3.05, 0.5], [-2.65, 0.5], [-2.65, 1.06, -3.2, 1.08], [-3.75, 1.06, -3.75, 0.5]], w, 0.08))])), mat(col, "paint"));
    for (let i = 0; i < 8; i++) wins.push(...both((z) => slab(0.98, 0.82, 0.02, -4.4 + i * 1.1, 2.2, z * (w / 2 + 0.004))));
    add(body, once("busg", () => fuse([...wins, F(new THREE.BoxGeometry(0.02, 1.15, 2.2).rotateZ(0.085).translate(5.135, 2.25, 0)), slab(0.02, 0.7, 1.9, -5.21, 2.35, 0)])), mat("#1c2530", "glass"), false);
    add(body, once("bus", () => paintJoin([...both((z) => [slab(9.2, 0.3, 0.012, -0.45, 1.42, z * (w / 2 + 0.006)), "#2c5d9e"]), ...both((z) => [slab(9.2, 0.07, 0.012, -0.45, 1.2, z * (w / 2 + 0.006)), "#c98a2b"]), [F(slab(0.02, 0.28, 2.3, 5.2, 1.42, 0)), "#2c5d9e"], [slab(0.06, 0.24, 1.7, 5.07, 2.98, 0), BLACK], [F(slab(0.12, 0.26, 2.44, 5.22, 0.58, 0)), BLACK], [slab(0.1, 0.2, 2.4, -5.2, 0.6, 0), BLACK],
      [slab(0.95, 1.95, 0.014, 4.45 - 0.0, 1.75, -(w / 2 + 0.008)), "#39434f"], ...both((z) => [slab(5.6, 0.04, 0.05, -0.8, 3.22, z * 0.95), STEEL]), [slab(1.6, 0.16, 1.3, 1.6, 3.2, 0), "#cfccc2"], ...both((z) => [slab(0.08, 0.34, 0.2, 5.2, 2.35, z * 1.4), BLACK]), [slab(0.02, 0.12, 0.5, 5.26, 0.66, 0), "#f1f1ec"], [slab(9.6, 0.2, 2.2, 0, 0.5, 0), BLACK]])), plainMat);
    lights(root, body, o, both((z) => [0.05, 0.19, 0.19, low ? 5.21 : 5.15, 0.95, z * 0.82]), both((z) => [0.04, 0.3, 0.14, -5.21, 1.0, z * 1.05]));
    u.wheels = [wheel(root, 0.5, 0.3, 3.6, -1.05), wheel(root, 0.5, 0.3, 3.6, 1.05), wheel(root, 0.5, 0.42, -3.2, -1.0), wheel(root, 0.5, 0.42, -3.2, 1.0)]; u.front = u.wheels.slice(0, 2); shoe(u, "steel");
    if (!low) { add(body, once("busx", () => paintJoin([
      [F(slab(0.03, 0.3, 1.2, 5.205, 0.95, 0)), BLACK], ...[0, 1, 2, 3].map((i) => [F(slab(0.02, 0.018, 1.16, 5.225, 0.85 + i * 0.066, 0)), "#9a9ea4"]), [slab(0.03, 1.12, 0.04, 5.145, 2.25, 0), BLACK], ...wiper(5.2, 1.66, -0.85, -0.07, 0.75, 0.5), ...wiper(5.2, 1.66, 0.25, -0.07, 0.75, 0.5),
      ...both((z) => [lampShape(0.05, 0.1, 0.1, 5.13, 0.95, z * 1.0), "#e08a1c"]), ...both((z) => [rod([5.0, 2.75, z * 1.2], [5.22, 2.5, z * 1.42], 0.018), BLACK]), ...[-4.95, -2.3, 0.2, 2.7].flatMap((x) => both((z) => [slab(0.008, 1.6, 0.008, x, 1.9, z * (w / 2 + 0.002)), "#1a1a1c"])),
      ...[4.2, 4.68].map((x) => [slab(0.36, 1.1, 0.016, x, 2.05, -(w / 2 + 0.012)), "#141b23"]), [slab(0.02, 1.9, 0.02, 4.45, 1.75, -(w / 2 + 0.014)), "#111214"], ...both((z) => [slab(8.9, 0.04, 0.012, -0.5, 2.66, z * (w / 2 + 0.004)), "#cfd3d6"]), ...[0, 1].map((i) => [rod([-5.28, 0.8 + i * 2.2, -0.9], [-5.28, 0.8 + i * 2.2, -0.5], 0.015), STEEL]), ...[-0.9, -0.5].map((z) => [rod([-5.28, 0.8, z], [-5.28, 3.1, z], 0.015), STEEL])])), plainMat);
      const t = new THREE.Mesh(once("busn", () => new THREE.PlaneGeometry(1.6, 0.2).rotateY(Math.PI / 2)), k.board("HALDWANI")); t.position.set(5.104, 2.98, 0); body.add(t); }
    blob(root, 12, 3.6); return root;
  }
  function truck(col, o) {                           // painted goods carrier
    const [root, body, u] = start(0.5), w = 2.3;
    add(body, once("trp", () => fuse([side([[1.75, 0.7], [1.75, 2.62], [1.85, 2.74], [3.2, 2.74], [3.35, 2.66], [3.62, 1.65], [3.68, 1.5], [3.7, 0.7], [3.35, 0.7], [3.3, 1.12, 2.85, 1.14], [2.4, 1.12, 2.35, 0.7]], w, 0.08)])), mat(col, "paint"));
    add(body, once("trg", () => fuse([new THREE.BoxGeometry(0.02, 0.92, 1.98).rotateZ(0.262).translate(3.49, 2.14, 0), ...both((z) => side([[2.15, 1.65], [2.15, 2.45], [3.15, 2.45], [3.35, 1.65]], 0.02, 0, z * (w / 2 + 0.004)))])), mat("#1c2530", "glass"), false);
    const Y = "#d9a52e", planks = [];
    for (let i = 0; i < 4; i++) planks.push(...both((z) => [slab(5.2, 0.28, 0.06, -1.08, 1.22 + i * 0.33, z * w / 2), i % 2 ? "#2f6b4f" : "#8a3a2a"]), [slab(0.06, 0.28, w, -3.68, 1.22 + i * 0.33, 0), i % 2 ? "#2f6b4f" : "#8a3a2a"]);
    for (let i = 0; i < 6; i++) planks.push(...both((z) => [slab(0.09, 1.5, 0.1, -3.6 + i * 1.01, 1.75, z * (w / 2 + 0.03)), Y]));
    add(body, once("tr", () => paintJoin([...planks, [slab(5.3, 0.12, w + 0.05, -1.08, 1.02, 0), DARK], [slab(7.0, 0.22, 0.9, -0.1, 0.82, 0), BLACK], [slab(0.08, 1.7, w, 1.56, 1.8, 0), "#8a3a2a"], [slab(5.0, 0.5, w - 0.2, -1.08, 2.36, 0), "#b79a64"], [egg(2.3, 0.45, 0.95, -1.1, 2.6, 0), "#a88c58"],                        // load of sacks
      [slab(0.14, 0.26, 2.36, 3.72, 0.68, 0), Y], [slab(0.03, 0.5, 1.5, 3.7, 1.22, 0), BLACK], [slab(0.5, 0.26, 1.9, 2.9, 2.84, 0), Y], [slab(0.02, 0.14, 1.5, 3.16, 2.84, 0), "#f3ecd8"], ...both((z) => [slab(0.08, 0.4, 0.16, 3.6, 1.95, z * 1.32), BLACK]), [slab(0.02, 0.12, 0.5, 3.8, 0.7, 0), Y], ...both((z) => [slab(0.04, 0.5, 0.5, -3.3, 0.62, z * 0.85), BLACK])])), plainMat);
    lights(root, body, o, both((z) => [0.05, 0.21, 0.21, 3.71, 1.05, z * 0.9]), both((z) => [0.05, 0.14, 0.24, -3.74, 0.96, z * 0.95]));
    u.wheels = [wheel(root, 0.5, 0.3, 2.85, -0.98), wheel(root, 0.5, 0.3, 2.85, 0.98), ...[-1.5, -2.6].flatMap((x) => both((z) => wheel(root, 0.5, 0.48, x, z * 0.9)))]; u.front = u.wheels.slice(0, 2); shoe(u, "steel");
    if (!low) add(body, once("trx", () => paintJoin([...[0, 1, 2, 3, 4].map((i) => [slab(0.02, 0.03, 1.44, 3.72, 1.04 + i * 0.09, 0), "#a4a8ad"]), [new THREE.BoxGeometry(0.03, 0.92, 0.05).rotateZ(0.262).translate(3.495, 2.14, 0), BLACK], ...wiper(3.65, 1.7, -0.8, -0.16, 0.6, 0.45), ...wiper(3.65, 1.7, 0.2, -0.16, 0.6, 0.45),
      ...both((z) => [lampShape(0.05, 0.1, 0.1, 3.71, 1.3, z * 0.95), "#e08a1c"]), ...both((z) => [slab(0.01, 1.7, 0.01, 2.08, 1.75, z * (w / 2 + 0.002)), "#0c0d0f"]), ...both((z) => [slab(0.16, 0.04, 0.04, 2.24, 1.5, z * (w / 2 + 0.02)), STEEL]), ...both((z) => [rod([3.3, 2.3, z * 1.15], [3.6, 2.2, z * 1.32], 0.018), BLACK]),
      ...both((z) => [new THREE.CylinderGeometry(0.26, 0.26, 1.0, 20).rotateZ(Math.PI / 2).translate(0.75, 0.66, z * 0.92), "#8d9197"]), [rod([-3.7, 0.5, -0.95], [-3.7, 0.5, 0.95], 0.05), Y]])), plainMat);
    blob(root, 8.6, 3.4); return root;
  }
  function tractor(col, o) {
    const [root, body, u] = start(0.72);
    add(body, once("tcp", () => fuse([side([[0.1, 0.78], [0.08, 1.3], [0.2, 1.36], [1.5, 1.26], [1.62, 1.16], [1.64, 0.72], [1.5, 0.68]], 0.56, 0.06), ...both((z) => side([[-1.5, 1.0], [-1.36, 1.52, -0.72, 1.56], [-0.12, 1.52, 0.02, 0.86], [-0.1, 0.8], [-0.2, 1.42, -0.72, 1.46], [-1.28, 1.42, -1.42, 0.98]], 0.42, 0.02, z * 0.72))])), mat(col, "paint"));
    add(body, once("tc", () => paintJoin([[slab(2.3, 0.3, 0.42, 0.4, 0.66, 0), DARK], [slab(0.9, 0.4, 0.6, -0.65, 0.78, 0), DARK], [slab(0.04, 0.42, 0.44, 1.66, 0.96, 0), BLACK], [rod([0.95, 1.3, 0.16], [0.95, 2.0, 0.16], 0.035), BLACK], [side([[-0.42, 1.06], [-0.9, 1.08], [-1.0, 1.46], [-0.92, 1.46], [-0.82, 1.16], [-0.42, 1.14]], 0.46, 0.04), SEAT], [slab(0.7, 0.05, 1.0, -0.15, 0.6, 0), DARK],
      [rod([0.12, 1.28, 0], [-0.1, 1.46, 0], 0.02), BLACK], [new THREE.TorusGeometry(0.2, 0.018, 6, 20).rotateY(Math.PI / 2).rotateZ(-0.7).translate(-0.11, 1.47, 0), BLACK], ...[[-1.3, 0.62], [0.02, 0.5]].flatMap(([x, z]) => both((s) => [rod([x, 1.2, z * s], [x, 2.36, z * s], 0.022), DARK])), [slab(1.75, 0.05, 1.45, -0.62, 2.4, 0), "#e9e6dd"], [rod([1.2, 0.42, -0.7], [1.2, 0.42, 0.7], 0.04), DARK], [slab(0.5, 0.06, 0.1, -1.6, 0.5, 0), DARK]])), plainMat);
    lights(root, body, o, both((z) => [0.05, 0.13, 0.13, 1.63, 1.08, z * (low ? 0.2 : 0.36)]), both((z) => [0.04, 0.1, 0.12, -1.42, 1.16, z * 0.72]));
    const big = both((z) => wheel(root, 0.72, 0.38, -0.72, z * 0.74)), sm = both((z) => { const q = wheel(root, 0.42, 0.2, 1.2, z * 0.68); q.userData.k = 0.72 / 0.42; return q; });
    u.wheels = [...big, ...sm]; u.front = sm; shoe(u, "lug");
    if (!low) add(body, once("tcx", () => paintJoin([...[0, 1, 2, 3, 4, 5].map((i) => [slab(0.02, 0.012, 0.42, 1.685, 0.8 + i * 0.065, 0), "#85898f"]), ...both((z) => [rod([1.5, 1.02, z * 0.27], [1.6, 1.08, z * 0.36], 0.016), BLACK]), ...[0.4, 0.6, 0.8, 1.0, 1.2].flatMap((x) => both((z) => [slab(0.09, 0.2, 0.012, x, 0.98, z * 0.283), BLACK])),
      [egg(0.05, 0.02, 0.05, 0.95, 2.02, 0.16), STEEL], [rod([0.7, 1.28, -0.14], [0.7, 1.56, -0.14], 0.055), BLACK], [rod([0.62, 0.6, 0.34], [1.1, 0.6, 0.34], 0.07), DARK], ...both((z) => [rod([0.3, 0.6, z * 0.2], [1.2, 0.46, z * 0.5], 0.03), DARK]), [rod([-1.5, 0.6, -0.4], [-1.5, 0.6, 0.4], 0.04), DARK]])), plainMat);
    seat(root, body, "sit", -0.62, 1.28, 0, o, false, [-0.95, 1.6, -0.72]);
    blob(root, 4, 2.6); return root;
  }

  /* ---- helicopter */
  function heli(col, o) {
    const [root, body, u] = start(1);
    add(body, once("hep", () => {
      const cabin = egg(1.75, 0.92, 0.92, 0.05, 1.42, 0), p = cabin.attributes.position;      // flat-bottomed pod that narrows into the boom
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); if (y < 0.8) p.setY(i, 0.8 - (0.8 - y) * 0.25); if (x < -0.4) { const t = (-0.4 - x) / 1.4; p.setY(i, p.getY(i) + (1.75 - p.getY(i)) * t * 0.6); p.setZ(i, p.getZ(i) * (1 - t * 0.35)); } }
      return fuse([cabin, rod([-1.3, 1.72, 0], [-5.6, 2.02, 0], 0.3, 0.12), side([[-5.15, 1.95], [-5.75, 3.0], [-6.1, 3.0], [-5.85, 1.95], [-6.0, 1.45], [-5.75, 1.45]], 0.1, 0.03), side([[-4.5, 1.94], [-4.95, 1.96], [-4.95, 2.0], [-4.5, 2.0]], 1.9, 0.01), side([[0.45, 2.26], [0.3, 2.56, -0.2, 2.58], [-1.1, 2.5, -1.35, 2.0], [0.4, 2.1]], 0.72, 0.14)]);
    }), mat(col, "paint"));
    add(body, once("heg", () => {
      const pane = (p0, p1, t0, t1) => {            // a patch of the pod, measured around (p) and back from (t) the nose
        const g = new THREE.SphereGeometry(1, 20, 10, p0, p1 - p0, t0, t1 - t0).rotateZ(-Math.PI / 2).scale(1.775, 0.94, 0.94).translate(0.05, 1.42, 0), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.8) p.setY(i, 0.8 - (0.8 - p.getY(i)) * 0.25 - 0.01);
        return g;
      };
      return fuse([pane(-2.1, 2.1, 0, 1.14), pane(0.5, 1.45, 1.24, 1.95), pane(-1.45, -0.5, 1.24, 1.95)]);
    }), mat("#16202c", "glass"), false);
    add(body, once("he", () => paintJoin([...both((z) => [rod([-1.35, 0.06, z * 1.02], [1.35, 0.06, z * 1.02], 0.045), DARK]), ...both((z) => [rod([1.35, 0.06, z * 1.02], [1.68, 0.24, z * 1.02], 0.045, 0.03), DARK]), ...[-0.75, 0.75].flatMap((x) => both((z) => [rod([x, 0.82, z * 0.5], [x, 0.08, z * 1.02], 0.035), DARK])),
      [rod([-0.35, 2.4, 0], [-0.35, 2.98, 0], 0.07), STEEL], ...both((z) => [rod([-0.9, 2.2, z * 0.22], [-1.5, 2.3, z * 0.3], 0.09), DARK]), [rod([0.7, 0.62, 0], [0.7, 0.5, 0], 0.09), BLACK], ...both((z) => [slab(2.6, 0.07, 0.01, -3.2, 1.86, z * 0.2), "#f3f1ea"])])), plainMat);
    const ro = u.rotor = group(body, -0.35, 2.98, 0);
    add(ro, once("hero", () => paintJoin([[new THREE.CylinderGeometry(0.16, 0.2, 0.16, 10), DARK], ...[0, 1, 2, 3].flatMap((i) => { const q = (g) => g.rotateY(i * Math.PI / 2); return [[q(slab(4.5, 0.025, 0.24, 2.4, 0.03, 0)), "#2b2d31"], [q(slab(0.4, 0.028, 0.245, 4.5, 0.03, 0)), "#e0b93a"]]; })])), plainMat);
    const ta = u.tailRotor = group(body, -5.85, 2.05, 0.2);
    add(ta, once("heta", () => paintJoin([[new THREE.CylinderGeometry(0.05, 0.05, 0.16, 8).rotateX(Math.PI / 2), DARK], [slab(1.5, 0.11, 0.015, 0, 0, 0.06), "#2b2d31"], [slab(0.11, 1.5, 0.015, 0, 0, 0.06), "#2b2d31"]])), plainMat, false);
    const disc = u.disc = add(body, once("hed", () => new THREE.CircleGeometry(4.7, 40).rotateX(-Math.PI / 2).translate(-0.35, 3.01, 0)), new THREE.MeshBasicMaterial({ color: "#3a3d42", transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), false);
    disc.visible = false;
    lights(root, body, o, [[0.08, 0.1, 0.26, 1.62, 0.92, 0]], [[0.1, 0.1, 0.1, -6.02, 2.96, 0]]);
    blob(root, 5.5, 3.4); u.shadow = root.children[root.children.length - 1];
    return root;
  }

  const MAKE = { car: (c, o) => { const r = makeCar(c, o.len || 4.5, o.wid || 2, o.mine), u = r.userData; if (k.crowd && (o.mine || o.ridden)) { const d = u.rider = sitter("sit", o.look, false); d.position.set(u.mid + 0.1, 0.6, 0.36); d.scale.setScalar(0.8); d.visible = !!o.ridden; u.body.add(d); } return r; }, sport, jeep, bike, scooter, cycle, rick, bus, truck, tractor, heli };
  function make(kind, col, o) { const g = MAKE[kind](col, Object.assign({ look: 0 }, o)); g.userData.kind = kind; return g; }
  // spin wheels, pedals and blades. v: speed along the heading, rotor: 0 (still) to 1
  function animate(g, v, dt, rotor) {
    const u = g.userData;
    for (const w of u.wheels) w.userData.spin.rotation.z -= v * dt / u.r * (w.userData.k || 1);
    if (u.crank && u.rider.visible) { u.turn = (u.turn || 0) + v * dt * 1.5; pedal(u, u.turn); }
    if (u.rotor) {
      const s = rotor || 0; u.rotor.rotation.y += s * 34 * dt; u.tailRotor.rotation.z += s * 47 * dt;
      u.disc.visible = s > 0.5; u.disc.material.opacity = Math.max(0, s - 0.5) * 0.3;
    }
  }
  return { make, animate, sitter };
}
