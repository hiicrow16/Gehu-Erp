(function () {
  "use strict";
  const K = window.Surprise.kit, { h, svg, text, play, rnd, pick, calm } = K;
  const ROSE = (c) => `<g><circle r="46" fill="${c[0]}"/><path fill="${c[1]}" d="M-40-18C-18-58 36-52 43-10 22-34-12-38-40-18z"/><path fill="${c[2]}" d="M43-6C56 34 8 60-24 38 12 38 34 22 43-6z"/><path fill="${c[1]}" d="M-28 34C-60 12-44-24-40-18-36 8-28 22-28 34z"/><circle r="25" fill="${c[2]}"/><path fill="${c[0]}" d="M-20-10C-6-32 24-24 23 0 12-14-6-18-20-10z"/><path fill="${c[1]}" d="M22 4C22 26-8 30-18 14-2 20 12 16 22 4z"/><circle r="8" fill="${c[3]}"/></g>`;
  const RED = ["#d9405a", "#c42f4b", "#a92440", "#7d1830"], PINK = ["#f3a3ac", "#ec8c99", "#df7386", "#bf5068"], CREAM = ["#fbe3d8", "#f6d0c5", "#efbcb2", "#dc9c96"];
  const LEAF = '<path fill="#7c8f6a" d="M0 0C24-32 62-30 86-8 60 14 24 18 0 0z"/><path stroke="#62754f" stroke-width="2" fill="none" d="M4 0q40-10 76-7"/>';
  const corner = (cls) => svg(`<svg viewBox="-130 -130 330 300"><g transform="translate(40 40) rotate(20)">${LEAF}</g><g transform="translate(-30 70) rotate(75)">${LEAF}</g><g transform="translate(60 -30) rotate(-35)">${LEAF}</g><g transform="translate(58 52) scale(.8)">${ROSE(CREAM)}</g><g transform="translate(-50 46) scale(.95)">${ROSE(PINK)}</g><g transform="translate(34 -44) scale(.7)">${ROSE(PINK)}</g><g transform="scale(1.3) translate(-22 -22)">${ROSE(RED)}</g></svg>`, cls);

  function opening(s, c, go) {
    const seal = h("button", { class: "bloom", type: "button", "aria-label": c.button, onclick: go }, svg(`<svg viewBox="-60 -60 120 120">${ROSE(RED)}</svg>`));
    s.add(seal, h("h1", {}, c.title), text("lead", c.text), h("button", { class: "go", type: "button", onclick: go }, c.button));
  }

  // Mission 2: tap the hearts before they float away
  function hearts(s, c) {
    const need = c.target, total = Math.round(c.seconds * (K.level < 1 ? 1.15 : 1)); let got = 0, left = total, live = [], spawn = 0, stop = null, fails = 0;
    const ring = K.timerRing(total), score = h("span", { class: "score", role: "status" }, `0 of ${need}`), f = h("div", { class: "field sky" }), over = h("div", { class: "over" });
    s.add(h("h1", {}, c.title), h("div", { class: "hud" }, score, ring.el), f); f.append(over);
    const menu = (words, b) => { over.hidden = false; over.replaceChildren(text("", words), h("button", { class: "go", type: "button", onclick: begin }, b)); };
    function begin() { play("tap"); over.hidden = true; got = 0; left = total; spawn = 0; live.forEach((x) => x.el.remove()); live = []; score.textContent = `0 of ${need}`; if (stop) stop(); stop = s.loop(tick); }
    function tick(dt) {
      left -= dt; ring.set(left); spawn -= dt; const W = f.clientWidth, H = f.clientHeight;
      if (spawn <= 0 && live.length < 7) { spawn = rnd(0.35, 0.75) * K.level; const z = rnd(58, 78) / Math.sqrt(K.level), o = { x: rnd(10, W - z - 10), y: H, v: rnd(62, 105) * K.level * (H / 400), p: rnd(0, 6), z }; o.el = h("button", { class: "fh", type: "button", "aria-label": "Heart", style: `width:${z}px;height:${z}px` }, K.heart()); const hit = (e) => { e.preventDefault(); if (o.gone) return; o.gone = true; K.at(o.el, "heart", 12); play("pop"); o.el.remove(); score.textContent = `${++got} of ${need}`; if (got >= need) { stop(); live.forEach((x) => x.el.remove()); K.win(c.reward); } }; o.el.addEventListener("pointerdown", hit); o.el.addEventListener("click", hit); f.append(o.el); live.push(o); }
      live = live.filter((o) => { if (o.gone) return false; o.y -= o.v * dt; o.p += dt * 2; if (o.y < -o.z) { o.el.remove(); return false; } o.el.style.transform = `translate(${o.x + Math.sin(o.p) * 14}px,${o.y}px)`; return true; });
      if (left <= 0 && got < need) { stop(); live.forEach((x) => x.el.remove()); live = []; play("bad"); fails++; menu((c.fails.length ? c.fails[(fails - 1) % c.fails.length].text : "So close!") + `\n\nYou caught ${got}.`, "Try again"); }
    }
    menu(`Catch ${need} hearts in ${total} seconds.`, "Start");
  }

  // Mission 3: a riddle opens the box
  function box(s, c) {
    const art = svg('<svg viewBox="0 0 220 190"><ellipse cx="110" cy="176" rx="88" ry="9" fill="#6d1b31" opacity=".18"/><g class="glow"><path fill="#ffe3b0" d="m60 92-44-74h188l-44 74z" opacity=".7"/></g><path fill="#a92440" d="M34 92h152v72q0 10-10 10H44q-10 0-10-10z"/><path fill="#8d1b36" d="M34 92h152v12H34z"/><path fill="#e8b765" d="M52 92h12v82H52zM156 92h12v82h-12z"/><g class="lid"><path fill="#c83652" d="M28 92q0-52 48-52h68q48 0 48 52z"/><path fill="#e8b765" d="M50 92q0-40 14-50h12Q62 52 62 92zM170 92q0-40-14-50h-12q14 10 14 50z"/><path fill="#8d1b36" d="M26 84h168v10H26z"/></g><g class="lock"><path fill="none" stroke="#e8b765" stroke-width="7" d="M98 104V92a12 12 0 0 1 24 0v12"/><rect x="88" y="102" width="44" height="38" rx="8" fill="#f2c978"/><path fill="#7d4a1c" d="M110 130c-6-5-9-8-9-12 0-5 6-6 9-1 3-5 9-4 9 1 0 4-3 7-9 12z"/></g></svg>', "chest");
    const inp = h("input", { type: "text", autocomplete: "off", maxLength: 60, "aria-label": "Your answer", placeholder: "Your answer" }), say = h("p", { class: "react", role: "status" }), more = h("div", { class: "two" }); let tries = 0, open = false;
    const answers = c.answer.split(",").map(K.same).filter(Boolean), clean = (t) => K.same(t).replace(/^(its|it is|a|an|the) /, "");
    function unlock() { if (open) return; open = true; art.classList.add("open"); play("good"); K.at(art, "heart", 34, 380); say.textContent = ""; form.hidden = true; more.hidden = true; K.win(c.reward, { wait: 1300 }); }
    const form = h("form", { class: "ans", onsubmit: (e) => { e.preventDefault(); const a = clean(inp.value); if (!a) return inp.focus(); if (answers.some((x) => a === x || a === clean(x))) return unlock(); tries++; play("bad"); art.classList.remove("no"); void art.getBoundingClientRect(); art.classList.add("no"); say.textContent = pick(["The box giggled. That's not it.", "Nope, but I like how you think.", "The lock says: “Hmm. No.”"]); more.replaceChildren(c.hint && h("button", { class: "soft", type: "button", onclick: () => { say.textContent = c.hint; } }, "Give me a hint") || "", tries >= 3 ? h("button", { class: "soft", type: "button", onclick: unlock }, "Charm the lock open") : ""); inp.select(); } }, inp, h("button", { class: "go" }, "Unlock"));
    s.add(h("h1", {}, c.title), art, text("riddle", c.riddle), form, say, more);
  }

  // Mission 4: the envelope
  function letter(s, c) {
    const env = h("button", { class: "env", type: "button", "aria-label": "Open the letter", onclick: () => { if (env.classList.contains("open")) return; env.classList.add("open"); play("paper"); K.at(env, "petal", 16); hint.remove(); s.after(calm ? 50 : 1150, () => { env.remove(); const go = h("button", { class: "go", type: "button", hidden: true, onclick: () => K.win("") }, "I read every word"), l = K.letter(s, c.text, c.sign, () => { go.hidden = false; go.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" }); }); s.add(l, go); }); } }, h("i", { class: "inside" }), h("i", { class: "front" }), h("i", { class: "flap" }), svg(`<svg viewBox="-60 -60 120 120">${ROSE(RED)}</svg>`, "wax")), hint = text("hint", "Tap the rose to break the seal.");
    s.add(h("h1", {}, c.title), env, hint);
  }

  // Mission 5: the picture inside a heart
  function puzzle(s, c) {
    s.add(h("h1", {}, c.title));
    K.puzzle(s, K.src(c.photo, 4), { spare: K.PICS[4], over(g) { // paper with little flowers around the heart, so every corner piece looks different
      const p = new Path2D(); p.rect(0, 0, 720, 720); p.addPath(new Path2D(K.HEART), new DOMMatrix([34, 0, 0, 34, -48, -48])); const l = g.createLinearGradient(0, 0, 720, 720); l.addColorStop(0, "#fbe6dc"); l.addColorStop(0.5, "#f4b9c0"); l.addColorStop(1, "#d9607a"); g.fillStyle = l; g.fill(p, "evenodd"); g.save(); g.clip(p, "evenodd");
      [[60, 70, 1.2, "#c2334f"], [650, 60, 0.8, "#fff4ec"], [50, 640, 1.5, "#e98a9b"], [660, 660, 1.3, "#fff4ec"], [360, 40, 1, "#e98a9b"], [160, 690, 0.8, "#c2334f"], [560, 600, 0.9, "#8d1b36"], [30, 420, 0.8, "#c2334f"], [690, 400, 0.9, "#8d1b36"]].forEach(([x, y, k, f]) => { g.fillStyle = f; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(x + Math.cos(i * 1.257) * 17 * k, y + Math.sin(i * 1.257) * 17 * k, 14 * k, 0, 6.3); g.fill(); } g.fillStyle = "#f2c978"; g.beginPath(); g.arc(x, y, 9 * k, 0, 6.3); g.fill(); }); g.restore();
      g.lineWidth = 10; g.strokeStyle = "#fffaf2"; const o = new Path2D(); o.addPath(new Path2D(K.HEART), new DOMMatrix([34, 0, 0, 34, -48, -48])); g.stroke(o);
    }, done: () => K.win(c.reward, { wait: 1100 }) });
  }

  /* the question */
  function finale(s, c) {
    const lines = c.before.split(/\n+/).filter((x) => x.trim()), veil = h("div", { class: "before" }); s.add(veil); let i = 0; (function next() { if (i >= lines.length) return s.after(calm ? 900 : 1500, () => { veil.classList.add("bye"); s.after(calm ? 0 : 700, question); }); veil.append(h("h2", {}, lines[i++])); play("note", i); s.after(2100, next); })();
    function question() {
      veil.remove(); let dodged = 0; const say = h("p", { class: "react", role: "status" }), max = c.dodges;
      const yes = h("button", { class: "go yes", type: "button", onclick: accepted }, c.yes), no = h("button", { class: "soft nah", type: "button" }, c.no), pair = h("div", { class: "pair" }, yes, no), t = h("h1", { class: "ask-q", tabIndex: -1 }, c.question);
      s.el.classList.add("asking"); s.add(h("div", { class: "beat" }, K.heart()), t, pair, say); t.focus({ preventScroll: true }); play("win");
      function dodge() {
        dodged++; say.textContent = c.teases.length ? c.teases[Math.min(dodged - 1, c.teases.length - 1)].text : ""; if (dodged >= max && c.teases.length) say.textContent = c.teases[c.teases.length - 1].text; play("pop");
        if (dodged >= max) { no.style.translate = ""; return; } // from now on it stands still and works
        const r = no.getBoundingClientRect(), y = yes.getBoundingClientRect(), q = t.getBoundingClientRect(), hit = (b, x, v) => x < b.right + 14 && x + r.width > b.left - 14 && v < b.bottom + 14 && v + r.height > b.top - 14, cur = (no.style.translate || "0px 0px").split(" ").map(parseFloat), ox = r.left - (cur[0] || 0), oy = r.top - (cur[1] || 0); let nx, ny, n = 0;
        do { nx = rnd(14, innerWidth - r.width - 14); ny = rnd(90, innerHeight - r.height - 30); } while (++n < 40 && (hit(y, nx, ny) || hit(q, nx, ny) || Math.hypot(nx - r.left, ny - r.top) < 110)); no.style.translate = `${nx - ox}px ${ny - oy}px`;
      }
      let last = 0; const shy = () => dodged < max && performance.now() - last > 250;
      no.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && shy()) { last = performance.now(); dodge(); } });
      no.addEventListener("pointerdown", (e) => { const sliding = performance.now() - last < 300; if (dodged >= max && !sliding) return; e.preventDefault(); no.dataset.skip = "1"; setTimeout(() => delete no.dataset.skip, 400); if (shy()) { last = performance.now(); dodge(); } });
      no.addEventListener("click", () => { if (no.dataset.skip) return; declined(); }); // also how a keyboard answers: straight away
    }
    function accepted() {
      s.el.classList.remove("asking"); K.burst(innerWidth / 2, innerHeight / 2, "heart", 90, 720); K.confetti(150); K.fireworks(9); play("win"); document.documentElement.dataset.scene = "yes"; scrollTo(0, 0);
      const t = h("h1", { tabIndex: -1 }, c.yesTitle), l = h("div", { class: "after" }); s.el.replaceChildren(h("div", { class: "beat big" }, K.heart()), t, l); t.focus({ preventScroll: true });
      s.after(calm ? 100 : 1800, () => l.append(K.letter(s, c.letter, c.sign, () => { K.confetti(90); l.append(h("div", { class: "two" }, h("button", { class: "soft", type: "button", onclick: () => { K.fireworks(6); K.confetti(120); K.burst(innerWidth / 2, innerHeight / 3, "heart", 50, 600); } }, "More fireworks"), !K.musicOn && h("button", { class: "soft", type: "button", onclick: (e) => { K.setMusic(true); e.currentTarget.remove(); } }, "Play our music")), K.replay()); })));
    }
    function declined() { play("tap"); s.el.classList.remove("asking"); const t = h("h1", { tabIndex: -1 }, c.noTitle); s.el.replaceChildren(t, text("", c.noText), h("button", { class: "soft", type: "button", onclick: () => { s.el.replaceChildren(); question(); } }, "Back to the question"), K.replay()); t.focus({ preventScroll: true }); }
  }

  window.Surprise.story = {
    theme: "proposal", bar: "#fbe9e2", drift: "petal", colors: ["#e0526f", "#f3a3ac", "#c2334f", "#f7c8c4", "#e8b765"], lastWord: "One last thing…",
    tune: [[67, 0.4, 48], [72, 0.4], [76, 0.4, 55], [79, 0.8], [76, 0.4], [74, 0.4, 47], [71, 0.4], [67, 0.4, 55], [74, 1.2], [69, 0.4, 45], [72, 0.4], [76, 0.4, 52], [81, 0.8], [79, 0.4], [77, 0.4, 41], [72, 0.4], [69, 0.4, 48], [76, 0.6], [74, 1.4, 43]],
    mark: () => K.heart(), backdrop: () => [corner("r1"), corner("r2")], opening, finale,
    steps: [{ k: "quiz", name: "Mission 1", play: (s, c) => K.quiz(s, c, { strict: true }) }, { k: "hearts", name: "Mission 2", play: hearts }, { k: "box", name: "Mission 3", play: box }, { k: "letter", name: "Mission 4", play: letter }, { k: "puzzle", name: "Mission 5", play: puzzle }],
  };
})();
