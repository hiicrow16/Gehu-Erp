// Hiicrow Fitness: GPS recording, activity pages, the route planner. Maps: Leaflet + OpenStreetMap.
// Honest GPS: phones may stop sending positions while the screen is locked. We keep the screen awake when the
// browser allows it, and any part with no positions is shown as a gap. No point is ever made up.
(function () {
  "use strict";
  var F = window.Fit; if (!F) return;
  var $ = F.$, esc = F.esc, api = F.api;
  var HOME = [29.2183, 79.513]; // Haldwani
  var PACE = { Run: 1, Walk: 1, Hike: 1, Trek: 1 };
  var GPS_SPORTS = ["Run", "Walk", "Ride", "Hike", "Trek", "Other"], ALL = ["Run", "Walk", "Ride", "Hike", "Trek", "Swim", "Gym", "Other"];
  var BAD_ACC = 50, GAP = 120;

  /* ---------------- numbers ---------------- */
  var pad = function (n) { return (n < 10 ? "0" : "") + n; };
  function dur(s) { s = Math.max(0, Math.round(s || 0)); var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? h + ":" + pad(m) + ":" + pad(x) : m + ":" + pad(x); }
  function dist(m) { m = m || 0; return m >= 1000 ? (m / 1000).toFixed(m >= 100000 ? 0 : 2) + " km" : Math.round(m) + " m"; }
  function pace(mps) { return mps && mps > 0.3 ? dur(1000 / mps) + " /km" : "–"; }
  function kmh(mps) { return ((mps || 0) * 3.6).toFixed(1) + " km/h"; }
  // swims are timed per 100 m, runs and walks per km, rides in km/h
  var speedOf = function (sport, mps) { return sport === "Swim" ? (mps > 0.05 ? dur(100 / mps) + " /100 m" : "–") : PACE[sport] ? pace(mps) : kmh(mps); };
  function hav(a, b) { var t = Math.PI / 180, s = Math.pow(Math.sin(((b[0] - a[0]) * t) / 2), 2) + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.pow(Math.sin(((b[1] - a[1]) * t) / 2), 2); return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(s))); }
  function when(d) { return new Date(d).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }); }
  function partOfDay(d) { var h = new Date(d).getHours(); return h >= 5 && h < 12 ? "Morning" : h >= 12 && h < 17 ? "Afternoon" : h >= 17 && h < 21 ? "Evening" : "Night"; }
  var WORD = { Gym: "Workout", Other: "Activity" };
  var titleFor = function (sport, d) { return partOfDay(d) + " " + (WORD[sport] || sport); };
  var opts = function (list, cur) { return list.map(function (s) { return "<option" + (s === cur ? " selected" : "") + ">" + s + "</option>"; }).join(""); };
  var VIS = [["public", "Everyone"], ["followers", "Followers"], ["private", "Only me"]];
  var visOpts = function (cur, list) { return (list || VIS).map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === cur ? " selected" : "") + ">" + o[1] + "</option>"; }).join(""); };
  var visName = function (v) { return { public: "Everyone", followers: "Followers", private: "Only me" }[v] || v; };

  // a small outline of a line of points, for lists
  function outline(pts, w, h) {
    w = w || 120; h = h || 72;
    if (!pts || pts.length < 2) return '<svg class="outline" viewBox="0 0 ' + w + " " + h + '" aria-hidden="true"></svg>';
    var k = Math.cos((pts[0][0] * Math.PI) / 180), xs = pts.map(function (p) { return p[1] * k; }), ys = pts.map(function (p) { return p[0]; });
    var x0 = Math.min.apply(0, xs), x1 = Math.max.apply(0, xs), y0 = Math.min.apply(0, ys), y1 = Math.max.apply(0, ys);
    var s = Math.min((w - 12) / (x1 - x0 || 1e-9), (h - 12) / (y1 - y0 || 1e-9)), ox = (w - (x1 - x0) * s) / 2, oy = (h - (y1 - y0) * s) / 2;
    var d = pts.map(function (p, i) { return (i ? "L" : "M") + (ox + (xs[i] - x0) * s).toFixed(1) + " " + (h - oy - (ys[i] - y0) * s).toFixed(1); }).join("");
    return '<svg class="outline" viewBox="0 0 ' + w + " " + h + '" aria-hidden="true"><path d="' + d + '"/></svg>';
  }
  // height along the way
  function profile(pr) {
    if (!pr || pr.length < 2) return "";
    var W = 600, H = 140, P = 26, d0 = pr[0][0], d1 = pr[pr.length - 1][0] || 1, es = pr.map(function (p) { return p[1]; });
    var lo = Math.min.apply(0, es), hi = Math.max.apply(0, es), span = Math.max(10, hi - lo);
    var X = function (d) { return P + ((d - d0) / (d1 - d0 || 1)) * (W - P - 8); }, Y = function (e) { return 8 + (1 - (e - lo) / span) * (H - P - 8); };
    var line = pr.map(function (p, i) { return (i ? "L" : "M") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1); }).join("");
    return '<figure class="elev"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Height along the way, from ' + Math.round(lo) + " to " + Math.round(hi) + ' metres">' +
      '<path class="area" d="' + line + "L" + X(d1).toFixed(1) + " " + (H - P) + "L" + X(d0).toFixed(1) + " " + (H - P) + 'Z"/><path class="ln" d="' + line + '"/>' +
      '<text x="' + (P - 4) + '" y="14" text-anchor="end">' + Math.round(hi) + '</text><text x="' + (P - 4) + '" y="' + (H - P) + '" text-anchor="end">' + Math.round(lo) + "</text>" +
      '<text x="' + P + '" y="' + (H - 6) + '">0</text><text x="' + (W - 8) + '" y="' + (H - 6) + '" text-anchor="end">' + esc(dist(d1 - d0)) + "</text></svg><figcaption>Height (m)</figcaption></figure>";
  }

  /* ---------------- maps ---------------- */
  var LP = null;
  function leaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (LP) return LP;
    LP = new Promise(function (ok, bad) {
      var c = document.createElement("link"); c.rel = "stylesheet"; c.href = "/vendor/leaflet/leaflet.css"; document.head.appendChild(c);
      var s = document.createElement("script"); s.src = "/vendor/leaflet/leaflet.js";
      s.onload = function () { ok(window.L); }; s.onerror = function () { LP = null; bad(new Error("The map couldn't load. Check your connection.")); };
      document.head.appendChild(s);
    });
    return LP;
  }
  function makeMap(el, o) {
    return leaflet().then(function (L) {
      var m = L.map(el, Object.assign({ zoomControl: true, attributionControl: true }, o || {}));
      L.tileLayer(window.FIT_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' }).addTo(m);
      // the page is already gone; let any zoom animation finish (Leaflet needs its panes until then), then free the map
      F.onLeave(function () { try { m.stop(); } catch (e) { /* no animation */ } m.off(); setTimeout(function () { m.remove(); }, 400); });
      return m;
    }, function (e) { el.innerHTML = '<div class="msg bad" style="margin:12px">' + esc(e.message) + "</div>"; throw e; });
  }
  var ORANGE = "#ff5b14";
  var dot = function (L, ll, color) { return L.circleMarker(ll, { radius: 7, color: "#fff", weight: 3, fillColor: color, fillOpacity: 1 }); };
  function drawLine(L, m, segs, fit) {
    var lls = segs.map(function (s) { return s.map(function (p) { return [p[0], p[1]]; }); }).filter(function (s) { return s.length > 1; });
    if (!lls.length) return null;
    var line = L.polyline(lls, { color: ORANGE, weight: 5, opacity: 0.95, lineJoin: "round" }).addTo(m);
    var first = lls[0][0], lastS = lls[lls.length - 1], last = lastS[lastS.length - 1];
    dot(L, first, "#14a37f").addTo(m).bindTooltip("Start"); dot(L, last, "#e0465e").addTo(m).bindTooltip("Finish");
    if (fit !== false) m.fitBounds(line.getBounds(), { padding: [24, 24] });
    return line;
  }

  // download a GPX file (needs the sign-in pass, so it goes through fetch)
  function download(path, fallback) {
    var t = localStorage.getItem("fitToken");
    fetch((window.API_BASE || "") + "/fitness" + path, { headers: t ? { Authorization: "Bearer " + t } : {} }).then(function (r) {
      if (!r.ok) return r.json().then(function (d) { F.toast(d.message || "Download failed."); });
      var name = ((r.headers.get("content-disposition") || "").match(/filename="([^"]+)"/) || [])[1] || fallback;
      return r.blob().then(function (b) { var a = document.createElement("a"), u = URL.createObjectURL(b); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 5000); });
    }, function () { F.toast("Can't reach the server."); });
  }

  /* ================= recording ================= */
  // R lives outside the page, so a recording keeps going while you look at other pages.
  var R = null, watchId = null, fix = null, wake = null, saveT = 0, gapNote = "", hiddenAt = 0;
  var store = function () { R.savedAt = Date.now(); try { localStorage.setItem("fitDraft", JSON.stringify(R)); } catch (e) { /* storage full: keep going in memory */ } saveT = Date.now(); };
  // a recording kept on this phone from an earlier visit (the page was closed or reloaded)
  var stored = function () { try { var d = JSON.parse(localStorage.getItem("fitDraft")); if (d && d.segs && !R) d.restored = true; return d; } catch (e) { return null; } };
  var drop = function () { R = null; localStorage.removeItem("fitDraft"); stopWatch(); releaseWake(); pill(); if (F.liveEnd) F.liveEnd(); }; // saving or discarding ends a live link (fit/safety.js)
  function activeSec() { if (!R) return 0; var now = R.state === "rec" ? Date.now() : R.pausedAt || Date.now(); return Math.max(0, (now - R.startedAt - (R.pausedTotal || 0)) / 1000); }
  function newId() { var a = new Uint8Array(12); crypto.getRandomValues(a); return "rec-" + Array.prototype.map.call(a, function (x) { return (x < 16 ? "0" : "") + x.toString(16); }).join(""); }

  function startWatch() {
    if (watchId != null || !navigator.geolocation) return;
    watchId = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  }
  function stopWatch() { if (watchId != null && navigator.geolocation) navigator.geolocation.clearWatch(watchId); watchId = null; }
  var gpsErr = "";
  function onErr(e) {
    gpsErr = e.code === 1 ? "Location is blocked for this site. Allow it in your browser's site settings, then reload." : e.code === 3 ? "Still looking for GPS… Being outdoors helps." : "Your phone couldn't get a location.";
    ui();
  }
  function onPos(pos) {
    var c = pos.coords; gpsErr = "";
    fix = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, alt: c.altitude, ts: pos.timestamp || Date.now() };
    if (F.livePing) F.livePing(fix); // live location link, if the person started one (fit/safety.js)
    if (R && R.state === "rec" && fix.acc <= BAD_ACC) {
      var t = Math.round((fix.ts - R.startedAt) / 100) / 10, seg = R.segs[R.segs.length - 1], prev = seg[seg.length - 1], here = [Math.round(fix.lat * 1e6) / 1e6, Math.round(fix.lng * 1e6) / 1e6];
      if (t > 0 && (!prev || t > prev[2])) {
        var d = prev ? hav(prev, here) : 0, dt = prev ? t - prev[2] : 0;
        if (!prev || d >= 3 || dt >= 15) {
          if (prev && dt > GAP) gapNote = "GPS stopped for " + Math.round(dt / 60) + " min (was the screen locked?). That part is left out of the distance.";
          else if (prev) R.dist = (R.dist || 0) + d;
          seg.push([here[0], here[1], t, c.altitude == null ? null : Math.round(c.altitude * 10) / 10, Math.round(fix.acc)]);
          if (Date.now() - saveT > 4000) store();
        }
      }
    }
    ui(); pill();
  }
  function getWake() { if (navigator.wakeLock && document.visibilityState === "visible" && R && R.state === "rec" && !wake) navigator.wakeLock.request("screen").then(function (w) { wake = w; w.addEventListener("release", function () { wake = null; }); }, function () { /* not allowed: the notice already explains */ }); }
  function releaseWake() { if (wake) { wake.release().catch(function () {}); wake = null; } }
  document.addEventListener("visibilitychange", function () {
    if (!R || R.state !== "rec") return;
    if (document.visibilityState === "hidden") { hiddenAt = Date.now(); store(); }
    else { if (hiddenAt && Date.now() - hiddenAt > 60e3) gapNote = gapNote || "The page was in the background for " + Math.round((Date.now() - hiddenAt) / 60e3) + " min. If your phone paused GPS, that part shows as a gap."; hiddenAt = 0; getWake(); ui(); }
  });
  addEventListener("beforeunload", function (e) { if (R && R.state === "rec") { store(); e.preventDefault(); e.returnValue = ""; } });

  // the "Recording" pill shown on other pages
  function pill() {
    var p = document.getElementById("recPill");
    var show = R && location.pathname !== "/fitness/record";
    if (!show) { if (p) p.remove(); return; }
    if (!p) { p = document.createElement("a"); p.id = "recPill"; p.className = "rec-pill"; p.href = "/fitness/record"; p.setAttribute("data-link", ""); document.body.appendChild(p); }
    p.innerHTML = '<span class="rdot' + (R.state === "rec" ? " on" : "") + '"></span>' + (R.state === "rec" ? "Recording" : "Paused") + " · " + esc(dist(R.dist)) + " · " + esc(dur(activeSec()));
  }
  setInterval(function () { if (R) { pill(); if (location.pathname === "/fitness/record") ui(); } }, 1000);

  // record page
  var V = null; // the open record page: { map, line, me, acc, follow, guide }
  function record() {
    var me = F.me(), q = F.params();
    if (q.get("manual")) return manual();
    F.setTitle(R && R.state === "rec" ? "Recording" : "Record");
    if (!R) { var d = stored(); if (d && d.segs) { R = d; if (R.state === "rec") { R.state = "paused"; R.pausedAt = d.savedAt || Date.now(); } } }
    var routeId = (R && R.routeId) || (/^[a-f0-9]{24}$/i.test(q.get("route") || "") ? q.get("route") : null);
    F.then(record, function () {
      V = { follow: true };
      if (F.liveCard) F.liveCard(R ? R.sport : null); // emergency buttons and live location (fit/safety.js)
      F.onLeave(function () { V = null; if (!R) stopWatch(); });
      if (!navigator.geolocation) gpsErr = "This browser can't use GPS. Try Chrome or Safari on your phone, or add the activity by hand.";
      else if (!window.isSecureContext) gpsErr = "GPS needs a secure (https) page.";
      else startWatch();
      makeMap($("#recMap"), { zoomControl: false }).then(function (m) {
        V.map = m; var L = window.L; m.setView(fix ? [fix.lat, fix.lng] : HOME, fix ? 16 : 13);
        L.control.zoom({ position: "bottomright" }).addTo(m);
        V.line = L.polyline([], { color: ORANGE, weight: 5 }).addTo(m);
        m.on("dragstart", function () { V.follow = false; ui(); });
        if (routeId) api("GET", "/routes/" + routeId).then(function (d) {
          if (!d.success || !V) return;
          V.guide = d.route; L.polyline(d.route.path, { color: "#2d7ff9", weight: 4, opacity: 0.7, dashArray: "8 8" }).addTo(m);
          if (!fix) m.fitBounds(L.polyline(d.route.path).getBounds(), { padding: [30, 30] });
          ui();
        });
        ui();
      }).catch(function () {});
      ui();
    });
    return '<div class="rec"><div class="rec-map" id="recMap" aria-label="Map of your position"></div><div class="rec-panel card"><div data-recui></div><div data-recctl></div><div data-recnote></div><div data-live class="rec-live"></div></div></div>';
  }
  F.page(/^\/fitness\/record$/, record, true);

  function ui() {
    var box = $("[data-recui]"); if (!box || !V) return;
    var me = F.me() || {}, L = window.L;
    // map
    if (V.map && L) {
      if (R) V.line.setLatLngs(R.segs.map(function (s) { return s.map(function (p) { return [p[0], p[1]]; }); }));
      if (fix) {
        var ll = [fix.lat, fix.lng];
        if (!V.me) { V.acc = L.circle(ll, { radius: fix.acc, color: "#2d7ff9", weight: 1, fillOpacity: 0.1 }).addTo(V.map); V.me = L.circleMarker(ll, { radius: 8, color: "#fff", weight: 3, fillColor: "#2d7ff9", fillOpacity: 1 }).addTo(V.map); V.map.setView(ll, 17); }
        else { V.me.setLatLng(ll); V.acc.setLatLng(ll).setRadius(fix.acc); if (V.follow) V.map.panTo(ll, { animate: true }); }
      }
    }
    var good = fix && fix.acc <= BAD_ACC;
    var gps = gpsErr ? '<div class="gps bad"><span class="gdot"></span>' + esc(gpsErr) + "</div>"
      : !fix ? '<div class="gps wait"><span class="gdot"></span>Looking for GPS…</div>'
      : '<div class="gps ' + (good ? "good" : "wait") + '"><span class="gdot"></span>' + (good ? "GPS ready · ±" + Math.round(fix.acc) + " m" : "Weak GPS · ±" + Math.round(fix.acc) + " m. Points are added once it's under " + BAD_ACC + " m.") + "</div>";
    var sport = R ? R.sport : ($("[data-recctl] [name=sport]") || {}).value || (GPS_SPORTS.indexOf(me.primarySport) >= 0 ? me.primarySport : "Run");
    var sec = activeSec(), dm = R ? R.dist || 0 : 0;
    var stats = '<div class="rec-stats"><div><b>' + dur(sec) + "</b><span>Time</span></div><div><b>" + (dm / 1000).toFixed(2) + "</b><span>km</span></div><div><b>" + (PACE[sport] ? (dm > 20 ? dur(sec / (dm / 1000)) : "–") : sec ? ((dm / sec) * 3.6).toFixed(1) : "0.0") + "</b><span>" + (PACE[sport] ? "Avg pace /km" : "Avg km/h") + "</span></div></div>";
    var ctl;
    if (!R) ctl = '<label class="f" style="margin:14px 0 6px"><span>Sport</span><select class="in" name="sport">' + opts(GPS_SPORTS, sport) + "</select></label>" +
      '<button class="round o" data-rec="start" aria-label="Start recording"' + (gpsErr && !fix ? " disabled" : "") + ">Start</button>" +
      '<p class="small muted" style="text-align:center;margin:8px 0 0">Keep this page open. Phones can pause GPS when the screen is locked; we keep it awake where the browser allows.</p>' +
      '<p style="text-align:center;margin:10px 0 0"><a href="/fitness/record?manual=1" data-link class="small">Add an activity by hand</a> (swims, gym, or a run without GPS) · <a href="/fitness/import" data-link class="small">Import a file</a> (GPX, TCX, FIT)</p>';
    else if (R.state === "rec") ctl = '<div class="row" style="justify-content:center;gap:18px;margin-top:14px"><button class="round" data-rec="pause" aria-label="Pause">Pause</button></div>';
    else ctl = '<div class="row" style="justify-content:center;gap:18px;margin-top:14px"><button class="round o" data-rec="resume">Resume</button><button class="round dark" data-rec="finish">Finish</button></div>' +
      (R.restored ? '<p class="small muted" style="text-align:center">An unfinished recording from ' + esc(when(R.startedAt)) + " was kept on this phone.</p>" : "");
    var notes = (gapNote ? '<div class="msg info" style="margin-top:12px">' + esc(gapNote) + ' <button class="btn sm ghost" data-rec="okgap">OK</button></div>' : "") +
      (V.guide ? '<div class="small muted" style="margin-top:10px">Following route: <b>' + esc(V.guide.name) + "</b> (" + esc(dist(V.guide.distanceM)) + ")</div>" : "") +
      (V.map && !V.follow && fix ? '<button class="btn sm" data-rec="center" style="margin-top:10px">Center on me</button>' : "");
    var head = '<div class="spread"><h2 style="margin:0">' + (R ? (R.state === "rec" ? '<span class="rdot on"></span> Recording' : "Paused") + " · " + esc(R.sport) : "Record") + "</h2></div>";
    var html = head + gps + stats;
    if (box.dataset.last !== html) { box.innerHTML = html; box.dataset.last = html; }
    // the buttons are only redrawn when they change, so an open menu isn't closed under your finger
    var cb = $("[data-recctl]"), key = (R ? R.state + (R.restored ? "r" : "") : "idle") + (gpsErr && !fix ? "x" : "");
    if (cb.dataset.key !== key) { cb.innerHTML = ctl; cb.dataset.key = key; }
    var nb = $("[data-recnote]"); if (nb.dataset.last !== notes) { nb.innerHTML = notes; nb.dataset.last = notes; }
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-rec]"); if (!b) return;
    var a = b.dataset.rec, now = Date.now();
    if (a === "start") {
      var sp = ($("[data-recctl] [name=sport]") || {}).value || "Run";
      var q = F.params(), rid = /^[a-f0-9]{24}$/i.test(q.get("route") || "") ? q.get("route") : null;
      R = { clientId: newId(), sport: sp, startedAt: now, segs: [[]], state: "rec", pausedTotal: 0, dist: 0, routeId: rid };
      gapNote = ""; store(); startWatch(); getWake();
      if (fix && fix.acc <= BAD_ACC && now - fix.ts < 10e3) onPos({ coords: { latitude: fix.lat, longitude: fix.lng, accuracy: fix.acc, altitude: fix.alt }, timestamp: now + 100 });
      F.setTitle("Recording");
    } else if (a === "pause" && R) { R.state = "paused"; R.pausedAt = now; releaseWake(); store(); }
    else if (a === "resume" && R) { R.pausedTotal = (R.pausedTotal || 0) + (now - (R.pausedAt || now)); R.state = "rec"; R.pausedAt = 0; R.restored = false; R.segs.push([]); store(); startWatch(); getWake(); }
    else if (a === "finish" && R) { finish(); return; }
    else if (a === "okgap") gapNote = "";
    else if (a === "center" && V) { V.follow = true; if (fix && V.map) V.map.setView([fix.lat, fix.lng], Math.max(V.map.getZoom(), 16)); }
    if (V) ui();
    pill();
  });

  function finish() {
    var me = F.me() || {}, pts = R.segs.reduce(function (n, s) { return n + s.length; }, 0);
    var dlg = document.createElement("dialog"); dlg.className = "sheet";
    dlg.innerHTML = '<form method="dialog" id="finF"><h2>Save your ' + esc((WORD[R.sport] || R.sport).toLowerCase()) + "</h2>" +
      '<div class="rec-stats small3"><div><b>' + esc(dist(R.dist)) + "</b><span>Distance</span></div><div><b>" + dur(activeSec()) + "</b><span>Time</span></div><div><b>" + pts + "</b><span>GPS points</span></div></div><div class=\"m\"></div>" +
      '<label class="f"><span>Title</span><input class="in" name="title" maxlength="80" value="' + esc(titleFor(R.sport, R.startedAt)) + '"></label>' +
      '<label class="f"><span>How did it go? (optional)</span><textarea class="in" name="description" maxlength="1000"></textarea></label>' +
      '<div class="two"><label class="f"><span>Sport</span><select class="in" name="sport">' + opts(GPS_SPORTS, R.sport) + '</select></label><label class="f"><span>Who can see it</span><select class="in" name="visibility">' + visOpts((me.settings || {}).defaultVisibility || "followers") + "</select></label></div>" +
      '<div data-finev></div><div class="row wrap" style="justify-content:space-between"><button class="btn danger" value="discard" type="button" data-fin="discard">Discard</button><div class="row"><button class="btn" value="cancel" formnovalidate>Back</button><button class="btn o" value="save">Save activity</button></div></div></form>';
    document.body.appendChild(dlg); dlg.showModal();
    var f = $("#finF", dlg);
    // part of a club event I'm going to (fit/clubs.js)? the one I shared on its group map is picked already
    if (F.eventsNow) F.eventsNow().then(function (evs) {
      var box = $("[data-finev]", dlg), on = F.liveEvent ? F.liveEvent() : null; if (!box || !evs.length) return;
      box.innerHTML = '<label class="f"><span>Part of a club event?</span><select class="in" name="event"><option value="">No</option>' + evs.map(function (e) { return '<option value="' + e.id + '"' + (e.id === on ? " selected" : "") + ">" + esc(e.title) + " (" + esc(e.club.name) + ")</option>"; }).join("") + "</select></label>";
    });
    $("[data-fin=discard]", dlg).onclick = function () { if (!confirm("Discard this recording? It can't be undone.")) return; dlg.close(); drop(); F.toast("Recording discarded"); F.go("/fitness/dashboard", true); };
    f.addEventListener("submit", function (e) {
      if (e.submitter && e.submitter.value === "cancel") return;
      e.preventDefault();
      var btn = e.submitter; F.busy(btn, true, "Saving…");
      R.sport = f.sport.value; store();
      api("POST", "/activities", { clientId: R.clientId, sport: R.sport, startedAt: R.startedAt, title: f.title.value, description: f.description.value, visibility: f.visibility.value, routeId: R.routeId, event: f.event ? f.event.value || null : null, segments: R.segs.filter(function (s) { return s.length; }) }).then(function (d) {
        F.busy(btn, false);
        if (!d.success) {
          F.msg($(".m", f), d.status === 0 ? "No connection. Your recording is safe on this phone; try Save again when you're online." : d.message);
          return;
        }
        dlg.close(); drop(); F.toast("Saved!"); F.go("/fitness/activity/" + d.activity.id, true);
      });
    });
    dlg.addEventListener("close", function () { dlg.remove(); });
  }

  // entering an activity by hand
  function manual() {
    var me = F.me() || {}, now = new Date(), d = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate()), t = pad(now.getHours()) + ":" + pad(now.getMinutes());
    F.setTitle("Add an activity");
    F.then(record, function () { // the record page shows this form for ?manual=1
      var f = $("#manF"), sync = function () { var gym = f.sport.value === "Gym"; $("[data-distrow]", f).hidden = gym; f.title.placeholder = titleFor(f.sport.value, new Date(f.date.value + "T" + (f.time.value || "07:00"))); };
      f.sport.onchange = sync; f.date.onchange = sync; f.time.onchange = sync; sync();
      f.onsubmit = function (e) {
        e.preventDefault();
        var sec = (Number(f.h.value) || 0) * 3600 + (Number(f.m.value) || 0) * 60 + (Number(f.s.value) || 0);
        var start = new Date(f.date.value + "T" + f.time.value);
        if (isNaN(start)) return F.msg($(".m", f), "Pick the date and start time.");
        var b = $("button.o", f); F.busy(b, true, "Saving…");
        api("POST", "/activities", { sport: f.sport.value, startedAt: start.getTime(), title: f.title.value, description: f.description.value, visibility: f.visibility.value,
          manual: { elapsedSec: sec, distanceM: f.sport.value === "Gym" || f.km.value === "" ? "" : Number(f.km.value) * 1000, elevGainM: f.up.value } }).then(function (r) {
          F.busy(b, false);
          if (!r.success) return F.msg($(".m", f), r.message);
          F.toast("Saved!"); F.go("/fitness/activity/" + r.activity.id, true);
        });
      };
    });
    return '<div class="card" style="max-width:640px;margin:0 auto"><h1>Add an activity</h1><p class="muted">For swims, gym sessions, or anything you did without GPS.</p><form id="manF" novalidate><div class="m"></div>' +
      '<div class="two"><label class="f"><span>Sport</span><select class="in" name="sport">' + opts(ALL, me.primarySport || "Run") + '</select></label><label class="f"><span>Title</span><input class="in" name="title" maxlength="80"></label></div>' +
      '<div class="two"><label class="f"><span>Date</span><input class="in" type="date" name="date" value="' + d + '" max="' + d + '" required></label><label class="f"><span>Start time</span><input class="in" type="time" name="time" value="' + t + '" required></label></div>' +
      '<label class="f"><span>How long</span><div class="row"><input class="in" type="number" name="h" min="0" max="48" placeholder="h" aria-label="Hours"><input class="in" type="number" name="m" min="0" max="59" placeholder="min" aria-label="Minutes"><input class="in" type="number" name="s" min="0" max="59" placeholder="s" aria-label="Seconds"></div></label>' +
      '<div class="two" data-distrow><label class="f"><span>Distance (km)</span><input class="in" type="number" name="km" min="0" step="0.01" inputmode="decimal"></label><label class="f"><span>Climb (m, optional)</span><input class="in" type="number" name="up" min="0" step="1"></label></div>' +
      '<label class="f"><span>Notes (optional)</span><textarea class="in" name="description" maxlength="1000"></textarea></label>' +
      '<label class="f"><span>Who can see it</span><select class="in" name="visibility">' + visOpts((me.settings || {}).defaultVisibility || "followers") + "</select></label>" +
      '<div class="row"><button class="btn o">Save activity</button><a class="btn ghost" href="/fitness/record" data-link>Record with GPS instead</a></div></form></div>';
  }

  // shared with fit/feed.js
  F.mapKit = { make: makeMap, line: drawLine, dot: dot, ORANGE: ORANGE, routeRow: function (r) { return routeRow(r); }, outline: outline, HOME: HOME, fix: function () { return fix; } }; // for fit/safety.js (live location page)
  F.fmt = { dur: dur, dist: dist, pace: pace, kmh: kmh, speedOf: speedOf, when: when, outline: outline, visName: visName, PACE: PACE, ALL: ALL };

  /* ================= activity page ================= */
  function activity(id) {
    return api("GET", "/activities/" + id).then(function (d) {
      if (!d.success) { F.setTitle("Not found"); return '<div class="card">' + F.empty("route", "Activity not found", d.message, '<a class="btn" href="/fitness/dashboard" data-link>Back to the dashboard</a>') + "</div>"; }
      var a = d.activity, o = a.owner; F.setTitle(a.title);
      var stats = [["Distance", a.distanceM || a.source === "gps" ? dist(a.distanceM) : "–"], [a.source === "gps" ? "Moving time" : "Time", dur(a.movingSec)],
        [PACE[a.sport] || a.sport === "Swim" ? "Avg pace" : "Avg speed", a.distanceM ? speedOf(a.sport, a.avgSpeed) : "–"], ["Climb", a.elevGainM == null ? "–" : a.elevGainM + " m"]];
      if (a.track) stats.push(["Elapsed time", dur(a.elapsedSec)], [PACE[a.sport] ? "Best pace" : "Top speed", speedOf(a.sport, a.maxSpeed)]);
      var sn = a.sensors || {}; // heart rate, power, cadence from an imported file (Phase C)
      if (sn.hr) stats.push(["Avg heart rate", sn.hr.avg + " bpm"], ["Max heart rate", sn.hr.max + " bpm"]);
      if (sn.watts) stats.push(["Avg power", sn.watts.avg + " W"], ["Max power", sn.watts.max + " W"]);
      if (sn.cad) stats.push(["Avg cadence", sn.cad.avg + " " + sn.cad.unit]);
      var notes = [];
      if (a.source === "manual") notes.push("Added by hand.");
      if (a.quality && a.quality.flagged) notes.push(a.quality.reasons.join(" ") + " So it's left out of your records, the heatmap and popular routes. If the sport is wrong, change it with Edit. Only you see this note.");
      if (a.trimmed) notes.push("The start and finish are hidden to protect " + (a.mine ? "your" : "their") + " privacy.");
      if (a.trimmed && !a.track) notes.push("This one is too short to show a map without giving away where it started.");
      if (a.gaps) notes.push("GPS stopped " + a.gaps + (a.gaps === 1 ? " time" : " times") + " for over 2 minutes (often a locked screen). Those parts aren't counted.");
      if (a.elevSource === "gps") notes.push("Climb is from the phone's GPS heights, which are rough.");
      if (a.mine && a.hideEnds && a.track) notes.push("You see the whole line; others don't see the first and last 200 m.");
      F.then(activity, function () {
        if (F.tools) F.tools(a); // split, undo, original file (fit/tools.js)
        if (F.analysis) F.analysis(a); // charts, splits, zones (fit/analysis.js)
        if (F.gearLine) F.gearLine(a); // the shoes or bike used (fit/training.js)
        if (F.eventLine) F.eventLine(a); // the club event it was part of (fit/clubs.js)
        if (F.social) F.social(a); // kudos, photos, comments (fit/feed.js)
        if (!a.track || !$("#actMap")) return;
        makeMap($("#actMap"), { scrollWheelZoom: false }).then(function (m) { drawLine(window.L, m, a.track); }).catch(function () {});
      });
      var actions = a.mine ? '<div class="row wrap">' + '<button class="btn sm" data-act-edit>Edit</button>' + (a.source === "gps" ? '<button class="btn sm" data-act-gpx="' + a.id + '">Download GPX</button>' : "") + '<button class="btn sm danger" data-act-del="' + a.id + '">Delete</button></div>' : "";
      window.__fitAct = a;
      return '<div class="stack" style="max-width:980px;margin:0 auto"><div class="card"><div class="row">' + F.avatar(o) + '<div style="flex:1;min-width:0"><a href="/fitness/profile/' + esc(o.username) + '" data-link style="font-weight:700;text-decoration:none">' + esc(F.nameOf(o)) + '</a><div class="faint small">' + esc(when(a.startedAt)) + " · " + esc(a.sport) + (a.mine ? " · " + esc(visName(a.visibility)) : "") + "</div></div>" + actions + "</div>" +
        '<h1 style="margin:16px 0 4px">' + esc(a.title) + "</h1>" + (a.description ? '<p style="white-space:pre-line;margin:0 0 6px">' + esc(a.description) + "</p>" : "") +
        '<div class="stat-grid">' + stats.map(function (s) { return "<div><span>" + s[0] + "</span><b>" + esc(s[1]) + "</b></div>"; }).join("") + "</div>" + (a.mine && a.gear ? '<div class="gear-line small muted" data-gearline></div>' : "") + (a.event ? '<div class="gear-line small muted" data-eventline></div>' : "") + "</div>" +
        (a.track ? '<div class="card map-card"><div id="actMap" class="map" aria-label="Map of the activity"></div></div>' : "") +
        (a.elevProfile ? '<div class="card">' + profile(a.elevProfile) + "</div>" : "") + '<div data-analysis></div>' +
        (notes.length ? '<div class="card flat small muted">' + notes.map(esc).join("<br>") + "</div>" : "") +
        (a.route ? '<p class="small"><a href="/fitness/route/' + a.route + '" data-link>See the planned route</a></p>' : "") + '<div data-tools></div><div data-social></div></div>';
    });
  }
  F.page(/^\/fitness\/activity\/([a-f0-9]{24})$/i, activity);
  document.addEventListener("click", function (e) {
    var g = e.target.closest("[data-act-gpx]"); if (g) { download("/activities/" + g.dataset.actGpx + "/gpx", "activity.gpx"); return; }
    var x = e.target.closest("[data-act-del]");
    if (x) { if (!confirm("Delete this activity? It can't be undone.")) return; api("DELETE", "/activities/" + x.dataset.actDel).then(function (d) { F.toast(d.message); if (d.success) F.go("/fitness/activities", true); }); return; }
    if (e.target.closest("[data-act-edit]")) editActivity(window.__fitAct);
  });
  function editActivity(a) {
    var dlg = document.createElement("dialog");
    dlg.innerHTML = '<form method="dialog" id="edF"><h2>Edit activity</h2><div class="m"></div><label class="f"><span>Title</span><input class="in" name="title" maxlength="80" value="' + esc(a.title) + '"></label>' +
      '<label class="f"><span>Notes</span><textarea class="in" name="description" maxlength="1000">' + esc(a.description) + "</textarea></label>" +
      '<div class="two"><label class="f"><span>Sport</span><select class="in" name="sport">' + opts(ALL, a.sport) + '</select></label><label class="f"><span>Who can see it</span><select class="in" name="visibility">' + visOpts(a.visibility) + "</select></label></div>" +
      (a.track ? '<label class="check"><input type="checkbox" name="hideEnds"' + (a.hideEnds ? " checked" : "") + '><span class="small">Hide the first and last 200 m from others</span></label>' : "") +
      '<label class="f" data-gearpick hidden><span>Gear</span><select class="in" name="gear"></select></label>' +
      '<label class="f" data-evpick hidden><span>Part of a club event</span><select class="in" name="event"></select></label>' +
      '<div class="row" style="justify-content:flex-end"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn o" value="save">Save</button></div></form>';
    document.body.appendChild(dlg); dlg.showModal();
    var f = $("#edF", dlg);
    api("GET", "/gear").then(function (g) { // shoes and bikes (fit/training.js page); retired ones only if already on it
      var list = g.success ? g.gear.filter(function (x) { return !x.retired || x.id === a.gear; }) : [];
      if (!list.length) return;
      f.gear.innerHTML = '<option value="">None</option>' + list.map(function (x) { return '<option value="' + x.id + '"' + (x.id === a.gear ? " selected" : "") + ">" + esc(x.name) + (x.retired ? " (retired)" : "") + "</option>"; }).join("");
      $("[data-gearpick]", f).hidden = false;
    });
    api("GET", "/events/near?at=" + encodeURIComponent(a.startedAt)).then(function (r) { // club events I went to around then (fit/clubs.js)
      var list = r.success ? r.events : [];
      if (!list.length && !a.event) return;
      if (a.event && !list.some(function (x) { return x.id === a.event; })) list.unshift({ id: a.event, title: "The event it's linked to now", club: { name: "" } });
      f.event.innerHTML = '<option value="">None</option>' + list.map(function (x) { return '<option value="' + x.id + '"' + (x.id === a.event ? " selected" : "") + ">" + esc(x.title) + (x.club.name ? " (" + esc(x.club.name) + ")" : "") + "</option>"; }).join("");
      $("[data-evpick]", f).hidden = false;
    });
    f.addEventListener("submit", function (e) {
      if (e.submitter && e.submitter.value === "cancel") return;
      e.preventDefault();
      var body = { title: f.title.value, description: f.description.value, sport: f.sport.value, visibility: f.visibility.value };
      if (f.hideEnds) body.hideEnds = f.hideEnds.checked;
      if (!$("[data-gearpick]", f).hidden) body.gear = f.gear.value || null;
      if (!$("[data-evpick]", f).hidden && (f.event.value || null) !== (a.event || null)) body.event = f.event.value || null;
      api("PUT", "/activities/" + a.id, body).then(function (d) { if (!d.success) return F.msg($(".m", f), d.message); dlg.close(); F.toast("Saved"); F.go(location.pathname, true); });
    });
    dlg.addEventListener("close", function () { dlg.remove(); });
  }

  /* ================= my activities ================= */
  function row(a) {
    return '<a class="act-row" href="/fitness/activity/' + a.id + '" data-link>' + (a.preview ? outline(a.preview) : '<span class="outline none">' + esc(a.sport) + "</span>") +
      '<span class="who"><b>' + esc(a.title) + '</b><span class="faint small">' + esc(when(a.startedAt)) + " · " + esc(a.sport) + " · " + esc(visName(a.visibility)) + "</span>" +
      '<span class="small">' + [a.distanceM ? dist(a.distanceM) : "", dur(a.movingSec), a.distanceM ? speedOf(a.sport, a.avgSpeed) : "", a.elevGainM ? "↑ " + a.elevGainM + " m" : ""].filter(Boolean).map(esc).join(" · ") + "</span></span></a>";
  }
  // used by the dashboard and my profile too
  F.recent = function (box, n) {
    if (!box) return;
    api("GET", "/activities/mine?limit=" + (n || 5)).then(function (d) {
      if (!d.success) return F.msg(box, d.message);
      var h = box.querySelector("h2");
      box.innerHTML = (h ? h.outerHTML : "") + (d.items.length ? d.items.map(row).join("") : F.empty("route", "No activities yet", "Record a run, ride or walk with your phone's GPS, or add one by hand.", '<a class="btn o" href="/fitness/record" data-link>Record an activity</a>'));
    });
  };
  function activities() {
    F.setTitle("My activities");
    var before = F.params().get("before") || "", sport = F.params().get("sport") || "", me = F.me() || {};
    return api("GET", "/activities/mine?limit=30" + (sport ? "&sport=" + encodeURIComponent(sport) : "") + (before ? "&before=" + encodeURIComponent(before) : "")).then(function (d) {
      if (!d.success) return '<div class="msg bad">' + esc(d.message) + "</div>";
      var more = d.more ? '<a class="btn" href="/fitness/activities?' + (sport ? "sport=" + encodeURIComponent(sport) + "&" : "") + "before=" + encodeURIComponent(d.items[d.items.length - 1].startedAt) + '" data-link>Older activities</a>' : "";
      var filter = '<div class="row wrap" style="margin-bottom:12px"><label class="small muted" for="actSport">Sport</label><select class="in" id="actSport" data-actsport style="width:auto;height:36px"><option value="">All sports</option>' + opts(ALL, sport) + "</select>" +
        (me.username ? '<a class="btn sm ghost" href="/fitness/profile/' + esc(me.username) + '?tab=stats" data-link>My stats and records</a>' : "") + "</div>";
      return '<div style="max-width:820px;margin:0 auto"><div class="spread"><h1>My activities</h1><div class="row wrap" style="justify-content:flex-end"><a class="btn sm ghost" href="/fitness/import" data-link>Import</a><a class="btn sm ghost" href="/fitness/record?manual=1" data-link>Add by hand</a><a class="btn sm o" href="/fitness/record" data-link>Record</a></div></div>' +
        '<div data-dups></div>' + filter.replace('</div>', (d.items.length > 1 ? '<button class="btn sm ghost" data-mergemode>Merge…</button>' : "") + "</div>") + '<div data-mergebar hidden></div><div class="card" data-actlist>' + (d.items.length ? d.items.map(row).join("") : F.empty("route", before ? "No older activities" : sport ? "No " + sport + " activities" : "No activities yet", "Record a run, ride or walk with your phone's GPS, or add one by hand.", '<a class="btn o" href="/fitness/record" data-link>Record an activity</a>')) + "</div>" +
        '<div style="margin-top:14px">' + more + "</div></div>";
    });
  }
  activities.after = function () { if (F.actTools) F.actTools(); }; // duplicates and merge (fit/tools.js)
  F.page(/^\/fitness\/activities$/, activities, true);
  document.addEventListener("change", function (e) { var s = e.target.closest("[data-actsport]"); if (s) F.go("/fitness/activities" + (s.value ? "?sport=" + encodeURIComponent(s.value) : ""), true); });

  /* ================= routes ================= */
  var snapOn = null;
  function routes() {
    F.setTitle("Routes");
    var tab = F.params().get("tab") || "plan", me = F.me();
    if (!me && tab !== "near") tab = "near";
    var tabs = '<div class="tabbar" role="tablist">' + [["plan", "Plan a route"], ["mine", "My routes"], ["near", "Near me"], ["popular", "Popular"]].map(function (t) { return '<button role="tab" aria-selected="' + (tab === t[0]) + '" data-rtab="' + t[0] + '">' + t[1] + "</button>"; }).join("") + "</div>";
    var head = '<div class="spread"><h1>Routes</h1><a class="btn sm ghost" href="/fitness/heatmap" data-link>Heatmap</a></div>';
    if (tab === "popular" && F.popularTab) { F.then(routes, F.popularWire); return F.popularTab(head + tabs); } // fit/discover.js
    if (tab === "mine") return api("GET", "/routes/mine").then(function (d) {
      return head + tabs + '<div class="row wrap" style="margin:0 0 10px"><label class="btn sm">Import a route file (GPX, TCX, FIT)<input type="file" accept=".gpx,.tcx,.fit,.gz" hidden data-rimport></label></div>' + '<div class="card">' + (d.success ? (d.items.length ? d.items.map(routeRow).join("") : F.empty("route", "No routes yet", "Plan one on the map: tap to add points, then save.", '<button class="btn o" data-rtab="plan">Plan a route</button>')) : esc(d.message)) + "</div>";
    });
    if (tab === "near") {
      F.then(routes, function () { near(); });
      return head + tabs + '<div class="card" data-near><div class="skel"></div><div class="skel"></div></div>';
    }
    F.then(routes, planner);
    return head + tabs + '<div class="plan"><div class="card map-card"><div id="planMap" class="map tall" aria-label="Map: tap to add route points"></div></div>' +
      '<form class="card" id="planF" novalidate><div class="m"></div><div class="big-num" data-plen>0 m</div><div class="small muted" data-pinfo>Tap the map to add points.</div>' +
      '<div class="row wrap" style="margin:12px 0"><button type="button" class="btn sm" data-p="undo">Undo</button><button type="button" class="btn sm ghost" data-p="clear">Clear</button><button type="button" class="btn sm ghost" data-p="me">My location</button></div>' +
      '<label class="check" data-snaprow hidden><input type="checkbox" name="snap"><span class="small">Follow roads and paths <span class="faint">(© OpenStreetMap, routing by FOSSGIS/OSRM)</span></span></label>' +
      '<label class="f"><span>Name</span><input class="in" name="name" maxlength="80" placeholder="e.g. Gaula riverside loop"></label>' +
      '<div class="two"><label class="f"><span>Sport</span><select class="in" name="sport">' + opts(["Run", "Walk", "Hike", "Ride"], me && ["Run", "Walk", "Hike", "Ride"].indexOf(me.primarySport) >= 0 ? me.primarySport : "Run") + '</select></label><label class="f"><span>Who can see it</span><select class="in" name="visibility">' + visOpts("private", [["private", "Only me"], ["public", "Everyone"]]) + "</select></label></div>" +
      '<label class="f"><span>Notes (optional)</span><textarea class="in" name="description" maxlength="1000"></textarea></label><button class="btn o block">Save route</button></form></div>';
  }
  F.page(/^\/fitness\/routes$/, routes);
  document.addEventListener("click", function (e) { var t = e.target.closest("[data-rtab]"); if (t) F.go("/fitness/routes?tab=" + t.dataset.rtab, true); });

  function routeRow(r) {
    return '<a class="act-row" href="/fitness/route/' + r.id + '" data-link>' + outline(r.preview) + '<span class="who"><b>' + esc(r.name) + '</b><span class="faint small">' + esc(r.sport) + " · " + esc(dist(r.distanceM)) + (r.elevGainM ? " · ↑ " + r.elevGainM + " m" : "") + (r.mine ? " · " + (r.visibility === "public" ? "Everyone" : "Only me") : " · by @" + esc(r.owner.username)) + "</span></span></a>";
  }
  function near() {
    var box = $("[data-near]");
    var show = function (ll, label) {
      api("GET", "/routes/explore?lat=" + ll[0] + "&lng=" + ll[1] + "&km=25").then(function (d) {
        if (!box.isConnected) return;
        if (!d.success) return F.msg(box, d.message);
        box.innerHTML = '<p class="small muted" style="margin-top:0">Public routes starting within 25 km of ' + esc(label) + ".</p>" + (d.items.length ? d.items.map(routeRow).join("") : F.empty("route", "No public routes here yet", "Be the first: plan one and make it public.", F.me() ? '<button class="btn o" data-rtab="plan">Plan a route</button>' : ""));
      });
    };
    if (fix && Date.now() - fix.ts < 10 * 60e3) return show([fix.lat, fix.lng], "you");
    if (!navigator.geolocation) return show(HOME, "Haldwani");
    navigator.geolocation.getCurrentPosition(function (p) { show([p.coords.latitude, p.coords.longitude], "you"); }, function () { show(HOME, "Haldwani (allow location to see routes near you)"); }, { timeout: 8000, maximumAge: 300000 });
  }

  function planner() {
    var f = $("#planF"), pts = [], path = null, markers = [], line = null, m = null, L = null, snapT = 0, snapping = 0, snapSeq = 0;
    // follow roads is on by default when the site has a road finder; the choice is remembered on this device
    f.snap.checked = false;
    api("GET", "/routes/config").then(function (d) {
      snapOn = !!(d && d.snap); var r = $("[data-snaprow]"); if (r) r.hidden = !snapOn;
      if (snapOn && localStorage.getItem("fitSnap") !== "0") { f.snap.checked = true; resnap(); }
    });
    var draw = function () {
      if (!m) return;
      var lineP = path || pts;
      line.setLatLngs(lineP);
      var len = 0; for (var i = 1; i < lineP.length; i++) len += hav(lineP[i - 1], lineP[i]);
      $("[data-plen]").textContent = dist(len);
      $("[data-pinfo]").textContent = pts.length < 2 ? "Tap the map to add points." : pts.length + " points" + (path ? " · following roads" : " · straight lines") + (snapping ? " · finding roads…" : "");
    };
    var resnap = function () {
      path = null;
      if (!f.snap.checked || pts.length < 2) { clearTimeout(snapT); snapSeq++; snapping = 0; return draw(); }
      if (pts.length > 25) { f.snap.checked = false; F.toast("Following roads works with up to 25 points. Showing straight lines."); return draw(); }
      // only the latest lookup counts: a newer tap cancels the waiting one, and an older answer is ignored
      clearTimeout(snapT); var mine = ++snapSeq; snapping = 1; draw();
      snapT = setTimeout(function () {
        var asked = pts.slice();
        api("POST", "/routes/snap", { sport: f.sport.value, points: asked }).then(function (d) {
          if (mine !== snapSeq) return;
          snapping = 0;
          if (!d.success) { F.toast(d.message); f.snap.checked = false; path = null; return draw(); }
          if (asked.length === pts.length && asked.every(function (p, i) { return p === pts[i]; })) path = d.path;
          draw();
        });
      }, 500);
    };
    var add = function (ll) { pts.push([Math.round(ll[0] * 1e6) / 1e6, Math.round(ll[1] * 1e6) / 1e6]); markers.push(L.circleMarker(ll, { radius: 6, color: "#fff", weight: 2, fillColor: pts.length === 1 ? "#14a37f" : ORANGE, fillOpacity: 1 }).addTo(m)); resnap(); };
    makeMap($("#planMap")).then(function (map) {
      m = map; L = window.L; m.setView(fix ? [fix.lat, fix.lng] : HOME, fix ? 15 : 13);
      line = L.polyline([], { color: ORANGE, weight: 5 }).addTo(m);
      m.on("click", function (e) { add([e.latlng.lat, e.latlng.lng]); });
      draw();
    }).catch(function () {});
    f.addEventListener("click", function (e) {
      var b = e.target.closest("[data-p]"); if (!b || !m) return;
      if (b.dataset.p === "undo" && pts.length) { pts.pop(); m.removeLayer(markers.pop()); resnap(); }
      if (b.dataset.p === "clear") { pts = []; markers.forEach(function (x) { m.removeLayer(x); }); markers = []; path = null; clearTimeout(snapT); snapSeq++; snapping = 0; draw(); }
      if (b.dataset.p === "me") navigator.geolocation && navigator.geolocation.getCurrentPosition(function (p) { m.setView([p.coords.latitude, p.coords.longitude], 16); }, function () { F.toast("Couldn't get your location."); }, { timeout: 10000 });
    });
    f.snap.onchange = function () { try { localStorage.setItem("fitSnap", f.snap.checked ? "1" : "0"); } catch (e) {} resnap(); }; f.sport.onchange = function () { if (f.snap.checked) resnap(); };
    f.onsubmit = function (e) {
      e.preventDefault();
      if (snapping) return F.msg($(".m", f), "Still finding roads. Wait a second.", "info");
      var b = $("button.o", f); F.busy(b, true, "Saving…");
      api("POST", "/routes", { name: f.name.value, sport: f.sport.value, visibility: f.visibility.value, description: f.description.value, waypoints: pts, snapped: !!path, path: path || undefined }).then(function (d) {
        F.busy(b, false);
        if (!d.success) return F.msg($(".m", f), d.message);
        F.toast("Route saved"); F.go("/fitness/route/" + d.route.id);
      });
    };
  }

  function routePage(id) {
    return api("GET", "/routes/" + id).then(function (d) {
      if (!d.success) { F.setTitle("Not found"); return '<div class="card">' + F.empty("route", "Route not found", d.message, '<a class="btn" href="/fitness/routes?tab=near" data-link>Find routes</a>') + "</div>"; }
      var r = d.route, o = r.owner; F.setTitle(r.name); window.__fitRoute = r;
      F.then(routePage, function () { makeMap($("#rtMap"), { scrollWheelZoom: false }).then(function (m) { drawLine(window.L, m, [r.path]); }).catch(function () {}); });
      return '<div class="stack" style="max-width:980px;margin:0 auto"><div class="card"><div class="row">' + F.avatar(o) + '<div style="flex:1"><a href="/fitness/profile/' + esc(o.username) + '" data-link style="font-weight:700;text-decoration:none">' + esc(F.nameOf(o)) + '</a><div class="faint small">Route · ' + esc(r.sport) + (r.mine ? " · " + (r.visibility === "public" ? "Everyone" : "Only me") : "") + "</div></div></div>" +
        '<h1 style="margin:16px 0 4px">' + esc(r.name) + "</h1>" + (r.description ? '<p style="white-space:pre-line">' + esc(r.description) + "</p>" : "") +
        '<div class="stat-grid"><div><span>Distance</span><b>' + esc(dist(r.distanceM)) + "</b></div><div><span>Climb</span><b>" + (r.elevGainM == null ? "–" : r.elevGainM + " m") + "</b></div><div><span>Line</span><b>" + (r.snapped ? "Roads" : "Straight") + "</b></div></div>" +
        '<div class="row wrap" style="margin-top:14px">' + (F.me() ? '<a class="btn o" href="/fitness/record?route=' + r.id + '" data-link>Record with this route</a>' : "") + '<button class="btn" data-rt-gpx="' + r.id + '">Download GPX</button>' +
        (r.visibility === "public" ? '<button class="btn ghost" data-rt-share>Share</button>' : "") + (r.mine ? '<button class="btn ghost" data-rt-edit>Edit</button><button class="btn danger" data-rt-del="' + r.id + '">Delete</button>' : "") + "</div></div>" +
        '<div class="card map-card"><div id="rtMap" class="map" aria-label="Map of the route"></div></div>' + (r.elevProfile ? '<div class="card">' + profile(r.elevProfile) + "</div>" : "") + "</div>";
    });
  }
  F.page(/^\/fitness\/route\/([a-f0-9]{24})$/i, routePage);
  document.addEventListener("click", function (e) {
    var g = e.target.closest("[data-rt-gpx]"); if (g) { download("/routes/" + g.dataset.rtGpx + "/gpx", "route.gpx"); return; }
    if (e.target.closest("[data-rt-share]")) { F.shareLink(location.href, window.__fitRoute.name); return; }
    var x = e.target.closest("[data-rt-del]");
    if (x) { if (!confirm("Delete this route?")) return; api("DELETE", "/routes/" + x.dataset.rtDel).then(function (d) { F.toast(d.message); if (d.success) F.go("/fitness/routes?tab=mine", true); }); return; }
    if (e.target.closest("[data-rt-edit]")) {
      var r = window.__fitRoute, dlg = document.createElement("dialog");
      dlg.innerHTML = '<form method="dialog" id="reF"><h2>Edit route</h2><div class="m"></div><label class="f"><span>Name</span><input class="in" name="name" maxlength="80" value="' + esc(r.name) + '"></label><label class="f"><span>Notes</span><textarea class="in" name="description" maxlength="1000">' + esc(r.description) + '</textarea></label><label class="f"><span>Who can see it</span><select class="in" name="visibility">' + visOpts(r.visibility, [["private", "Only me"], ["public", "Everyone"]]) + '</select></label><div class="row" style="justify-content:flex-end"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn o" value="save">Save</button></div></form>';
      document.body.appendChild(dlg); dlg.showModal();
      var f = $("#reF", dlg);
      f.addEventListener("submit", function (ev) {
        if (ev.submitter && ev.submitter.value === "cancel") return;
        ev.preventDefault();
        api("PUT", "/routes/" + r.id, { name: f.name.value, description: f.description.value, visibility: f.visibility.value }).then(function (d) { if (!d.success) return F.msg($(".m", f), d.message); dlg.close(); F.go(location.pathname, true); });
      });
      dlg.addEventListener("close", function () { dlg.remove(); });
    }
  });

  // after every page change: show or hide the "Recording" pill
  addEventListener("popstate", function () { setTimeout(pill, 0); });
  document.addEventListener("click", function (e) { if (e.target.closest("a[data-link]")) setTimeout(pill, 0); });
  if (!R) { var d0 = stored(); if (d0 && d0.segs) { R = d0; if (R.state === "rec") { R.state = "paused"; R.pausedAt = d0.savedAt || Date.now(); } setTimeout(pill, 0); } }
})();
