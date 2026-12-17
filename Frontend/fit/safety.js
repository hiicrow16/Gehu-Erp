// Hiicrow Fitness Phase E: on the Record page, buttons to call your emergency contact or 112 and a live location
// link you can start; and the page someone with that link sees (/fitness/live/<link>). Nothing is shared unless
// you start it, and it stops by itself at the time you pick, when you stop it, or when you save or discard.
(function () {
  "use strict";
  var F = window.Fit; if (!F || !F.fmt) return;
  var $ = F.$, esc = F.esc, api = F.api, fmt = F.fmt;
  var KEY = "fitLive", EVERY = 15000;
  var live = null, lastSent = 0, sending = false, sport = "Run";
  try { live = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { live = null; }
  var save = function (v) { live = v; if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); };
  var active = function () { if (live && new Date(live.expiresAt) <= new Date()) save(null); return live; };
  var full = function (path) { return location.origin + path; };
  var clock = function (d) { return new Date(d).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); };

  /* ---------------- Record page card ---------------- */
  F.liveCard = function (sp) {
    if (sp) sport = sp;
    draw();
    if (F.token()) api("GET", "/live").then(function (d) { // the server knows best (stopped on another phone, expired)
      if (!d.success) return;
      save(d.share ? { id: d.share.id, path: d.share.path, expiresAt: d.share.expiresAt, event: d.share.event } : null);
      draw();
    });
  };
  function draw() {
    var box = $("[data-live]"); if (!box) return;
    var me = F.me() || {}, ec = me.emergency, s = active();
    var calls = '<div class="row wrap live-calls">' + (ec ? '<a class="btn sm" href="tel:' + esc(ec.phone) + '">Call ' + esc(ec.name) + "</a>" : "") + '<a class="btn sm danger" href="tel:112">Call 112</a>' +
      (ec ? "" : '<a class="small" href="/fitness/settings?tab=safety" data-link>Add an emergency contact</a>') + "</div>";
    var body;
    if (!s) body = '<p class="small muted" style="margin:6px 0 8px">Let someone you trust follow you on a map while you\'re out.</p><button class="btn sm o" data-livestart>Share live location</button>';
    else body = '<div class="live-on"><span class="rdot on"></span> <b>Sharing your live location</b> until ' + esc(clock(s.expiresAt)) + "</div>" +
      '<label class="f" style="margin:8px 0"><span class="small">Link</span><input class="in" readonly value="' + esc(full(s.path)) + '" data-livelink aria-label="Live location link"></label>' +
      '<div class="row wrap"><button class="btn sm" data-livecopy>Copy</button>' + (navigator.share ? '<button class="btn sm" data-liveshare>Share</button>' : "") +
      '<a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent("Follow my live location: " + full(s.path)) + '">WhatsApp</a>' +
      (ec && ec.email ? '<button class="btn sm" data-livesend>Email ' + esc(ec.name) + "</button>" : "") + '<button class="btn sm danger" data-livestop>Stop sharing</button></div>' +
      '<p class="small faint" style="margin:8px 0 0">It updates every 15 seconds while this page is open, and stops when you save or discard the recording.</p>';
    box.innerHTML = '<div class="live-card"><h3>Safety</h3>' + calls + body + "</div>";
    var b;
    if ((b = $("[data-livestart]", box))) b.onclick = start;
    if ((b = $("[data-livecopy]", box))) b.onclick = function () { var i = $("[data-livelink]", box); i.select(); (navigator.clipboard ? navigator.clipboard.writeText(i.value) : Promise.reject()).then(function () { F.toast("Link copied"); }, function () { document.execCommand("copy"); F.toast("Link copied"); }); };
    if ((b = $("[data-liveshare]", box))) b.onclick = function () { navigator.share({ title: "My live location", text: "Follow my live location", url: full(s.path) }).catch(function () {}); };
    if ((b = $("[data-livesend]", box))) b.onclick = function () { F.busy(b, true, "Sending…"); api("POST", "/live/" + s.id + "/send").then(function (d) { F.busy(b, false); F.toast(d.message); }); };
    if ((b = $("[data-livestop]", box))) b.onclick = function () { F.liveEnd(); F.toast("Stopped sharing your location"); };
  }
  function start() {
    var d = document.createElement("dialog");
    d.innerHTML = '<form method="dialog" id="lvF"><h2>Share live location</h2><div class="m"></div>' +
      '<p class="small">This makes a private link. <b>Anyone with the link can see where you are</b>, including your start, until it stops. Only send it to people you trust.</p>' +
      '<label class="f"><span>Stop after</span><select class="in" name="hours"><option value="1">1 hour</option><option value="2" selected>2 hours</option><option value="4">4 hours</option><option value="8">8 hours</option><option value="12">12 hours</option></select><div class="hint">It also stops when you save or discard the recording, or press Stop.</div></label>' +
      '<div data-lvev></div><div class="row" style="justify-content:flex-end"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn o" value="go">Start sharing</button></div></form>';
    document.body.appendChild(d); d.showModal(); d.addEventListener("close", function () { d.remove(); });
    var f = $("#lvF", d);
    // club events I'm going to whose group map is open now (fit/clubs.js): showing up there is a separate choice
    if (F.eventsNow) F.eventsNow().then(function (evs) {
      var box = $("[data-lvev]", d); if (!box || !evs.length) return;
      box.innerHTML = '<label class="f"><span>Also show me on a group map</span><select class="in" name="event"><option value="">No, only this link</option>' + evs.map(function (e) { return '<option value="' + e.id + '">' + esc(e.title) + " (" + esc(e.club.name) + ")</option>"; }).join("") + '</select><div class="hint">People going to that event will see you on its map while you share.</div></label>';
    });
    f.addEventListener("submit", function (e) {
      if (e.submitter && e.submitter.value === "cancel") return;
      e.preventDefault();
      api("POST", "/live", { hours: Number(f.hours.value), sport: sport, event: f.event ? f.event.value || null : null }).then(function (r) {
        if (!r.success) return F.msg($(".m", f), r.message);
        save({ id: r.share.id, path: r.share.path, expiresAt: r.share.expiresAt, event: r.share.event }); lastSent = 0;
        d.close(); F.toast(r.message); draw();
      });
    });
  }
  // called with every GPS fix on the Record page
  F.livePing = function (fix) {
    var s = active(); if (!s || sending || Date.now() - lastSent < EVERY) return;
    sending = true; lastSent = Date.now();
    api("POST", "/live/" + s.id + "/ping", { lat: fix.lat, lng: fix.lng, acc: fix.acc }).then(function (d) {
      sending = false;
      if (d.status === 410 || d.status === 404) { save(null); draw(); F.toast("Live location sharing has ended"); }
    }, function () { sending = false; });
  };
  F.liveEvent = function () { var s = active(); return s && s.event || null; };
  F.liveEnd = function () {
    var s = live; save(null); draw();
    if (s) api("POST", "/live/" + s.id + "/end");
  };

  /* ---------------- the page someone with the link sees ---------------- */
  function viewPage(token) {
    F.setTitle("Live location");
    var meta = document.createElement("meta"); meta.name = "robots"; meta.content = "noindex, nofollow"; document.head.appendChild(meta);
    var timer = null, map = null, line = null, here = null, ring = null, fitted = false;
    F.onLeave(function () { clearInterval(timer); meta.remove(); });
    F.then(viewPage, function () {
      var box = $("[data-lvinfo]");
      var tick = function () {
        api("GET", "/live/view/" + encodeURIComponent(token)).then(function (d) {
          if (!box.isConnected) return clearInterval(timer);
          if (!d.success) {
            clearInterval(timer);
            box.innerHTML = '<div class="msg ' + (d.ended ? "info" : "bad") + '">' + esc(d.ended ? (d.who && (d.who.name || d.who.username) ? (d.who.name || "@" + d.who.username) + " stopped sharing their location." : "Live sharing has ended.") + " The positions have been deleted." : d.message) + "</div>";
            var mp = $("#lvMap"); if (mp) mp.remove();
            return;
          }
          var who = d.who.name || "@" + d.who.username, ago = d.last ? d.last.ago : null;
          box.innerHTML = '<h1 style="margin:0 0 4px">' + esc(who) + "</h1>" +
            '<div class="row wrap small"><span class="live-on"><span class="rdot' + (ago !== null && ago < 120 ? " on" : "") + '"></span> ' + (d.last ? "Last update " + (ago < 60 ? ago + " s" : Math.round(ago / 60) + " min") + " ago" : "Waiting for the first position…") + "</span>" +
            '<span class="faint">' + esc(d.sport) + " · started " + esc(clock(d.startedAt)) + " · link ends " + esc(clock(d.expiresAt)) + "</span></div>" +
            (ago !== null && ago > 300 ? '<div class="msg info small" style="margin-top:8px">No update for a while. Their phone may have lost signal or closed the page. If you\'re worried, call them.</div>' : "");
          if (!d.last || !F.mapKit) return;
          var draw2 = function (L) {
            var ll = [d.last.lat, d.last.lng];
            if (line) line.setLatLngs(d.trail); else line = L.polyline(d.trail, { color: F.mapKit.ORANGE, weight: 5, opacity: 0.9 }).addTo(map);
            if (here) here.setLatLng(ll); else here = F.mapKit.dot(L, ll, "#3d8bfd").addTo(map).bindTooltip(esc(who));
            if (ring) { ring.setLatLng(ll); ring.setRadius(d.last.acc || 10); } else ring = L.circle(ll, { radius: d.last.acc || 10, color: "#3d8bfd", weight: 1, fillOpacity: 0.1 }).addTo(map);
            if (!fitted) { map.setView(ll, 16); fitted = true; }
          };
          if (map) draw2(window.L);
          else F.mapKit.make($("#lvMap"), {}).then(function (m) { map = m; draw2(window.L); }).catch(function () {});
        });
      };
      tick(); timer = setInterval(tick, 15000);
    });
    return '<div style="max-width:900px;margin:0 auto"><div class="card" data-lvinfo><div class="skel"></div></div><div class="card map-card" style="margin-top:14px"><div id="lvMap" class="map" aria-label="Map of their live location"></div></div>' +
      '<p class="small faint" style="margin-top:10px">Shared by the person through Hiicrow Fitness. It updates every 15 seconds and stops when they finish. In an emergency, call 112.</p></div>';
  }
  F.page(/^\/fitness\/live\/([\w-]{20,64})$/, viewPage, false);
})();
