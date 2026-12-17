/* Academic calendar (/api/calendar): holidays, exam periods and events.
   CAL.view(box, onLoad)  students and teachers: what's coming up, month by month
   CAL.admin(box)         admin: add, change and remove entries
   CAL.offOn("YYYY-MM-DD") the no-class entry for a day (after a load), or null; used to grey out
                           today's classes and to warn before marking attendance on a holiday. */
var CAL = (function () {
  "use strict";
  var API = window.API_BASE, items = [];
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var ymd = function (d) { return String(d).slice(0, 10); };
  var localYmd = function (d) { d = d || new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  var nice = function (s, opt) { return new Date(ymd(s) + "T00:00:00Z").toLocaleDateString("en-IN", Object.assign({ day: "numeric", month: "short", timeZone: "UTC" }, opt || {})); };
  var span = function (e) { return ymd(e.startDate) === ymd(e.endDate) ? nice(e.startDate, { weekday: "short" }) : nice(e.startDate) + " – " + nice(e.endDate); };
  var cls = { Holiday: "h", "Exam period": "x", Event: "e", Other: "o" };
  function call(path, method, body) {
    return fetch(API + "/calendar" + path, { method: method || "GET", headers: { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem("token") }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!d.success) throw new Error(d.message || "Something went wrong."); return d; }); });
  }
  function offOn(day) { day = day || localYmd(); for (var i = 0; i < items.length; i++) { var e = items[i]; if (e.noClasses && ymd(e.startDate) <= day && day <= ymd(e.endDate)) return e; } return null; }
  function fetchAll() { return call("/").then(function (d) { items = d.items; return d; }); }

  function list(arr, adminMode) {
    var months = {};
    arr.forEach(function (e) { var k = ymd(e.startDate).slice(0, 7); (months[k] = months[k] || []).push(e); });
    return Object.keys(months).sort().map(function (k) {
      return '<h3 class="cal-m">' + new Date(k + "-01T00:00:00Z").toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }) + '</h3><ul class="cal-l">' + months[k].map(function (e) {
        var now = offOn() === e || (ymd(e.startDate) <= localYmd() && localYmd() <= ymd(e.endDate));
        return '<li class="' + (now ? "cal-now" : "") + '"><span class="cal-k ' + cls[e.kind] + '">' + esc(e.kind) + '</span><div><b>' + esc(e.title) + "</b><small>" + span(e) + (e.noClasses ? " · no classes" : "") + (e.note ? " · " + esc(e.note) : "") + "</small></div>" +
          (adminMode ? '<span class="cal-a"><button type="button" class="btn o" data-c="edit" data-id="' + e._id + '">Edit</button><button type="button" class="btn o" data-c="del" data-id="' + e._id + '">Remove</button></span>' : "") + "</li>";
      }).join("") + "</ul>";
    }).join("");
  }

  function view(box, onLoad) {
    var past = false;
    function draw(d) {
      var today = localYmd(), up = d.items.filter(function (e) { return past || ymd(e.endDate) >= today; }), off = offOn(today);
      box.innerHTML = (d.term ? '<p class="cal-term">Current term: <b>' + esc(d.term.name) + "</b>, " + nice(d.term.startDate, { year: "numeric" }) + " – " + nice(d.term.endDate, { year: "numeric" }) + "</p>" : "") +
        (off ? '<p class="cal-today">No classes today: <b>' + esc(off.title) + "</b> (" + esc(off.kind.toLowerCase()) + ").</p>" : "") +
        (up.length ? list(up) : '<p class="cal-mut">Nothing in the calendar yet. The admin adds holidays and exam dates.</p>') +
        '<button type="button" class="lnk cal-past" data-c="past">' + (past ? "Hide past entries" : "Show the last 30 days too") + "</button>";
    }
    var last = null;
    box.addEventListener("click", function (e) { if (e.target.closest("[data-c=past]")) { past = !past; draw(last); } });
    function load() { return fetchAll().then(function (d) { last = d; draw(d); if (onLoad) onLoad(d); return d; }).catch(function (e) { box.innerHTML = '<p class="cal-mut">' + esc(e.message) + "</p>"; }); }
    return { load: load };
  }

  function admin(box) {
    var editing = null, arm = null, kinds = ["Holiday", "Exam period", "Event", "Other"];
    function form(e) {
      e = e || {};
      return '<form class="cal-f" novalidate><h3>' + (e._id ? "Change entry" : "Add to the calendar") + '</h3><div class="cal-g">' +
        '<label>Name<input name="title" maxlength="80" value="' + esc(e.title || "") + '" placeholder="e.g. Diwali" required></label>' +
        '<label>Kind<select name="kind">' + kinds.map(function (k) { return "<option" + (k === (e.kind || "Holiday") ? " selected" : "") + ">" + k + "</option>"; }).join("") + "</select></label>" +
        '<label>First day<input type="date" name="startDate" value="' + (e.startDate ? ymd(e.startDate) : "") + '" required></label>' +
        '<label>Last day <small>(blank = one day)</small><input type="date" name="endDate" value="' + (e.endDate ? ymd(e.endDate) : "") + '"></label>' +
        '<label class="cal-wide">Note <small>(optional)</small><input name="note" maxlength="300" value="' + esc(e.note || "") + '"></label>' +
        '<label class="cal-chk"><input type="checkbox" name="noClasses"' + (e._id ? (e.noClasses ? " checked" : "") : " checked") + "> No classes on these days (attendance can't be marked)</label></div>" +
        '<div class="cal-btns"><button class="btn" type="submit">' + (e._id ? "Save changes" : "Add") + "</button>" + (e._id ? '<button type="button" class="btn o" data-c="cancel">Cancel</button>' : "") + '</div><p class="cal-msg" role="status"></p></form>';
    }
    function draw() {
      box.innerHTML = form(editing) + '<div class="cal-list">' + (items.length ? list(items, true) : '<p class="cal-mut">Nothing in the calendar yet.</p>') + "</div>";
      var k = box.querySelector("[name=kind]"), n = box.querySelector("[name=noClasses]");
      if (!editing) k.addEventListener("change", function () { n.checked = k.value !== "Event"; });
    }
    function msg(t, bad) { var m = box.querySelector(".cal-msg"); if (m) { m.textContent = t; m.className = "cal-msg" + (bad ? " bad" : " ok"); } }
    function load() { return call("/?from=" + localYmd(new Date(Date.now() - 120 * 864e5)) + "&to=" + localYmd(new Date(Date.now() + 500 * 864e5))).then(function (d) { items = d.items; draw(); }).catch(function (e) { box.innerHTML = '<p class="cal-mut">' + esc(e.message) + "</p>"; }); }
    box.addEventListener("submit", function (e) {
      e.preventDefault(); var f = e.target, b = f.querySelector("[type=submit]"); b.disabled = true;
      var body = { title: f.title.value, kind: f.kind.value, startDate: f.startDate.value, endDate: f.endDate.value || f.startDate.value, note: f.note.value, noClasses: f.noClasses.checked };
      call(editing ? "/" + editing._id : "/", editing ? "PUT" : "POST", body).then(function () { var was = !!editing; editing = null; return load().then(function () { msg(was ? "Saved." : "Added to the calendar."); }); }).catch(function (er) { b.disabled = false; msg(er.message, true); });
    });
    box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-c]"); if (!b) return;
      if (b.dataset.c === "cancel") { editing = null; draw(); return; }
      var it = items.filter(function (x) { return x._id === b.dataset.id; })[0]; if (!it) return;
      if (b.dataset.c === "edit") { editing = it; draw(); box.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
      if (arm !== it._id) { arm = it._id; b.textContent = "Press again to remove"; return; }
      arm = null; call("/" + it._id, "DELETE").then(load).then(function () { msg("Removed “" + it.title + "”."); }).catch(function (er) { msg(er.message, true); });
    });
    return { load: load };
  }

  return { view: view, admin: admin, offOn: offOn, load: fetchAll, today: localYmd };
})();
