/* Haldwani Drive: detailed car parts for computers: wheels with real tyres and alloys, and the fittings of a car.
   `soften` cuts big flat panels into small pieces and bows them, so a body made from its side view gets rounded corners, a waist and a curved nose. */
import * as THREE from "three";

export function makeWheelGeo(paintJoin, kind) {                  // radius 1, width 1 (scaled for each vehicle); both faces look the same. kind: alloy, "steel" (bus, truck, jeep) or "lug" (tractor)
  const tyre = new THREE.LatheGeometry([[0.66, -0.44], [0.74, -0.5], [0.9, -0.5], [0.975, -0.42], [1, -0.28], [1, -0.17], [0.975, -0.16], [0.975, -0.13], [1, -0.12], [1, 0.12], [0.975, 0.13], [0.975, 0.16], [1, 0.17], [1, 0.28], [0.975, 0.42], [0.9, 0.5], [0.74, 0.5], [0.66, 0.44]].map((p) => new THREE.Vector2(p[0], p[1])), 36).rotateX(Math.PI / 2);
  const list = [[tyre, "#17181a"]], rim = new THREE.LatheGeometry([[0.5, -0.2], [0.58, -0.36], [0.655, -0.46], [0.69, -0.46], [0.69, 0.46], [0.655, 0.46], [0.58, 0.36], [0.5, 0.2]].map((p) => new THREE.Vector2(p[0], p[1])), 36).rotateX(Math.PI / 2);
  list.push([rim, "#8f9399"], [new THREE.CylinderGeometry(0.52, 0.52, 0.3, 28).rotateX(Math.PI / 2), "#2a2b2e"], [new THREE.CylinderGeometry(0.44, 0.44, 0.34, 28).rotateX(Math.PI / 2), "#5f6368"]);
  const sp = new THREE.Shape(); sp.moveTo(0.06, -0.1); sp.lineTo(0.6, -0.055); sp.lineTo(0.62, 0.055); sp.lineTo(0.06, 0.1); sp.closePath();
  if (kind) {
    const C = "#c3c6c8", ring = (r, n, g, hex, z) => { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; list.push([g().rotateX(Math.PI / 2).translate(Math.cos(a) * r, Math.sin(a) * r, z), hex]); } };
    for (const s of [-1, 1]) {
      list.push([new THREE.LatheGeometry([[0.02, 0.16], [0.2, 0.16], [0.26, 0.04], [0.5, -0.04], [0.6, 0.1], [0.66, 0.14]].map((p) => new THREE.Vector2(p[0], p[1])), 32).rotateX(Math.PI / 2).scale(1, 1, s).translate(0, 0, s * 0.28), C], [new THREE.CylinderGeometry(0.13, 0.15, 0.2, 20).rotateX(Math.PI / 2).translate(0, 0, s * 0.45), "#6d7278"]);
      ring(0.45, 8, () => new THREE.CylinderGeometry(0.055, 0.055, 0.05, 12), "#1c1d20", s * 0.255); ring(0.2, 8, () => new THREE.CylinderGeometry(0.02, 0.02, 0.07, 6), "#55595f", s * 0.455);
    }
    if (kind === "lug") for (let i = 0; i < 22; i++) for (const s of [-1, 1]) list.push([new THREE.BoxGeometry(0.1, 0.085, 0.52).rotateY(s * 0.55).translate(0, 1.0, s * 0.23).rotateZ((i + (s > 0 ? 0.5 : 0)) / 22 * Math.PI * 2), "#17181a"]);
    return paintJoin(list.map(([g, c]) => { const n = g.index ? g.toNonIndexed() : g; return [n, c]; }));
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) for (const d of [-0.17, 0.17]) list.push([new THREE.ExtrudeGeometry(sp, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 2 }).translate(0, 0, -0.03).rotateZ(i * 1.25664 + d).translate(0, 0, s * 0.37), "#b9bdc3"]);
    list.push([new THREE.CylinderGeometry(0.15, 0.17, 0.12, 20).rotateX(Math.PI / 2).translate(0, 0, s * 0.39), "#9a9ea4"]); for (let i = 0; i < 5; i++) list.push([new THREE.CylinderGeometry(0.024, 0.024, 0.02, 6).rotateX(Math.PI / 2).translate(Math.cos(i * 1.25664) * 0.1, Math.sin(i * 1.25664) * 0.1, s * 0.455), "#3a3d42"]);
  }
  return paintJoin(list);
}

