// Robo, the portal assistant: a floating robot on every page that answers from the signed-in person's own
// portal data (Backend/routes/assistant.js). Add to a page with: <script src="assistant.js" defer></script>
// (after config.js). It loads assistant.css itself.
(function () {
  if (window.__gehuBot) return;
  window.__gehuBot = true;
  var doc = document;
  var API = function () { return window.API_BASE || ""; };
  var KEY = "gehuBotLog";
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var page = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  var role = localStorage.getItem("role") || "";
  var token = function () { return localStorage.getItem("token"); };
  var DASH = { student: "student-dashboard.html", faculty: "faculty-dashboard.html", admin: "admin-dashboard.html" };

  var css = doc.createElement("link");
  css.rel = "stylesheet";
  css.href = (doc.currentScript && doc.currentScript.src ? doc.currentScript.src.replace(/assistant\.js(\?.*)?$/, "") : "") + "assistant.css";
  doc.head.appendChild(css);

  var w = doc.createElement("div");
  w.className = "gb-wrap";
  w.innerHTML =
    '<section class="gb-panel" role="dialog" aria-modal="false" aria-labelledby="gbTitle">' +
      '<div class="gb-top"><span class="gb-dot" aria-hidden="true"></span><div><b id="gbTitle">Robo</b><small>Portal assistant · student-built, not official</small></div>' +
      '<button class="gb-x" type="button" aria-label="Close the assistant">×</button></div>' +
      '<div class="gb-log" aria-live="polite"></div>' +
      '<div class="gb-chips" aria-label="Suggested questions"></div>' +
      '<form class="gb-form"><input type="text" maxlength="500" autocomplete="off" placeholder="Ask me anything about the portal…" aria-label="Your question"><button type="submit">Send</button></form>' +
      '<p class="gb-note"></p>' +
    "</section>" +
    '<span class="gb-hint" aria-hidden="true">Hi! Need help? 👋</span>' +
    '<button class="gb-bot" type="button" aria-label="Open Robo, the portal assistant" aria-expanded="false">' +
      '<span class="gb-shadow"></span><span class="gb-float">' +
        '<span class="gb-ant"><i></i></span>' +
        '<span class="gb-rig"><span class="gb-ear l"></span><span class="gb-ear r"></span>' +
          '<span class="gb-head"><span class="gb-face"><span class="gb-eyes"><i class="gb-eye"></i><i class="gb-eye"></i></span><span class="gb-mouth"></span></span></span>' +
        "</span>" +
      "</span>" +
    "</button>";
  var $ = function (s) { return w.querySelector(s); };
  var bot = $(".gb-bot"), log = $(".gb-log"), form = $(".gb-form"), input = $(".gb-form input"), send = $(".gb-form button"), chips = $(".gb-chips"), note = $(".gb-note");

  function mount() {
    doc.body.appendChild(w);
    lift();
    restore();
    if (!sessionStorage.getItem("gehuBotHi")) setTimeout(function () { mood("happy", 1400); w.classList.add("hint"); setTimeout(function () { w.classList.remove("hint"); }, 5200); sessionStorage.setItem("gehuBotHi", "1"); }, 1600);
    loop();
    blinkLater();
    openFromHash();
  }
  // sit above a bar fixed to the bottom of the page (the phone quick bar pads the body)
  function lift() {
    var pb = parseFloat(getComputedStyle(doc.body).paddingBottom) || 0;
    w.style.setProperty("--gb-lift", (pb > 30 && pb < 120 ? pb : 0) + "px");
  }
  addEventListener("resize", lift);

  /* ---------- the robot's movement ---------- */
  var tx = 0, ty = 0, cx = 0, cy = 0, lastMove = 0, idleT = 0;
  function aim(px, py) {
    var r = bot.getBoundingClientRect(), mx = r.left + r.width / 2, my = r.top + r.height * 0.45;
    tx = Math.max(-1, Math.min(1, (px - mx) / Math.max(240, innerWidth * 0.45)));
    ty = Math.max(-1, Math.min(1, (py - my) / Math.max(200, innerHeight * 0.45)));
  }
  addEventListener("pointermove", function (e) { lastMove = Date.now(); if (!w.classList.contains("open")) aim(e.clientX, e.clientY); }, { passive: true });
  addEventListener("pointerdown", function (e) { lastMove = Date.now(); aim(e.clientX, e.clientY); }, { passive: true });
  function loop() {
    var now = Date.now();
    if (w.classList.contains("open")) { tx = -0.55; ty = -0.5; }
    else if (now - lastMove > 4000 && now > idleT) { // nobody is moving: glance around now and then
      idleT = now + 1800 + Math.random() * 2600;
      tx = Math.random() < 0.3 ? 0 : (Math.random() * 2 - 1) * 0.8;
      ty = (Math.random() * 2 - 1) * 0.5;
    }
    var k = reduce ? 1 : 0.1;
    cx += (tx - cx) * k; cy += (ty - cy) * k;
    w.style.setProperty("--lx", cx.toFixed(3));
    w.style.setProperty("--ly", cy.toFixed(3));
    if (!reduce || Math.abs(tx - cx) + Math.abs(ty - cy) > 0.001) requestAnimationFrame(loop);
    else setTimeout(loop, 250);
  }
  function blinkLater() {
    setTimeout(function () {
      if (!reduce) { w.classList.add("blink"); setTimeout(function () { w.classList.remove("blink"); }, 130); }
      if (Math.random() < 0.25) setTimeout(function () { w.classList.add("blink"); setTimeout(function () { w.classList.remove("blink"); }, 120); }, 260);
      blinkLater();
    }, 2200 + Math.random() * 3800);
  }
  var moodT;
  function mood(m, ms) {
    ["happy", "think", "talk"].forEach(function (c) { w.classList.toggle(c, c === m); });
    clearTimeout(moodT);
    if (ms) moodT = setTimeout(function () { w.classList.remove(m); }, ms);
  }
  bot.addEventListener("mouseenter", function () { if (!w.classList.contains("think")) mood("happy", 900); });

  /* ---------- chat ---------- */
  var history = [];
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(history.slice(-20))); } catch (e) {} }
  function restore() {
    try { history = JSON.parse(sessionStorage.getItem(KEY) || "[]") || []; } catch (e) { history = []; }
    if (history.length) history.forEach(function (h) { bubble(h.role === "user" ? "me" : "bot", h.text, h.actions, h.source); });
    else bubble("bot", greeting());
    suggest();
  }
  function greeting() {
    var n = (localStorage.getItem("displayName") || "").split(" ")[0];
    if (!token()) return "Hi! I'm Robo 🤖 I can help you sign in, find admissions info, and tell you about holidays and exam dates. Sign in and I can answer about your own attendance, classes and results too.";
    return "Hi" + (n ? " " + n : "") + "! I'm Robo 🤖 Ask me about " + (role === "student" ? "your attendance, today's classes, holidays, exams, results or fees." : "your classes, the calendar, notices, or how to do something here.");
  }
  function suggest() {
    var list = !token() ? ["How do I sign in?", "Next holiday", "Exam dates", "Admissions"]
      : role === "student" ? ["My attendance", "Next class", "Next holiday", "My CGPA", "Fees due", "Pending assignments"]
      : role === "faculty" ? ["My classes today", "Next holiday", "Exam dates", "Latest notices"]
      : ["Next holiday", "Exam dates", "Latest notices", "How do I publish results?"];
    chips.innerHTML = "";
    list.forEach(function (q) {
      var b = doc.createElement("button"); b.type = "button"; b.textContent = q;
      b.onclick = function () { ask(q); };
      chips.appendChild(b);
    });
  }
  function bubble(who, text, actions, source) {
    var d = doc.createElement("div");
    d.className = "gb-msg " + who;
    d.textContent = text;
    if (who === "bot" && source === "ai") { var s = doc.createElement("span"); s.className = "gb-src"; s.textContent = "Answered by Claude (AI), may be imperfect"; d.appendChild(s); }
    if (actions && actions.length) {
      var a = doc.createElement("div"); a.className = "gb-acts";
      actions.forEach(function (x) {
        var b = doc.createElement("button"); b.type = "button"; b.textContent = x.label;
        b.onclick = function () { open_(x); };
        a.appendChild(b);
      });
      d.appendChild(a);
    }
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
    return d;
  }
  // open a dashboard section (or a page) the answer pointed to
  function open_(x) {
    if (x.href) { if (/^[a-z0-9-]+\.html$/.test(x.href)) location.href = x.href; return; }
    if (!x.go || !/^[a-z]+$/.test(x.go)) return;
    var here = DASH[role] === page;
    if (here && role === "student" && typeof window.showSection === "function") { window.showSection(x.go); close(); return; }
    if (here && (role === "faculty" || role === "admin") && typeof window.go === "function") { window.go(x.go); close(); return; }
    if (DASH[role]) location.href = DASH[role] + "#" + x.go;
  }
  function openFromHash() {
    var id = location.hash.slice(1);
    if (!id || !/^[a-z]+$/.test(id) || DASH[role] !== page || role === "admin") return; // the admin page reads the hash itself
    setTimeout(function () {
      var el = doc.getElementById(id);
      if (!el) return;
      if (role === "student" && typeof window.showSection === "function" && el.classList.contains("section")) window.showSection(id);
      if (role === "faculty" && typeof window.go === "function" && el.classList.contains("sec")) window.go(id);
    }, 600);
  }

  var busy = false;
  function ask(q) {
    q = String(q || "").trim();
    if (!q || busy) return;
    if (!API()) { bubble("bot", "I can't reach the portal server from this page."); return; }
    busy = true; send.disabled = true;
    bubble("me", q);
    var past = history.slice(-8).map(function (h) { return { role: h.role, text: h.text }; });
    history.push({ role: "user", text: q }); save();
    var typing = doc.createElement("div"); typing.className = "gb-typing"; typing.innerHTML = "<i></i><i></i><i></i>";
    log.appendChild(typing); log.scrollTop = log.scrollHeight;
    mood("think");
    var h = { "Content-Type": "application/json" };
    if (token()) h.Authorization = "Bearer " + token();
    fetch(API() + "/assistant/ask", { method: "POST", headers: h, body: JSON.stringify({ message: q, history: past, page: page }) })
      .then(function (r) { return r.json().catch(function () { return { success: false, message: "The server sent an unexpected reply." }; }); })
      .then(function (d) {
        typing.remove();
        var text = d.success ? d.reply : (d.message || "Something went wrong. Please try again.");
        bubble("bot", text, d.actions, d.source);
        history.push({ role: "assistant", text: text, actions: d.actions || [], source: d.source }); save();
        if (d.ai) note.textContent = "Questions I don't know go to Claude, an AI by Anthropic, together with your own portal details needed to answer. Don't type passwords here.";
        mood("talk", Math.min(3200, 500 + text.length * 18));
      })
      .catch(function () {
        typing.remove();
        bubble("bot", "I can't reach the portal server right now. Check your internet connection, or try again in a minute (the server may be waking up).");
        mood(null);
      })
      .then(function () { busy = false; send.disabled = false; });
  }
  form.addEventListener("submit", function (e) { e.preventDefault(); var q = input.value; input.value = ""; ask(q); });

  function open() {
    w.classList.add("open"); w.classList.remove("hint");
    bot.setAttribute("aria-expanded", "true"); bot.setAttribute("aria-label", "Close Robo, the portal assistant");
    mood("happy", 900);
    setTimeout(function () { input.focus(); log.scrollTop = log.scrollHeight; }, 60);
  }
  function close() {
    w.classList.remove("open");
    bot.setAttribute("aria-expanded", "false"); bot.setAttribute("aria-label", "Open Robo, the portal assistant");
  }
  bot.addEventListener("click", function () { w.classList.contains("open") ? (close(), bot.focus()) : open(); });
  $(".gb-x").addEventListener("click", function () { close(); bot.focus(); });
  doc.addEventListener("keydown", function (e) { if (e.key === "Escape" && w.classList.contains("open")) { close(); bot.focus(); } });
  // a different account signed in or out in another tab: start over
  addEventListener("storage", function (e) {
    if (e.key === "token" || e.key === "role") { role = localStorage.getItem("role") || ""; history = []; save(); log.innerHTML = ""; bubble("bot", greeting()); suggest(); }
  });
  // someone else signed in (or out) since this tab last chatted: forget what was said, so the next
  // person on a shared computer doesn't see it
  var who = token() ? role + ":" + (localStorage.getItem("username") || "") : "";
  var prev = sessionStorage.getItem("gehuBotWho");
  if (prev !== null && prev !== who) sessionStorage.removeItem(KEY);
  sessionStorage.setItem("gehuBotWho", who);

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", mount); else mount();
})();
