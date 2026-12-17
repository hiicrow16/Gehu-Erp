/* status.html: checks the portal every 30 seconds and shows only what it measured.
   Seasonal lights and snow (1 Dec – 6 Jan) can be turned off and respect reduced motion. */
(function () {
  "use strict";
  var API = window.API_BASE, $ = function (id) { return document.getElementById(id); };
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var store = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };

  /* ---------- look ---------- */
  // the button cycles Auto (light 6 am to 6 pm, dark otherwise) -> Light -> Dark; the change grows from the button
  var choice = store.get("status-theme"); if (choice !== "light" && choice !== "dark") choice = "auto";
  var NAMES = { auto: "Auto (light by day, dark from 6 pm)", light: "Light", dark: "Dark" }, NEXT = { auto: "light", light: "dark", dark: "auto" };
  var shown = function (c) { return c === "auto" ? (window.dayNight && !window.dayNight.isDay() ? "dark" : "light") : c; };
  function syncTheme() {
    document.documentElement.dataset.theme = shown(choice);
    $("themeAuto").hidden = choice !== "auto";
    $("themeBtn").title = "Look: " + NAMES[choice] + ". Press for " + NAMES[NEXT[choice]].split(" (")[0] + ".";
    $("themeLabel").textContent = "Look: " + NAMES[choice] + ". Switch to " + NAMES[NEXT[choice]].split(" (")[0] + ".";
  }
  function change(next, e) {
    var go = function () { choice = next; store.set("status-theme", next); syncTheme(); };
    if (shown(next) === document.documentElement.dataset.theme || !window.themeReveal) go(); else window.themeReveal(go, e);
  }
  $("themeBtn").addEventListener("click", function (e) { change(NEXT[choice], e); });
  if (window.dayNight) window.dayNight.watch(function () { if (choice === "auto" && window.themeReveal) window.themeReveal(syncTheme); else syncTheme(); });
  syncTheme();

  /* ---------- seasonal lights and snow ---------- */
  var now = new Date(), season = now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() <= 6);
  var fxOn = season && store.get("status-fx") !== "off", flakes = [], raf = 0, cv = $("snow"), cx = cv.getContext && cv.getContext("2d");
  function lights() {
    var el = $("lights"), w = el.clientWidth || innerWidth, gap = w < 620 ? 44 : 58, n = Math.ceil(w / gap) + 1, C = ["#FF4D4D", "#FFC53D", "#4ADE80", "#F8FAFC", "#38BDF8"], d = "M0 8";
    for (var i = 0; i < n; i++) d += " Q" + (i * gap + gap / 2) + " " + (i % 2 ? 4 : 22) + " " + ((i + 1) * gap) + " 8";
    var html = '<svg viewBox="0 0 ' + w + ' 30" preserveAspectRatio="none"><path d="' + d + '" fill="none" stroke="#2F3A2C" stroke-width="2"/></svg>';
    for (var j = 0; j < n; j++) { var x = j * gap + gap / 2; html += '<i style="left:' + x + "px;--y:" + (j % 2 ? 8 : 18) + "px;--c:" + C[j % C.length] + ";--d:" + ((j * 0.37) % 2.4).toFixed(2) + 's"></i>'; }
    el.innerHTML = html;
  }
  function sizeSnow() { var r = Math.min(2, devicePixelRatio || 1); cv.width = innerWidth * r; cv.height = innerHeight * r; cx.setTransform(r, 0, 0, r, 0, 0); }
  function snow() {
    if (!cx) return;
    sizeSnow();
    var n = innerWidth < 620 ? 28 : 60;
    flakes = []; for (var i = 0; i < n; i++) flakes.push({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, r: Math.random() * 2.2 + .8, s: Math.random() * .5 + .25, w: Math.random() * Math.PI * 2, star: Math.random() < .12 });
    var light = function () { return document.documentElement.dataset.theme === "light"; };
    var draw = function () {
      cx.clearRect(0, 0, innerWidth, innerHeight);
      cx.fillStyle = cx.strokeStyle = light() ? "rgba(100,116,139,.45)" : "rgba(255,255,255,.75)";
      flakes.forEach(function (f) {
        if (!reduce) { f.y += f.s; f.w += .01; f.x += Math.sin(f.w) * .3; if (f.y > innerHeight + 10) { f.y = -10; f.x = Math.random() * innerWidth; } }
        if (f.star) { cx.lineWidth = 1.2; cx.beginPath(); for (var a = 0; a < 3; a++) { var t = a * Math.PI / 3, k = f.r * 3.2; cx.moveTo(f.x - Math.cos(t) * k, f.y - Math.sin(t) * k); cx.lineTo(f.x + Math.cos(t) * k, f.y + Math.sin(t) * k); } cx.stroke(); }
        else { cx.beginPath(); cx.arc(f.x, f.y, f.r, 0, 7); cx.fill(); }
      });
      if (!reduce && fxOn && !document.hidden) raf = requestAnimationFrame(draw);
    };
    cancelAnimationFrame(raf); draw();
  }
  function setFx(on) {
    fxOn = on; store.set("status-fx", on ? "on" : "off");
    $("fxBtn").setAttribute("aria-pressed", String(on)); $("fxLabel").textContent = on ? "Turn off lights and snow" : "Turn on lights and snow";
    $("lights").hidden = !on; cv.hidden = !on;
    if (on) { lights(); snow(); } else { cancelAnimationFrame(raf); if (cx) cx.clearRect(0, 0, innerWidth, innerHeight); }
  }
  if (season) { $("fxBtn").hidden = false; $("fxBtn").addEventListener("click", function () { setFx(!fxOn); }); setFx(fxOn); } else { cv.hidden = true; }
  var rs; addEventListener("resize", function () { clearTimeout(rs); rs = setTimeout(function () { if (fxOn) { lights(); snow(); } }, 200); });

  /* ---------- checks ---------- */
  var hist = []; try { hist = JSON.parse(sessionStorage.getItem("status-hist") || "[]").slice(-30); } catch (e) {}
  var busy = false;
  var dur = function (s) { var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return d ? d + "d " + h + "h" : h ? h + "h " + m + "m" : m ? m + "m " + (s % 60) + "s" : s + "s"; };
  var msTxt = function (ms) { return ms < 1000 ? ms + " ms" : (ms / 1000).toFixed(1) + " s"; };
  var num = function (n) { return n == null ? "—" : Number(n).toLocaleString("en-IN"); };
  var clock = function (d) { return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" }); };

  function setState(kind, pill, title, text, up) {
    $("livePill").className = "st-live" + (kind === "ok" ? "" : " " + kind); $("liveText").textContent = pill;
    $("banner").className = "st-banner" + (kind === "ok" ? "" : " " + kind);
    $("bIcon").innerHTML = kind === "ok" ? '<path d="M5 12.500l4.500 4.500L19 7.500"/>' : kind === "down" ? '<path d="M7 7l10 10M17 7 7 17"/>' : kind === "warn" ? '<path d="M12 7v6M12 17v.1"/>' : '<path d="M12 6v6l4 2"/>';
    $("bTitle").textContent = title; $("bText").textContent = text; $("bCount").textContent = (up == null ? "–" : up) + "/4 services up";
    document.title = (kind === "ok" ? "" : kind === "wait" ? "… " : "⚠ ") + "System status · GEHU student portal";
  }
  function services(list) {
    $("svcs").innerHTML = list.map(function (s) {
      var k = s.up === null ? (s.unknown ? "unk" : "wait") : s.up ? "" : "down";
      return '<li><span class="st-dot ' + k + '" aria-hidden="true"></span><div><b>' + esc(s.name) + "</b><small>" + esc(s.note) + '</small></div><span class="st-ms">' + (s.ms != null ? msTxt(s.ms) : "") + '</span><span class="st-chip ' + k + '">' + (s.up === null ? (s.unknown ? "Unknown" : "Checking") : s.up ? "Operational" : "Down") + "</span></li>";
    }).join("");
  }
  function drawHist() {
    var max = Math.max(400, Math.max.apply(null, hist.filter(function (h) { return h.ok; }).map(function (h) { return h.ms; }).concat([0])));
    $("hist").innerHTML = hist.map(function (h) { return '<i class="' + (!h.ok ? "bad" : h.ms > 1500 ? "slow" : "") + '" style="height:' + (h.ok ? Math.max(5, h.ms / max * 100) : 100) + '%" title="' + clock(new Date(h.t)) + ": " + (h.ok ? msTxt(h.ms) : "failed") + '"></i>'; }).join("");
    var good = hist.filter(function (h) { return h.ok; });
    $("hist").setAttribute("aria-label", hist.length ? hist.length + " checks, " + good.length + " answered" + (good.length ? ", average " + msTxt(Math.round(good.reduce(function (a, h) { return a + h.ms; }, 0) / good.length)) : "") : "No checks yet");
    $("histNote").textContent = good.length ? "Average " + msTxt(Math.round(good.reduce(function (a, h) { return a + h.ms; }, 0) / good.length)) + " over " + good.length + " check" + (good.length === 1 ? "" : "s") : "";
  }
  function remember(ok, ms) { hist.push({ t: Date.now(), ok: ok, ms: ms }); hist = hist.slice(-30); try { sessionStorage.setItem("status-hist", JSON.stringify(hist)); } catch (e) {} drawHist(); }

  function check() {
    if (busy) return; busy = true;
    var btn = $("checkBtn"); btn.disabled = true; btn.classList.add("spin");
    var first = !$("svcs").children.length;
    if (first) services([{ name: "Website", note: "These pages", up: null }, { name: "API server", note: "Sign-in, dashboards and every action", up: null }, { name: "Database", note: "Where the portal's records are kept", up: null }, { name: "File storage", note: "Assignment and grievance files", up: null }]);
    var t0 = performance.now(), waking = setTimeout(function () { setState("wait", "WAKING UP…", "The server is waking up", "Free hosting puts it to sleep when nobody has visited for a while. This can take up to a minute.", null); $("when").textContent = "Waiting for the server…"; }, 4000);
    var ctl = window.AbortController ? new AbortController() : null, kill = setTimeout(function () { if (ctl) ctl.abort(); }, 75000);
    var site = fetch("index.html", { method: "HEAD", cache: "no-store" }).then(function (r) { return r.ok; }, function () { return location.protocol === "file:" ? null : false; });
    var api = fetch(API + "/status", { cache: "no-store", signal: ctl && ctl.signal }).then(function (r) { return r.json().then(function (d) { if (!r.ok || !d.success) throw new Error(d.message || "bad answer"); return d; }); });
    Promise.all([site, api.then(function (d) { return { d: d, ms: Math.round(performance.now() - t0) }; }, function (e) { return { err: e }; })]).then(function (r) {
      clearTimeout(waking); clearTimeout(kill);
      var siteUp = r[0] !== false, a = r[1], at = new Date();
      if (a.err) {
        remember(false, 0);
        services([{ name: "Website", note: "These pages", up: siteUp }, { name: "API server", note: a.err && a.err.name === "AbortError" ? "Didn't answer within 75 seconds" : "Couldn't be reached", up: false }, { name: "Database", note: "Can't be checked while the API is down", up: null, unknown: true }, { name: "File storage", note: "Can't be checked while the API is down", up: null, unknown: true }]);
        ["cUp", "cApi", "cDb", "cStu"].forEach(function (k) { $(k).textContent = "—"; $(k).className = ""; });
        $("cApi").textContent = "No answer"; $("cApi").className = "bad";
        setState("down", "API NOT RESPONDING", "The portal's API isn't responding", "Signing in and the dashboards won't work right now. This page keeps checking every 30 seconds.", siteUp ? 1 : 0);
      } else {
        var d = a.d, sv = d.services, db = sv.database || {}, fs = sv.storage || {};
        remember(true, a.ms);
        $("cUp").textContent = dur(d.uptimeSec); $("cUpNote").textContent = "Since " + new Date(d.startedAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
        $("cApi").textContent = msTxt(a.ms); $("cApi").className = a.ms > 1500 ? "slow" : "";
        $("cDb").textContent = db.up ? msTxt(db.pingMs) : "Down"; $("cDb").className = db.up ? (db.pingMs > 300 ? "slow" : "") : "bad";
        var t = d.totals || {};
        $("cStu").textContent = num(t.students); $("cStuNote").textContent = t.courses != null ? "Across " + num(t.courses) + " course" + (t.courses === 1 ? "" : "s") + (t.faculty != null ? " · " + num(t.faculty) + " teachers" : "") : "Across all courses";
        var list = [{ name: "Website", note: "These pages", up: siteUp === null ? true : siteUp }, { name: "API server", note: "Sign-in, dashboards and every action", up: true, ms: a.ms }, { name: "Database", note: db.up ? "Where the portal's records are kept" : db.note, up: !!db.up, ms: db.pingMs }, { name: "File storage", note: fs.up ? "Assignment and grievance files" : fs.note, up: !!fs.up, ms: fs.pingMs }];
        services(list);
        var up = list.filter(function (s) { return s.up; }).length;
        if (up === 4) setState("ok", "LIVE SYSTEM STATUS", "All systems operational", "The portal is online and working normally.", 4);
        else setState("warn", "PARTIAL OUTAGE", "Some services are down", list.filter(function (s) { return !s.up; }).map(function (s) { return s.name; }).join(" and ") + " " + (4 - up === 1 ? "isn't" : "aren't") + " working. Parts of the portal may fail until " + (4 - up === 1 ? "it's" : "they're") + " back.", up);
      }
      $("when").textContent = "Checked at " + clock(at) + " · checks again every 30 seconds";
    }).then(function () { busy = false; btn.disabled = false; btn.classList.remove("spin"); });
  }
  $("checkBtn").addEventListener("click", check);
  drawHist(); check();
  setInterval(function () { if (!document.hidden) check(); }, 30000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) { check(); if (fxOn && !reduce) snow(); } });
})();
