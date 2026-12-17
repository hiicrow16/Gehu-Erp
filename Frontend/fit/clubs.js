// Hiicrow Fitness Phase F pages: clubs (/fitness/clubs, /fitness/club/<slug>), events (/fitness/event/<id>) with
// RSVPs, the group live map for people going, activities done at an event, and "part of" lines on activities.
(function () {
  "use strict";
  var F = window.Fit; if (!F || !F.fmt) return;
  var $ = F.$, esc = F.esc, api = F.api, fmt = F.fmt;
  var SPORTS = ["Any"].concat(fmt.ALL);
  var opts = function (list, cur) { return list.map(function (s) { return '<option value="' + esc(s) + '"' + (s === cur ? " selected" : "") + ">" + esc(s === "Any" ? "Any sport" : s) + "</option>"; }).join(""); };
  var when = function (d) { return new Date(d).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); };
  var hm = function (min) { return min >= 60 ? Math.round((min / 60) * 10) / 10 + " h" : min + " min"; };
  var pad = function (n) { return (n < 10 ? "0" : "") + n; };
  var localDate = function (d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
  var localTime = function (d) { return pad(d.getHours()) + ":" + pad(d.getMinutes()); };
  function dialog(html) { var d = document.createElement("dialog"); d.innerHTML = html; document.body.appendChild(d); d.showModal(); d.addEventListener("close", function () { d.remove(); }); return d; }
  function formDialog(title, inner, onSave, okText) {
    var d = dialog('<form method="dialog"><h2>' + esc(title) + '</h2><div class="m"></div>' + inner + '<div class="row" style="justify-content:flex-end;margin-top:6px"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn o" value="save">' + esc(okText || "Save") + "</button></div></form>");
    var f = $("form", d);
    f.addEventListener("submit", function (e) {
      if (e.submitter && e.submitter.value === "cancel") return;
      e.preventDefault();
      var b = f.querySelector("[value=save]"); F.busy(b, true, "Saving…");
      onSave(f).then(function (r) { F.busy(b, false); if (!r.success) return F.msg($(".m", f), r.message); d.close(); F.toast(r.message || "Saved"); if (r.go) F.go(r.go); else F.go(location.pathname + location.search, true); });
    });
    return d;
  }
  var reload = function () { F.go(location.pathname + location.search, true); };
  function report(type, id) {
    formDialog("Report", '<label class="f"><span>Why?</span><select class="in" name="reason"><option value="spam">Spam</option><option value="inappropriate">Inappropriate</option><option value="harassment">Harassment</option><option value="fake">Fake</option><option value="other">Something else</option></select></label><label class="f"><span>Details (optional)</span><textarea class="in" name="details" maxlength="1000"></textarea></label>',
      function (f) { return api("POST", "/reports", { type: type, id: id, reason: f.reason.value, details: f.details.value }).then(function (r) { if (r.success) r.go = null; return r; }); }, "Send report");
  }
  function eventRow(e, showClub) {
    var badge = e.status === "cancelled" ? '<span class="tag bad">Cancelled</span>' : e.mine === "going" ? '<span class="tag on">Going</span>' : e.mine === "maybe" ? '<span class="tag">Maybe</span>' : e.full ? '<span class="tag">Full</span>' : "";
    return '<a class="ev-row" href="/fitness/event/' + e.id + '" data-link><div class="ev-date"><b>' + new Date(e.startAt).getDate() + "</b><span>" + esc(new Date(e.startAt).toLocaleDateString(undefined, { month: "short" })) + "</span></div>" +
      '<div class="ev-main"><b>' + esc(e.title) + "</b> " + badge + '<div class="small muted">' + esc(when(e.startAt)) + " · " + esc(e.sport) + (e.meet && e.meet.label ? " · " + esc(e.meet.label) : "") + (showClub && e.club ? " · " + esc(e.club.name) : "") + "</div>" +
      '<div class="small faint">' + e.goingCount + " going" + (e.maybeCount ? " · " + e.maybeCount + " maybe" : "") + (e.capacity ? " · " + e.capacity + " places" : "") + "</div></div></a>";
  }
  function clubCard(c) {
    return '<a class="card club-card" href="/fitness/club/' + esc(c.slug) + '" data-link><div class="club-badge">' + esc(c.name.slice(0, 1).toUpperCase()) + '</div><div style="min-width:0"><b>' + esc(c.name) + "</b>" +
      '<div class="small muted">' + esc(c.sport === "Any" ? "Any sport" : c.sport) + (c.city ? " · " + esc(c.city) : "") + " · " + c.memberCount + " member" + (c.memberCount === 1 ? "" : "s") + "</div>" +
      '<div class="small faint">' + (c.status === "removed" ? "Removed by the site admins" : c.me && c.me.status === "pending" ? "Request sent" : c.me && c.me.role ? (c.me.role === "member" ? "You're a member" : "You're " + (c.me.role === "owner" ? "the owner" : "an admin")) : c.privacy === "open" ? "Anyone can join" : "Join by request") + "</div></div></a>";
  }

  /* ================= /fitness/clubs ================= */
  function clubsPage() {
    F.setTitle("Clubs");
    var q = F.params(), tab = q.get("tab") === "find" ? "find" : "mine";
    var head = '<div class="spread"><h1>Clubs</h1><button class="btn o sm" data-clubnew>Make a club</button></div><div class="tabbar" role="tablist" style="margin-bottom:14px"><a role="tab" aria-selected="' + (tab === "mine") + '" href="/fitness/clubs" data-link>My clubs</a><a role="tab" aria-selected="' + (tab === "find") + '" href="/fitness/clubs?tab=find" data-link>Find clubs</a></div>';
    F.then(clubsPage, function () {
      $("[data-clubnew]").onclick = clubForm.bind(null, null);
      var ff = $("#clubFind"); if (ff) ff.onsubmit = function (e) { e.preventDefault(); F.go("/fitness/clubs?tab=find&q=" + encodeURIComponent(ff.q.value) + "&sport=" + encodeURIComponent(ff.sport.value), true); };
    });
    if (tab === "mine") return api("GET", "/clubs/mine").then(function (d) {
      if (!d.success) return '<div class="msg bad">' + esc(d.message) + "</div>";
      return '<div style="max-width:900px;margin:0 auto">' + head +
        (d.events.length ? '<div class="card"><h2 style="margin-top:0">Coming up</h2>' + d.events.map(function (e) { return eventRow(e, true); }).join("") + "</div>" : "") +
        (d.clubs.length ? '<div class="club-grid">' + d.clubs.map(clubCard).join("") + "</div>" : '<div class="card">' + F.empty("route", "No clubs yet", "Find a club near you to run, ride or walk with others, or make your own.", '<a class="btn o" href="/fitness/clubs?tab=find" data-link>Find clubs</a>') + "</div>") + "</div>";
    });
    var qs = "?q=" + encodeURIComponent(q.get("q") || "") + "&sport=" + encodeURIComponent(q.get("sport") || "");
    return api("GET", "/clubs" + qs).then(function (d) {
      if (!d.success) return '<div class="msg bad">' + esc(d.message) + "</div>";
      return '<div style="max-width:900px;margin:0 auto">' + head +
        '<form class="row wrap" id="clubFind" style="margin-bottom:14px"><input class="in" name="q" placeholder="Club name" value="' + esc(q.get("q") || "") + '" aria-label="Club name" style="flex:1;min-width:160px"><select class="in" name="sport" aria-label="Sport" style="width:auto">' + opts(SPORTS, q.get("sport") || "Any") + '</select><button class="btn">Search</button></form>' +
        (d.clubs.length ? '<div class="club-grid">' + d.clubs.map(clubCard).join("") + "</div>" : '<div class="card">' + F.empty("route", "No clubs found", "Try another name or sport, or make the first one.") + "</div>") + "</div>";
    });
  }
  function clubForm(c) {
    formDialog(c ? "Edit club" : "Make a club",
      '<label class="f"><span>Name</span><input class="in" name="name" maxlength="60" required value="' + esc(c ? c.name : "") + '"></label>' +
      '<label class="f"><span>About (optional)</span><textarea class="in" name="description" maxlength="1000">' + esc(c ? c.description : "") + "</textarea></label>" +
      '<div class="two"><label class="f"><span>Sport</span><select class="in" name="sport">' + opts(SPORTS, c ? c.sport : "Run") + '</select></label><label class="f"><span>City (optional)</span><input class="in" name="city" maxlength="60" value="' + esc(c ? c.city : "") + '" placeholder="Haldwani"></label></div>' +
      '<label class="f"><span>Who can join</span><select class="in" name="privacy"><option value="open"' + (!c || c.privacy === "open" ? " selected" : "") + '>Anyone</option><option value="approval"' + (c && c.privacy === "approval" ? " selected" : "") + ">People you let in</option></select><div class=\"hint\">With \"People you let in\", only members see the members and events.</div></label>",
      function (f) {
        var body = { name: f.name.value, description: f.description.value, sport: f.sport.value, city: f.city.value, privacy: f.privacy.value };
        return api(c ? "PUT" : "POST", c ? "/clubs/" + c.id : "/clubs", body).then(function (r) { if (r.success && !c) r.go = "/fitness/club/" + r.club.slug; return r; });
      }, c ? "Save" : "Make club");
  }

  /* ================= /fitness/club/<slug> ================= */
  function clubPage(key) {
    F.setTitle("Club");
    return api("GET", "/clubs/" + encodeURIComponent(key)).then(function (d) {
      if (!d.success) { F.setTitle("Not found"); return '<div class="card">' + F.empty("route", d.status === 404 ? "That club doesn't exist" : "Couldn't open this club", d.message, '<a class="btn" href="/fitness/clubs?tab=find" data-link>Find clubs</a>') + "</div>"; }
      var c = d.club, me = c.me || {}, signed = !!F.me();
      F.setTitle(c.name);
      var btn = !signed ? '<a class="btn o" href="/fitness/login" data-link>Sign in to join</a>' : c.status === "removed" ? "" :
        me.status === "active" ? (me.role === "owner" ? "" : '<button class="btn" data-clubleave>Leave</button>') :
        me.status === "pending" ? '<button class="btn" data-clubleave>Withdraw request</button>' : '<button class="btn o" data-clubjoin>' + (c.privacy === "open" ? "Join" : "Ask to join") + "</button>";
      var adminBar = me.admin && c.status === "active" ? '<div class="row wrap" style="margin-top:10px"><button class="btn sm o" data-evnew>Add an event</button><button class="btn sm" data-clubedit>Edit club</button>' + (d.requests ? '<button class="btn sm" data-clubreq>' + d.requests + " request" + (d.requests === 1 ? "" : "s") + "</button>" : "") + (me.role === "owner" ? '<button class="btn sm danger" data-clubdel>Delete club</button>' : "") + "</div>" : "";
      F.then(clubPage, function () { wireClub(d); });
      return '<div style="max-width:900px;margin:0 auto" class="stack">' +
        (c.status === "removed" ? '<div class="msg bad">The site admins removed this club, so only you can see it. Reason: ' + esc(c.removedReason || "") + "</div>" : "") +
        '<div class="card"><div class="row" style="align-items:flex-start"><div class="club-badge l">' + esc(c.name.slice(0, 1).toUpperCase()) + '</div><div style="flex:1;min-width:0"><h1 style="margin:0">' + esc(c.name) + "</h1>" +
        '<div class="small muted">' + esc(c.sport === "Any" ? "Any sport" : c.sport) + (c.city ? " · " + esc(c.city) : "") + " · " + c.memberCount + " member" + (c.memberCount === 1 ? "" : "s") + " · " + (c.privacy === "open" ? "anyone can join" : "join by request") + " · made by @" + esc(d.owner.username) + "</div>" +
        (c.description ? '<p style="white-space:pre-line">' + esc(c.description) + "</p>" : "") + '</div><div class="row wrap">' + btn + (signed && me.role !== "owner" && c.status === "active" ? '<button class="btn ghost sm" data-clubreport>Report</button>' : "") + "</div></div>" + adminBar + "</div>" +
        (d.inside ? '<div class="card"><h2 style="margin-top:0">Upcoming events</h2>' + (d.upcoming.length ? d.upcoming.map(function (e) { return eventRow(e); }).join("") : '<p class="muted small">No events planned yet.' + (me.admin ? " Add one for your members." : "") + "</p>") + "</div>" +
          (d.past.length ? '<div class="card"><h2 style="margin-top:0">Past events</h2>' + d.past.map(function (e) { return eventRow(e); }).join("") + "</div>" : "") +
          '<div class="card"><h2 style="margin-top:0">Members</h2><div data-members><div class="skel"></div></div></div>'
          : '<div class="card small muted">Members and events are only shown to people in this club.</div>') + "</div>";
    });
  }
  function wireClub(d) {
    var c = d.club, me = c.me || {}, b;
    var act = function (path, body) { return api("POST", "/clubs/" + c.id + path, body).then(function (r) { F.toast(r.message); if (r.success) reload(); }); };
    if ((b = $("[data-clubjoin]"))) b.onclick = function () { F.busy(b, true); act("/join"); };
    if ((b = $("[data-clubleave]"))) b.onclick = function () { if (confirm(me.status === "pending" ? "Withdraw your request?" : "Leave " + c.name + "?")) act("/leave"); };
    if ((b = $("[data-clubedit]"))) b.onclick = function () { clubForm(c); };
    if ((b = $("[data-clubreport]"))) b.onclick = function () { report("club", c.id); };
    if ((b = $("[data-evnew]"))) b.onclick = function () { eventForm(c, null); };
    if ((b = $("[data-clubdel]"))) b.onclick = function () { if (confirm("Delete " + c.name + " with all its events? This can't be undone.")) api("DELETE", "/clubs/" + c.id).then(function (r) { F.toast(r.message); if (r.success) F.go("/fitness/clubs"); }); };
    if ((b = $("[data-clubreq]"))) b.onclick = function () { members(c, true); };
    if (d.inside) members(c, false);
  }
  function members(c, pending) {
    var me = c.me || {}, box = pending ? null : $("[data-members]");
    api("GET", "/clubs/" + c.id + "/members" + (pending ? "?pending=1" : "")).then(function (d) {
      if (!d.success) { if (box) box.innerHTML = '<p class="small muted">' + esc(d.message) + "</p>"; return; }
      var row = function (m) {
        var right = "";
        if (pending) right = '<div class="row"><button class="btn sm o" data-mem="' + m.id + '" data-act="approve">Let in</button><button class="btn sm" data-mem="' + m.id + '" data-act="decline">Decline</button></div>';
        else if (me.admin && m.role !== "owner" && (!F.me() || m.user.username !== F.me().username)) {
          right = '<select class="in sm" data-mem="' + m.id + '" aria-label="Change @' + esc(m.user.username) + '"><option value="">' + (m.role === "admin" ? "Admin" : "Member") + "</option>" +
            (me.role === "owner" ? (m.role === "admin" ? '<option value="member">Make member</option>' : '<option value="admin">Make admin</option>') + '<option value="owner">Make owner</option>' : "") +
            (m.role === "member" || me.role === "owner" ? '<option value="remove">Remove from club</option>' : "") + "</select>";
        } else right = m.role !== "member" ? '<span class="tag">' + (m.role === "owner" ? "Owner" : "Admin") + "</span>" : "";
        return F.person(m.user, right);
      };
      var html = d.members.length ? d.members.map(row).join("") : '<p class="small muted">' + (pending ? "No requests waiting." : "No one yet.") + "</p>";
      if (pending) { var dl = dialog('<h2>Join requests</h2><div class="stack-s">' + html + '</div><div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" data-close>Close</button></div>'); $("[data-close]", dl).onclick = function () { dl.close(); reload(); }; wireMembers(c, dl); }
      else { box.innerHTML = html; wireMembers(c, box); }
    });
  }
  function wireMembers(c, root) {
    root.addEventListener("click", function (e) { var b = e.target.closest("button[data-mem]"); if (!b) return; F.busy(b, true); api("POST", "/clubs/" + c.id + "/members/" + b.dataset.mem + "/" + b.dataset.act).then(function (r) { F.toast(r.message); var p = b.closest(".person"); if (r.success && p) p.remove(); else F.busy(b, false); }); });
    root.addEventListener("change", function (e) {
      var s = e.target.closest("select[data-mem]"); if (!s || !s.value) return;
      var v = s.value, txt = { owner: "Hand the club over? You'll become an admin.", remove: "Remove them from the club?" }[v];
      if (txt && !confirm(txt)) { s.value = ""; return; }
      api("POST", "/clubs/" + c.id + "/members/" + s.dataset.mem + "/" + v).then(function (r) { F.toast(r.message); reload(); });
    });
  }

  /* ================= event form ================= */
  function eventForm(c, e) {
    var start = e ? new Date(e.startAt) : new Date(Date.now() + 864e5), m = e && e.meet;
    if (!e) { start.setHours(6, 30, 0, 0); }
    var d = formDialog(e ? "Edit event" : "Add an event",
      '<label class="f"><span>Title</span><input class="in" name="title" maxlength="80" required value="' + esc(e ? e.title : "") + '" placeholder="Sunday long run"></label>' +
      '<div class="two"><label class="f"><span>Sport</span><select class="in" name="sport">' + opts(fmt.ALL, e ? e.sport : c.sport !== "Any" ? c.sport : "Run") + '</select></label><label class="f"><span>Lasts about</span><select class="in" name="dur">' + [30, 45, 60, 90, 120, 180, 240, 360, 480, 720].map(function (n) { return '<option value="' + n + '"' + (n === (e ? e.durationMin : 90) ? " selected" : "") + ">" + hm(n) + "</option>"; }).join("") + "</select></label></div>" +
      '<div class="two"><label class="f"><span>Date</span><input class="in" type="date" name="date" required value="' + localDate(start) + '"></label><label class="f"><span>Start time</span><input class="in" type="time" name="time" required value="' + localTime(start) + '"></label></div>' +
      '<label class="f"><span>Where to meet</span><input class="in" name="place" maxlength="120" value="' + esc(m ? m.label || "" : "") + '" placeholder="Main gate, Kathgodam"></label>' +
      '<div class="small muted" style="margin:-4px 0 6px">Tap the map to pin the spot (optional).</div><div id="evPick" class="map" style="height:200px;border-radius:12px;margin-bottom:10px" aria-label="Map to pin the meeting point"></div>' +
      '<div class="two"><label class="f"><span>Route (optional)</span><select class="in" name="route"><option value="">No route</option></select></label><label class="f"><span>Places (0 = no limit)</span><input class="in" type="number" name="cap" min="0" max="1000" value="' + (e ? e.capacity : 0) + '"></label></div>' +
      '<label class="f"><span>Details (optional)</span><textarea class="in" name="description" maxlength="1500">' + esc(e ? e.description || "" : "") + "</textarea></label>",
      function (f) {
        var t = new Date(f.date.value + "T" + f.time.value);
        var body = { title: f.title.value, sport: f.sport.value, durationMin: Number(f.dur.value), startAt: t.getTime(), capacity: Number(f.cap.value || 0), description: f.description.value, route: f.route.value || null,
          meet: f.place.value || pin ? { label: f.place.value, lat: pin ? pin[0] : undefined, lng: pin ? pin[1] : undefined } : null };
        return e ? api("PUT", "/events/" + e.id, body) : api("POST", "/clubs/" + c.id + "/events", body).then(function (r) { if (r.success) r.go = "/fitness/event/" + r.event.id; return r; });
      }, e ? "Save" : "Add event");
    var pin = m && m.lat != null ? [m.lat, m.lng] : null, mk = null;
    api("GET", "/routes/mine").then(function (r) { var s = $("[name=route]", d); if (!r.success || !s) return; s.innerHTML += r.items.map(function (x) { return '<option value="' + x.id + '"' + (e && e.routeId === x.id ? " selected" : "") + ">" + esc(x.name) + " (" + esc(fmt.dist(x.distanceM)) + ")</option>"; }).join(""); });
    if (F.mapKit) F.mapKit.make($("#evPick", d), {}).then(function (map) {
      var L = window.L, setPin = function (ll) { pin = [Math.round(ll[0] * 1e6) / 1e6, Math.round(ll[1] * 1e6) / 1e6]; if (mk) mk.setLatLng(pin); else mk = F.mapKit.dot(L, pin, F.mapKit.ORANGE).addTo(map); };
      map.setView(pin || [29.2183, 79.513], pin ? 15 : 12); if (pin) setPin(pin);
      map.on("click", function (ev) { setPin([ev.latlng.lat, ev.latlng.lng]); });
      setTimeout(function () { map.invalidateSize(); }, 200);
    }).catch(function () {});
  }

  /* ================= /fitness/event/<id> ================= */
  function eventPage(id) {
    F.setTitle("Event");
    var timer = null; F.onLeave(function () { clearInterval(timer); });
    return api("GET", "/events/" + id).then(function (d) {
      if (!d.success) { F.setTitle("Not found"); return '<div class="card">' + F.empty("route", d.status === 404 ? "That event doesn't exist" : "Can't open this event", d.message, '<a class="btn" href="/fitness/clubs" data-link>Clubs</a>') + "</div>"; }
      var e = d.event, me = d.me, over = new Date(e.endAt) < new Date(), off = e.status !== "scheduled";
      F.setTitle(e.title);
      var rs = me.member && !off && !over ? '<div class="row wrap rsvp" role="group" aria-label="Your answer">' + [["going", "Going"], ["maybe", "Maybe"], ["no", "Not going"]].map(function (a) { var on = (me.rsvp || "no") === a[0]; return '<button class="btn' + (on ? " o" : "") + '" aria-pressed="' + on + '" data-rsvp="' + a[0] + '">' + a[1] + "</button>"; }).join("") + "</div>" + (e.full && me.rsvp !== "going" ? '<div class="small muted">It\'s full. Say maybe in case a place opens up.</div>' : "")
        : !me.signedIn ? '<a class="btn o" href="/fitness/login" data-link>Sign in to answer</a>' : !me.member && !off ? '<a class="btn" href="/fitness/club/' + esc(e.club.slug) + '" data-link>Join ' + esc(e.club.name) + " to answer</a>" : "";
      F.then(eventPage, function () { wireEvent(d, function (t) { timer = t; }); });
      return '<div style="max-width:900px;margin:0 auto" class="stack">' +
        (e.status === "cancelled" ? '<div class="msg bad">This event was cancelled.' + (e.reason ? " " + esc(e.reason) : "") + "</div>" : over ? '<div class="msg info">This event is over.</div>' : "") +
        '<div class="card"><div class="small muted"><a href="/fitness/club/' + esc(e.club.slug) + '" data-link>' + esc(e.club.name) + '</a></div><h1 style="margin:4px 0">' + esc(e.title) + "</h1>" +
        '<div class="ev-facts"><div><span>When</span><b>' + esc(when(e.startAt)) + '</b></div><div><span>Lasts about</span><b>' + hm(e.durationMin) + '</b></div><div><span>Sport</span><b>' + esc(e.sport) + "</b></div>" + (e.meet && e.meet.label ? "<div><span>Meet at</span><b>" + esc(e.meet.label) + "</b></div>" : "") + (d.route ? '<div><span>Route</span><b><a href="/fitness/route/' + d.route.id + '" data-link>' + esc(d.route.name) + "</a> · " + esc(fmt.dist(d.route.distanceM)) + "</b></div>" : "") + "</div>" +
        (e.description ? '<p style="white-space:pre-line">' + esc(e.description) + "</p>" : "") +
        '<div class="small muted" style="margin:8px 0">' + e.goingCount + " going" + (e.maybeCount ? " · " + e.maybeCount + " maybe" : "") + (e.capacity ? " · " + e.capacity + " places" : "") + (e.createdBy ? " · added by @" + esc(e.createdBy.username) : "") + "</div>" + rs +
        '<div class="row wrap" style="margin-top:10px">' + (me.canEdit && !off && !over ? '<button class="btn sm" data-evedit>Edit</button><button class="btn sm danger" data-evcancel>Cancel event</button>' : "") + '<button class="btn sm ghost" data-evshare>Share</button>' + (me.signedIn && !me.canEdit ? '<button class="btn sm ghost" data-evreport>Report</button>' : "") + "</div></div>" +
        ((e.meet && e.meet.lat != null) || d.route ? '<div class="card map-card"><div id="evMap" class="map" style="height:300px" aria-label="Map of the meeting point and route"></div></div>' : "") +
        (me.member && (me.rsvp === "going" || me.admin) && !off ? '<div class="card" data-groupcard><h2 style="margin-top:0">Group map</h2><div data-group></div></div>' : "") +
        '<div class="card"><h2 style="margin-top:0">Who\'s coming</h2><div data-people><div class="skel"></div></div></div>' +
        '<div class="card"><h2 style="margin-top:0">Activities from this event</h2><div data-evacts><div class="skel"></div></div></div></div>';
    });
  }
  function wireEvent(d, setTimer) {
    var e = d.event, me = d.me, b;
    document.querySelectorAll("[data-rsvp]").forEach(function (x) { x.onclick = function () { F.busy(x, true); api("POST", "/events/" + e.id + "/rsvp", { answer: x.dataset.rsvp }).then(function (r) { F.toast(r.message); if (r.success) reload(); else F.busy(x, false); }); }; });
    if ((b = $("[data-evedit]"))) b.onclick = function () { eventForm({ id: e.club.id, sport: e.sport }, Object.assign({}, e, { routeId: d.route && d.route.id })); };
    if ((b = $("[data-evcancel]"))) b.onclick = function () { formDialog("Cancel event", '<p>Everyone who answered gets told.</p><label class="f"><span>Why? (optional)</span><input class="in" name="reason" maxlength="300"></label>', function (f) { return api("POST", "/events/" + e.id + "/cancel", { reason: f.reason.value }); }, "Cancel event"); };
    if ((b = $("[data-evreport]"))) b.onclick = function () { report("event", e.id); };
    if ((b = $("[data-evshare]"))) b.onclick = function () { var u = location.origin + "/fitness/event/" + e.id; (navigator.share ? navigator.share({ title: e.title, url: u }) : navigator.clipboard.writeText(u).then(function () { F.toast("Link copied"); })).catch(function () {}); };
    // meeting point and route
    var em = $("#evMap");
    if (em && F.mapKit) F.mapKit.make(em, {}).then(function (map) {
      var L = window.L, bounds = [];
      if (d.route && d.route.path && d.route.path.length > 1) { var line = L.polyline(d.route.path, { color: F.mapKit.ORANGE, weight: 4 }).addTo(map); bounds = bounds.concat(d.route.path); }
      if (e.meet && e.meet.lat != null) { F.mapKit.dot(L, [e.meet.lat, e.meet.lng], "#14a37f").addTo(map).bindTooltip(esc(e.meet.label || "Meet here")); bounds.push([e.meet.lat, e.meet.lng]); }
      if (bounds.length > 1) map.fitBounds(bounds, { padding: [24, 24] }); else map.setView(bounds[0], 15);
    }).catch(function () {});
    // people
    api("GET", "/events/" + e.id + "/people").then(function (p) {
      var box = $("[data-people]"); if (!box) return;
      if (!p.success) { box.innerHTML = '<p class="small muted">' + esc(p.message) + "</p>"; return; }
      box.innerHTML = (p.going.length ? '<h3 class="small">Going (' + p.going.length + ")</h3>" + p.going.map(function (u) { return F.person(u); }).join("") : '<p class="small muted">No one has said they\'re going yet.</p>') +
        (p.maybe.length ? '<h3 class="small">Maybe (' + p.maybe.length + ")</h3>" + p.maybe.map(function (u) { return F.person(u); }).join("") : "");
    });
    // activities
    api("GET", "/events/" + e.id + "/activities").then(function (r) {
      var box = $("[data-evacts]"); if (!box) return;
      box.innerHTML = r.success && r.activities.length ? r.activities.map(function (a) {
        return '<a class="ev-act" href="/fitness/activity/' + a.id + '" data-link>' + F.avatar(a.owner, "s") + '<div style="min-width:0"><b>' + esc(a.title) + '</b><div class="small muted">' + esc(F.nameOf(a.owner)) + " · " + esc(a.sport) + (a.distanceM ? " · " + esc(fmt.dist(a.distanceM)) : "") + (a.movingSec ? " · " + esc(fmt.dur(a.movingSec)) : "") + "</div></div></a>";
      }).join("") : '<p class="small muted">' + (r.success ? "When people who went save their activity, they can link it to this event and it shows up here." : esc(r.message)) + "</p>";
    });
    // group map
    var gb = $("[data-group]"); if (!gb) return;
    if (!d.live.open) { gb.innerHTML = '<p class="small muted">Opens an hour before the start (' + esc(when(d.live.from)) + ") and closes an hour after the end. People going can choose to show where they are while they record.</p>"; return; }
    gb.innerHTML = '<p class="small muted" data-grouptxt>Loading…</p><div id="grpMap" class="map" style="height:320px;border-radius:12px" aria-label="Group map of people sharing their location"></div><div class="small faint" style="margin-top:8px">Only people going see this map, and only those who chose to share are on it. To join in, start recording and tap <b>Share live location</b>, then pick this event.</div><a class="btn sm o" href="/fitness/record" data-link style="margin-top:8px">Go to Record</a>';
    var map = null, layers = [];
    var tick = function () {
      api("GET", "/events/" + e.id + "/live").then(function (r) {
        var t = $("[data-grouptxt]"); if (!t) return;
        if (!r.success) { t.textContent = r.message; return; }
        if (!r.open) { t.textContent = "The group map has closed."; return; }
        t.textContent = r.people.length ? r.people.length + " sharing now: " + r.people.map(function (p) { return F.nameOf(p.user) + (p.me ? " (you)" : "") + " · " + (p.last.ago < 60 ? p.last.ago + " s" : Math.round(p.last.ago / 60) + " min") + " ago"; }).join(", ") : "No one is sharing right now.";
        if (!F.mapKit) return;
        var draw = function () {
          var L = window.L; layers.forEach(function (l) { map.removeLayer(l); }); layers = [];
          var pts = [];
          r.people.forEach(function (p, i) {
            var col = ["#3d8bfd", "#ff5b14", "#14a37f", "#a855f7", "#e0465e", "#eab308"][i % 6];
            if (p.trail.length > 1) layers.push(L.polyline(p.trail, { color: col, weight: 4, opacity: 0.8 }).addTo(map));
            layers.push(F.mapKit.dot(L, [p.last.lat, p.last.lng], col).addTo(map).bindTooltip(esc(F.nameOf(p.user)), { permanent: true, direction: "top", offset: [0, -8] }));
            pts.push([p.last.lat, p.last.lng]);
          });
          if (pts.length && !map._fitOnce) { map._fitOnce = true; if (pts.length > 1) map.fitBounds(pts, { padding: [30, 30], maxZoom: 16 }); else map.setView(pts[0], 15); }
        };
        if (map) draw();
        else F.mapKit.make($("#grpMap"), {}).then(function (m) { map = m; if (!r.people.length) map.setView(e.meet && e.meet.lat != null ? [e.meet.lat, e.meet.lng] : [29.2183, 79.513], 13); draw(); }).catch(function () {});
      });
    };
    tick(); setTimer(setInterval(tick, 15000));
  }

  /* ================= small hooks for other pages ================= */
  // "Part of: <event>" on an activity
  F.eventLine = function (a) {
    var box = $("[data-eventline]"); if (!box || !a.event) return;
    api("GET", "/events/" + a.event).then(function (d) { if (d.success && box.isConnected) box.innerHTML = 'Part of <a href="/fitness/event/' + d.event.id + '" data-link>' + esc(d.event.title) + "</a> · " + esc(d.event.club.name); else box.remove(); });
  };
  // events I'm going to whose group map is open now (Record page)
  F.eventsNow = function () { return F.token() ? api("GET", "/events/now").then(function (d) { return d.success ? d.events : []; }) : Promise.resolve([]); };

  F.page(/^\/fitness\/clubs$/, clubsPage, true);
  F.page(/^\/fitness\/club\/([\w-]{1,80})$/, clubPage, false);
  F.page(/^\/fitness\/event\/([a-f0-9]{24})$/, eventPage, false);
})();
