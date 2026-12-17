/* Fees, shared by the student dashboard and the admin panel (styles: fees.css).
   FEE.student(box, onChange)   what I owe, what I paid, printable receipts
   FEE.admin(box, onChange)     bill fees, record payments the office received, waive, cancel, export
   Online payment isn't built: the server says so (GET /fees/gateway) and this never takes payment details. */
var FEE = (function () {
  "use strict";
  var API = window.API_BASE;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var tok = function () { return "Bearer " + localStorage.getItem("token"); };
  var gw = null;

  function call(method, path, body) {
    var o = { method: method, headers: { Authorization: tok() } };
    if (body) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); }
    return fetch(API + path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 401) { location.href = "login.html"; throw new Error("Please sign in again."); }
        if (!r.ok || d.success === false) throw new Error(d.message || "Something went wrong. Try again.");
        return d;
      });
    }, function () { throw new Error("Couldn't reach the server. Check your connection."); });
  }
  var gateway = function () { return gw ? Promise.resolve(gw) : call("GET", "/fees/gateway").then(function (d) { gw = d; return d; }); };
  var inr = function (p) { var n = (p || 0) / 100; return "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
  var dateU = function (d) { return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); };
  var today = function () { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  var iso = function (d) { return new Date(d).toISOString().slice(0, 10); };
  var rs = function (p) { return (p / 100).toFixed(p % 100 ? 2 : 0); };
  var SC = { Paid: "ok", Waived: "ok", "Partly paid": "part", Unpaid: "open", Overdue: "late", Cancelled: "off" };
  var pill = function (s) { return '<span class="fe-st ' + SC[s] + '">' + esc(s) + "</span>"; };
  function toast(t, bad) {
    var el = document.getElementById("feToast");
    if (!el) { el = document.createElement("div"); el.id = "feToast"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); document.body.appendChild(el); }
    el.textContent = t; el.className = "show" + (bad ? " bad" : ""); clearTimeout(toast.t); toast.t = setTimeout(function () { el.className = ""; }, 4200);
  }
  function busy(btn, on) { if (btn) btn.disabled = on; }
  var bar = function (f) { var t = f.amount || 1; return '<div class="fe-bar" aria-hidden="true"><i style="width:' + Math.min(100, f.paid / t * 100) + '%"></i><i class="w" style="width:' + Math.min(100, f.waived / t * 100) + '%"></i></div>'; };

  // a printable receipt (only the receipt prints). Says plainly it is the portal's record.
  function printReceipt(pid) {
    call("GET", "/fees/receipt/" + pid).then(function (d) {
      var r = d.receipt, s = r.student || {}, f = r.fee || {};
      var el = document.getElementById("feReceipt");
      if (!el) { el = document.createElement("div"); el.id = "feReceipt"; document.body.appendChild(el); }
      el.innerHTML = '<div class="fr-card"><div class="fr-h"><div><b>Fee payment receipt</b><small>GEHU student portal · Haldwani campus</small></div><div class="fr-no"><small>Receipt no.</small><b>' + esc(r.receiptNo) + "</b></div></div>" +
        (r.voided ? '<p class="fr-void">CANCELLED' + (r.voidReason ? ": " + esc(r.voidReason) : "") + "</p>" : "") +
        '<dl><div><dt>Student</dt><dd>' + esc(s.name) + "</dd></div><div><dt>Student ID</dt><dd>" + esc(s.studentId) + "</dd></div>" + (s.course ? "<div><dt>Class</dt><dd>" + esc(s.course) + (s.semester ? ", semester " + s.semester : "") + "</dd></div>" : "") +
        "<div><dt>For</dt><dd>" + esc(f.title || "Fee") + (f.category ? " (" + esc(f.category) + ")" : "") + "</dd></div><div><dt>Paid on</dt><dd>" + dateU(r.paidAt) + "</dd></div><div><dt>Paid by</dt><dd>" + esc(r.method) + (r.reference ? " · ref. " + esc(r.reference) : "") + '</dd></div><div class="fr-amt"><dt>Amount</dt><dd>' + inr(r.amount) + "</dd></div>" +
        (f.title ? "<div><dt>Still due on this fee</dt><dd>" + inr(f.due) + "</dd></div>" : "") + "</dl>" +
        '<p class="fr-note">This is a record from the student-built GEHU portal, made when the accounts office entered the payment. It is not an official university receipt. Keep the receipt the accounts office gave you.</p>' +
        '<div class="fr-acts"><button type="button" class="btn pri" data-fr="print">Print</button><button type="button" class="btn" data-fr="close">Close</button></div></div>';
      el.className = "on";
      el.onclick = function (e) { var b = e.target.closest("[data-fr]"); if (e.target === el || (b && b.dataset.fr === "close")) el.className = ""; else if (b) { document.body.classList.add("fe-printing"); window.print(); } };
      el.querySelector("[data-fr=print]").focus();
    }).catch(function (e) { toast(e.message, true); });
  }
  window.addEventListener("afterprint", function () { document.body.classList.remove("fe-printing"); });
  document.addEventListener("keydown", function (e) { var el = document.getElementById("feReceipt"); if (e.key === "Escape" && el && el.className) el.className = ""; });

  function payTable(pays, adminView) {
    if (!pays.length) return '<div class="fe-empty">No payments recorded yet.</div>';
    return '<div class="fe-tw"><table class="fe-t"><thead><tr><th>Date</th><th>Receipt</th><th>For</th><th>Paid by</th><th class="r">Amount</th><th></th></tr></thead><tbody>' + pays.map(function (p) {
      return '<tr class="' + (p.voided ? "void" : "") + '"><td>' + dateU(p.paidAt) + '</td><td class="mono">' + esc(p.receiptNo) + "</td><td>" + esc(p.feeTitle) + "</td><td>" + esc(p.method) + (p.reference ? "<small>" + esc(p.reference) + "</small>" : "") + '</td><td class="r"><b>' + inr(p.amount) + "</b>" + (p.voided ? "<small>Cancelled" + (p.voidReason ? ": " + esc(p.voidReason) : "") + "</small>" : "") + '</td><td class="r nw"><button type="button" class="btn sm" data-rc="' + p._id + '">Receipt</button>' + (adminView && !p.voided ? ' <button type="button" class="btn sm d" data-void="' + p._id + '">Cancel</button>' : "") + "</td></tr>";
    }).join("") + "</tbody></table></div>";
  }
  function tiles(list) { return '<div class="fe-tiles">' + list.map(function (x) { return '<div class="fe-tile ' + (x[3] || "") + '"><span>' + x[0] + "</span><b>" + x[1] + "</b><small>" + (x[2] || "&nbsp;") + "</small></div>"; }).join("") + "</div>"; }

  /* ================================================================ STUDENT */
  function student(box, onChange) {
    box.addEventListener("click", function (e) { var b = e.target.closest("[data-rc]"); if (b) printReceipt(b.dataset.rc); });
    function load() {
      return Promise.all([gateway(), call("GET", "/fees/mine")]).then(function (r) {
        var g = r[0], d = r[1], t = d.totals, live = d.items.filter(function (f) { return f.status !== "Cancelled"; });
        if (onChange) onChange(d);
        var open = live.filter(function (f) { return f.due > 0; }), done = live.filter(function (f) { return f.due === 0; });
        var card = function (f) {
          return '<div class="fe-fee ' + (f.status === "Overdue" ? "late" : "") + '"><div class="fe-f1"><span class="fe-cat">' + esc(f.category) + "</span>" + pill(f.status) + '</div><b class="fe-ft">' + esc(f.title) + '</b><div class="fe-amt"><span>' + inr(f.amount) + "</span>" + (f.due > 0 ? '<span class="fe-due">' + inr(f.due) + " due by " + dateU(f.dueDate) + "</span>" : '<span class="fe-ok">Nothing due</span>') + "</div>" + bar(f) +
            '<small class="fe-sm">Paid ' + inr(f.paid) + (f.waived ? " · waived " + inr(f.waived) + (f.waiveReason ? " (" + esc(f.waiveReason) + ")" : "") : "") + (f.note ? " · " + esc(f.note) : "") + "</small></div>";
        };
        box.innerHTML = '<div class="fe-gw"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v12H3zM3 10h18M7 15h4"/></svg><div><b>How to pay</b><span>' + esc(g.message) + "</span></div></div>" +
          tiles([["Still due", inr(t.due), t.overdueCount ? t.overdueCount + " overdue: " + inr(t.overdue) : "nothing overdue", t.overdue ? "late" : ""], ["Paid so far", inr(t.paid), d.payments.filter(function (p) { return !p.voided; }).length + " payment(s)"], ["Total billed", inr(t.billed), t.waived ? inr(t.waived) + " waived" : ""]]) +
          (live.length ? "" : '<div class="fe-empty"><b>No fees on record.</b><span>When the accounts office bills a fee, it shows up here with its due date.</span></div>') +
          (open.length ? '<h3 class="fe-h">To pay</h3><div class="fe-fees">' + open.map(card).join("") + "</div>" : "") +
          (done.length ? '<h3 class="fe-h">Paid</h3><div class="fe-fees">' + done.map(card).join("") + "</div>" : "") +
          '<h3 class="fe-h">Payment history</h3>' + payTable(d.payments, false) +
          '<p class="fe-foot">Figures come from what the accounts office has entered. If a payment you made isn\'t here, take your bank or office receipt to the accounts office.</p>';
        return d;
      }, function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + "</div>"; });
    }
    return { load: load };
  }

  /* ================================================================ ADMIN */
  function admin(box, onChange) {
    var courses = null, f = { status: "outstanding", course: "", semester: "", category: "", q: "" }, acct = null;
    function opts(list, cur) { return list.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (String(cur) === String(x[0]) ? " selected" : "") + ">" + esc(x[1]) + "</option>"; }).join(""); }
    var sems = function () { var a = []; for (var i = 1; i <= 12; i++) a.push([i, "Semester " + i]); return a; };
    function prep() { return Promise.all([gateway(), courses ? courses : call("GET", "/courses").then(function (d) { courses = d.courses; return courses; })]); }

    function list() {
      acct = null;
      var q = Object.keys(f).filter(function (k) { return f[k]; }).map(function (k) { return k + "=" + encodeURIComponent(f[k]); }).join("&");
      return Promise.all([prep(), call("GET", "/fees/summary"), call("GET", "/fees?" + q)]).then(function (r) {
        var g = r[0][0], s = r[1], d = r[2], t = s.totals;
        if (onChange) onChange(s);
        box.innerHTML = '<div class="fe-gw ' + (g.keysFound ? "" : "warn") + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v12H3zM3 10h18M7 15h4"/></svg><div><b>Online payment: not available</b><span>' + esc(g.adminNote) + " Record money the office receives with “Record payment”; each gets a receipt number.</span></div></div>" +
          tiles([["Outstanding", inr(t.due), s.students + " student(s) owe money", ""], ["Overdue", inr(t.overdue), t.overdueCount + " fee(s) past their due date", t.overdue ? "late" : ""], ["Collected, last 30 days", inr(s.collected30), s.payments30 + " payment(s)", ""], ["Billed in all", inr(t.billed), inr(t.paid) + " paid · " + inr(t.waived) + " waived", ""]]) +
          '<div class="fe-bar2"><input type="search" data-f="q" placeholder="Search student name or ID" aria-label="Search by student" value="' + esc(f.q) + '">' +
          '<select data-f="status" aria-label="Status">' + opts([["outstanding", "Money still due"], ["Overdue", "Overdue"], ["Unpaid", "Unpaid"], ["Partly paid", "Partly paid"], ["Paid", "Paid"], ["Waived", "Waived"], ["Cancelled", "Cancelled"], ["", "All (not cancelled)"]], f.status) + "</select>" +
          '<select data-f="course" aria-label="Course">' + opts([["", "All courses"]].concat(courses.map(function (c) { return [c._id, c.name]; })), f.course) + "</select>" +
          '<select data-f="semester" aria-label="Semester">' + opts([["", "All semesters"]].concat(sems()), f.semester) + "</select>" +
          '<select data-f="category" aria-label="Category">' + opts([["", "All kinds"]].concat(g.categories.map(function (c) { return [c, c]; })), f.category) + "</select>" +
          '<button type="button" class="btn pri" data-go="bill">Bill a fee</button><button type="button" class="btn" data-go="csv">Export CSV</button></div>' +
          (d.items.length ? '<div class="fe-tw"><table class="fe-t"><thead><tr><th>Student</th><th>Fee</th><th>Due date</th><th class="r">Amount</th><th class="r">Paid</th><th class="r">Due</th><th>Status</th><th></th></tr></thead><tbody>' + d.items.map(function (x) {
            var st = x.student || {};
            return '<tr><td><button type="button" class="fe-link" data-acct="' + st._id + '">' + esc(st.name) + "</button><small>" + esc([st.studentId, st.course, st.semester && "sem " + st.semester].filter(Boolean).join(" · ")) + "</small></td><td>" + esc(x.title) + "<small>" + esc(x.category) + "</small></td><td>" + dateU(x.dueDate) + '</td><td class="r">' + inr(x.amount) + '</td><td class="r">' + inr(x.paid) + (x.waived ? "<small>+" + inr(x.waived) + " waived</small>" : "") + '</td><td class="r"><b>' + inr(x.due) + "</b></td><td>" + pill(x.status) + '</td><td class="r nw">' + (x.due > 0 ? '<button type="button" class="btn sm pri" data-pay="' + x._id + '" data-acc="' + st._id + '">Record payment</button>' : "") + "</td></tr>";
          }).join("") + "</tbody></table></div>" + (d.more ? '<p class="fe-foot">Showing the first 500. Narrow the filters, or export the CSV for everything.</p>' : "") : '<div class="fe-empty"><b>Nothing matches.</b><span>' + (f.status === "outstanding" && !f.q && !f.course ? "No money is due right now. Use “Bill a fee” to bill a class or one student." : "Try other filters.") + "</span></div>");
      }, function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + "</div>"; });
    }

    function bill() {
      prep().then(function (r) {
        var g = r[0];
        box.innerHTML = '<button type="button" class="fe-back" data-go="list">← All fees</button><form class="card fe-form" id="feBill" novalidate><h3>Bill a fee</h3><p class="hint">Bill a whole class or one student. A student who already has a fee with the same name is skipped, so nobody is billed twice.</p>' +
          '<div class="fe-seg" role="radiogroup" aria-label="Who to bill"><label><input type="radio" name="to" value="class" checked> A whole class</label><label><input type="radio" name="to" value="student"> One student</label></div>' +
          '<div class="fe-grid"><label data-for="class">Course<select name="course"><option value="">Choose…</option>' + opts(courses.map(function (c) { return [c._id, c.name]; }), "") + '</select></label><label data-for="class">Semester<select name="semester"><option value="">Choose…</option>' + opts(sems(), "") + '</select></label>' +
          '<label data-for="student" hidden>Student ID<input name="studentId" maxlength="40" autocomplete="off" placeholder="For example 2301234"></label>' +
          '<label class="wide">Name of the fee<input name="title" maxlength="120" placeholder="For example: Semester 3 tuition 2026"></label>' +
          "<label>Kind<select name=\"category\">" + opts(g.categories.map(function (c) { return [c, c]; }), "Tuition") + '</select></label><label>Amount (₹)<input name="amount" inputmode="decimal" placeholder="45000"></label><label>Due date<input type="date" name="dueDate"></label>' +
          '<label class="wide">Note for the student (optional)<input name="note" maxlength="500" placeholder="For example: pay at the accounts office, Block A"></label></div>' +
          '<div class="fe-acts"><button class="btn pri" type="submit">Bill</button><button class="btn" type="button" data-go="list">Cancel</button></div></form>';
        var fm = box.querySelector("#feBill");
        var sync = function () { var who = fm.querySelector("[name=to]:checked").value; fm.querySelectorAll("[data-for]").forEach(function (l) { l.hidden = l.dataset.for !== who; }); };
        fm.querySelectorAll("[name=to]").forEach(function (x) { x.onchange = sync; });
        // any change after the "check the details" step asks for a fresh confirmation
        var reset = function () { if (fm.dataset.sure) { delete fm.dataset.sure; fm.querySelector("[type=submit]").textContent = "Bill"; } };
        fm.addEventListener("input", reset); fm.addEventListener("change", reset);
        fm.course.focus();
      });
    }

    function account(sid, focusFee) {
      return Promise.all([prep(), call("GET", "/fees/student/" + sid)]).then(function (r) {
        var d = r[1], s = d.student, t = d.totals; acct = sid;
        var feeRow = function (x) {
          var live = x.status !== "Cancelled";
          return '<details class="fe-acc"' + (focusFee === x._id ? " open" : "") + ' data-fee="' + x._id + '"><summary><div><b>' + esc(x.title) + "</b><small>" + esc(x.category) + " · due " + dateU(x.dueDate) + "</small></div><div class=\"r\">" + inr(x.amount) + "<small>" + (x.due ? inr(x.due) + " due" : "nothing due") + "</small></div>" + pill(x.status) + "</summary>" +
            (live ? (x.due > 0 ? '<form class="fe-pay" data-act="pay" novalidate><h4>Record a payment the office received</h4><div class="fe-grid"><label>Amount (₹)<input name="amount" inputmode="decimal" value="' + rs(x.due) + '"></label><label>Paid by<select name="method">' + opts(gw.methods.map(function (m) { return [m, m]; }), "Cash") + '</select></label><label>Reference no.<input name="reference" maxlength="80" placeholder="UPI / bank / cheque number"></label><label>Paid on<input type="date" name="paidAt" value="' + today() + '" max="' + today() + '"></label><label class="wide">Note (optional)<input name="note" maxlength="300"></label></div><div class="fe-acts"><button class="btn pri" type="submit">Record payment</button></div></form>' : "") +
              '<form class="fe-edit" data-act="edit" novalidate><h4>Change this fee</h4><div class="fe-grid"><label>Name<input name="title" maxlength="120" value="' + esc(x.title) + '"></label><label>Amount (₹)<input name="amount" inputmode="decimal" value="' + rs(x.amount) + '"></label><label>Due date<input type="date" name="dueDate" value="' + iso(x.dueDate) + '"></label><label>Waived (₹)<input name="waived" inputmode="decimal" value="' + rs(x.waived) + '"></label><label class="wide">Why it is waived<input name="waiveReason" maxlength="300" value="' + esc(x.waiveReason) + '" placeholder="Scholarship, concession…"></label></div><div class="fe-acts"><button class="btn" type="submit">Save changes</button></div></form>' +
              (x.paid === 0 ? '<form class="fe-cancel" data-act="cancel" novalidate><h4>Cancel this fee</h4><div class="fe-row"><input name="reason" maxlength="300" placeholder="Why, for example: billed by mistake" aria-label="Why the fee is cancelled"><button class="btn d" type="submit">Cancel fee</button></div></form>' : '<p class="hint">Money has been paid towards this fee, so it can\'t be cancelled. Cancel the payment below first, or waive what is left.</p>')
              : '<p class="hint">Cancelled' + (x.cancelReason ? ": " + esc(x.cancelReason) : "") + "</p>") + "</details>";
        };
        box.innerHTML = '<button type="button" class="fe-back" data-go="list">← All fees</button><div class="card fe-who"><div><h3>' + esc(s.name) + "</h3><small>" + esc([s.studentId, s.course, s.semester && "semester " + s.semester, s.email, s.phone].filter(Boolean).join(" · ")) + "</small></div></div>" +
          tiles([["Still due", inr(t.due), t.overdueCount ? inr(t.overdue) + " overdue" : "nothing overdue", t.overdue ? "late" : ""], ["Paid", inr(t.paid), ""], ["Waived", inr(t.waived), ""], ["Billed", inr(t.billed), ""]]) +
          '<h3 class="fe-h">Fees</h3>' + (d.items.length ? d.items.map(feeRow).join("") : '<div class="fe-empty">No fees billed to this student.</div>') +
          '<h3 class="fe-h">Payments</h3>' + payTable(d.payments, true) +
          '<form class="card fe-voidf" data-act="void" hidden novalidate><h4>Cancel receipt <span class="mono" id="feVoidNo"></span></h4><p class="hint">Use this only for a payment recorded by mistake or one that bounced. The amount goes back to what is due, and the receipt stays on record as cancelled.</p><div class="fe-row"><input name="reason" maxlength="300" placeholder="Why, for example: cheque bounced" aria-label="Why the payment is cancelled"><button class="btn d" type="submit">Cancel payment</button><button class="btn" type="button" data-go="novoid">Keep it</button></div></form>';
        var open = focusFee && box.querySelector('[data-fee="' + focusFee + '"] .fe-pay input');
        if (open) { open.focus(); open.select(); }
      }, function (e) { toast(e.message, true); list(); });
    }

    var vf = function (fm, n) { return fm[n] ? fm[n].value.trim() : undefined; };
    box.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.rc) return printReceipt(b.dataset.rc);
      if (b.dataset.acct) return account(b.dataset.acct);
      if (b.dataset.pay) return account(b.dataset.acc, b.dataset.pay);
      if (b.dataset.void) { var v = box.querySelector(".fe-voidf"); v.hidden = false; v.dataset.pid = b.dataset.void; box.querySelector("#feVoidNo").textContent = b.closest("tr").querySelector(".mono").textContent; v.reason.value = ""; v.reason.focus(); return; }
      var go = b.dataset.go;
      if (go === "list") list(); else if (go === "bill") bill(); else if (go === "novoid") box.querySelector(".fe-voidf").hidden = true;
      else if (go === "csv") {
        busy(b, true);
        fetch(API + "/fees/export.csv?status=" + encodeURIComponent(f.status === "outstanding" ? "outstanding" : ""), { headers: { Authorization: tok() } }).then(function (r) { if (!r.ok) throw new Error("The export didn't work. Try again."); return r.blob(); })
          .then(function (bl) { var a = document.createElement("a"); a.href = URL.createObjectURL(bl); a.download = "fees-" + today() + ".csv"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000); })
          .catch(function (er) { toast(er.message, true); }).then(function () { busy(b, false); });
      }
    });
    var typing;
    box.addEventListener("input", function (e) { if (e.target.dataset.f !== "q") return; f.q = e.target.value; clearTimeout(typing); typing = setTimeout(function () { list().then(function () { var n = box.querySelector('[data-f="q"]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }); }, 350); });
    box.addEventListener("change", function (e) { var k = e.target.dataset.f; if (k && k !== "q") { f[k] = e.target.value; list(); } });
    box.addEventListener("submit", function (e) {
      var fm = e.target, btn = fm.querySelector("[type=submit]"); e.preventDefault();
      var fail = function (er) { busy(btn, false); toast(er.message, true); };
      if (fm.id === "feBill") {
        var to = fm.querySelector("[name=to]:checked").value, body = { to: to, title: vf(fm, "title"), category: vf(fm, "category"), amount: vf(fm, "amount"), dueDate: vf(fm, "dueDate"), note: vf(fm, "note") };
        if (to === "class") { if (!body.course && !(body.course = vf(fm, "course"))) { fm.course.focus(); return toast("Choose the course.", true); } body.semester = vf(fm, "semester"); if (!body.semester) { fm.semester.focus(); return toast("Choose the semester.", true); } }
        else { body.studentId = vf(fm, "studentId"); if (!body.studentId) { fm.studentId.focus(); return toast("Enter the student's ID.", true); } }
        if (!body.title || body.title.length < 3) { fm.title.focus(); return toast("Give the fee a name.", true); }
        if (!/^[\d,]+(\.\d{1,2})?$/.test(body.amount || "")) { fm.amount.focus(); return toast("Enter the amount in rupees, like 45000 or 1500.50.", true); }
        if (!body.dueDate) { fm.dueDate.focus(); return toast("Choose the due date.", true); }
        var label = to === "class" ? fm.course.selectedOptions[0].text + ", semester " + body.semester : body.studentId;
        if (!fm.dataset.sure) { fm.dataset.sure = "1"; btn.textContent = "Confirm: bill " + label + " ₹" + body.amount; return toast("Check the details, then press the button again to bill."); }
        busy(btn, true);
        return call("POST", "/fees", body).then(function (d) { toast(d.message); f.status = "outstanding"; list(); }, function (er) { delete fm.dataset.sure; btn.textContent = "Bill"; fail(er); });
      }
      var fee = fm.closest("[data-fee]"), fid = fee && fee.dataset.fee, act = fm.dataset.act;
      if (act === "pay") {
        var p = { amount: vf(fm, "amount"), method: vf(fm, "method"), reference: vf(fm, "reference"), paidAt: vf(fm, "paidAt"), note: vf(fm, "note") };
        if (!/^[\d,]+(\.\d{1,2})?$/.test(p.amount)) { fm.amount.focus(); return toast("Enter the amount in rupees.", true); }
        if (p.method !== "Cash" && (p.reference || "").length < 3) { fm.reference.focus(); return toast("Enter the UPI, card, bank or cheque reference number.", true); }
        busy(btn, true);
        call("POST", "/fees/" + fid + "/payments", p).then(function (d) { toast(d.message); account(acct).then(function () { printReceipt(d.payment._id); }); }, fail);
      } else if (act === "edit") {
        var w = vf(fm, "waived");
        busy(btn, true);
        call("PATCH", "/fees/" + fid, { title: vf(fm, "title"), amount: vf(fm, "amount"), dueDate: vf(fm, "dueDate"), waived: w === "" ? "0" : w, waiveReason: vf(fm, "waiveReason") }).then(function (d) { toast(d.message); account(acct, fid); }, fail);
      } else if (act === "cancel") {
        if (vf(fm, "reason").length < 3) { fm.reason.focus(); return toast("Say why the fee is cancelled.", true); }
        busy(btn, true); call("POST", "/fees/" + fid + "/cancel", { reason: vf(fm, "reason") }).then(function (d) { toast(d.message); account(acct); }, fail);
      } else if (act === "void") {
        if (vf(fm, "reason").length < 3) { fm.reason.focus(); return toast("Say why this payment is being cancelled.", true); }
        busy(btn, true); call("POST", "/fees/payments/" + fm.dataset.pid + "/void", { reason: vf(fm, "reason") }).then(function (d) { toast(d.message); account(acct); }, fail);
      }
    });
    return { load: function () { return acct ? account(acct) : list(); }, list: list };
  }

  return { student: student, admin: admin, receipt: printReceipt, inr: inr };
})();
