/* Admin panel → Settings: portal rules that used to need .env edits (routes/settings.js, lib/settings.js).
   PSET.admin(box) — one card per group; each rule shows its allowed range and default, and can be reset. */
var PSET = (function () {
  "use strict";
  var API = window.API_BASE;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  function call(method, path, body) {
    var o = { method: method, headers: { Authorization: "Bearer " + localStorage.getItem("token") } };
    if (body) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); }
    return fetch(API + path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || d.success === false) throw new Error(d.message || "Something went wrong. Try again."); return d; });
    }, function () { throw new Error("Couldn't reach the server. Check your connection."); });
  }
  function admin(box) {
    var groups = [];
    function draw(msg) {
      box.innerHTML = '<p class="sub-note">Rules for the portal\u2019s modules. Changes apply straight away for everyone and are recorded in the audit log.</p>' +
        groups.map(function (g) {
          return '<form class="card ps-card" data-g="' + g.group + '" novalidate><h3>' + esc(g.title) + '</h3><div class="ps-grid">' + g.rules.map(function (r) {
            return '<label><span>' + esc(r.label) + '</span><input name="' + r.key + '" type="number" min="' + r.min + '" max="' + r.max + '" step="1" value="' + r.value + '" required><small>' + esc(r.min + " to " + r.max + " · default " + r.def) + (r.changed ? ' · <button type="button" class="ps-reset" data-k="' + r.key + '">use default</button>' : "") + "</small>" + (r.help ? '<small class="ps-help">' + esc(r.help) + "</small>" : "") + "</label>";
          }).join("") + '</div><div class="ps-acts"><button class="btn pri" type="submit">Save ' + esc(g.title.toLowerCase()) + ' rules</button><span class="ps-msg" role="status" aria-live="polite">' + (msg && msg.g === g.group ? '<span class="' + (msg.bad ? "bad" : "ok") + '">' + esc(msg.t) + "</span>" : "") + "</span></div></form>";
        }).join("");
    }
    function load() { return call("GET", "/settings").then(function (r) { groups = r.groups; draw(); }, function (e) { box.innerHTML = '<p class="empty">' + esc(e.message) + "</p>"; }); }
    function send(g, values, btn) {
      if (btn) btn.disabled = true;
      call("PUT", "/settings/" + g, { values: values }).then(function (r) { groups = r.groups; draw({ g: g, t: r.message }); }, function (e) { if (btn) btn.disabled = false; var m = box.querySelector('[data-g="' + g + '"] .ps-msg'); m.innerHTML = '<span class="bad">' + esc(e.message) + "</span>"; });
    }
    box.addEventListener("click", function (e) { var b = e.target.closest(".ps-reset"); if (!b) return; var v = {}; v[b.dataset.k] = null; send(b.closest("form").dataset.g, v); });
    box.addEventListener("submit", function (e) {
      e.preventDefault(); var f = e.target, values = {}, bad = null;
      [].forEach.call(f.querySelectorAll("input"), function (i) { var n = Number(i.value); if (i.value === "" || !Number.isInteger(n) || n < Number(i.min) || n > Number(i.max)) bad = bad || i; values[i.name] = n; });
      if (bad) { bad.focus(); f.querySelector(".ps-msg").innerHTML = '<span class="bad">' + esc(bad.closest("label").querySelector("span").textContent + ": use a whole number from " + bad.min + " to " + bad.max + ".") + "</span>"; return; }
      send(f.dataset.g, values, f.querySelector("[type=submit]"));
    });
    return { load: load };
  }
  return { admin: admin };
})();
