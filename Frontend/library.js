/* Library, shared by the student dashboard and the admin panel (styles: library.css).
   LIB.student(box, onChange)  my books (due dates, renew, fines so far), my queue places, the catalogue
   LIB.admin(box, onChange)    loans (return, lost), lend a book, queue, catalogue (add, edit, remove, CSV import)
   The server (/api/library) checks every rule again. */
var LIB = (function () {
  "use strict";
  var API = window.API_BASE;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var tok = function () { return "Bearer " + localStorage.getItem("token"); };
  function call(method, path, body) {
    var o = { method: method, headers: { Authorization: tok() } };
    if (body) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); }
    return fetch(API + path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.status === 401) { location.href = "login.html"; throw new Error("Please sign in again."); }
        if (!r.ok || d.success === false) { var e = new Error(d.message || "Something went wrong. Try again."); e.data = d; throw e; }
        return d;
      });
    }, function () { throw new Error("Couldn't reach the server. Check your connection."); });
  }
  var inr = function (p) { return "₹" + ((p || 0) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 }); };
  var dU = function (d) { return new Date(d).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); };
  var daysLeft = function (d) { var t = new Date(); t = Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()); var x = new Date(d); x = Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()); return Math.round((x - t) / 864e5); };
  function toast(t, bad) {
    var el = document.getElementById("lbToast");
    if (!el) { el = document.createElement("div"); el.id = "lbToast"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); document.body.appendChild(el); }
    el.textContent = t; el.className = "show" + (bad ? " bad" : ""); clearTimeout(toast.t); toast.t = setTimeout(function () { el.className = ""; }, 4500);
  }
  var busy = function (b, on) { if (b) b.disabled = on; };
  var cover = function (b) { var h = 0; for (var i = 0; i < b.title.length; i++) h = (h * 31 + b.title.charCodeAt(i)) % 360; return '<span class="lb-cov" style="--h:' + h + '" aria-hidden="true">' + esc(b.title.replace(/[^A-Za-z0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join("").toUpperCase()) + "</span>"; };
  var tabs = function (list, on) { return '<div class="lb-tabs" role="tablist">' + list.map(function (t) { return '<button type="button" role="tab" aria-selected="' + (t[0] === on) + '" data-tab="' + t[0] + '">' + esc(t[1]) + (t[2] ? " <em>" + t[2] + "</em>" : "") + "</button>"; }).join("") + "</div>"; };
  var avail = function (b) { return b.available > 0 ? '<span class="lb-av ok">' + b.available + " of " + b.copies + " on the shelf</span>" : '<span class="lb-av no">' + (b.copies ? "All " + b.copies + " out" : "No copies") + "</span>"; };
  var opt = function (list, cur) { return list.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (String(cur) === String(x[0]) ? " selected" : "") + ">" + esc(x[1]) + "</option>"; }).join(""); };

  // catalogue search, used by both views
  function catalogue(st, mine) {
    var c = st.cat || { items: [], categories: [], page: 1, pages: 1, total: 0 };
    return '<div class="lb-bar"><input type="search" data-c="q" placeholder="Search title, author, ISBN or subject" aria-label="Search the catalogue" value="' + esc(st.q) + '"><select data-c="category" aria-label="Subject">' + opt([["", "All subjects"]].concat(c.categories.map(function (x) { return [x, x]; })), st.category) + '</select><label class="lb-chk"><input type="checkbox" data-c="available"' + (st.available ? " checked" : "") + "> On the shelf now</label></div>" +
      '<p class="lb-count">' + c.total + " book" + (c.total === 1 ? "" : "s") + (st.q ? " match “" + esc(st.q) + "”" : " in the catalogue") + "</p>" +
      (c.items.length ? '<div class="lb-books">' + c.items.map(function (b) { return '<div class="lb-book">' + cover(b) + '<div class="lb-bi"><b>' + esc(b.title) + "</b><small>" + esc([b.authors, b.year, b.publisher].filter(Boolean).join(" · ")) + '</small><div class="lb-tags"><span>' + esc(b.category) + "</span>" + (b.shelf ? "<span>Shelf " + esc(b.shelf) + "</span>" : "") + (b.isbn ? '<span class="mono">ISBN ' + esc(b.isbn) + "</span>" : "") + "</div>" + avail(b) + "</div>" + mine(b) + "</div>"; }).join("") + "</div>" : '<div class="lb-empty"><b>No books found.</b><span>' + (c.total || st.q || st.category ? "Try other words or subjects." : "The library hasn't added its catalogue yet.") + "</span></div>") +
      (c.pages > 1 ? '<div class="lb-pages"><button type="button" class="btn" data-page="' + (c.page - 1) + '"' + (c.page <= 1 ? " disabled" : "") + '>← Previous</button><span>Page ' + c.page + " of " + c.pages + '</span><button type="button" class="btn" data-page="' + (c.page + 1) + '"' + (c.page >= c.pages ? " disabled" : "") + ">Next →</button></div>" : "");
  }
  function catLoad(st) {
    var q = "q=" + encodeURIComponent(st.q || "") + "&category=" + encodeURIComponent(st.category || "") + (st.available ? "&available=1" : "") + "&page=" + (st.page || 1);
    return call("GET", "/library/books?" + q).then(function (d) { st.cat = d; return d; });
  }
  function catWire(box, st, redraw) {
    var typing;
    box.addEventListener("input", function (e) { if (e.target.dataset.c !== "q") return; st.q = e.target.value; st.page = 1; clearTimeout(typing); typing = setTimeout(function () { catLoad(st).then(function () { redraw(); var n = box.querySelector('[data-c="q"]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, function (er) { toast(er.message, true); }); }, 300); });
    box.addEventListener("change", function (e) { var k = e.target.dataset.c; if (!k || k === "q") return; st[k] = e.target.type === "checkbox" ? e.target.checked : e.target.value; st.page = 1; catLoad(st).then(redraw, function (er) { toast(er.message, true); }); });
    box.addEventListener("click", function (e) { var p = e.target.closest("[data-page]"); if (p && !p.disabled) { st.page = +p.dataset.page; catLoad(st).then(function () { redraw(); box.scrollIntoView({ block: "start" }); }); } });
  }

  /* ================================================================ STUDENT */
  function student(box, onChange) {
    var tab = "mine", mine = null, st = { q: "", category: "", available: false, page: 1 };
    function draw() {
      var n = mine ? mine.loans.length : 0, r = mine ? mine.rules : {};
      var html = tabs([["mine", "My books", n || ""], ["cat", "Catalogue"]], tab);
      if (tab === "cat") html += catalogue(st, function (b) {
        if (b.onLoan) return '<div class="lb-act"><span class="lb-note ok">You have this book</span></div>';
        if (b.myHold === "Ready") return '<div class="lb-act"><span class="lb-note ok">Kept for you at the desk</span></div>';
        if (b.myHold === "Waiting") return '<div class="lb-act"><span class="lb-note">You\'re in the queue</span></div>';
        if (b.available > 0) return '<div class="lb-act"><span class="lb-note">Ask at the library desk' + (b.shelf ? " (shelf " + esc(b.shelf) + ")" : "") + "</span></div>";
        return b.copies ? '<div class="lb-act"><button type="button" class="btn pri" data-hold="' + b._id + '">Join the queue</button></div>' : "";
      });
      else if (mine) {
        var due = function (l) {
          var left = daysLeft(l.dueAt);
          return l.overdueDays ? '<span class="lb-due late">' + l.overdueDays + " day" + (l.overdueDays === 1 ? "" : "s") + " overdue · fine so far " + inr(l.fineSoFar) + "</span>" : '<span class="lb-due' + (left <= 2 ? " soon" : "") + '">Due ' + dU(l.dueAt) + " · " + (left === 0 ? "today" : left === 1 ? "tomorrow" : "in " + left + " days") + "</span>";
        };
        html += '<p class="lb-rules">You can borrow up to ' + r.maxLoans + " books for " + r.loanDays + " days and renew each " + r.maxRenewals + " times, unless someone is waiting for it. A late book costs " + inr(r.finePerDay * 100) + " a day, added to your fees.</p>" +
          (mine.holds.length ? '<h3 class="lb-h">Your place in queues</h3><div class="lb-list">' + mine.holds.map(function (h) {
            return '<div class="lb-row ' + (h.status === "Ready" ? "ready" : "") + '">' + cover(h.book) + '<div class="lb-bi"><b>' + esc(h.book.title) + "</b><small>" + (h.status === "Ready" ? "A copy is kept for you at the library desk until " + dU(h.readyUntil) + ". Collect it with your student ID." : "You're number " + h.position + " in the queue. It will be kept for you when a copy comes back.") + '</small></div><div class="lb-act"><button type="button" class="btn sm" data-unhold="' + h._id + '">Leave the queue</button></div></div>';
          }).join("") + "</div>" : "") +
          '<h3 class="lb-h">Borrowed now</h3>' + (mine.loans.length ? '<div class="lb-list">' + mine.loans.map(function (l) {
            return '<div class="lb-row ' + (l.overdueDays ? "late" : "") + '">' + cover(l.book) + '<div class="lb-bi"><b>' + esc(l.book.title) + "</b><small>" + esc(l.book.authors || "") + " · borrowed " + dU(l.issuedAt) + (l.renewals ? " · renewed " + l.renewals + "×" : "") + "</small>" + due(l) + '</div><div class="lb-act">' + (l.canRenew ? '<button type="button" class="btn pri sm" data-renew="' + l._id + '">Renew</button>' : '<small class="lb-why">' + esc(l.renewWhy) + "</small>") + "</div></div>";
          }).join("") + "</div>" : '<div class="lb-empty"><b>No books borrowed.</b><span>Find one in the catalogue, then borrow it at the library desk with your student ID.</span><button type="button" class="btn" data-tab="cat">Open the catalogue</button></div>') +
          (mine.history.length ? '<h3 class="lb-h">Returned</h3><div class="lb-tw"><table class="lb-t"><thead><tr><th>Book</th><th>Borrowed</th><th>Returned</th><th></th></tr></thead><tbody>' + mine.history.map(function (l) {
            return "<tr><td>" + esc(l.book.title) + "</td><td>" + dU(l.issuedAt) + "</td><td>" + dU(l.returnedAt) + "</td><td>" + (l.lost ? '<span class="lb-pill late">Lost</span>' : l.fineDays ? '<span class="lb-pill late">' + l.fineDays + " day" + (l.fineDays === 1 ? "" : "s") + " late</span>" : '<span class="lb-pill ok">On time</span>') + "</td></tr>";
          }).join("") + "</tbody></table></div>" : "");
      }
      box.innerHTML = html;
    }
    function load() {
      return call("GET", "/library/mine").then(function (d) { mine = d; if (onChange) onChange(d); draw(); return d; }, function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + "</div>"; });
    }
    box.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.tab) { tab = b.dataset.tab; if (tab === "cat" && !st.cat) catLoad(st).then(draw, function (er) { toast(er.message, true); }); else draw(); return; }
      var act = b.dataset.renew ? ["/library/loans/" + b.dataset.renew + "/renew"] : b.dataset.hold ? ["/library/books/" + b.dataset.hold + "/hold"] : b.dataset.unhold ? ["/library/holds/" + b.dataset.unhold + "/cancel"] : null;
      if (!act) return;
      busy(b, true);
      call("POST", act[0]).then(function (d) { toast(d.message); return Promise.all([load(), tab === "cat" ? catLoad(st) : null]).then(draw); }, function (er) { busy(b, false); toast(er.message, true); });
    });
    catWire(box, st, draw);
    return { load: load };
  }

  /* ================================================================ ADMIN */
  function admin(box, onChange) {
    var tab = "loans", sum = null, loans = [], holds = [], lf = { status: "out", q: "" }, st = { q: "", category: "", available: false, page: 1 }, edit = null, lend = { picked: null, results: [] }, importOut = null;
    function head() {
      var s = sum || {};
      return '<div class="lb-tiles"><div><b>' + (s.titles || 0) + "</b><span>titles · " + (s.copies || 0) + ' copies</span></div><div><b>' + (s.out || 0) + '</b><span>copies on loan</span></div><div class="' + (s.overdue ? "late" : "") + '"><b>' + (s.overdue || 0) + '</b><span>overdue loans</span></div><div><b>' + (s.waiting || 0) + " + " + (s.ready || 0) + "</b><span>waiting + kept at the desk</span></div></div>" +
        tabs([["loans", "Loans"], ["lend", "Lend a book"], ["queue", "Queue", (s.waiting || 0) + (s.ready || 0) || ""], ["cat", "Catalogue"]], tab);
    }
    function draw() {
      var html = head();
      if (tab === "loans") {
        html += '<div class="lb-bar"><input type="search" data-l="q" placeholder="Search student, ID, book or ISBN" aria-label="Search loans" value="' + esc(lf.q) + '"><select data-l="status" aria-label="Which loans">' + opt([["out", "Borrowed now"], ["overdue", "Overdue"], ["returned", "Returned"]], lf.status) + "</select></div>" +
          (loans.length ? '<div class="lb-tw"><table class="lb-t"><thead><tr><th>Book</th><th>Student</th><th>Borrowed</th><th>' + (lf.status === "returned" ? "Returned" : "Due") + "</th><th></th></tr></thead><tbody>" + loans.map(function (l) {
            var open = !l.returnedAt;
            return '<tr class="' + (l.overdueDays ? "late" : "") + '"><td><b>' + esc(l.book.title) + "</b><small>" + esc(l.book.shelf ? "Shelf " + l.book.shelf : "") + "</small></td><td>" + esc(l.student.name) + "<small>" + esc(l.student.studentId || "") + "</small></td><td>" + dU(l.issuedAt) + "</td><td>" + (open ? dU(l.dueAt) + (l.overdueDays ? '<small class="lb-late">' + l.overdueDays + " days late · " + inr(l.fineSoFar) + "</small>" : "") : dU(l.returnedAt) + (l.lost ? '<small class="lb-late">Lost</small>' : l.fineDays ? '<small class="lb-late">' + l.fineDays + " days late, fined</small>" : "")) + '</td><td class="r nw">' +
              (open ? '<button type="button" class="btn pri sm" data-ret="' + l._id + '">Return</button> <button type="button" class="btn sm" data-lost="' + l._id + '">Lost…</button>' : "") + "</td></tr>" +
              (open ? '<tr class="lb-lostrow" data-for="' + l._id + '" hidden><td colspan="5"><form class="lb-inline" data-act="lost" data-id="' + l._id + '" novalidate><span>Charge for the lost copy (₹, 0 for none)</span><input name="amount" inputmode="decimal" value="' + ((l.book.price || 0) / 100 || "") + '" aria-label="Charge in rupees"><button class="btn d sm" type="submit">Mark lost</button><button class="btn sm" type="button" data-nolost="' + l._id + '">Keep it</button></form></td></tr>' : "");
          }).join("") + "</tbody></table></div>" : '<div class="lb-empty"><b>' + (lf.status === "overdue" ? "Nothing is overdue." : lf.status === "returned" ? "No returns yet." : "No books are out.") + "</b><span>" + (lf.q ? "Try other words." : "Use “Lend a book” to issue one.") + "</span></div>");
      } else if (tab === "lend") {
        var r = (sum && sum.rules) || {};
        html += '<form class="card lb-form" id="lbLend" novalidate><h3>Lend a book</h3><p class="hint">Students can have ' + r.maxLoans + " books at a time and nothing overdue. Copies kept for a student whose turn in the queue has come can only go to that student.</p>" +
          '<div class="lb-grid"><label>Student ID<input name="studentId" maxlength="40" autocomplete="off" placeholder="For example 2301234"></label><label>Days<input name="days" type="number" min="1" max="180" value="' + (r.loanDays || 14) + '"></label></div>' +
          '<label class="lb-lab" for="lbFind">Book</label><input id="lbFind" type="search" placeholder="Type a title, author or ISBN" autocomplete="off" value="' + esc(lend.term || "") + '">' +
          '<div class="lb-pick" role="radiogroup" aria-label="Choose the book">' + lend.results.map(function (b) { return '<label class="' + (b.available ? "" : "off") + '"><input type="radio" name="book" value="' + b._id + '"' + (lend.picked === b._id ? " checked" : "") + (b.available ? "" : " disabled") + "><span><b>" + esc(b.title) + "</b><small>" + esc([b.authors, b.shelf && "shelf " + b.shelf].filter(Boolean).join(" · ")) + "</small></span>" + avail(b) + "</label>"; }).join("") + (lend.term && !lend.results.length ? '<p class="hint">No book matches.</p>' : "") + "</div>" +
          '<div class="lb-acts"><button class="btn pri" type="submit">Lend</button></div></form>';
      } else if (tab === "queue") {
        html += holds.length ? '<div class="lb-tw"><table class="lb-t"><thead><tr><th>Book</th><th>Student</th><th>Since</th><th>Status</th><th></th></tr></thead><tbody>' + holds.map(function (h) {
          return "<tr><td><b>" + esc(h.book.title) + "</b><small>" + esc(h.book.shelf ? "Shelf " + h.book.shelf : "") + "</small></td><td>" + esc(h.student.name) + "<small>" + esc(h.student.studentId || "") + "</small></td><td>" + dU(h.createdAt) + "</td><td>" + (h.status === "Ready" ? '<span class="lb-pill ok">Keep at the desk until ' + dU(h.readyUntil) + "</span>" : '<span class="lb-pill">Waiting</span>') + '</td><td class="r"><button type="button" class="btn sm" data-unhold="' + h._id + '">Cancel</button></td></tr>';
        }).join("") + "</tbody></table></div>" : '<div class="lb-empty"><b>Nobody is waiting.</b><span>Students join a queue from their Library page when every copy is out.</span></div>';
      } else {
        html += '<div class="lb-acts top"><button type="button" class="btn pri" data-go="add">Add a book</button><button type="button" class="btn" data-go="import">Import from CSV</button></div>';
        if (edit) {
          var b = edit === "new" ? { title: "", authors: "", isbn: "", publisher: "", year: "", category: "", shelf: "", copies: 1, price: 0, description: "" } : edit;
          html += '<form class="card lb-form" id="lbBook" novalidate><h3>' + (edit === "new" ? "Add a book" : "Edit “" + esc(b.title) + "”") + '</h3><div class="lb-grid"><label class="wide">Title<input name="title" maxlength="200" value="' + esc(b.title) + '"></label><label>Author(s)<input name="authors" maxlength="200" value="' + esc(b.authors) + '"></label><label>ISBN<input name="isbn" maxlength="20" value="' + esc(b.isbn) + '"></label><label>Publisher<input name="publisher" maxlength="120" value="' + esc(b.publisher) + '"></label><label>Year<input name="year" inputmode="numeric" maxlength="4" value="' + esc(b.year || "") + '"></label><label>Subject<input name="category" maxlength="60" list="lbCats" value="' + esc(b.category) + '"></label><label>Shelf<input name="shelf" maxlength="40" value="' + esc(b.shelf) + '"></label><label>Copies<input name="copies" type="number" min="' + (b.out || 0) + '" max="1000" value="' + b.copies + '"></label><label>Price (₹, charged if lost)<input name="price" inputmode="decimal" value="' + ((b.price || 0) / 100 || "") + '"></label><label class="wide">Description<input name="description" maxlength="1000" value="' + esc(b.description) + '"></label></div>' +
            '<datalist id="lbCats">' + ((st.cat && st.cat.categories) || []).map(function (c) { return '<option value="' + esc(c) + '">'; }).join("") + "</datalist>" +
            '<div class="lb-acts"><button class="btn pri" type="submit">' + (edit === "new" ? "Add" : "Save") + '</button><button class="btn" type="button" data-go="noedit">Cancel</button>' + (edit !== "new" ? '<button class="btn d" type="button" data-del="' + b._id + '">Remove from catalogue</button>' : "") + "</div></form>";
        }
        if (importOut !== null) html += '<form class="card lb-form" id="lbImport" novalidate><h3>Import books from a CSV file</h3><p class="hint">The first row names the columns: <b>title</b> (needed), authors, isbn, publisher, year, category, shelf, copies (1 if empty), price. Rows with an ISBN already in the catalogue are skipped.</p><input type="file" name="file" accept=".csv,text/csv"><div class="lb-acts"><button class="btn pri" type="submit">Import</button><button class="btn" type="button" data-go="noimport">Close</button></div>' + (importOut ? '<div class="lb-imp">' + importOut + "</div>" : "") + "</form>";
        html += catalogue(st, function (bk) { return '<div class="lb-act"><button type="button" class="btn sm" data-edit="' + bk._id + '">Edit</button></div>'; });
      }
      box.innerHTML = html;
    }
    function loadTab() {
      var p = [call("GET", "/library/summary").then(function (d) { sum = d; if (onChange) onChange(d); })];
      if (tab === "loans") p.push(call("GET", "/library/loans?status=" + lf.status + "&q=" + encodeURIComponent(lf.q)).then(function (d) { loans = d.items; }));
      if (tab === "queue") p.push(call("GET", "/library/holds").then(function (d) { holds = d.items; }));
      if (tab === "cat") p.push(catLoad(st));
      return Promise.all(p).then(draw, function (e) { box.innerHTML = '<div class="empty">' + esc(e.message) + "</div>"; });
    }
    var typing;
    box.addEventListener("input", function (e) {
      var t = e.target;
      if (t.dataset.l === "q") { lf.q = t.value; clearTimeout(typing); typing = setTimeout(function () { loadTab().then(function () { var n = box.querySelector('[data-l="q"]'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); }, 300); }
      if (t.id === "lbFind") {
        lend.term = t.value; clearTimeout(typing);
        var keep = { id: box.querySelector("#lbLend [name=studentId]").value, days: box.querySelector("#lbLend [name=days]").value };
        typing = setTimeout(function () {
          (lend.term.trim() ? call("GET", "/library/books?q=" + encodeURIComponent(lend.term)) : Promise.resolve({ items: [] })).then(function (d) {
            lend.results = d.items.slice(0, 8); lend.picked = (lend.results.filter(function (b) { return b.available; })[0] || {})._id || null; draw();
            var f = box.querySelector("#lbLend"); f.studentId.value = keep.id; f.days.value = keep.days; var n = box.querySelector("#lbFind"); n.focus(); n.setSelectionRange(n.value.length, n.value.length);
          }, function (er) { toast(er.message, true); });
        }, 300);
      }
    });
    box.addEventListener("change", function (e) { if (e.target.dataset.l === "status") { lf.status = e.target.value; loadTab(); } if (e.target.name === "book") lend.picked = e.target.value; });
    box.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.dataset.tab) { tab = b.dataset.tab; edit = null; importOut = null; return loadTab(); }
      if (b.dataset.lost) { var row = box.querySelector('.lb-lostrow[data-for="' + b.dataset.lost + '"]'); row.hidden = false; row.querySelector("input").focus(); return; }
      if (b.dataset.nolost) { box.querySelector('.lb-lostrow[data-for="' + b.dataset.nolost + '"]').hidden = true; return; }
      if (b.dataset.edit) { edit = st.cat.items.filter(function (x) { return x._id === b.dataset.edit; })[0]; importOut = null; draw(); box.querySelector("#lbBook").scrollIntoView({ block: "start" }); return; }
      var go = b.dataset.go;
      if (go === "add") { edit = "new"; importOut = null; draw(); box.querySelector("#lbBook [name=title]").focus(); return; }
      if (go === "noedit") { edit = null; draw(); return; }
      if (go === "import") { importOut = ""; edit = null; draw(); return; }
      if (go === "noimport") { importOut = null; draw(); return; }
      var req = null;
      if (b.dataset.ret) req = ["POST", "/library/loans/" + b.dataset.ret + "/return"];
      if (b.dataset.unhold) req = ["POST", "/library/holds/" + b.dataset.unhold + "/cancel"];
      if (b.dataset.del) {
        if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Press again to remove “" + edit.title + "”"; return; }
        req = ["DELETE", "/library/books/" + b.dataset.del];
      }
      if (!req) return;
      busy(b, true);
      call(req[0], req[1]).then(function (d) { toast(d.message); if (b.dataset.del) edit = null; loadTab(); }, function (er) { busy(b, false); toast(er.message, true); });
    });
    box.addEventListener("submit", function (e) {
      var f = e.target, btn = f.querySelector("[type=submit]"); e.preventDefault();
      var fail = function (er) { busy(btn, false); toast(er.message, true); };
      if (f.id === "lbLend") {
        if (!f.studentId.value.trim()) { f.studentId.focus(); return toast("Enter the student's ID.", true); }
        if (!lend.picked) { box.querySelector("#lbFind").focus(); return toast("Find the book and choose it.", true); }
        busy(btn, true);
        call("POST", "/library/issue", { book: lend.picked, studentId: f.studentId.value.trim(), days: f.days.value }).then(function (d) { toast(d.message); lend = { picked: null, results: [], term: "" }; loadTab().then(function () { box.querySelector("#lbLend [name=studentId]").focus(); }); }, fail);
      } else if (f.dataset.act === "lost") {
        if (!f.dataset.sure) { f.dataset.sure = "1"; btn.textContent = "Press again: mark lost"; return; }
        busy(btn, true); call("POST", "/library/loans/" + f.dataset.id + "/lost", { amount: f.amount.value.trim() || "0" }).then(function (d) { toast(d.message); loadTab(); }, fail);
      } else if (f.id === "lbBook") {
        var body = {}; ["title", "authors", "isbn", "publisher", "year", "category", "shelf", "copies", "price", "description"].forEach(function (k) { body[k] = f[k].value.trim(); });
        if (body.title.length < 2) { f.title.focus(); return toast("Enter the title.", true); }
        busy(btn, true);
        call(edit === "new" ? "POST" : "PATCH", "/library/books" + (edit === "new" ? "" : "/" + edit._id), body).then(function (d) { toast(d.message); edit = null; loadTab(); }, fail);
      } else if (f.id === "lbImport") {
        var file = f.file.files[0];
        if (!file) return toast("Choose a CSV file.", true);
        if (file.size > 900 * 1024) return toast("That file is too big. Split it into files under 900 KB.", true);
        busy(btn, true);
        file.text().then(function (csv) { return call("POST", "/library/books/import", { csv: csv }); }).then(function (d) { show(d); toast(d.message); }, function (er) { busy(btn, false); if (er.data && er.data.skipped) show(er.data); toast(er.message, true); });
        var show = function (d) {
          importOut = "<b>" + esc(d.message) + "</b>" + (d.skipped && d.skipped.length ? "<ul>" + d.skipped.slice(0, 50).map(function (x) { return "<li>Row " + x.line + (x.title ? " (" + esc(x.title) + ")" : "") + ": " + esc(x.reason) + "</li>"; }).join("") + "</ul>" + (d.skipped.length > 50 ? "<p>…and " + (d.skipped.length - 50) + " more.</p>" : "") : "");
          loadTab();
        };
      }
    });
    catWire(box, st, draw);
    return { load: loadTab };
  }

  return { student: student, admin: admin };
})();
