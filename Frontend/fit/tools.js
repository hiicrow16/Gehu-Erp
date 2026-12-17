// Hiicrow Fitness phase B pages: import files (GPX, TCX, FIT), possible duplicates, merge, split and undo.
// The server reads and checks every file; this page only sends them and shows what happened.
(function () {
  "use strict";
  var F = window.Fit; if (!F || !F.fmt) return;
  var $ = F.$, esc = F.esc, api = F.api, fmt = F.fmt;
  var day = function (d) { return new Date(d).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }); };
  var size = function (b) { return b > 1048576 ? (b / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB"; };
  function hav(a, b) { var t = Math.PI / 180, s = Math.pow(Math.sin(((b[0] - a[0]) * t) / 2), 2) + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.pow(Math.sin(((b[1] - a[1]) * t) / 2), 2); return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(s))); }
  function dialog(html) {
    var d = document.createElement("dialog"); d.innerHTML = html; document.body.appendChild(d); d.showModal();
    d.addEventListener("close", function () { d.remove(); });
    return d;
  }

  /* ================= import ================= */
  function importPage() {
    F.setTitle("Import activities");
    var me = F.me() || {}, vis = (me.settings || {}).defaultVisibility || "followers";
    F.then(importPage, wireImport);
    return '<div style="max-width:760px;margin:0 auto"><h1>Import activities</h1>' +
      '<form class="card" id="impF"><label class="drop" data-drop><input type="file" name="files" accept=".gpx,.tcx,.fit,.gz,application/gpx+xml" multiple data-impfiles>' +
      '<b>Choose files</b> or drop them here<span class="small muted">GPX, TCX or FIT from your watch, bike computer or another app (also .gz). Up to 25 MB each.</span><span class="small" data-impnames></span></label>' +
      '<div class="two" style="margin-top:14px"><label class="f"><span>Sport</span><select class="in" name="sport"><option value="">Use the sport in the file</option>' + fmt.ALL.map(function (s) { return "<option>" + s + "</option>"; }).join("") + "</select></label>" +
      '<label class="f"><span>Who can see them</span><select class="in" name="visibility">' + [["public", "Everyone"], ["followers", "Followers"], ["private", "Only me"]].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === vis ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></label></div>" +
      '<button class="btn o block" data-impgo disabled>Import</button></form>' +
      '<div class="card" data-impres hidden></div>' +
      '<div class="card flat small muted"><b>What happens to a file</b><br>The server reads the positions and times in it and works out distance, time, pace and climb itself, with the same checks as a phone recording. ' +
      "The file is kept exactly as you uploaded it, and you can download it again from the activity. If a file covers the same time as an activity you already have, you're asked first. Heart rate and power in files are kept in the original for later.</div></div>";
  }
  F.page(/^\/fitness\/import$/, importPage, true);

  function wireImport() {
    var f = $("#impF"); if (!f) return;
    var input = $("[data-impfiles]", f), drop = $("[data-drop]", f), go = $("[data-impgo]", f), names = $("[data-impnames]", f), files = [];
    var pick = function (list) {
      files = Array.prototype.slice.call(list || []).slice(0, 50);
      names.textContent = files.length ? files.length + (files.length === 1 ? " file: " : " files: ") + files.map(function (x) { return x.name; }).join(", ") : "";
      go.disabled = !files.length;
    };
    input.onchange = function () { pick(input.files); };
    ["dragenter", "dragover"].forEach(function (k) { drop.addEventListener(k, function (e) { e.preventDefault(); drop.classList.add("over"); }); });
    ["dragleave", "drop"].forEach(function (k) { drop.addEventListener(k, function () { drop.classList.remove("over"); }); });
    drop.addEventListener("drop", function (e) { e.preventDefault(); pick(e.dataTransfer.files); });
    f.onsubmit = function (e) {
      e.preventDefault();
      if (!files.length) return;
      var res = $("[data-impres]"), list = files.slice(), sport = f.sport.value, vis = f.visibility.value;
      res.hidden = false;
      res.innerHTML = "<h2>Results</h2>" + list.map(function (x, i) { return '<div class="imp-row" data-imp="' + i + '"><div style="flex:1;min-width:0"><b>' + esc(x.name) + '</b> <span class="faint small">' + size(x.size) + '</span><div class="small muted" data-impmsg>Waiting…</div></div></div>'; }).join("");
      F.busy(go, true, "Importing…");
      var i = 0;
      (function next() {
        if (i >= list.length) { F.busy(go, false); input.value = ""; pick([]); return; }
        var k = i++; send(list[k], k, sport, vis, false, next);
      })();
    };
  }
  function send(file, k, sport, vis, force, done) {
    var row = document.querySelector('[data-imp="' + k + '"]'); if (!row) return done && done();
    var m = row.querySelector("[data-impmsg]");
    m.textContent = "Reading…"; row.className = "imp-row";
    var fd = new FormData(); fd.append("file", file, file.name); fd.append("sport", sport); fd.append("visibility", vis); if (force) fd.append("force", "1");
    api("POST", "/activities/import", fd).then(function (d) {
      if (d.success) {
        var a = d.activity; row.classList.add("good");
        m.innerHTML = '✓ <a href="/fitness/activity/' + a.id + '" data-link>' + esc(a.title) + "</a> · " + esc(a.sport) + (a.distanceM ? " · " + esc(fmt.dist(a.distanceM)) : "") + " · " + esc(day(a.startedAt)) + (a.prs && a.prs.length ? ' · <b class="o-ink">Personal best</b>' : "");
      } else if (d.duplicate) {
        row.classList.add("warn");
        m.innerHTML = esc(d.message) + ' <a href="/fitness/activity/' + d.duplicate.id + '" data-link>See it</a>' + (d.same ? "" : ' <button class="btn sm" data-force>Import anyway</button>');
        var b = m.querySelector("[data-force]"); if (b) b.onclick = function () { send(file, k, sport, vis, true); };
      } else { row.classList.add("bad"); m.textContent = d.message; }
      if (done) done();
    });
  }

  /* ================= my activities: possible duplicates and merge ================= */
  var picked = [];
  F.actTools = function () {
    picked = []; F.onLeave(stopMerge); // leaving the page ends merge mode
    var box = $("[data-dups]");
    if (box) api("GET", "/activities/duplicates").then(function (d) {
      if (!box.isConnected || !d.success || !d.pairs.length) return;
      box.innerHTML = '<div class="card flat dup-card"><b>Possible duplicates</b><p class="small muted" style="margin:4px 0 8px">These activities cover the same time. If one is a copy (for example the watch and the phone both recorded), open it and delete it.</p>' +
        d.pairs.slice(0, 5).map(function (p) { return '<div class="small">' + p.map(function (a) { return '<a href="/fitness/activity/' + a.id + '" data-link>' + esc(a.title) + "</a> <span class=\"faint\">(" + esc(a.source === "import" ? "imported" : a.source === "manual" ? "by hand" : "GPS") + ", " + esc(day(a.startedAt)) + ")</span>"; }).join(" and ") + "</div>"; }).join("") + "</div>";
    });
  };
  function mergeBar() {
    var bar = $("[data-mergebar]"); if (!bar) return;
    bar.hidden = false;
    bar.innerHTML = '<div class="card flat spread merge-bar"><span class="small"><b>' + picked.length + ' picked.</b> Tap the activities to join, in any order. Only GPS ones that don\'t overlap.</span><div class="row"><button class="btn sm ghost" data-mergecancel>Cancel</button><button class="btn sm o" data-mergego' + (picked.length < 2 ? " disabled" : "") + ">Merge " + (picked.length >= 2 ? picked.length : "") + "</button></div></div>";
  }
  // in merge mode a tap on a row picks it instead of opening it (runs before the page's link handler)
  document.addEventListener("click", function (e) {
    if (!document.body.classList.contains("merging")) return;
    var r = e.target.closest("[data-actlist] .act-row"); if (!r) return;
    e.preventDefault(); e.stopPropagation();
    var id = r.getAttribute("href").split("/").pop(), i = picked.indexOf(id);
    if (i >= 0) picked.splice(i, 1); else if (picked.length < 10) picked.push(id);
    r.classList.toggle("picked", i < 0); r.setAttribute("aria-pressed", String(i < 0));
    mergeBar();
  }, true);
  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-mergemode]")) { document.body.classList.add("merging"); picked = []; mergeBar(); return; }
    if (e.target.closest("[data-mergecancel]")) { stopMerge(); return; }
    if (e.target.closest("[data-mergego]")) confirmMerge();
  });
  function stopMerge() { document.body.classList.remove("merging"); picked = []; var bar = $("[data-mergebar]"); if (bar) { bar.hidden = true; bar.innerHTML = ""; } document.querySelectorAll(".act-row.picked").forEach(function (r) { r.classList.remove("picked"); }); }
  function confirmMerge() {
    var d = dialog('<form method="dialog" id="mgF"><h2>Merge ' + picked.length + ' activities</h2><div class="m"></div><p class="small muted">They become one activity, joined in time order. The distance, time and climb are worked out again from the GPS points.</p>' +
      '<label class="f"><span>Title</span><input class="in" name="title" maxlength="80" placeholder="Keep the first one\'s title"></label>' +
      '<p class="small muted">The original activities are kept, hidden, so you can undo this. Their kudos and comments stay with them and come back if you undo. The merged one is shown to the smallest group any of them was shown to.</p>' +
      '<div class="row" style="justify-content:flex-end"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn o" value="go">Merge</button></div></form>');
    var f = $("#mgF", d);
    f.addEventListener("submit", function (e) {
      if (e.submitter && e.submitter.value === "cancel") return;
      e.preventDefault();
      var b = f.querySelector("[value=go]"); F.busy(b, true, "Merging…");
      api("POST", "/activities/merge", { ids: picked, title: f.title.value }).then(function (r) {
        F.busy(b, false);
        if (!r.success) return F.msg($(".m", f), r.message);
        d.close(); stopMerge(); F.toast(r.message); F.go("/fitness/activity/" + r.activity.id);
      });
    });
  }

  /* ================= activity page: split, undo, original file ================= */
  F.tools = function (a) {
    var box = $("[data-tools]"); if (!box || !a.mine) return;
    if (a.archived) {
      box.innerHTML = '<div class="card flat archived-note"><b>This activity was ' + (a.replacedBy.length > 1 ? "split in two" : "merged into another one") + ".</b> Only you can see it. It's kept so the change can be undone. " +
        a.replacedBy.map(function (id, i) { return '<a href="/fitness/activity/' + id + '" data-link>' + (a.replacedBy.length > 1 ? "Part " + (i + 1) : "Open the new activity") + "</a>"; }).join(" · ") + "</div>";
      return;
    }
    var btns = [];
    if (a.track) btns.push('<button class="btn sm" data-split>Split</button>');
    if (a.madeBy) btns.push('<button class="btn sm" data-undo>Undo ' + (a.madeBy === "merge" ? "merge" : "split") + "</button>");
    if (a.original) btns.push('<button class="btn sm ghost" data-orig>Download original (' + esc(a.original.format.toUpperCase()) + ", " + size(a.original.size) + ")</button>");
    var note = a.madeBy === "merge" ? "Made by merging " + a.madeFrom.length + " activities." : a.madeBy === "split" ? "Made by splitting an activity in two." : a.original ? "Imported from " + esc(a.original.name) + "." : "";
    if (!btns.length && !note) return;
    box.innerHTML = '<div class="card flat tools-card"><div class="row wrap">' + btns.join("") + "</div>" + (note ? '<p class="small muted" style="margin:8px 0 0">' + note + "</p>" : "") + "</div>";
    box.onclick = function (e) {
      if (e.target.closest("[data-split]")) split(a);
      if (e.target.closest("[data-undo]")) undo(a);
      if (e.target.closest("[data-orig]")) original(a);
    };
  };
  function original(a) {
    var t = F.token();
    fetch((window.API_BASE || "") + "/fitness/activities/" + a.id + "/original", { headers: { Authorization: "Bearer " + t } }).then(function (r) {
      if (!r.ok) return r.json().then(function (d) { F.toast(d.message || "Download failed."); });
      return r.blob().then(function (b) { var x = document.createElement("a"), u = URL.createObjectURL(b); x.href = u; x.download = a.original.name; document.body.appendChild(x); x.click(); x.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 5000); });
    }, function () { F.toast("Can't reach the server."); });
  }
  function undo(a) {
    if (!confirm(a.madeBy === "merge" ? "Undo the merge? The original activities come back, and this merged one is deleted with its kudos, comments and photos." : "Undo the split? The original activity comes back, and both parts are deleted with their kudos, comments and photos.")) return;
    api("POST", "/activities/" + a.id + "/undo").then(function (d) { F.toast(d.message); if (d.success) F.go("/fitness/activity/" + d.restored[0], true); });
  }
  function split(a) {
    // every point with its time and the distance so far
    var pts = [], cum = 0, prev = null;
    a.track.forEach(function (s) { s.forEach(function (p, i) { if (prev && i) cum += hav(prev, p); pts.push({ ll: [p[0], p[1]], t: p[2], d: cum }); prev = p; }); prev = null; });
    if (pts.length < 4) return F.toast("This activity is too short to split.");
    var lats = pts.map(function (p) { return p.ll[0]; }), k = Math.cos((lats[0] * Math.PI) / 180), xs = pts.map(function (p) { return p.ll[1] * k; });
    var x0 = Math.min.apply(0, xs), x1 = Math.max.apply(0, xs), y0 = Math.min.apply(0, lats), y1 = Math.max.apply(0, lats), W = 400, H = 220;
    var sc = Math.min((W - 20) / (x1 - x0 || 1e-9), (H - 20) / (y1 - y0 || 1e-9)), ox = (W - (x1 - x0) * sc) / 2, oy = (H - (y1 - y0) * sc) / 2;
    var X = function (i) { return (ox + (xs[i] - x0) * sc).toFixed(1); }, Y = function (i) { return (H - oy - (lats[i] - y0) * sc).toFixed(1); };
    var path = function (a1, b1) { var s = ""; for (var i = a1; i <= b1; i++) s += (i === a1 ? "M" : "L") + X(i) + " " + Y(i); return s; };
    var d = dialog('<form method="dialog" id="spF" class="split-f"><h2>Split this activity</h2><div class="m"></div>' +
      '<svg viewBox="0 0 ' + W + " " + H + '" class="split-map" aria-hidden="true"><path data-p1/><path data-p2/><circle r="6" data-pt/></svg>' +
      '<label class="f"><span data-sat></span><input type="range" min="1" max="' + (pts.length - 2) + '" value="' + Math.floor(pts.length / 2) + '" data-srange aria-label="Where to split"></label>' +
      '<div class="two small"><div class="split-part one"><b>Part 1</b><div data-s1></div></div><div class="split-part two"><b>Part 2</b><div data-s2></div></div></div>' +
      '<p class="small muted">The original is kept, hidden, so you can undo this. Its kudos and comments stay with it.</p>' +
      '<div class="row" style="justify-content:flex-end"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn o" value="go">Split</button></div></form>');
    var f = $("#spF", d), r = $("[data-srange]", f), last = pts[pts.length - 1];
    var show = function () {
      var i = Number(r.value), p = pts[i];
      $("[data-p1]", f).setAttribute("d", path(0, i)); $("[data-p2]", f).setAttribute("d", path(i, pts.length - 1));
      $("[data-pt]", f).setAttribute("cx", X(i)); $("[data-pt]", f).setAttribute("cy", Y(i));
      $("[data-sat]", f).textContent = "Split at " + fmt.dur(p.t) + " (" + fmt.dist(p.d) + ")";
      $("[data-s1]", f).textContent = fmt.dist(p.d) + " · " + fmt.dur(p.t);
      $("[data-s2]", f).textContent = fmt.dist(last.d - p.d) + " · " + fmt.dur(last.t - p.t);
    };
    r.oninput = show; show();
    f.addEventListener("submit", function (e) {
      if (e.submitter && e.submitter.value === "cancel") return;
      e.preventDefault();
      var b = f.querySelector("[value=go]"); F.busy(b, true, "Splitting…");
      api("POST", "/activities/" + a.id + "/split", { at: pts[Number(r.value)].t }).then(function (x) {
        F.busy(b, false);
        if (!x.success) return F.msg($(".m", f), x.message);
        d.close(); F.toast(x.message); F.go("/fitness/activity/" + x.activities[0].id);
      });
    });
  }
})();
