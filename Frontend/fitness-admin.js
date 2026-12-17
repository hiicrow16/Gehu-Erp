// Hiicrow Fitness moderation inside the main admin dashboard (admin-dashboard.html → Hiicrow Fitness).
// Uses the dashboard's own helpers (api, send, toast, modal, ask, esc, table) and the college admin sign-in.
window.FITADM = (function () {
  const F = "/fitness/admin";
  const km = (m) => (m >= 1000 ? (m / 1000).toFixed(2) + " km" : Math.round(m || 0) + " m");
  const kmh = (v) => ((v || 0) * 3.6).toFixed(1) + " km/h";
  const day = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "–");
  const what = (r) => !r.what ? "" : r.what.gone ? ' <small style="color:var(--mut)">(already deleted)</small>'
    : r.type === "comment" ? `<blockquote class="fa-q">${esc(r.what.text)}</blockquote><a href="/fitness/activity/${esc(r.what.activity)}" target="_blank" rel="noopener"><small>on this activity</small></a>`
    : r.type === "club" ? ` <a href="/fitness/club/${esc(r.what.club)}" target="_blank" rel="noopener">${esc(r.what.title)}</a>${r.what.status === "removed" ? " (removed)" : ""}`
    : r.type === "event" ? ` <a href="/fitness/event/${esc(r.what.event)}" target="_blank" rel="noopener">${esc(r.what.title)}</a>${r.what.status === "removed" ? " (removed)" : ""}`
    : ` <a href="/fitness/activity/${esc(r.what.activity)}" target="_blank" rel="noopener">${esc(r.what.title)}</a>`;
  const pill = (s) => `<span class="badge fa-${esc(s)}">${esc(s)}</span>`;
  const TABS = [["overview", "Overview"], ["review", "Review"], ["reports", "Reports"], ["users", "People"], ["activities", "Activities"], ["routes", "Routes"], ["clubs", "Clubs and events"], ["photos", "Photos"], ["announce", "Announcement"]];

  function mount(box) {
    let tab = "overview", st = { users: { q: "", status: "" }, reports: "open", acts: { check: "1", q: "" }, routesAll: "" };
    box.innerHTML = `<p class="sub-note">Moderation for <a href="/fitness" target="_blank" rel="noopener" style="color:var(--acc)">Hiicrow Fitness</a>, the free activity tracker. It has its own accounts; only this admin account can use these tools. Every action is written to the Audit Log.</p>
      <div class="bar fa-tabs" role="tablist">${TABS.map(([k, l]) => `<button class="btn sm" data-fa-tab="${k}" role="tab">${l} <span class="fa-n" data-fa-n="${k}"></span></button>`).join("")}</div><div data-fa-body></div>`;
    const body = box.querySelector("[data-fa-body]");
    const setTab = (t) => { tab = t; box.querySelectorAll("[data-fa-tab]").forEach((b) => { const on = b.dataset.faTab === t; b.classList.toggle("pri", on); b.setAttribute("aria-selected", on); }); show(); };

    async function show() {
      body.innerHTML = '<p class="empty">Loading…</p>';
      try { body.innerHTML = await VIEW[tab](); } catch (e) { body.innerHTML = alertBox(e.message || "Couldn't load this."); }
      if (tab === "users") { const f = body.querySelector("[data-fa-ufind]"); f.q.value = st.users.q; f.status.value = st.users.status; }
    }
    const must = (d) => { if (!d.success) throw new Error(d.message); return d; };
    // the open-report count, on the menu item and the Reports tab
    function count(n) {
      const b = document.getElementById("fitBadge"); if (b) { b.textContent = n || ""; b.style.display = n ? "inline" : "none"; }
      const t = box.querySelector('[data-fa-n="reports"]'); if (t) t.textContent = n || "";
    }
    async function badge() { const d = await api(F + "/overview"); if (d.success) count(d.openReports); }

    const VIEW = {
      async overview() {
        const d = must(await api(F + "/overview"));
        count(d.openReports);
        const tile = (v, l, go) => `<div class="card stat" ${go ? `data-fa-go="${go}"` : ""}><b>${esc(v)}</b><span>${esc(l)}</span></div>`;
        const max = Math.max(1, ...d.activities.daily.map((x) => x.n));
        return `<div class="grid">${tile(d.users.total, "People (" + d.users.new7 + " new this week)", "users")}${tile(d.activities.total, "Activities (" + d.activities.last7 + " this week)", "activities")}${tile(d.activities.distanceKm + " km", "Distance recorded, " + d.activities.hours + " h moving")}${tile(d.openReports, "Open reports", "reports")}${tile(d.routes.total, d.routes.public + " public routes", "routes")}${tile(d.clubs, "Clubs · " + d.events + " upcoming events", "clubs")}${tile(d.photos, "Photos · " + d.kudos + " kudos · " + d.comments + " comments", "photos")}${tile(d.users.suspended + d.users.banned, d.users.suspended + " suspended, " + d.users.banned + " banned", "users")}</div>
          <div class="grid" style="margin-top:14px"><div class="card"><h3 style="margin-top:0">Activities by sport</h3>${d.activities.bySport.length ? d.activities.bySport.map((x) => `<div style="display:flex;justify-content:space-between;padding:4px 0"><span>${esc(x.sport)}</span><b>${x.n}</b></div>`).join("") : '<p class="empty">None yet.</p>'}</div>
          <div class="card"><h3 style="margin-top:0">New activities, last 30 days</h3>${d.activities.daily.length ? `<div class="fa-bars">${d.activities.daily.map((x) => `<i title="${esc(x.day)}: ${x.n}" style="height:${Math.max(4, (x.n / max) * 100)}%"></i>`).join("")}</div>` : '<p class="empty">None yet.</p>'}<p class="sub-note" style="margin:8px 0 0">${d.users.linked} people signed in with a portal account · ${d.follows} follows</p></div></div>`;
      },
      async review() {
        const d = must(await api(F + "/review"));
        return `<p class="sub-note">Everything in Hiicrow Fitness that may need a look, from real counts. ${d.todo ? `<b>${d.todo} to do.</b>` : "Nothing waiting. 🎉"}</p>` +
          table(["", "What", "How many", "Action"], d.items.map((i) => [i.todo ? '<span class="badge fa-suspended">to do</span>' : '<span class="badge fa-active">ok</span>', esc(i.label) + (i.note ? `<br><small style="color:var(--mut)">${esc(i.note)}</small>` : ""), i.n,
            (i.tab ? `<button class="btn sm" data-fa-go="${i.tab}">Open</button>` : "") + (i.action === "recheck" || i.key === "flagged" ? '<button class="btn sm" data-fa-recheck>Run quality rules</button>' : "") + (i.action === "heat" ? '<button class="btn sm pri" data-fa-heat>Rebuild heatmap</button>' : "")]), "");
      },
      async reports() {
        const d = must(await api(F + "/reports?status=" + st.reports));
        return `<div class="bar">${["open", "resolved", "dismissed"].map((s) => `<button class="btn sm ${s === st.reports ? "pri" : ""}" data-fa-rstat="${s}">${s[0].toUpperCase() + s.slice(1)}</button>`).join("")}</div>` +
          table(["When", "Reported", "Reason", "By", "Action"], d.items.map((r) => [day(r.at),
            r.target ? `<a href="/fitness/profile/${esc(r.target.username)}" target="_blank" rel="noopener">@${esc(r.target.username)}</a> ${r.target.status !== "active" ? pill(r.target.status) : ""}<br><small style="color:var(--mut)">${r.target.reportsTotal} report${r.target.reportsTotal === 1 ? "" : "s"} in total</small>` : "(deleted account)",
            `<small style="color:var(--mut)">${esc({ user: "Account", comment: "Comment", activity: "Activity", club: "Club", event: "Event" }[r.type] || r.type)}</small>${what(r)}<br><b>${esc(r.reason)}</b>${r.details ? `<br><small>${esc(r.details)}</small>` : ""}${r.resolution ? `<br><small style="color:var(--mut)">Note: ${esc(r.resolution)}</small>` : ""}`,
            r.reporter ? "@" + esc(r.reporter.username) : "(deleted account)",
            (r.status === "open" ? `<button class="btn sm pri" data-fa-rep="${r.id}" data-s="resolved">Resolve</button><button class="btn sm" data-fa-rep="${r.id}" data-s="dismissed">Dismiss</button>` : `<button class="btn sm" data-fa-rep="${r.id}" data-s="open">Reopen</button>`) +
            (r.status === "open" && r.what && !r.what.gone && (r.type === "comment" || r.type === "activity") ? `<button class="btn sm bad" data-fa-del="${r.type === "comment" ? "comments" : "activities"}" data-id="${r.targetId}" data-name="${esc(r.type === "comment" ? "this comment" : r.what.title)}" data-rep="${r.id}">Remove ${r.type}</button>` : "") +
            (r.status === "open" && r.what && !r.what.gone && (r.type === "club" || r.type === "event") && r.what.status !== "removed" ? `<button class="btn sm bad" data-fa-cstat="${r.type === "club" ? "clubs" : "events"}" data-id="${r.targetId}" data-name="${esc(r.what.title)}" data-s="removed" data-rep="${r.id}">Remove</button>` : "") +
            (r.target && r.target.status === "active" ? `<button class="btn sm bad" data-fa-user="${r.target.id}" data-name="${esc(r.target.username)}" data-s="suspended">Suspend</button>` : "")]), st.reports === "open" ? "No open reports. 🎉" : "Nothing here.");
      },
      async users() {
        const q = st.users;
        const d = must(await api(F + "/users?q=" + encodeURIComponent(q.q) + "&status=" + q.status));
        return `<form class="bar" data-fa-ufind><input class="grow" name="q" placeholder="Username, name or email" aria-label="Search people"><select name="status" aria-label="Status"><option value="">Everyone</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="banned">Banned</option></select><button class="btn sm pri">Search</button><span style="color:var(--mut);font-size:13px">${d.total} found</span></form>` +
          table(["Person", "Email", "Joined", "Last sign-in", "Activities", "Status", "Action"], d.items.map((u) => [
            `<a href="/fitness/profile/${esc(u.username)}" target="_blank" rel="noopener">@${esc(u.username)}</a>${u.name ? "<br><small>" + esc(u.name) + "</small>" : ""}${u.portal ? ' <small style="color:var(--mut)">(portal)</small>' : ""}`,
            u.email ? esc(u.email) + (u.emailVerified ? "" : ' <small style="color:var(--mut)">(not confirmed)</small>') : '<small style="color:var(--mut)">none</small>',
            day(u.createdAt), day(u.lastLoginAt), u.activities + (u.openReports ? `<br><small style="color:var(--bad)">${u.openReports} open report${u.openReports === 1 ? "" : "s"}</small>` : ""),
            pill(u.status) + (u.statusReason ? `<br><small>${esc(u.statusReason)}</small>` : ""),
            u.status === "active" ? `<button class="btn sm" data-fa-user="${u.id}" data-name="${esc(u.username)}" data-s="suspended">Suspend</button><button class="btn sm bad" data-fa-user="${u.id}" data-name="${esc(u.username)}" data-s="banned">Ban</button>`
              : `<button class="btn sm pri" data-fa-user="${u.id}" data-name="${esc(u.username)}" data-s="active">Reactivate</button>`]), "No one matches.") + (d.more ? '<p class="sub-note">Showing the newest 50. Search to narrow it down.</p>' : "");
      },
      async activities() {
        const a = st.acts, d = must(await api(F + "/activities?check=" + a.check + "&q=" + encodeURIComponent(a.q)));
        return `<div class="bar"><button class="btn sm ${a.check === "1" ? "pri" : ""}" data-fa-acheck="1">To check</button><button class="btn sm ${a.check === "flagged" ? "pri" : ""}" data-fa-acheck="flagged">Flagged</button><button class="btn sm ${!a.check ? "pri" : ""}" data-fa-acheck="">Newest</button><form data-fa-afind style="display:flex;gap:8px"><input name="q" placeholder="@username" value="${esc(a.q)}" aria-label="Activities of one person"><button class="btn sm">Show</button></form></div>` +
          (a.check === "flagged" ? '<p class="sub-note">Activities the quality rules flagged: their own speed doesn\'t fit the sport. They\'re left out of records, the heatmap and popular routes, and only the owner sees why. Mark one as fine if it is (a very fast runner), or remove it.</p>' : "") +
          (a.check === "1" ? '<p class="sub-note">Activities whose average speed is over 70% of the limit for the sport, or whose top speed is near it. Most will be fine (a fast cyclist); look for ones done in a car or with a wrong sport.</p>' : "") +
          table(["When", "Who", "Activity", "Distance", "Avg / top speed", "Action"], d.items.map((x) => [day(x.startedAt), x.owner ? "@" + esc(x.owner.username) : "?",
            `<a href="/fitness/activity/${x.id}" target="_blank" rel="noopener">${esc(x.title)}</a><br><small>${esc(x.sport)} · ${x.source === "gps" ? "GPS" : "by hand"} · ${esc(x.visibility)}${x.gaps ? " · " + x.gaps + " GPS gaps" : ""}</small>`,
            km(x.distanceM), `${kmh(x.avgSpeed)} / ${kmh(x.maxSpeed)}<br><small style="color:var(--mut)">limit ${kmh(x.limit)}</small>` + (x.quality ? `<br><small style="color:${x.quality.flagged ? "var(--bad)" : "var(--mut)"}">${x.quality.flagged ? "Flagged" : "Marked fine"}: ${esc(x.quality.reasons.join(" "))}</small>` : ""),
            (x.quality ? `<button class="btn sm" data-fa-qok="${x.id}" data-ok="${x.quality.flagged ? 1 : 0}">${x.quality.flagged ? "Looks fine" : "Flag again"}</button>` : "") + `<button class="btn sm bad" data-fa-del="activities" data-id="${x.id}" data-name="${esc(x.title)}">Remove</button>`]), a.check === "1" ? "Nothing looks unusual." : "No activities yet.");
      },
      async routes() {
        const d = must(await api(F + "/routes?all=" + st.routesAll));
        return `<div class="bar"><button class="btn sm ${st.routesAll ? "" : "pri"}" data-fa-rall="">Public</button><button class="btn sm ${st.routesAll ? "pri" : ""}" data-fa-rall="1">All</button></div>` +
          table(["Made", "Who", "Route", "Distance", "Seen by", "Action"], d.items.map((r) => [day(r.createdAt), r.owner ? "@" + esc(r.owner.username) : "?",
            r.visibility === "public" ? `<a href="/fitness/route/${r.id}" target="_blank" rel="noopener">${esc(r.name)}</a>` : esc(r.name), km(r.distanceM), r.visibility === "public" ? "Everyone" : "Only the owner",
            `<button class="btn sm bad" data-fa-del="routes" data-id="${r.id}" data-name="${esc(r.name)}">Remove</button>`]), "No routes.");
      },
      async clubs() {
        const [c, ev] = await Promise.all([api(F + "/clubs"), api(F + "/events")]).then((x) => x.map(must));
        return '<p class="sub-note">Clubs and their events. Removing hides it from everyone and tells the owner why; it can be restored.</p><h3>Clubs</h3>' +
          table(["Made", "Club", "Owner", "Members", "Status", "Action"], c.items.map((x) => [day(x.createdAt), `<a href="/fitness/club/${esc(x.slug)}" target="_blank" rel="noopener">${esc(x.name)}</a><br><small>${esc(x.sport)}${x.city ? " · " + esc(x.city) : ""} · ${x.privacy === "open" ? "anyone can join" : "needs approval"} · ${x.events} event${x.events === 1 ? "" : "s"}</small>`,
            x.owner ? "@" + esc(x.owner.username) : "?", x.memberCount, pill(x.status) + (x.removedReason ? `<br><small>${esc(x.removedReason)}</small>` : ""),
            x.status === "active" ? `<button class="btn sm bad" data-fa-cstat="clubs" data-id="${x.id}" data-name="${esc(x.name)}" data-s="removed">Remove</button>` : `<button class="btn sm pri" data-fa-cstat="clubs" data-id="${x.id}" data-name="${esc(x.name)}" data-s="active">Restore</button>`]), "No clubs yet.") +
          '<h3 style="margin-top:18px">Events</h3>' +
          table(["When", "Event", "Club", "Going", "Status", "Action"], ev.items.map((x) => [day(x.startAt), `<a href="/fitness/event/${x.id}" target="_blank" rel="noopener">${esc(x.title)}</a><br><small>${esc(x.sport)} · by @${esc(x.by || "?")}</small>`,
            x.club ? esc(x.club.name) : "?", x.goingCount, pill(x.status) + (x.reason ? `<br><small>${esc(x.reason)}</small>` : ""),
            x.status === "scheduled" ? `<button class="btn sm bad" data-fa-cstat="events" data-id="${x.id}" data-name="${esc(x.title)}" data-s="removed">Remove</button>` : x.status === "removed" ? `<button class="btn sm pri" data-fa-cstat="events" data-id="${x.id}" data-name="${esc(x.title)}" data-s="scheduled">Restore</button>` : ""]), "No events yet.");
      },
      async photos() {
        const d = must(await api(F + "/photos"));
        setTimeout(() => body.querySelectorAll("img[data-src]").forEach(thumb));
        return '<p class="sub-note">The newest 60 activity photos. Location data is removed from photos when they are uploaded.</p>' + (d.items.length ? `<div class="fa-photos">${d.items.map((x) => `<figure><img data-src="${x.id}" alt="Photo on ${esc(x.title)}"><figcaption>@${esc(x.owner)} · <a href="/fitness/activity/${x.activity}" target="_blank" rel="noopener">${esc(x.title)}</a><br><small>${day(x.at)} · ${esc(x.visibility)}</small><br><button class="btn sm bad" data-fa-del="photos" data-id="${x.id}" data-name="this photo">Remove</button></figcaption></figure>`).join("")}</div>` : '<p class="empty">No photos yet.</p>');
      },
      async announce() {
        return `<div class="card" style="max-width:620px"><h3 style="margin-top:0">Send an announcement</h3><p class="sub-note">Goes to every active Hiicrow Fitness account, in their notifications.</p><form data-fa-ann><label>Message<textarea name="text" rows="4" maxlength="300" required placeholder="e.g. Maps were slow on Sunday morning; it's fixed now."></textarea></label><div class="acts"><button class="btn pri">Send to everyone</button></div></form></div>`;
      },
    };

    // photos need the admin's sign-in, so they're fetched and shown from memory
    function thumb(img) {
      fetch(API + F + "/photos/" + img.dataset.src, { headers: { Authorization: "Bearer " + localStorage.getItem("token") } })
        .then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b) { img.src = URL.createObjectURL(b); img.onload = () => URL.revokeObjectURL(img.src); } else img.alt = "Photo gone"; }).catch(() => {});
    }
    box.addEventListener("click", async (e) => {
      const t = e.target.closest("[data-fa-tab]"); if (t) return setTab(t.dataset.faTab);
      const g = e.target.closest("[data-fa-go]"); if (g) return setTab(g.dataset.faGo);
      const rs = e.target.closest("[data-fa-rstat]"); if (rs) { st.reports = rs.dataset.faRstat; return show(); }
      const ac = e.target.closest("[data-fa-acheck]"); if (ac) { st.acts.check = ac.dataset.faAcheck; return show(); }
      const ra = e.target.closest("[data-fa-rall]"); if (ra) { st.routesAll = ra.dataset.faRall; return show(); }
      const rp = e.target.closest("[data-fa-rep]");
      if (rp) {
        const s = rp.dataset.s;
        if (s === "open") { const d = await send("PUT", F + "/reports/" + rp.dataset.faRep, { status: "open" }); toast(d.message, !d.success); badge(); return show(); }
        return modal(s === "resolved" ? "Resolve report" : "Dismiss report", `<label>Note for the record (optional)<textarea name="note" rows="3" maxlength="500"></textarea></label>`, {
          ok: s === "resolved" ? "Resolve" : "Dismiss",
          onOk: async (f) => { const d = await send("PUT", F + "/reports/" + rp.dataset.faRep, { status: s, resolution: f.note.value }); if (!d.success) return d.message; toast(d.message); badge(); show(); },
        });
      }
      const us = e.target.closest("[data-fa-user]");
      if (us) {
        const s = us.dataset.s, name = us.dataset.name;
        if (s === "active") { if (!(await ask(`Reactivate @${name}? They can sign in again.`, "Reactivate"))) return; const d = await send("PUT", F + "/users/" + us.dataset.faUser + "/status", { status: "active" }); toast(d.message, !d.success); return show(); }
        return modal((s === "banned" ? "Ban" : "Suspend") + " @" + name, `<p class="sub-note">${s === "banned" ? "A ban is for serious or repeated abuse." : "A suspension can be undone any time."} They're signed out at once, and their profile, activities and routes are hidden. They see the reason when they try to sign in.</p><label>Reason *<textarea name="reason" rows="3" maxlength="300" required></textarea></label>`, {
          ok: s === "banned" ? "Ban" : "Suspend", danger: 1,
          onOk: async (f) => { const d = await send("PUT", F + "/users/" + us.dataset.faUser + "/status", { status: s, reason: f.reason.value }); if (!d.success) return d.message; toast(d.message); show(); },
        });
      }
      const qo = e.target.closest("[data-fa-qok]");
      if (qo) { const d = await send("PUT", F + "/activities/" + qo.dataset.faQok + "/quality", { ok: qo.dataset.ok === "1" }); toast(d.message, !d.success); return show(); }
      if (e.target.closest("[data-fa-recheck]")) { if (!(await ask("Run the quality rules over every activity again?", "Run"))) return; const d = await send("POST", F + "/quality/recheck", {}); toast(d.message, !d.success); return show(); }
      if (e.target.closest("[data-fa-heat]")) { const d = await send("POST", F + "/heat/rebuild", {}); toast(d.message, !d.success); return show(); }
      const cs = e.target.closest("[data-fa-cstat]");
      if (cs) {
        const kind = cs.dataset.faCstat === "clubs" ? "club" : "event", s = cs.dataset.s;
        if (s !== "removed") { if (!(await ask(`Restore “${cs.dataset.name}”?`, "Restore"))) return; const d = await send("PUT", F + "/" + cs.dataset.faCstat + "/" + cs.dataset.id + "/status", { status: s }); toast(d.message, !d.success); return show(); }
        return modal("Remove " + kind, `<p>Remove “${esc(cs.dataset.name)}”? It's hidden from everyone, and the owner gets a notification with your reason. You can restore it later.</p><label>Reason *<textarea name="reason" rows="3" maxlength="300" required></textarea></label>`, {
          ok: "Remove", danger: 1,
          onOk: async (f) => {
            const d = await send("PUT", F + "/" + cs.dataset.faCstat + "/" + cs.dataset.id + "/status", { status: "removed", reason: f.reason.value });
            if (!d.success) return d.message;
            if (cs.dataset.rep) await send("PUT", F + "/reports/" + cs.dataset.rep, { status: "resolved", resolution: "Removed: " + f.reason.value });
            toast(d.message); badge(); show();
          },
        });
      }
      const dl = e.target.closest("[data-fa-del]");
      if (dl) {
        const kind = { activities: "activity", routes: "route", comments: "comment", photos: "photo" }[dl.dataset.faDel];
        return modal("Remove " + kind, `<p>Remove ${kind === "comment" || kind === "photo" ? esc(dl.dataset.name) : "“" + esc(dl.dataset.name) + "”"}? It's deleted for good, and the owner gets a notification with your reason.</p><label>Reason *<textarea name="reason" rows="3" maxlength="300" required></textarea></label>`, {
          ok: "Remove", danger: 1,
          onOk: async (f) => {
            const d = await api(F + "/" + dl.dataset.faDel + "/" + dl.dataset.id, { method: "DELETE", body: JSON.stringify({ reason: f.reason.value }) });
            if (!d.success) return d.message;
            if (dl.dataset.rep) await send("PUT", F + "/reports/" + dl.dataset.rep, { status: "resolved", resolution: "Removed: " + f.reason.value });
            toast(d.message); badge(); show();
          },
        });
      }
    });
    box.addEventListener("submit", async (e) => {
      const uf = e.target.closest("[data-fa-ufind]");
      if (uf) { e.preventDefault(); st.users = { q: uf.q.value.trim(), status: uf.status.value }; return show(); }
      const af = e.target.closest("[data-fa-afind]");
      if (af) { e.preventDefault(); st.acts.q = af.q.value.trim(); return show(); }
      const an = e.target.closest("[data-fa-ann]");
      if (an) {
        e.preventDefault();
        if (!(await ask("Send this to every Hiicrow Fitness account?", "Send"))) return;
        const d = await send("POST", F + "/announcements", { text: an.text.value }); toast(d.message, !d.success); if (d.success) an.reset();
      }
    });
    return { load: () => setTab(tab), badge };
  }
  return { mount };
})();
