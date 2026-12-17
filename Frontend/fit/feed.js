// Hiicrow Fitness step 5: the feed, other people's activities, kudos, comments, photos, stats and personal records.
// Every number here comes from the server, which works it out from real recordings. Nothing is estimated in the page.
(function () {
  "use strict";
  var F = window.Fit; if (!F || !F.fmt) return;
  var $ = F.$, esc = F.esc, api = F.api, fmt = F.fmt;
  var SVG = function (d) { return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>"; };
  var ICON = {
    kudos: SVG('<path d="M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3Zm0 0 4-8a2 2 0 0 1 2 2v4h5.5a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.3 20H7"/>'),
    chat: SVG('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/>'),
    camera: SVG('<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.5"/>'),
    flag: SVG('<path d="M5 21V4m0 0h11l-2 4 2 4H5"/>'),
    trophy: SVG('<path d="M8 4h8v5a4 4 0 0 1-8 0V4Zm0 2H5a3 3 0 0 0 3 4m8-4h3a3 3 0 0 1-3 4m-4 3v4m-4 3h8l-1-3H9l-1 3Z"/>'),
  };
  var LABEL = { 400: "400 m", 1000: "1 km", 1609: "1 mile", 5000: "5 km", 10000: "10 km", 20000: "20 km", 21097: "Half marathon", 40000: "40 km", 42195: "Marathon", 100000: "100 km", 1500: "1.5 km" };
  var label = function (d) { return LABEL[d] || (d >= 1000 ? d / 1000 + " km" : d + " m"); };
  var signedIn = function () { return !!F.me(); };
  function ago(d) {
    var s = (Date.now() - new Date(d)) / 1000;
    if (s < 60) return "just now"; if (s < 3600) return Math.floor(s / 60) + " min ago"; if (s < 86400) return Math.floor(s / 3600) + " h ago";
    if (s < 7 * 86400) return Math.floor(s / 86400) + " d ago";
    return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }
  var plural = function (n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); };

  /* ---------------- photos are behind sign-in, so they're fetched and shown from memory ---------------- */
  var URLS = [];
  function img(el) {
    var t = F.token(), u = el.getAttribute("data-photo");
    fetch((window.API_BASE || "") + "/fitness" + u, { headers: t ? { Authorization: "Bearer " + t } : {} })
      .then(function (r) { return r.ok ? r.blob() : null; })
      .then(function (b) { if (!b) { el.alt = "Photo not available"; el.classList.add("gone"); return; } var x = URL.createObjectURL(b); URLS.push(x); el.src = x; })
      .catch(function () { el.alt = "Photo not available"; });
  }
  function images(root) { (root || document).querySelectorAll("img[data-photo]:not([src])").forEach(img); }
  function cleanup() { while (URLS.length) URL.revokeObjectURL(URLS.pop()); }
  var photoUrl = function (a, p) { return "/activities/" + a + "/photos/" + p; };

  /* ---------------- one post (feed and profile lists) ---------------- */
  function numbers(a) {
    var n = [];
    if (a.distanceM) n.push(["Distance", fmt.dist(a.distanceM)]);
    n.push([a.source === "gps" ? "Moving time" : "Time", fmt.dur(a.movingSec)]);
    if (a.distanceM) n.push([fmt.PACE[a.sport] || a.sport === "Swim" ? "Pace" : "Speed", fmt.speedOf(a.sport, a.avgSpeed)]);
    if (a.elevGainM) n.push(["Climb", a.elevGainM + " m"]);
    return '<div class="post-nums">' + n.map(function (x) { return "<div><span>" + x[0] + "</span><b>" + esc(x[1]) + "</b></div>"; }).join("") + "</div>";
  }
  function kudosBtn(a) {
    if (a.mine) return '<span class="kudos-n small muted" data-kn="' + a.id + '">' + ICON.kudos + " " + plural(a.kudosCount, "kudos", "kudos") + "</span>";
    return '<button class="btn sm ghost kudos' + (a.kudosByMe ? " on" : "") + '" data-kudos="' + a.id + '" aria-pressed="' + !!a.kudosByMe + '"' + (signedIn() ? "" : " disabled") + ">" + ICON.kudos + ' <span data-kn="' + a.id + '">' + a.kudosCount + "</span><span class=\"sr\"> kudos</span></button>";
  }
  function post(a) {
    var o = a.owner, link = "/fitness/activity/" + a.id;
    var media = (a.preview ? '<a class="post-map" href="' + link + '" data-link aria-label="Map of ' + esc(a.title) + '">' + fmt.outline(a.preview, 600, 220) + "</a>" : "") +
      (a.photos && a.photos.length ? '<a class="post-photo" href="' + link + '" data-link><img data-photo="' + photoUrl(a.id, a.photos[0]) + '" alt="Photo from ' + esc(a.title) + '">' + (a.photos.length > 1 ? '<span class="more">+' + (a.photos.length - 1) + "</span>" : "") + "</a>" : "");
    return '<article class="card post" data-post="' + a.id + '"><div class="row">' + F.avatar(o) + '<div style="flex:1;min-width:0"><a href="/fitness/profile/' + esc(o.username) + '" data-link class="who-name">' + esc(F.nameOf(o)) + '</a><div class="faint small">' + esc(ago(a.startedAt)) + " · " + esc(a.sport) + (a.mine ? " · " + esc(fmt.visName(a.visibility)) : "") + "</div></div></div>" +
      '<h3 class="post-title"><a href="' + link + '" data-link>' + esc(a.title) + "</a></h3>" +
      (a.description ? '<p class="post-desc">' + esc(a.description.length > 220 ? a.description.slice(0, 220) + "…" : a.description) + "</p>" : "") +
      (a.prs && a.prs.length ? '<p class="pr-line">' + ICON.trophy + " Personal best: " + a.prs.map(function (d) { return esc(label(d)); }).join(", ") + "</p>" : "") +
      numbers(a) + (media ? '<div class="post-media' + (a.preview && a.photos && a.photos.length ? " two" : "") + '">' + media + "</div>" : "") +
      '<div class="post-foot">' + kudosBtn(a) + '<a class="btn sm ghost" href="' + link + '#comments" data-link>' + ICON.chat + " " + a.commentCount + '<span class="sr"> comments</span></a></div></article>';
  }
  function list(box, path, empty, older) {
    var go = function (before, add) {
      return api("GET", path + (path.indexOf("?") >= 0 ? "&" : "?") + (before ? "before=" + encodeURIComponent(before) : "")).then(function (d) {
        if (!box.isConnected) return;
        if (!d.success) return F.msg(box, d.message);
        var html = d.items.map(post).join("");
        if (!add) box.innerHTML = d.items.length ? html : empty(d);
        else { var b = box.querySelector("[data-older]"); if (b) b.remove(); box.insertAdjacentHTML("beforeend", html); }
        if (d.more) {
          box.insertAdjacentHTML("beforeend", '<button class="btn block" data-older>' + (older || "Older activities") + "</button>");
          box.querySelector("[data-older]").onclick = function (e) { F.busy(e.currentTarget, true, "Loading…"); go(d.items[d.items.length - 1].startedAt, true); };
        }
        images(box);
      });
    };
    F.onLeave(cleanup);
    return go("", false);
  }

  F.feed = function (box) {
    if (!box) return;
    list(box, "/feed", function (d) {
      return '<div class="card">' + F.empty("people", "Your feed is empty", d.following ? "The people you follow haven't shared any activities with you yet. Record one of your own!" : "Your activities and those of people you follow show up here. Find friends to follow, or record your first activity.",
        '<div class="row wrap" style="justify-content:center"><a class="btn o" href="/fitness/record" data-link>Record an activity</a><a class="btn" href="/fitness/explore" data-link>Find people</a></div>') + "</div>";
    });
  };
  F.userActs = function (box, username) {
    if (!box) return;
    list(box, "/users/" + encodeURIComponent(username) + "/activities", function (d) {
      return '<div class="card">' + F.empty("route", d.hidden ? "Nothing to show" : "No activities yet", d.hidden ? "Their activities aren't shared with you." : "Nothing shared with you yet.", "") + "</div>";
    });
  };

  // kudos from anywhere (feed, lists, activity page)
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-kudos]"); if (!b) return;
    if (!signedIn()) return F.go("/fitness/login?next=" + encodeURIComponent(location.pathname));
    var on = b.getAttribute("aria-pressed") === "true", id = b.dataset.kudos;
    b.disabled = true;
    api(on ? "DELETE" : "POST", "/activities/" + id + "/kudos").then(function (d) {
      b.disabled = false;
      if (!d.success) return F.toast(d.message);
      b.setAttribute("aria-pressed", String(d.kudos)); b.classList.toggle("on", d.kudos);
      document.querySelectorAll('[data-kn="' + id + '"]').forEach(function (n) { n.textContent = n.closest("button") ? d.count : plural(d.count, "kudos", "kudos"); });
      var who = document.querySelector("[data-kwho]"); if (who) who.textContent = d.count ? plural(d.count, "kudos", "kudos") + " · see who" : "No kudos yet";
    });
  });

  /* ---------------- activity page: personal bests, photos, kudos, comments ---------------- */
  F.social = function (a) {
    var box = $("[data-social]"); if (!box) return;
    if (a.archived) { box.innerHTML = ""; return; } // a merged/split original: kept for undo, no kudos or comments
    F.onLeave(cleanup);
    var me = F.me();
    var pr = a.prs && a.prs.length ? '<div class="card pr-card">' + ICON.trophy + "<div><b>Personal best" + (a.prs.length > 1 ? "s" : "") + "</b><div class=\"small muted\">" + (a.mine ? "Your fastest " : "Their fastest ") + a.prs.map(function (d) { return esc(label(d)); }).join(", ") + " so far, when this was saved.</div></div></div>" : "";
    var photos = '<div class="card" data-photos-card' + (!a.mine && !(a.photos || []).length ? " hidden" : "") + '><div class="spread"><h2 style="margin:0">Photos</h2>' +
      (a.mine ? '<label class="btn sm"' + ((a.photos || []).length >= 6 ? " hidden" : "") + ' data-addphoto>' + ICON.camera + ' Add photos<input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden data-photofile></label>' : "") + "</div>" +
      '<div class="photo-grid" data-photos></div>' + (a.mine ? '<p class="small faint" style="margin:8px 0 0">Up to 6. Location data is removed from photos when they upload.</p>' : "") + "</div>";
    var talk = '<div class="card" id="comments"><div class="row wrap">' + kudosBtn(a) + '<button class="link small" data-kwho>' + (a.kudosCount ? plural(a.kudosCount, "kudos", "kudos") + " · see who" : "No kudos yet") + "</button>" +
      (me && !a.mine ? '<button class="btn sm ghost" style="margin-left:auto" data-report="activity" data-id="' + a.id + '">' + ICON.flag + " Report</button>" : "") + "</div>" +
      '<h2 style="margin:18px 0 6px">Comments</h2><div data-comments><div class="skel"></div></div>' +
      (me ? '<form class="comment-f" data-commentf><textarea class="in" name="text" maxlength="500" rows="2" placeholder="Say something nice" aria-label="Write a comment" required></textarea><button class="btn o sm">Post</button></form>'
        : '<p class="small muted"><a href="/fitness/login?next=' + encodeURIComponent(location.pathname) + '" data-link>Sign in</a> to give kudos or comment.</p>') + "</div>";
    box.innerHTML = '<div class="stack">' + pr + photos + talk + "</div>";
    drawPhotos(a);
    comments(a);
    if (location.hash === "#comments") setTimeout(function () { var c = $("#comments"); if (c) c.scrollIntoView(); }, 50);
    var f = $("[data-commentf]");
    if (f) f.onsubmit = function (e) {
      e.preventDefault();
      var b = f.querySelector("button"); F.busy(b, true, "Posting…");
      api("POST", "/activities/" + a.id + "/comments", { text: f.text.value }).then(function (d) {
        F.busy(b, false);
        if (!d.success) return F.toast(d.message);
        f.reset(); comments(a);
      });
    };
    var file = $("[data-photofile]");
    if (file) file.onchange = function () { upload(a, Array.prototype.slice.call(file.files)); file.value = ""; };
    $("[data-kwho]").onclick = function () { whoKudos(a); };
  };
  function drawPhotos(a) {
    var g = $("[data-photos]"); if (!g) return;
    var ps = a.photos || [];
    g.innerHTML = ps.length ? ps.map(function (p) {
      return '<figure><button class="ph" data-big="' + p + '" aria-label="Open photo"><img data-photo="' + photoUrl(a.id, p) + '" alt="Photo from ' + esc(a.title) + '"></button>' + (a.mine ? '<button class="btn sm ghost x" data-delphoto="' + p + '" aria-label="Delete photo">✕</button>' : "") + "</figure>";
    }).join("") : '<p class="small muted" style="margin:6px 0 0">No photos yet.</p>';
    var add = $("[data-addphoto]"); if (add) add.hidden = ps.length >= 6;
    images(g);
    g.onclick = function (e) {
      var big = e.target.closest("[data-big]");
      if (big) { var i = big.querySelector("img"); if (i && i.src) lightbox(i.src, i.alt); return; }
      var del = e.target.closest("[data-delphoto]");
      if (del) {
        if (!confirm("Delete this photo?")) return;
        api("DELETE", "/activities/" + a.id + "/photos/" + del.dataset.delphoto).then(function (d) {
          F.toast(d.message); if (d.success) { a.photos = a.photos.filter(function (x) { return x !== del.dataset.delphoto; }); drawPhotos(a); }
        });
      }
    };
  }
  function upload(a, files) {
    var room = 6 - (a.photos || []).length, add = $("[data-addphoto]");
    if (!files.length) return;
    if (files.length > room) F.toast("Only " + room + " more photo" + (room === 1 ? "" : "s") + " fit. The first " + room + " will be added.");
    files = files.slice(0, room);
    if (add) add.classList.add("busy");
    var i = 0;
    (function next() {
      if (i >= files.length) { if (add) add.classList.remove("busy"); drawPhotos(a); return; }
      var f = files[i++];
      F.toast("Adding photo " + i + " of " + files.length + "…");
      F.shrink(f, 1600).then(function (blob) {
        var fd = new FormData(); fd.append("photo", blob, "photo.jpg");
        return api("POST", "/activities/" + a.id + "/photos", fd);
      }, function () { return { success: false, message: "That photo couldn't be opened. Try a JPG or PNG." }; }).then(function (d) {
        if (!d.success) F.toast(d.message); else a.photos = d.photos;
        next();
      });
    })();
  }
  function lightbox(src, alt) {
    var d = document.createElement("dialog"); d.className = "lightbox";
    d.innerHTML = '<form method="dialog"><img src="' + src + '" alt="' + esc(alt) + '"><button class="btn sm">Close</button></form>';
    document.body.appendChild(d); d.showModal();
    d.addEventListener("click", function (e) { if (e.target === d) d.close(); });
    d.addEventListener("close", function () { d.remove(); });
  }
  function comments(a) {
    var box = $("[data-comments]"); if (!box) return;
    api("GET", "/activities/" + a.id + "/comments").then(function (d) {
      if (!box.isConnected) return;
      if (!d.success) return F.msg(box, d.message);
      var me = F.me();
      box.innerHTML = d.items.length ? d.items.map(function (c) {
        var acts = (c.canDelete ? '<button class="link small" data-delcomment="' + c.id + '">Delete</button>' : "") + (me && c.author.id !== me.id ? '<button class="link small" data-report="comment" data-id="' + c.id + '">Report</button>' : "");
        return '<div class="comment">' + F.avatar(c.author) + '<div style="flex:1;min-width:0"><div><a href="/fitness/profile/' + esc(c.author.username) + '" data-link class="who-name">' + esc(F.nameOf(c.author)) + '</a> <span class="faint small">' + esc(ago(c.at)) + "</span></div>" +
          '<p class="ctext">' + esc(c.text) + "</p>" + (acts ? '<div class="row" style="gap:14px">' + acts + "</div>" : "") + "</div></div>";
      }).join("") : '<p class="small muted" style="margin:0">No comments yet.' + (me ? " Be the first." : "") + "</p>";
      box.onclick = function (e) {
        var del = e.target.closest("[data-delcomment]"); if (!del) return;
        if (!confirm("Delete this comment?")) return;
        api("DELETE", "/activities/" + a.id + "/comments/" + del.dataset.delcomment).then(function (r) { F.toast(r.message); if (r.success) comments(a); });
      };
    });
  }
  function whoKudos(a) {
    api("GET", "/activities/" + a.id + "/kudos").then(function (d) {
      if (!d.success) return F.toast(d.message);
      var dlg = document.createElement("dialog");
      dlg.innerHTML = '<form method="dialog"><h2>Kudos</h2>' + (d.items.length ? d.items.map(function (u) { return '<div class="person">' + F.avatar(u) + '<a href="/fitness/profile/' + esc(u.username) + '" data-link class="who-name" style="flex:1">' + esc(F.nameOf(u)) + "</a></div>"; }).join("") : '<p class="muted">No kudos yet.</p>') +
        '<div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn">Close</button></div></form>';
      document.body.appendChild(dlg); dlg.showModal();
      dlg.addEventListener("click", function (e) { if (e.target.closest("a[data-link]")) dlg.close(); });
      dlg.addEventListener("close", function () { dlg.remove(); });
    });
  }
  // report an activity or a comment
  document.addEventListener("click", function (e) {
    var r = e.target.closest("[data-report]"); if (!r) return;
    var dlg = document.createElement("dialog");
    dlg.innerHTML = '<form method="dialog" id="repF"><h2>Report this ' + (r.dataset.report === "comment" ? "comment" : "activity") + '</h2><div class="m"></div><label class="f"><span>Why?</span><select class="in" name="reason">' +
      [["spam", "Spam or advertising"], ["harassment", "Harassment or bullying"], ["inappropriate", "Inappropriate content"], ["fake", "Fake or impossible activity"], ["other", "Something else"]].map(function (o) { return '<option value="' + o[0] + '">' + o[1] + "</option>"; }).join("") +
      '</select></label><label class="f"><span>More details (optional)</span><textarea class="in" name="details" maxlength="1000"></textarea></label><p class="small muted">The site admins see your report. The person you report doesn\'t see who sent it.</p>' +
      '<div class="row" style="justify-content:flex-end"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn o" value="send">Send report</button></div></form>';
    document.body.appendChild(dlg); dlg.showModal();
    var f = $("#repF", dlg);
    f.addEventListener("submit", function (ev) {
      if (ev.submitter && ev.submitter.value === "cancel") return;
      ev.preventDefault();
      api("POST", "/reports", { type: r.dataset.report, id: r.dataset.id, reason: f.reason.value, details: f.details.value }).then(function (d) { if (!d.success) return F.msg($(".m", f), d.message); dlg.close(); F.toast(d.message); });
    });
    dlg.addEventListener("close", function () { dlg.remove(); });
  });

  /* ---------------- stats and records ---------------- */
  function bars(items, key, name, show) {
    var W = 600, H = 150, P = 22, n = items.length, max = Math.max.apply(0, items.map(function (x) { return x[key]; })) || 1, bw = (W - 8) / n;
    return '<svg class="bars" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(items.map(function (x) { return name(x) + ": " + show(x[key]); }).join("; ")) + '">' +
      items.map(function (x, i) {
        var h = x[key] ? Math.max(3, (x[key] / max) * (H - P - 18)) : 0, X = 4 + i * bw;
        return "<g><title>" + esc(name(x) + ": " + show(x[key]) + (x.n ? " (" + plural(x.n, "activity", "activities") + ")" : "")) + "</title>" +
          '<rect x="' + (X + bw * 0.15).toFixed(1) + '" y="' + (H - P - h).toFixed(1) + '" width="' + (bw * 0.7).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="3"' + (i === n - 1 ? ' class="now"' : "") + "/>" +
          (i % (n > 8 ? 2 : 1) === (n - 1) % (n > 8 ? 2 : 1) ? '<text x="' + (X + bw / 2).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(name(x, true)) + "</text>" : "") + "</g>";
      }).join("") + '<text x="4" y="12" class="max">' + esc(show(max)) + "</text></svg>";
  }
  var MON = function (ym) { return new Date(ym + "-01T12:00:00").toLocaleDateString(undefined, { month: "short" }); };
  var WK = function (d) { return new Date(d + "T12:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" }); };
  function totals(t) {
    return '<div class="post-nums"><div><span>Activities</span><b>' + t.n + "</b></div>" + (t.distanceM ? "<div><span>Distance</span><b>" + esc(fmt.dist(t.distanceM)) + "</b></div>" : "") +
      "<div><span>Time</span><b>" + esc(hours(t.movingSec)) + "</b></div>" + (t.elevGainM ? "<div><span>Climb</span><b>" + Math.round(t.elevGainM) + " m</b></div>" : "") + "</div>";
  }
  var hours = function (s) { s = Math.round(s || 0); var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? h + " h " + m + " min" : m + " min"; };
  var stSport = "";
  F.stats = function (box, username, self) {
    if (!box) return;
    var u = encodeURIComponent(username), q = stSport ? "?sport=" + encodeURIComponent(stSport) : "";
    Promise.all([api("GET", "/users/" + u + "/stats" + q), api("GET", "/users/" + u + "/records")]).then(function (r) {
      if (!box.isConnected) return;
      var s = r[0], rec = r[1];
      if (!s.success) return F.msg(box, s.message);
      if (s.hidden) { box.innerHTML = '<div class="card">' + F.empty("trophy", "Stats aren't shown", "This person keeps their stats to themselves, or their activities aren't shared with you.", "") + "</div>"; return; }
      if (stSport && s.sports.indexOf(stSport) < 0 && s.all.n === 0) stSport = "";
      var useDist = s.weeks.some(function (w) { return w.distanceM; }) || s.months.some(function (m) { return m.distanceM; });
      var key = useDist ? "distanceM" : "movingSec", show = useDist ? function (v) { return fmt.dist(v); } : hours;
      var pick = s.sports.length > 1 ? '<select class="in" data-stsport aria-label="Sport" style="width:auto;height:36px"><option value="">All sports</option>' + s.sports.map(function (x) { return "<option" + (x === stSport ? " selected" : "") + ">" + esc(x) + "</option>"; }).join("") + "</select>" : "";
      var thisWeek = s.weeks[s.weeks.length - 1];
      var html = '<div class="stack"><div class="spread"><h2 style="margin:0">' + (stSport ? esc(stSport) + " stats" : "Stats") + "</h2>" + pick + "</div>" +
        '<div class="card"><h3>This week</h3>' + totals(thisWeek) + "</div>" +
        '<div class="card"><h3>Last 12 weeks <span class="faint small">(' + (useDist ? "distance" : "moving time") + ")</span></h3>" + bars(s.weeks, key, function (w, short) { return short ? WK(w.start) : "Week of " + WK(w.start); }, show) + "</div>" +
        '<div class="card"><h3>Last 12 months</h3>' + bars(s.months, key, function (m, short) { return short ? MON(m.month) : new Date(m.month + "-01T12:00:00").toLocaleDateString(undefined, { month: "long", year: "numeric" }); }, show) + "</div>" +
        '<div class="two-cards"><div class="card"><h3>' + esc(s.year.year) + " so far</h3>" + totals(s.year) +
        (Object.keys(s.year.bySport).length > 1 ? '<div class="by-sport">' + Object.keys(s.year.bySport).map(function (k) { var t = s.year.bySport[k]; return "<div><b>" + esc(k) + '</b><span class="small muted">' + plural(t.n, "activity", "activities") + (t.distanceM ? " · " + esc(fmt.dist(t.distanceM)) : "") + " · " + esc(hours(t.movingSec)) + "</span></div>"; }).join("") + "</div>" : "") + "</div>" +
        '<div class="card"><h3>All time</h3>' + totals(s.all) + (s.all.since ? '<p class="small faint" style="margin:8px 0 0">Since ' + esc(new Date(s.all.since).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })) + "</p>" : "") + "</div></div>" +
        records(rec, self) + "</div>";
      box.innerHTML = html;
      var sel = box.querySelector("[data-stsport]");
      if (sel) sel.onchange = function () { stSport = sel.value; F.stats(box, username, self); };
    });
  };
  function records(rec, self) {
    if (!rec || !rec.success || rec.hidden) return "";
    var body = rec.sports.length ? rec.sports.map(function (s) {
      var rows = s.bests.map(function (b) {
        return "<tr><th scope=\"row\">" + esc(b.label) + "</th><td><b>" + esc(fmt.dur(b.value)) + '</b></td><td class="muted">' + esc(s.sport === "Ride" ? fmt.kmh(b.distance / b.value) : s.sport === "Swim" ? fmt.dur((100 * b.value) / b.distance) + " /100 m" : fmt.pace(b.distance / b.value)) + '</td><td><a href="/fitness/activity/' + b.id + '" data-link>' + esc(new Date(b.at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })) + "</a></td></tr>";
      }).join("");
      var big = [["Longest", s.longest, function (v) { return fmt.dist(v); }], ["Biggest climb", s.climb, function (v) { return v + " m"; }], ["Longest moving time", s.time, hours]].filter(function (x) { return x[1]; }).map(function (x) {
        return "<tr><th scope=\"row\">" + x[0] + "</th><td><b>" + esc(x[2](x[1].value)) + '</b></td><td></td><td><a href="/fitness/activity/' + x[1].id + '" data-link>' + esc(new Date(x[1].at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })) + "</a></td></tr>";
      }).join("");
      return '<div class="rec-sport"><h4>' + esc(s.sport) + '</h4><table class="rec-table"><tbody>' + rows + big + "</tbody></table></div>";
    }).join("") : '<p class="small muted" style="margin:0">' + (self ? "Record a run, ride, walk or hike with GPS and your fastest times show up here." : "No GPS recordings shared with you yet.") + "</p>";
    return '<div class="card"><h3>' + ICON.trophy + " Personal records</h3>" + body + '<p class="small faint" style="margin:10px 0 0">From GPS recordings only, because activities added by hand can\'t be checked. A best time is the fastest stretch of that distance inside one recording.</p></div>';
  }

  // the "this week" box on the dashboard
  F.week = function (box, username) {
    if (!box || !username) return;
    api("GET", "/users/" + encodeURIComponent(username) + "/stats").then(function (s) {
      if (!box.isConnected || !s.success || s.hidden) return;
      var w = s.weeks[s.weeks.length - 1];
      box.innerHTML = '<div class="spread" style="margin-top:14px"><b class="small">This week</b><a class="small" href="/fitness/profile/' + esc(username) + '?tab=stats" data-link>Stats</a></div>' +
        '<div class="small muted" style="margin:4px 0 6px">' + (w.n ? plural(w.n, "activity", "activities") + (w.distanceM ? " · " + esc(fmt.dist(w.distanceM)) : "") + " · " + esc(hours(w.movingSec)) : "Nothing yet this week.") + "</div>" +
        bars(s.weeks.slice(-8), s.weeks.some(function (x) { return x.distanceM; }) ? "distanceM" : "movingSec", function (x, short) { return short ? "" : "Week of " + WK(x.start); }, s.weeks.some(function (x) { return x.distanceM; }) ? function (v) { return fmt.dist(v); } : hours).replace('class="bars"', 'class="bars mini"');
    });
  };
})();
