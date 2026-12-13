/* Haldwani Drive: what you hear. Footsteps, wind, birds, crickets, traffic, rain, doors and people talking,
   all made in the browser (no sound files). Sounds with a place are louder when near and come from the left or right. */
(function () {
  "use strict";
  var C, game, D, AC = null, out, loops = {}, buf, steps = 0, foot = 0, nextBird = 2, nextChat = 1, last = 0;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function setup(ac) {
    AC = ac; out = AC.createGain(); out.gain.value = 0; out.connect(AC.destination);
    buf = AC.createBuffer(1, AC.sampleRate * 3, AC.sampleRate); var d = buf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    loops.wind = loop("lowpass", 330, 0.6); loops.traffic = loop("lowpass", 110, 0.9); loops.rain = loop("highpass", 1500, 0.3); loops.drum = loop("lowpass", 420, 0.5);
    loops.cricket = osc(4300); loops.crowd = loop("bandpass", 520, 1.3);
  }
  function loop(type, f, q) {
    var s = AC.createBufferSource(), b = AC.createBiquadFilter(), g = AC.createGain(), p = AC.createStereoPanner ? AC.createStereoPanner() : null; s.buffer = buf; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0;
    s.connect(b); b.connect(g); if (p) { g.connect(p); p.connect(out); } else g.connect(out); s.start(0, Math.random() * 2); return { g: g.gain, p: p && p.pan, f: b.frequency };
  }
  function osc(f) { var o = AC.createOscillator(), m = AC.createOscillator(), mg = AC.createGain(), g = AC.createGain(), k = AC.createGain(); o.frequency.value = f; m.type = "square"; m.frequency.value = 17; mg.gain.value = 0.5; k.gain.value = 0.5; m.connect(mg); mg.connect(k.gain); o.connect(k); k.connect(g); g.gain.value = 0; g.connect(out); o.start(); m.start(); return { g: g.gain }; }
  function to(l, v, pan) { l.g.setTargetAtTime(v, AC.currentTime, 0.35); if (l.p && pan !== undefined) l.p.setTargetAtTime(pan, AC.currentTime, 0.15); }
  // where a spot is heard from: [loudness 0-1, left -1 .. right 1]
  function hear(x, y, z, reach) { var a = C.actor(), dx = x - a.x, dy = y - a.y, d = Math.hypot(dx, dy, ((z || 0) - (a.z || 0)) * 3); return [Math.max(0, 1 - d / reach) * Math.max(0, 1 - d / reach), d < 0.6 ? 0 : Math.max(-0.85, Math.min(0.85, (-Math.sin(a.a) * dx + Math.cos(a.a) * dy) / Math.hypot(dx, dy)))]; }
  function chain(pan, g) { g.connect(out); if (AC.createStereoPanner && pan) { g.disconnect(); var p = AC.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(out); } }
  // a short burst of filtered noise: steps, thuds, latches
  function puff(type, f, q, dur, vol, pan, when) { if (vol < 0.0008) return; var t = AC.currentTime + (when || 0), s = AC.createBufferSource(), b = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = buf; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(b); b.connect(g); chain(pan, g); s.start(t, Math.random() * 2, dur + 0.05); }
  function note(f0, f1, dur, vol, pan, when, type) { if (vol < 0.0008) return; var t = AC.currentTime + (when || 0), o = AC.createOscillator(), g = AC.createGain(); o.type = type || "sine"; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); chain(pan, g); o.start(t); o.stop(t + dur + 0.02); }
  function inPoly(q, x, y) { var c = false; for (var i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < (q[j][0] - q[i][0]) * (y - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; }
  function surface(p) { if (D && (D.indoors(p.x, p.y) || p.z > 0.5)) return "tile"; if (D && D.lawns.some(function (l) { return inPoly(l, p.x, p.y); })) return "grass"; if (game.road || (D && D.inside(p.x, p.y))) return "road"; return "grass"; }
  var STEP = { tile: ["bandpass", 1500, 1.1, 0.06, 0.1], road: ["bandpass", 640, 0.8, 0.075, 0.12], grass: ["highpass", 2100, 0.4, 0.11, 0.045] };
  function step(run, wet) { var s = STEP[surface(game.ped)], v = s[4] * (run ? 1.6 : 1) * rnd(0.75, 1.1); foot ^= 1; puff(s[0], s[1] * rnd(0.88, 1.14), s[2], s[3], v, foot ? 0.12 : -0.12); puff("lowpass", 130, 0.8, 0.07, v * 1.3, 0, 0.004); if (wet) puff("highpass", 2600, 0.5, 0.12, 0.03, 0, 0.02); }
  // talking without words: a voice-like buzz through two vowels
  function voice(x, y, z, reach) { var h = hear(x, y, z, reach); if (h[0] < 0.02) return; var f = Math.random() < 0.5 ? rnd(105, 145) : rnd(190, 245), n = 2 + (Math.random() * 4 | 0), t = 0; for (var i = 0; i < n; i++) { var dur = rnd(0.09, 0.2), t0 = AC.currentTime + t, o = AC.createOscillator(), b = AC.createBiquadFilter(), g = AC.createGain(); o.type = "sawtooth"; o.frequency.setValueAtTime(f * rnd(0.92, 1.15), t0); b.type = "bandpass"; b.Q.value = 2.2; b.frequency.setValueAtTime(rnd(350, 900), t0); b.frequency.linearRampToValueAtTime(rnd(400, 1300), t0 + dur); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.07 * h[0], t0 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); o.connect(b); b.connect(g); chain(h[1], g); o.start(t0); o.stop(t0 + dur + 0.02); t += dur + rnd(0.02, 0.09); } }
  var DIN = { "Canteen": 1, "Cafe": 1, "Student Lounge": 0.7, "Reception": 0.45, "Library": 0.08 };
  function tick(now) {
    requestAnimationFrame(tick); var dt = Math.min(0.1, (now - last) / 1000 || 0); last = now; if (!C) return;
    if (!AC) { if (C.audio()) setup(C.audio()); else return; }
    var on = game.sound && game.state === "play"; out.gain.setTargetAtTime(on ? 1 : 0, AC.currentTime, 0.12); if (!on) return;
    var a = C.actor(), p = game.ped, walking = p.on && !game.ride, H = window.HD3D && window.HD3D.ok ? window.HD3D : null, night = !!H && H.timeName() === "Night", sky = H ? H.weather() : "Clear", wet = sky === "Rain", z = a.z || 0;
    var room = !!D && D.indoors(a.x, a.y) && !(D.inTower(a.x, a.y) ? z > D.tower.top - 1 : z > D.H), name = D ? (D.place(a.x, a.y, z) || "").split(",")[0] : "";
    if (walking && !p.lift) {
      var sp = Math.hypot(p.vx, p.vy), air = p.z > (p.fl || 0) + 0.05; if (air) p.wasAir = true; else if (p.wasAir) { p.wasAir = false; step(true, wet && !room); }
      if (sp > 0.5 && !air) { steps += sp * dt; if (steps > (sp > 3.5 ? 1.5 : 0.78)) { steps = 0; step(sp > 3.5, wet && !room); } }
    }
    to(loops.wind, (room ? 0.006 : 0.03) + Math.min(0.07, z * 0.002) * (room ? 0.2 : 1) + (sky === "Clear" ? 0 : 0.012)); loops.wind.f.setTargetAtTime(300 + 90 * Math.sin(now * 0.0006) + 50 * Math.sin(now * 0.0017), AC.currentTime, 0.3);
    var far = D ? hear(719, 10570, 0, 520) : [0.3, 0]; to(loops.traffic, (D && D.inside(a.x, a.y) ? 0.05 + far[0] * 0.3 : 0.16) * (room ? 0.35 : 1) * (night ? 0.6 : 1), far[1] * 0.6);
    to(loops.rain, wet ? (room ? 0.008 : 0.05) : 0); to(loops.drum, wet ? (room ? 0.05 : 0.02) : 0); to(loops.cricket, night && !room && !wet ? 0.0035 : 0);
    var din = room ? (DIN[name] || (/^(Classroom|Lecture)/.test(name) ? 0.25 : /corridor|Lobby/i.test(name) ? 0.3 : 0.12)) : 0.04; to(loops.crowd, 0.03 * din * (0.75 + 0.25 * Math.sin(now * 0.0013) * Math.sin(now * 0.0031)));
    if ((nextBird -= dt) < 0) { nextBird = rnd(0.8, sky === "Clear" ? 4 : 8) * (H && H.timeName() === "Morning" ? 0.5 : 1); if (!night && !wet) { var f = rnd(2300, 4200), pan = rnd(-0.8, 0.8), v = room ? 0.003 : rnd(0.008, 0.022); for (var i = 0, n = 2 + (Math.random() * 4 | 0); i < n; i++) note(f * rnd(0.9, 1.1), f * rnd(0.7, 1.35), rnd(0.05, 0.11), v, pan, i * rnd(0.1, 0.17)); } }
    if (D && (nextChat -= dt) < 0) {
      nextChat = rnd(0.25, 0.9); var l = D.posts.filter(function (q) { return q.g === 6 && !(q.s && q.s.off) && Math.abs(q.z - z) < 2 && Math.hypot(q.x - a.x, q.y - a.y) < 14; }); if (l.length) { var q = l[Math.random() * l.length | 0]; voice(q.x, q.y, q.z, 14); }
      else if (din > 0.4) voice(a.x + rnd(-8, 8), a.y + rnd(-8, 8), z, 16);
      if (din === 1 && Math.random() < 0.3) note(rnd(1900, 3300), rnd(1800, 3000), 0.12, 0.012, rnd(-0.6, 0.6), 0, "triangle");                       // plates and cups
    }
    if (D) D.doors.forEach(function (d) { if (!d.snd) return; var s = d.snd, h = hear(d.x, d.y, d.z, 22); d.snd = 0; if (s === 1) { puff("bandpass", 2300, 3, 0.04, 0.12 * h[0], h[1]); note(190, 265, 0.4, 0.016 * h[0], h[1], 0.07, "sawtooth"); } else { note(250, 180, 0.3, 0.012 * h[0], h[1], 0, "sawtooth"); puff("lowpass", 190, 1, 0.2, 0.6 * h[0], h[1], 0.36); puff("bandpass", 1900, 3, 0.04, 0.1 * h[0], h[1], 0.38); } });
  }
  function ready() { C = window.HDcore; game = C.game; D = C.campus; }
  if (window.HDcore) ready(); else addEventListener("hdcore-ready", ready, { once: true });
  requestAnimationFrame(tick);
  /* things that happen: blows, falls, eating, warnings. With a place they get quieter with distance; without one they are yours */
  function fx(n, x, y, z) {
    if (!AC || !C || !game.sound) return; var h = x === undefined ? [1, 0] : hear(x, y, z, 24), v = h[0], p = h[1]; if (v < 0.02) return;
    if (n === "whoosh") { puff("bandpass", rnd(700, 950), 1.1, 0.14, 0.09 * v, p); puff("bandpass", 1700, 0.8, 0.09, 0.04 * v, p, 0.03); }
    else if (n === "hit" || n === "kick") { var k = n === "kick" ? 1.3 : 1; puff("lowpass", 210 / k, 1, 0.13, 0.75 * k * v, p); puff("bandpass", rnd(1100, 1500), 1.2, 0.05, 0.28 * v, p); note(115, 52, 0.11, 0.2 * k * v, p); }
    else if (n === "block") { puff("bandpass", 620, 1.6, 0.08, 0.42 * v, p); puff("lowpass", 240, 1, 0.09, 0.35 * v, p); }
    else if (n === "fall" || n === "thud") { puff("lowpass", 130, 0.9, 0.26, 0.9 * v, p, 0.42 * (n === "fall")); puff("bandpass", 900, 0.6, 0.16, 0.09 * v, p, 0.45 * (n === "fall")); }
    else if (n === "hurt") groan(rnd(125, 150), 95, 0.2, 0.12 * v, p); else if (n === "death") { groan(150, 62, 0.75, 0.13, 0); puff("lowpass", 110, 1, 0.4, 0.9, 0, 0.6); note(196, 98, 1.6, 0.035, 0, 0.5, "triangle"); note(147, 73, 2, 0.035, 0, 0.8, "triangle"); }
    else if (n === "respawn") [262, 330, 392, 523].forEach(function (f, i) { note(f, f, 0.5, 0.045, 0, i * 0.12, "triangle"); });
    else if (n === "chew") for (var i = 0; i < 3; i++) puff("bandpass", rnd(1300, 2300), 1.5, 0.05, 0.075, 0, 0.4 + i * 0.17); else if (n === "sip") { puff("bandpass", 2600, 2, 0.28, 0.035, 0, 0.3); note(420, 190, 0.1, 0.03, 0, 0.66); }
    else if (n === "coin") { note(2300, 2260, 0.12, 0.04, 0); note(3050, 3000, 0.2, 0.035, 0, 0.07); } else if (n === "tap") puff("bandpass", 1800, 2, 0.03, 0.05, 0); else if (n === "sit") puff("lowpass", 300, 0.8, 0.14, 0.14, 0);
    else if (n === "heart") { note(62, 44, 0.12, 0.3, 0); note(56, 40, 0.14, 0.22, 0, 0.17); } else if (n === "pant") for (var j = 0; j < 3; j++) { puff("bandpass", 1150, 0.7, 0.28, 0.035, 0, j * 0.62); puff("bandpass", 720, 0.7, 0.26, 0.03, 0, j * 0.62 + 0.31); }
    else if (n === "warn") { note(440, 440, 0.16, 0.05, 0, 0, "triangle"); note(349, 349, 0.24, 0.05, 0, 0.18, "triangle"); } else if (n === "whistle") [0, 0.34].forEach(function (t) { for (var q = 0; q < 7; q++) note(2350 + (q % 2) * 190, 2400 + (q % 2) * 190, 0.04, 0.05, 0, t + q * 0.035); });
    else if (n === "voice" && x !== undefined) voice(x, y, z, 18);
  }
  function groan(f0, f1, dur, vol, pan) { if (vol < 0.001) return; var t = AC.currentTime, o = AC.createOscillator(), b = AC.createBiquadFilter(), g = AC.createGain(); o.type = "sawtooth"; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); b.type = "bandpass"; b.Q.value = 1.6; b.frequency.setValueAtTime(760, t); b.frequency.linearRampToValueAtTime(420, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(b); b.connect(g); chain(pan, g); o.start(t); o.stop(t + dur + 0.03); }
  window.HDsound = { fx: fx, surface: function () { return surface(game.ped); }, levels: function () { var o = {}; Object.keys(loops).forEach(function (k) { o[k] = +loops[k].g.value.toFixed(4); }); return o; } };
})();
