// Truth or Dare: the player's side. It draws what the server says and asks the server for everything (Backend/lib/truthOrDare.js).
(function () {
  "use strict";
  var BASE = "/truth-or-dare", app = document.getElementById("app"), ICON = TOD.ICON, still = matchMedia("(prefers-reduced-motion: reduce)");
  var LEVELS = VIBES.all, CLASSIC = ["easy", "medium", "hard", "extreme"], bring = null; // LEVELS[k]: [name, emoji, one line, colour, ...], see truth-or-dare-vibes.js
  var MOODS = { flirty: "Flirty", romantic: "Romantic", confessions: "Confessions", fantasy: "Fantasy", funny: "Funny", bold: "Bold" }, FACES = ["😂", "😳", "🔥", "👏", "😈", "💋"];
  var st = null, code = null, key = null, info = null, stageKey = "", sheet = null, gateOk = false, entering = false;

  /* ---------------------------------------------------------------- small tools */
  function h(tag, at) { // text always goes in as text, never as HTML; only our own drawings use {svg}
    var p = tag.split("."), el = document.createElement(p[0] || "div"); if (p.length > 1) el.className = p.slice(1).join(" ");
    var i = 1; if (at && typeof at === "object" && !at.nodeType && !Array.isArray(at)) { i = 2; Object.keys(at).forEach(function (k) { var v = at[k]; if (v === false || v == null) return; if (k === "svg") el.innerHTML = v; else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v); else if (k === "value" || k === "checked" || k === "disabled") el[k] = v; else el.setAttribute(k, v === true ? "" : v); }); }
    [].slice.call(arguments, i).flat(9).forEach(function (c) { if (c != null && c !== false) el.append(c); }); return el;
  }
  var ic = function (n) { return h("span.i", { svg: ICON[n] }); }, av = function (i) { return h("span.face", { svg: TOD.avatar(i) }); };
  var store = { get: function (k) { try { return localStorage.getItem("tod:" + k); } catch (e) { return store.mem[k] || null; } }, set: function (k, v) { store.mem[k] = v; try { v == null ? localStorage.removeItem("tod:" + k) : localStorage.setItem("tod:" + k, v); } catch (e) { /* private mode: this tab only */ } }, mem: {} };
  function me() { var v = store.get("me"); if (!v) { v = Array.from(crypto.getRandomValues(new Uint8Array(24)), function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); store.set("me", v); } return v; }
  // which cards this browser has had, so the next room can start with different ones
  function seen() { try { var a = JSON.parse(store.get("seen")); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function saw(id) { var a = seen(); if (a[a.length - 1] === id) return; a = a.filter(function (x) { return x !== id; }); a.push(id); store.set("seen", JSON.stringify(a.slice(-400))); }
  function toast(t, bad) { var el = h("div.toast" + (bad ? ".bad" : ""), t), box = TOASTS; if (sheet && box.parentNode !== sheet) sheet.append(box); box.append(el); // inside an open sheet, or it would be hidden behind it
    while (box.children.length > 3) box.firstChild.remove(); setTimeout(function () { el.classList.add("bye"); setTimeout(function () { el.remove(); }, 350); }, bad ? 4600 : 3000); }
  var TOASTS = document.getElementById("toasts");
  function say(t) { document.getElementById("say").textContent = t; }
  function buzz(p) { try { if (navigator.vibrate && TOD.sound) navigator.vibrate(p); } catch (e) { /* fine */ } }
  function btn(label, run, kind, at) { // a button that can't be pressed twice while its answer is on the way
    var b = h("button.btn" + (kind ? "." + kind : ""), Object.assign({ type: "button", onclick: async function (e) { if (b.dataset.busy) return; TOD.wake(); b.dataset.busy = 1; b.classList.add("busy"); try { await run(e); } catch (x) { toast(x.message, true); } delete b.dataset.busy; b.classList.remove("busy"); } }, at || {}), label); return b;
  }
  var many = function (n, w) { return n + " " + w + (n === 1 ? "" : "s"); };
  var player = function (id) { return st && st.players.find(function (p) { return p.id === id; }); };

  /* ---------------------------------------------------------------- the line to the server */
  var sock = io(new URL(window.API_BASE, location.href).origin, { path: "/api/tod/socket", transports: ["websocket", "polling"], tryAllTransports: true, reconnectionDelay: 400, reconnectionDelayMax: 4000, timeout: 70000 }), slow = 0;
  function ready() { // the free server can take up to a minute to wake the first time
    if (sock.connected) return Promise.resolve(); return new Promise(function (ok, no) { var t = setTimeout(function () { sock.off("connect", go); no(new Error("Can't reach the game server. Check your connection and try again.")); }, 75000); function go() { clearTimeout(t); ok(); } sock.once("connect", go); });
  }
  function send(name, body) { return new Promise(function (ok, no) { sock.timeout(15000).emit("ask", name, body || {}, function (err, r) { if (err) return no(new Error("No answer from the server. Try again.")); r.ok ? ok(r) : no(Object.assign(new Error(r.error), { said: true })); }); }); }
  async function ask(name, body, wait) { if (!sock.connected) { if (!wait) throw new Error("Reconnecting… try again in a moment."); await ready(); } return send(name, body); }
  function line() { document.body.classList.toggle("offline", !sock.connected && !!(st || slow)); }
  var bar = h("div.line", { role: "status" }, h("i"), h("span", "Reconnecting…")); document.body.append(bar);
  function wakeUp() { if (!sock.connected) { slow = 1; bar.lastChild.textContent = st ? "Reconnecting… your game is safe" : "Waking the game server. This can take up to a minute."; line(); } }
  var wakeT = setTimeout(wakeUp, 2500);
  sock.on("connect", function () { clearTimeout(wakeT); slow = 0; line(); if (code && key && !entering) back(); });
  sock.on("disconnect", function () { clearTimeout(wakeT); wakeT = setTimeout(wakeUp, 900); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden && !sock.connected) sock.disconnect().connect(); });
  addEventListener("online", function () { if (!sock.connected) sock.disconnect().connect(); });
  async function back() { try { await send("resume", { code: code, key: key }); } catch (e) { if (!e.said) return; store.set("room:" + code, null); key = null; st = null; stageKey = ""; closeSheet(); var c = code; toast(e.message, true); roomPage(c); } }
  sock.on("state", function (s, ev) { if (!code || s.code !== code || (st && s.v < st.v && s.you === st.you)) return; var old = st; st = s; if (s.turn && s.turn.id) saw(s.turn.id); draw(old, ev); });
  sock.on("closed", function (why) { gone(why === "expired" ? "This room closed because nobody had played for a while." : why === "admin" ? "This room was closed by the site." : "This room has closed."); });
  sock.on("out", function (how) { if (how === "kicked") gone("The host removed you from this room."); });
  sock.on("begin", function () { TOD.play("start"); buzz(60); });
  sock.on("react", function (r) { var p = player(r.player); if (!p) return; var el = h("span.fly", { style: "left:" + (14 + Math.random() * 72) + "%;--d:" + (Math.random() * 60 - 30) + "px" }, h("b", FACES[r.i]), h("small", p.nick)); document.getElementById("float").append(el); setTimeout(function () { el.remove(); }, 2600); });
  function forget() { if (code) store.set("room:" + code, null); key = null; st = null; code = null; stageKey = ""; closeSheet(); line(); }
  function gone(words) { forget(); go(BASE, true); message("That's the end of this one", words); }

  /* ---------------------------------------------------------------- pages */
  function go(path, quiet) { if (location.pathname !== path) history[quiet ? "replaceState" : "pushState"]({}, "", path); route(); }
  addEventListener("popstate", function () { if (sheet) closeSheet(); route(); });
  function route() {
    var m = location.pathname.match(/^\/truth-or-dare\/(room|pack)\/([a-z0-9]{4,12})\/?$/i);
    if (m && m[1].toLowerCase() === "room") return roomPage(m[2].toUpperCase()); if (st) { var c = code; return history.replaceState({}, "", BASE + "/room/" + c); } // the back button doesn't drop you out of a game
    code = key = null; if (m) return packPage(m[2].toUpperCase()); if (location.pathname === BASE + "/create") return createPage(); if (location.pathname === BASE + "/join") return joinPage(); if (location.pathname === BASE + "/packs") return packsPage(); home();
  }
  function page(name) { var kids = [].slice.call(arguments, 1).flat(9).filter(Boolean); stageKey = ""; document.body.dataset.page = name; var m = h("main.page." + name, kids); app.replaceChildren(m); scrollTo(0, 0); return m; }
  function soundBtn() { var b = h("button.round", { type: "button", onclick: function () { TOD.sound = !TOD.sound; set(); TOD.play("join"); } }); function set() { b.innerHTML = TOD.sound ? ICON.sound : ICON.mute; b.setAttribute("aria-label", TOD.sound ? "Turn sound off" : "Turn sound on"); } set(); return b; }
  function topBar(title) { return h("header.top", h("button.round", { type: "button", "aria-label": "Back", svg: ICON.back, onclick: function () { go(BASE); } }), h("b", title), soundBtn()); }

  var vibeNow = function () { var v = store.get("vibe"); return LEVELS[v] ? v : "chill"; }, vart = function (k) { return h("span.va", { svg: VIBES.art[k] }); };
  function facts(k) { return [VIBES.agree[k] || k === "couples" ? "2 players" : "2 to 6 players", k === "cyber" || k === "nsfw" ? "On a call" : k === "extreme" ? "Same room" : k === "outdoor" ? "Outside" : "In the room or on a call", VIBES.agree[k] ? "Both agree first" : k === "spicy" ? "Heats up" : k === "custom" ? "Your cards only" : null].filter(Boolean); }
  function vibeList(now, pick) { // the same list in the menu, when making a room and in the lobby
    return h("div.vlist", { role: "radiogroup", "aria-label": "Vibe" }, VIBES.groups.map(function (g) { return [h("p.vgroup", g[1]), Object.keys(LEVELS).filter(function (k) { return LEVELS[k][4] === g[0]; }).map(function (k) { var v = LEVELS[k], two = VIBES.agree[k] || k === "couples"; return h("button.vopt", { type: "button", role: "radio", "aria-checked": String(k === now), "data-v": k, style: "--v:" + v[3], onclick: function () { pick(k); } }, vart(k), h("span.vt", h("b", v[0]), h("small", v[2])), two && h("em", "2 players")); })]; }));
  }
  function vibeRow(v, on) { // shows the vibe you're on and opens the list
    var b = h("button.viberow", { type: "button", onclick: function () { openSheet("Choose a vibe", function () { return [vibeList(v, function (k) { v = k; fill(); closeSheet(); on(k); })]; }); } }); function fill() { b.style.setProperty("--v", LEVELS[v][3]); b.replaceChildren(vart(v), h("span.vt", h("b", LEVELS[v][0]), h("small", LEVELS[v][2])), h("u", "Change")); b.setAttribute("aria-label", "Vibe: " + LEVELS[v][0] + ". Change"); } fill(); return b;
  }
  function profile(done) { openSheet("Your name and character", function () { return [h("p", "Saved on this device, so you don't have to type it every time."), whoForm(function () { closeSheet(); toast("Saved"); if (done) done(); }, "Save")]; }); }
  function play() { var v = vibeNow(); store.set("vibe", v); bring = null; go(BASE + (v === "custom" ? "/packs" : "/create")); }

  function home() {
    document.title = "HIICROW Truth or Dare"; var vibe = vibeNow(), last = store.get("last"), mine = last && store.get("room:" + last), open = h("section.open"), shown = "all";
    var ghost = h("div.ghost", { "aria-hidden": "true" }), pick = h("button.vbtn", { type: "button", "aria-expanded": "false", "aria-controls": "vmenu", onclick: function () { menuOpen(panel.hidden); } }), slot = h("div"), go1 = btn("", play, "main"), side = h("article.sel", { "aria-live": "polite" }), count = h("b", "Hundreds of");
    var panel = h("div.vmenu", { id: "vmenu", hidden: true }, h("div.vscroll", slot), h("div.vtiles", h("a.vtile", { href: "/" }, "Home", h("b", "Go")), h("button.vtile", { type: "button", onclick: function () { go(BASE + "/join"); } }, "Room code", h("b", "Join")), h("button.vtile", { type: "button", onclick: function () { menuOpen(false); profile(face); } }, "Profile", h("b", "Edit")), h("button.vtile.mine", { type: "button", onclick: function () { go(BASE + "/packs"); } }, "My custom games", h("b", "Open"))));
    var who = h("button.round.mefab", { type: "button", "aria-label": "Your name and character", onclick: function () { profile(face); } });
    function face() { var a = store.get("avatar"); who.replaceChildren(a == null ? h("span.i", { svg: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10" cy="8" r="4"/><path d="M3 20c0-4 3-6 7-6s7 2 7 6M19 6v6M16 9h6"/></svg>' }) : av(Number(a))); }
    function menuOpen(v) { if (v && !panel.hidden) return; panel.hidden = !v; pick.setAttribute("aria-expanded", String(v)); if (v) { var c = panel.querySelector("[aria-checked=true]"); if (c) { panel.firstChild.scrollTop = c.offsetTop - 70; c.focus({ preventScroll: true }); } } else if (panel.contains(document.activeElement)) pick.focus(); }
    function choose(k, quiet) {
      vibe = k; if (!quiet) { store.set("vibe", k); TOD.play("join"); } var v = LEVELS[k]; m.style.setProperty("--v", v[3]);
      pick.replaceChildren(vart(k), h("b", v[0]), h("span.chev")); pick.setAttribute("aria-label", "Vibe: " + v[0] + ". Choose another"); ghost.innerHTML = VIBES.art[k]; go1.textContent = k === "custom" ? "Make your game" : "Play " + v[0]; slot.replaceChildren(vibeList(k, function (x) { choose(x); menuOpen(false); }));
      side.replaceChildren(h("header", vart(k), h("div", h("small", "Selected vibe"), h("h2", v[0])), h("button.round.dice", { type: "button", "aria-label": "Surprise me with another vibe", title: "Surprise me", svg: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="4"/><g fill="currentColor" stroke="none"><circle cx="9" cy="9" r="1.500"/><circle cx="15" cy="15" r="1.500"/><circle cx="15" cy="9" r="1.500"/><circle cx="9" cy="15" r="1.500"/></g></svg>', onclick: function () { var o = Object.keys(LEVELS).filter(function (x) { return x !== vibe && x !== "custom"; }); choose(o[Math.floor(Math.random() * o.length)]); side.querySelector(".dice").focus(); } })),
        h("h3", v[5]), h("p", v[6]), h("ul.samples", v[7].map(function (t, i) { return h("li." + (t[0] === "T" ? "truth" : "dare"), { style: "--i:" + i }, h("b", t[0] === "T" ? "Truth" : "Dare"), t.slice(1)); })), h("p.vfacts", facts(k).map(function (x) { return h("span", x); })));
      [].forEach.call(grid.children, function (c) { c.classList.toggle("on", c.dataset.v === k); });
    }
    var grid = h("div.vgrid", Object.keys(LEVELS).map(function (k) { var v = LEVELS[k]; return h("button.vcard", { type: "button", "data-v": k, "data-g": v[4], style: "--v:" + v[3], onclick: function () { choose(k); scrollTo({ top: 0, behavior: still.matches ? "auto" : "smooth" }); go1.focus({ preventScroll: true }); } }, vart(k), h("b", v[0]), h("span", v[2]), h("small", facts(k)[0])); }));
    var tabs = h("div.vtabs", { role: "group", "aria-label": "Show" }, [["all", "All " + Object.keys(LEVELS).length]].concat(VIBES.groups).map(function (g) { return h("button.chip", { type: "button", "aria-pressed": String(g[0] === shown), onclick: function (e) { shown = g[0]; [].forEach.call(tabs.children, function (x) { x.setAttribute("aria-pressed", String(x === e.currentTarget)); }); [].forEach.call(grid.children, function (c) { c.hidden = shown !== "all" && c.dataset.g !== shown; }); } }, g[1]); }));
    var steps = [["Pick a vibe", "Choose one that everyone in the room is comfortable with. You can change it between games."], ["Share the link", "Up to six people join from their own phones, on the sofa or on a call. No app and no account."], ["Spin", "The wheel picks a player, and everyone sees the same spin at the same moment."], ["Truth or dare", "The card turns over for everyone. Another player presses Done, or you use a skip."]];
    var faq = [["Is it free?", "Yes, all of it. There are no locked vibes, ads or accounts."], ["Can we play from different places?", "Yes. Everyone opens the same link while you talk on any call. Cyber and NSFW are made for that."], ["What if I don't want to do a card?", "Skip it. You get five skips a game, and the host can change any card. On Extreme and NSFW every skip is free."], ["Do you save our answers?", "No. You answer out loud, and nothing you say is typed or recorded. We keep your nickname for a week and a note that you confirmed your age."], ["Can we use our own questions?", "Yes. Choose Your Own, tell the maker about your group, and edit the cards it drafts. You can also add single cards to any room."]];
    var m = page("home", ghost, h("header.hbar", h("div.vwrap", pick, panel), h("span.mark", "HIICROW"), h("div.hright", soundBtn(), who)),
      h("section.hhero", h("div.hcopy", h("p.eyebrow", "Free live party game for 2 to 6 adults"), h("h1", "Truth ", h("i", "or"), " Dare"), h("p.sub", count, " truths and dares on your own phones, in sync. Pick a vibe, send one link and start playing. No app, no account, nothing locked."),
        h("div.cta", mine && btn("Return to room " + last, function () { go(BASE + "/room/" + last); }, "soft"), go1, btn("Join a room", function () { go(BASE + "/join"); }, "soft"), btn("How to play", howTo, "plain")),
        h("p.adult", h("b", "18+"), h("span", "For adults only. Some vibes are sexual. Everyone confirms their age before they go in, and anyone can leave at any time."))), side),
      open, h("section.hsec", h("h2", "Every vibe, all free"), h("p.lead", "Tap one to see what it's like."), tabs, grid),
      h("section.hsec", h("h2", "How a round goes"), h("ol.hsteps", steps.map(function (x) { return h("li", h("b", x[0]), h("p", x[1])); }))),
      h("section.hsec.hask", h("h2", "Good to know"), h("div", faq.map(function (x) { return h("details", h("summary", x[0]), h("p", x[1])); }))),
      h("footer.hfoot", h("a.maker", { href: "/team.html#hiicrow" }, h("img", { src: "/img/hiicrow.jpg", width: 56, height: 56, alt: "", loading: "lazy" }), h("span", h("small", "Designed and built by"), h("b", "HIICROW"))), h("nav", { "aria-label": "More" }, h("button.link", { type: "button", onclick: function () { go(BASE + "/packs"); } }, "My custom games"), h("button.link", { type: "button", onclick: howTo }, "How to play"), h("a.link", { href: "/" }, "hiicrow.site")), h("p.copy", "© " + new Date().getFullYear() + " HIICROW. All rights reserved. The name, design, artwork and cards of this game belong to HIICROW.")));
    face(); choose(vibe, true);
    m.addEventListener("click", function (e) { if (!panel.hidden && !e.target.closest(".vwrap")) menuOpen(false); }); m.addEventListener("keydown", function (e) { if (e.key === "Escape" && !panel.hidden) { menuOpen(false); pick.focus(); } });
    ask("info", {}, true).then(function (r) { info = r.settings; if (r.cards) count.textContent = r.cards.toLocaleString("en"); if (r.rooms.length && open.isConnected) open.append(h("h2", "Open rooms"), r.rooms.map(function (x) { return h("button.row", { type: "button", onclick: function () { go(BASE + "/room/" + x.code); } }, h("b", x.name), h("span", LEVELS[x.level][0] + " · " + x.players + "/" + x.max)); })); }).catch(function () { /* shown when they try to do something */ });
  }
  function howTo() {
    openSheet("How to play", function () { return [h("ol.steps", [["Make a room", "Choose a vibe and send the link to 1 to 5 friends. Each person confirms they're 18+ and joins on their own phone."], ["Spin", "The wheel picks a player. Everyone sees the same spin."], ["Truth or dare?", "That player chooses, and a card turns over for everyone."], ["Done or skip", "Answer out loud, in the room or on a call. Nothing you say is typed or saved. When you've finished, another player taps Done. Don't want to do it? Use a skip."], ["Five hearts", "Each skip costs one of your five hearts. They don't come back until a new game starts."], ["Extreme and NSFW", "Both are for exactly two people. You each have to agree first, and either of you can skip any card for free. Only Extreme has dares with touch."]].map(function (s) { return h("li", h("b", s[0]), h("p", s[1])); })), h("p.note", h("b", "House rules. "), "No means no, even with no hearts left: ask the host to change the card, or leave. Yes to one card isn't yes to the next. Nobody has to touch anyone, undress, drink or share private pictures. If a card is out of line, report it.")]; });
  }

  /* --- who are you --- */
  function whoForm(onGo, label, extra) {
    var av0 = Number(store.get("avatar")); if (!(av0 >= 0 && av0 < 12) || store.get("avatar") == null) av0 = Math.floor(Math.random() * 12);
    var nick = h("input", { type: "text", id: "nick", maxlength: 16, autocomplete: "off", placeholder: "What should we call you?", value: store.get("nick") || "", required: true, enterkeyhint: "done" });
    var pick = h("div.faces", { role: "radiogroup", "aria-label": "Choose your character" }, TOD.names.map(function (n, i) { var b = h("button.facebtn", { type: "button", role: "radio", "aria-label": n, "aria-checked": String(i === av0), svg: TOD.avatar(i), onclick: function () { av0 = i; [].forEach.call(pick.children, function (x, j) { x.setAttribute("aria-checked", String(j === i)); }); } }); return b; }));
    var f = h("form.form", { novalidate: true, onsubmit: function (e) { e.preventDefault(); TOD.wake(); var n = nick.value.trim(); if (n.length < 2) { toast("Your nickname needs at least 2 letters.", true); return nick.focus(); } store.set("nick", n); store.set("avatar", av0); onGo({ nick: n, avatar: av0, device: me() }); } }, extra || [], h("label", { for: "nick" }, "Your nickname"), nick, h("span.lab", "Your character"), pick, h("button.btn.main", { type: "submit" }, label));
    return f;
  }
  // Everyone sees this, every time, before they go in. The server refuses anyone who hasn't agreed.
  function gate(onYes) {
    var box = h("input", { type: "checkbox", id: "agree", onchange: function () { yes.disabled = !box.checked; } }), yes = btn("Accept & enter", function () { if (box.checked) return onYes(); }, "main", { disabled: true });
    var m = page("gate", h("div.panel", h("p.eighteen", { "aria-hidden": "true" }, "18+"), h("h1", "WELCOME TO THE ADULT ZONE 🔞"), h("p", "This game is designed exclusively for adults and contains mature, provocative, sexual and potentially explicit themes."), h("p", "By continuing, you confirm that you are at least 18 years old, understand the nature of the content and voluntarily agree to participate."), h("label.check", { for: "agree" }, box, h("span", "I confirm that I am 18 or older and agree to the adult-content and participation rules.")), yes, btn("Exit game", function () { location.href = "/"; }, "plain"), h("p.tiny", "We record that you agreed, when, and for which room. You can leave, or say no to any card, at any time.")));
    var t = m.querySelector("h1"); t.tabIndex = -1; t.focus({ preventScroll: true }); return m;
  }

  function seg(name, opts, val, on) { var box = h("div.seg", { role: "radiogroup", "aria-label": name }, opts.map(function (o) { return h("button." + (o[2] || "opt"), { type: "button", role: "radio", "data-v": o[0], "aria-checked": String(o[0] === val), onclick: function () { set(o[0]); on(o[0]); } }, o[1]); })); function set(v) { [].forEach.call(box.children, function (b) { b.setAttribute("aria-checked", String(b.dataset.v === String(v))); }); } return box; }
  var levelSeg = function (v, on) { var box = seg("Level", CLASSIC.map(function (k) { return [k, [h("i", LEVELS[k][1]), LEVELS[k][0]], "opt." + k]; }), v, on); box.classList.add("lv"); return box; };
  function moodsBox(list, on) { var cur = list.slice(), all = info ? info.categories : Object.keys(MOODS); return h("div.chips", all.map(function (k) { var b = h("button.chip", { type: "button", "aria-pressed": String(cur.includes(k)), onclick: function () { var has = cur.includes(k); if (has && cur.length === 1) return toast("Keep at least one kind of card.", true); cur = has ? cur.filter(function (x) { return x !== k; }) : cur.concat(k); b.setAttribute("aria-pressed", String(!has)); on(cur); } }, MOODS[k]); return b; })); }
  function sw(label, sub, v, on) { var b = h("button.switch", { type: "button", role: "switch", "aria-checked": String(v), onclick: function () { var n = b.getAttribute("aria-checked") !== "true"; b.setAttribute("aria-checked", String(n)); Promise.resolve(on(n)).catch(function (e) { b.setAttribute("aria-checked", String(!n)); toast(e.message, true); }); } }, h("span", h("b", label), sub && h("small", sub)), h("i")); return b; }

  async function createPage() {
    document.title = "Create a room"; if (!info) { page("wait", topBar("Create a room"), h("p.boot", "Getting things ready…")); try { info = (await ask("info", {}, true)).settings; } catch (e) { toast(e.message, true); return home(); } if (location.pathname !== BASE + "/create") return; }
    var o = { level: LEVELS[store.get("vibe")] ? store.get("vibe") : info.level, max: info.maxPlayers, categories: info.categories.slice(), custom: info.custom, public: !info.privateRooms };
    if (!info.privateRooms && !info.publicRooms) return page("create", topBar("Create a room"), h("div.panel", h("h1", "New rooms are switched off"), h("p", "You can still join a room that's already open.")));
    var name = h("input", { type: "text", id: "rname", maxlength: 28, autocomplete: "off", placeholder: "Friday night" });
    var about = h("p.note"), many2 = h("div", h("span.lab", "Most players")), xtra = function () { var t = VIBES.agree[o.level] || VIBES.info[o.level]; if (o.level === "custom" && bring) t = "Playing with your pack “" + bring.name + "”. You can add more cards in the lobby."; about.textContent = t || ""; about.hidden = !t; many2.hidden = !!VIBES.agree[o.level] || o.level === "couples"; };
    var sizes = []; for (var i = 2; i <= info.maxPlayers; i++) sizes.push([String(i), String(i)]);
    many2.append(seg("Most players", sizes, String(o.max), function (v) { o.max = Number(v); })); xtra();
    page("create", topBar("Create a room"), h("div.panel", whoForm(function (who) { gate(function () { return enter("create", Object.assign({}, who, o, { name: name.value })).then(async function () { var b = bring; bring = null; if (b && o.level === "custom") { await ask("packAdd", { code: b.code }, true); toast(b.name + " is in the pile"); } }); }); }, "Continue", [
      h("label", { for: "rname" }, "Room name"), name, h("span.lab", "Vibe"), vibeRow(o.level, function (v) { o.level = v; store.set("vibe", v); xtra(); }), about, many2,
      h("details", h("summary", "More options"), h("span.lab", "Kinds of cards"), moodsBox(o.categories, function (c) { o.categories = c; }), info.custom && sw("Custom cards", "Players can send in their own. You approve each one.", o.custom, function (v) { o.custom = v; }), info.publicRooms && info.privateRooms && sw("List this room publicly", "Anyone on the game's homepage can see and join it.", false, function (v) { o.public = v; }))])));
  }
  async function enter(what, body) {
    entering = true; try { await ready(); var r = await send(what, Object.assign({ consent: true, seen: seen() }, body)); code = r.code; key = r.key; store.set("room:" + code, key); store.set("last", code); history[what === "create" ? "pushState" : "replaceState"]({}, "", BASE + "/room/" + code); await send("resume", { code: code, key: key }); } finally { entering = false; }
  }
  function joinPage(words) {
    document.title = "Join a room"; var c = h("input.code", { type: "text", id: "rcode", maxlength: 6, autocomplete: "off", autocapitalize: "characters", spellcheck: "false", placeholder: "ABC123", "aria-label": "Room code", oninput: function () { c.value = c.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); } });
    page("join", topBar("Join a room"), h("div.panel", h("h1", "Enter the room code"), h("p", words || "The host can see it in the lobby. If they sent you a link, just open that instead."), h("form.form", { onsubmit: function (e) { e.preventDefault(); if (c.value.length !== 6) return toast("The code has 6 letters and numbers.", true); go(BASE + "/room/" + c.value); } }, c, h("button.btn.main", { type: "submit" }, "Find the room"))));
  }
  async function roomPage(c) {
    if (st && code === c) return; code = c; key = store.get("room:" + c); st = null; stageKey = ""; document.title = "Room " + c; page("wait", h("p.boot", key ? "Taking you back to your game…" : "Looking for the room…")); if (key) { if (sock.connected) back(); return; }
    var r; try { r = (await ask("peek", { code: c }, true)).room; } catch (e) { if (code !== c || st) return; code = null; return joinPage(e.message); } if (code !== c || st) return;
    var why = r.locked ? "The host has locked this room, so nobody new can join." : r.players >= r.max ? "This room is full." : "", l = LEVELS[r.level];
    page("invite", h("header.top", h("span.mark", "HIICROW"), soundBtn()), h("div.panel", h("div.inv", av(r.avatar), h("p", h("b", r.host), " invited you to play Truth or Dare"), h("h1", r.name), h("p.facts", h("span.tag." + r.level, l[1] + " " + l[0]), h("span.tag", r.players + " of " + r.max + " players"), h("span.tag", r.max - r.players + (r.max - r.players === 1 ? " place left" : " places left"))), r.playing && !why && h("p.note", "The game has already started. You'll join in from the next spin.")),
      why ? [h("p.stop", why), btn("Check again", function () { code = null; return roomPage(c); }, "soft"), btn("Make your own room", function () { go(BASE + "/create"); }, "plain")] : whoForm(function (who) { gate(function () { return enter("join", Object.assign({ code: c }, who)).catch(function (e) { toast(e.message, true); if (/room|removed/i.test(e.message) || /nickname/i.test(e.message)) { code = null; roomPage(c); } }); }); }, "Continue"), h("p.tiny", "18+ only. You'll confirm your age on the next screen.")));
  }

  /* ---------------------------------------------------------------- inside a room */
  var ui = {};
  function frame() {
    ui = { head: h("header.bar"), stage: h("section.stage", { "aria-label": "Game" }), rail: h("section.rail", { "aria-label": "Players" }), tools: h("div.tools") };
    document.body.dataset.page = "room"; app.replaceChildren(h("main.room", ui.head, ui.stage, h("aside.side", ui.rail, ui.tools)));
  }
  function link() { return location.origin + BASE + "/room/" + st.code; }
  async function copyText(t, words) { try { await navigator.clipboard.writeText(t); } catch (e) { var a = h("textarea", { readonly: true, style: "position:fixed;opacity:0" }); a.value = t; (sheet || document.body).append(a); a.select(); var ok = document.execCommand("copy"); a.remove(); if (!ok) throw new Error("Couldn't copy. The link is " + t); } toast(words || "Link copied"); }
  function shareIt(title, text, url) { return navigator.share({ title: title, text: text, url: url }).catch(function (e) { if (e.name !== "AbortError") return copyText(url); }); }
  var isHost = function () { return st.host === st.you; }, inGame = function () { return ["spin", "choose", "card", "result", "wait"].includes(st.phase); };

  function hearts(p, max) { return h("span.hearts", { role: "img", "aria-label": p.hearts + " of " + max + " skips left" }, Array.from({ length: max }, function (_, i) { return h("i" + (i < p.hearts ? ".full" : ""), { svg: ICON.heart }); })); }
  function draw(old, ev) {
    if (!ui.stage || !ui.stage.isConnected) { frame(); old = null; stageKey = ""; }
    document.title = st.name + " · Truth or Dare"; document.body.dataset.level = st.level; document.body.dataset.phase = st.phase; var mine = player(st.you), t = st.turn, l = LEVELS[st.level];
    ui.head.replaceChildren(h("button.round", { type: "button", "aria-label": "Leave the room", svg: ICON.out, onclick: leaveAsk }), h("div.where", h("b", st.name), h("span", h("em.tag." + st.level, l[1] + " " + l[0]), t ? "Round " + t.no : st.code, st.locked && h("span.lk", { svg: ICON.lock, title: "Locked" }))), soundBtn(), h("button.round", { type: "button", "aria-label": "Room menu" + (st.pending && st.pending.length ? ", " + st.pending.length + " cards waiting" : ""), svg: ICON.gear + (st.pending && st.pending.length ? "<u>" + Number(st.pending.length) + "</u>" : ""), onclick: menu }));
    ui.rail.replaceChildren.apply(ui.rail, st.players.map(function (p) {
      var turn = t && t.player === p.id && st.phase !== "spin", lost = ev && ev.type === "heart" && ev.player === p.id;
      return h("button.pl" + (turn ? ".now" : "") + (p.on ? "" : ".off") + (lost ? ".lost" : ""), { type: "button", onclick: function () { playerSheet(p.id); } }, h("span.pic", av(p.avatar), p.id === st.host && h("span.hostm", { svg: ICON.crown, title: "Host" }), lost && h("span.break", { svg: ICON.heart })), h("span.who", h("b", p.nick + (p.id === st.you ? " (you)" : "")), p.on ? hearts(p, st.skips) : h("small", "Reconnecting…")), inGame() && h("span.score", { title: "Challenges completed" }, p.done));
    }));
    ui.tools.replaceChildren.apply(ui.tools, [st.custom && btn([ic("plus"), "Add a card"], function () { addCard(); }, "mini2"), inGame() && h("div.react", FACES.map(function (f, i) { return h("button", { type: "button", "aria-label": "Send " + f, onclick: function () { ask("react", { i: i }).catch(function () { /* not important */ }); } }, f); }))].filter(Boolean));
    var k = [st.phase, t && t.no, t && t.text, isHost(), st.phase === "lobby" || st.phase === "ended" || st.phase === "wait" ? JSON.stringify([(st.customs || []).length, st.players, st.level, st.locked, st.max]) : "", mine && t && t.player === st.you ? mine.hearts : "", t && t.player && !!player(t.player) && player(t.player).on].join("|");
    if (k !== stageKey) { var fresh = !old || !old.turn || !t || old.phase !== st.phase || old.turn.no !== t.no || old.turn.text !== t.text; stageKey = k; ui.stage.className = "stage " + st.phase; ui.stage.replaceChildren.apply(ui.stage, STAGE[st.phase](fresh && !!old, fresh).flat(9).filter(Boolean)); if (fresh && old) ui.stage.scrollTop = 0; }
    if (sheet && sheet.live && !sheet.contains(document.activeElement.closest && document.activeElement.closest("input,textarea"))) sheet.live();
    if (ev) tell(ev);
  }
  function tell(ev) {
    var n = ev.nick; switch (ev.type) {
      case "joined": toast(n + " joined"); TOD.play("join"); break; case "left": toast(n + " left"); TOD.play("leave"); break; case "kicked": toast(n + " was removed"); TOD.play("leave"); break;
      case "host": toast(n === player(st.you).nick ? "You're the host now" : n + " is the host now"); break; case "sent": if (isHost()) toast(n + " sent a card for you to check"); break;
      case "heart": TOD.play("heart"); buzz([40, 50, 90]); toast(n + " skipped. " + (ev.left === 1 ? "Only one skip left!" : ev.left ? ev.left + " skips left" : "No skips left!")); break;
      case "free": toast("Skipped. No problem."); break;
      case "done": TOD.play("done"); if (ev.nick === player(st.you).nick) { buzz(40); toast((ev.by || "Someone") + " says you did it"); } break; case "pass": toast("The host passed this turn"); break; case "away": toast((n || "They") + " lost connection, so we moved on"); break; case "card": case "swap": TOD.play("flip"); break;
    }
  }
  function cardFace(kind, text, o) {
    var t = text || "", size = t.length > 150 ? "s" : t.length > 95 ? "m" : "l"; return h("div.card3d" + (o && o.flip && !still.matches ? ".flip" : ""), h("div.inner", h("div.back", { "aria-hidden": "true" }, h("span", "H")), h("article.front." + kind + "." + size, h("header", h("b", kind === "truth" ? "Truth" : "Dare"), lvTag({ level: st.heat || st.level })), h("p", t), h("footer", o && o.custom ? "Written by a player" : "HIICROW"), o && o.stamp && h("strong.stamp." + o.stamp[0], o.stamp[1]))));
  }
  function allOk() { return st.players.every(function (p) { return p.ok; }); }
  function AG() { return !!VIBES.agree[st.level]; }
  function vibeNote() { var k = st.customs || []; if (st.level === "custom" && k.some(function (c) { return c.kind === "truth"; }) && k.some(function (c) { return c.kind === "dare"; })) return h("p.note", k.length + " of your own cards are ready to play."); return VIBES.info[st.level] && h("p.note", VIBES.info[st.level]); }
  function agreeBox() { var me = player(st.you); return h("div.agree", h("p.note", VIBES.agree[st.level]), me && !me.ok ? btn("I agree to " + LEVELS[st.level][0], function () { return ask("agree"); }, "main") : h("p.tiny", "You've agreed. You can still skip anything.")); }
  function levelNo(e) { toast(e.message, true); stageKey = ""; draw(st); } // put the old choice back
  var STAGE = {
    lobby: function () {
      var free = st.max - st.players.length, on = st.players.filter(function (p) { return p.on; }).length;
      return [h("div.lobby", h("p.kick", "Room code"), h("p.bigcode", { "aria-label": st.code.split("").join(" ") }, st.code.split("").map(function (c) { return h("span", c); })), h("div.two", btn([ic("copy"), "Copy invitation link"], function () { return copyText(link(), "Invitation link copied"); }, "soft"), navigator.share && btn([ic("share"), "Share"], function () { return shareIt(st.name, "Join my Truth or Dare room (18+ only)", link()); }, "soft")),
        h("p.seats", st.players.length + " of " + st.max + " players. " + (st.locked ? "The room is locked." : free ? free + (free === 1 ? " place" : " places") + " left." : "The room is full.")),
        isHost() ? [h("div.setup", h("span.lab", "Vibe"), vibeRow(st.level, function (v) { ask("setup", { level: v }).catch(levelNo); })), vibeNote(), st.level === "custom" && btn([ic("cards"), "Custom cards (" + st.customs.length + ")"], customSheet, "soft"), AG() && agreeBox(), btn(on < 2 ? "Waiting for another player" : allOk() ? "Start the game" : "Waiting for them to agree", function () { return ask("start"); }, "main", { disabled: on < 2 || !allOk() })] : [vibeNote(), AG() && agreeBox(), h("p.wait", h("i.dots"), "Waiting for " + ((player(st.host) || {}).nick || "the host") + " to start")])];
    },
    spin: function (anim) { var p = player(st.turn.player); return [h("h2.turnline", "Who's next?"), wheel(p), h("p.wait", "Keep your eyes on the pointer")]; },
    choose: function (anim, fresh) {
      var p = player(st.turn.player), mine = p && p.id === st.you; if (fresh) { if (mine) { TOD.play("turn"); buzz([60, 60, 60]); } else TOD.play("pick"); say(mine ? "It's your turn. Truth or dare?" : (p ? p.nick : "Someone") + "'s turn"); }
      var pickIt = function (k) { return btn([h("small", k === "truth" ? "Answer honestly" : "Do it now"), h("strong", k === "truth" ? "Truth" : "Dare")], function () { return ask("choose", { turn: st.turn.no, kind: k }); }, "pickcard." + k); };
      return [h("div.chosen" + (anim ? ".pop" : ""), p && av(p.avatar), h("h2", mine ? "It's your turn" : (p ? p.nick : "They") + "'s turn")), mine ? h("div.picks", pickIt("truth"), pickIt("dare")) : h("p.wait", h("i.dots"), p && !p.on ? "Waiting for " + p.nick + " to reconnect" : "Truth or dare? Waiting for " + (p ? p.nick : "them") + " to choose"), hostRow()];
    },
    card: function (anim, fresh) {
      var t = st.turn, p = player(t.player), mine = t.player === st.you, left = p ? p.hearts : 0, used = st.skips - left; if (fresh) say((t.kind === "truth" ? "Truth: " : "Dare: ") + t.text);
      return [h("p.turnline", p && av(p.avatar), h("span", mine ? "Your " + t.kind : (p ? p.nick : "They") + "'s " + t.kind)), cardFace(t.kind, t.text, { flip: anim, custom: t.custom }),
        mine ? h("div.acts.solo", h("p.wait", h("i.dots"), "Another player presses Done"), AG() ? [btn("Skip", function () { return ask("skip", { turn: t.no, confirm: true }); }, "soft"), h("p.used", "SKIPS ARE FREE HERE")] : [btn(left ? "Skip" : "No skips left", function () { skipAsk(t.no, left); }, "soft", { disabled: !left }), h("p.used" + (left < 2 ? ".low" : ""), used + "/" + st.skips + " SKIPS USED" + (left === 1 ? ". This is your last one." : left ? "" : ". Can't do this one? Ask the host to change the card."))]) : h("div.acts.solo", btn("Done", function () { return ask("done", { turn: t.no }); }, "main", { "aria-label": "Done, " + (p ? p.nick : "they") + " did it" }), AG() && btn("Skip this card", function () { return ask("skip", { turn: t.no, confirm: true }); }, "soft"), h("p.used", p && !p.on ? p.nick + " is reconnecting" : "Press Done when " + (p ? p.nick : "they") + (t.kind === "truth" ? " has answered" : " has done it"))), hostRow(true)];
    },
    result: function () {
      var t = st.turn, p = player(t.player), w = { done: ["ok", "Done"], skip: ["no", "Skipped"], pass: ["no", "Passed"], away: ["no", "Away"], left: ["no", "Left"] }[t.result]; return [h("p.turnline", p && av(p.avatar), h("span", (p ? p.nick : "They") + (t.result === "done" ? " did it" : t.result === "skip" ? " skipped" : t.result === "left" ? " left" : " moved on"))), t.text ? cardFace(t.kind, t.text, { custom: t.custom, stamp: w }) : h("p.wait", "On to the next spin"), h("p.wait", "Next spin coming up")];
    },
    wait: function () { if (st.players.length > 1 && !allOk()) return [h("div.lobby", h("h2", "One more yes"), agreeBox(), h("p.wait", h("i.dots"), "The game starts again when you've both agreed"), isHost() && btn("End the game", function () { return ask("end"); }, "plain"))]; return [h("div.lobby", h("h2", "Waiting for another player"), h("p", "The game carries on as soon as two people are connected. Hearts and cards are saved."), btn([ic("copy"), "Copy invitation link"], function () { return copyText(link(), "Invitation link copied"); }, "soft"), isHost() && btn("End the game", function () { return ask("end"); }, "plain"))]; },
    ended: function () {
      var g = st.game || { no: 0, truths: 0, dares: 0, skipped: 0 }, list = st.players.slice().sort(function (a, b) { return b.done - a.done || b.hearts - a.hearts; }), top = list[0];
      return [h("div.lobby.over", h("h2", "That's the game"), top && top.done > 0 && h("div.chosen.pop", av(top.avatar), h("p", h("b", top.nick), " was the bravest")), h("p.facts", h("span.tag", many(g.truths, "truth")), h("span.tag", many(g.dares, "dare")), h("span.tag", many(g.skipped, "skip"))), h("ul.board", list.map(function (p) { return h("li", av(p.avatar), h("b", p.nick), h("span", many(p.truths, "truth") + ", " + many(p.dares, "dare")), hearts(p, st.skips)); })), isHost() ? btn("Play again", function () { return ask("lobby"); }, "main") : h("p.wait", h("i.dots"), "Waiting for the host to start another"), btn("Leave", leaveAsk, "plain"))];
    }
  };
  function hostRow(card) { return h("div.hostrow", isHost() && btn("Pass this turn", function () { return ask("pass", { turn: st.turn.no }); }, "tinybtn"), isHost() && card && btn("Change the card", function () { return ask("swap", { turn: st.turn.no }); }, "tinybtn"), card && btn([ic("flag"), "Report"], reportSheet, "tinybtn")); }

  /* --- the wheel: every phone gets the same winner and the same time left, so they all stop together --- */
  function wheel(win) {
    var list = st.players.filter(function (p) { return p.on || p.id === win.id; }), n = list.length, rep = n < 4 ? Math.ceil(6 / n) : n < 6 ? 2 : 1, all = []; for (var i = 0; i < rep; i++) all = all.concat(list); var N = all.length, a = 360 / N, no = st.turn.no;
    var rad = function (d, r) { var x = (d - 90) * Math.PI / 180; return [100 + r * Math.cos(x), 100 + r * Math.sin(x)]; }, f = function (v) { return v.map(function (q) { return q.toFixed(2); }).join(" "); };
    var col = ["#7a4fd6", "#c23a78", "#4b3a8f", "#a3294c", "#5f3fb0", "#8d2f6b"], s = ""; all.forEach(function (p, i) { s += '<path d="M100 100L' + f(rad(i * a - a / 2, 96)) + "A96 96 0 0 1 " + f(rad(i * a + a / 2, 96)) + 'Z" fill="' + col[(i % n) % 6] + '" stroke="#131117" stroke-width="1.500"/>'; });
    var disc = h("div.disc", { svg: '<svg viewBox="0 0 200 200" aria-hidden="true">' + s + '<circle cx="100" cy="100" r="96" fill="none" stroke="#f3dbe6" stroke-opacity=".5" stroke-width="2"/></svg>' });
    all.forEach(function (p, i) { var q = rad(i * a, 66), k = av(p.avatar); k.className = "face onw" + (N > 8 ? " sm" : ""); k.style.cssText = "left:" + q[0] / 2 + "%;top:" + q[1] / 2 + "%;transform:translate(-50%,-50%) rotate(" + i * a + "deg)"; disc.append(k); });
    var w = h("div.wheel", { role: "img", "aria-label": "Spinning the wheel" }, disc, h("span.hub", { svg: ICON.heart }), h("span.ptr")), slot = all.indexOf(win) + n * (no % rep), off = (((no * 37) % 100) / 100 - 0.5) * a * 0.6, end = 360 * 6 - slot * a + off, left = Math.max(0, st.turn.wait - 500), full = st.spin - 500;
    if (still.matches || !disc.animate) { disc.style.transform = "rotate(" + end + "deg)"; return w; }
    var an = disc.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(" + end + "deg)" }], { duration: full, easing: "cubic-bezier(.12,.62,.12,1)", fill: "forwards" }); an.currentTime = Math.max(0, full - left);
    var seen = -1; (function tick() { if (!w.isConnected && seen !== -1) return; var m = new DOMMatrixReadOnly(getComputedStyle(disc).transform), d = Math.atan2(m.b, m.a) * 180 / Math.PI, k = Math.floor(((d + 360 + a / 2) % 360) / a); if (seen !== -1 && k !== seen) TOD.play("tick"); seen = k; if (an.playState === "running") requestAnimationFrame(tick); else w.classList.add("landed"); })();
    return w;
  }

  /* ---------------------------------------------------------------- sheets */
  function openSheet(title, build, live) {
    closeSheet(); var d = h("dialog.sheet", { "aria-label": title }), body = h("div.sbody"); d.append(h("header", h("h2", title), h("button.round", { type: "button", "aria-label": "Close", svg: ICON.x, onclick: closeSheet })), body);
    function fill() { var y = body.scrollTop; body.replaceChildren.apply(body, [build()].flat(9).filter(Boolean)); body.scrollTop = y; } fill(); if (live) d.live = fill; d.fill = fill; d.addEventListener("click", function (e) { if (e.target === d) closeSheet(); }); d.addEventListener("close", function () { if (TOASTS.parentNode === d) document.body.append(TOASTS); d.remove(); if (sheet === d) sheet = null; });
    document.body.append(d); sheet = d; d.showModal(); return d;
  }
  function closeSheet() { if (sheet) { var d = sheet; sheet = null; d.close(); } }
  function confirmSheet(title, words, yes, run, no) { openSheet(title, function () { return [words && [].concat(words).map(function (w) { return typeof w === "string" ? h("p", w) : w; }), h("div.stack", btn(yes, async function () { await run(); closeSheet(); }, "main"), btn(no || "Cancel", closeSheet, "plain"))]; }); }
  function message(title, words) { openSheet(title, function () { return [h("p", words), h("div.stack", btn("OK", closeSheet, "main"))]; }); }
  function skipAsk(turn, left) { confirmSheet("Use a skip?", [h("p.skipview", hearts({ hearts: left }, st.skips), h("span", "→"), hearts({ hearts: left - 1 }, st.skips)), left === 1 ? "This is your last skip. After this one you'll have none until the next game." : "This costs one heart. You'll have " + (left - 1) + " left, and they don't come back until a new game."], "Skip this card", function () { return ask("skip", { turn: turn, confirm: true }); }, "Keep my heart"); }
  function leaveAsk() { confirmSheet("Leave the room?", isHost() && st.players.length > 1 ? "You're the host. Someone else will take over." : inGame() ? "The others can keep playing without you." : null, "Leave", async function () { try { await ask("leave"); } catch (e) { if (e.said !== true && sock.connected) throw e; } forget(); go(BASE, true); }, "Stay"); }
  function reportSheet() { var why = h("textarea", { maxlength: 200, rows: 3, id: "why", placeholder: "Optional" }); openSheet("Report this card", function () { return [h("p", "It goes to the people who run the site. They see the card and your note, not your name."), h("label", { for: "why" }, "What's wrong with it?"), why, h("div.stack", btn("Send report", async function () { await ask("report", { reason: why.value }); closeSheet(); toast("Reported. Thank you."); }, "main"), btn("Cancel", closeSheet, "plain"))]; }); }
  function playerSheet(id) {
    var p = player(id); if (!p) return; openSheet(p.nick, function () { var q = player(id); if (!q) return [h("p", "They've left the room.")]; var mine = q.id === st.you; return [h("div.prof", av(q.avatar), h("div", hearts(q, st.skips), h("p", q.hearts + " of " + st.skips + " skips left"), h("p", many(q.truths, "truth") + " and " + many(q.dares, "dare") + " completed"), q.id === st.host && h("p", "Host"), !q.on && h("p", "Reconnecting…"))),
      h("div.stack", isHost() && !mine && q.on && btn("Make host", async function () { await ask("host", { player: id }); closeSheet(); }, "soft"), isHost() && !mine && btn("Remove from room", function () { confirmSheet("Remove " + q.nick + "?", "They'll leave straight away" + (q.on ? " and can't come back to this room." : "."), "Remove", function () { return ask("kick", { player: id }); }); }, "danger"), mine && btn("Leave the room", leaveAsk, "plain"))]; }, true);
  }
  function menu() {
    openSheet(isHost() ? "Host controls" : "Room " + st.code, function () {
      var list = [btn([ic("copy"), "Copy invitation link"], function () { return copyText(link(), "Invitation link copied"); }, "soft"), navigator.share && btn([ic("share"), "Share"], function () { return shareIt(st.name, "Join my Truth or Dare room (18+ only)", link()); }, "soft")];
      if (!isHost()) return [h("p", "Code " + st.code + ". " + (st.mine ? st.mine + " of your cards " + (st.mine === 1 ? "is" : "are") + " waiting for the host." : "")), h("div.stack", list, btn("How to play", howTo, "soft"), btn("Leave the room", leaveAsk, "plain"))];
      var set = function (k) { return function (v) { var o = {}; o[k] = v; return ask("setup", o); }; }, w = st.pending.length;
      return [h("div.stack", st.custom && btn([ic("cards"), "Custom cards" + (w ? " (" + w + " to check)" : "")], customSheet, w ? "main" : "soft"), btn([ic("cards"), "Choose which cards are in"], cardsSheet, "soft"), list),
        h("span.lab", "Vibe"), inGame() ? h("p.note", LEVELS[st.level][1] + " " + LEVELS[st.level][0] + ". End the game to change it.") : vibeRow(st.level, function (v) { set("level")(v).catch(levelNo); }),
        h("span.lab", "Kinds of cards"), moodsBox(st.categories, function (c) { set("categories")(c).catch(function (e) { toast(e.message, true); }); }),
        sw("Lock the room", "Nobody new can join.", st.locked, set("locked")), sw("Custom cards", "Let players send in their own.", st.custom, set("custom")),
        h("div.stack", inGame() && btn("End the game", function () { confirmSheet("End the game?", "Everyone will see the results.", "End the game", function () { return ask("end"); }); }, "danger"), btn("How to play", howTo, "plain"), btn("Leave the room", leaveAsk, "plain"))];
    }, true);
  }
  function cardForm(v, label, run) {
    var kind = v.kind || "truth", level = v.level || (st ? st.level : "easy"), fixed = st && !CLASSIC.includes(st.level), text = h("textarea", { id: "ctext", maxlength: 240, rows: 4, placeholder: "Write it the way you'd say it out loud" }); text.value = v.text || ""; return h("form.form", { onsubmit: function (e) { e.preventDefault(); } }, seg("Kind", [["truth", "Truth"], ["dare", "Dare"]], kind, function (k) { kind = k; }), h("label", { for: "ctext" }, "The card"), text, !fixed && h("span.lab", "Level"), !fixed && levelSeg(CLASSIC.includes(level) ? level : "easy", function (l) { level = l; }), h("p.tiny", "Adults only, and something people can say yes to. No contact, nudity, private pictures, links or phone numbers."), btn(label, function () { return run({ kind: kind, level: level, text: text.value }); }, "main"));
  }
  function addCard() { openSheet("Add a card", function () { return [h("p", isHost() ? "It goes straight into this room's pile." : "The host checks it before it goes into the pile."), cardForm({}, isHost() ? "Add to the pile" : "Send to the host", async function (c) { await ask("submit", c); closeSheet(); toast(isHost() ? "Added" : "Sent to the host"); })]; }); }
  var kindTag = function (c) { return h("span.tag." + c.kind, c.kind === "truth" ? "Truth" : "Dare"); }, lvTag = function (c) { return h("span.tag." + c.level, LEVELS[c.level][1] + " " + LEVELS[c.level][0]); };
  function customSheet() {
    openSheet("Custom cards", function () {
      if (!isHost()) return [h("p", "Only the host can see these.")]; return [h("h3", "Waiting for you"), st.pending.length ? st.pending.map(function (c) { return h("div.item", h("p", c.text), h("small", kindTag(c), lvTag(c), " from " + c.by), h("div.two", btn("Approve", function () { return ask("review", { id: c.id, ok: true }); }, "mini2"), btn("Edit", function () { openSheet("Edit and approve", function () { return [editText(c.text, "Save and approve", async function (t) { await ask("review", { id: c.id, ok: true, text: t }); customSheet(); })]; }); }, "mini2"), btn("Reject", function () { return ask("review", { id: c.id, ok: false }); }, "mini2"))); }) : h("p.note", "Nothing to check right now."),
        h("h3", "Packs in this room"), st.packs.map(function (p) { return h("div.item.flat", sw(p.name, p.size + " cards", p.on, function (v) { return ask("packSet", { code: p.code, on: v }); }), btn("Remove", function () { return ask("packSet", { code: p.code, remove: true }); }, "mini2")); }), btn([ic("plus"), "Add a pack"], packAddSheet, "soft"),
        h("h3", "Added cards"), st.customs.filter(function (c) { return !c.pack; }).map(function (c) { return h("div.item", sw(c.text, (c.kind === "truth" ? "Truth" : "Dare") + " · " + LEVELS[c.level][0] + " · from " + c.by, c.on, function (v) { return ask("toggle", { id: c.id, on: v }); }), h("div.two", btn("Edit", function () { openSheet("Edit card", function () { return [editText(c.text, "Save", async function (t) { await ask("edit", { id: c.id, text: t }); customSheet(); })]; }); }, "mini2"), btn("Remove", function () { return ask("edit", { id: c.id, remove: true }); }, "mini2"))); }), btn([ic("plus"), "Write a card"], addCard, "soft")];
    }, true);
  }
  function editText(v, label, run) { var t = h("textarea", { rows: 4, maxlength: 240, "aria-label": "Card text" }); t.value = v; return h("div.form", t, btn(label, function () { return run(t.value); }, "main")); }
  function packAddSheet() {
    var c = h("input.code", { type: "text", maxlength: 8, autocomplete: "off", spellcheck: "false", placeholder: "PACKCODE", "aria-label": "Pack code" }), mine = h("div"), add = async function (k) { var r = await ask("packAdd", { code: k }); toast(r.name + " added"); customSheet(); };
    ask("packs", { owner: me() }).then(function (r) { if (r.packs.length) mine.append(h("h3", "Your packs"), h("div.stack", r.packs.map(function (p) { return btn(p.name + " (" + p.cards.length + ")", function () { return add(p.code); }, "soft"); }))); }).catch(function () { /* the code box still works */ });
    openSheet("Add a pack", function () { return [h("p", "Type the code a friend gave you, or use one of your own."), c, btn("Add this pack", function () { return add(c.value); }, "main"), mine]; });
  }
  async function cardsSheet() {
    var all = (await ask("cards")).cards, kind = "truth", q = "", list = h("div"), search = h("input", { type: "search", placeholder: "Search the cards", "aria-label": "Search the cards", oninput: function () { q = search.value.toLowerCase(); fill(); } }), count = h("p.note");
    function fill() { var show = all.filter(function (c) { return c.kind === kind && c.text.toLowerCase().includes(q); }); count.textContent = all.filter(function (c) { return c.kind === kind && c.on; }).length + " of " + all.filter(function (c) { return c.kind === kind; }).length + " " + kind + " cards are in"; list.replaceChildren.apply(list, show.map(function (c) { return sw(c.text, MOODS[c.category], c.on, async function (v) { await ask("toggle", { id: c.id, on: v }); c.on = v; fill(); }); })); }
    fill(); openSheet("Cards in this room", function () { return [h("p", "Only you can see this list. Switch off anything that isn't right for your group."), seg("Kind", [["truth", "Truths"], ["dare", "Dares"]], kind, function (k) { kind = k; fill(); }), search, count, list]; });
  }

  /* ---------------------------------------------------------------- my packs */
  function adult(then) { if (gateOk) return then(); gate(function () { gateOk = true; then(); }); }
  function packsPage() {
    adult(async function () {
      document.title = "My custom games"; page("wait", topBar("My custom games"), h("p.boot", "Getting your packs…")); var r; try { r = await ask("packs", { owner: me() }, true); } catch (e) { toast(e.message, true); return go(BASE); } if (location.pathname !== BASE + "/packs") return;
      page("packs", topBar("My custom games"), h("div.panel", h("h1", "Make it about your group"), h("p", "Answer a few questions and get cards to edit, or write every one yourself. Your packs are saved to this browser, and you can use them in any room."), h("div.stack", btn("Draft cards for my group", makerPage, "main"), btn([ic("plus"), "Write my own"], function () { packEdit({ name: "", cards: [] }); }, "soft")), r.packs.length > 0 && h("h3.mt", "Your packs"), r.packs.map(function (p) { return h("div.item", h("b", p.name), h("small", p.cards.length + " cards · code " + p.code + (p.on ? "" : " · switched off by the site")), h("div.two", p.on && btn("Play", function () { var k = p.cards.map(function (c) { return c.kind; }); if (!k.includes("truth") || !k.includes("dare")) throw new Error("This pack needs at least one question and one dare."); bring = { code: p.code, name: p.name }; store.set("vibe", "custom"); go(BASE + "/create"); }, "mini2.go"), btn("Edit", function () { packEdit(p); }, "mini2"), btn("Share", function () { return sharePack(p); }, "mini2"), btn("Delete", function () { confirmSheet("Delete " + p.name + "?", "This can't be undone. Rooms already using it keep their copy.", "Delete", async function () { await ask("packDelete", { code: p.code, owner: me() }); packsPage(); }); }, "mini2"))); }), !r.packs.length && h("p.note.mt", "You haven't made one yet.")));
    });
  }
  function makerPage() { // runs here, nothing is sent until the pack is saved
    var f = [["place", "A place you all know", "the college canteen"], ["hobby", "Something you all do", "five-a-side football"], ["joke", "An inside joke or phrase", "five more minutes"], ["name", "A friend who is playing", "Rohan"]], box = {};
    page("packs", h("header.top", h("button.round", { type: "button", "aria-label": "Back", svg: ICON.back, onclick: packsPage }), h("b", "Draft cards"), soundBtn()), h("div.panel", h("h1", "Tell us about your group"), h("p", "Fill in as many as you like. You can edit or remove every card before you save."), h("form.form", { onsubmit: function (e) { e.preventDefault(); var w = {}; f.forEach(function (x) { w[x[0]] = box[x[0]].value; }); var c = VIBES.make(w); if (!c.length) return toast("Fill in at least one.", true); packEdit({ name: "Our game", cards: c, fresh: true }); } }, f.map(function (x) { box[x[0]] = h("input", { type: "text", id: "mk-" + x[0], maxlength: 40, autocomplete: "off", placeholder: x[2] }); return [h("label", { for: "mk-" + x[0] }, x[1]), box[x[0]]]; }), h("button.btn.main", { type: "submit" }, "Draft the cards")), h("p.tiny", "Only use people who are playing and happy to be in it. No full names.")));
  }
  function sharePack(p) { var u = location.origin + BASE + "/pack/" + p.code; return navigator.share ? shareIt(p.name, "A Truth or Dare card pack (18+ only)", u) : copyText(u, "Pack link copied"); }
  function packEdit(p) {
    var cards = p.cards.slice(), name = h("input", { type: "text", id: "pname", maxlength: 40, autocomplete: "off", value: p.name, placeholder: "Our inside jokes" }), list = h("div"), count = h("span.lab"), dirty = !!p.fresh;
    function fill() { count.textContent = "Cards (" + cards.length + " of 60)"; list.replaceChildren.apply(list, cards.length ? cards.map(function (c, i) { return h("div.item", h("p", c.text), h("small", kindTag(c), lvTag(c)), h("div.two", btn("Edit", function () { form(c, i); }, "mini2"), btn("Remove", function () { cards.splice(i, 1); dirty = true; fill(); }, "mini2"))); }) : [h("p.note", "Add your first card.")]); }
    function form(c, i) { openSheet(i == null ? "New card" : "Edit card", function () { return [cardForm(c, i == null ? "Add card" : "Save card", function (v) { v.text = v.text.trim(); if (v.text.length < 8) throw new Error("Write at least a few words."); i == null ? cards.push(v) : cards[i] = v; dirty = true; closeSheet(); fill(); })]; }); }
    fill(); var m = page("packs", h("header.top", h("button.round", { type: "button", "aria-label": "Back", svg: ICON.back, onclick: function () { dirty ? confirmSheet("Leave without saving?", "Your changes to this pack will be lost.", "Leave", packsPage, "Keep editing") : packsPage(); } }), h("b", p.code ? "Edit pack" : "New pack"), soundBtn()), h("div.panel", h("label", { for: "pname" }, "Pack name"), name, count, list, btn([ic("plus"), "Add a card"], function () { if (cards.length >= 60) throw new Error("A pack has up to 60 cards."); form({}); }, "soft"), btn("Save pack", async function () { await ask("packSave", { owner: me(), code: p.code, name: name.value, cards: cards, consent: true }); toast("Pack saved"); packsPage(); }, "main")));
    return m;
  }
  function packPage(c) {
    adult(async function () {
      var r; page("wait", topBar("Card pack"), h("p.boot", "Opening the pack…")); try { r = (await ask("packGet", { code: c, consent: true }, true)).pack; } catch (e) { return page("packs", topBar("Card pack"), h("div.panel", h("h1", "Pack not found"), h("p", e.message))); } document.title = r.name;
      page("packs", topBar("Card pack"), h("div.panel", h("h1", r.name), h("p", r.cards.length + " cards. In a room you host, open Host controls, Custom cards, Add a pack, and type the code " + r.code + "."), btn([ic("copy"), "Copy the code"], function () { return copyText(r.code, "Code copied"); }, "soft"), btn("Save to my packs", async function () { await ask("packSave", { owner: me(), name: r.name, cards: r.cards, consent: true }); toast("Saved to your packs"); go(BASE + "/packs"); }, "main"), r.cards.map(function (x) { return h("div.item", h("p", x.text), h("small", kindTag(x), lvTag(x))); })));
    });
  }
  route();
})();
