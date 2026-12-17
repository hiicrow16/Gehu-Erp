/* Certificates, shared by the student dashboard and the admin panel (styles: certificates.css).
   CERT.student(box, onChange)  ask for a certificate, follow it, print the approved one
   CERT.admin(box, onChange)    approve (with how long it is valid), refuse, revoke, print
   Printed copies carry a QR code that opens verify-cert.html, and say they need the office's seal and signature. */
var CERT = (function () {
  "use strict";
  var API = window.API_BASE;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  function call(method, path, body) {
    var o = { method: method, headers: { Authorization: "Bearer " + localStorage.getItem("token") } };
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
    var el = document.getElementById("ctToast");
    if (!el) { el = document.createElement("div"); el.id = "ctToast"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); document.body.appendChild(el); }
    el.textContent = t; el.className = "show" + (bad ? " bad" : ""); clearTimeout(toast.t); toast.t = setTimeout(function () { el.className = ""; }, 4200);
  }
  var d = function (x) { return new Date(x).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }); };
  var SC = { Pending: "open", Approved: "ok", Rejected: "bad", Cancelled: "off", Revoked: "bad", Expired: "off" };
  var pill = function (s) { return '<span class="ct-st ' + SC[s] + '">' + esc(s === "Pending" ? "Waiting" : s) + "</span>"; };
  var verifyUrl = function (code) { return location.origin + location.pathname.replace(/[^/]*$/, "") + "verify-cert.html#" + code; };
  function qrSvg(text) {
    if (!window.GehuQR) return "";
    var m = window.GehuQR.matrix(text), n = m.length, q = 2, p = "";
    m.forEach(function (row, y) { row.forEach(function (on, x) { if (on) p += "M" + (x + q) + " " + (y + q) + "h1v1h-1z"; }); });
    return '<svg viewBox="0 0 ' + (n + 2 * q) + " " + (n + 2 * q) + '" shape-rendering="crispEdges" role="img" aria-label="QR code to check this certificate"><rect width="100%" height="100%" fill="#fff"/><path d="' + p + '" fill="#000"/></svg>';
  }
  // the wording of each certificate, from the details copied in when it was approved
  function body(c) {
    var s = c.snapshot || {}, cls = esc(s.course) + ", semester " + esc(s.semester), who = "<b>" + esc(s.name) + "</b> (student ID <b>" + esc(s.studentId) + "</b>)";
    var since = s.admissionYear ? " since " + esc(s.admissionYear) : "";
    return {
      bonafide: "This is to certify that " + who + " is a bonafide student of Graphic Era Hill University, Haldwani campus, studying in " + cls + since + ".",
      noc: "This is to certify that " + who + ", a student of " + cls + " at Graphic Era Hill University, Haldwani campus, has no objection from the university for the purpose stated below.",
      character: "This is to certify that " + who + ", a student of " + cls + " at Graphic Era Hill University, Haldwani campus, is known to the university office, and nothing adverse about their conduct is on record.",
      enrolment: "This is to confirm that " + who + " is enrolled in " + cls + " at Graphic Era Hill University, Haldwani campus" + since + ".",
    }[c.type];
  }
  function print(cid) {
    call("GET", "/certificates/" + cid).then(function (r) {
      var c = r.item, el = document.getElementById("ctPrint");
      if (!el) { el = document.createElement("div"); el.id = "ctPrint"; document.body.appendChild(el); }
      el.innerHTML = '<div class="cp-page"><div class="cp-head"><div><small>Graphic Era Hill University · Haldwani campus</small><h2>' + esc(c.typeName) + '</h2></div><div class="cp-no"><small>Certificate no.</small><b>' + esc(c.code) + "</b><small>Issued " + d(c.issuedAt) + "</small></div></div>" +
        (c.addressedTo ? '<p class="cp-to">To: ' + esc(c.addressedTo) + "</p>" : '<p class="cp-to">To whom it may concern</p>') +
        "<p>" + body(c) + '</p><p>Purpose: <b>' + esc(c.purpose) + "</b></p><p>Valid until " + d(c.validUntil) + ".</p>" + (c.note ? "<p>Remark: " + esc(c.note) + "</p>" : "") +
        '<div class="cp-foot"><div class="cp-qr">' + qrSvg(verifyUrl(c.code)) + '</div><div><b>Check this certificate</b><p>Scan the code, or open ' + esc(verifyUrl(c.code).replace(/#.*/, "")) + " and enter <b>" + esc(c.code) + '</b>.</p><p class="cp-warn">Issued through the student-built GEHU portal. It is valid only with the seal and signature of the university office, and only while the check above says it is valid.</p></div><div class="cp-sign"><span></span>Seal and signature<br>University office</div></div></div>' +
        '<div class="cp-acts"><button type="button" class="btn pri" data-cp="print">Print or save as PDF</button><button type="button" class="btn" data-cp="close">Close</button></div>';
      el.className = "on";
      el.onclick = function (e) { var b = e.target.closest("[data-cp]"); if (e.target === el || (b && b.dataset.cp === "close")) el.className = ""; else if (b) { document.body.classList.add("ct-printing"); window.print(); } };
      el.querySelector("[data-cp=print]").focus();
    }).catch(function (e) { toast(e.message, true); });
  }
  window.addEventListener("afterprint", function () { document.body.classList.remove("ct-printing"); });
  document.addEventListener("keydown", function (e) { var el = document.getElementById("ctPrint"); if (e.key === "Escape" && el && el.className) el.className = ""; });

  /* ================================================================ STUDENT */
  function student(box, onChange) {
    var types = null, items = [];
    function draw() {
      box.innerHTML = '<form class="card ct-form" id="ctAsk" novalidate><h3>Ask for a certificate</h3><p class="hint">The admin office checks your details and approves it. Then print it here and take it to the office for the seal and signature.</p><div class="ct-grid">' +
        '<label>Certificate<select name="type"><option value="">Choose…</option>' + types.map(function (t) { return '<option value="' + t.key + '">' + esc(t.name) + "</option>"; }).join("") + '</select></label><label>What it\'s for<input name="purpose" maxlength="200" placeholder="For example: opening a bank account"></label><label class="wide">Addressed to (optional)<input name="addressedTo" maxlength="200" placeholder="For example: The Branch Manager, SBI Haldwani"></label></div><div class="ct-acts"><button class="btn pri" type="submit">Send request</button></div></form>' +
        '<h3 class="ct-h">Your requests</h3>' + (items.length ? '<div class="ct-list">' + items.map(function (c) {
          return '<div class="ct-row"><div><div class="ct-r1"><b>' + esc(c.typeName) + "</b>" + pill(c.status) + "</div><small>" + esc(c.purpose) + " · asked " + d(c.createdAt) + (c.code ? " · " + esc(c.code) : "") + (c.validUntil && c.status !== "Rejected" ? " · valid until " + d(c.validUntil) : "") + "</small>" + (c.note && c.status !== "Approved" ? '<p class="ct-note">Office: ' + esc(c.note) + "</p>" : "") + '</div><div class="ct-act">' +
            (c.status === "Approved" ? '<button type="button" class="btn pri sm" data-print="' + c._id + '">Print</button>' : c.status === "Pending" ? '<button type="button" class="btn sm" data-cancel="' + c._id + '">Cancel</button>' : "") + "</div></div>";
        }).join("") + "</div>" : '<div class="ct-empty">No requests yet.</div>');
    }
    function load() {
      return Promise.all([types ? null : call("GET", "/certificates/types").then(function (r) { types = r.types; }), call("GET", "/certificates/mine").then(function (r) { items = r.items; })]).then(function () {
        if (onChange) onChange(items);
        var keep = box.querySelector("#ctAsk"), v = keep && { t: keep.type.value, p: keep.purpose.value, a: keep.addressedTo.value };
        draw();
        if (v) { var f = box.querySelector("#ctAsk"); f.type.value = v.t; f.purpose.value = v.p; f.addressedTo.value = v.a; }
      }, function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + "</div>"; });
    }
    box.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.print) return print(b.dataset.print);
      if (b.dataset.cancel) { b.disabled = true; call("POST", "/certificates/" + b.dataset.cancel + "/cancel").then(function (r) { toast(r.message); load(); }, function (er) { b.disabled = false; toast(er.message, true); }); }
    });
    box.addEventListener("submit", function (e) {
      e.preventDefault(); var f = e.target, btn = f.querySelector("[type=submit]");
      if (!f.type.value) { f.type.focus(); return toast("Choose which certificate you need.", true); }
      if (f.purpose.value.trim().length < 5) { f.purpose.focus(); return toast("Say what it's for, like “opening a bank account”.", true); }
      btn.disabled = true;
      call("POST", "/certificates", { type: f.type.value, purpose: f.purpose.value.trim(), addressedTo: f.addressedTo.value.trim() }).then(function (r) { toast(r.message); f.reset(); btn.disabled = false; load(); }, function (er) { btn.disabled = false; toast(er.message, true); });
    });
    return { load: load };
  }

  /* ================================================================ ADMIN */
  function admin(box, onChange) {
    var f = { status: "Pending", q: "" }, items = [], defDays = 180;
    function draw() {
      box.innerHTML = '<div class="ct-bar"><input type="search" data-f="q" placeholder="Search student, ID, code or purpose" aria-label="Search certificates" value="' + esc(f.q) + '"><select data-f="status" aria-label="Status">' + [["Pending", "Waiting"], ["Approved", "Approved"], ["Rejected", "Refused"], ["Revoked", "Revoked"], ["Cancelled", "Cancelled"], ["", "All"]].map(function (x) { return '<option value="' + x[0] + '"' + (f.status === x[0] ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + "</select></div>" +
        (items.length ? '<div class="ct-list">' + items.map(function (c) {
          var s = c.student || {};
          return '<div class="ct-row"><div><div class="ct-r1"><b>' + esc(c.typeName) + "</b>" + pill(c.status) + "</div><small><b>" + esc(s.name) + "</b> · " + esc([s.studentId, s.course, s.semester && "sem " + s.semester].filter(Boolean).join(" · ")) + "</small><small>For: " + esc(c.purpose) + (c.addressedTo ? " · to " + esc(c.addressedTo) : "") + " · asked " + d(c.createdAt) + (c.code ? " · " + esc(c.code) : "") + "</small>" + (c.note ? '<p class="ct-note">' + esc(c.note) + "</p>" : "") +
            (c.status === "Pending" ? '<form class="ct-dec" data-id="' + c._id + '" novalidate><label>Valid for (days)<input name="validDays" type="number" min="7" max="730" value="' + defDays + '"></label><label class="grow">Remark or reason<input name="note" maxlength="500" placeholder="Needed to refuse; optional to approve"></label><button class="btn pri sm" type="submit" data-act="approve">Approve</button><button class="btn d sm" type="submit" data-act="reject">Refuse</button></form>' : "") +
            (c.status === "Approved" ? '<form class="ct-dec" data-id="' + c._id + '" novalidate><label class="grow">Reason to revoke<input name="note" maxlength="500" placeholder="Shown to anyone checking the code"></label><button class="btn d sm" type="submit" data-act="revoke">Revoke</button></form>' : "") +
            '</div><div class="ct-act">' + (c.status === "Approved" ? '<button type="button" class="btn sm" data-print="' + c._id + '">Print</button>' : "") + "</div></div>";
        }).join("") + "</div>" : '<div class="ct-empty">' + (f.status === "Pending" && !f.q ? "No requests waiting." : "Nothing matches.") + "</div>");
    }
    function load() {
      return call("GET", "/certificates?status=" + encodeURIComponent(f.status) + "&q=" + encodeURIComponent(f.q)).then(function (r) { items = r.items; defDays = r.validDays || 180; if (onChange) onChange(r.pending); draw(); }, function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + "</div>"; });
    }
    var typing;
    box.addEventListener("input", function (e) { if (e.target.dataset.f !== "q") return; f.q = e.target.value; clearTimeout(typing); typing = setTimeout(function () { load().then(function () { var n = box.querySelector('[data-f="q"]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); }, 300); });
    box.addEventListener("change", function (e) { if (e.target.dataset.f === "status") { f.status = e.target.value; load(); } });
    box.addEventListener("click", function (e) { var b = e.target.closest("[data-print]"); if (b) print(b.dataset.print); });
    box.addEventListener("submit", function (e) {
      e.preventDefault(); var fm = e.target, act = (e.submitter || fm.querySelector("[type=submit]")).dataset.act, btn = e.submitter;
      var note = fm.note.value.trim();
      if (act !== "approve" && note.length < 3) { fm.note.focus(); return toast(act === "revoke" ? "Say why it's revoked. Anyone checking the code will see this." : "Say why, so the student knows what to do.", true); }
      if (act === "revoke" && !fm.dataset.sure) { fm.dataset.sure = "1"; btn.textContent = "Press again to revoke"; return; }
      if (btn) btn.disabled = true;
      call("POST", "/certificates/" + fm.dataset.id + "/" + act, { note: note, validDays: fm.validDays ? fm.validDays.value : undefined }).then(function (r) { toast(r.message); load(); }, function (er) { if (btn) btn.disabled = false; toast(er.message, true); });
    });
    return { load: load };
  }

  return { student: student, admin: admin, print: print };
})();