// cut triangles until no side is longer than `max`; shared sides are always cut at the same point, so nothing tears open
export function split(g, max) {
  const p = (g.index ? g.toNonIndexed() : g).attributes.position.array, out = [], st = [];
  for (let i = 0; i < p.length; i += 9) st.push([[p[i], p[i + 1], p[i + 2]], [p[i + 3], p[i + 4], p[i + 5]], [p[i + 6], p[i + 7], p[i + 8]]]);
  const d = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  while (st.length) {
    const [a, b, c] = st.pop(), x = d(a, b), y = d(b, c), z = d(c, a), m = Math.max(x, y, z); if (m <= max * max) { out.push(...a, ...b, ...c); continue; }
    const mid = (u, v) => [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2];
    if (m === x) { const q = mid(a, b); st.push([a, q, c], [q, b, c]); } else if (m === y) { const q = mid(b, c); st.push([a, b, q], [a, q, c]); } else { const q = mid(c, a); st.push([a, b, q], [q, b, c]); }
  }
  const r = new THREE.BufferGeometry(); r.setAttribute("position", new THREE.Float32BufferAttribute(out, 3)); return r;
}
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function soften(g, l, wid) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const q = Math.min(1.1, Math.abs(z) / (wid / 2)), e = Math.abs(x) / l;
    const side = 1 - 0.055 * sm(0.62, 0.28, y) - 0.05 * sm(0.74, 1.0, y) + 0.012 * Math.exp(-(((y - 0.76) / 0.035) ** 2));                       // waist line, tucked sills, shoulders rolling in
    z *= (1 - 0.085 * sm(0.62, 1.02, e) * (x > 0 ? 1.25 : 0.9)) * (y < 1.02 ? side : 0.95);
    x -= Math.sign(x) * 0.17 * q * q * q * sm(0.3, 1, e); if (y < 1.02 && x > l * 0.36) y += 0.022 * (1 - q * q) * sm(0.8, 0.95, y);       // bowed nose and tail, raised bonnet
    p.setXYZ(i, x, y, z);
  }
  if (g.attributes.normal) g.computeVertexNormals(); return g;
}

// everything bolted to the body, in colours that need no texture
export function carTrim(k) {
  const { slab, paintJoin, l, wx, wid, mid, hatch } = k, B = "#16171a", G = "#2a2c30", C = "#a9adb3", w = wid, both = (f) => [-1, 1].flatMap(f), out = [], cyl = (r, h, s) => new THREE.CylinderGeometry(r, r, h, s || 16);
  out.push([slab(l * 1.8, 0.2, w * 0.78, 0, 0.33, 0), B], [slab(wx * 2 - 0.92, 0.09, w * 0.965, 0, 0.3, 0), B]);
  out.push([slab(0.05, 0.13, w * 0.46, l - 0.025, 0.62, 0), B], [slab(0.05, 0.14, w * 0.62, l - 0.015, 0.4, 0), B], [slab(0.06, 0.014, w * 0.48, l - 0.012, 0.69, 0), C], [slab(0.06, 0.014, w * 0.48, l - 0.012, 0.552, 0), C]); for (let i = 0; i < 3; i++) out.push([slab(0.055, 0.008, w * 0.45, l - 0.018, 0.585 + i * 0.03, 0), "#4b4e54"]);
  out.push([cyl(0.045, 0.02, 24).rotateZ(Math.PI / 2).translate(l + 0.016, 0.62, 0), C], [slab(0.1, 0.12, w * 0.66, -l + 0.045, 0.38, 0), B], [slab(0.03, 0.016, w * 0.3, -l + 0.005, 0.72, 0), C]);
  for (const z of [-1, 1]) {
    out.push([cyl(0.04, 0.03).rotateZ(Math.PI / 2).translate(l - 0.05, 0.41, z * w * 0.375), C], [slab(0.17, 0.028, 0.03, mid + 0.2, 0.845, z * w * 0.492), C], [slab(0.17, 0.028, 0.03, mid - 0.62, 0.845, z * w * 0.492), C]);
    for (const x of [mid, mid + 0.96, hatch ? mid - 0.74 : mid - 0.86]) out.push([slab(0.008, 0.5, 0.01, x, 0.67, z * w * 0.4975), "#08090a"]);
    out.push([slab(0.02, 0.022, 0.5, l * 0.4, 1.005, z * 0.24).rotateY(0), B], [slab(0.06, 0.035, 0.13, l * 0.31, 1.0, z * (w / 2 - 0.02)), B], [cyl(0.032, 0.14).rotateZ(Math.PI / 2).translate(-l + 0.03, 0.3, z * w * 0.27), C]);
    // seats and headrests, seen through the glass
    out.push([slab(0.46, 0.14, 0.48, mid + 0.18, 0.56, z * 0.36), G], [slab(0.14, 0.56, 0.46, mid - 0.06, 0.88, z * 0.36).translate(0, 0, 0), G], [slab(0.1, 0.15, 0.24, mid - 0.1, 1.23, z * 0.36), G]);
  }
  out.push([slab(0.42, 0.14, w * 0.72, mid - 0.72, 0.56, 0), G], [slab(0.14, 0.5, w * 0.72, mid - 0.95, 0.86, 0), G], [slab(0.34, 0.2, w * 0.76, l * 0.36, 0.9, 0), B], [new THREE.TorusGeometry(0.17, 0.016, 8, 28).rotateY(Math.PI / 2).rotateZ(0.35).translate(l * 0.36 - 0.28, 0.98, 0.36), B], [slab(0.012, 0.05, 0.2, l * 0.2, 1.3, 0), B]);
  return out;
}

const plates = new Map();
export function plate(n, rear) {                                // Indian number plates: UK 04 is Haldwani; the rest is made up
  const key = n % 12; let m = plates.get(key);
  if (!m) { const c = document.createElement("canvas"); c.width = 256; c.height = 58; const g = c.getContext("2d"); g.fillStyle = "#f4f4ee"; g.fillRect(0, 0, 256, 58); g.strokeStyle = "#15161a"; g.lineWidth = 4; g.strokeRect(3, 3, 250, 52); g.fillStyle = "#15161a"; g.font = "700 36px 'Public Sans', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("UK 04 " + "ABCDEFGHJKLM"[key] + " " + String(1207 + key * 683).slice(0, 4), 128, 31, 236); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; m = new THREE.MeshLambertMaterial({ map: t }); plates.set(key, m); }
  return m;
}
