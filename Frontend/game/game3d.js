/* Haldwani Drive: 3D view.
   Draws the same world that game.js simulates (real OpenStreetMap roads of Haldwani, generated buildings and
   trees, traffic, cows, GPS route) with three.js. game.js still owns physics, missions and the HUD; this file
   only renders. If WebGL is not available the game keeps its 2D map view.
   World axes: game x (east) -> three x, game y (south) -> three z, height -> three y. */
import * as THREE from "three";
import { makeVehicles } from "./vehicles3d.js";
import { buildCampus } from "./campus3d.js";
import { makeLife } from "./life3d.js";
import { loadReal, surface, makeForest, makeContact, setRelief, WET } from "./real.js";
import { makeWheelGeo, split, soften, carTrim, plate } from "./car3d.js";
import { loadPeople, makeCrowd } from "./people3d.js";
import { ACTS, LENGTH, poseAt } from "./acts3d.js";
import { makeMobs, makeArms } from "./mobs3d.js";
import { makeFood } from "./food3d.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const QM = location.search.match(/[?&]quality=(high|low)/);
const LOW = QM ? QM[1] === "low" : matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency || 4) <= 2;
const loading = Promise.all([loadReal(LOW).catch(() => ({ ok: false, tex: {}, sky: {} })), loadPeople(LOW).catch(() => null)]).then(([r, p]) => Object.assign(r, { people: p }));       // without the pictures the game falls back to its drawn look
const start = () => loading.then(init);
if (window.HDcore) start(); else addEventListener("hdcore-ready", start, { once: true });

