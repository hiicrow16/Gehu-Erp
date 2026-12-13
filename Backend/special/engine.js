/* Shared parts: scenes, progress, sound, effects and the few games used more than once.
   Each experience adds its own story in its own file. Admin-written words always go in as text, never as HTML. */
window.Surprise = (function () {
  "use strict";
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pick = (a) => a[Math.floor(Math.random() * a.length)], rnd = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function h(tag, o, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(o || {})) { if (v === false || v === undefined || v === null) continue; if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "class") e.className = v; else if (k === "style") e.style.cssText = v; else if (k in e) e[k] = v; else e.setAttribute(k, v === true ? "" : v); }
    e.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false)); return e;
  }
  const svg = (markup, cls) => { const t = document.createElement("template"); t.innerHTML = markup.trim(); const e = t.content.firstElementChild; if (cls) e.setAttribute("class", cls); e.setAttribute("aria-hidden", "true"); return e; }; // only for drawings written in these files
  const HEART = "M12 21C5.5 15.7 2 12.4 2 8.2 2 5.2 4.3 3 7.1 3 9 3 10.9 4 12 5.7 13.1 4 15 3 16.9 3 19.7 3 22 5.2 22 8.2c0 4.2-3.5 7.5-10 12.8z";
  const heart = (cls) => svg(`<svg viewBox="0 0 24 24"><path d="${HEART}"/></svg>`, cls);
  const text = (cls, t, tag) => h(tag || "p", { class: cls }, t);
  const same = (a) => String(a).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();

  /* ------------------------------------------------------------------ sound: made here, nothing to download */
  const snd = { on: true, music: false, ac: null, out: null, tune: null, file: null, next: 0, n: 0, timer: 0 };
  function wake() { if (!snd.ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; try { snd.ac = new A(); } catch (e) { return null; } snd.out = snd.ac.createGain(); snd.out.gain.value = 0.5; snd.out.connect(snd.ac.destination); } if (snd.ac.state === "suspended") snd.ac.resume().catch(() => {}); return snd.ac; }
  function tone(f, at, len, vol, type, to) { const a = snd.ac, o = a.createOscillator(), g = a.createGain(), t = a.currentTime + at; o.type = type || "sine"; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(snd.out); o.start(t); o.stop(t + len + 0.03); }
  function hiss(at, len, vol, freq) { const a = snd.ac, n = Math.floor(a.sampleRate * len), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n); const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); f.type = "bandpass"; f.frequency.value = freq; g.gain.value = vol; s.buffer = b; s.connect(f).connect(g).connect(snd.out); s.start(a.currentTime + at); }
  const SFX = {
    pop: () => tone(rnd(520, 640), 0, 0.12, 0.25, "sine", 1100), tick: () => tone(1250, 0, 0.04, 0.06, "triangle"), tap: () => tone(360, 0, 0.09, 0.2, "triangle", 260),
    good: () => [523, 659, 784].forEach((f, i) => tone(f, i * 0.08, 0.28, 0.2, "triangle")), bad: () => { tone(300, 0, 0.16, 0.16, "triangle", 230); tone(230, 0.15, 0.26, 0.16, "triangle", 170); },
    win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.1, 0.55, 0.18, "triangle")), paper: () => { hiss(0, 0.22, 0.25, 3200); hiss(0.14, 0.2, 0.16, 2400); }, puff: () => hiss(0, 0.35, 0.4, 700),
    boom: () => { hiss(0, 0.5, 0.3, 320); tone(110, 0, 0.4, 0.2, "sine", 45); }, note: (i) => tone([392, 494, 587, 784, 880, 988][i % 6], 0, 0.5, 0.22, "triangle"),
  };
  const play = (n, i) => { if (snd.on && wake()) try { SFX[n](i); } catch (e) { /* sound is never essential */ } };
  function ring(f, at, vol) { tone(f, at, 1.5, vol, "sine"); tone(f * 3, at, 0.5, vol * 0.16, "sine"); }
  function score() { // keeps a second of the music box ready
    if (!snd.music || snd.file || !snd.ac || document.hidden) return; const now = snd.ac.currentTime; if (snd.next < now) snd.next = now + 0.1;
    while (snd.next < now + 1) { const [m, len, bass] = snd.tune[snd.n++ % snd.tune.length]; if (m) ring(440 * 2 ** ((m - 69) / 12), snd.next - now, 0.13); if (bass) ring(440 * 2 ** ((bass - 69) / 12), snd.next - now, 0.08); snd.next += len; }
  }
  function setMusic(on) { snd.music = on; if (snd.file) { if (on) snd.file.play().catch(() => {}); else snd.file.pause(); } else { clearInterval(snd.timer); if (on && wake()) { snd.next = 0; score(); snd.timer = setInterval(score, 400); } } const b = document.getElementById("mus"); if (b) { b.setAttribute("aria-pressed", on); b.title = b.ariaLabel = on ? "Turn music off" : "Turn music on"; } }

  /* ------------------------------------------------------------------ effects on one canvas */
  const fx = { c: null, g: null, c2: null, g2: null, p: [], raf: 0, last: 0, w: 0, h: 0, kind: null, colors: ["#e0526f"], shows: [] }, HP = new Path2D(HEART);
  function size() { const d = Math.min(devicePixelRatio || 1, 2); fx.w = innerWidth; fx.h = innerHeight; for (const [c, g] of [[fx.c, fx.g], [fx.c2, fx.g2]]) { c.width = fx.w * d; c.height = fx.h * d; g.setTransform(d, 0, 0, d, 0, 0); } }
  function add(o) { if (fx.p.length < 520) fx.p.push({ x: 0, y: 0, vx: 0, vy: 0, g: 0, r: rnd(0, 6.3), vr: rnd(-3, 3), s: 8, life: 2, t: 0, col: pick(fx.colors), kind: "dot", sway: 0, ...o }); if (!fx.raf) { fx.last = performance.now(); fx.raf = requestAnimationFrame(frame); } }
  function ambient(first) { const k = fx.kind; if (!k) return; const up = k === "heart" || k === "balloon"; add({ kind: k, amb: true, x: rnd(0, fx.w), y: first ? rnd(0, fx.h) : up ? fx.h + 40 : -30, vy: k === "star" ? 0 : (up ? -1 : 1) * rnd(14, 42), s: k === "balloon" ? rnd(14, 24) : k === "star" ? rnd(1, 2.4) : rnd(6, 14), sway: k === "star" ? 0 : rnd(8, 26), vr: k === "petal" ? rnd(-0.8, 0.8) : 0, r: k === "petal" ? rnd(0, 6.3) : 0, life: k === "star" ? rnd(4, 9) : 60, a: k === "star" ? 0.9 : rnd(0.25, 0.6) }); }
  function frame(now) {
    const dt = Math.min(0.05, (now - fx.last) / 1000); fx.last = now; fx.g.clearRect(0, 0, fx.w, fx.h); fx.g2.clearRect(0, 0, fx.w, fx.h);
    for (const s of fx.shows) { s.t -= dt; s.next -= dt; if (s.next <= 0) { s.next = rnd(0.3, 0.7); rocket(); } } fx.shows = fx.shows.filter((s) => s.t > 0);
    let amb = 0; fx.p = fx.p.filter((p) => {
      p.t += dt; p.vy += p.g * dt; if (p.drag) { p.vx *= 1 - p.drag * dt; p.vy *= 1 - p.drag * dt; } p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; const left = 1 - p.t / p.life; if (left <= 0 || p.y > fx.h + 60 || p.y < -80) return false; if (p.amb) amb++;
      const g = p.amb ? fx.g2 : fx.g; g.save(); g.translate(p.x + (p.sway ? Math.sin(p.t * 1.1 + p.r) * p.sway : 0), p.y); g.globalAlpha = (p.a || 1) * (p.kind === "star" ? Math.sin(Math.PI * p.t / p.life) : Math.min(1, left * 3)); g.fillStyle = p.col;
      if (p.kind === "heart") { g.rotate(p.amb ? Math.sin(p.t) * 0.2 : Math.sin(p.r) * 0.5); const k = p.s / 12; g.scale(k, k); g.translate(-12, -12); g.fill(HP); }
      else if (p.kind === "confetti") { g.rotate(p.r); g.scale(1, Math.cos(p.t * 7 + p.s)); g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); }
      else if (p.kind === "petal") { g.rotate(p.r); g.beginPath(); g.ellipse(0, 0, p.s, p.s * 0.55, 0, 0, 6.3); g.fill(); }
      else if (p.kind === "balloon") { g.beginPath(); g.ellipse(0, 0, p.s * 0.82, p.s, 0, 0, 6.3); g.fill(); g.strokeStyle = p.col; g.lineWidth = 1; g.beginPath(); g.moveTo(0, p.s); g.quadraticCurveTo(5, p.s * 1.7, 0, p.s * 2.4); g.stroke(); g.fillStyle = "rgba(255,255,255,.5)"; g.beginPath(); g.ellipse(-p.s * 0.28, -p.s * 0.35, p.s * 0.14, p.s * 0.26, 0.5, 0, 6.3); g.fill(); }
      else { g.beginPath(); g.arc(0, 0, p.s, 0, 6.3); g.fill(); } g.restore(); return true;
    });
    if (fx.kind && amb < fx.max && Math.random() < dt * 2.5) ambient();
    fx.raf = fx.p.length || fx.shows.length || fx.kind ? requestAnimationFrame(frame) : 0;
  }
  const few = (n) => (calm ? Math.ceil(n / 6) : n);
  function burst(x, y, kind, n, power) { for (let i = 0; i < few(n || 18); i++) { const a = rnd(0, 6.3), v = rnd(0.2, 1) * (power || 260) * (calm ? 0.2 : 1); add({ kind: kind || "heart", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, g: calm ? 0 : 260, drag: 1.2, s: kind === "dot" ? rnd(1.5, 3) : rnd(7, 13), life: rnd(0.8, 1.7) }); } }
  const at = (el, kind, n, power) => { const r = el.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, kind, n, power); };
  function confetti(n) { for (let i = 0; i < few(n || 120); i++) add({ kind: Math.random() < 0.15 ? "heart" : "confetti", x: rnd(0, fx.w), y: rnd(-60, -10), vx: rnd(-40, 40), vy: rnd(60, 240), g: 60, drag: 0.4, s: rnd(7, 13), life: rnd(2.5, 5) }); }
  function rocket() { const x = rnd(0.12, 0.88) * fx.w, y = rnd(0.1, 0.45) * fx.h, c = pick(fx.colors), hearts = Math.random() < 0.45; for (let i = 0; i < few(46); i++) { const a = (i / 46) * 6.283, v = hearts ? 1 : rnd(0.5, 1); const hx = hearts ? 16 * Math.sin(a) ** 3 * 11 : Math.cos(a) * 190 * v, hy = hearts ? -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * 11 : Math.sin(a) * 190 * v; add({ kind: "dot", col: c, x, y, vx: hx, vy: hy, g: 55, drag: 1.1, s: rnd(1.6, 3), life: rnd(1.1, 1.9) }); } play("boom"); }
  function fireworks(sec) { if (calm) { rocket(); return; } fx.shows.push({ t: sec || 6, next: 0 }); if (!fx.raf) { fx.last = performance.now(); fx.raf = requestAnimationFrame(frame); } }

  /* ------------------------------------------------------------------ scenes: anything started in a scene stops with it */
  class Scene {
    constructor() { this.el = h("section", { class: "scene" }); this.off = []; this.dead = false; }
    after(ms, f) { const t = setTimeout(() => { if (!this.dead) f(); }, ms); this.off.push(() => clearTimeout(t)); return t; }
    on(t, e, f, o) { t.addEventListener(e, f, o); this.off.push(() => t.removeEventListener(e, f, o)); }
    loop(f) { let id, last = performance.now(), run = true; const go = (n) => { if (!run) return; const dt = Math.min(0.05, (n - last) / 1000); last = n; id = requestAnimationFrame(go); f(dt); }; id = requestAnimationFrame(go); const stop = () => { run = false; cancelAnimationFrame(id); }; this.off.push(stop); return stop; }
    grip(el, all) { const no = (e) => { if (e.cancelable) e.preventDefault(); }; this.on(el, "touchmove", no, { passive: false }); if (all) this.on(el, "touchstart", no, { passive: false }); } // a drag here is never a scroll
    add(...k) { this.el.append(...k.flat(9).filter(Boolean)); return k[0]; }
    end() { this.dead = true; this.off.forEach((f) => f()); this.off = []; }
  }
  let A = null, scene = null, sheet = null; // A: the running experience
  function show(build, name) {
    const old = scene; closeSheet(); if (old) { old.end(); old.el.classList.add("leave"); setTimeout(() => old.el.remove(), calm ? 0 : 380); }
    scene = new Scene(); scene.el.dataset.k = name; A.stage.append(scene.el); document.documentElement.dataset.scene = name; scrollTo(0, 0); build(scene); const t = scene.el.querySelector("h1"); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); } return scene;
  }
  function closeSheet() { if (sheet) { sheet.remove(); sheet = null; } }
  function tell(t) { if (!t) return; const o = A.stage.parentNode.querySelector(".tell"); if (o) o.remove(); const e = h("div", { class: "tell", role: "status" }, t); A.stage.after(e); setTimeout(() => e.classList.add("bye"), 2600); setTimeout(() => e.remove(), 3100); }

  const KEY = () => "sx-go-" + A.run;
  function save() { if (A.preview) return; try { localStorage.setItem(KEY(), JSON.stringify({ i: A.i, done: [...A.done], kept: A.kept })); } catch (e) { /* private mode: progress lasts until the page closes */ } }
  function restore() { try { const s = JSON.parse(localStorage.getItem(KEY()) || "null"); if (s) { A.done = new Set(s.done.filter((k) => A.steps.some((x) => x.k === k))); A.i = clamp(s.i | 0, -1, A.steps.length); A.kept = s.kept || {}; } } catch (e) { /* start fresh */ } const first = A.steps.findIndex((x) => !A.done.has(x.k)); if (first >= 0 && A.i > first) A.i = first; }
  function bar() {
    const n = A.done.size, all = A.steps.length; A.prog.replaceChildren(...A.steps.map((s, i) => { const done = A.done.has(s.k), can = A.preview || done || i === A.i; return h("li", { class: (done ? "done " : "") + (i === A.i ? "now" : "") }, h("button", { type: "button", disabled: !can || i === A.i, title: s.name, "aria-label": `${s.name}${done ? ", finished. Play it again" : i === A.i ? ", now" : ", locked"}`, onclick: () => { play("tap"); A.i = i; open(); } }, A.story.mark(i))); }));
    A.count.textContent = `${n} of ${all}`; A.top.classList.toggle("in", A.i >= 0);
  }
  function open() {
    bar(); save();
    if (A.i < 0) return show((s) => A.story.opening(s, A.c.opening, () => { play("win"); A.i = 0; open(); }), "opening");
    if (A.i >= A.steps.length) return show((s) => A.story.finale(s, A.c.final), "final");
    const st = A.steps[A.i]; show((s) => st.play(s, A.c[st.k]), st.k);
  }
  // an activity is only finished when its own game says so
  function win(words, o) {
    o = o || {}; const st = A.steps[A.i]; if (!st || sheet || scene.dead) return; const first = !A.done.has(st.k); A.done.add(st.k); bar(); save(); play("win"); confetti(60);
    const next = A.steps.findIndex((x) => !A.done.has(x.k)), funny = A.c.general.funny.map((x) => x.text).filter(Boolean), last = next < 0;
    sheet = h("div", { class: "sheet", role: "dialog", "aria-label": "Finished" }, h("div", { class: "card" }, h("div", { class: "medal" }, A.story.mark(A.i)), o.node, words && text("words", words), first && funny.length && Math.random() < 0.65 && text("funny", pick(funny)),
      h("button", { class: "go", type: "button", onclick: () => { play("tap"); A.i = last ? A.steps.length : next; open(); } }, last ? A.story.lastWord || "See what's next" : "Continue"), h("button", { class: "link", type: "button", onclick: () => { play("tap"); open(); } }, "Play again")));
    setTimeout(() => { if (!sheet) return; A.stage.after(sheet); requestAnimationFrame(() => requestAnimationFrame(() => sheet && sheet.classList.add("in"))); sheet.querySelector(".go").focus({ preventScroll: true }); }, o.wait === undefined ? 500 : o.wait);
  }
  function reset() { A.done = new Set(); A.kept = {}; A.i = -1; open(); }
  function confirmReset() { if (A.top.parentNode.querySelector(".ask")) return; const d = h("dialog", { class: "ask", onclose: () => { d.remove(); if (d.returnValue === "yes") reset(); } }, h("form", { method: "dialog" }, text("words", "Start again from the beginning? Your progress here will be cleared."), h("div", { class: "two" }, h("button", { class: "soft", value: "no" }, "Keep going"), h("button", { class: "go", value: "yes" }, "Start again")))); A.top.after(d); d.showModal(); }

  /* ------------------------------------------------------------------ shared games and pieces */
  // types a letter; a tap shows the rest at once
  function type(s, el, words, then, speed) {
    const all = h("span", { class: "sr" }, words), vis = h("span", { "aria-hidden": "true" }), chars = [...words]; let i = 0, over = false; el.append(all, vis); const fin = () => { if (over) return; over = true; vis.textContent = words; el.classList.add("typed"); if (then) then(); };
    if (calm) { fin(); return fin; } const step = () => { if (over) return; i += 1; vis.textContent = chars.slice(0, i).join(""); const c = chars[i - 1]; if (i % 3 === 0 && c !== " ") play("tick"); if (i >= chars.length) return fin(); s.after(c === "\n" ? 260 : /[.,…!?]/.test(c) ? 170 : speed || 30, step); }; step(); s.on(el, "click", fin); return fin;
  }
  function letter(s, words, sign, then) { const body = h("div", { class: "body" }), p = h("article", { class: "letter" }, body); s.after(350, () => type(s, body, words, () => { if (sign) p.append(h("p", { class: "sign" }, sign)); if (then) then(); })); return p; }

  function quiz(s, c, o) {
    const box = h("div", { class: "quiz" }), n = c.questions.length; let i = 0; s.add(h("h1", {}, c.title), box);
    function ask() {
      const q = c.questions[i], say = h("p", { class: "react", role: "status" }), next = h("button", { class: "go", type: "button", hidden: true, onclick: () => { play("tap"); if (++i < n) ask(); else win(c.reward); } }, i < n - 1 ? "Next question" : "Finish");
      const opts = h("div", { class: "opts" }, q.options.map((a) => h("button", { class: "opt", type: "button", onclick: (e) => {
        const b = e.currentTarget, right = !o.strict || a.right; say.textContent = a.reaction; say.classList.remove("pop"); void say.offsetWidth; say.classList.add("pop"); b.classList.add(right ? "yes" : "nope");
        if (!right) { b.disabled = true; play("bad"); return; } opts.querySelectorAll("button").forEach((x) => (x.disabled = true)); play("good"); at(b, o.kind || "heart", 14); next.hidden = false; next.focus({ preventScroll: true }); next.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
      } }, a.text)));
      box.replaceChildren(h("p", { class: "step" }, `Question ${i + 1} of ${n}`), h("h2", {}, q.q), opts, say, next);
    } ask();
  }

  // a square picture cut into pieces: drag one onto another, or tap two, to swap them
  function puzzle(s, src, o) {
    const n = A.level > 1.2 ? 4 : 3, box = h("div", { class: "puzzle " + (o.shape || "") , style: `--n:${n}` }), help = h("div", { class: "two" }), hint = h("p", { class: "hint" }, "Drag a piece onto another to swap them, or tap two pieces."); let order, sel = null, down = null, moves = 0, over = false, url = ""; s.add(box, hint, help);
    s.grip(box); const img = new Image(); img.onload = () => {
      if (s.dead) return; const c = h("canvas", { width: 720, height: 720 }), g = c.getContext("2d"), k = Math.max(720 / img.width, 720 / img.height); g.drawImage(img, (720 - img.width * k) / 2, (720 - img.height * k) / 2, img.width * k, img.height * k); if (o.over) o.over(g); url = c.toDataURL("image/jpeg", 0.9);
      do order = shuffle([...Array(n * n).keys()]); while (order.filter((v, i) => v === i).length > 1); draw(); help.append(h("button", { class: "soft", type: "button", onclick: peek }, "Show me the picture"), h("button", { class: "soft", type: "button", onclick: assist }, "Place one for me"));
    }; img.onerror = () => { if (!s.dead && src !== o.spare) { src = o.spare; img.src = src; } }; img.src = src;
    function draw(moved) { box.replaceChildren(...order.map((v, i) => h("button", { type: "button", class: "tile" + (v === i ? " home" : "") + (i === sel ? " sel" : "") + (moved && moved.includes(i) ? " moved" : ""), "data-i": i, "aria-label": `Place ${i + 1}, piece ${v + 1}${v === i ? ", right" : ""}`, style: `background-image:url(${url});background-size:${n * 100}%;background-position:${(v % n) / (n - 1) * 100}% ${Math.floor(v / n) / (n - 1) * 100}%` }))); }
    function swap(a, b) { if (over || a === b) return; [order[a], order[b]] = [order[b], order[a]]; moves++; sel = null; const good = order[a] === a || order[b] === b; play(good ? "good" : "tap"); draw([a, b]); if (order.every((v, i) => v === i)) { over = true; box.classList.add("solved"); hint.textContent = ""; help.replaceChildren(); at(box, "heart", 40, 420); o.done(url, moves); } }
    const tile = (x, y) => { const t = document.elementFromPoint(x, y), b = t && t.closest(".tile"); return b && box.contains(b) ? +b.dataset.i : null; };
    s.on(box, "pointerdown", (e) => { const t = e.target.closest(".tile"); if (!t || over) return; down = { i: +t.dataset.i, x: e.clientX, y: e.clientY, t }; t.setPointerCapture(e.pointerId); });
    s.on(box, "pointermove", (e) => { if (!down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.hypot(dx, dy) > 8) { down.far = true; down.t.classList.add("held"); down.t.style.translate = `${dx}px ${dy}px`; } });
    s.on(box, "pointerup", (e) => { if (!down) return; const d = down; down = null; d.t.style.translate = ""; d.t.classList.remove("held"); if (d.far) { d.t.style.visibility = "hidden"; const j = tile(e.clientX, e.clientY); d.t.style.visibility = ""; s.skip = true; setTimeout(() => (s.skip = false), 60); if (j !== null) swap(d.i, j); } });
    s.on(box, "pointercancel", () => { if (down) { down.t.style.translate = ""; down.t.classList.remove("held"); down = null; } });
    s.on(box, "click", (e) => { const t = e.target.closest(".tile"); if (!t || over || s.skip) return; const i = +t.dataset.i; if (sel === null) { sel = i; play("tap"); draw(); const f = box.children[i]; if (f) f.focus({ preventScroll: true }); } else if (sel === i) { sel = null; draw(); } else swap(sel, i); });
    function peek() { if (over || box.querySelector(".peek")) return; const p = h("div", { class: "peek", style: `background-image:url(${url})` }); box.append(p); s.after(1800, () => p.remove()); }
    function assist() { const i = order.findIndex((v, j) => v !== j); if (i >= 0) swap(i, order.indexOf(i)); }
  }

  function timerRing(sec) { const c = svg('<svg viewBox="0 0 40 40"><circle class="a" cx="20" cy="20" r="17"/><circle class="b" cx="20" cy="20" r="17" pathLength="1"/></svg>'), n = h("b", {}, String(sec)), e = h("div", { class: "ring", role: "timer" }, c, n); return { el: e, set(v) { const w = Math.max(0, Math.ceil(v)); if (n.textContent !== String(w)) { n.textContent = w; if (w <= 5 && w > 0) play("tick"); } c.lastElementChild.style.strokeDashoffset = 1 - clamp(v / sec, 0, 1); e.classList.toggle("low", v < 5.5); } }; }

  // Drawings used until real photos are added
  const pic = (bg, body) => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="720" height="720" viewBox="0 0 240 240"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></linearGradient></defs><path fill="url(#a)" d="M0 0h240v240H0z"/>${body}</svg>`);
  const PICS = [
    pic(["#f3d9b8", "#e2a98b"], '<path fill="#fff6e6" d="M28 26h80v84H28z"/><path fill="#a8c8c5" d="M34 32h68v72H34z"/><path fill="#d98f72" d="M34 80q30-26 68-6v30H34z"/><circle cx="84" cy="50" r="9" fill="#fff1c4"/><path fill="#8a5443" d="M0 168h240v72H0z"/><path fill="#a5695a" d="M0 168h240v9H0z"/><g fill="#fdf4e7"><path d="M52 138h52v26a22 22 0 0 1-22 22h-8a22 22 0 0 1-22-22z"/><path d="M134 138h52v26a22 22 0 0 1-22 22h-8a22 22 0 0 1-22-22z"/></g><path fill="none" stroke="#fdf4e7" stroke-width="6" d="M52 146q-18 2-14 16t16 10M186 146q18 2 14 16t-16 10"/><path fill="#6a3b2e" d="M56 138h44v6H56zM138 138h44v6h-44z"/><path fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="3" stroke-linecap="round" d="M70 126q-8-10 0-20t0-18M86 126q-8-10 0-20M152 126q-8-10 0-20t0-18M168 126q-8-10 0-20"/><path fill="#c5485c" d="M119 206c-8-7-13-11-13-17 0-9 10-10 13-3 3-7 13-6 13 3 0 6-5 10-13 17z"/>'),
    pic(["#f7c59f", "#f3e3c7"], '<circle cx="176" cy="62" r="24" fill="#fff0bd"/><path fill="#c08a8f" d="M0 130 62 56l42 50 34-38 102 80v92H0z"/><path fill="#fdf1e4" d="m62 56 17 20-10 5-8-6-9 8-6-8zM138 68l20 16-12 3-9-5-9 5-4-5z"/><path fill="#7f9a74" d="M0 148q60-30 120-8t120-6v106H0z"/><path fill="#5f7d5b" d="M0 186q70-30 240 6v48H0z"/><path fill="#6d5a5d" d="M98 240q10-60 34-96l8 2q-10 46 22 94z"/><path fill="none" stroke="#fbe9c8" stroke-width="3" stroke-dasharray="9 9" d="M130 238q0-50 6-88"/><g transform="translate(100 176)"><path fill="#c5485c" d="M4 14q4-14 18-14h14q12 0 16 14l6 2v16H0V16z"/><path fill="#cfe4e6" d="M11 13q3-8 11-8h5v8zM31 5h6q7 0 10 8H31z"/><circle cx="13" cy="33" r="6" fill="#3a2a30"/><circle cx="45" cy="33" r="6" fill="#3a2a30"/><path fill="#d9a86c" d="M14-9h30v8H14z"/></g><path fill="#4c6a4c" d="m26 170 14-40 14 40zM198 176l14-42 14 42z"/>'),
    pic(["#7d93a8", "#b9b7bd"], '<g stroke="#e4ecf1" stroke-width="2.5" stroke-linecap="round" opacity=".7"><path d="m24 20-6 18M66 34l-6 18M112 14l-6 18M160 30l-6 18M206 18l-6 18M40 84l-6 18M214 78l-6 18M20 138l-6 18M224 140l-6 18M190 112l-6 18"/></g><path fill="#5e7183" d="M0 196h240v44H0z"/><path fill="#8fa5b5" d="M40 214h66v4H40zM134 224h70v4h-70z"/><path fill="#d1495b" d="M44 108q8-66 76-68 68 2 76 68-12-11-25 0-13-11-26 0-12-11-25 0-13-11-25 0-13-11-26 0-13-11-25 0z"/><path fill="#b63a4d" d="M95 108q4-52 25-68 21 16 25 68-12-11-25 0-13-11-25 0z"/><path stroke="#5a3b33" stroke-width="4" d="M120 102v54"/><path fill="#f0c9a8" d="M90 122a14 14 0 1 0 .1 0zM148 118a15 15 0 1 0 .1 0z"/><path fill="#3a2a30" d="M75 138q-4-24 16-24 18 0 15 22-8-12-18-11-8 1-13 13zM133 130q2-18 17-18t16 18q-8-9-17-9-9 0-16 9z"/><path fill="#f0b452" d="M66 206q0-54 24-56 24 2 24 56z"/><path fill="#3f5f7d" d="M122 206q0-58 27-58 26 0 26 58z"/>'),
    pic(["#2b2550", "#7c5a86"], '<circle cx="184" cy="50" r="25" fill="#fbe9c0"/><circle cx="174" cy="44" r="23" fill="#3a3160"/><g fill="#fff4d6"><circle cx="40" cy="36" r="2.5"/><circle cx="92" cy="22" r="2"/><circle cx="128" cy="58" r="2.5"/><circle cx="62" cy="76" r="2"/><circle cx="216" cy="108" r="2.5"/><circle cx="22" cy="112" r="2"/></g><path fill="#191632" d="M0 190h240v50H0z"/><g transform="rotate(-9 80 140)"><rect x="50" y="82" width="62" height="114" rx="11" fill="#14112a"/><rect x="55" y="91" width="52" height="94" rx="5" fill="#f5c6cf"/><rect x="60" y="98" width="30" height="13" rx="6" fill="#fff"/><rect x="72" y="117" width="30" height="13" rx="6" fill="#d1495b"/><rect x="60" y="136" width="36" height="13" rx="6" fill="#fff"/><rect x="78" y="155" width="24" height="13" rx="6" fill="#d1495b"/></g><g transform="rotate(9 168 150)"><rect x="138" y="90" width="62" height="114" rx="11" fill="#14112a"/><rect x="143" y="99" width="52" height="94" rx="5" fill="#cfd9f2"/><rect x="148" y="106" width="34" height="13" rx="6" fill="#fff"/><rect x="164" y="125" width="26" height="13" rx="6" fill="#7c5a9c"/><rect x="148" y="144" width="28" height="13" rx="6" fill="#fff"/></g><path fill="none" stroke="#f5a9b8" stroke-width="3" stroke-dasharray="2 8" stroke-linecap="round" d="M96 78q26-32 56 6"/><path fill="#f07f97" d="M123 58c-7-6-11-9-11-14 0-7 8-8 11-2 3-6 11-5 11 2 0 5-4 8-11 14z"/>'),
    pic(["#f39c83", "#fbdcae"], '<circle cx="120" cy="136" r="38" fill="#fff0c2"/><path fill="#d97a72" d="M0 156q60-24 120-10t120-8v102H0z"/><path fill="#8c4f5e" d="M0 184q90-18 240 0v56H0z"/><path fill="#5b3344" d="M38 196q8-60-6-110h16q0 60 10 110z"/><g fill="#7d4257"><circle cx="38" cy="66" r="36"/><circle cx="10" cy="86" r="26"/><circle cx="66" cy="88" r="25"/><circle cx="52" cy="42" r="24"/></g><path fill="#3c2333" d="M94 178h98v7H94zM94 164h98v6H94zM102 185h7v23h-7zM177 185h7v23h-7z"/><path fill="#2f1b2a" d="M122 174v-18q0-13 11-13t11 13v18zM144 174v-21q0-14 12-14t12 14v21z"/><circle cx="134" cy="132" r="10" fill="#2f1b2a"/><circle cx="154" cy="127" r="11" fill="#2f1b2a"/><path fill="none" stroke="#5b3344" stroke-width="2.5" stroke-linecap="round" d="M150 54q6-7 12 0 6-7 12 0M190 74q5-6 10 0 5-6 10 0"/>'),
    pic(["#463a6b", "#e79a98"], '<g fill="none" stroke="#fbe1b6" stroke-width="3"><circle cx="126" cy="106" r="66"/><circle cx="126" cy="106" r="54" stroke-width="1.5"/><path d="M126 40v132M60 106h132M79 59l94 94M173 59l-94 94"/></g><g fill="#f5c6cf"><path d="M117 34h18v13h-18zM117 168h18v13h-18zM53 100h14v14H53zM186 100h14v14h-14z"/></g><g fill="#f0b452"><path d="M72 52h14v14H72zM166 52h14v14h-14zM72 146h14v14H72zM166 146h14v14h-14z"/></g><circle cx="126" cy="106" r="9" fill="#d1495b"/><path fill="none" stroke="#fbe1b6" stroke-width="5" d="m126 106-40 98M126 106l40 98"/><path fill="#2d2346" d="M0 202h240v38H0z"/><path fill="#d1495b" d="M12 182h52l8 20H4z"/><path fill="#fdf1e4" d="M22 182h10l-4 20H15zM44 182h10l7 20H48z"/><path fill="#fff" fill-opacity=".9" d="M15 202h46v20H15z"/>'),
  ];
  const src = (id, i) => (id ? A.media(id) : PICS[i % PICS.length]);
  const picture = (id, i, alt) => h("img", { src: src(id, i), alt: alt || "", draggable: false, onerror: (e) => { if (e.target.src !== PICS[i % PICS.length]) e.target.src = PICS[i % PICS.length]; } });
  const replay = () => h("button", { class: "link", type: "button", onclick: () => { play("tap"); reset(); } }, "Play it all again");

  /* ------------------------------------------------------------------ start and stop */
  const ICON = { sound: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path class="w" d="M16 8.5q3 3.5 0 7M18.5 6q5 6 0 12"/></svg>', music: '<svg viewBox="0 0 24 24"><path d="M9 4v10.2A3.5 3.5 0 1 0 11 17.3V8h7V4z"/></svg>', again: '<svg viewBox="0 0 24 24"><path class="w" d="M5 12a7 7 0 1 0 2.3-5.2M7 3v4.5h4.5"/></svg>' };
  function start(o) {
    const story = api.story, c = o.content; A = { story, c, run: o.run, preview: o.preview, media: o.media, i: -1, done: new Set(), kept: {}, level: { easy: 0.8, normal: 1, hard: 1.35 }[c.general.difficulty] || 1 };
    A.steps = story.steps.filter((s) => c[s.k]); document.documentElement.dataset.theme = story.theme; document.title = "For you"; document.documentElement.style.setProperty("--bar", story.bar); const mt = document.querySelector("meta[name=theme-color]"); if (mt) mt.content = story.bar;
    const btn = (id, icon, label, f, p) => h("button", { id, type: "button", class: "ico", title: label, "aria-label": label, "aria-pressed": p, onclick: f }, svg(ICON[icon]));
    const sb = btn("sfx", "sound", "Turn sounds off", () => { snd.on = !snd.on; sb.setAttribute("aria-pressed", snd.on); sb.title = sb.ariaLabel = snd.on ? "Turn sounds off" : "Turn sounds on"; play("pop"); }, "true");
    A.prog = h("ol", { class: "prog", "aria-label": "Progress" }); A.count = h("span", { class: "count" }); A.top = h("header", { class: "top" }, A.prog, A.count, h("div", { class: "icos" }, btn("mus", "music", "Turn music on", () => setMusic(!snd.music), "false"), sb, btn("rst", "again", "Start again", confirmReset))); A.stage = h("div", { class: "stage" });
    fx.c = h("canvas", { class: "fx", "aria-hidden": "true" }); fx.g = fx.c.getContext("2d"); fx.c2 = h("canvas", { class: "fx low", "aria-hidden": "true" }); fx.g2 = fx.c2.getContext("2d"); fx.colors = story.colors; fx.max = calm ? 0 : innerWidth < 600 ? 14 : 24; fx.kind = calm ? null : story.drift; snd.tune = story.tune;
    if (c.general.music) { snd.file = new Audio(o.media(c.general.music)); snd.file.loop = true; snd.file.preload = "none"; snd.file.volume = 0.6; }
    o.root.replaceChildren(h("div", { class: "back", "aria-hidden": "true" }, story.backdrop ? story.backdrop() : ""), fx.c2, A.top, A.stage, fx.c); if (o.preview) o.root.append(h("div", { class: "pv" }, "Preview. Nothing here is counted or saved."));
    size(); addEventListener("resize", size); addEventListener("scroll", scrolled, { passive: true }); for (let i = 0; i < (fx.kind ? fx.max : 0); i++) ambient(true); document.addEventListener("visibilitychange", hidden); if (!o.preview) restore(); open();
  }
  function scrolled() { if (A) A.top.classList.toggle("solid", scrollY > 12); }
  function hidden() { if (snd.file && snd.music) { if (document.hidden) snd.file.pause(); else snd.file.play().catch(() => {}); } }
  function stop() { if (!A) return; if (scene) scene.end(); closeSheet(); setMusic(false); snd.on = false; cancelAnimationFrame(fx.raf); fx.kind = null; fx.p = []; fx.shows = []; document.removeEventListener("visibilitychange", hidden); removeEventListener("resize", size); removeEventListener("scroll", scrolled); if (snd.file) { snd.file.removeAttribute("src"); snd.file = null; } if (snd.ac) snd.ac.close().catch(() => {}); delete document.documentElement.dataset.theme; delete document.documentElement.dataset.scene; document.querySelectorAll("dialog").forEach((d) => d.remove()); }
  const api = { start, stop, story: null, kit: { h, svg, heart, text, pick, rnd, clamp, shuffle, same, play, calm, HEART, PICS, burst, at, confetti, fireworks, tell, win, type, letter, quiz, puzzle, timerRing, src, picture, replay, setMusic, get level() { return A.level; }, get kept() { return A.kept; }, keep() { save(); }, get musicOn() { return snd.music; } } };
  return api;
})();
