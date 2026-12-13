(function () {
  "use strict";
  const K = window.Surprise.kit, { h, svg, text, play, rnd, pick, calm } = K, COL = ["#f58fb0", "#a77bd8", "#f2b843", "#8ccfd0", "#f7b29b"];
  const gift = (a, b, cls) => svg(`<svg viewBox="0 0 60 60"><path fill="${a}" d="M8 26h44v26q0 4-4 4H12q-4 0-4-4z"/><path fill="${a}" d="M4 17h52v11H4z"/><path fill="#000" opacity=".1" d="M8 28h44v4H8z"/><path fill="${b}" d="M25 17h10v39H25z"/><path fill="none" stroke="${b}" stroke-width="5" d="M30 16C20 0 8 6 16 14q4 3 14 2 10 1 14-2C52 6 40 0 30 16z"/></svg>`, cls);
  const flag = (i) => svg(`<svg viewBox="0 0 24 24"><path d="M3 4h18l-9 17z" style="--c:${COL[i % 5]}"/></svg>`);
  const bunting = () => { let p = ""; for (let i = 0; i < 12; i++) { const x = 20 + i * 48, y = 10 + Math.sin((i + 0.5) / 12 * Math.PI) * 46; p += `<path fill="${COL[i % 5]}" d="M${x} ${y}h36l-18 40z"/>`; } return svg(`<svg viewBox="0 0 616 110" preserveAspectRatio="xMidYMin slice"><path fill="none" stroke="#8a5fb5" stroke-width="2.5" d="M0 4q308 108 616 0"/>${p}</svg>`, "bunt"); };
  const bounce = (t, cls) => { const e = h("h1", { class: "bounce " + (cls || ""), "aria-label": t }); let i = 0; t.split(" ").forEach((w, n) => { if (n) e.append(" "); e.append(h("span", { class: "w", "aria-hidden": "true" }, [...new Intl.Segmenter().segment(w)].map((g) => h("i", { style: `--i:${i++}` }, g.segment)))); }); return e; };

  function opening(s, c, go) { const b = h("button", { class: "bigift", type: "button", "aria-label": c.button, onclick: go }, gift("#f58fb0", "#f2b843")); s.add(b, h("h1", {}, c.title), text("lead", c.text), h("button", { class: "go", type: "button", onclick: go }, c.button)); }

  // 1: a box in real 3D that comes undone, tap by tap
  function unwrap(s, c) {
    const need = 6; let n = 0, over = false; const say = h("p", { class: "react", role: "status" }, "Tap the box. Be rough with it."), box = h("div", { class: "cube" }, ["f", "b", "l", "r"].map((x) => h("i", { class: x })), h("div", { class: "top3" }, h("i", { class: "t" }), ["f", "b", "l", "r"].map((x) => h("i", { class: "s " + x })), h("i", { class: "bow a" }), h("i", { class: "bow z" })));
    const words = ["The ribbon didn't see that coming.", "Something moved in there.", "Who used this much tape?", "Almost. It's holding on with one finger.", "One more!"];
    const b = h("button", { class: "room", type: "button", "aria-label": "Unwrap the gift", onclick: () => { if (over) return; n++; play(n % 2 ? "paper" : "pop"); box.style.setProperty("--turn", n * 38 + "deg"); box.dataset.n = n; b.classList.remove("hit"); void b.offsetWidth; b.classList.add("hit"); K.at(b, "confetti", 8, 220); if (n >= need) { over = true; box.classList.add("open"); say.textContent = ""; K.at(b, "confetti", 60, 520); K.win(c.reward, { wait: 1300 }); } else say.textContent = words[n - 1]; } }, box);
    s.add(h("h1", {}, c.title), b, say);
  }

  // 3: move the basket, catch the gifts
  function catcher(s, c) {
    const need = c.target, total = Math.round(c.seconds * (K.level < 1 ? 1.15 : 1)); let got = 0, left = total, live = [], spawn = 0, stop = null, fails = 0, x = 0.5, keys = 0;
    const ring = K.timerRing(total), score = h("span", { class: "score", role: "status" }, `0 of ${need}`), fill = h("i"), f = h("div", { class: "field party" }), over = h("div", { class: "over" }), bk = h("div", { class: "basket" }, svg('<svg viewBox="0 0 100 60"><path fill="none" stroke="#8a5fb5" stroke-width="5" d="M16 22Q50-18 84 22"/><path fill="#a77bd8" d="M6 20h88l-11 34q-2 5-7 5H24q-5 0-7-5z"/><path fill="#c3a0e8" d="M2 16h96v10H2z"/><path stroke="#8a5fb5" stroke-width="2" opacity=".6" d="M12 37h76M17 48h66M32 27l5 31M50 27v31M68 27l-5 31"/></svg>'));
    s.add(h("h1", {}, c.title), h("div", { class: "hud" }, score, h("div", { class: "fill" }, fill), ring.el), f); f.append(bk, over);
    s.grip(f); const move = (e) => { const r = f.getBoundingClientRect(); x = K.clamp((e.clientX - r.left) / r.width, 0.1, 0.9); }; s.on(f, "pointermove", move); s.on(f, "pointerdown", move);
    s.on(window, "keydown", (e) => { if (e.key === "ArrowLeft") keys = -1; if (e.key === "ArrowRight") keys = 1; }); s.on(window, "keyup", (e) => { if (/Arrow/.test(e.key)) keys = 0; });
    const put = () => { bk.style.left = x * 100 + "%"; }, menu = (w, b) => { over.hidden = false; over.replaceChildren(text("", w), h("button", { class: "go", type: "button", onclick: begin }, b)); }, count = () => { score.textContent = `${Math.min(got, need)} of ${need}`; fill.style.width = Math.min(1, got / need) * 100 + "%"; };
    function begin() { play("tap"); over.hidden = true; got = 0; left = total; spawn = 0.2; live.forEach((o) => o.el.remove()); live = []; count(); if (stop) stop(); stop = s.loop(tick); }
    function tick(dt) {
      left -= dt; ring.set(left); spawn -= dt; x = K.clamp(x + keys * dt * 1.1, 0.1, 0.9); put(); const W = f.clientWidth, H = f.clientHeight;
      if (spawn <= 0) { spawn = Math.max(0.32, (total / need) * 0.48); const gold = Math.random() < 0.16, i = Math.floor(rnd(0, 5)), o = { x: rnd(28, W - 28), y: -50, v: rnd(0.3, 0.48) * H * K.level, r: rnd(-20, 20), gold }; o.el = h("div", { class: "fall" + (gold ? " gold" : "") }, gold ? gift("#f2b843", "#fff6d8") : gift(COL[i], COL[(i + 2) % 5])); f.append(o.el); live.push(o); }
      live = live.filter((o) => { o.y += o.v * dt; o.el.style.transform = `translate(${o.x - 24}px,${o.y}px) rotate(${o.r + o.y * 0.08}deg)`; if (o.y > H - 98 && o.y < H - 40 && Math.abs(o.x - x * W) < 58) { got += o.gold ? 2 : 1; play(o.gold ? "good" : "pop"); K.at(o.el, "confetti", o.gold ? 16 : 7, 200); o.el.remove(); count(); return false; } if (o.y > H) { o.el.remove(); return false; } return true; });
      if (got >= need) { stop(); live.forEach((o) => o.el.remove()); live = []; return K.win(c.reward); }
      if (left <= 0) { stop(); live.forEach((o) => o.el.remove()); live = []; play("bad"); fails++; menu((c.fails.length ? c.fails[(fails - 1) % c.fails.length].text : "So close!") + `\n\nYou caught ${got}.`, "Try again"); }
    }
    put(); menu(`Slide the basket to catch ${need} gifts in ${total} seconds. Golden ones count twice.`, "Start");
  }

  // 4: candles, a breath, and a slice
  function cake(s, c) {
    const n = c.candles, w = 170 / n, say = h("p", { class: "react", role: "status" }, "Tap each flame to blow it out."), acts = h("div", { class: "two" }); let lit = n, mic = null;
    const drip = (x0, n2, y, lens) => { let d = `M${x0} ${y - 8}h${n2 * 28}v12`; for (let i = 0; i < n2; i++) { const l = lens[i % lens.length]; d += `v${l}a7 7 0 0 1-14 0v${-l}a7 7 0 0 0-14 0`; } return d + "z"; };
    const art = svg(`<svg viewBox="0 0 300 262"><ellipse cx="150" cy="234" rx="138" ry="13" fill="#8a5fb5" opacity=".2"/><path fill="#fff" d="M20 218h260l-18 14H38z"/><path fill="#f58fb0" d="M38 134h224v84H38z"/><path fill="#fbd3df" d="M38 182h224v9H38z"/><g fill="#f2b843"><circle cx="58" cy="205" r="5"/><circle cx="96" cy="205" r="5"/><circle cx="134" cy="205" r="5"/><circle cx="166" cy="205" r="5"/><circle cx="204" cy="205" r="5"/><circle cx="242" cy="205" r="5"/></g><path fill="#c9a3ea" d="M66 92h168v40H66z"/><path fill="#fff6ee" d="${drip(38, 8, 136, [10, 22, 6, 16])}"/><path fill="#fff6ee" d="${drip(66, 6, 92, [4, 12, 7])}"/><g class="notch"><path fill="#c98d5c" d="M122 132h56v86h-56z"/><path fill="#8a5fb5" opacity=".28" d="M122 132h56v86h-56z"/><path fill="#fff6ee" opacity=".7" d="M122 160h56v6h-56zM122 190h56v6h-56z"/></g><g class="slice"><path fill="#fff" d="M106 216h88l-9 9h-70z"/><path fill="#f3cf93" d="M122 136h56v82h-56z"/><path fill="#fff6ee" d="M122 160h56v7h-56zM122 190h56v7h-56z"/><path fill="#f58fb0" d="M122 163h56v4h-56zM122 193h56v4h-56z"/><path fill="#fff6ee" d="${drip(122, 2, 138, [5, 13])}"/><circle cx="150" cy="122" r="10" fill="#d9405a"/><path fill="none" stroke="#6f8a4a" stroke-width="2.5" d="M150 113q2-9 9-12"/></g><path class="knife" fill="#e8edf2" stroke="#b9c4d0" d="M144-60h12v100l-12-16z"/></svg>`, "cake");
    const candles = h("div", { class: "candles" }, Array.from({ length: n }, (_, i) => h("button", { class: "candle lit", type: "button", "aria-label": `Candle ${i + 1}`, style: `--c:${COL[i % 5]};width:${Math.min(13, w / 3.1)}%`, onclick: (e) => out(e.currentTarget) }, h("i", { class: "flame" }), h("i", { class: "stick" })))), wrap = h("div", { class: "cakebox" }, art, candles);
    function out(b) { if (!b.classList.contains("lit")) return; b.classList.remove("lit"); b.disabled = true; play("puff"); const r = b.getBoundingClientRect(); K.burst(r.left + r.width / 2, r.top, "dot", 6, 90); if (--lit === 0) done(); else say.textContent = lit === 1 ? "One left. Think of your wish." : `${lit} to go.`; }
    function quiet() { if (mic) { mic.st.getTracks().forEach((t) => t.stop()); mic.ac.close().catch(() => {}); mic = null; } } s.off.push(quiet);
    function done() { quiet(); acts.replaceChildren(); document.documentElement.dataset.scene = "cakeout"; say.textContent = "Wish saved. Now for the important part."; const b = h("button", { class: "go", type: "button", onclick: () => { b.remove(); say.textContent = ""; candles.classList.add("bye"); wrap.classList.add("cut"); play("paper"); s.after(calm ? 100 : 900, () => { K.confetti(150); play("win"); }); K.win(c.reward, { wait: calm ? 600 : 2100 }); } }, "Cut the cake"); acts.append(b); b.focus({ preventScroll: true }); }
    async function listen(e) {
      const b = e.currentTarget; b.disabled = true; const no = () => { b.remove(); say.textContent = "No microphone, no problem. Tap the flames instead."; };
      try { const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); if (s.dead || !lit) return st.getTracks().forEach((t) => t.stop()); const ac = new (window.AudioContext || window.webkitAudioContext)(), an = ac.createAnalyser(); an.fftSize = 1024; ac.createMediaStreamSource(st).connect(an); mic = { st, ac }; const d = new Uint8Array(an.fftSize); let air = 0, base = 0.02; b.remove(); say.textContent = "I'm listening. Blow!"; acts.append(text("hint", "The sound stays on your phone. Nothing is recorded."));
        s.loop((dt) => { if (!mic) return; an.getByteTimeDomainData(d); let q = 0; for (const v of d) q += ((v - 128) / 128) ** 2; const loud = Math.sqrt(q / d.length); if (loud > Math.max(0.09, base * 3)) air += dt; else { air = Math.max(0, air - dt); base += (loud - base) * dt; } candles.style.setProperty("--air", Math.min(1, loud * 4)); if (air > 0.16) { air = 0; const c1 = candles.querySelector(".lit"); if (c1) out(c1); } });
      } catch (x) { no(); }
    }
    if (c.mic && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) acts.append(h("button", { class: "soft", type: "button", onclick: listen }, "Blow with my microphone"));
    s.add(h("h1", {}, c.title), wrap, say, acts);
  }

  // 5: scratch the gold away
  function scratch(s, c) {
    const cv = h("canvas", { class: "foil", "aria-hidden": "true" }), card = h("div", { class: "ticket" }, h("p", {}, c.reward), cv), btn = h("button", { class: "link", type: "button", onclick: finish }, "Reveal it for me"); let over = false, last = null, g, n = 0; s.add(h("h1", {}, c.title), card, text("hint", "Rub the gold with your finger."), btn);
    s.after(30, () => { const r = card.getBoundingClientRect(); cv.width = r.width; cv.height = r.height; g = cv.getContext("2d", { willReadFrequently: true }); const l = g.createLinearGradient(0, 0, r.width, r.height); ["#f2b843", "#ffe7a3", "#e0a02e", "#ffe29a", "#e6ab3b"].forEach((x, i) => l.addColorStop(i / 4, x)); g.fillStyle = l; g.fillRect(0, 0, r.width, r.height); g.fillStyle = "rgba(138,95,181,.28)"; const p = new Path2D(K.HEART); for (let y = 8; y < r.height; y += 44) for (let x = (y / 44) % 2 < 1 ? 8 : 30; x < r.width; x += 46) { g.save(); g.translate(x, y); g.fill(p); g.restore(); } });
    const rub = (e) => { if (over || !g) return; const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; g.globalCompositeOperation = "destination-out"; g.lineWidth = 46; g.lineCap = "round"; g.beginPath(); g.moveTo(...(last || [x - 0.1, y])); g.lineTo(x, y); g.stroke(); last = [x, y]; if (++n % 3 === 0) play("tick"); if (n % 8 === 0) { K.burst(e.clientX, e.clientY, "dot", 3, 90); const d = g.getImageData(0, 0, cv.width, cv.height).data; let k = 0, all = 0; for (let i = 3; i < d.length; i += 160) { all++; if (!d[i]) k++; } if (k / all > 0.55) finish(); } };
    s.grip(cv, true); s.on(cv, "pointerdown", (e) => { last = null; cv.setPointerCapture(e.pointerId); rub(e); }); s.on(cv, "pointermove", (e) => { if (e.buttons || e.pointerType === "touch") rub(e); }); s.on(cv, "pointerup", () => (last = null));
    function finish() { if (over) return; over = true; cv.classList.add("bye"); btn.remove(); K.at(card, "confetti", 40, 420); play("good"); s.after(1600, () => s.add(h("button", { class: "go", type: "button", onclick: () => K.win("") }, "I'll take it"))); }
  }

  // 6: one choice, the rest stay secret
  function boxes(s, c) {
    const say = h("p", { class: "react", role: "status" }, "You only get one, so trust your gut."), all = K.shuffle(c.gifts), row = h("div", { class: "pickrow" }, all.map((g, i) => h("button", { class: "pick", type: "button", "aria-label": `Box ${i + 1}`, style: `--i:${i}`, onclick: (e) => { const b = e.currentTarget; if (row.dataset.done) return; row.dataset.done = 1; b.classList.add("won"); play("paper"); row.querySelectorAll(".pick").forEach((x) => { x.disabled = true; if (x !== b) x.classList.add("lost"); }); say.textContent = "Good choice. The others are sulking."; K.at(b, "confetti", 40, 420); K.win(g.text, { wait: 1300, node: h("h2", {}, g.title) }); } }, gift(COL[i % 5], COL[(i + 2) % 5]))));
    s.add(h("h1", {}, c.title), row, say);
  }

  // 7: pop the balloons to see the photo
  function photo(s, c) {
    const fr = h("figure", { class: "frame" }, K.picture(c.photo, 5, c.caption), h("figcaption", {}, c.caption)), n = 14, say = h("p", { class: "hint", role: "status" }, "Pop them all."), over = h("div", { class: "loons" }); let left = n;
    for (let i = 0; i < n; i++) { const x = (i % 4) * 25 + (Math.floor(i / 4) % 2 ? 10 : 2) + rnd(-3, 3), y = Math.floor(i / 4) * 23 + rnd(-3, 3) - 4; over.append(h("button", { class: "loon", type: "button", "aria-label": "Balloon", style: `left:${K.clamp(x, -4, 76)}%;top:${y}%;--c:${COL[i % 5]};--d:${rnd(0, 2)}s`, onclick: (e) => { const b = e.currentTarget; if (b.dataset.x) return; b.dataset.x = 1; play("pop"); K.at(b, "confetti", 14, 300); b.remove(); left--; say.textContent = left ? `${left} left` : ""; if (!left) { play("good"); s.after(700, () => s.add(h("button", { class: "go", type: "button", onclick: () => K.win("") }, "Keep this one"))); } } })); }
    s.add(h("h1", {}, c.title), h("div", { class: "hang" }, fr, over), say);
  }

  function finale(s, c) {
    K.confetti(220); K.fireworks(10); play("win"); const t = bounce(c.title, "huge"); s.add(t, text("lead", c.text));
    s.after(calm ? 100 : 2600, () => { const acts = h("div", { class: "two" }, !K.musicOn && h("button", { class: "soft", type: "button", onclick: (e) => { K.setMusic(true); e.currentTarget.remove(); } }, "Play the birthday song"), h("button", { class: "soft", type: "button", onclick: () => { K.confetti(200); K.fireworks(6); } }, "More confetti")); s.add(acts, K.letter(s, c.letter, c.sign, () => { K.confetti(120); s.add(K.replay()); })); });
  }

  const H = [[60, 0.3], [60, 0.15], [62, 0.5, 48], [60, 0.5], [65, 0.5, 53], [64, 1, 48], [60, 0.3], [60, 0.15], [62, 0.5, 46], [60, 0.5], [67, 0.5, 48], [65, 1, 53], [60, 0.3], [60, 0.15], [72, 0.5, 53], [69, 0.5], [65, 0.5, 48], [64, 0.5, 46], [62, 0.9], [70, 0.3], [70, 0.15], [69, 0.5, 53], [65, 0.5], [67, 0.5, 48], [65, 1.4, 41], [0, 0.8]];
  window.Surprise.story = {
    theme: "birthday", bar: "#fde6f0", drift: "balloon", colors: COL, tune: H.map(([m, l, b]) => [m ? m + 12 : 0, l, b]), mark: flag, backdrop: () => bunting(), opening, finale, lastWord: "The big finish",
    steps: [{ k: "unwrap", name: "Unwrap your gift", play: unwrap }, { k: "quiz", name: "Birthday quiz", play: (s, c) => K.quiz(s, c, { kind: "confetti" }) }, { k: "catch", name: "Catch the gifts", play: catcher }, { k: "cake", name: "Birthday cake", play: cake }, { k: "scratch", name: "Scratch card", play: scratch }, { k: "boxes", name: "Choose a gift", play: boxes }, { k: "photo", name: "Birthday memory", play: photo }],
  };
})();
