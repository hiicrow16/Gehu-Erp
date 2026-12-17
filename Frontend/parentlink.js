/* Student side of the parent view: make, copy and cancel read-only links for a parent or guardian.
   PLINK.student(box). The link is shown once, right after it is made (only a hash is kept on the server). */
var PLINK = (function () {
  "use strict";
  var API = window.API_BASE;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var day = function (d) { return new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }); };
  function call(path, method, body) {
    return fetch(API + "/parent" + path, { method: method || "GET", headers: { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem("token") }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!d.success) throw new Error(d.message || "Something went wrong."); return d; }); });
  }
  function student(box) {
    var fresh = null, arm = null;
    function draw(d) {
      var full = d.items.length >= d.max;
      box.innerHTML = (fresh ? '<div class="par-new"><b>Send this link to your parent.</b> It is shown only now; copy it before you leave this page.<div class="par-copy"><input readonly value="' + esc(fresh) + '" aria-label="Parent link"><button type="button" class="btn" data-a="copy">Copy</button></div></div>' : "") +
        (d.items.length ? '<ul class="par-list">' + d.items.map(function (l) {
          return '<li><div><b>' + esc(l.label || "Parent link") + '</b><small>Works until ' + day(l.expiresAt) + " · " + (l.views ? "opened " + l.views + " time" + (l.views === 1 ? "" : "s") + (l.lastSeenAt ? ", last " + day(l.lastSeenAt) : "") : "not opened yet") + '</small></div><button type="button" class="btn o" data-a="cancel" data-id="' + l._id + '">' + (arm === l._id ? "Press again to cancel" : "Cancel link") + "</button></li>";
        }).join("") + "</ul>" : '<p class="hint">No parent links yet.</p>') +
        (full ? '<p class="hint">You have ' + d.max + " links, the most at once. Cancel one to make another.</p>" :
          '<form class="par-form" novalidate><label>Who is it for? <small>(optional)</small><input name="label" maxlength="40" placeholder="e.g. Father"></label><label>Works for<select name="days"><option value="7">7 days</option><option value="30" selected>30 days</option><option value="90">90 days</option></select></label><button class="btn" type="submit">Make link</button></form>') +
        '<p class="par-msg" role="status"></p>';
    }
    function msg(t, bad) { var m = box.querySelector(".par-msg"); if (m) { m.textContent = t; m.className = "par-msg" + (bad ? " bad" : ""); } }
    function load() { return call("/links").then(draw).catch(function (e) { box.innerHTML = '<p class="hint">' + esc(e.message) + "</p>"; }); }
    box.addEventListener("submit", function (e) {
      e.preventDefault(); var f = e.target, b = f.querySelector("button"); b.disabled = true;
      call("/links", "POST", { label: f.label.value, days: Number(f.days.value) })
        .then(function (d) { fresh = location.origin + location.pathname.replace(/[^/]*$/, "") + "parent.html#" + d.token; arm = null; return load(); })
        .catch(function (er) { b.disabled = false; msg(er.message, true); });
    });
    box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-a]"); if (!b) return;
      if (b.dataset.a === "copy") {
        var i = box.querySelector(".par-copy input"); i.select();
        (navigator.clipboard ? navigator.clipboard.writeText(i.value) : Promise.reject()).then(function () { b.textContent = "Copied"; }, function () { document.execCommand("copy"); b.textContent = "Copied"; });
      } else if (b.dataset.a === "cancel") {
        if (arm !== b.dataset.id) { arm = b.dataset.id; b.textContent = "Press again to cancel"; return; }
        b.disabled = true; call("/links/" + b.dataset.id, "DELETE").then(function () { arm = null; return load(); }).then(function () { msg("Link cancelled. It no longer opens."); }).catch(function (er) { b.disabled = false; msg(er.message, true); });
      }
    });
    load();
    return { load: load };
  }
  return { student: student };
})();
