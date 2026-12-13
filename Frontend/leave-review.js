/* Shared leave-request review list for the faculty and admin dashboards.
   Usage: gehuLeaveReview(document.getElementById("box"), { onCount: n => ..., toast: (msg, bad) => ... })
   Faculty only see students in the course + semester of a subject they teach (enforced by the API). */
(function () {
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var fmt = function (d) { return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); };
  var range = function (l) { return l.days > 1 ? fmt(l.fromDate) + " – " + fmt(l.toDate) : fmt(l.fromDate); };

  window.gehuLeaveReview = function (box, opts) {
    opts = opts || {};
    var toast = opts.toast || function (m) { alert(m); };
    var status = "Pending";
    var H = function () { return { "Content-Type": "application/json", Authorization: "Bearer " + localStorage.getItem("token") }; };

    box.innerHTML =
      '<div class="lv-tabs" role="tablist">' +
        ["Pending", "Approved", "Rejected", "All"].map(function (s) {
          return '<button type="button" class="btn sm' + (s === status ? " on" : "") + '" data-st="' + s + '">' + s + "</button>";
        }).join("") +
      '</div><div class="lv-list"><p class="empty">Loading…</p></div>';
    var list = box.querySelector(".lv-list");

    box.querySelector(".lv-tabs").addEventListener("click", function (e) {
      var b = e.target.closest("[data-st]"); if (!b) return;
      status = b.dataset.st;
      [].forEach.call(box.querySelectorAll(".lv-tabs .btn"), function (x) { x.classList.toggle("on", x === b); });
      load();
    });

    async function load() {
      list.innerHTML = '<p class="empty">Loading…</p>';
      try {
        var r = await fetch(window.API_BASE + "/leaves" + (status === "All" ? "" : "?status=" + status), { headers: H() });
        var d = await r.json();
        if (!d.success) { list.innerHTML = '<p class="empty">' + esc(d.message || "Could not load leave requests") + "</p>"; return; }
        if (status === "Pending" && opts.onCount) opts.onCount(d.items.length);
        if (!d.items.length) { list.innerHTML = '<p class="empty">' + (status === "Pending" ? "No leave requests waiting for a decision." : "Nothing here yet.") + "</p>"; return; }
        list.innerHTML = d.items.map(function (l) {
          var s = l.student || {};
          return '<article class="lv-item lv-' + l.status.toLowerCase() + '" data-id="' + l._id + '">' +
            '<div class="lv-head"><b>' + esc(s.name) + '</b> <span class="lv-meta">' + esc([s.studentId, s.course && s.course.name, s.semester && "Sem " + s.semester].filter(Boolean).join(" · ")) + "</span>" +
            '<span class="lv-status">' + esc(l.status) + "</span></div>" +
            '<div class="lv-when">' + esc(l.type) + " · " + range(l) + " · " + l.days + " day" + (l.days > 1 ? "s" : "") + "</div>" +
            '<p class="lv-reason">' + esc(l.reason) + "</p>" +
            (l.reviewNote ? '<p class="lv-note">Note: ' + esc(l.reviewNote) + "</p>" : "") +
            (l.status === "Pending"
              ? '<div class="lv-actions"><input class="lv-input" placeholder="Note to the student (optional)" maxlength="500" aria-label="Note to the student">' +
                '<button type="button" class="btn sm pri" data-act="Approved">Approve</button><button type="button" class="btn sm" data-act="Rejected">Reject</button></div>'
              : "") +
          "</article>";
        }).join("");
      } catch (e) {
        list.innerHTML = '<p class="empty">Couldn\'t reach the server.</p>';
      }
    }

    list.addEventListener("click", async function (e) {
      var b = e.target.closest("[data-act]"); if (!b) return;
      var item = b.closest(".lv-item"), note = item.querySelector(".lv-input");
      if (b.dataset.act === "Rejected" && !note.value.trim() && !confirm("Reject without telling the student why?")) return;
      [].forEach.call(item.querySelectorAll("button"), function (x) { x.disabled = true; });
      try {
        var r = await fetch(window.API_BASE + "/leaves/" + item.dataset.id, { method: "PATCH", headers: H(), body: JSON.stringify({ status: b.dataset.act, reviewNote: note.value }) });
        var d = await r.json();
        toast(d.success ? "Leave " + b.dataset.act.toLowerCase() : d.message || "Could not save", !d.success);
      } catch (err) { toast("Couldn't reach the server", true); }
      load();
    });

    load();
    return { reload: load };
  };
})();
