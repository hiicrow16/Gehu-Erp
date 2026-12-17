/* Event sign-ups, shared by the student dashboard, faculty dashboard and admin panel (styles: events.css).
   Events themselves are notices with the category "Event"; this adds registration on top.
   EVT.student(box, onChange)  upcoming events, register or cancel, see what you attended
   EVT.staff(box)              open sign-ups (limit, closing day, venue), see who registered, mark attendance, CSV */
var EVT = (function () {
  "use strict";
  var API = window.API_BASE;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var tok = function () { return { Authorization: "Bearer " + localStorage.getItem("token") }; };
  function call(method, path, body) {
    var o = { method: method, headers: tok() };
    if (body) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); }
    return fetch(API + path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 401) { location.href = "login.html"; throw new Error("Please sign in again."); }
        if (!r.ok || d.success === false) throw new Error(d.message || "Something went wrong. Try again.");
        return d;
      });
    }, function () { throw new Error("Couldn't reach the server. Check your connection."); });
  }
  function toast(t, bad) {
    var el = document.getElementById("evToast");
    if (!el) { el = document.createElement("div"); el.id = "evToast"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); document.body.appendChild(el); }
    el.textContent = t; el.className = "show" + (bad ? " bad" : ""); clearTimeout(toast.t); toast.t = setTimeout(function () { el.className = ""; }, 4200);
  }
  var U = { timeZone: "UTC" };
  var d = function (x) { return new Date(x).toLocaleDateString("en-IN", Object.assign({ weekday: "short", day: "numeric", month: "short", year: "numeric" }, U)); };
  var iso = function (x) { return x ? new Date(x).toISOString().slice(0, 10) : ""; };
  function dateBox(e) {
    var dt = new Date(e.eventDate);
    return '<div class="ev-date" aria-hidden="true"><b>' + dt.toLocaleDateString("en-IN", Object.assign({ day: "numeric" }, U)) + "</b><span>" + dt.toLocaleDateString("en-IN", Object.assign({ month: "short" }, U)) + "</span></div>";
  }
  function seats(e) {
    if (!e.regOpen) return "";
    return '<span class="ev-tag">' + (e.regCapacity ? (e.spotsLeft ? e.spotsLeft + " of " + e.regCapacity + " places left" : "Full") : e.regCount + " registered") + "</span>" + (e.signupOpen ? '<span class="ev-tag">Sign up by ' + d(e.regCloses) + "</span>" : '<span class="ev-tag off">Sign-ups closed</span>');
  }

  /* ================================================================ STUDENT */
  function student(box, onChange) {
    var items = [];
    function card(e) {
      var m = e.mine, act = "";
      if (m && m.status === "Registered") act = e.past ? (m.attended ? '<span class="ev-st ok">Attended</span>' : '<span class="ev-st off">Registered</span>') : '<span class="ev-st ok">You\'re registered</span>' + '<button type="button" class="btn sm" data-cancel="' + e._id + '">Cancel</button>';
      else if (e.past) act = "";
      else if (e.regOpen && e.signupOpen && (!e.regCapacity || e.spotsLeft)) act = '<button type="button" class="btn pri sm" data-reg="' + e._id + '">' + (m ? "Register again" : "Register") + "</button>";
      else if (e.regOpen && e.signupOpen) act = '<span class="ev-st off">Full</span>';
      return '<article class="ev-card">' + dateBox(e) + '<div class="ev-body"><div class="ev-t"><b>' + esc(e.title) + "</b></div><small>" + d(e.eventDate) + (e.venue ? " · " + esc(e.venue) : "") + '</small><div class="ev-tags">' + seats(e) + "</div>" +
        '<details class="ev-more"><summary>Details</summary><p>' + esc(e.content).replace(/\n/g, "<br>") + '</p></details><div class="ev-act">' + act + "</div></div></article>";
    }
    function draw() {
      var up = items.filter(function (e) { return !e.past; }), past = items.filter(function (e) { return e.past; });
      box.innerHTML = (up.length ? '<div class="ev-list">' + up.map(card).join("") + "</div>" : '<div class="ev-empty">No upcoming events. When one is announced it shows up here.</div>') +
        (past.length ? '<h3 class="ev-h">Events you signed up for</h3><div class="ev-list">' + past.map(card).join("") + "</div>" : "");
    }
    function load() { return call("GET", "/events").then(function (r) { items = r.items; if (onChange) onChange(items); draw(); }, function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + "</div>"; }); }
    box.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.reg) { b.disabled = true; call("POST", "/events/" + b.dataset.reg + "/register").then(function (r) { toast(r.message); load(); }, function (er) { b.disabled = false; toast(er.message, true); load(); }); }
      if (b.dataset.cancel) {
        if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Press again to cancel"; return; }
        b.disabled = true; call("POST", "/events/" + b.dataset.cancel + "/cancel").then(function (r) { toast(r.message); load(); }, function (er) { b.disabled = false; toast(er.message, true); });
      }
    });
    return { load: load };
  }

  /* ================================================================ STAFF */
  function staff(box) {
    var items = [], view = null;
    function drawList() {
      box.innerHTML = '<p class="ev-hint">Events are notices with the type “Event”. Post one under Notices, then open sign-ups for it here.</p>' + (items.length ? '<div class="ev-list">' + items.map(function (e) {
        return '<article class="ev-card">' + dateBox(e) + '<div class="ev-body"><div class="ev-t"><b>' + esc(e.title) + "</b>" + (e.past ? '<span class="ev-tag off">Over</span>' : "") + "</div><small>" + d(e.eventDate) + (e.venue ? " · " + esc(e.venue) : "") + " · for " + esc(e.audience === "all" || e.audience === "public" ? "everyone" : e.audience + "s") + '</small><div class="ev-tags">' + (e.regOpen ? seats(e) + (e.attended ? '<span class="ev-tag">' + e.attended + " attended</span>" : "") : '<span class="ev-tag off">No sign-ups</span>') + "</div>" +
          '<form class="ev-set" data-id="' + e._id + '" novalidate hidden><label>Limit<input name="capacity" type="number" min="0" placeholder="No limit" value="' + (e.regCapacity || "") + '"></label><label>Sign-ups close on<input name="closesOn" type="date" max="' + iso(e.eventDate) + '" value="' + (e.regOpen && e.regCloses ? iso(e.regCloses) : "") + '"></label><label class="grow">Venue<input name="venue" maxlength="120" value="' + esc(e.venue) + '" placeholder="Auditorium, Block A"></label><button class="btn pri sm" type="submit" data-open="1">' + (e.regOpen ? "Save" : "Open sign-ups") + "</button>" + (e.regOpen ? '<button class="btn d sm" type="submit" data-open="0">Stop sign-ups</button>' : "") + "</form>" +
          '<div class="ev-act"><button type="button" class="btn sm" data-setup="' + e._id + '">' + (e.regOpen ? "Sign-up settings" : "Open sign-ups") + "</button>" + (e.regOpen || e.regCount ? '<button type="button" class="btn pri sm" data-list="' + e._id + '">Registrations (' + e.regCount + ")</button>" : "") + "</div></div></article>";
      }).join("") + "</div>" : '<div class="ev-empty">No events in the last 90 days or ahead.</div>');
    }
    function drawRegs() {
      var e = view.event, it = view.items, canMark = new Date(e.eventDate) <= new Date();
      box.innerHTML = '<div class="ev-bar"><button type="button" class="btn sm" data-back>← All events</button>' + (it.length ? '<button type="button" class="btn sm" data-csv>Download CSV</button>' : "") + '</div><h3 class="ev-h">' + esc(e.title) + " · " + d(e.eventDate) + "</h3>" +
        (it.length ? (canMark ? '<div class="ev-bar"><label class="ev-chk"><input type="checkbox" data-all> Select all</label><button type="button" class="btn pri sm" data-mark="1">Mark attended</button><button type="button" class="btn sm" data-mark="0">Mark not attended</button></div>' : '<p class="ev-hint">You can mark attendance on or after the event day.</p>') +
          '<div class="ev-regs">' + it.map(function (r) { var s = r.student; return '<label class="ev-reg">' + (canMark ? '<input type="checkbox" value="' + r._id + '" aria-label="Select ' + esc(s.name) + '">' : "<span></span>") + "<div><b>" + esc(s.name) + "</b><small>" + esc([s.studentId, s.course, s.semester && "sem " + s.semester].filter(Boolean).join(" · ")) + "</small></div>" + (r.attended ? '<span class="ev-st ok">Attended</span>' : "") + "</label>"; }).join("") + "</div>" : '<div class="ev-empty">No one has registered yet.</div>');
    }
    function load() { return call("GET", "/events/manage").then(function (r) { items = r.items; if (view) return openRegs(view.event._id); drawList(); }, function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + "</div>"; }); }
    function openRegs(idv) { return call("GET", "/events/manage/" + idv + "/registrations").then(function (r) { view = { event: r.event, items: r.items }; drawRegs(); }, function (e) { toast(e.message, true); }); }
    box.addEventListener("click", function (e) {
      var t = e.target; if (t.matches("[data-all]")) { box.querySelectorAll(".ev-reg input").forEach(function (c) { c.checked = t.checked; }); return; }
      var b = t.closest("button"); if (!b || b.type === "submit") return;
      if (b.dataset.setup) { var f = box.querySelector('.ev-set[data-id="' + b.dataset.setup + '"]'); f.hidden = !f.hidden; if (!f.hidden) f.capacity.focus(); return; }
      if (b.dataset.list) return openRegs(b.dataset.list);
      if (b.hasAttribute("data-back")) { view = null; load(); return; }
      if (b.hasAttribute("data-csv")) {
        fetch(API + "/events/manage/" + view.event._id + "/export.csv", { headers: tok() }).then(function (r) { if (!r.ok) throw new Error("Couldn't download it."); return r.blob(); }).then(function (bl) { var a = document.createElement("a"); a.href = URL.createObjectURL(bl); a.download = "registrations-" + view.event.title.replace(/\W+/g, "_") + ".csv"; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }).catch(function (er) { toast(er.message, true); });
        return;
      }
      if (b.dataset.mark) {
        var ids = [].map.call(box.querySelectorAll(".ev-reg input:checked"), function (c) { return c.value; });
        if (!ids.length) return toast("Tick the students first.", true);
        b.disabled = true; call("POST", "/events/manage/" + view.event._id + "/attendance", { ids: ids, attended: b.dataset.mark === "1" }).then(function (r) { toast(r.message); openRegs(view.event._id); }, function (er) { b.disabled = false; toast(er.message, true); });
      }
    });
    box.addEventListener("submit", function (e) {
      e.preventDefault(); var f = e.target, btn = e.submitter || f.querySelector("[type=submit]");
      var cap = f.capacity.value.trim();
      if (cap && (!/^\d+$/.test(cap))) { f.capacity.focus(); return toast("The limit is a whole number, or leave it empty for no limit.", true); }
      btn.disabled = true;
      call("POST", "/events/manage/" + f.dataset.id + "/registration", { open: btn.dataset.open === "1", capacity: cap, closesOn: f.closesOn.value, venue: f.venue.value.trim() }).then(function (r) { toast(r.message); load(); }, function (er) { btn.disabled = false; toast(er.message, true); });
    });
    return { load: load };
  }

  return { student: student, staff: staff };
})();
