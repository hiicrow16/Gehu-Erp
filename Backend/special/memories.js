(function () {
  "use strict";
  const K = window.Surprise.kit, { h, svg, text, play, rnd, calm } = K;
  const FLOWER = (c) => `<g fill="${c}"><circle cy="-13" r="10"/><circle cx="12.4" cy="-4" r="10"/><circle cx="7.6" cy="10.5" r="10"/><circle cx="-7.6" cy="10.5" r="10"/><circle cx="-12.4" cy="-4" r="10"/></g><circle r="7" fill="#e0b35c"/>`;
  const sprig = (cls) => svg(`<svg viewBox="-20 -20 200 260"><path fill="none" stroke="#8d8a63" stroke-width="3" d="M90 236Q60 130 110 10M84 170q-40-10-62-46M88 120q40-12 56-50M92 200q36-2 60-34"/><g fill="#a5a578"><path d="M22 124q-20-26 2-44 18 22-2 44zM144 70q-4-30 22-36 2 28-22 36zM152 166q2-28 28-28-4 28-28 28z"/></g><g transform="translate(110 6)">${FLOWER("#e6a9a4")}</g><g transform="translate(52 148) scale(.7)">${FLOWER("#f3e6d0")}</g><g transform="translate(124 104) scale(.8)">${FLOWER("#d98d8c")}</g></svg>`, cls);
  const stamp = () => svg('<svg viewBox="0 0 24 24"><path d="M3 5h18v14H3z"/><circle cx="12" cy="12" r="3.4"/></svg>');
  const tilt = (i) => [-2.4, 1.8, -1.2, 2.6, -1.7, 1.1][i % 6];
  const snap = (id, i, cap, o) => h("figure", { class: "snap " + ((o && o.cls) || ""), style: `--t:${tilt(i)}deg` }, h("i", { class: "tape" }), K.picture(id, i, (o && o.alt) || cap), cap && h("figcaption", {}, cap));

  function opening(s, c, go) {
    const lines = c.text.split(/\n+/).filter((x) => x.trim()), pile = h("div", { class: "pile", "aria-hidden": "true" }, [4, 1, 0].map((p, i) => snap("", p, "", { cls: "p" + i }))), t = h("div", { class: "lines" }, lines.map((l, i) => h(i ? "h2" : "h1", { style: `--i:${i}` }, l)));
    s.add(pile, t, h("button", { class: "go late", type: "button", style: `--i:${lines.length}`, onclick: go }, c.button));
  }

  // 1: the photo starts as a blur; every try makes it clearer
  function guess(s, c) {
    const n = c.rounds.length, art = [0, 1, 5, 3, 4, 2], box = h("div", { class: "quiz" }); let i = 0; s.add(h("h1", {}, c.title), box);
    (function ask() {
      const r = c.rounds[i], p = snap(r.photo, art[i % 6], "?", { cls: "fog", alt: "A blurred memory" }), cap = p.querySelector("figcaption"), say = h("p", { class: "react", role: "status" }), next = h("button", { class: "go", type: "button", hidden: true, onclick: () => { play("tap"); if (++i < n) ask(); else K.win("You remember everything. Good."); } }, i < n - 1 ? "Next picture" : "Finish"); let blur = 16; p.style.setProperty("--b", blur + "px");
      const opts = h("div", { class: "opts" }, K.shuffle(r.options).map((a) => h("button", { class: "opt", type: "button", onclick: (e) => { const b = e.currentTarget; if (a.right) { b.classList.add("yes"); opts.querySelectorAll("button").forEach((x) => { x.disabled = true; if (x !== b) x.hidden = true; }); p.style.setProperty("--b", "0px"); p.classList.remove("fog"); cap.textContent = a.text; play("good"); K.at(p, "heart", 22); say.textContent = r.reveal; next.hidden = false; next.focus({ preventScroll: true }); next.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" }); } else { b.classList.add("nope"); b.disabled = true; play("bad"); blur = Math.max(5, blur - 5); p.style.setProperty("--b", blur + "px"); say.textContent = "Not that one. Look again, it's a little clearer now."; } } }, a.text)));
      box.replaceChildren(h("p", { class: "step" }, `Picture ${i + 1} of ${n}`), p, h("h2", {}, r.q), opts, say, next);
    })();
  }

  // 2: real turning cards
  function cards(s, c) {
    const art = [4, 2, 3, 0, 1, 5], seen = new Set(), say = h("p", { class: "hint", role: "status" }, "There's something written on the back of each one."), row = h("div", { class: "deck" }), next = h("button", { class: "go", type: "button", hidden: true, onclick: () => K.win("Every one of them, turned and read.") }, "I've read them all");
    c.cards.forEach((x, i) => { const b = h("button", { class: "turn", type: "button", style: `--t:${tilt(i)}deg`, "aria-label": `${x.caption}. Turn the card`, "aria-pressed": "false", onclick: () => { const on = b.classList.toggle("on"); b.setAttribute("aria-pressed", on); b.ariaLabel = on ? x.text : `${x.caption}. Turn the card`; play("paper"); if (on && !seen.has(i)) { seen.add(i); say.textContent = seen.size < c.cards.length ? `${seen.size} of ${c.cards.length} turned` : "That's all of them."; if (seen.size === c.cards.length) { next.hidden = false; play("good"); } } } }, h("span", { class: "in" }, h("span", { class: "face" }, K.picture(x.photo, art[i % 6], ""), h("span", { class: "cap" }, x.caption)), h("span", { class: "face rear" }, x.date && h("span", { class: "when" }, x.date), h("span", {}, x.text)))); row.append(b); });
    s.add(h("h1", {}, c.title), say, row, next);
  }

  // 4: a line that draws itself as you scroll
  function timeline(s, c) {
    const seen = new Set(), next = h("button", { class: "go", type: "button", hidden: true, onclick: () => K.win("And that's only the story so far.") }, "Keep going"), list = h("ol", { class: "road" }, c.items.map((x, i) => h("li", {}, h("i", { class: "pin" }), h("div", {}, h("span", { class: "when" }, x.date), h("h2", {}, x.title), h("p", {}, x.text), x.photo && snap(x.photo, i, "", { alt: x.title })))));
    s.el.classList.add("long"); s.add(h("h1", {}, c.title), text("hint", "Scroll down slowly."), list, next);
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; const i = [...list.children].indexOf(e.target); if (seen.has(i)) return; seen.add(i); e.target.classList.add("in"); play("note", i); if (seen.size === c.items.length) s.after(500, () => { next.hidden = false; }); }), { rootMargin: "0px 0px -22% 0px" }); [...list.children].forEach((x) => io.observe(x)); s.off.push(() => io.disconnect());
    const draw = () => { if (innerHeight + scrollY > document.documentElement.scrollHeight - 4) [...list.children].forEach((x) => { if (!x.classList.contains("in")) { io.unobserve(x); io.observe(x); } }); const r = list.getBoundingClientRect(); list.style.setProperty("--d", K.clamp((innerHeight * 0.78 - r.top) / r.height, 0, 1)); }; s.on(window, "scroll", draw, { passive: true }); s.on(window, "resize", draw); draw();
  }

  // 5: pages that turn, with stickers to peel
  function book(s, c) {
    const art = [5, 1, 4, 0, 3, 2], n = c.pages.length, got = new Set(); let at = 0; const say = h("p", { class: "hint", role: "status" }), done = h("button", { class: "go", type: "button", hidden: true, onclick: () => K.win("All the secret pages are yours now.") }, "Close the book");
    const pages = c.pages.map((p, i) => h("article", { class: "page", style: `--z:${n - i}` }, snap(p.photo, art[i % 6], p.caption), h("div", { class: "secret" }, h("p", {}, p.secret), h("button", { class: "sticker", type: "button", "aria-label": "Peel the sticker", style: `--t:${tilt(i + 2) / 2}deg`, onclick: (e) => { const b = e.currentTarget; if (got.has(i)) return; got.add(i); b.classList.add("off"); b.disabled = true; play("paper"); K.at(b, "petal", 12); count(); } }, svg(`<svg viewBox="-30 -30 60 60">${FLOWER(["#e6a9a4", "#d98d8c", "#c9a7b8"][i % 3])}</svg>`), h("span", {}, "Peel me"))), h("span", { class: "num" }, String(i + 1))));
    const prev = h("button", { class: "soft", type: "button", onclick: () => go(-1) }, "Back"), fwd = h("button", { class: "soft", type: "button", onclick: () => go(1) }, "Turn the page"), bk = h("div", { class: "book" }, pages);
    function count() { say.textContent = got.size === n ? "You found every secret." : `${got.size} of ${n} secrets found`; done.hidden = got.size !== n; }
    function go(d) { const t = K.clamp(at + d, 0, n - 1); if (t === at) return; at = t; play("paper"); draw(); }
    function draw() { pages.forEach((p, i) => { p.classList.toggle("over", i < at); p.inert = i !== at; }); prev.disabled = at === 0; fwd.disabled = at === n - 1; }
    let x0 = null; s.on(bk, "pointerdown", (e) => (x0 = e.clientX)); s.on(window, "pointerup", (e) => { if (x0 === null) return; const d = e.clientX - x0; x0 = null; if (Math.abs(d) > 50) go(d < 0 ? 1 : -1); });
    s.add(h("h1", {}, c.title), bk, h("div", { class: "two" }, prev, fwd), say, done); draw(); count();
  }

  function finale(s, c) {
    const lines = c.text.split(/\n+/).filter((x) => x.trim()), head = h("div", { class: "lines" }, lines.map((l, i) => h(i ? "h2" : "h1", { style: `--i:${i * 2}` }, l))), wall = h("div", { class: "wall", "aria-hidden": "true" }, [0, 1, 2, 3, 4, 5].map((i) => snap("", i, "", { cls: "w" + i }))); play("win"); s.add(c.photo ? snap(c.photo, 4, "", { alt: "Our last picture", cls: "hero" }) : wall, head);
    s.after(calm ? 100 : 1400 + lines.length * 1300, () => { K.burst(innerWidth / 2, innerHeight * 0.4, "heart", 40, 460); s.add(K.letter(s, c.letter, c.sign, () => { K.confetti(60); s.add(!K.musicOn && h("button", { class: "soft", type: "button", onclick: (e) => { K.setMusic(true); e.currentTarget.remove(); } }, "Play some music"), K.replay()); })); });
  }

  window.Surprise.story = {
    theme: "memories", bar: "#eadbc3", drift: "petal", colors: ["#e6a9a4", "#f3d9cf", "#d98d8c", "#e0c79b", "#fff6e6"], lastWord: "One last page",
    tune: [[64, 0.5, 48], [67, 0.5], [72, 1, 55], [71, 0.5, 47], [67, 0.5], [64, 1, 52], [62, 0.5, 45], [65, 0.5], [69, 1, 53], [67, 0.5, 43], [65, 0.5], [62, 1, 50], [60, 0.5, 48], [64, 0.5], [67, 1.5, 55], [0, 0.5]],
    mark: stamp, backdrop: () => [sprig("s1"), sprig("s2")], opening, finale,
    steps: [{ k: "guess", name: "Guess the memory", play: guess }, { k: "cards", name: "Flip the cards", play: cards }, { k: "puzzle", name: "Memory puzzle", play: (s, c) => { s.add(h("h1", {}, c.title)); K.puzzle(s, K.src(c.photo, 4), { spare: K.PICS[4], done: () => K.win(c.reward, { wait: 1100 }) }); } }, { k: "timeline", name: "Timeline", play: timeline }, { k: "book", name: "Scrapbook", play: book }],
  };
})();
