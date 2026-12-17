// Hiicrow Fitness Phase G pages: the heatmap (/fitness/heatmap), popular routes (Routes → Popular) and importing a
// route from a GPX, TCX or FIT file (Routes → My routes). The heatmap only uses real public activities.
(function () {
  "use strict";
  var F = window.Fit; if (!F || !F.fmt || !F.mapKit) return;
  var $ = F.$, esc = F.esc, api = F.api, fmt = F.fmt;
  var GROUPS = [["all", "All"], ["Run", "Runs"], ["Ride", "Rides"], ["Walk", "Walks and hikes"]];
  var ago = function (d) { var s = (Date.now() - new Date(d).getTime()) / 1000; return s < 3600 ? Math.max(1, Math.round(s / 60)) + " min ago" : s < 86400 ? Math.round(s / 3600) + " h ago" : Math.round(s / 86400) + " days ago"; };
  function where(cb) { // the phone's position if allowed, else Haldwani
    var f = F.mapKit.fix();
    if (f && Date.now() - f.ts < 10 * 60e3) return cb([f.lat, f.lng], "you");
    if (!navigator.geolocation) return cb(F.mapKit.HOME, "Haldwani");
    navigator.geolocation.getCurrentPosition(function (p) { cb([p.coords.latitude, p.coords.longitude], "you"); }, function () { cb(F.mapKit.HOME, "Haldwani"); }, { timeout: 8000, maximumAge: 300000 });
  }

  /* ================= heatmap ================= */
  function heatPage() {
    F.setTitle("Heatmap");
    var q = F.params(), s = GROUPS.some(function (g) { return g[0] === q.get("s"); }) ? q.get("s") : "all";
    var map = null, layer = null, timer = null, seq = 0;
    F.onLeave(function () { clearTimeout(timer); });
    F.then(heatPage, function () {
      var info = $("[data-heatinfo]");
      var load = function () {
        var b = map.getBounds(), n = ++seq;
        api("GET", "/heat?s=" + s + "&bbox=" + [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(function (x) { return x.toFixed(5); }).join(",")).then(function (d) {
          if (n !== seq || !info.isConnected) return;
          if (!d.success) { info.textContent = d.message; return; }
          var L = window.L, i = d.info;
          if (layer) { map.removeLayer(layer); layer = null; }
          var base = i.builtAt ? "Built " + ago(i.builtAt) + " from " + i.activities + " public activit" + (i.activities === 1 ? "y" : "ies") + " by " + i.people + " " + (i.people === 1 ? "person" : "people") + "." : "Not built yet. It's built once a day from public activities.";
          if (d.tooBig) { info.textContent = "Zoom in to see the heatmap. " + base; return; }
          info.textContent = (d.cells.length ? "" : "No public activities here yet. ") + base;
          if (!d.cells.length) return;
          var half = (i.cellM / 111195) / 2, lg = Math.log(1 + d.max), r = L.canvas({ padding: 0.2 });
          layer = L.layerGroup(d.cells.map(function (c) {
            var t = lg ? Math.log(1 + c[2]) / lg : 1;
            return L.rectangle([[c[0] - half, c[1] - half], [c[0] + half, c[1] + half]], { renderer: r, stroke: false, fillColor: t > 0.66 ? "#ffd24a" : t > 0.33 ? "#ff8a1f" : "#ff3d14", fillOpacity: 0.25 + 0.6 * t, interactive: false });
          })).addTo(map);
        });
      };
      F.mapKit.make($("#heatMap"), {}).then(function (m) {
        map = m;
        var lat = Number(q.get("lat")), lng = Number(q.get("lng"));
        if (isFinite(lat) && isFinite(lng) && q.get("lat")) map.setView([lat, lng], 14);
        else { map.setView(F.mapKit.HOME, 13); where(function (ll, who) { if (who === "you") map.setView(ll, 14); }); }
        map.on("moveend", function () { clearTimeout(timer); timer = setTimeout(load, 250); });
        load();
      }).catch(function () {});
    });
    return '<div style="max-width:1100px;margin:0 auto"><div class="spread"><h1>Heatmap</h1><a class="btn sm ghost" href="/fitness/routes?tab=popular" data-link>Popular routes</a></div>' +
      '<div class="tabbar" role="tablist" style="margin-bottom:12px">' + GROUPS.map(function (g) { return '<a role="tab" aria-selected="' + (g[0] === s) + '" href="/fitness/heatmap?s=' + g[0] + '" data-link>' + g[1] + "</a>"; }).join("") + "</div>" +
      '<div class="card map-card"><div id="heatMap" class="map tall" aria-label="Heatmap of where people run, ride and walk"></div></div>' +
      '<div class="row wrap small" style="margin-top:8px;gap:14px"><span class="heat-key"><i style="background:#ff3d14"></i>a few</span><span class="heat-key"><i style="background:#ff8a1f"></i>more</span><span class="heat-key"><i style="background:#ffd24a"></i>most</span><span class="muted" data-heatinfo>Loading…</span></div>' +
      '<p class="small faint">Only activities set to Everyone, from accounts that aren\'t private, are used. If someone hides the start and end of their activities, those 200 m are left out. Followers-only and private activities never are.</p></div>';
  }

  /* ================= popular routes ================= */
  F.popularTab = function (head) { return head + '<div class="card" data-popular><div class="skel"></div><div class="skel"></div></div>'; };
  F.popularWire = function () {
      var box = $("[data-popular]");
      where(function (ll, who) {
        api("GET", "/routes/popular?lat=" + ll[0] + "&lng=" + ll[1] + "&km=50").then(function (d) {
          if (!box.isConnected) return;
          if (!d.success) return F.msg(box, d.message);
          box.innerHTML = '<p class="small muted" style="margin-top:0">Public routes within 50 km of ' + esc(who) + ", by how many people have done them (from their public activities).</p>" +
            (d.items.length ? d.items.map(function (r) { return '<div class="pop-row">' + F.mapKit.routeRow(r) + '<span class="pop-n"><b>' + r.people + "</b> " + (r.people === 1 ? "person" : "people") + (r.awayM != null ? '<br><span class="faint">' + esc(fmt.dist(r.awayM)) + " away</span>" : "") + "</span></div>"; }).join("")
              : F.empty("route", "No popular routes here yet", "When people record an activity while following a public route, it counts here."));
        });
      });
  };

  /* ================= import a route file ================= */
  document.addEventListener("change", function (e) {
    var inp = e.target.closest("[data-rimport]"); if (!inp || !inp.files[0]) return;
    var file = inp.files[0], lab = inp.closest("label");
    if (file.size > 10 * 1024 * 1024) { F.toast("Route files can be up to 10 MB."); inp.value = ""; return; }
    var fd = new FormData(); fd.append("file", file, file.name);
    if (lab) lab.classList.add("busy");
    api("POST", "/routes/import", fd).then(function (d) {
      if (lab) lab.classList.remove("busy"); inp.value = "";
      F.toast(d.message);
      if (d.success) F.go("/fitness/route/" + d.route.id);
    });
  });

  F.page(/^\/fitness\/heatmap$/, heatPage, false);
})();