function init(REAL) {
  const C = window.HDcore, game = C.game, S = C.S, ROAD_W = C.ROAD_W, CELL = C.CELL;
  const host = document.getElementById("gl3d");
  // phones and tablets (a finger is the main pointer) get the lighter renderer; ?quality=high|low overrides
  const low = LOW;

  /* ---------------------------------------------------------------- air: distance haze that glows towards the sun and lies thick in the valleys.
     Every material shares it, by replacing three's fog code. The two plain objects below are uniforms shared by all of them. */
  const AIR = { dir: { x: 0, y: 1, z: 0 }, col: { x: 1, y: 0.9, z: 0.8 }, t: { value: 0 } };
  ["basic", "lambert", "phong", "standard", "physical", "points", "sprite"].forEach((k) => {
    THREE.ShaderLib[k].uniforms.airDir = { value: AIR.dir }; THREE.ShaderLib[k].uniforms.airCol = { value: AIR.col };
  });
  Object.assign(THREE.ShaderChunk, {
    fog_pars_vertex: "#ifdef USE_FOG\n varying vec3 vAir;\n#endif",
    fog_vertex: "#ifdef USE_FOG\n vAir = mvPosition.xyz;\n#endif",
    fog_pars_fragment: "#ifdef USE_FOG\n uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; uniform vec3 airDir; uniform vec3 airCol; varying vec3 vAir;\n#endif",
    fog_fragment: [
      "#ifdef USE_FOG",
      "  vec3 airV = vAir * mat3( viewMatrix ); float airD = length( airV ), airS = max( dot( airV / airD, airDir ), 0.0 );",
      "  #ifdef HILLS",
      "    float airH = max( cameraPosition.y + airV.y, 0.0 );",
      "    float airF = max( 0.9 * ( 1.0 - exp( - airD / 11000.0 ) ), exp( - airH / 150.0 ) * smoothstep( 300.0, 3500.0, airD ) );",
      "  #else",
      "    float airF = 1.0 - exp( - pow( max( airD - fogNear, 0.0 ) / ( fogFar * 0.6 ), 1.4 ) );",
      "  #endif",
      "  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor + airCol * ( pow( airS, 12.0 ) * 0.22 + pow( airS, 3.0 ) * 0.13 ), airF );",
      "#endif"].join("\n")
  });

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  } catch (e) {
    window.HD3D = { ok: false }; dispatchEvent(new Event("hd3d-failed")); return;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = low ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);
  const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  /* ---------------------------------------------------------------- scene, sky, light */
  const scene = new THREE.Scene();
  const HAZE = new THREE.Color("#d6dfe2");
  const FOG_FAR = low ? 480 : 920;
  scene.fog = new THREE.Fog(HAZE, 120, FOG_FAR);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.7, 45000);
  const SEEN = new THREE.Vector3(0, 1, 0);                    // where the sun is seen in the sky picture
  const SUN_DIR = new THREE.Vector3(0.55, 0.72, 0.42).normalize();     // late-morning sun from the south-east

  const sky = new THREE.Mesh(new THREE.SphereGeometry(30000, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color("#5f93c9") }, hor: { value: HAZE.clone() }, sunC: { value: new THREE.Color("#fff2d6") }, sunDir: { value: SEEN },
      cloudC: { value: new THREE.Color("#ffffff") }, cloudS: { value: new THREE.Color("#a9b4c2") }, cloudA: { value: 0.85 }, cover: { value: 0 }, time: { value: 0 }, pic: { value: REAL.sky.day || null }, picA: { value: 0 }, picR: { value: 0 }, picG: { value: 1 } },
    vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: [
      "uniform vec3 top; uniform vec3 hor; uniform vec3 sunC; uniform vec3 sunDir; uniform vec3 cloudC; uniform vec3 cloudS; uniform float cloudA; uniform float cover; uniform float time; uniform sampler2D pic; uniform float picA; uniform float picR; uniform float picG; varying vec3 vP;",
      "float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }",
      "float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
      "  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }",
      "float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(p); p *= 2.03; a *= 0.5; } return s; }",
      "void main(){ vec3 d = normalize(vP); float h = max(d.y, 0.0);",
      "  vec3 c = mix(hor, top, pow(h, 0.5));",
      "  float s = max(dot(d, sunDir), 0.0), cov = 0.0;",
      "  if (d.y > 0.0 && picA < 1.0) {",
      "    vec2 uv = d.xz / (d.y + 0.12) * 1.5 + vec2(time * 0.004, time * 0.0015);",
      // heaped clouds: compare the cloud with its neighbour nearer the sun to find the lit edge and the shaded belly
      "    float n = fbm(uv), n2 = fbm(uv * 2.7 + 7.0), body = n * 0.8 + n2 * 0.25;",
      "    vec2 toSun = normalize(sunDir.xz + 1e-4 - d.xz * 0.5) * 0.22;",
      "    float nearer = fbm(uv + toSun) * 0.8 + n2 * 0.25;",
      "    cov = smoothstep(0.46 - cover, 0.64 - cover, body) * smoothstep(0.015, 0.16, d.y) * cloudA;",
      "    float lit = clamp(0.55 + (body - nearer) * 4.0 - smoothstep(0.56, 0.85, body) * 0.35, 0.0, 1.0);",
      "    vec3 cl = mix(cloudS, cloudC, lit) * (0.95 + pow(s, 6.0) * 0.8 + (1.0 - cov) * pow(s, 10.0) * 1.5);",
      "    c = mix(c, mix(cl, hor, smoothstep(0.3, 0.0, d.y) * 0.65), cov);",
      "  }",
      "  c += sunC * (pow(s, 900.0) * 3.0 * (1.0 - cov) + pow(s, 12.0) * 0.22 + pow(s, 3.0) * 0.13);",
      // a photographed sky, turned so that its sun stands where the light comes from; it melts into the haze at the horizon
      "  if (picA > 0.0 && d.y > 0.0) { vec3 q = texture2D(pic, vec2((atan(d.z, d.x) - picR) / 6.2831853 + 0.5, asin(min(d.y, 1.0)) / 1.5707963)).rgb; q = min(q / max(1.0 - q, 0.04), vec3(14.0)) * picG; vec3 hz = hor + sunC * (pow(s, 12.0) * 0.22 + pow(s, 3.0) * 0.13); c = mix(c, mix(hz, q, smoothstep(0.0, 0.09, d.y)), picA); }",
      "  if (d.y < 0.0) c = hor + sunC * (pow(s, 12.0) * 0.22 + pow(s, 3.0) * 0.13);",
      "  gl_FragColor = vec4(c, 1.0);",
      "  #include <tonemapping_fragment>",
      "  #include <colorspace_fragment>",
      "}"].join("\n")
  }));
  sky.renderOrder = -10; sky.frustumCulled = false;
  scene.add(sky);

  const skyU = sky.material.uniforms;
  const stars = (() => {
    const p = [];
    for (let i = 0; i < 1800; i++) { const y = 0.04 + Math.pow(Math.random(), 0.7) * 0.96, t = Math.random() * 6.283, r = Math.sqrt(1 - y * y); p.push(Math.cos(t) * r * 20000, y * 20000, Math.sin(t) * r * 20000); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: "#ffffff", size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    pts.frustumCulled = false; pts.renderOrder = -9; return pts;
  })();
  scene.add(stars);
  const hemi = new THREE.HemisphereLight("#e4eef8", "#8a855f", 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff0d8", 2.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
  const SH = low ? 55 : 80;
  Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 500 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.5;
  scene.add(sun, sun.target);

  /* ---------------------------------------------------------------- generated textures */
  function canvasTex(w, h, draw, repeat) {
    const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d", { willReadFrequently: true }), w, h);      // kept in normal memory, so a graphics reset cannot blank it
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  function noise(g, w, h, base, spread, n) {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) { const v = (Math.random() - 0.5) * spread; g.fillStyle = v > 0 ? "rgba(255,255,255," + v + ")" : "rgba(0,0,0," + (-v) + ")"; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2.5, 1 + Math.random() * 2.5); }
  }
  const asphaltTex = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = "#e2e2e2"; g.fillRect(0, 0, w, h);
    const im = g.getImageData(0, 0, w, h), d = im.data;
    for (let i = 0; i < d.length; i += 4) { const v = 226 + (Math.random() - 0.5) * 46; d[i] = d[i + 1] = d[i + 2] = v; }
    g.putImageData(im, 0, 0);
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? "rgba(0,0,0,.035)" : "rgba(255,255,255,.05)"; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 60 + Math.random() * 160, 40 + Math.random() * 90, Math.random() * 3, 0, 7); g.fill(); }
    g.strokeStyle = "rgba(0,0,0,.32)";
    for (let i = 0; i < 7; i++) { let x = Math.random() * w, y = Math.random() * h, a = Math.random() * 6; g.lineWidth = 1 + Math.random() * 1.6; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 14; k++) { a += (Math.random() - 0.5) * 0.9; x += Math.cos(a) * 14; y += Math.sin(a) * 14; g.lineTo(x, y); } g.stroke(); }
  }, true);
  const grassTex = canvasTex(512, 512, (g, w, h) => {
    noise(g, w, h, "#9aa86f", 0.3, 26000);
    for (let i = 0; i < 40; i++) { g.fillStyle = Math.random() < 0.5 ? "rgba(160,135,90,.22)" : "rgba(70,100,45,.18)"; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 20 + Math.random() * 60, 12 + Math.random() * 40, Math.random() * 3, 0, 7); g.fill(); }
  }, true);
  // 4 x 4 bays of an Indian town building: plastered wall, windows with sunshades (chajja), balconies, doors.
  // The emissive twin lights a random set of those windows at night.
  const BAYS = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) BAYS.push({ i, j, kind: Math.random() < 0.22 ? "balcony" : "window", lit: Math.random() < 0.45, cool: Math.random() < 0.2 });
  const wallTex = canvasTex(512, 512, (g, w, h) => {
    noise(g, w, h, "#f4f4f2", 0.12, 14000);
    for (const b of BAYS) {
      const x = b.i * 128, y = b.j * 128;
      g.fillStyle = "rgba(0,0,0,.10)"; g.fillRect(x, y + 122, 128, 6);
      g.fillStyle = "rgba(0,0,0,.28)"; g.fillRect(x + 22, y + 22, 84, 8);
      if (b.kind === "balcony") {
        g.fillStyle = "#4a3b30"; g.fillRect(x + 40, y + 32, 48, 90);
        g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(x + 14, y + 78, 100, 4);
        g.fillStyle = "#5b6066"; for (let k = 0; k < 9; k++) g.fillRect(x + 16 + k * 12, y + 82, 3, 34);
        g.fillRect(x + 14, y + 80, 100, 4); g.fillRect(x + 14, y + 114, 100, 4);
      } else {
        g.fillStyle = "#3f4a55"; g.fillRect(x + 34, y + 34, 60, 56);
        g.fillStyle = "#7c8d9c"; g.fillRect(x + 38, y + 38, 24, 48); g.fillRect(x + 66, y + 38, 24, 48);
        g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(x + 40, y + 40, 8, 44);
        g.fillStyle = "#59606a"; for (let k = 0; k < 5; k++) g.fillRect(x + 37 + k * 13, y + 34, 2, 56);
        g.fillStyle = "rgba(0,0,0,.08)"; g.fillRect(x + 28, y + 90, 72, 4);
      }
    }
  }, true);
  const winTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
    for (const b of BAYS) {
      if (!b.lit) continue;
      const x = b.i * 128, y = b.j * 128;
      const gr = g.createLinearGradient(0, y + 34, 0, y + 90); gr.addColorStop(0, b.cool ? "#a9c6ff" : "#ffd38f"); gr.addColorStop(1, b.cool ? "#6f8fd6" : "#ffb25c");
      g.fillStyle = gr;
      if (b.kind === "balcony") g.fillRect(x + 42, y + 34, 44, 46); else { g.fillRect(x + 38, y + 38, 24, 48); g.fillRect(x + 66, y + 38, 24, 48); }
    }
  }, true);
  const brickTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#b9a596"; g.fillRect(0, 0, w, h);
    for (let y = 0, r = 0; y < h; y += 6, r++) for (let x = (r % 2) * -8; x < w; x += 16) {
      const v = Math.random() * 0.18; g.fillStyle = "rgb(" + Math.round(168 - v * 120) + "," + Math.round(82 - v * 60) + "," + Math.round(58 - v * 40) + ")"; g.fillRect(x + 1, y + 1, 14, 4);
    }
  }, true);
  const SHOPS = ["Sharma General Store", "Pahadi Sweets", "Kumaon Medicos", "New Mobile Point", "Chai Adda", "Bisht Hardware", "Royal Tailors", "Fresh Bakery",
    "Joshi Electricals", "Annapurna Bhojnalaya", "Shiv Auto Parts", "Himalaya Opticals", "Gupta Kirana", "Star Photostat"];
  const SIGN_BG = ["#c0392b", "#1d4e89", "#2f7d45", "#f1c40f", "#6a3d8f", "#e67e22", "#16a085", "#7B2230"];
  const signTex = canvasTex(512, 1024, (g) => {
    SHOPS.forEach((n, i) => {
      const y = i * 64, bg = SIGN_BG[i % SIGN_BG.length];
      g.fillStyle = bg; g.fillRect(0, y, 512, 64);
      g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(0, y + 4, 512, 5); g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(0, y + 56, 512, 8);
      g.fillStyle = bg === "#f1c40f" ? "#1b1b1b" : "#ffffff"; g.font = "800 32px 'Public Sans', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(n.toUpperCase(), 256, y + 32, 480);
    });
    for (let k = 0; k < 32; k++) { g.fillStyle = k % 2 ? "#8d939a" : "#a3a9b0"; g.fillRect(0, 14 * 64 + k * 2, 512, 2); }
    const gr = g.createLinearGradient(0, 15 * 64, 0, 16 * 64); gr.addColorStop(0, "#ffe2a8"); gr.addColorStop(1, "#c98b4a");
    g.fillStyle = gr; g.fillRect(0, 15 * 64, 512, 64);
    g.fillStyle = "rgba(90,50,20,.55)"; for (let k = 0; k < 6; k++) g.fillRect(20 + k * 84, 15 * 64 + 10, 60, 8);
  });
  const radial = (inner, outer) => canvasTex(128, 128, (g, w, h) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, inner); gr.addColorStop(1, outer); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  const poolTex = radial("rgba(255,255,255,1)", "rgba(255,255,255,0)");
  const blobTex = radial("rgba(0,0,0,0.85)", "rgba(0,0,0,0)");
  const smokeTex = radial("rgba(255,255,255,0.9)", "rgba(255,255,255,0)");
  const chevronTex = canvasTex(128, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = "rgba(255,255,255,1)";
    g.beginPath(); g.moveTo(20, 8); g.lineTo(70, 32); g.lineTo(20, 56); g.lineTo(42, 32); g.closePath(); g.fill();
  }, true);
  chevronTex.colorSpace = THREE.NoColorSpace;
  const beamTex = canvasTex(4, 128, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(1, "rgba(255,255,255,1)"); g.fillStyle = gr; g.fillRect(0, 0, w, h); });

  /* ---------------------------------------------------------------- geometry builder */
  const _c = new THREE.Color();
  class GB {
    constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.i = []; }
    col(hex) { return _c.set(hex); }
    // quad a,b,c,d (each [x,y,z]); winding is fixed up so the face points along `nrm`
    quad(a, b, c, d, nrm, hex, uv) {
      const o = this.p.length / 3, col = typeof hex === "string" ? _c.set(hex) : hex;
      this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
      for (let k = 0; k < 4; k++) { this.n.push(nrm[0], nrm[1], nrm[2]); this.c.push(col.r, col.g, col.b); }
      if (uv) this.u.push(...uv); else this.u.push(0, 0, 0, 0, 0, 0, 0, 0);
      const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2], e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
      const cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x;
      if (cx * nrm[0] + cy * nrm[1] + cz * nrm[2] >= 0) this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
      else this.i.push(o, o + 2, o + 1, o, o + 3, o + 2);
    }
    // flat ribbon on the ground from (ax,az) to (bx,bz)
    strip(ax, az, bx, bz, w, y, hex, ext, uvScale) {
      const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, px = -uz * w / 2, pz = ux * w / 2;
      ax -= ux * ext; az -= uz * ext; bx += ux * ext; bz += uz * ext;
      const s = uvScale || 0;
      this.quad([ax + px, y, az + pz], [bx + px, y, bz + pz], [bx - px, y, bz - pz], [ax - px, y, az - pz], [0, 1, 0], hex,
        s ? [(ax + px) * s, (az + pz) * s, (bx + px) * s, (bz + pz) * s, (bx - px) * s, (bz - pz) * s, (ax - px) * s, (az - pz) * s] : null);
    }
    // box given its 4 footprint corners (x,z) going round, from y0 to y1; `wallUv` maps the walls to the bay texture
    prism(pts, y0, y1, side, topHex, wallUv) {
      const n = pts.length;
      for (let k = 0; k < n; k++) {
        const a = pts[k], b = pts[(k + 1) % n], ex = b[0] - a[0], ez = b[1] - a[1], L = Math.hypot(ex, ez) || 1;
        // outward normal: polygon centre is on the inside
        let nx = ez / L, nz = -ex / L;
        const mx = (a[0] + b[0]) / 2 - cxOf(pts), mz = (a[1] + b[1]) / 2 - czOf(pts);
        if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
        const uo = wallUv && wallUv.length ? wallUv[0] : 0, vo = wallUv && wallUv.length ? wallUv[1] : 0;
        const uv = wallUv ? [uo, vo + y0 / 12.8, uo + L / 14.4, vo + y0 / 12.8, uo + L / 14.4, vo + y1 / 12.8, uo, vo + y1 / 12.8] : null;
        this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [nx, 0, nz], side, uv);
      }
      if (topHex) {
        if (n === 4) this.quad([pts[0][0], y1, pts[0][1]], [pts[1][0], y1, pts[1][1]], [pts[2][0], y1, pts[2][1]], [pts[3][0], y1, pts[3][1]], [0, 1, 0], topHex);
        else { const cx = cxOf(pts), cz = czOf(pts); for (let k = 0; k < n; k++) { const a = pts[k], b = pts[(k + 1) % n]; this.quad([cx, y1, cz], [a[0], y1, a[1]], [b[0], y1, b[1]], [cx, y1, cz], [0, 1, 0], topHex); } }
      }
    }
    mesh(mat) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(this.u, 2));
      g.setIndex(this.i); g.computeBoundingSphere();
      return new THREE.Mesh(g, mat);
    }
    get empty() { return this.i.length === 0; }
    // the same triangles sorted into squares `size` metres wide, so the ones behind you are never drawn
    cells(size) {
      const out = new Map(), P = this.p, I = this.i;
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, k = Math.floor((P[a] + P[b] + P[c]) / 3 / size) + "," + Math.floor((P[a + 2] + P[b + 2] + P[c + 2]) / 3 / size); let q = out.get(k); if (!q) { q = new GB(); q.at = new Map(); out.set(k, q); }
        for (let v = 0; v < 3; v++) { const o = I[t + v]; let n = q.at.get(o); if (n === undefined) { n = q.p.length / 3; q.at.set(o, n); const j = o * 3; q.p.push(P[j], P[j + 1], P[j + 2]); q.n.push(this.n[j], this.n[j + 1], this.n[j + 2]); q.c.push(this.c[j], this.c[j + 1], this.c[j + 2]); q.u.push(this.u[o * 2] || 0, this.u[o * 2 + 1] || 0); } q.i.push(n); }
      }
      return [...out.values()].map((q) => { q.at = null; return q; });
    }
  }
  function cxOf(p) { let s = 0; for (const q of p) s += q[0]; return s / p.length; }
  function czOf(p) { let s = 0; for (const q of p) s += q[1]; return s / p.length; }
  function ring(x, z, r, n) { const out = []; for (let k = 0; k < n; k++) { const t = k / n * Math.PI * 2; out.push([x + Math.cos(t) * r, z + Math.sin(t) * r]); } return out; }
  function hash(x, y, k) { const s = Math.sin(x * 12.9898 + y * 78.233 + (k || 0) * 37.719) * 43758.5453; return s - Math.floor(s); }

  // physically based materials on computers; cheaper Lambert on phones
  function std(o) {
    if (!low) return new THREE.MeshStandardMaterial(o);
    const l = Object.assign({}, o); delete l.roughness; delete l.metalness; delete l.envMapIntensity;
    return new THREE.MeshLambertMaterial(l);
  }
  // big matt surfaces: plain diffuse shading is far cheaper and looks the same
  const matte = (o) => new THREE.MeshLambertMaterial(o);
  const sf = (m, name, o) => surface(REAL, m, name, o), real = !!REAL.ok;
  const roadMat = real && !low ? sf(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), "asphalt", { s: 0.42, k: 0.55, n: 0.8, rough: 1.15, out: true, mix: true })
    : real ? sf(matte({ vertexColors: true }), "asphalt", { s: 0.42, k: 0.55, mix: true }) : matte({ map: asphaltTex, vertexColors: true });
  // plastered and painted outsides: for the city's houses, and a finer one that also reflects, for the campus
  const houseMat = real ? sf(matte({ vertexColors: true }), "plaster", { s: 0.3, k: 0.55, n: 0.5, grime: 0.9, out: true }) : null;
  const builtMat = real && !low ? sf(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), "plaster", { s: 0.42, k: 0.32, n: 0.35, grime: 0.55, out: true }) : houseMat;
  const lawnMat = (o) => real ? sf(matte(Object.assign({}, o, { map: null })), "grass", { s: 0.34, k: 0.8, n: 1.1, mix: true, out: true }) : null;
  const plainMat = matte({ vertexColors: true });
  const wallMat = (real ? (m) => sf(m, "plaster", { s: 0.3, k: 0.5, n: 0.5, grime: 0.9, out: true }) : (m) => m)(matte({ map: wallTex, vertexColors: true, emissiveMap: winTex, emissive: "#ffffff", emissiveIntensity: 0 }));
  const signMat = matte({ map: signTex, vertexColors: true, emissiveMap: signTex, emissive: "#ffffff", emissiveIntensity: 0 });
  const waterMat = low ? new THREE.MeshPhongMaterial({ color: "#5f93ad", shininess: 90, specular: "#cfe6f2" }) : new THREE.MeshStandardMaterial({ color: "#3f6a7c", roughness: 0.09, metalness: 0.35 });
  if (!low) {                                                  // ripples: a tiling normal map made from a few crossing waves
    const N = 256, data = new Uint8Array(N * N * 4), W = []; for (let k = 0; k < 22; k++) { const a = Math.round((Math.random() - 0.5) * 22), b = Math.round((Math.random() - 0.5) * 22); W.push([a, b, Math.random() * 6.283, 1 / (2 + Math.hypot(a, b))]); }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let dx = 0, dy = 0; for (const [a, b, p, m] of W) { const c = Math.cos((a * x + b * y) / N * 6.28319 + p) * m; dx += c * a; dy += c * b; }
      const l = Math.hypot(dx * 0.28, dy * 0.28, 1), o = (y * N + x) * 4; data[o] = 127.5 - dx * 0.28 / l * 127.5; data[o + 1] = 127.5 - dy * 0.28 / l * 127.5; data[o + 2] = 127.5 + 127.5 / l; data[o + 3] = 255;
    }
    const t = new THREE.DataTexture(data, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = ANISO; t.needsUpdate = true;
    waterMat.normalMap = t; waterMat.normalScale.set(0.55, 0.55);
  }
  const brickMat = real ? sf(matte({ vertexColors: true, color: "#9a5a41" }), "brick", { s: 0.55, k: 0.9, n: 1, out: true }) : matte({ map: brickTex, vertexColors: true });
  const lampMat = new THREE.MeshBasicMaterial({ color: "#d8d4c8" });
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, color: "#ffc27a", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });


  /* ---------------------------------------------------------------- foliage: cards cut out to leaves (left half of the atlas) or pine needles (right half) */
  const rnd = (a, b) => a + Math.random() * (b - a);
  const LEAF = [], NEEDLE = []; let drawReal = null;
  for (let i = 0; i < 260; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 108; LEAF.push([128 + Math.cos(a) * r, 128 + Math.sin(a) * r, rnd(0, 6.283), rnd(7, 13), rnd(0.72, 1)]); }
  for (let i = 0; i < 46; i++) { const t = i / 45, w = 8 + (1 - Math.abs(t - 0.3)) * 78; NEEDLE.push([256 + 14 + t * 228, w, rnd(0.72, 1)]); }
  const drawLeaves = (g, shade) => {
    for (const [x, y, a, s, v] of LEAF) {
      g.fillStyle = shade(v); g.save(); g.translate(x, y); g.rotate(a);
      g.beginPath(); g.moveTo(-s, 0); g.quadraticCurveTo(0, -s * 0.75, s, 0); g.quadraticCurveTo(0, s * 0.75, -s, 0); g.fill(); g.restore();
    }
    g.lineCap = "round";
    for (const [x, w, v] of NEEDLE) for (const s of [-1, 1]) { g.strokeStyle = shade(v); g.lineWidth = 5; g.beginPath(); g.moveTo(x, 128); g.lineTo(Math.min(508, x + w * 0.5), 128 + s * w); g.stroke(); }
    g.strokeStyle = shade(0.6); g.lineWidth = 7; g.beginPath(); g.moveTo(262, 128); g.lineTo(500, 128); g.stroke();
  };
  if (real) {                                                  // bushes and hedges: sprays of photographed leaves instead of drawn ones
    const spray = (g, im, f, n) => { g.filter = f; const r = (a) => { const s = Math.sin(a * 127.1) * 43758.5; return s - Math.floor(s); }; for (let i = 0; i < n; i++) { const a = i * 2.39996, d = Math.sqrt(i / n) * 74; g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(a + 1.57 + (r(i) - 0.5)); const k = 88 + r(i + 9) * 34; g.globalAlpha = 1; g.drawImage(im, -k / 2, -k * 0.75, k, k); g.restore(); } g.filter = "none"; };
    drawReal = (g, mask) => { spray(g, REAL.leaf.ash.img, mask ? "brightness(0) invert(1)" : "grayscale(0.75) brightness(2.1)", 34); const im = REAL.leaf.pine.img; g.filter = mask ? "brightness(0) invert(1)" : "grayscale(0.75) brightness(2.1)"; g.save(); g.translate(256, 128); g.rotate(Math.PI / 2); g.drawImage(im, -125, -256, 250, 256); g.restore(); g.filter = "none"; };
  }
  const grey = (v) => { const c = Math.round(255 * v); return "rgb(" + c + "," + c + "," + c + ")"; };
  const leafTex = canvasTex(512, 256, (g, w, h) => { g.fillStyle = drawReal ? "#8f9a80" : "#c2c2c2"; g.fillRect(0, 0, w, h); if (drawReal) drawReal(g, false); else drawLeaves(g, grey); });
  const leafA = canvasTex(512, 256, (g, w, h) => { g.fillStyle = "#000"; g.fillRect(0, 0, w, h); if (drawReal) drawReal(g, true); else drawLeaves(g, () => "#fff"); });
  leafA.colorSpace = THREE.NoColorSpace;
  // lit the same from both sides, glowing when the sun is behind, and moving a little in the wind
  function plantMat(o, sway) {
    const m = matte(Object.assign({ vertexColors: true, side: THREE.DoubleSide }, o));
    m.onBeforeCompile = (s) => {
      s.uniforms.airT = AIR.t;
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float airT;").replace("#include <begin_vertex>", "#include <begin_vertex>\n{ vec3 wp = ( modelMatrix * vec4( position, 1.0 ) ).xyz;\n#ifdef USE_INSTANCING\n wp += instanceMatrix[3].xyz;\n#endif\n float w = sin( airT * 1.7 + wp.x * 0.35 + wp.z * 0.28 ) + 0.5 * sin( airT * 3.1 + wp.x * 1.1 ); " + sway + " }");
      s.fragmentShader = s.fragmentShader
        .replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0"))
        .replace("#include <opaque_fragment>", "{ vec3 bl = normalize( vAir * mat3( viewMatrix ) ); outgoingLight += diffuseColor.rgb * airCol * ( pow( max( dot( bl, airDir ), 0.0 ), 3.0 ) * 0.6 + 0.07 ); }\n#include <opaque_fragment>");
    };
    m.customProgramCacheKey = () => "plant" + sway;
    return m;
  }
  const forest = real ? makeForest(REAL, { scene, plantMat, low }) : null;
  const leafMat = plantMat({ map: leafTex, alphaMap: leafA, alphaTest: 0.42 }, "transformed.xz += w * 0.035;");
  // one card: centre, size, orientation; normals lean out from `o`, the middle of the crown, so the crown shades as one round mass
  function leafCard(g, x, y, z, w, h, yaw, tilt, o, hex, needle) {
    const col = _c.set(hex), k = g.p.length / 3, cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const a = u * w / 2, b = v * h / 2, px = x + cy * a - sy * st * b, py = y + ct * b, pz = z + sy * a + cy * st * b;
      let nx = px - o[0], ny = (py - o[1]) * 0.8 + w * 0.25, nz = pz - o[2]; const l = Math.hypot(nx, ny, nz) || 1;
      g.p.push(px, py, pz); g.n.push(nx / l, ny / l, nz / l);
      const sh = 0.72 + 0.28 * Math.min(1, Math.max(0, (py - o[1]) / (w * 1.4) + 0.5)); g.c.push(col.r * sh, col.g * sh, col.b * sh);
      g.u.push((needle ? 0.5 : 0) + (u + 1) / 4 * 0.98 + 0.005, (v + 1) / 2);
    }
    g.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  function crown(g, x, y, z, rx, ry, n, size, hex, seed) {
    const o = [x, y - ry * 0.3, z];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, fy = 1 - 1.75 * t, rr = Math.sqrt(Math.max(0.05, 1 - fy * fy)), a = i * 2.39996 + seed * 6.283, j = 0.62 + hash(i, seed * 91, 5) * 0.3;
      leafCard(g, x + Math.cos(a) * rr * rx * j, y + fy * ry * j, z + Math.sin(a) * rr * rx * j, size, size, a + 1.57 + (hash(i, seed * 57, 6) - 0.5) * 1.4, (hash(i, seed * 33, 8) - 0.5) * 1.3, o, hex);
    }
  }

  /* ---------------------------------------------------------------- ground */
  const B = C.bounds, PAD = 4000;
  {
    const gw = B.x1 - B.x0 + PAD * 2, gh = B.y1 - B.y0 + PAD * 2;
    const geo = new THREE.PlaneGeometry(gw, gh); geo.rotateX(-Math.PI / 2);
    grassTex.repeat.set(gw / 45, gh / 45);
    const ground = new THREE.Mesh(geo, lawnMat({ color: "#7f8a52" }) || matte({ map: grassTex }));
    ground.position.set((B.x0 + B.x1) / 2, 0, (B.y0 + B.y1) / 2); ground.receiveShadow = true;
    scene.add(ground);
  }

  /* ---------------------------------------------------------------- foothills to the north, under forest (Haldwani sits where the Kumaon hills begin) */
  const HILL_Z = B.y0 - 400;
  function hillH(x, z) {
    const dn = HILL_Z - z; if (dn <= 0) return -30;
    const ridge = Math.abs(Math.sin(x * 0.0011 + Math.sin(z * 0.0007) * 2.1)) * 0.6 + Math.sin(x * 0.0031 + z * 0.002) * 0.25 + Math.sin(x * 0.009 - z * 0.006) * 0.08 + Math.sin(x * 0.021 + z * 0.017) * 0.035;
    const rise = Math.min(1, dn / 3000);
    return Math.max(-30, rise * rise * (700 + dn * 0.09) * (0.55 + ridge * 0.6) - 30);
  }
  {
    const x0 = B.x0 - 25000, x1 = B.x1 + 25000, depth = 16000, nx = low ? 150 : 420, nz = low ? 48 : 150;
    const geo = new THREE.PlaneGeometry(x1 - x0, depth, nx, nz); geo.rotateX(-Math.PI / 2);
    geo.translate((x0 + x1) / 2, 0, HILL_Z - depth / 2);
    const pos = geo.attributes.position, cols = [], tc = new THREE.Color();
    const forest = new THREE.Color("#3d5631"), scrub = new THREE.Color("#7b7a50"), rock = new THREE.Color("#8f8b7d");
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), h = hillH(x, z);
      pos.setY(i, h);
      const n = Math.sin(x * 0.013) * Math.sin(z * 0.011) + Math.sin(x * 0.041 + z * 0.033) * 0.3;
      tc.copy(forest).lerp(scrub, THREE.MathUtils.clamp(0.3 + n * 0.4, 0, 1)).lerp(rock, THREE.MathUtils.smoothstep(h, 900, 1700) * 0.7).offsetHSL(0, 0, Math.sin(x * 0.07 + z * 0.05) * 0.012);
      cols.push(tc.r, tc.g, tc.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    scene.add(new THREE.Mesh(geo, Object.assign(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: low }), { defines: { HILLS: 1 } })));
    // forest on the slopes
    const tGeo = new THREE.ConeGeometry(1, 1, 6); tGeo.translate(0, 0.5, 0);
    const N = low ? 1500 : 9000, STR = low ? 4 : 14, mat1 = Object.assign(new THREE.MeshLambertMaterial(), { defines: { HILLS: 1 } }), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), W = B.x1 - B.x0 + 16000;
    for (let s = 0; s < STR; s++) {                          // in strips, so the hills behind you cost nothing
      const K = Math.round(N / STR), inst = new THREE.InstancedMesh(tGeo, mat1, K); let n = 0;
      for (let tries = 0; tries < K * 4 && n < K; tries++) {
        const x = B.x0 - 8000 + (s + Math.random()) / STR * W, z = HILL_Z - 120 - Math.pow(Math.random(), 1.7) * 7500, h = hillH(x, z);
        if (h < 6 || h > 1450) continue;
        const k = 8 + Math.random() * 9; ps.set(x, h - 1.5, z); sc.set(k * 0.42, k, k * 0.42);
        m4.compose(ps, q, sc); inst.setMatrixAt(n, m4); inst.setColorAt(n, tc.set("#2c4527").offsetHSL(0, 0, (Math.random() - 0.5) * 0.05)); n++;
      }
      inst.count = n; if (n) { inst.computeBoundingSphere(); scene.add(inst); }
    }
  }

  /* ---------------------------------------------------------------- roads (all built up front, in 256 m chunks) */
  const ASPHALT = ["#5c5e61", "#5e6063", "#636568", "#686a6c", "#707173", "#7c7c7b"];
  const SHOULDER = "#b3a588";
  const roadChunks = [];
  {
    const CH = 256, map = new Map(), get = (x, z) => {
      const k = Math.floor(x / CH) + "," + Math.floor(z / CH);
      let g = map.get(k); if (!g) { g = new GB(); g.lamps = new GB(); g.pools = new GB(); g.cx = (Math.floor(x / CH) + 0.5) * CH; g.cz = (Math.floor(z / CH) + 0.5) * CH; map.set(k, g); }
      return g;
    };
    for (let i = 0; i < C.nSeg; i++) {
      const ax = S.ax[i], az = S.ay[i], bx = S.bx[i], bz = S.by[i], c = S.c[i], w = ROAD_W[c];
      const g = get((ax + bx) / 2, (az + bz) / 2), L = Math.hypot(bx - ax, bz - az);
      g.strip(ax, az, bx, bz, w + (c < 5 ? 2.6 : 1.2), 0.012, SHOULDER, w / 2 + 1, 0.1);
      g.strip(ax, az, bx, bz, w, 0.024 + (5 - c) * 0.007, ASPHALT[c], w / 2, 0.1);
      if (c <= 3 && L > 6) {                       // dashed centre line
        const ux = (bx - ax) / L, uz = (bz - az) / L;
        for (let t = 2; t + 3 < L - 1; t += 9) g.strip(ax + ux * t, az + uz * t, ax + ux * (t + 3), az + uz * (t + 3), c <= 1 ? 0.22 : 0.16, 0.07, "#e8e4d6", 0);
      }
      if (c <= 3 && L > 30) {                      // street lights: pole, arm over the road, lamp, and a pool of light at night
        const ux = (bx - ax) / L, uz = (bz - az) / L, step = c <= 1 ? 34 : 46, off = w / 2 + 1.3;
        for (let t = 12, k = 0; t < L - 4; t += step, k++) {
          const sg = c <= 1 && k % 2 ? -1 : 1, px = ax + ux * t - uz * off * sg, pz = az + uz * t + ux * off * sg;
          const tx = uz * sg, tz = -ux * sg;
          g.prism([[px - 0.1, pz - 0.1], [px + 0.1, pz - 0.1], [px + 0.1, pz + 0.1], [px - 0.1, pz + 0.1]], 0, 7.6, "#5d6166", "#5d6166");
          const ex = px + tx * 2.2, ez = pz + tz * 2.2;
          g.prism([[px - uz * 0.05, pz + ux * 0.05], [ex - uz * 0.05, ez + ux * 0.05], [ex + uz * 0.05, ez - ux * 0.05], [px + uz * 0.05, pz - ux * 0.05]], 7.45, 7.58, "#5d6166", "#5d6166");
          g.lamps.prism([[ex - ux * 0.35 - uz * 0.18, ez - uz * 0.35 + ux * 0.18], [ex + ux * 0.35 - uz * 0.18, ez + uz * 0.35 + ux * 0.18], [ex + ux * 0.35 + uz * 0.18, ez + uz * 0.35 - ux * 0.18], [ex - ux * 0.35 + uz * 0.18, ez - uz * 0.35 - ux * 0.18]], 7.3, 7.45, "#ffffff", "#ffffff");
          const R = 8;
          g.pools.quad([ex - R, 0.08, ez - R], [ex + R, 0.08, ez - R], [ex + R, 0.08, ez + R], [ex - R, 0.08, ez + R], [0, 1, 0], "#ffffff", [0, 0, 1, 0, 1, 1, 0, 1]);
        }
      }
    }
    map.forEach((g) => {
      const grp = new THREE.Group(), m = g.mesh(roadMat); m.receiveShadow = true; grp.add(m);
      if (!g.lamps.empty) grp.add(g.lamps.mesh(lampMat));
      if (!g.pools.empty) { const pm = g.pools.mesh(poolMat); pm.renderOrder = 1; pm.userData.pool = true; grp.add(pm); }
      grp.userData.c = [g.cx, g.cz]; scene.add(grp); roadChunks.push(grp);
    });
  }

  /* ---------------------------------------------------------------- river (wide stony bed, a narrow channel of water) and the railway */
  {
    const bed = new GB(), water = new GB(), rail = new GB();
    (C.M.rivers || []).forEach((r) => {
      for (let i = 0; i + 3 < r.length; i += 2) {
        bed.strip(r[i], r[i + 1], r[i + 2], r[i + 3], 70, 0.006, "#c9bea6", 35, 0.06);
        water.strip(r[i], r[i + 1], r[i + 2], r[i + 3], 26, 0.014, "#ffffff", 13, 0.14);
      }
    });
    (C.M.rail || []).forEach((r) => {
      for (let i = 0; i + 3 < r.length; i += 2) {
        const ax = r[i], az = r[i + 1], bx = r[i + 2], bz = r[i + 3], L = Math.hypot(bx - ax, bz - az) || 1, px = -(bz - az) / L, pz = (bx - ax) / L;
        rail.strip(ax, az, bx, bz, 4.2, 0.016, "#8c857a", 2.1, 0.2);
        for (const s of [-0.75, 0.75]) rail.strip(ax + px * s, az + pz * s, bx + px * s, bz + pz * s, 0.12, 0.16, "#4d4a46", 0.06);
      }
    });
    const bm = bed.mesh(roadMat); bm.receiveShadow = true; scene.add(bm);
    const wm = water.mesh(waterMat); wm.receiveShadow = true; scene.add(wm);
    const rm = rail.mesh(roadMat); rm.receiveShadow = true; scene.add(rm);
  }

  /* ---------------------------------------------------------------- buildings and trees: generated by game.js per 64 m cell, meshed here in 128 m chunks */
  const WALLS = ["#efe3cb", "#f0d7b0", "#e9c7bd", "#d8e1cc", "#cfdbe5", "#f2e6a4", "#e6d3e3", "#f6f4ee", "#e2c8a8", "#d6cfc1", "#f1c9a0", "#c9dccf",
    "#f4b8c5", "#9fd6cf", "#f7d774", "#bfe3b4", "#f2a98a", "#c7c2e8"];
  const BCH = 128, bChunks = new Map(), LOAD_R = low ? 360 : 700;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.26, 1, 6).toNonIndexed();
  const dishGeo = new THREE.SphereGeometry(1, 10, 3, 0, Math.PI * 2, 0, 1.0).rotateZ(-1.0).toNonIndexed();
  const TIN = ["#6f8aa3", "#8a8f96", "#9b5a3c", "#4f7a8a", "#7c7f84", "#a33b2f"];
  const _tc = new THREE.Color(), _tc2 = new THREE.Color();
  function addGeo(g, tpl, sx, sy, sz, tx, ty, tz, hex) {
    const p = tpl.attributes.position, n = tpl.attributes.normal, col = _c.set(hex), o = g.p.length / 3;
    for (let i = 0; i < p.count; i++) {
      g.p.push(p.getX(i) * sx + tx, p.getY(i) * sy + ty, p.getZ(i) * sz + tz);
      const nx = n.getX(i) / sx, ny = n.getY(i) / sy, nz = n.getZ(i) / sz, l = Math.hypot(nx, ny, nz) || 1;
      g.n.push(nx / l, ny / l, nz / l); g.c.push(col.r, col.g, col.b); g.u.push(0.5, 0.5); g.i.push(o + i);
    }
  }
  const AWNING = ["#2c6fb5", "#c0392b", "#2f7d45", "#e1a10f", "#7b4fa0", "#d35400"];
  function atlasRow(r) { return [1 - (r + 1) / 16, 1 - r / 16]; }
  // ground-floor shop on the side of the building that faces a bigger road: shutter or lit counter, awning, signboard
  function shopfront(shops, roofs, o, pts, h1, h2, h3) {
    if (h3 < 0.2) return;
    const nr = C.nearestSeg(o.x, o.y, 32); if (!nr || S.c[nr.i] > 3) return;
    const cx = o.x, cz = o.y, rx = nr.px - cx, rz = nr.py - cz;
    let best = -2, k = 0;
    for (let q = 0; q < 4; q++) { const a = pts[q], b = pts[(q + 1) % 4], mx = (a[0] + b[0]) / 2 - cx, mz = (a[1] + b[1]) / 2 - cz, d = (mx * rx + mz * rz) / ((Math.hypot(mx, mz) * Math.hypot(rx, rz)) || 1); if (d > best) { best = d; k = q; } }
    let a = pts[k], b = pts[(k + 1) % 4];
    const ex = b[0] - a[0], ez = b[1] - a[1], L = Math.hypot(ex, ez); if (L < 5) return;
    let nx = ez / L, nz = -ex / L; const mx = (a[0] + b[0]) / 2 - cx, mz = (a[1] + b[1]) / 2 - cz; if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
    if (ex * nz - ez * nx < 0) { const t = a; a = b; b = t; }
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    const P = (t, out) => [a[0] + ux * t + nx * out, a[1] + uz * t + nz * out];
    const open = h1 > 0.35, row = open ? atlasRow(15) : atlasRow(14);
    let p0 = P(0.4, 0.04), p1 = P(L - 0.4, 0.04);
    shops.quad([p0[0], 0.05, p0[1]], [p1[0], 0.05, p1[1]], [p1[0], 2.7, p1[1]], [p0[0], 2.7, p0[1]], [nx, 0, nz], "#ffffff", [0, row[0], 1, row[0], 1, row[1], 0, row[1]]);
    const sr = atlasRow(Math.floor(h2 * SHOPS.length)); p0 = P(0.3, 0.16); p1 = P(L - 0.3, 0.16);
    shops.quad([p0[0], 2.95, p0[1]], [p1[0], 2.95, p1[1]], [p1[0], 3.85, p1[1]], [p0[0], 3.85, p0[1]], [nx, 0, nz], "#ffffff", [0, sr[0], 1, sr[0], 1, sr[1], 0, sr[1]]);
    const aw = AWNING[Math.floor(h3 * 97) % AWNING.length], q0 = P(0.2, 0.05), q1 = P(L - 0.2, 0.05), q2 = P(L - 0.2, 1.5), q3 = P(0.2, 1.5);
    roofs.quad([q0[0], 2.85, q0[1]], [q1[0], 2.85, q1[1]], [q2[0], 2.4, q2[1]], [q3[0], 2.4, q3[1]], [nx * 0.3, 1, nz * 0.3], aw);
    roofs.quad([q0[0], 2.83, q0[1]], [q1[0], 2.83, q1[1]], [q2[0], 2.38, q2[1]], [q3[0], 2.38, q3[1]], [-nx * 0.3, -1, -nz * 0.3], aw);
  }
  const TINTS = ["#ffffff", "#eef5d8", "#dfeac6", "#fff6da", "#d7e6cf", "#f2ecc6"];
  function buildChunk(ix, iz) {
    const walls = new GB(), roofs = new GB(), green = new GB(), shops = new GB(), bricks = new GB(), leaf = new GB(), per = BCH / CELL, wood = [];
    for (let a = 0; a < per; a++) for (let b = 0; b < per; b++) {
      const cell = C.cell(ix * per + a, iz * per + b);
      for (const o of cell.b) {
        const h1 = hash(o.x, o.y), h2 = hash(o.x, o.y, 1), h3 = hash(o.x, o.y, 2), h4 = hash(o.x, o.y, 3), h5 = hash(o.x, o.y, 4);
        const floors = o.tall ? 3 + Math.floor(h1 * 4) : 1 + Math.floor(h1 * 2.6);
        const hw = o.w / 2, hd = o.h / 2, ca = o.ca, sa = o.sa;
        const at = (lx, lz) => [o.x + lx * ca - lz * sa, o.y + lx * sa + lz * ca];
        const box4 = (x0, z0, x1, z1) => [at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)];
        const pts = box4(-hw, -hd, hw, hd);
        const wall = WALLS[Math.floor(h2 * WALLS.length)];
        // Haldwani house types: flat RCC roof (most), a single-storey house under a tin roof, or a top floor still in bare brick
        const style = floors === 1 && h4 < 0.4 ? "tin" : floors >= 2 && h4 > 0.75 ? "brick" : "flat";
        const Hb = style === "brick" ? (floors - 1) * 3.2 + 0.3 : floors * 3.2 + 0.3;
        roofs.prism(box4(-hw - 0.08, -hd - 0.08, hw + 0.08, hd + 0.08), 0, 0.45, "#8c877c", null);        // plinth
        walls.prism(pts, 0, Hb, wall, null, [Math.floor(h1 * 4) / 4, Math.floor(h3 * 4) / 4]);
        shopfront(shops, roofs, o, pts, h1, h2, h3);
        if (style === "tin") {
          const tin = TIN[Math.floor(h5 * TIN.length)], ov = 0.45, rise = 1.1 + Math.min(o.w, o.h) * 0.06;
          const alongX = o.w >= o.h, rh = alongX ? hd + ov : hw + ov, rl = alongX ? hw + ov : hd + ov;
          const P = (u, v, y) => { const q = alongX ? at(u, v) : at(v, u); return [q[0], y, q[1]]; };
          for (const sgn of [-1, 1]) {
            const nrm = alongX ? [-sa * sgn * 0.6, 1, ca * sgn * 0.6] : [ca * sgn * 0.6, 1, sa * sgn * 0.6];
            roofs.quad(P(-rl, sgn * rh, Hb - 0.15), P(rl, sgn * rh, Hb - 0.15), P(rl, 0, Hb + rise), P(-rl, 0, Hb + rise), nrm, tin);
            roofs.quad(P(sgn * (rl - ov), -rh + ov, Hb), P(sgn * (rl - ov), rh - ov, Hb), P(sgn * (rl - ov), 0, Hb + rise - 0.1), P(sgn * (rl - ov), 0, Hb + rise - 0.1), alongX ? [ca * sgn, 0, sa * sgn] : [-sa * sgn, 0, ca * sgn], wall);
          }
        } else {
          roofs.prism(pts, Hb, Hb + 0.12, "#a9a397", "#bdb7ab");
          if (style === "brick") {
            // unfinished top floor: brick walls part way up, concrete columns with steel rods sticking out
            const Ht = Hb + 2.1;
            bricks.prism(box4(-hw + 0.1, -hd + 0.1, hw - 0.1, hd - 0.1), Hb + 0.12, Ht, "#ffffff", null, true);
            for (const [cx2, cz2] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) {
              const sx = cx2 < 0 ? 0.35 : -0.35, sz = cz2 < 0 ? 0.35 : -0.35, c0 = at(cx2 + sx, cz2 + sz);
              roofs.prism([[c0[0] - 0.22, c0[1] - 0.22], [c0[0] + 0.22, c0[1] - 0.22], [c0[0] + 0.22, c0[1] + 0.22], [c0[0] - 0.22, c0[1] + 0.22]], Hb, Hb + 3.0, "#b9b4a8", "#b9b4a8");
              for (const [rx, rz] of [[-0.1, -0.1], [0.1, 0.1], [0.1, -0.1]]) roofs.prism([[c0[0] + rx - 0.02, c0[1] + rz - 0.02], [c0[0] + rx + 0.02, c0[1] + rz - 0.02], [c0[0] + rx + 0.02, c0[1] + rz + 0.02], [c0[0] + rx - 0.02, c0[1] + rz + 0.02]], Hb + 3.0, Hb + 3.8, "#5a3e2b", null);
            }
          } else {
            for (const e of [box4(-hw, -hd, hw, -hd + 0.25), box4(-hw, hd - 0.25, hw, hd), box4(-hw, -hd, -hw + 0.25, hd), box4(hw - 0.25, -hd, hw, hd)]) roofs.prism(e, Hb, Hb + 0.9, wall, wall);
            if (h3 < 0.55) {                                 // black rooftop water tank on a stand
              const t = at((h1 - 0.5) * (o.w - 3), (h2 - 0.5) * (o.h - 3));
              roofs.prism([[t[0] - 0.7, t[1] - 0.7], [t[0] + 0.7, t[1] - 0.7], [t[0] + 0.7, t[1] + 0.7], [t[0] - 0.7, t[1] + 0.7]], Hb, Hb + 0.5, "#6b6b6b", "#6b6b6b");
              roofs.prism(ring(t[0], t[1], 0.7, 10), Hb + 0.5, Hb + 1.7, "#202224", "#2a2c2e");
            }
            if (h3 > 0.7 && o.w > 9 && o.h > 9) {            // stair room (mumty)
              const sx = box4(hw - 3.2, -hd + 0.4, hw - 0.4, -hd + 3.2);
              walls.prism(sx, Hb, Hb + 2.6, wall, null, true); roofs.prism(sx, Hb + 2.6, Hb + 2.75, "#a9a397", "#bdb7ab");
            }
            if (h5 < 0.28) {                                 // satellite dish
              const d = at(-hw + 1.2, hd - 1.2);
              addGeo(roofs, dishGeo, 0.45, 0.45, 0.45, d[0], Hb + 1.25, d[1], "#e8e6e0");
              roofs.prism([[d[0] - 0.04, d[1] - 0.04], [d[0] + 0.04, d[1] - 0.04], [d[0] + 0.04, d[1] + 0.04], [d[0] - 0.04, d[1] + 0.04]], Hb, Hb + 1.1, "#777", null);
            } else if (h5 > 0.86 && o.w > 8) {               // solar water heater
              const a0 = at(-hw + 1, -hd + 1.2), a1 = at(-hw + 3, -hd + 1.2), b0 = at(-hw + 1, -hd + 2.6), b1 = at(-hw + 3, -hd + 2.6);
              roofs.quad([a0[0], Hb + 0.4, a0[1]], [a1[0], Hb + 0.4, a1[1]], [b1[0], Hb + 1.5, b1[1]], [b0[0], Hb + 1.5, b0[1]], [0, 1, 0], "#1d2c4a");
            }
          }
        }
        // compound wall and gate in the residential lanes
        if (h5 > 0.3 && h5 < 0.8) {
          const nr = C.nearestSeg(o.x, o.y, 30);
          if (nr && S.c[nr.i] >= 4) {
            const e = 1.2, x0 = -hw - e, x1 = hw + e, z0 = -hd - e, z1 = hd + e, t = 0.2, Hw = 1.5, wc = h2 > 0.5 ? "#d9d2c3" : wall;
            const dx = nr.px - o.x, dz = nr.py - o.y, lx = dx * ca + dz * sa, lz = -dx * sa + dz * ca;
            const side = Math.abs(lx) / (hw || 1) > Math.abs(lz) / (hd || 1) ? (lx > 0 ? "E" : "W") : (lz > 0 ? "S" : "N");
            const seg = (name, a0, a1, b0, b1, horiz) => {
              if (name !== side) { roofs.prism(horiz ? box4(a0, b0, a1, b1) : box4(a0, b0, a1, b1), 0, Hw, wc, wc); return; }
              const mid = horiz ? (a0 + a1) / 2 : (b0 + b1) / 2, g = 1.6;
              if (horiz) { roofs.prism(box4(a0, b0, mid - g, b1), 0, Hw, wc, wc); roofs.prism(box4(mid + g, b0, a1, b1), 0, Hw, wc, wc); roofs.prism(box4(mid - g, b0 + 0.06, mid + g, b1 - 0.06), 0.05, Hw + 0.1, "#2f4a3a", "#2f4a3a"); }
              else { roofs.prism(box4(a0, b0, a1, mid - g), 0, Hw, wc, wc); roofs.prism(box4(a0, mid + g, a1, b1), 0, Hw, wc, wc); roofs.prism(box4(a0 + 0.06, mid - g, a1 - 0.06, mid + g), 0.05, Hw + 0.1, "#2f4a3a", "#2f4a3a"); }
            };
            seg("N", x0, x1, z0, z0 + t, true); seg("S", x0, x1, z1 - t, z1, true);
            seg("W", x0, x0 + t, z0, z1, false); seg("E", x1 - t, x1, z0, z1, false);
          }
        }
      }
      for (const t of cell.t) {
        const r = t.r * 0.95, kind = hash(t.x, t.y, 9), base = _tc.set(t.g).offsetHSL((kind - 0.5) * 0.04, -0.04, (hash(t.x, t.y, 7) - 0.5) * 0.08 - 0.04);
        if (forest) { const b = hash(t.x, t.y, 12), T = kind < 0.2 ? ["slim", 5 + r * 2.6, 1.15] : kind < 0.27 ? ["pine", 5 + r * 2.2, 0.9] : kind < 0.62 ? ["oak", 2.2 + r * 2.1, 1.15] : ["ash", 2 + r * 2.1, 1]; wood.push({ x: t.x, z: t.y, k: T[0], h: T[1] * (0.88 + b * 0.24), w: T[2], a: b * 40, c: TINTS[(b * TINTS.length) | 0] }); continue; }
        if (kind < 0.18) {                                   // eucalyptus / poplar: tall, slim, pale trunk
          const th = 4.5 + r;
          addGeo(green, trunkGeo, 0.8, th + r * 1.6, 0.8, t.x, (th + r * 1.6) / 2, t.y, "#cfc4ad");
          crown(leaf, t.x, th + r * 1.1, t.y, r * 0.7, r * 2, low ? 8 : 15, r * 1.15, base, kind * 5);
        } else if (kind < 0.32) {                            // pine: tiers of drooping branches
          const H = 5 + r * 2.2, tiers = low ? 5 : 8;
          addGeo(green, trunkGeo, 0.9, H, 0.9, t.x, H / 2, t.y, "#5d4632");
          for (let k = 0; k < tiers; k++) {
            const f = k / (tiers - 1), L = r * (1.25 - f * 0.95), y = 1.6 + f * (H - 1.4), n = low ? 4 : 6;
            for (let q = 0; q < n; q++) {                    // each branch is a needle card reaching out from the trunk
              const a = q / n * 6.283 + k * 0.7 + kind * 20, ca = Math.cos(a), sa = Math.sin(a), i0 = leaf.p.length / 3, c = _tc2.set("#4a6b3c").offsetHSL(0, 0, f * 0.05 - 0.02), w = L * 0.42;
              for (const [u, v] of [[0, -1], [1, -1], [1, 1], [0, 1]]) { leaf.p.push(t.x + ca * u * L - sa * v * w, y - u * L * 0.32, t.y + sa * u * L + ca * v * w); leaf.n.push(ca * 0.5, 0.75, sa * 0.5); leaf.c.push(c.r, c.g, c.b); leaf.u.push(0.51 + u * 0.48, (v + 1) / 2); }
              leaf.i.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
            }
          }
        } else {                                             // mango / sal: a broad, dense crown
          const th = 1.6 + r * 0.5;
          addGeo(green, trunkGeo, 1.2, th + r * 0.6, 1.2, t.x, (th + r * 0.6) / 2, t.y, "#6d5640");
          crown(leaf, t.x, th + r * 0.85, t.y, r * 1.12, r * 0.95, low ? 13 : 30, r * 1.15, base, kind * 7);
        }
      }
    }
    const grp = new THREE.Group();
    [[walls, wallMat], [roofs, houseMat || plainMat], [green, plainMat], [leaf, leafMat], [shops, signMat], [bricks, brickMat]].forEach(([g, m]) => { if (g.empty) return; const me = g.mesh(m); me.castShadow = me.receiveShadow = true; grp.add(me); });
    if (forest) forest.add(ix + "," + iz, wood, grp);
    scene.add(grp);
    return grp;
  }
  let lastCx = Infinity, lastCz = Infinity;
  function streamChunks(x, z, budgetMs) {
    const t0 = performance.now(), want = [];
    const r = Math.ceil(LOAD_R / BCH), cx = Math.floor(x / BCH), cz = Math.floor(z / BCH);
    for (let i = cx - r; i <= cx + r; i++) for (let j = cz - r; j <= cz + r; j++) {
      const d = Math.hypot((i + 0.5) * BCH - x, (j + 0.5) * BCH - z);
      if (d < LOAD_R && !bChunks.has(i + "," + j)) want.push([d, i, j]);
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, i, j] of want) { bChunks.set(i + "," + j, buildChunk(i, j)); if (performance.now() - t0 > budgetMs) break; }
    // free chunks that are well behind us
    if (Math.hypot(x - lastCx, z - lastCz) > 64) {
      lastCx = x; lastCz = z;
      bChunks.forEach((g, k) => {
        const [i, j] = k.split(",").map(Number);
        if (Math.hypot((i + 0.5) * BCH - x, (j + 0.5) * BCH - z) > LOAD_R + 260) { scene.remove(g); g.traverse((m) => m.geometry && m.geometry.dispose()); bChunks.delete(k); if (forest) forest.remove(k); }
      });
    }
  }


  /* ---------------------------------------------------------------- grass and bushes around you: a patch that wraps as you move, kept off roads, houses, river and rails */
  const wet = []; (C.M.rivers || []).forEach((r) => wet.push([r, 36])); (C.M.rail || []).forEach((r) => wet.push([r, 3.4]));
  function openGround(x, y, m) {
    if (C.campus && C.campus.reserved(x, y, m + 1)) return false;      // mown lawns and paving
    const n = C.nearestSeg(x, y, 14); if (n && n.d < ROAD_W[S.c[n.i]] / 2 + 1.5 + m) return false;
    let ok = true; C.forNearBuildings(x, y, 0, (b) => { if (ok) { const dx = x - b.x, dy = y - b.y; if (Math.abs(dx * b.ca + dy * b.sa) < b.w / 2 + 1.5 + m && Math.abs(-dx * b.sa + dy * b.ca) < b.h / 2 + 1.5 + m) ok = false; } });
    if (!ok) return false;
    for (const [r, w] of wet) for (let i = 0; i + 3 < r.length; i += 2) {
      const ax = r[i], ay = r[i + 1], bx = r[i + 2], by = r[i + 3];
      if (x < Math.min(ax, bx) - w || x > Math.max(ax, bx) + w || y < Math.min(ay, by) - w || y > Math.max(ay, by) + w) continue;
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - ax - dx * t, y - ay - dy * t) < w) return false;
    }
    return true;
  }
  const patches = [];
  // the patch is cut into tiles: each tile moves as one, keeps only the plants that really stand there, and is skipped when it is out of view
  function patch(geo, m, N, size, margin, scale, cols, shadow, open) {
    const T = N > 2000 ? 6 : 3, per = Math.ceil(N / T / T), cell = size / T, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color(), tiles = [];
    for (let i = 0; i < T * T; i++) {
      const im = new THREE.InstancedMesh(geo, m, per), P = []; im.setColorAt(0, c.set("#ffffff")); im.count = 0; im.castShadow = !!shadow; im.receiveShadow = true; im.boundingSphere = new THREE.Sphere(new THREE.Vector3(), cell * 0.75 + 2); scene.add(im);
      for (let k = 0; k < per; k++) { const d = new THREE.Color(pick2(cols)).offsetHSL(0, 0, rnd(-0.04, 0.04)); P.push([(Math.random() - 0.5) * cell, (Math.random() - 0.5) * cell, rnd(scale[0], scale[1]), Math.random() * 6.283, d]); }
      tiles.push({ im, P, x: (i % T + 0.5) * cell, z: ((i / T | 0) + 0.5) * cell, ax: NaN, az: NaN, at: 0, n: 0 });
    }
    patches.push({ share: 1, go(x, z) {
      let left = low ? 260 : 900; const want = Math.round(per * this.share);
      for (const t of tiles) {
        const ax = t.x + Math.round((x - t.x) / size) * size, az = t.z + Math.round((z - t.z) / size) * size;
        if (ax !== t.ax || az !== t.az || t.want !== want) { t.ax = ax; t.az = az; t.want = want; t.at = t.n = 0; t.im.count = 0; t.im.boundingSphere.center.set(ax, 0.5, az); }
        if (t.at >= want || left <= 0) continue;              // a few hundred plants a frame, so moving quickly never stutters
        for (; t.at < want && left > 0; t.at++, left--) {
          const p = t.P[t.at], wx = ax + p[0], wz = az + p[1], k = p[2]; if (!(open || openGround)(wx, wz, margin)) continue;
          m4.compose(pos.set(wx, 0, wz), q.setFromAxisAngle(up, p[3]), sc.set(k, k * (0.8 + (t.at % 7) * 0.07), k)); t.im.setMatrixAt(t.n, m4); t.im.setColorAt(t.n++, p[4]);
        }
        t.im.count = t.n; t.im.instanceMatrix.needsUpdate = t.im.instanceColor.needsUpdate = true; t.im.visible = t.n > 0;
      }
    } });
  }
  function pick2(l) { return l[(Math.random() * l.length) | 0]; }
  {
    const g = new GB();                                      // a tuft: thin blades bending outwards
    for (let b = 0; b < 14; b++) {
      const a = b * 2.4, h = rnd(0.16, 0.36), lean = rnd(0.04, 0.2), ca = Math.cos(a), sa = Math.sin(a), r = rnd(0.02, 0.34), w = 0.011, o = g.p.length / 3;
      const v = [[r, 0, -w], [r, 0, w], [r + lean * 0.4, h * 0.6, -w * 0.7], [r + lean * 0.4, h * 0.6, w * 0.7], [r + lean, h, 0]];
      v.forEach(([d, y, s]) => { g.p.push(ca * d - sa * s, y, sa * d + ca * s); g.n.push(ca * 0.25, 0.95, sa * 0.25); const t = 0.6 + y * 1.2; g.c.push(t, t, t); g.u.push(0, y); });
      g.i.push(o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 4);
    }
    const tuft = g.mesh(plainMat).geometry;
    patch(tuft, plantMat({}, "transformed.xz += w * 0.1 * position.y;"), low ? 900 : 13000, low ? 40 : 72, 0, [0.7, 1.7], ["#8fa04e", "#7d9446", "#a3a356", "#b9a864", "#6f8a42"], false);
    const b = new GB();
    for (let k = 0; k < 9; k++) { const a = k * 2.4, d = k ? 0.34 : 0; leafCard(b, Math.cos(a) * d, 0.42 + (k % 3) * 0.16, Math.sin(a) * d, 0.95, 0.95, a + 1.57, (k % 3 - 1) * 0.5, [0, 0.1, 0], "#ffffff"); }
    patch(b.mesh(leafMat).geometry, leafMat, low ? 60 : 460, low ? 90 : 170, 1.2, [0.7, 1.9], real ? ["#5d7a3a", "#4f6d33", "#6d7f40", "#74793f"] : ["#6d8a44", "#5d7a3c", "#7f8f4a", "#8a8c4c"], !low);
    const LW = C.campus && C.campus.lawns;
    if (LW && real) {                                        // the mown lawns: short blades, thick on the ground around you
      const t = new GB(); for (let b = 0; b < 16; b++) { const a = b * 2.4, h = rnd(0.045, 0.1), lean = rnd(0.01, 0.06), ca = Math.cos(a), sa = Math.sin(a), r = Math.sqrt(b / 16) * 0.17, w = 0.006, o = t.p.length / 3; [[r, 0, -w], [r, 0, w], [r + lean, h, 0]].forEach(([d, y, s]) => { t.p.push(ca * d - sa * s, y, sa * d + ca * s); t.n.push(ca * 0.2, 0.95, sa * 0.2); const c = 0.55 + y * 5; t.c.push(c, c, c); t.u.push(0, y); }); t.i.push(o, o + 1, o + 2); }
      const bb = LW.map((l) => [Math.min(...l.map((p) => p[0])), Math.min(...l.map((p) => p[1])), Math.max(...l.map((p) => p[0])), Math.max(...l.map((p) => p[1]))]);
      const onLawn = (x, y) => LW.some((l, i) => { const q = bb[i]; if (x < q[0] || x > q[2] || y < q[1] || y > q[3]) return false; let c = false; for (let a = 0, b = l.length - 1; a < l.length; b = a++) if ((l[a][1] > y) !== (l[b][1] > y) && x < (l[b][0] - l[a][0]) * (y - l[a][1]) / (l[b][1] - l[a][1]) + l[a][0]) c = !c; return c; });
      patch(t.mesh(plainMat).geometry, plantMat({}, "transformed.xz += w * 0.06 * position.y;"), low ? 700 : 14000, low ? 16 : 30, 0, [0.8, 1.5], ["#7d9645", "#6f8b3d", "#8a9c4c", "#97a055"], false, C.campus.grounds ? (x, y) => onLawn(x, y) && !C.campus.grounds.paved(x, y) : onLawn);
    }
  }

  /* ---------------------------------------------------------------- landmarks: name boards on poles */
  const KIND_COL = { campus: "#7B2230", station: "#1E2E48", bus: "#1E2E48", sight: "#b06a10", fun: "#6a3d8f", hospital: "#c0392b", college: "#2f6b4f", police: "#1d4e89", market: "#b06a10", pin: "#7B2230" };
  function labelSprite(text, bg) {
    const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true }), F = "600 40px 'Public Sans', system-ui, sans-serif";
    g.font = F; const w = Math.ceil(g.measureText(text).width) + 44; c.width = w; c.height = 64;
    g.font = F; g.fillStyle = bg; g.fillRect(0, 0, w, 64); g.fillStyle = "#fff"; g.textBaseline = "middle"; g.fillText(text, 22, 34);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, sizeAttenuation: false, depthTest: true, fog: false }));
    s.scale.set(0.036 * w / 64, 0.036, 1); s.center.set(0.5, 0);
    return s;
  }
  const labels = [];
  C.targets.forEach((t) => {
    if (t.kind === "area") return;
    const col = KIND_COL[t.kind] || "#1E2E48", grp = new THREE.Group();
    const s = labelSprite(t.name, col); s.position.y = 18; grp.add(s);
    grp.position.set(t.x, 0, t.y); scene.add(grp); labels.push(grp);
  });

  /* ---------------------------------------------------------------- destination beacon and GPS route ribbon */
  const beacon = new THREE.Group();
  {
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 120, 32, 1, true), new THREE.MeshBasicMaterial({ color: "#ff5c7a", map: beamTex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    beam.position.y = 60; beacon.add(beam);
    const ringM = new THREE.Mesh(new THREE.RingGeometry(9, 11, 48), new THREE.MeshBasicMaterial({ color: "#ff5c7a", transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
    ringM.rotation.x = -Math.PI / 2; ringM.position.y = 0.12; beacon.add(ringM); beacon.userData.ring = ringM;
    beacon.visible = false; scene.add(beacon);
  }
  const routeMat = new THREE.MeshBasicMaterial({ color: "#ff4d6d", map: chevronTex, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
  chevronTex.repeat.set(1, 1);
  let routeMesh = null, routeRef = null;
  function buildRoute(r) {
    if (routeMesh) { scene.remove(routeMesh); routeMesh.geometry.dispose(); routeMesh = null; }
    if (!r || !r.pts || r.pts.length < 2) return;
    const P = r.pts, pos = [], uv = [], idx = [], w = r.foot ? 0.28 : 1.7, hy = 0.09 + (r.y || 0), us = r.foot ? 0.9 : 5; let acc = 0;
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
      let dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      if (i) acc += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
      pos.push(P[i][0] - dz * w, hy, P[i][1] + dx * w, P[i][0] + dz * w, hy, P[i][1] - dx * w);
      uv.push(acc / us, 0, acc / us, 1);
      if (i) { const o = i * 2; idx.push(o - 2, o - 1, o, o - 1, o + 1, o); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    routeMesh = new THREE.Mesh(g, routeMat); routeMesh.renderOrder = 2; routeMesh.frustumCulled = false; scene.add(routeMesh);
  }

  /* ---------------------------------------------------------------- vehicles */
  const matCache = new Map();
  function mat(hex, kind) {
    const k = hex + (kind || ""); let m = matCache.get(k); if (m) return m;
    if (kind === "paint") m = low ? new THREE.MeshPhongMaterial({ color: hex, shininess: 70, specular: "#666" }) : new THREE.MeshPhysicalMaterial({ color: hex, metalness: 0.15, roughness: 0.5, clearcoat: 0.7, clearcoatRoughness: 0.08, envMapIntensity: 0.65 });
    else if (kind === "pane") m = new THREE.MeshPhysicalMaterial({ color: "#0d1217", roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.6, depthWrite: false, envMapIntensity: 1.4 });
    else if (kind === "glass") m = low ? new THREE.MeshPhongMaterial({ color: hex, shininess: 100, specular: "#aaa" }) : new THREE.MeshPhysicalMaterial({ color: hex, metalness: 0.1, roughness: 0.12, clearcoat: 0.6, clearcoatRoughness: 0.12, envMapIntensity: 1.5 });
    else if (kind === "chrome") m = low ? new THREE.MeshPhongMaterial({ color: hex, shininess: 120, specular: "#fff" }) : new THREE.MeshStandardMaterial({ color: hex, metalness: 1, roughness: 0.22 });
    else if (kind === "glow") m = new THREE.MeshBasicMaterial({ color: hex });
    else m = matte({ color: hex });
    matCache.set(k, m); return m;
  }
  const BOX = new THREE.BoxGeometry(1, 1, 1);
  // [geometry, colour] pairs -> one vertex-coloured geometry, so a person or a wheel is a handful of draws
  function paintJoin(list) {
    const p = [], n = [], c = [];
    for (const [g0, hex] of list) {
      const g = g0.index ? g0.toNonIndexed() : g0, a = g.attributes, col = _c.set(hex);
      for (let i = 0; i < a.position.count; i++) { p.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i)); n.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i)); c.push(col.r, col.g, col.b); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    return g;
  }
  const WHEEL = new THREE.CylinderGeometry(1, 1, 1, 14); WHEEL.rotateX(Math.PI / 2);
  function box(parent, sx, sy, sz, x, y, z, m, shadow) { const b = new THREE.Mesh(BOX, m); b.scale.set(sx, sy, sz); b.position.set(x, y, z); if (shadow !== false) b.castShadow = true; parent.add(b); return b; }
  const WHEEL3 = !low ? makeWheelGeo(paintJoin) : paintJoin([[WHEEL, "#1d1e20"], [new THREE.CylinderGeometry(0.62, 0.62, 1.04, 14).rotateX(Math.PI / 2), "#b9bdc3"], [new THREE.BoxGeometry(1.1, 0.16, 1.05), "#54585e"], [new THREE.BoxGeometry(0.16, 1.1, 1.05), "#54585e"], [new THREE.CylinderGeometry(0.16, 0.16, 1.07, 8).rotateX(Math.PI / 2), "#2a2b2e"]]);
  function wheel(parent, r, w, x, z) { const p = new THREE.Group(); p.position.set(x, r, z); const m = new THREE.Mesh(WHEEL3, plainMat); m.scale.set(r, r, w); p.add(m); parent.add(p); p.userData.spin = m; return p; }
  // vehicles face +x; the model's +z is its right-hand side
  // a box whose top face is smaller than its bottom (and can be shifted back): car bodies and cabins
  const taperCache = new Map();
  function taper(lb, wb, lt, wt, h, shift) {
    const k = [lb, wb, lt, wt, h, shift].map((v) => v.toFixed(2)).join(); let g = taperCache.get(k); if (g) return g;
    const b = [[-lb / 2, 0, -wb / 2], [lb / 2, 0, -wb / 2], [lb / 2, 0, wb / 2], [-lb / 2, 0, wb / 2]];
    const t = [[-lt / 2 + shift, h, -wt / 2], [lt / 2 + shift, h, -wt / 2], [lt / 2 + shift, h, wt / 2], [-lt / 2 + shift, h, wt / 2]];
    const f = [[b[0], b[1], t[1], t[0]], [b[1], b[2], t[2], t[1]], [b[2], b[3], t[3], t[2]], [b[3], b[0], t[0], t[3]], [t[0], t[1], t[2], t[3]], [b[3], b[2], b[1], b[0]]];
    const pos = [];
    f.forEach((q) => { pos.push(...q[0], ...q[2], ...q[1], ...q[0], ...q[3], ...q[2]); });
    g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    taperCache.set(k, g); return g;
  }
  const PLANE = new THREE.PlaneGeometry(1, 1); PLANE.rotateX(-Math.PI / 2);
  const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.75 });
  function blob(root, l, w) { const m = new THREE.Mesh(PLANE, blobMat); m.scale.set(l, 1, w); m.position.y = 0.03; m.renderOrder = 1; root.add(m); }
  function part(parent, geo, m, x, y, z) { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.castShadow = true; parent.add(me); return me; }
  // join solid pieces into one mesh and smooth every edge gentler than ~40 degrees, like pressed steel
  function fuse(list) {
    const pos = [];
    list.forEach((g) => { const p = (g.index ? g.toNonIndexed() : g).attributes.position; for (let i = 0; i < p.array.length; i++) pos.push(p.array[i]); });
    const n = pos.length / 9, fn = [], at = new Map(), K = (i) => Math.round(pos[i] * 500) + "," + Math.round(pos[i + 1] * 500) + "," + Math.round(pos[i + 2] * 500);
    for (let t = 0; t < n; t++) {
      const o = t * 9, ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2], bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
      const c = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx], l = Math.hypot(c[0], c[1], c[2]) || 1; fn.push([c[0] / l, c[1] / l, c[2] / l, l]);
      for (let v = 0; v < 3; v++) { const k = K(o + v * 3); let a = at.get(k); if (!a) at.set(k, (a = [])); a.push(t); }
    }
    const nor = [];
    for (let t = 0; t < n; t++) for (let v = 0; v < 3; v++) {
      const f = fn[t]; let x = 0, y = 0, z = 0;
      for (const q of at.get(K(t * 9 + v * 3))) { const g = fn[q]; if (f[0] * g[0] + f[1] * g[1] + f[2] * g[2] > 0.76) { x += g[0] * g[3]; y += g[1] * g[3]; z += g[2] * g[3]; } }
      const l = Math.hypot(x, y, z) || 1; nor.push(x / l, y / l, z / l);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); return g;
  }
  const slab = (sx, sy, sz, x, y, z) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
  const carGeo = new Map();
  function carShape(len, wid) {
    const key = len.toFixed(2) + "," + wid.toFixed(2); let out = carGeo.get(key); if (out) return out;
    const l = len / 2, wx = len * 0.31, hatch = len < 4, rear = hatch ? -l * 0.94 : -l * 0.8, seg = low ? 2 : 4;
    const ext = (s, w, bev, lean) => {
      const g = new THREE.ExtrudeGeometry(s, { depth: w - bev * 2, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev * 0.8, bevelOffset: -bev * 0.8, bevelSegments: seg, curveSegments: low ? 6 : 10 });
      g.translate(0, 0, -(w - bev * 2) / 2);
      if (lean) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0.95) p.setZ(i, p.getZ(i) * (1 - (y - 0.95) * lean)); } }
      return g;
    };
    const b = new THREE.Shape();                                                     // side view: bumpers, bonnet, boot and wheel arches
    b.moveTo(-l + 0.08, 0.3); b.quadraticCurveTo(-l - 0.01, 0.34, -l, 0.55); b.lineTo(-l + 0.03, 0.82); b.quadraticCurveTo(-l + 0.05, 0.99, -l + 0.24, 1.0);
    b.lineTo(l * 0.36, 0.99); b.quadraticCurveTo(l * 0.75, 0.95, l - 0.2, 0.82); b.quadraticCurveTo(l - 0.02, 0.75, l, 0.56); b.quadraticCurveTo(l, 0.34, l - 0.1, 0.28);
    b.lineTo(wx + 0.43, 0.28); b.absarc(wx, 0.33, 0.43, -0.1, Math.PI + 0.1, false); b.lineTo(-wx + 0.43, 0.28); b.absarc(-wx, 0.33, 0.43, -0.1, Math.PI + 0.1, false); b.closePath();
    const A = [l * 0.44, 0.96], T1 = [l * 0.06, 1.44], T0 = [rear + (hatch ? 0.22 : 0.5), 1.42], R = [rear, 0.96];
    const cab = new THREE.Shape(); cab.moveTo(...R); cab.quadraticCurveTo(T0[0] - 0.16, 1.38, T0[0], T0[1]); cab.quadraticCurveTo((T0[0] + T1[0]) / 2, 1.5, T1[0], T1[1]); cab.quadraticCurveTo(T1[0] + 0.14, 1.39, A[0], A[1]); cab.closePath();
    const frame = new THREE.Shape(cab.getPoints(10)), mid = (T0[0] + T1[0]) / 2 + 0.08;  // painted pillars: the cabin outline with the side windows cut out
    const win = (pts) => { const h = new THREE.Path(); h.moveTo(...pts[0]); pts.slice(1).forEach((p) => h.lineTo(...p)); h.closePath(); frame.holes.push(h); };
    win([[mid + 0.05, 1.02], [mid + 0.05, 1.38], [T1[0] - 0.02, 1.37], [A[0] - 0.2, 1.02]]);
    win([[mid - 0.05, 1.02], [R[0] + 0.3, 1.02], [T0[0] + 0.06, 1.36], [mid - 0.05, 1.38]]);
    const cw = wid * 0.9, side = (z) => ext(frame, 0.04, 0, 0).translate(0, 0, z);
    const pillars = [side(cw / 2 - 0.005), side(-cw / 2 + 0.005)];
    pillars.forEach((g) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0.95) p.setZ(i, p.getZ(i) * (1 - (y - 0.95) * 0.3)); } });
    const roof = new THREE.Shape(); roof.moveTo(T0[0] - 0.03, 1.4); roof.quadraticCurveTo((T0[0] + T1[0]) / 2, 1.525, T1[0] + 0.05, 1.415); roof.lineTo(T1[0], 1.39); roof.lineTo(T0[0], 1.38); roof.closePath();
    const mir = [-1, 1].map((z) => slab(0.13, 0.11, 0.2, l * 0.3, 1.03, z * (wid / 2 + 0.06)));
    if (!low) {
      const S = (list, max) => fuse(list.map((g) => soften(split(g, max || 0.16), l, wid))), join = (list) => { const p = [], n = [], c = []; for (const [g, hex] of list) { const q = paintJoin([[fuse([soften(split(g, 0.3), l, wid)]), hex]]).attributes; p.push(...q.position.array); n.push(...q.normal.array); c.push(...q.color.array); } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(n, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3)); return g; };
      const mirror = (z) => new THREE.SphereGeometry(0.1, 16, 12).scale(0.75, 0.62, 1.15).translate(l * 0.31, 1.05, z * (wid / 2 + 0.08)), lampAt = (sx, sy, sz, x, y, z0, hex) => [-1, 1].map((z) => [new THREE.SphereGeometry(1, 18, 12).scale(sx, sy, sz).translate(x, y, z * z0), hex]);
      out = { wx, l, mid, paint: S([ext(b, wid, 0.11, 0), ext(roof, cw * 0.86 + 0.04, 0.02, 0), ...pillars, ...[-1, 1].map(mirror)]), glass: S([ext(cab, cw - 0.03, 0.05, 0.3)], 0.22), trim: join(carTrim({ slab, l, wx, wid, mid, hatch }).concat([      // a dark cabin floor and roof lining, or the body paint shows through the windows
          [slab(A[0] - R[0] - 0.3, 0.05, cw - 0.16, (A[0] + R[0]) / 2 - 0.02, 1.005, 0), "#202226"], [slab(T1[0] - T0[0] - 0.02, 0.012, cw * 0.8, (T0[0] + T1[0]) / 2, 1.376, 0), "#3a3a3c"]])),
        head: join(lampAt(0.05, 0.034, 0.05, l - 0.055, 0.665, wid * 0.36, "#ffffff").concat(lampAt(0.03, 0.008, 0.12, l - 0.03, 0.725, wid * 0.36, "#ffffff"))), tail: join(lampAt(0.05, 0.06, wid * 0.11, -l + 0.06, 0.78, wid * 0.36, "#ffffff")), lens: join(lampAt(0.1, 0.075, wid * 0.125, l - 0.085, 0.685, wid * 0.355, "#3a4048")) };
      carGeo.set(key, out); return out;
    }
    out = {
      paint: fuse([ext(b, wid, 0.11, 0), ext(roof, cw * 0.86 + 0.04, 0.02, 0), ...pillars, ...mir]),
      glass: fuse([ext(cab, cw, 0.05, 0.3)]),
      trim: fuse([slab(len * 0.9, 0.2, wid * 0.8, 0, 0.32, 0), slab(wx * 2 - 0.9, 0.1, wid + 0.02, 0, 0.31, 0), slab(0.05, 0.2, wid * 0.56, l - 0.02, 0.47, 0), slab(0.05, 0.16, wid * 0.62, -l + 0.02, 0.46, 0),
        ...[-1, 1].flatMap((z) => [slab(0.16, 0.025, 0.03, mid + 0.22, 0.88, z * (wid / 2)), slab(0.16, 0.025, 0.03, mid - 0.62, 0.88, z * (wid / 2)), slab(0.012, 0.56, 0.012, mid, 0.68, z * wid / 2)])]),
      wx, l
    };
    const two = (sx, sy, sz, x, y) => paintJoin([-1, 1].map((z) => [slab(sx, sy, sz, x, y, z * wid * 0.36), "#ffffff"]));
    out.head = two(0.16, 0.12, wid * 0.2, l - 0.1, 0.71); out.tail = two(0.08, 0.14, wid * 0.22, -l + 0.035, 0.76);
    out.trim = paintJoin([[out.trim, "#1b1c1f"], [slab(0.02, 0.11, 0.46, l + 0.012, 0.45, 0), "#f1f1ec"], [slab(0.02, 0.11, 0.46, -l - 0.012, 0.56, 0), "#f1f1ec"]]);
    carGeo.set(key, out); return out;
  }
  // vehicles face +x; the model's +z is its right-hand side
  const BOARDS = {}, PLATE = new THREE.PlaneGeometry(0.5, 0.112); let _lens = null;
  const lensMat = () => _lens || (_lens = new THREE.MeshPhysicalMaterial({ vertexColors: true, transparent: true, opacity: 0.45, roughness: 0.05, metalness: 0.3, depthWrite: false }));
  function makeCar(col, len, wid, player) {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const s = carShape(len, wid), l = s.l;
    const tl = player ? new THREE.MeshBasicMaterial({ color: "#7a1010" }) : mat("#8a1515", "glow"), bare = (g, m) => { part(body, g, m, 0, 0, 0).castShadow = false; };
    part(body, s.paint, mat(col, "paint"), 0, 0, 0); bare(s.glass, mat("#141c26", low ? "glass" : "pane")); if (s.lens) { bare(s.lens, lensMat()); const n = Math.random() * 12 | 0; for (const e of [1, -1]) { const q = new THREE.Mesh(PLATE, plate(n)); q.position.set(e * (l + 0.022), e > 0 ? 0.45 : 0.56, 0); q.rotation.y = e * Math.PI / 2; body.add(q); } } bare(s.trim, plainMat); bare(s.head, mat("#fffbe8", "glow")); bare(s.tail, tl);
    const r = 0.34, wz = wid / 2 - 0.13;
    const wheels = [wheel(root, r, 0.24, s.wx, -wz), wheel(root, r, 0.24, s.wx, wz), wheel(root, r, 0.24, -s.wx, -wz), wheel(root, r, 0.24, -s.wx, wz)];
    blob(root, len * 1.25, wid * 1.6);
    root.userData = { body, wheels, front: [wheels[0], wheels[1]], r, tail: tl, mid: s.mid || 0 };
    return root;
  }
  function makeCow() {
    const root = new THREE.Group(), w = mat("#efeae0"), d = mat("#3b3733");
    box(root, 1.8, 0.9, 0.85, 0, 1.15, 0, w);
    box(root, 0.5, 0.45, 0.42, 1.12, 1.4, 0, w);
    box(root, 0.35, 0.3, 0.55, 0.5, 1.68, 0, w);                                    // hump
    box(root, 0.06, 0.22, 0.06, 1.2, 1.7, -0.15, d); box(root, 0.06, 0.22, 0.06, 1.2, 1.7, 0.15, d);
    for (const [x, z] of [[0.65, -0.3], [0.65, 0.3], [-0.65, -0.3], [-0.65, 0.3]]) box(root, 0.16, 0.75, 0.16, x, 0.38, z, w);
    blob(root, 2.6, 1.5);
    root.userData = { wheels: [], front: [] };
    return root;
  }
  const headL = new THREE.SpotLight("#fff1d6", 0, 55, 0.42, 0.55, 1.6);
  const glowHead = mat("#fffbe8", "glow"), glowTail = mat("#8a1515", "glow");

  /* ---------------------------------------------------------------- people: rounded bodies with knees and elbows, used for passers-by, you and other players */
  const SKIN = ["#8d5a3b", "#a8714a", "#c68b5e", "#6e4429", "#b67b52"];
  const CLOTH = ["#b5483c", "#2c5d9e", "#e9e6dd", "#3c7a5a", "#d0a045", "#6a4a8f", "#d07a35", "#a83a63", "#56666e", "#ead9b8"];
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const RS = low ? 7 : 12, cap = (r, len) => new THREE.CapsuleGeometry(r, len, low ? 2 : 4, RS), HEAD = new THREE.SphereGeometry(0.13, RS + 4, RS);
  const HG = {
    thigh: cap(0.083, 0.34).translate(0, -0.22, 0), shin: cap(0.06, 0.34).translate(0, -0.21, 0), shoe: cap(0.05, 0.15).rotateZ(Math.PI / 2).scale(1, 0.8, 1).translate(0.055, -0.45, 0),
    upper: cap(0.05, 0.22).translate(0, -0.13, 0), fore: cap(0.04, 0.2).translate(0, -0.12, 0), hand: new THREE.SphereGeometry(0.045, 8, 6).scale(0.8, 1.3, 0.6).translate(0, -0.29, 0),
    torso: new THREE.LatheGeometry([[0, 0], [0.135, 0.01], [0.15, 0.1], [0.145, 0.22], [0.172, 0.4], [0.165, 0.5], [0.11, 0.565], [0.05, 0.585], [0, 0.585]].map((p) => new THREE.Vector2(p[0], p[1])), RS + 4).scale(0.74, 1, 1.18),
    kurta: new THREE.CylinderGeometry(0.15, 0.23, 0.46, RS + 4, 1, true).scale(0.8, 1, 1.1), neck: new THREE.CylinderGeometry(0.045, 0.055, 0.12, 8),
    hair: new THREE.SphereGeometry(0.137, RS + 4, RS, 0, 6.2832, 0, 1.75).rotateZ(0.42), bun: new THREE.SphereGeometry(0.07, 8, 6), bag: cap(0.13, 0.2).scale(0.62, 1, 1.1), strap: new THREE.TorusGeometry(0.15, 0.018, 5, 12).scale(1, 1.25, 1)
  };
  const crowd = REAL.people ? makeCrowd(REAL.people, { scene, low, mat, now: () => game.t }) : null;
  function makeHuman(o) {
    if (crowd) { const g = crowd.human(o); blob(g, 0.9, 0.9); return g; }
    const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
    const skin = o.skin, hair = "#16110d", shoe = o.shoes || "#33302c", L = [];
    const at = (geo, x, y, z, sx, sy, sz) => { const q = geo.clone(); if (sx) q.scale(sx, sy, sz); return q.translate(x, y, z); };
    const mesh = (p, list, sh) => { const q = new THREE.Mesh(paintJoin(list), plainMat); q.castShadow = sh !== false; p.add(q); };
    const joint = (p, x, y, z) => { const j = new THREE.Group(); j.position.set(x, y, z); p.add(j); L.push(j); return j; };
    for (const z of [-0.095, 0.095]) { const hip = joint(body, 0, 0.95, z); mesh(hip, [[HG.thigh, o.legs]]); mesh(joint(hip, 0, -0.45, 0), [[HG.shin, o.legs], [HG.shoe, shoe]]); }
    for (const z of [-0.215, 0.215]) { const sh = joint(body, 0, 1.43, z); mesh(sh, [[HG.upper, o.top]]); mesh(joint(sh, 0, -0.27, 0), [[HG.fore, o.sleeves ? o.top : skin], [HG.hand, skin]], false); }
    const trunk = [[at(HG.torso, 0, 0.92, 0), o.top], [at(HG.neck, 0, 1.52, 0), skin], [at(HEAD, 0.01, 1.67, 0, 0.95, 1.14, 0.86), skin], [at(HG.hair, -0.005, 1.685, 0, 0.97, 1.1, 0.9), hair]];
    if (o.cap) trunk.push([at(HG.hair, 0, 1.735, 0, 1.04, 0.72, 0.98), o.cap]);
    if (o.kurta) trunk.push([at(HG.kurta, 0, 0.77, 0), o.top]);
    if (o.long) trunk.push([at(HG.bun, -0.13, 1.66, 0), hair]);
    if (o.bag) { trunk.push([at(HG.bag, -0.2, 1.22, 0), o.bag]); for (const z of [-0.11, 0.11]) trunk.push([at(HG.strap, 0, 1.27, z), o.bag]); }
    mesh(body, trunk);
    blob(g, 0.9, 0.9);
    g.userData = { body, limbs: L, ph: Math.random() * 6 };
    return g;
  }
  // limbs: 0 left hip, 1 knee, 2 right hip, 3 knee, 4 left shoulder, 5 elbow, 6 right shoulder, 7 elbow. `gst`/`gt`: gesture and seconds into it
  const _pose = new Float32Array(10);
  function animHuman(g, sp, z, gst, gt, dt) { if (g.userData.person) crowd.pose(g, sp, z, gst, gt, dt, () => moveJoints(g, sp, z, gst, gt, dt)); else moveJoints(g, sp, z, gst, gt, dt); }
  function moveJoints(g, sp, z, gst, gt, dt) {
    const u = g.userData, L = u.limbs, T = _pose, air = z > 0.02, v = Math.abs(sp), run = v > 3.5;
    u.ph += dt * Math.sign(sp || 1) * (v < 0.1 ? 0 : 2.6 + v * (run ? 1.55 : 2.6));
    const amp = air || v < 0.1 ? 0 : run ? 0.95 : 0.46, s = Math.sin(u.ph), b = Math.sin(performance.now() * 0.0016 + g.id);
    T[0] = s * amp; T[2] = -s * amp; T[1] = -Math.max(0, -Math.cos(u.ph)) * amp * 1.5 - amp * 0.12; T[3] = -Math.max(0, Math.cos(u.ph)) * amp * 1.5 - amp * 0.12;
    T[4] = -s * amp * 0.85 + b * 0.02; T[6] = s * amp * 0.85 + b * 0.02; T[5] = T[7] = run ? 1.45 : 0.22 + amp * 0.3; T[8] = 0.07; T[9] = -0.07;   // 8, 9: arms out to the side
    let lean = -Math.min(0.2, v * 0.028), hop = amp * 0.05 * Math.abs(Math.cos(u.ph)), turn = 0;
    if (air) { T[0] = 0.8; T[2] = 0.2; T[1] = -1.2; T[3] = -0.7; T[4] = 1.1; T[6] = 0.9; T[5] = T[7] = 0.6; T[8] = 0.6; T[9] = -0.6; }
    else if (gst === 1) { T[6] = 0.2; T[9] = -2.5 + Math.sin(gt * 11) * 0.28; T[7] = 0.15; }
    else if (gst === 2) { T[4] = T[6] = 0.62; T[5] = T[7] = 1.85; T[8] = -0.32; T[9] = 0.32; lean = -0.16 * Math.sin(Math.min(1, gt / 0.8) * Math.PI * (gt < 1.6 ? 0.5 : 0.2)); }
    else if (gst === 3) { const q = gt * 7.5; T[8] = 1.5 + Math.sin(q) * 0.9; T[9] = -1.5 + Math.sin(q) * 0.9; T[5] = T[7] = 1.1; T[0] = Math.sin(q) * 0.35; T[2] = -T[0]; T[1] = T[3] = -0.45; hop = Math.abs(Math.sin(q)) * 0.07 - 0.05; turn = Math.sin(q * 0.5) * 0.5; }
    else if (gst === 4) { T[8] = 2.7 + Math.sin(gt * 12) * 0.15; T[9] = -T[8]; T[5] = T[7] = 0.2; hop = Math.abs(Math.sin(gt * 6)) * 0.14; }
    else if (gst === 5) { T[6] = 2.45; T[7] = 0.25; T[9] = 0; }
    else if (gst === 6) { const q = gt * 2.6 + g.id; T[6] = 0.35 + Math.sin(q) * 0.2; T[7] = 1.15 + Math.sin(q * 1.7) * 0.4; T[4] = 0.15; T[5] = 0.7; }      // in conversation
    const k = Math.min(1, dt * 16);
    if (g.userData.person) { lean = 0; if (gst !== 3 && gst !== 4) hop = 0; }
    for (let i = 0; i < 8; i++) L[i].rotation.z += (T[i] - L[i].rotation.z) * k;
    L[4].rotation.x += (T[8] - L[4].rotation.x) * k; L[6].rotation.x += (T[9] - L[6].rotation.x) * k;
    u.body.rotation.z += (lean - u.body.rotation.z) * k; u.body.rotation.y += (turn - u.body.rotation.y) * k; u.body.position.y = hop;
  }
  const VEH = C.VEH, KIT = makeVehicles({ crowd, low, mat, plainMat, paintJoin, fuse, box, wheel, blob, part, makeCar, makeHuman, SKIN, lens: lensMat, board: (t) => { if (BOARDS[t]) return BOARDS[t]; const c = document.createElement("canvas"); c.width = 512; c.height = 64; const g = c.getContext("2d"); g.fillStyle = "#0d0e10"; g.fillRect(0, 0, 512, 64); g.fillStyle = "#ffab2e"; g.font = "700 46px 'Public Sans', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, 256, 35); const x = new THREE.CanvasTexture(c); x.colorSpace = THREE.SRGBColorSpace; return (BOARDS[t] = new THREE.MeshBasicMaterial({ map: x })); }, clear: new THREE.MeshBasicMaterial({ color: "#a9c4d6", transparent: true, opacity: 0.22, depthWrite: false }) });
  const campus = C.campus ? buildCampus({ pics: REAL.tex, sf, real, builtMat, lawnMat, forest, roadMat, GB, C, D: C.campus, low, scene, matte, plainMat, grassTex, leafMat, leafCard, crown, addGeo, trunkGeo, canvasTex, lampMat, poolMat, sitter: KIT.sitter }) : null;
  // what you drive: rebuilt whenever you take another vehicle
  let player = null;
  function dressPlayer(c) {
    if (player && player.userData.kind === c.k && player.userData.col === c.col) return;
    if (player) scene.remove(player);
    player = KIT.make(c.k, c.col, { mine: true, look: "me", ridden: true }); player.userData.col = c.col; scene.add(player);
    const x = VEH[c.k].len / 2 - 0.15; headL.position.set(x, 0.85, 0); headL.target.position.set(x + 16, -2.5, 0); player.add(headL, headL.target); lastWheels = null; pitch = roll = 0;
  }
  // a passenger online sits behind the driver (or inside, where you can't see them)
  function seats(g, ridden, pillion) { const u = g.userData; if (u.rider) u.rider.visible = ridden; if (u.pillion) u.pillion.visible = pillion; }
  /* a vehicle seen from far off: points closer together than `s` metres (and of one colour) are joined, which leaves about a tenth of the triangles */
  const thinned = new WeakMap();
  function thin(g, s) {
    let o = thinned.get(g); if (o !== undefined) return o;
    const P = g.attributes.position, N = g.attributes.normal, C0 = g.attributes.color, U = g.attributes.uv, I = g.index, n = I ? I.count : P.count, id = new Map(), to = new Int32Array(P.count), p = [], nn = [], c = [], u = [], cnt = [], ix = [];
    for (let i = 0; i < P.count; i++) {
      const k = Math.round(P.getX(i) / s) + "," + Math.round(P.getY(i) / s) + "," + Math.round(P.getZ(i) / s) + "," + Math.round(N.getX(i)) + Math.round(N.getY(i)) + Math.round(N.getZ(i)) + (C0 ? "," + ((C0.getX(i) * 15 | 0) * 256 + (C0.getY(i) * 15 | 0) * 16 + (C0.getZ(i) * 15 | 0)) : ""); let j = id.get(k);
      if (j === undefined) { j = cnt.length; id.set(k, j); cnt.push(0); p.push(0, 0, 0); nn.push(0, 0, 0); if (C0) c.push(C0.getX(i), C0.getY(i), C0.getZ(i)); if (U) u.push(U.getX(i), U.getY(i)); }
      to[i] = j; cnt[j]++; p[j * 3] += P.getX(i); p[j * 3 + 1] += P.getY(i); p[j * 3 + 2] += P.getZ(i); nn[j * 3] += N.getX(i); nn[j * 3 + 1] += N.getY(i); nn[j * 3 + 2] += N.getZ(i);
    }
    for (let j = 0; j < cnt.length; j++) { for (let a = 0; a < 3; a++) p[j * 3 + a] /= cnt[j]; const l = Math.hypot(nn[j * 3], nn[j * 3 + 1], nn[j * 3 + 2]) || 1; for (let a = 0; a < 3; a++) nn[j * 3 + a] /= l; }
    const pt = []; for (let j = 0; j < cnt.length; j++) pt.push(Math.round(p[j * 3] / s) + "," + Math.round(p[j * 3 + 1] / s) + "," + Math.round(p[j * 3 + 2] / s));
    for (let t = 0; t < n; t += 3) { const a = to[I ? I.getX(t) : t], b = to[I ? I.getX(t + 1) : t + 1], d = to[I ? I.getX(t + 2) : t + 2]; if (pt[a] !== pt[b] && pt[b] !== pt[d] && pt[a] !== pt[d]) ix.push(a, b, d); }
    if (ix.length > n * 0.75 || Object.keys(g.attributes).some((k) => !["position", "normal", "color", "uv"].includes(k)) || g.groups.length) { thinned.set(g, null); return null; }
    o = new THREE.BufferGeometry(); o.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); o.setAttribute("normal", new THREE.Float32BufferAttribute(nn, 3)); if (C0) o.setAttribute("color", new THREE.Float32BufferAttribute(c, 3)); if (U) o.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2)); o.setIndex(ix); o.computeBoundingSphere(); thinned.set(g, o); return o;
  }
  function vehicleLod(m, d) {
    const u = m.userData, far = u.lodFar ? d > 26 : d > 30; if (u.lodFar === far) return; u.lodFar = far;
    if (!u.heavy) { u.heavy = []; m.traverse((q) => { if (q.isMesh && !q.isInstancedMesh && !q.isSkinnedMesh && (q.geometry.index ? q.geometry.index.count : q.geometry.attributes.position.count) > 4500) u.heavy.push([q, q.geometry]); }); }
    for (const [q, g] of u.heavy) q.geometry = (far && thin(g, 0.07)) || g;
  }
  // empty vehicles parked about town
  const parkedMesh = new Map();
  function syncParked(me) {
    const live = new Set(game.parked); parkedMesh.forEach((m, v) => { if (!live.has(v)) { scene.remove(m); parkedMesh.delete(v); } });
    for (const v of game.parked) {
      let m = parkedMesh.get(v);
      if (!m) { m = KIT.make(v.k, v.col, {}); if (VEH[v.k].two) { m.userData.body.rotation.x = -0.14; m.userData.front[0].rotation.y = 0.12; } m.position.set(v.x, 0.06 + (v.z || 0), v.y); m.rotation.y = -v.a; scene.add(m); parkedMesh.set(v, m); }       // two-wheelers rest on the side stand
      const d = Math.hypot(v.x - me.x, v.y - me.y); m.visible = d < (VEH[v.k].two ? 220 : 420); if (m.visible) vehicleLod(m, d);
    }
  }
  function makePed(student) {
    const w = Math.random() < 0.45, bag = student === true && Math.random() < 0.6 ? pick(["#2b2f3a", "#7B2230", "#2c5d9e", "#3c5a4a"]) : null;
    return makeHuman({ top: pick(CLOTH), legs: pick(w ? ["#e8e2d4", "#5d3a4a", "#2b2f3a", "#7a4a35"] : ["#2b2f3a", "#4a4a4d", "#5d4c3f", "#2a4060"]), skin: pick(SKIN), kurta: w || Math.random() < 0.25, long: w, bag, sleeves: Math.random() < 0.5 });
  }
  // people far away cast no shadow, and further still are not drawn: there can be sixty of them about
  function lod(m, d) {
    const near = d < (low ? 14 : 24), u = m.userData; if (u.sh === undefined) { u.sh = true; u.casts = []; m.traverse((q) => { if (q.castShadow) u.casts.push(q); }); }
    if (u.sh !== near) { u.sh = near; for (const q of u.casts) q.castShadow = near; }
    m.visible = d < (low ? 60 : 108);
  }
  const counters = campus && campus.dress ? campus.dress(paintJoin, makeFood(paintJoin)) : null;
  const life = campus ? makeLife({ lod, D: C.campus, C, GB, low, scene, roomMat: campus.roomMat, tag: campus.rooms.tag, plainMat, makeHuman, makePed, animHuman, sitter: KIT.sitter, SKIN }) : null;
  const peds = [];
  const FOOD = makeFood(paintJoin), mobs = makeMobs({ C, D: C.campus, crowd, animHuman, lod, low, food: FOOD, plainMat, paintJoin, puff: (x, y, c, s, l) => puff(x, y, c, s, l), backup });
  // who is about: mostly students, and a few visitors, teachers, cleaners and guards on their rounds. The last guards only come when there is trouble
  const WHO = low ? "ssssvtcgG" : "ssssssssssssssvvvvvttttccggGGG";
  for (let i = 0; i < WHO.length; i++) {
    const w = WHO[i], kind = { s: "student", v: "visitor", t: "teacher", c: "staff", g: "guard", G: "guard" }[w], skin = pick(SKIN), lady = w === "t" && i % 2 === 0;
    const m = w === "s" || w === "v" ? makePed(w === "s" ? i % 2 === 0 : false) : w === "t" ? makeHuman({ role: "faculty", top: pick(["#dfe5ee", "#7a3b52", "#c9d6c4", "#3f5f7d"]), legs: lady ? "#e8e2d4" : "#2b2f3a", skin, kurta: lady, long: lady, sleeves: true, shoes: "#231f1c" }) : w === "c" ? makeHuman({ role: "staff", top: "#c9a24b", legs: "#4a4a4d", skin, sleeves: false }) : makeHuman({ top: "#7f95ad", legs: "#1f2838", skin, sleeves: true, shoes: "#15161a", cap: "#1f2838" });
    m.visible = false; scene.add(m); peds.push(mobs.enlist({ m, live: false, spare: w === "G" }, kind));
  }
  if (life) life.join(mobs);
  // more guards run in from out of sight
  function backup(n) {
    const me = C.actor(); if (!C.campus || !C.campus.inside(me.x, me.y)) return; for (const p of peds) { if (n <= 0) return; if (!p.spare || p.live) continue;
      const s = mobs.SPOT.guard.map((q) => [Math.hypot(q[0] - me.x, q[1] - me.y), q]).filter((q) => q[0] > 24 && q[0] < 150).sort((a, b) => a[0] - b[0])[n % 2]; if (!s) return;
      Object.assign(p, { live: true, x: s[1][0] + n * 0.7, y: s[1][1], zb: 0, a: 0, ux: 1, uy: 0, sp: 1.4, flee: 0, talk: 0, cool: 9, g: 0, gt: 0, hp: p.max, home: null, path: null, tx: me.x, ty: me.y, blind: 0, mad: true }); p.m.visible = true; mobs.set(p, "chase"); n--; }
  }
  // people going somewhere: along a worked-out path, through the doors, then back again
  const tripPath = new Map();
  function alongPath(p) { const q = p.path, s = Math.max(0, Math.min(q.len, p.s)); let i = 1; while (i < q.at.length - 1 && q.at[i] < s) i++; const a = q.pts[i - 1], b = q.pts[i], L = q.at[i] - q.at[i - 1] || 1, f = (s - q.at[i - 1]) / L; p.ux = (b[0] - a[0]) / L * p.dir; p.uy = (b[1] - a[1]) / L * p.dir; p.x = a[0] + (b[0] - a[0]) * f - p.uy * p.lane + p.ox; p.y = a[1] + (b[1] - a[1]) * f + p.ux * p.lane + p.oy; }
  function spawnTrip(p, a, up) {
    const l = C.campus.trips.filter((t) => t[0] === up), t = pick(l); if (!t) return false; let q = tripPath.get(t);
    if (!q) { if (!t.way) { if (!t.asked) { t.asked = true; window.HDguide.ask(t[0], t[1][0], t[1][1], t[2][0], t[2][1], 0, false, (w) => { t.way = w || []; }); } return false; } const pts = t.way; if (pts.length < 2) { C.campus.trips.splice(C.campus.trips.indexOf(t), 1); return false; } const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); q = { pts, at, len: at[at.length - 1], doors: C.campus.doors.filter((d) => Math.abs(d.z - up * 3.5) < 1) }; tripPath.set(t, q); }
    Object.assign(p, { path: q, s: Math.random() * q.len, dir: Math.random() < 0.5 ? 1 : -1, lane: 0.05 + Math.random() * 0.15, ox: 0, oy: 0, rest: 0, zb: up * 3.5, sp: 1 + Math.random() * 0.45, lap: 0, t: 1e9, flee: 0, fx: 0, fy: 0, talk: 0, g: 0, gt: 0, cool: 8 + Math.random() * 20 }); alongPath(p);
    const d = Math.hypot(p.x - a.x, p.y - a.y); if (d < (up ? 4 : 9) || d > 150) { p.path = null; return false; } p.a = Math.atan2(p.uy, p.ux); p.live = true; p.m.visible = true; return true;
  }
  function walkTrip(p, dt, me) {
    p.ox *= 1 - Math.min(1, dt); p.oy *= 1 - Math.min(1, dt);
    if (p.rest > 0) { p.rest -= dt; if (p.rest <= 0) p.dir = -p.dir; return 0; }
    const dx = me.x - p.x, dy = me.y - p.y; if (Math.hypot(dx, dy) < 0.95 && dx * p.ux + dy * p.uy > 0.2 && Math.abs((me.z || 0) - p.zb) < 1) return 0;        // don't walk through you
    p.s += p.sp * p.dir * dt; if (p.s < 0 || p.s > p.path.len) { p.s = Math.max(0, Math.min(p.path.len, p.s)); p.rest = 2 + Math.random() * 6; } alongPath(p);
    for (const d of p.path.doors) { const ex = d.x - p.x, ey = d.y - p.y; if (ex * ex + ey * ey < 2.6 && (ex * p.ux + ey * p.uy > -0.6)) C.openDoor(d, p, 1.6); }
    return p.sp;
  }
  // begin an errand somewhere out of your way
  function spawnJob(p, a) {
    const l = (mobs.SPOT[p.kind] || mobs.SPOT.student).concat(p.kind === "student" || p.kind === "visitor" ? window.HDfood.counters.map((c) => [c.x - Math.cos(c.a) * 2.5, c.y - Math.sin(c.a) * 2.5]) : []).filter((q) => { const d = Math.hypot(q[0] - a.x, q[1] - a.y), ahead = Math.cos(a.a) * (q[0] - a.x) + Math.sin(a.a) * (q[1] - a.y) > 0; return d > (ahead ? 24 : 12) && d < 95; }); if (!l.length) return false;
    const q = pick(l), x = q[0] + (Math.random() - 0.5) * 2, y = q[1] + (Math.random() - 0.5) * 2; if (!window.HDguide.clear(0, x, y, 0.4)) return false;
    Object.assign(p, { live: true, x, y, zb: 0, a: Math.random() * 6.28, ux: 1, uy: 0, sp: 1.05 + Math.random() * 0.4, flee: 0, talk: 0, cool: 20, g: 0, gt: 0, hp: p.max, home: null, mad: null }); p.m.visible = true; mobs.newJob(p); return true;
  }
  function spawnPed(p) {
    p.path = null; if (p.spare) return; const work = p.kind === "guard" || p.kind === "staff";
    { const a = C.actor(); if (C.campus && C.campus.inside(a.x, a.y) && !(C.campus.inTower(a.x, a.y) && a.z > 1.9) && (work || Math.random() < 0.6)) { spawnJob(p, a); return; } if (work) return; }
    if (C.campus) {                                              // students on the campus paths and in its corridors
      const a = C.actor(); if (C.campus.inside(a.x, a.y) || Math.hypot(a.x - 715, a.y - 10570) < 60) {
        const up = C.campus.inTower(a.x, a.y) && a.z > 1.9 ? Math.round(a.z / 3.5) : 0; if (up > 8) return; if (window.HDguide && Math.random() < 0.5) { spawnTrip(p, a, up); return; }
        const [s, e] = pick(up ? C.campus.tower.walks : C.campus.walks), f = Math.random(), x = s[0] + (e[0] - s[0]) * f, y = s[1] + (e[1] - s[1]) * f, L = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1, d = Math.random() < 0.5 ? 1 : -1, sp = 1 + Math.random() * 0.5, dist = Math.hypot(x - a.x, y - a.y);
        if (dist < (up ? 5 : 9) || dist > 150) return; p.zb = up * 3.5;
        Object.assign(p, { live: true, x, y, ux: (e[0] - s[0]) / L * d, uy: (e[1] - s[1]) / L * d, sp, t: (d > 0 ? 1 - f : f) * L / sp, lap: L / sp, flee: 0, fx: 0, fy: 0, talk: 0, g: 0, gt: 0, cool: Math.random() * 10, a: 0 });
        p.a = Math.atan2(p.uy, p.ux); p.m.visible = true; return;
      }
    }
    p.zb = 0; const me = C.actor(), ang = Math.random() * 6.283, d = 18 + Math.random() * 110;
    const n = C.nearestSeg(me.x + Math.cos(ang) * d, me.y + Math.sin(ang) * d, 50); if (!n) return;
    const c = S.c[n.i]; if (c < 1 || c > 4) return;
    const ax = S.ax[n.i], ay = S.ay[n.i], L = Math.hypot(S.bx[n.i] - ax, S.by[n.i] - ay) || 1, ux = (S.bx[n.i] - ax) / L, uy = (S.by[n.i] - ay) / L;
    const side = Math.random() < 0.5 ? -1 : 1, off = ROAD_W[c] / 2 + 0.7 + Math.random() * 0.5, dir = Math.random() < 0.5 ? 1 : -1;
    Object.assign(p, { live: true, x: n.px - uy * off * side, y: n.py + ux * off * side, ux: ux * dir, uy: uy * dir, lap: 0, sp: 1.05 + Math.random() * 0.55, t: 5 + Math.random() * 14, flee: 0, fx: 0, fy: 0, talk: 0, g: 0, gt: 0, cool: Math.random() * 6, a: Math.atan2(uy * dir, ux * dir) });
    p.m.visible = true;
  }
  // someone whose vehicle you took: they get out and walk off
  function stepOut(x, y, a) {
    const me = C.actor(); let p = peds.find((q) => !q.live) || peds.slice().sort((q, r) => Math.hypot(r.x - me.x, r.y - me.y) - Math.hypot(q.x - me.x, q.y - me.y))[0];
    Object.assign(p, { live: true, x, y, ux: Math.cos(a + Math.PI), uy: Math.sin(a + Math.PI), lap: 0, sp: 1.5, t: 30, flee: 0, fx: 0, fy: 0, talk: 3, look: a - Math.PI / 2, g: 1, gt: 0, cool: 20, a: a - Math.PI / 2 }); p.m.visible = true;
  }
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  function updatePeds(dt) {
    const P0 = game.ped;
    const me = C.actor(), cars = game.car.z > 3 ? [] : [game.car]; for (const q of game.peers) if (q.car && !q.foot && !q.ride && !(q.car.z > 3)) cars.push({ x: q.x, y: q.y, vx: q.sp, vy: 0 });
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p.live) { if (Math.random() < 0.08) spawnPed(p); continue; }
      const busy = p.st && p.st !== "job"; if (Math.hypot(p.x - me.x, p.y - me.y) > (busy ? 230 : 170) || (!busy && (p.zb || (P0.on && me.z > 3)) && Math.abs((me.z || 0) - (p.zb || 0)) > 3)) { mobs.release(p); p.live = false; p.m.visible = false; continue; }
      if (mobs.step(p, dt)) continue;
      for (const c of cars) {                                       // step out of the way
        const dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy);
        if (d < 7 && p.flee <= 0 && Math.hypot(c.vx, c.vy) > 3) { p.flee = 0.9; p.talk = 0; p.fx = dx / (d || 1); p.fy = dy / (d || 1); }
      }
      let v = p.sp, want = Math.atan2(p.uy, p.ux); p.cool -= dt; p.gt += dt;
      if (p.flee > 0) { p.flee -= dt; if (p.path) { p.ox += p.fx * 4.5 * dt; p.oy += p.fy * 4.5 * dt; } p.x += p.fx * 4.5 * dt; p.y += p.fy * 4.5 * dt; v = 4.5; want = Math.atan2(p.fy, p.fx); }
      else if (p.talk > 0) { p.talk -= dt; v = 0; want = p.look; if (p.talk <= 0) { p.cool = 15 + Math.random() * 20; p.g = 0; } }
      else {
        if (p.path) v = walkTrip(p, dt, me); else if (Math.hypot(me.x - p.x, me.y - p.y) < 0.95 && (me.x - p.x) * p.ux + (me.y - p.y) * p.uy > 0.2 && Math.abs((me.z || 0) - (p.zb || 0)) < 1) v = 0;        // wait for you to pass
        else { p.x += p.ux * p.sp * dt; p.y += p.uy * p.sp * dt; p.t -= dt; } if (p.t < 0) { p.ux = -p.ux; p.uy = -p.uy; p.t = p.lap || 6 + Math.random() * 12; }
        if (p.cool <= 0) for (let j = i + 1; j < peds.length; j++) {     // two people who meet stop for a chat
          const q = peds[j]; if (!q.live || q.talk > 0 || q.cool > 0 || q.flee > 0 || Math.hypot(q.x - p.x, q.y - p.y) > 1.9 || (q.zb || 0) !== (p.zb || 0)) continue;
          p.talk = 7 + Math.random() * 8; q.talk = p.talk + 0.6; p.look = Math.atan2(q.y - p.y, q.x - p.x); q.look = p.look + Math.PI; p.g = q.g = 6; p.gt = 0; q.gt = 2; break;
        }
      }
      p.a += wrapA(want - p.a) * Math.min(1, dt * 7);
      animHuman(p.m, v, 0, v ? 0 : p.g, p.gt, dt);
      p.m.position.set(p.x, 0.06 + (p.zb || 0), p.y); p.m.rotation.y = -p.a; lod(p.m, Math.hypot(p.x - me.x, p.y - me.y));
    }
  }
  // you gestured: the nearest passer-by stops, turns to you and answers. Returns where they are, for the speech bubble
  function greet(x, y, g) {
    let best = null, bd = 7; for (const p of peds) if (p.live && !p.st && p.flee <= 0) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } }
    if (!best) return null;
    best.talk = 3.4; best.look = Math.atan2(y - best.y, x - best.x); best.g = g === 3 ? 4 : g; best.gt = -0.3;
    return () => (best.live ? [best.x, best.y] : null);
  }

  /* ---------------------------------------------------------------- you, on foot: a student in a GEHU-maroon hoodie with a backpack; and everyone else online */
  const hero = makeHuman({ me: true, top: "#7B2230", legs: "#2c3e5c", skin: "#a8714a", shoes: "#e4e2dc", bag: "#1f2a38", sleeves: true }); hero.visible = false; scene.add(hero);
  let heroA = 0, heroPose = null; const arms = makeArms({ scene, poseAt, ACTS, LENGTH, low, paintJoin, plainMat });
  // one of the movements in acts3d.js, or null to stop; and what you hold in your hand
  function heroAct(n, again) { if (n === heroPose && !again) return; heroPose = n; if (crowd) { if (n && again) crowd.redo(hero, n); else crowd.act(hero, n); } arms.play(n, game.t); }
  function heroHold(id) { const f = () => { const q = new THREE.Mesh(FOOD.geo(id), plainMat); q.castShadow = !low; return q; }; if (crowd) crowd.hold(hero, id ? f() : null); arms.hold(id ? f() : null); }
  function updateHero(dt) {
    const P = game.ped, VT = window.HDlife && window.HDlife.V; hero.visible = P.on && !game.ride && !game.look.fp; if (!hero.visible) return; if (!heroBlob) heroBlob = hero.children.find((q) => q.renderOrder === 1);
    const sit = VT && VT.seat; if (heroBlob) heroBlob.visible = !sit && !(VT && (VT.dead || VT.downT > 1.4)); if (sit && crowd) { crowd.sitDown(hero, "sit"); heroA = sit.a; hero.position.set(sit.x, 0.5 + sit.z, sit.y); hero.rotation.y = -sit.a; return; }
    // the body turns the way you are walking, not the way you are looking
    const fw = Math.cos(P.a) * P.vx + Math.sin(P.a) * P.vy, sv = Math.hypot(P.vx, P.vy), back = fw < -0.3; let face = sv > 0.5 ? Math.atan2(P.vy, P.vx) + (back ? Math.PI : 0) : P.a;
    if (VT && (VT.act || VT.block || VT.downT > 0 || VT.dead || (VT.pose === "guard" && sv < 2.2) || VT.dodge > 0 || VT.reel > 0)) face = P.a; if (hero.userData.person) hero.userData.person.walk = sv > 0.15 && !(VT && (VT.downT > 0 || VT.dead));
    heroA += wrapA(face - heroA) * Math.min(1, dt * (VT && VT.act ? 16 : 11));
    animHuman(hero, back ? -sv : sv, P.z - (P.fl || 0), P.g || 0, P.gT || 0, dt);
    hero.position.set(P.x, 0.06 + P.z, P.y); hero.rotation.y = -heroA;
  }
  let heroBlob = null; const others = new Map();
  function syncPeers(dt) {
    const live = new Set(game.peers);
    others.forEach((o, q) => { if (!live.has(q)) { scene.remove(o.man); if (o.car) scene.remove(o.car); others.delete(q); } });
    for (const q of game.peers) {
      let o = others.get(q);
      if (!o) { o = { man: makeHuman({ top: q.col, legs: ["#2c3e5c", "#3a3a3d", "#5d4c3f"][q.look % 3], skin: SKIN[q.look % SKIN.length], shoes: "#e4e2dc", bag: q.look % 2 ? "#2b2f3a" : null, long: q.look % 4 > 1, sleeves: true }), car: null }; scene.add(o.man); others.set(q, o); }
      o.man.visible = q.foot && !q.ride;
      if (q.car && (!o.car || o.car.userData.kind !== q.car.k)) { if (o.car) scene.remove(o.car); o.car = KIT.make(q.car.k, q.col, { mine: true, look: q.look }); scene.add(o.car); }
      if (o.car) o.car.visible = !!q.car;
      if (o.man.visible) { animHuman(o.man, q.sp, q.z - (C.campus ? C.campus.floorAt(q.x, q.y, q.z) : 0), q.g, q.gT, dt); o.man.position.set(q.x, 0.06 + q.z, q.y); o.man.rotation.y = -q.a; }
      if (q.car) {
        const u = o.car.userData, drives = !q.foot, sp = drives ? q.sp : 0, turn = dt > 0 ? wrapA(q.car.a - (u.was || q.car.a)) / dt : 0; u.was = q.car.a;
        o.car.position.set(q.car.x, 0.06 + q.car.z, q.car.y); o.car.rotation.y = -q.car.a;
        u.spool = Math.max(0, Math.min(1, (u.spool || 0) + (drives ? dt / 1.8 : -dt / 4)));
        KIT.animate(o.car, sp, dt, u.spool); seats(o.car, drives, drives && (game.ride === q || game.peers.some((r) => r.ride === q.id)));
        const k = Math.min(1, dt * 4), lean = u.lean ? THREE.MathUtils.clamp(turn * sp * 0.05, -u.lean, u.lean) : u.rotor ? THREE.MathUtils.clamp(turn * 0.2, -0.25, 0.25) : 0;
        u.body.rotation.x += ((drives ? lean : u.lean ? -0.14 : 0) - u.body.rotation.x) * k; if (u.rotor) { u.body.rotation.z += (-sp / 46 * 0.22 * Math.min(1, q.car.z / 3) - u.body.rotation.z) * k; u.shadow.visible = q.car.z < 0.3; }
      }
    }
  }

  /* ---------------------------------------------------------------- skid marks, tyre smoke, dust */
  const SKID_MAX = low ? 600 : 1800;
  const skidPos = new Float32Array(SKID_MAX * 12), skidIdx = new Uint32Array(SKID_MAX * 6);
  for (let i = 0; i < SKID_MAX; i++) skidIdx.set([i * 4, i * 4 + 2, i * 4 + 1, i * 4, i * 4 + 3, i * 4 + 2], i * 6);
  const skidGeo = new THREE.BufferGeometry(); skidGeo.setAttribute("position", new THREE.BufferAttribute(skidPos, 3)); skidGeo.setIndex(new THREE.BufferAttribute(skidIdx, 1));
  skidGeo.setDrawRange(0, 0);
  const skids = new THREE.Mesh(skidGeo, new THREE.MeshBasicMaterial({ color: "#161616", transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
  skids.frustumCulled = false; skids.renderOrder = 1; scene.add(skids);
  let skidN = 0, lastWheels = null;
  function addSkid(a, b) {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); if (L < 0.05 || L > 4) return;
    const px = -dz / L * 0.12, pz = dx / L * 0.12, o = (skidN % SKID_MAX) * 12, y = 0.085;
    skidPos.set([a[0] + px, y, a[1] + pz, b[0] + px, y, b[1] + pz, b[0] - px, y, b[1] - pz, a[0] - px, y, a[1] - pz], o);
    skidN++; skidGeo.setDrawRange(0, Math.min(skidN, SKID_MAX) * 6); skidGeo.attributes.position.needsUpdate = true;
  }
  const puffs = [];
  for (let i = 0; i < (low ? 24 : 70); i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0, depthWrite: false })); sp.visible = false; scene.add(sp); puffs.push({ s: sp, life: 0 }); }
  let puffI = 0;
  function puff(x, z, col, size, life) {
    const p = puffs[puffI++ % puffs.length];
    p.s.visible = true; p.s.material.color.set(col); p.s.position.set(x + (Math.random() - 0.5) * 0.4, 0.35, z + (Math.random() - 0.5) * 0.4);
    p.life = p.max = life; p.size = size; p.vy = 0.5 + Math.random() * 0.6;
  }
  function updatePuffs(dt) {
    for (const p of puffs) {
      if (p.life <= 0) continue;
      p.life -= dt; if (p.life <= 0) { p.s.visible = false; continue; }
      const k = 1 - p.life / p.max; p.s.position.y += p.vy * dt;
      const sz = p.size * (0.6 + k * 2.2); p.s.scale.set(sz, sz, 1); p.s.material.opacity = (1 - k) * 0.42;
    }
  }
  let emitAcc = 0;
  function driveEffects(dt, c, sp, fwd) {
    const ca = Math.cos(c.a), sa = Math.sin(c.a);
    const V = VEH[c.k]; if (V.fly) { if (c.z < 5 && c.rotor > 0.7 && (emitAcc += dt) > 0.05 && !C.reduceMotion) { emitAcc = 0; const q = Math.random() * 6.283; puff(c.x + Math.cos(q) * 4.5, c.y + Math.sin(q) * 4.5, "#cbb894", 2.4, 1); } lastWheels = null; return; }      // dust under the blades
    const ax = V.len * 0.32, hw = V.two ? 0.02 : V.wid * 0.4, rear = (side) => [c.x - ca * ax - sa * hw * side, c.y - sa * ax + ca * hw * side];
    const wheels = [rear(-1), rear(1)];
    const slip = Math.abs(-sa * c.vx + ca * c.vy);
    const k = C.keys(), braking = k.brake && fwd > 9;
    const marking = (c.drift && sp > 7) || braking || slip > 4.5;
    if (marking && lastWheels) { addSkid(lastWheels[0], wheels[0]); addSkid(lastWheels[1], wheels[1]); }
    lastWheels = marking ? wheels : null;
    const n = C.nearestSeg(c.x, c.y, 14), onRoad = n && n.d < ROAD_W[S.c[n.i]] / 2 + 1.2;
    emitAcc += dt;
    if (emitAcc > 0.04) {
      emitAcc = 0;
      if (C.reduceMotion) return;
      if (marking && onRoad) for (const w of wheels) puff(w[0], w[1], "#e8e8e8", 1.3, 1.3);
      else if (!onRoad && sp > 5) { const w = wheels[(Math.random() * 2) | 0]; puff(w[0], w[1], "#b89f78", 1.6 + sp * 0.04, 1.4); }
    }
  }


  const npcMeshes = new Map();
  function npcMesh(n) {
    let m = npcMeshes.get(n); if (m) return m;
    if (n.cow) m = makeCow();
    else m = KIT.make(n.type.t, n.col, { len: n.type.len, wid: n.type.wid, look: Math.random() * 6 | 0, ridden: true });
    npcMeshes.set(n, m); scene.add(m); return m;
  }
  function syncNPCs(dt) {
    const viewer = C.actor();
    const live = new Set(game.npcs);
    npcMeshes.forEach((m, n) => { if (!live.has(n)) { scene.remove(m); npcMeshes.delete(n); } });
    for (const n of game.npcs) {
      const m = npcMesh(n);
      m.position.set(n.x, 0.06, n.y); m.rotation.y = -n.a;
      if (!n.cow && n.v) KIT.animate(m, n.v, dt, 0);
      const d = Math.hypot(n.x - viewer.x, n.y - viewer.y); m.visible = d < (n.cow || n.type.wid < 1 ? 260 : FOG_FAR); if (m.visible && !n.cow) vehicleLod(m, d);
    }
  }

  /* ---------------------------------------------------------------- road signs: real places, real directions, bilingual like Indian highway boards */
  const signs = new THREE.Group(), signMats = []; scene.add(signs);
  {
    const o = C.M.origin, K = 111320, KX = K * Math.cos(o[0] * Math.PI / 180);
    const xy = (lat, lon) => [(lon - o[1]) * KX, (o[0] - lat) * K];
    const DEST = [["Nainital", "नैनीताल", 29.3919, 79.4542], ["Kathgodam", "काठगोदाम", 29.2666, 79.5466], ["Bhimtal", "भीमताल", 29.3436, 79.5600],
      ["Bareilly", "बरेली", 28.3670, 79.4304], ["Rampur", "रामपुर", 28.8095, 79.0250], ["Kaladhungi", "कालाढूंगी", 29.2830, 79.3520],
      ["Rudrapur", "रुद्रपुर", 28.9845, 79.4005], ["Lalkuan", "लालकुआं", 29.0670, 79.5180], ["Haldwani", "हल्द्वानी", 29.2183, 79.5130]]
      .map((d) => ({ en: d[0], hi: d[1], p: xy(d[2], d[3]) }));
    const gehu = C.targets.find((t) => t.kind === "campus");
    if (gehu) DEST.push({ en: "Graphic Era Hill Univ.", hi: "ग्राफिक एरा हिल यूनि.", p: [gehu.x, gehu.y], near: 6000 });
    const texCache = new Map(), boardMat = (key, draw, w, h) => {
      let m = texCache.get(key); if (m) return m;
      const t = canvasTex(w, h, draw); t.anisotropy = ANISO;
      m = std({ map: t, roughness: 0.45, metalness: 0.1, emissiveMap: t, emissive: "#ffffff", emissiveIntensity: 0 });
      texCache.set(key, m); signMats.push(m); return m;
    };
    const postMat = std({ color: "#8a8d92", roughness: 0.5, metalness: 0.6 }), backMat = std({ color: "#6d7075", roughness: 0.6, metalness: 0.5 });
    const placed = [];
    const edgePos = (e, s) => {
      let i = 1; while (i < e.cum.length - 1 && e.cum[i] < s) i++;
      const t = (s - e.cum[i - 1]) / ((e.cum[i] - e.cum[i - 1]) || 1);
      return [e.xs[i - 1] + (e.xs[i] - e.xs[i - 1]) * t, e.ys[i - 1] + (e.ys[i] - e.ys[i - 1]) * t, e.xs[i] - e.xs[i - 1], e.ys[i] - e.ys[i - 1]];
    };
    function addBoard(mat, px, pz, fx, fz, w, h, y0, posts) {
      const g = new THREE.Group(), th = Math.atan2(-fx, -fz);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); face.position.y = y0 + h / 2; face.castShadow = true; g.add(face);
      if (posts.length > 1) { const back = new THREE.Mesh(BOX, backMat); back.scale.set(w, h, 0.06); back.position.set(0, y0 + h / 2, -0.04); back.castShadow = true; g.add(back); }
      for (const sx of posts) { const p = new THREE.Mesh(BOX, postMat); p.scale.set(0.12, y0 + h, 0.12); p.position.set(sx, (y0 + h) / 2, -0.1); p.castShadow = true; g.add(p); }
      g.position.set(px, 0, pz); g.rotation.y = th; signs.add(g);
    }
    const SPEED = boardMat("speed40", (g) => {
      g.fillStyle = "#fff"; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
      g.strokeStyle = "#d22"; g.lineWidth = 14; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.stroke();
      g.fillStyle = "#111"; g.font = "700 50px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("40", 64, 68);
    }, 128, 128);
    SPEED.transparent = true; SPEED.alphaTest = 0.5;
    for (const e of C.E) {
      if (!e.name || e.c > 2 || e.len < 260) continue;
      for (let s = 140; s < e.len - 60; s += 1150) for (const dir of [1, -1]) {
        const at = dir > 0 ? s : e.len - s, q = edgePos(e, at), L = Math.hypot(q[2], q[3]) || 1;
        const fx = q[2] / L * dir, fz = q[3] / L * dir, lx = fz, lz = -fx, off = ROAD_W[e.c] / 2 + 2.4;
        const px = q[0] + lx * off, pz = q[1] + lz * off;
        if (placed.some((p) => Math.hypot(p[0] - px, p[1] - pz) < 420)) continue;
        const rows = DEST.map((d) => {
          const vx = d.p[0] - q[0], vz = d.p[1] - q[1], dist = Math.hypot(vx, vz), cosA = (vx * fx + vz * fz) / (dist || 1), cross = fx * vz - fz * vx;
          return { d, dist, cosA, side: cosA > 0.94 ? 0 : cross > 0 ? 1 : -1 };
        }).filter((r) => r.cosA > 0.64 && (r.d.near ? r.dist < r.d.near && r.dist > 150 : r.d.en === "Haldwani" ? r.dist > 2500 : r.dist > 1200))
          .sort((a, b) => a.dist - b.dist).slice(0, 3);
        if (!rows.length) continue;
        placed.push([px, pz]);
        const green = e.c <= 1, key = e.name + rows.map((r) => r.d.en + r.side + Math.round(r.dist / 1000)).join();
        const H = 70 + rows.length * 92;
        const mat = boardMat(key, (g, w, h) => {
          g.fillStyle = green ? "#0a6a3a" : "#1a4f9c"; g.fillRect(0, 0, w, h);
          g.strokeStyle = "#fff"; g.lineWidth = 6; g.strokeRect(9, 9, w - 18, h - 18);
          g.fillStyle = "#fff"; g.font = "600 30px 'Public Sans', Arial, sans-serif"; g.textBaseline = "middle"; g.textAlign = "center";
          g.fillText(e.name, w / 2, 44, w - 60);
          g.fillRect(24, 68, w - 48, 3);
          rows.forEach((r, i) => {
            const y = 70 + i * 92;
            g.save(); g.translate(56, y + 46); g.rotate(r.side * Math.PI / 4);
            g.beginPath(); g.moveTo(0, -30); g.lineTo(20, -8); g.lineTo(7, -8); g.lineTo(7, 28); g.lineTo(-7, 28); g.lineTo(-7, -8); g.lineTo(-20, -8); g.closePath(); g.fill(); g.restore();
            g.textAlign = "left";
            g.font = "500 27px 'Nirmala UI', 'Mangal', 'Noto Sans Devanagari', sans-serif"; g.fillText(r.d.hi, 100, y + 28, 300);
            g.font = "700 33px 'Public Sans', Arial, sans-serif"; g.fillText(r.d.en, 100, y + 64, 300);
            g.textAlign = "right"; g.font = "700 40px 'Public Sans', Arial, sans-serif";
            const km = r.d.near ? (r.dist < 1000 ? Math.round(r.dist / 50) * 50 + " m" : (r.dist / 1000).toFixed(1) + " km") : Math.max(1, Math.round(r.dist * 1.25 / 1000)) + " km";
            g.fillText(km, w - 30, y + 48);
          });
        }, 512, H);
        const bw = 4.4, bh = bw * H / 512;
        addBoard(mat, px, pz, fx, fz, bw, bh, 2.4, [-bw / 2 + 0.4, bw / 2 - 0.4]);
        if (e.c <= 1) {                                              // speed limit a little further on
          const q2 = edgePos(e, Math.min(e.len - 5, Math.max(5, at + dir * 300)));
          addBoard(SPEED, q2[0] + lx * off, q2[1] + lz * off, fx, fz, 0.9, 0.9, 1.9, [0]);
        }
      }
    }
  }

  /* ---------------------------------------------------------------- a passenger train on the real Kathgodam line */
  const train = (() => {
    const pieces = (C.M.rail || []).map((r) => { const p = []; for (let i = 0; i < r.length; i += 2) p.push([r[i], r[i + 1]]); return p; }).filter((p) => p.length > 1);
    if (!pieces.length) return null;
    pieces.sort((a, b) => b.length - a.length);
    let path = pieces.shift(), grew = true;
    const close = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 12;
    while (grew) {
      grew = false;
      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i], h = path[0], t = path[path.length - 1];
        if (close(t, p[0])) path = path.concat(p.slice(1));
        else if (close(t, p[p.length - 1])) path = path.concat(p.slice().reverse().slice(1));
        else if (close(h, p[p.length - 1])) path = p.slice(0, -1).concat(path);
        else if (close(h, p[0])) path = p.slice().reverse().slice(0, -1).concat(path);
        else continue;
        pieces.splice(i, 1); grew = true; break;
      }
    }
    const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    const total = cum[cum.length - 1], UNIT = 22, N = 9;
    if (total < UNIT * N + 200) return null;
    const blue = std({ color: "#24497f", roughness: 0.5, metalness: 0.2 }), cream = std({ color: "#e9dfc6", roughness: 0.6, metalness: 0 });
    const red = std({ color: "#b2301f", roughness: 0.45, metalness: 0.25 }), dark = std({ color: "#202226", roughness: 0.7, metalness: 0.3 }), roof = std({ color: "#7d8085", roughness: 0.6, metalness: 0.3 });
    const winMat = new THREE.MeshBasicMaterial({ color: "#1b2430" });
    const units = [];
    for (let k = 0; k < N; k++) {
      const loco = k === 0 || k === N - 1, g = new THREE.Group();
      if (loco) {
        box(g, 18, 3.3, 3.0, 0, 2.55, 0, red); box(g, 18.04, 0.4, 3.04, 0, 2.1, 0, cream);
        box(g, 2.6, 0.7, 3.06, (k === 0 ? 1 : -1) * 7.2, 3.35, 0, winMat);
        const hl = new THREE.Mesh(BOX, glowHead); hl.scale.set(0.1, 0.3, 0.5); hl.position.set((k === 0 ? 1 : -1) * 9.02, 3.6, 0); g.add(hl);
      } else {
        box(g, 21, 3.1, 2.95, 0, 2.45, 0, blue); box(g, 21.02, 0.75, 2.97, 0, 2.75, 0, winMat).userData.win = true;
        box(g, 21.04, 0.18, 2.99, 0, 2.2, 0, cream); box(g, 20.6, 0.35, 2.7, 0, 4.15, 0, roof);
      }
      box(g, loco ? 16 : 19, 0.55, 2.4, 0, 0.75, 0, dark);
      for (const bx of [-6.5, 6.5]) box(g, 3, 0.5, 2.5, bx, 0.45, 0, dark);
      scene.add(g); units.push(g);
    }
    const at = (s) => {
      s = Math.max(0, Math.min(total, s)); let lo = 0, hi = cum.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m; else hi = m; }
      const t = (s - cum[lo]) / ((cum[hi] - cum[lo]) || 1), a = path[lo], b = path[hi];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[1] - a[1], b[0] - a[0])];
    };
    const st = { s: total * 0.4, dir: 1, v: 0, wait: 0 }, min = UNIT * (N - 1) + 12, max = total - 12;
    return {
      update(dt, px, pz) {
        if (st.wait > 0) { st.wait -= dt; if (st.wait <= 0) st.dir *= -1; }
        else {
          const room = st.dir > 0 ? max - st.s : st.s - min, want = room < 160 ? Math.max(1.5, room / 10) : 17;
          st.v += (want - st.v) * Math.min(1, dt * 0.5); st.s += st.v * st.dir * dt;
          if (st.s >= max || st.s <= min) { st.s = THREE.MathUtils.clamp(st.s, min, max); st.v = 0; st.wait = 18; }
        }
        units.forEach((g, k) => {
          const q = at(st.s - k * UNIT); g.position.set(q[0], 0.17, q[1]); g.rotation.y = -q[2];
          g.visible = Math.hypot(q[0] - px, q[1] - pz) < 1800;
        });
      },
      night(n) { winMat.color.setRGB(0.1 + n * 2.2, 0.13 + n * 1.8, 0.19 + n * 1.0); },
      pos: () => at(st.s)
    };
  })();

  /* ---------------------------------------------------------------- birds wheeling overhead */
  const birds = new THREE.Group(); scene.add(birds);
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, -0.25, 0, 0.75, 0.35, 0, 0, 0, 0, 0, 0.35, 0, 0, -0.25, 0, -0.75], 3));
    const m = new THREE.MeshBasicMaterial({ color: "#222", side: THREE.DoubleSide });
    for (let i = 0; i < (low ? 8 : 16); i++) { const b = new THREE.Mesh(g, m); b.userData = { a: Math.random() * 6.28, r: 30 + Math.random() * 50, h: 40 + Math.random() * 30, w: 0.15 + Math.random() * 0.1, f: Math.random() * 6 }; b.scale.setScalar(1.6); birds.add(b); }
  }
  const birdC = new THREE.Vector3();
  function updateBirds(dt, x, z) {
    birdC.x += (x + 60 - birdC.x) * Math.min(1, dt * 0.05); birdC.z += (z - 40 - birdC.z) * Math.min(1, dt * 0.05);
    if (!isFinite(birdC.x) || Math.hypot(birdC.x - x, birdC.z - z) > 600) birdC.set(x + 60, 0, z - 40);
    for (const b of birds.children) {
      const u = b.userData; u.a += u.w * dt; u.f += dt * 9;
      b.position.set(birdC.x + Math.cos(u.a) * u.r, u.h + Math.sin(u.a * 2) * 3, birdC.z + Math.sin(u.a) * u.r);
      b.rotation.y = -(u.a + Math.PI / 2); b.scale.z = 1.6 * (0.45 + 0.55 * Math.abs(Math.sin(u.f)));
    }
  }

  /* ---------------------------------------------------------------- time of day: day, sunset, night */
  const TOD = [
    { name: "Morning", pic: ["morning", 0.6118, 4.7, 0.95], dir: [0.88, 0.3, 0.1], sun: "#ffe0b8", si: 3.6, hs: "#d9e0ea", hg: "#938b70", hi: 1.35, top: "#5b93cc", hor: "#e2ded2", disc: "#ffe9c4", cloud: "#fff6ea", cs: "#a9b4c6", ca: 0.8, fog: [40, 0.8], night: 0, exp: 1.02, bloom: [0.3, 1.0], env: 0.9, flare: 0.7 },
    { name: "Day", pic: ["day", 0.595, 47.9, 1.6], dir: [0.55, 0.766, 0.42], sun: "#fff1dc", si: 4.2, hs: "#d8e1ec", hg: "#968f72", hi: 1.3, top: "#3f7cc0", hor: "#cddbe4", disc: "#fff2d6", cloud: "#ffffff", cs: "#a3b0c0", ca: 0.92, fog: [90, 1], night: 0, exp: 1.0, bloom: [0.2, 1.0], env: 0.85, flare: 0.45 },
    { name: "Sunset", pic: ["sunset", 0.5999, 6.2, 0.42], dir: [-0.86, 0.25, 0.36], sun: "#ffb676", si: 4.3, hs: "#ccd3de", hg: "#9a8468", hi: 1.35, top: "#3a76bd", hor: "#d3ccc0", disc: "#ffcf93", cloud: "#ffe3c4", cs: "#9298ad", ca: 0.95, fog: [50, 0.88], night: 0.12, exp: 1.0, bloom: [0.4, 1.0], env: 1.0, flare: 1 },
    { name: "Night", dir: [0.3, 0.75, -0.55], sun: "#8ea6ff", si: 0.35, hs: "#3c5078", hg: "#1a1c26", hi: 1.1, top: "#030712", hor: "#18233b", disc: "#d9e3ff", cloud: "#2c3650", cs: "#0d1424", ca: 0.6, fog: [45, 0.72], night: 1, exp: 1.12, bloom: [0.5, 0.8], env: 0.22, flare: 0 }
  ];
  const NIGHT_OF = (t) => t.night;
  let todIdx = TOD.findIndex((t) => t.name === localStorage.getItem("hd-tod")), NIGHT = 0;
  if (todIdx < 0) todIdx = 2;                                  // first visit: golden evening light
  // reflections: the sky (and a ground tint) baked into an environment map that every shiny surface uses
  const pmrem = low ? null : new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), sky.material));
  const envGround = new THREE.Mesh(new THREE.CircleGeometry(100, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#6f6a5a" }));
  envGround.position.y = -1; envScene.add(envGround);
  let envRT = null;
  // the weather changes the light of whatever time it is: cloud hides the sun, rain greys everything and brings the haze in
  const SKIES = ["Clear", "Cloudy", "Rain", "Fog"]; let skyIdx = Math.max(0, SKIES.indexOf(localStorage.getItem("hd-sky"))), now = null;
  const blend = (a, b, f) => "#" + new THREE.Color(a).lerp(new THREE.Color(b), f).getHexString();
  function mood() {
    const t = TOD[todIdx]; if (!skyIdx) return Object.assign({ cover: 0, wet: 0 }, t);
    if (skyIdx === 3) {                                        // thick winter fog: no sun, no far view
      const d = 1 - t.night * 0.86, g = blend("#000000", blend("#c3cacd", t.hor, 0.3), d); return Object.assign({}, t, { picA: 0, cover: 0.5, wet: 0, si: t.si * 0.12, sun: blend(t.sun, "#e6ebf2", 0.6 * d), hs: blend(t.hs, "#d8dee2", 0.8 * d), hi: t.hi * (1.75 + t.night * 0.5), top: g, hor: g, disc: blend(t.disc, "#000000", 0.9), cloud: g, cs: g, ca: 1, fog: [4, 0.14], flare: 0, env: t.env * 0.8, bloom: [t.bloom[0], 1] });
    }
    const r = skyIdx === 2, d = 1 - t.night * 0.88, grey = blend("#000000", r ? "#8f989f" : "#b4bcc3", d), f = r ? 0.9 : 0.72;
    return Object.assign({}, t, { picA: r ? 0 : 0.35, cover: r ? 0.36 : 0.26, wet: r ? 1 : 0, si: t.si * (r ? 0.1 : 0.3), sun: blend(t.sun, "#e6ebf2", 0.6 * d), hs: blend(t.hs, "#d4dbe2", 0.7 * d), hi: t.hi * (r ? 1.7 + t.night : 1.6 + t.night * 0.3), top: blend(t.top, grey, f), hor: blend(t.hor, grey, f), disc: blend(t.disc, "#000000", r ? 0.95 : 0.75), cloud: blend(t.cloud, grey, r ? 0.85 : 0.5), cs: blend(t.cs, blend("#000000", r ? "#6f7880" : "#8c969f", d), 0.8), ca: 1, fog: [r ? 20 : 45, t.fog[1] * (r ? 0.55 : 0.85)], flare: 0, env: t.env * (r ? 0.75 : 0.85), bloom: [t.bloom[0] * 0.6, 1] });
  }
  function applyTod() {
    const t = now = mood(); skyU.cover.value = t.cover;
    if (real && !low) WET.value = t.wet ? 1 : 0; else roadMat.color.setScalar(t.wet ? 0.62 : 1);                 // wet ground is dark and shiny, with puddles
    SUN_DIR.set(t.dir[0], t.dir[1], t.dir[2]).normalize(); SEEN.copy(SUN_DIR);
    skyU.picA.value = 0;
    if (real && t.pic) { const az = Math.atan2(t.dir[2], t.dir[0]), e = t.pic[2] * Math.PI / 180; SEEN.set(Math.cos(az) * Math.cos(e), Math.sin(e), Math.sin(az) * Math.cos(e)); skyU.pic.value = REAL.sky[t.pic[0]]; skyU.picR.value = az - (t.pic[1] - 0.5) * Math.PI * 2; skyU.picG.value = t.pic[3]; skyU.picA.value = t.picA === undefined ? 1 : t.picA; }
    sun.color.set(t.sun); sun.intensity = t.si;
    hemi.color.set(t.hs); hemi.groundColor.set(t.hg); hemi.intensity = t.hi;
    skyU.top.value.set(t.top); skyU.hor.value.set(t.hor); skyU.sunC.value.set(t.disc); skyU.cloudC.value.set(t.cloud); skyU.cloudS.value.set(t.cs); skyU.cloudA.value = t.ca;
    Object.assign(AIR.dir, { x: SEEN.x, y: SEEN.y, z: SEEN.z });
    { const a = skyU.sunC.value; Object.assign(AIR.col, { x: a.r, y: a.g, z: a.b }); }
    for (const m of signMats) m.emissiveIntensity = NIGHT_OF(t) * 0.35;
    if (train) train.night(NIGHT_OF(t));
    if (campus) campus.night(NIGHT_OF(t)); if (crowd) crowd.night(NIGHT_OF(t));
    birds.visible = t.night < 1 && !t.wet;
    scene.fog.color.set(t.hor); scene.fog.near = t.fog[0]; scene.fog.far = FOG_FAR * t.fog[1];
    renderer.toneMappingExposure = t.exp; NIGHT = t.night;
    wallMat.emissiveIntensity = NIGHT * 0.75; signMat.emissiveIntensity = NIGHT * 0.5;
    poolMat.opacity = NIGHT * 0.5;
    lampMat.color.setRGB(0.85 + NIGHT * 4, 0.83 + NIGHT * 3.4, 0.78 + NIGHT * 2.2);
    glowHead.color.setRGB(1 + NIGHT * 5, 0.98 + NIGHT * 4.8, 0.9 + NIGHT * 4);
    glowTail.color.setRGB(0.55 + NIGHT * 3, 0.05, 0.05);
    headL.intensity = NIGHT * 90;
    stars.material.opacity = NIGHT >= 1 && !skyIdx ? 0.9 : 0;
    bloomU.value = t.bloom[0]; threshU.value = t.bloom[1];
    if (pmrem) {
      envGround.material.color.set(t.hg);
      if (envRT) envRT.dispose();
      envRT = pmrem.fromScene(envScene, 0.02); scene.environment = envRT.texture; scene.environmentIntensity = t.env;
    }
  }
  function setTime(n) { todIdx = Math.max(0, TOD.findIndex((t) => t.name === n)) - 1; return cycleTime(); }
  function setWeather(n) { skyIdx = Math.max(0, SKIES.indexOf(n)); try { localStorage.setItem("hd-sky", SKIES[skyIdx]); } catch (e) {} applyTod(); setLevel(level); }
  function cycleTime() { todIdx = (todIdx + 1) % TOD.length; try { localStorage.setItem("hd-tod", TOD[todIdx].name); } catch (e) {} applyTod(); setLevel(level); return TOD[todIdx].name; }

  /* ---------------------------------------------------------------- finishing pass on computers: glow, light shafts, lens ghosts, colour grade, edge smoothing.
     The blurs run at a quarter and an eighth of the screen, so the whole chain stays cheap on laptop graphics. */
  const sunP = new THREE.Vector3(), aspU = { value: 1 }, bloomU = { value: 0.3 }, threshU = { value: 1 };
  let sunSeen = 1, sunVis = 0, sunTick = 0, post = null;
  if (!low) {
    const rt = (o) => new THREE.WebGLRenderTarget(1, 1, Object.assign({ type: THREE.HalfFloatType, depthBuffer: false }, o));
    const depth = () => { const d = new THREE.DepthTexture(1, 1); d.type = THREE.UnsignedIntType; return d; };
    let full = rt({ depthBuffer: true, depthTexture: depth() }), samples = 0, contact = makeContact(camera), aoOn = false;
    const q1 = rt(), q2 = rt(), shafts = rt(), e1 = rt(), e2 = rt();
    const VS = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
    const pass = (u, fs) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: "varying vec2 vUv;\n" + fs, depthTest: false, depthWrite: false, toneMapped: false }));
    const T = () => ({ value: null }), px = new THREE.Vector2();
    const bright = pass({ t: T(), px: { value: px }, th: threshU }, "uniform sampler2D t; uniform vec2 px; uniform float th; vec3 f(vec2 o){ vec3 c = min(texture2D(t, vUv + o * px).rgb, vec3(2.2)); float l = max(c.r, max(c.g, c.b)); return c * smoothstep(th, th + 0.9, l); } void main(){ gl_FragColor = vec4((f(vec2(-1.0)) + f(vec2(1.0)) + f(vec2(-1.0, 1.0)) + f(vec2(1.0, -1.0))) * 0.25, 1.0); }");
    const blur = pass({ t: T(), d: { value: new THREE.Vector2() } }, "uniform sampler2D t; uniform vec2 d; void main(){ vec3 c = texture2D(t, vUv).rgb * 0.227; c += (texture2D(t, vUv + d * 1.385).rgb + texture2D(t, vUv - d * 1.385).rgb) * 0.316; c += (texture2D(t, vUv + d * 3.231).rgb + texture2D(t, vUv - d * 3.231).rgb) * 0.07; gl_FragColor = vec4(c, 1.0); }");
    const march = pass({ t: T(), sunP: { value: sunP } }, "uniform sampler2D t; uniform vec3 sunP; void main(){ vec2 st = (sunP.xy - vUv) / 22.0, uv = vUv + st * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))); float w = 1.0; vec3 r = vec3(0.0); for (int i = 0; i < 20; i++) { r += min(texture2D(t, uv).rgb, vec3(2.5)) * w; w *= 0.93; uv += st; } gl_FragColor = vec4(r * 0.05, 1.0); }");
    const last = pass({ t: T(), g1: T(), g2: T(), r: T(), px: { value: px }, sunP: { value: sunP }, asp: aspU, bs: bloomU, aa: { value: 1 }, ao: { value: contact.texture }, aoK: { value: 0 }, hz: { value: new THREE.Vector2(100, 900) } }, [
      "uniform sampler2D ao; uniform float aoK; uniform vec2 hz; uniform sampler2D t, g1, g2, r; uniform vec2 px; uniform vec3 sunP; uniform float asp, bs, aa;",
      "vec3 T(vec2 uv){ vec3 c = max(texture2D(t, uv).rgb, vec3(0.0)); return c / (1.0 + max(c.r, max(c.g, c.b))); }",
      "float L(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }",
      "float disc(vec2 c, float a, float s){ vec2 d = vUv - c; d.x *= asp; return smoothstep(a, a - s, length(d)); }",
      "void main(){ vec3 m = T(vUv);",
      "  if (aa > 0.5) {",                                                                        // FXAA: blur along edges only
      "    float nw = L(T(vUv - px)), ne = L(T(vUv + vec2(px.x, -px.y))), sw = L(T(vUv + vec2(-px.x, px.y))), se = L(T(vUv + px)), mm = L(m);",
      "    float lo = min(mm, min(min(nw, ne), min(sw, se))), hi = max(mm, max(max(nw, ne), max(sw, se)));",
      "    if (hi - lo > 0.03) {",
      "      vec2 d = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se)); float k = 1.0 / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * 0.03125, 0.0078)); d = clamp(d * k, -6.0, 6.0) * px;",
      "      vec3 a = 0.5 * (T(vUv - d * 0.1667) + T(vUv + d * 0.1667)), b = a * 0.5 + 0.25 * (T(vUv - d * 0.5) + T(vUv + d * 0.5)); float lb = L(b); m = lb < lo || lb > hi ? a : b;",
      "    }",
      "  }",
      "  vec3 c = m / max(1.0 - max(m.r, max(m.g, m.b)), 0.02);",
      "  if (aoK > 0.0) { vec2 a = texture2D(ao, vUv).rg; c *= mix(vec3(1.0), mix(vec3(0.16, 0.15, 0.17), vec3(1.0), a.r), aoK * (1.0 - smoothstep(hz.x, hz.y, a.g))); }",
      "  c += (texture2D(g1, vUv).rgb * 0.55 + texture2D(g2, vUv).rgb) * bs;",
      "  if (sunP.z > 0.001) {",
      "    c += texture2D(r, vUv).rgb * sunP.z * 0.5;",
      "    vec2 ax = vec2(0.5) - sunP.xy; float f = sunP.z * 0.045;",                               // ghosts on the line from the sun through the middle of the lens
      "    c += vec3(1.0, 0.45, 0.2) * disc(sunP.xy + ax * 1.35, 0.05, 0.03) * f * 1.3 + vec3(0.35, 0.9, 0.55) * (disc(sunP.xy + ax * 1.75, 0.11, 0.04) - disc(sunP.xy + ax * 1.75, 0.085, 0.05)) * f + vec3(0.35, 0.5, 1.0) * disc(sunP.xy + ax * 0.6, 0.03, 0.02) * f;",
      "  }",
      "  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));",
      "  c = mix(vec3(l), c, 1.02) * mix(vec3(0.985, 1.0, 1.02), vec3(1.02, 1.0, 0.975), smoothstep(0.02, 0.6, l));",        // cool shadows, warm light
      "  vec2 d = vUv - 0.5; c *= 1.0 - dot(d, d) * 0.4;",
      "  gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);",
      "  #include <tonemapping_fragment>",
      "  #include <colorspace_fragment>",
      "}"].join("\n"));
    last.material.toneMapped = true;
    const run = (p, target, tex, name) => { if (tex) p.material.uniforms[name || "t"].value = tex.texture; renderer.setRenderTarget(target); p.render(renderer); };
    const soften = (from, a, b) => { const d = blur.material.uniforms.d.value; d.set(1 / a.width, 0); run(blur, a, from); d.set(0, 1 / a.height); run(blur, b, a); };
    post = {
      size(w, h, smp) {
        if (smp !== samples) { samples = smp; full.depthTexture.dispose(); full.dispose(); full = rt({ depthBuffer: true, depthTexture: depth(), samples: smp }); }
        full.setSize(w, h); px.set(1 / w, 1 / h); const s = (t, k) => t.setSize(Math.max(1, w / k | 0), Math.max(1, h / k | 0));
        s(q1, 4); s(q2, 4); s(shafts, 4); s(e1, 8); s(e2, 8); last.material.uniforms.aa.value = smp ? 0 : 1; contact.size(w, h);
      },
      contact(k) { aoOn = k > 0; last.material.uniforms.aoK.value = k; },
      render() {
        renderer.setRenderTarget(full); renderer.render(scene, camera);
        if (aoOn) { contact.render(renderer, full.depthTexture); last.material.uniforms.hz.value.set(scene.fog.near * 0.3, scene.fog.near + scene.fog.far * 0.3); }
        run(bright, q1, full);
        if (sunP.z > 0.001) { run(march, shafts, q1); soften(shafts, q2, shafts); }
        soften(q1, q2, q1); soften(q1, e1, e2);
        const u = last.material.uniforms; u.g1.value = q1.texture; u.g2.value = e2.texture; u.r.value = shafts.texture;
        run(last, null, full);
      }
    };
  }

  /* ---------------------------------------------------------------- quality follows the machine: it steps down when frames take too long and back up when there is room */
  const LEVELS = low ? [{ pr: 0.65, sh: 3, grass: 0.4 }, { pr: 0.85, sh: 2, grass: 0.7 }, { pr: 1.25, sh: 2, grass: 1 }]
    : [{ pr: 0.6, sh: 3, grass: 0.15, far: 0.6, trees: [0, 14], ao: 0 }, { pr: 0.75, sh: 3, grass: 0.3, far: 0.75, trees: [0, 20], ao: 0 }, { pr: 0.9, sh: 2, grass: 0.45, far: 0.9, trees: [7, 32], ao: 0.8, relief: 1 }, { pr: 1, sh: 2, grass: 0.6, trees: [14, 46], ao: 0.9, relief: 1 }, { pr: 1.5, sh: 1, grass: 0.75, aa: 4, trees: [22, 64], ao: 1, relief: 1 },
      { pr: 2, over: 1.4, sh: 1, grass: 1, aa: 4, trees: [38, 110], ao: 1, relief: 1, map: 4096 }];
  const saved = parseInt(localStorage.getItem("hd-level"), 10);
  let level = saved >= 0 && saved < LEVELS.length ? saved : low ? 1 : 2, TOP = low ? 2 : 4, cap2 = TOP, lastT = 0, times = [], goodRuns = 0, shTick = 0;
  const GFX = low ? { Low: 0, Medium: 1, High: 2 } : { Low: 0, Medium: 2, High: 4, Ultra: 5 }; let gfx = localStorage.getItem("hd-gfx"); if (!(gfx in GFX)) gfx = "Auto"; else level = GFX[gfx];
  function setQuality(n) { gfx = n in GFX ? n : "Auto"; try { localStorage.setItem("hd-gfx", gfx); } catch (e) {} times = []; cap2 = TOP; if (gfx !== "Auto") setLevel(GFX[gfx]); else if (level > TOP) setLevel(TOP); }
  function pace() {
    if (gfx !== "Auto") return;
    const now = performance.now(), d = now - lastT; lastT = now; if (d < 2 || d > 400) return;
    times.push(d); if (times.length < 50) return;
    times.sort((a, b) => a - b); const med = times[25]; times = [];
    if (med > 30 && level > 0) { cap2 = Math.max(0, level - 1); setLevel(level - (med > 55 && level > 1 ? 2 : 1)); goodRuns = 0; }
    else if (med < 19 && level < cap2) { if (++goodRuns >= 3) { goodRuns = 0; setLevel(level + 1); } } else goodRuns = 0;
  }
  const treeL = { full: 0, lite: 14, dirty: false };
  const reach = () => LEVELS[level].far || 1;                  // how far buildings are drawn, as a share of the full distance
  renderer.domElement.addEventListener("webglcontextrestored", () => applyTod());          // the sky's light has to be drawn again after a graphics reset
  function setLevel(n) { level = n; scene.fog.far = FOG_FAR * now.fog[1] * reach(); try { localStorage.setItem("hd-level", String(n)); } catch (e) {} resize(); for (const p of patches) p.share = LEVELS[n].grass;
    const L = LEVELS[n], q = L.map || (low ? 1024 : 2048); setRelief(!!L.relief); if (post) post.contact(L.ao || 0); treeL.full = (L.trees || [0, 14])[0]; treeL.lite = (L.trees || [0, 14])[1]; treeL.dirty = true;
    if (sun.shadow.mapSize.x !== q) { sun.shadow.mapSize.set(q, q); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } }
  applyTod();

  /* ---------------------------------------------------------------- cameras */

  const CAMS = [
    { name: "Chase", d: 9, h: 3.4, look: 1.3, ahead: 7, fov: 60 },
    { name: "Close chase", d: 6, h: 2.2, look: 1.15, ahead: 6, fov: 64 },
    { name: "High", d: 20, h: 13, look: 0, ahead: 5, fov: 58 },
    { name: "Overhead", d: 6, h: 70, look: 0, ahead: 0, fov: 55 },
    { name: "Bonnet", bonnet: true, fov: 72 }
  ];
  let camIdx = Math.min(CAMS.length - 1, +(localStorage.getItem("hd-cam") || 0) || 0);
  let eyeZ = 0, eyeH = 1.66, bob = 0, camHead = 0, camInit = false, lastSp = 0, pitch = 0, roll = 0, lastCar = { x: NaN, y: NaN };
  const camPos = new THREE.Vector3(), lookAt = new THREE.Vector3(), tmp = new THREE.Vector3();

  function resize() {
    const w = innerWidth, h = innerHeight, L = LEVELS[level];
    renderer.setPixelRatio(Math.max(L.over || 0, Math.min(L.pr, Math.max(1, devicePixelRatio || 1))));
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    if (post) post.size(renderer.domElement.width, renderer.domElement.height, L.aa || 0);
  }
  addEventListener("resize", resize); setLevel(level);

  // where the sun sits on the screen, and whether a building or the edge of the view hides it
  function updateSun(dt) {
    if (!post) return;
    tmp.copy(camera.position).addScaledVector(SEEN, 1000).project(camera);
    const front = camera.getWorldDirection(_v).dot(SEEN) > 0.1;
    if ((sunTick++ & 7) === 0 && front) {
      sunSeen = life && life.covered(camera.position.x, camera.position.z, camera.position.y) ? 0 : 1; const flat = Math.hypot(SUN_DIR.x, SUN_DIR.z), p = camera.position;
      for (let f = 4; f < 90 && sunSeen; f += 5) {
        const x = p.x + SUN_DIR.x / flat * f, z = p.z + SUN_DIR.z / flat * f, y = p.y + SUN_DIR.y / flat * f;
        C.forNearBuildings(x, z, 0, (b) => { const dx = x - b.x, dz = z - b.y; if (y < (b.tall ? 15 : 6) && Math.abs(dx * b.ca + dz * b.sa) < b.w / 2 && Math.abs(-dx * b.sa + dz * b.ca) < b.h / 2) sunSeen = 0; });
      }
    }
    const edge = front ? THREE.MathUtils.clamp(1.35 - Math.max(Math.abs(tmp.x), Math.abs(tmp.y)), 0, 0.35) / 0.35 : 0;
    sunVis += (sunSeen * now.flare - sunVis) * Math.min(1, dt * 6);
    sunP.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5, edge * sunVis); aspU.value = camera.aspect;
  }
  const _v = new THREE.Vector3(); let wasEyes = false;
  function render(dt) {
    dt = Math.min(dt || 0.016, 0.05);
    const c = game.car, sp = Math.hypot(c.vx, c.vy), P = game.ped, rd = game.ride, foot = P.on && !rd;
    // the car the camera follows: yours, or the one you are a passenger in
    const V = rd ? { x: rd.x, y: rd.y, a: rd.a, vx: Math.cos(rd.a) * rd.sp, vy: Math.sin(rd.a) * rd.sp, bumpT: 0, k: rd.k, z: rd.z } : c, VS = VEH[V.k], vz = V.z || 0, zoom = VS.cam, me = foot ? P : V;
    const teleported = !(Math.hypot(me.x - lastCar.x, me.y - lastCar.y) < 60);
    lastCar.x = me.x; lastCar.y = me.y;
    if (teleported) { camInit = false; streamChunks(me.x, me.y, 400); }
    else streamChunks(me.x, me.y, low ? 4 : 6);

    // player car pose: body squats under acceleration and leans out of turns
    const k0 = C.keys(); dressPlayer(c); syncParked(me);
    player.position.set(c.x, 0.06 + c.z, c.y); player.rotation.y = -c.a;
    const acc = (sp - lastSp) / Math.max(dt, 1e-3); lastSp = sp;
    pitch += (THREE.MathUtils.clamp(acc * 0.004, -0.05, 0.035) - pitch) * Math.min(1, dt * 6);
    roll += (THREE.MathUtils.clamp(-(c.steer || 0) * Math.min(1, sp / 25) * 0.07, -0.07, 0.07) - roll) * Math.min(1, dt * 5);
    const u = player.userData, fwd = Math.cos(c.a) * c.vx + Math.sin(c.a) * c.vy, ease = Math.min(1, dt * 5), B = u.body.rotation;
    if (u.lean) { B.x += ((P.on ? -0.14 : (c.steer || 0) * Math.min(1, sp / 12) * u.lean) - B.x) * ease; B.z = pitch * 0.6; }        // two-wheelers lean into the corner, or rest on the stand
    else if (u.rotor) { const up = Math.min(1, c.z / 2); B.x += ((c.steer || 0) * 0.28 * up * Math.min(1, 0.3 + sp / 25) - B.x) * ease * 0.6; B.z += ((-fwd / 46 * 0.24 - (k0.gas ? 0.07 : k0.brake ? -0.1 : 0)) * up - B.z) * ease * 0.6; u.shadow.visible = c.z < 0.3; }
    else B.set(roll, 0, pitch);
    KIT.animate(player, fwd, dt, c.rotor); seats(player, !P.on, !P.on && !!window.HDnet && game.peers.some((q) => q.ride && q.ride === window.HDnet.myId()));
    for (const w of u.front) w.rotation.y = -(c.steer || 0) * (u.steer || 0.45);
    const k = k0; if (u.tail) u.tail.color.set(!P.on && (k.brake || fwd < -0.5) ? "#ff2a2a" : "#7a1010");
    headL.visible = !P.on && c.k !== "cycle";

    syncNPCs(dt);
    updatePeds(dt); mobs.frame(dt);
    updateHero(dt);
    syncPeers(dt);
    for (const f of patches) f.go(me.x, me.y);
    if (forest) { forest.update(me.x, me.y, treeL, treeL.dirty); treeL.dirty = false; }
    if (campus) campus.update(me.x, me.y, me.z || 0, foot && !!P.lift, foot);
    if (life) life.update(dt, me, camera.position, !!now.wet, NIGHT > 0.5);
    if (!P.on) driveEffects(dt, c, sp, fwd); else lastWheels = null;
    updatePuffs(dt);
    if (train) train.update(dt, me.x, me.y);
    if (birds.visible) updateBirds(dt, me.x, me.y);
    skyU.time.value = game.t; AIR.t.value = C.reduceMotion ? 0 : game.t;
    if (waterMat.normalMap) waterMat.normalMap.offset.set(game.t * 0.012, game.t * 0.02);

    // destination beacon and route
    const t = C.currentTarget();
    beacon.visible = !!t;
    if (t) { const in1 = t.walk && foot; beacon.position.set(t.x, in1 ? t.z : 0, t.y); beacon.scale.set(in1 ? 0.08 : 1, in1 ? 0.024 : 1, in1 ? 0.08 : 1); const s = 1 + Math.sin(game.t * 3) * 0.06; beacon.userData.ring.scale.set(s, s, 1); }
    if (game.route !== routeRef) { routeRef = game.route; buildRoute(routeRef); }
    chevronTex.offset.x = -(game.t * 0.6 % 1);

    // camera
    const cam = CAMS[camIdx];
    let hx, hz, wantFov;
    if (foot) {
      const K = game.look, down = window.HDlife && window.HDlife.V.dead ? Math.min(1, window.HDlife.V.dead / 2) : 0, pt = K.pitch - down * 0.5, psp = Math.hypot(P.vx, P.vy), up0 = P.fl || 0, air = P.z > up0 + 0.05;
      player.visible = true;
      if (!camInit) { camHead = P.a; eyeZ = P.z; }
      eyeZ = air || P.lift || Math.abs(P.z - eyeZ) > 1.2 ? P.z : eyeZ + (P.z - eyeZ) * Math.min(1, dt * 12);                     // stairs feel like a slope
      if (K.fp) {
        // through your own eyes
        camHead = P.a; hx = Math.cos(P.a); hz = Math.sin(P.a); bob += psp * dt * (psp > 3.5 ? 2.1 : 4.0);
        const b = C.reduceMotion || air ? 0 : Math.min(1, psp / 2) * (psp > 3.5 ? 0.05 : 0.026), ca = Math.cos(pt);
        const low0 = window.HDlife && window.HDlife.V.seat ? 1.2 : window.HDlife && window.HDlife.V.downT > 0 ? 0.35 + 1.31 * Math.max(0, 1 - window.HDlife.V.downT / 1.3) : 1.66; eyeH += (low0 - eyeH) * Math.min(1, dt * 8); camPos.set(P.x - hz * Math.cos(bob) * b * 0.6, eyeH + eyeZ + Math.sin(bob * 2) * b, P.y + hx * Math.cos(bob) * b * 0.6);
        lookAt.set(camPos.x + hx * ca * 10, camPos.y + Math.sin(pt) * 10, camPos.z + hz * ca * 10);
        wantFov = (camera.aspect < 1 ? 80 : 68) + Math.max(0, psp - 2) * 1.1;
      } else {
        // over the shoulder, swinging round behind you; the mouse moves it up and down too
        camHead += Math.atan2(Math.sin(P.a - camHead), Math.cos(P.a - camHead)) * Math.min(1, dt * (K.locked ? 18 : pt ? 9 : 4));
        hx = Math.cos(camHead); hz = Math.sin(camHead);
        const st = C.campus && C.campus.tower.stair, lp = st && C.campus.inTower(P.x, P.y) ? C.campus.toL(P.x, P.y) : null, steps = !!lp && lp[0] > st.x0 && lp[0] < st.x1 + 0.6 && lp[1] > st.y0 && lp[1] < st.y1;       // close and low on the stairs, under the flight above
        const tall = camera.aspect < 1 ? 1.35 : 1, D = (steps ? 0.48 : 1) * (4.3 * tall + Math.min(psp, 6.4) * 0.15) * Math.cos(pt), side = 0.5, head = eyeZ + 1.5;
        tmp.set(P.x - hx * D + hz * side, Math.max(eyeZ + 0.3, 2.1 * (tall > 1 ? 1.3 : 1) + eyeZ - Math.sin(pt) * 4), P.y - hz * D - hx * side);
        const rf = C.campus && C.campus.indoors(P.x, P.y) ? (C.campus.inTower(P.x, P.y) || P.z > 1 || C.campus.toL(P.x, P.y)[1] > 138 ? (up0 < C.campus.tower.top - 1 ? up0 + 3.05 : 1e9) : C.campus.CEIL - 0.25) : 1e9; tmp.y = Math.min(tmp.y, steps ? eyeZ + 1.75 : rf);       // below the ceiling
        // keep the camera out of walls: pull it in if anything stands between it and you
        const reachTo = (T) => { let pull = 1; const lowY = Math.min(T.y, head) - 0.1;
        C.forNearBuildings(P.x, P.y, 1, (b) => {                   // where the line from you to the camera enters each box
          if (b.veh || b.off || b.thin || b.ht < lowY || (b.z0 || 0) > Math.max(T.y, head)) return;
          const px = P.x - b.x, py = P.y - b.y, qx = T.x - b.x, qy = T.z - b.y, ax = px * b.ca + py * b.sa, ay = -px * b.sa + py * b.ca, dx = qx * b.ca + qy * b.sa - ax, dy = -qx * b.sa + qy * b.ca - ay, hx = b.w / 2 + 0.22, hy = b.h / 2 + 0.22;
          let t0 = 0, t1 = 1; for (const [o, d, h] of [[ax, dx, hx], [ay, dy, hy]]) { if (Math.abs(d) < 1e-6) { if (Math.abs(o) > h) return; continue; } const u = (-h - o) / d, v = (h - o) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); }
          if (t0 < t1) pull = Math.min(pull, t0);
        }); return pull; };
        let pull = reachTo(tmp);
        if (pull < 1) { pull = Math.max(0.1, pull); tmp.x = P.x + (tmp.x - P.x) * pull; tmp.z = P.y + (tmp.z - P.y) * pull; tmp.y = head + 0.35 + (tmp.y - head - 0.35) * pull; }
        if (!camInit) camPos.copy(tmp); else {
          camPos.lerp(tmp, Math.min(1, dt * (K.locked ? 20 : 11)));
          const q = reachTo(camPos); if (q < 1) { camPos.x = P.x + (camPos.x - P.x) * q; camPos.z = P.y + (camPos.z - P.y) * q; }            // nor may it cut a corner on its way
        }
        hero.visible = hero.visible && Math.hypot(camPos.x - P.x, camPos.z - P.y) > 0.55;                        // too close to see yourself
        lookAt.set(P.x + Math.cos(P.a) * 2.2, 1.45 + eyeZ + Math.sin(pt) * 2, P.y + Math.sin(P.a) * 2.2);
        wantFov = 58 + psp * 0.9;
      }
      camera.position.copy(camPos);
      { const VT = window.HDlife && window.HDlife.V; if (VT && VT.dead && !K.fp) lookAt.set(P.x, 0.5 + eyeZ, P.y); if (VT && VT.shake > 0.01 && !C.reduceMotion) { const q = VT.shake * VT.shake * 0.11; camera.position.x += Math.sin(game.t * 61) * q; camera.position.y += Math.sin(game.t * 83) * q; camera.position.z += Math.cos(game.t * 71) * q; } }
    } else {
      const vsp = Math.hypot(V.vx, V.vy), vfwd = Math.cos(V.a) * V.vx + Math.sin(V.a) * V.vy;
      const velHead = vsp > 4 ? Math.atan2(V.vy, V.vx) : V.a;
      const fwdMoving = vfwd > -1;
      const wantHead = fwdMoving ? Math.atan2(Math.sin(V.a) * 0.7 + Math.sin(velHead) * 0.3, Math.cos(V.a) * 0.7 + Math.cos(velHead) * 0.3) : V.a;
      if (!camInit) camHead = wantHead;
      camHead += Math.atan2(Math.sin(wantHead - camHead), Math.cos(wantHead - camHead)) * Math.min(1, dt * (cam.bonnet ? 30 : 4.5));
      hx = Math.cos(camHead); hz = Math.sin(camHead);
      if (cam.bonnet) {
        const ex = VS.fly ? 1.5 : VS.len > 7 ? VS.len / 2 + 0.2 : VS.two ? 0.35 : VS.on ? -0.4 : 0.4, ey = (VS.fly ? 1.5 : VS.len > 7 ? 2.2 : VS.two ? 1.5 : VS.on ? 2.0 : V.k === "jeep" ? 1.6 : 1.42) + vz;      // from the driver's eyes
        camPos.set(V.x + Math.cos(V.a) * ex, ey, V.y + Math.sin(V.a) * ex);
        lookAt.set(V.x + Math.cos(V.a) * 30, ey - 0.3 - Math.min(9, vz * 0.22), V.y + Math.sin(V.a) * 30);
        camera.position.copy(camPos);
        player.visible = !!rd; if (rd && others.get(rd) && others.get(rd).car) others.get(rd).car.visible = false;
      } else {
        player.visible = true;
        const speedPull = Math.min(vsp / 46, 1) * (cam.h > 20 ? 0 : 1.6);
        const tall = camera.aspect < 1 && cam.h < 20 ? 1.55 : 1;
        const D = cam.d * tall * (cam.h > 20 ? 1 : zoom) + speedPull, Hh = cam.h * (tall > 1 ? 1.45 : 1) * (cam.h > 20 ? 1 : Math.max(0.82, VS.fly ? 1.7 : zoom * 0.9)) + vz;
        tmp.set(V.x - hx * D, Hh, V.y - hz * D);
        if (!camInit) camPos.copy(tmp); else { camPos.lerp(tmp, Math.min(1, dt * 7)); if (vz > 0.1) camPos.y = Math.max(camPos.y, vz + 1.2); }
        lookAt.set(V.x + Math.cos(V.a) * cam.ahead, cam.look + vz * 0.97 + (VS.fly || VS.len > 7 ? 0.8 : 0), V.y + Math.sin(V.a) * cam.ahead);
        camera.position.copy(camPos);
        if (V.bumpT > 0 && !C.reduceMotion) camera.position.y += (Math.random() - 0.5) * Math.min(0.35, Math.max(0, V.bumpT - 0.5));
      }
      wantFov = cam.fov + Math.min(vsp, 46) * 0.32;
    }
    camInit = true; { const n = foot ? 0.12 : camera.position.y > 20 ? 1.6 : 0.7; if (camera.near !== n) { camera.near = n; camera.updateProjectionMatrix(); camera.fov = wantFov; } const eyes = foot && game.look.fp; if (eyes !== wasEyes) { wasEyes = eyes; document.body.classList.toggle("eyes", eyes); camera.fov = wantFov; camera.updateProjectionMatrix(); } }
    camera.lookAt(lookAt);
    if (Math.abs(camera.fov - wantFov) > 0.05) { camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }

    // sun and shadow box follow you
    const upz = foot ? P.z : 0; sun.position.set(me.x + SUN_DIR.x * 250, SUN_DIR.y * 250 + upz, me.y + SUN_DIR.z * 250);
    sun.target.position.set(me.x + hx * 20, upz, me.y + hz * 20);
    sky.position.copy(camera.position);

    // cull far chunks, signs and labels cheaply
    for (const m of roadChunks) {
      m.visible = Math.hypot(m.userData.c[0] - me.x, m.userData.c[1] - me.y) < FOG_FAR + 200;
      for (const ch of m.children) if (ch.userData.pool) ch.visible = NIGHT > 0;
    }
    bChunks.forEach((g, k) => { const i = k.indexOf(","); g.visible = Math.hypot((+k.slice(0, i) + 0.5) * BCH - me.x, (+k.slice(i + 1) + 0.5) * BCH - me.y) < LOAD_R * reach() + 60; });
    for (const g of signs.children) g.visible = Math.hypot(g.position.x - me.x, g.position.z - me.y) < 420;
    stars.position.copy(camera.position);
    for (const l of labels) l.visible = Math.hypot(l.position.x - me.x, l.position.z - me.y) < 900;

    if (HD3D.freeCam) { const f = HD3D.freeCam; camera.position.set(f[0], f[1], f[2]); camera.lookAt(f[3], f[4], f[5]); camera.fov = f[6]; camera.updateProjectionMatrix(); sky.position.copy(camera.position); }       // for taking pictures
    arms.update(foot && game.look.fp && !HD3D.freeCam, camera, game.t, dt, Math.sin(bob * 2) * 0.006);
    camera.updateMatrixWorld(); if (crowd) crowd.update(dt, camera); if (counters) counters.update(me); updateSun(dt);
    pace();
    if (shTick++ % LEVELS[level].sh === 0) renderer.shadowMap.needsUpdate = true;       // shadows may lag a frame or two
    if (post) post.render(); else renderer.render(scene, camera);
  }

  function cycleCamera() {
    camIdx = (camIdx + 1) % CAMS.length; camInit = false;
    try { localStorage.setItem("hd-cam", String(camIdx)); } catch (e) {}
    return CAMS[camIdx].name;
  }

  // world point -> [screen x, screen y, distance (negative when behind you)], for name tags
  function project(x, y, z) {
    _v.set(x, y, z); const d = _v.distanceTo(camera.position), f = tmp.copy(_v).applyMatrix4(camera.matrixWorldInverse).z < 0; _v.project(camera);
    return [(_v.x * 0.5 + 0.5) * innerWidth, (-_v.y * 0.5 + 0.5) * innerHeight, f ? d : -d];
  }
  window.HD3D = { ok: true, thin, levels: LEVELS, setLevel, render, project, greet, stepOut, heroAct, heroHold, mobs, hero, kit: KIT, peds, others, cycleCamera, cycleTime, setTime, setWeather, weather: () => SKIES[skyIdx], setQuality, qualityName: () => gfx, timeName: () => TOD[todIdx].name, renderer, scene, camera, quality: low ? "low" : "high", level: () => level, setLevel, info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, chunks: bChunks.size, people: crowd ? crowd.count : 0, npcs: npcMeshes.size }) };
  dispatchEvent(new Event("hd3d-ready"));
}
