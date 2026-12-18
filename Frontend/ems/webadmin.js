// PHMC Public Website Manager (admin) and the staff side of the public website:
// unit status card, my public profile request, staff directory, staff bulletin.
// The server checks every permission again (web.manage, web.news, web.publish, web.bulletin).
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc;
  var seeWeb = function () { return E.canAny("web.manage", "web.news", "web.bulletin"); };
  E.navItem({ group: "Administration", href: "/ems/admin/website", label: "Public website", icon: "link", show: seeWeb });
  E.navItem({ group: "HR", href: "/ems/staff/directory", label: "Staff directory", icon: "users" });
  E.navItem({ group: "HR", href: "/ems/staff/bulletin", label: "Bulletin board", icon: "megaphone" });

  var TABS = [["", "Website", "web.manage"], ["/team", "Medical team", "web.manage"], ["/news", "Newsroom", "web.news"], ["/bulletin", "Bulletin board", "web.bulletin"], ["/activity", "City activity", "web.manage"], ["/enquiries", "Enquiries", "web.manage"]];
  var tabs = function (on) {
    return '<div class="row" style="margin:-4px 0 16px;gap:6px;flex-wrap:wrap">' + TABS.filter(function (t) { return E.can(t[2]); }).map(function (t) { return '<a class="btn' + (t[0] === on ? " pri" : "") + '" href="/ems/admin/website' + t[0] + '">' + t[1] + "</a>"; }).join("") +
      '<a class="btn ghost" href="/ems" target="_blank" rel="noopener">Open the public site ↗</a></div>';
  };
  var head = function (title, sub, extra) { return '<div class="page-head"><div><h1>' + esc(title) + '</h1><p class="sub">' + sub + "</p></div>" + (extra || "") + "</div>"; };
  var lines = function (t) { return String(t || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) { return l.split("|").map(function (x) { return x.trim(); }); }); };
  var upload = function (file) { var fd = new FormData(); fd.append("file", file); return E.api("POST", "/web/images", fd); };
  var img = function (id) { return '<img src="/ems/api/v1/files/' + esc(id) + '" alt="" style="height:64px;border-radius:8px;vertical-align:middle">'; };
  var dtLocal = function (iso) { if (!iso) return ""; var d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  var fromLocal = function (v) { return v ? new Date(v).toISOString() : null; };
  var chk = function (name, on, label, val) { return '<label class="check"><input type="checkbox" name="' + esc(name) + '"' + (val !== undefined ? ' value="' + esc(val) + '"' : "") + (on ? " checked" : "") + "> " + esc(label) + "</label>"; };
  var fld = function (label, html, help) { return '<label class="f wf"><span>' + esc(label) + "</span>" + html + (help ? '<small class="muted">' + help + "</small>" : "") + "</label>"; };
  var inp = function (name, v, max, ph) { return '<input name="' + esc(name) + '" value="' + esc(v == null ? "" : v) + '"' + (max ? ' maxlength="' + max + '"' : "") + (ph ? ' placeholder="' + esc(ph) + '"' : "") + ">"; };
  var area = function (name, v, rows, max) { return '<textarea name="' + esc(name) + '" rows="' + (rows || 4) + '"' + (max ? ' maxlength="' + max + '"' : "") + ">" + esc(v || "") + "</textarea>"; };

  /* =================== website settings (draft → preview → publish) =================== */
  var SUBS = [["home", "Homepage"], ["appearance", "Appearance"], ["directory", "Medical team page"], ["city", "City operations"], ["recruit", "Recruitment"], ["contact", "About, contact, footer"]];
  E.page(/^\/ems\/admin\/website$/, function () {
    return E.api("GET", "/web/site").then(function (d) {
      if (!d.success) return E.errorBox(d);
      var s = d.draft, o = d.options, sub = E.params().get("s") || "home";
      var secRows = s.sections.map(function (x, i) { var lab = (o.sections.filter(function (y) { return y[0] === x.key; })[0] || [x.key, x.key])[1]; return '<li data-sec="' + esc(x.key) + '" style="display:flex;gap:8px;align-items:center;margin-bottom:6px">' + chk("sec_" + x.key, x.on, lab) + '<span style="margin-left:auto"></span><button type="button" class="btn sm ghost" data-up aria-label="Move up">↑</button><button type="button" class="btn sm ghost" data-down aria-label="Move down">↓</button></li>'; }).join("");
      var panes = {
        home: '<h2>Hero</h2>' + fld("Heading", inp("heroHeading", s.hero.heading, 80)) + fld("Tagline", inp("heroTagline", s.hero.tagline, 160)) + fld("Text", area("heroText", s.hero.text, 3, 400)) +
          fld("Buttons (up to 3)", area("heroButtons", s.hero.buttons.map(function (b) { return b.label + " | " + b.href; }).join("\n"), 3), "One per line: <code>Label | /ems/team</code>. Links: a page here (/ems/…), a section (#news) or an https:// address.") +
          '<div class="f wf"><span>Hero pictures (fade in turn, up to 6)</span><div data-heroimgs style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">' + s.hero.images.map(function (id) { return '<span data-img="' + esc(id) + '">' + img(id) + ' <button type="button" class="btn sm ghost" data-rmimg>Remove</button></span>'; }).join("") + '</div><input type="file" accept="image/png,image/jpeg,image/webp" data-addhero style="margin-top:8px"><small class="muted">PNG, JPG or WebP up to 3 MB. Use real PHMC screenshots or artwork you have the right to use.</small></div>' +
          '<h2 style="margin-top:20px">Homepage sections</h2><p class="muted small">Tick to show, arrows to reorder.</p><ul data-secs style="list-style:none;padding:0;margin:0">' + secRows + "</ul>" +
          '<h2 style="margin-top:20px">Navigation</h2>' + s.nav.map(function (n) { return '<div class="row" style="gap:8px;align-items:center;margin-bottom:6px">' + chk("nav_" + n.key, n.on, "") + inp("navl_" + n.key, n.label, 30) + "</div>"; }).join(""),
        appearance: fld("Accent colour", '<input type="color" name="accent" value="' + esc(s.appearance.accent) + '">', "Buttons, links and highlights. The logo and hospital colours come from Settings → Branding.") +
          fld("Font", '<select name="font">' + E.opts([["system", "Clean (system)"], ["serif", "Classic (serif headings)"], ["rounded", "Rounded"]], s.appearance.font) + "</select>") +
          fld("Page title for search and link previews", inp("metaTitle", s.meta.title, 80)) + fld("Description for search and link previews", area("metaDesc", s.meta.description, 2, 200)) +
          fld("Social links", area("social", s.social.map(function (x) { return x.label + " | " + x.url; }).join("\n"), 3), "One per line: <code>Discord | https://discord.gg/…</code>"),
        directory: chk("dirOn", s.directory.enabled, "Show the Our Medical Team page") + chk("listAll", s.directory.listAll, "List every active member automatically (untick to list only members you approve)") + '<p class="muted small" style="margin:2px 0 0 26px">You can still hide someone in the Medical team tab.</p>' + '<h2 style="margin-top:16px">What visitors see on a profile</h2><div class="row" style="flex-wrap:wrap;gap:4px 16px">' + o.fields.map(function (f) { return chk("fld_" + f, s.directory.fields[f], { photo: "Photo", bio: "Biography", rank: "Rank", department: "Department", availability: "Availability", specialization: "Specialization", certifications: "Qualifications (certificates)", achievements: "Achievements (awards)", joined: "Joined date", service: "Service record (rank and since)" }[f]); }).join("") + "</div>" +
          '<h2 style="margin-top:16px">Ranks shown</h2><p class="muted small">None ticked = every rank. Only members you approve in the Medical team tab are listed.</p><div class="row" style="flex-wrap:wrap;gap:4px 16px">' + o.ranks.map(function (r) { return chk("rank", s.directory.ranks.indexOf(r[0]) >= 0, r[1], r[0]); }).join("") + "</div>",
        city: chk("liveOn", s.city.liveStatus, "Show live city status") + '<h2 style="margin-top:16px">Numbers shown</h2><div class="row" style="flex-wrap:wrap;gap:4px 16px">' + o.stats.map(function (x) { return chk("stat", s.city.stats.indexOf(x[0]) >= 0, x[1], x[0]); }).join("") + "</div>" +
          chk("showCalls", s.city.showActiveCalls, "Allow the number of active emergency calls to be public") + fld("Update every (seconds)", '<input type="number" name="every" min="10" max="300" value="' + esc(s.city.updateSeconds) + '" style="max-width:120px">', "Pages also update at once when something changes.") +
          '<h2 style="margin-top:16px">Availability statuses</h2><p class="muted small">The meaning is fixed (worked out from duty, game connection and calls); you choose the wording and whether each is public.</p>' + s.statuses.map(function (x) { return '<div class="row" style="gap:8px;align-items:center;margin-bottom:6px"><code style="min-width:90px">' + esc(x.key) + "</code>" + inp("stl_" + x.key, x.label, 30) + chk("stp_" + x.key, x.public, "public") + "</div>"; }).join("") +
          '<h2 style="margin-top:16px">Hospital status</h2>' + fld("State", '<select name="hstate">' + E.opts(o.hospitalStates, s.city.hospital.state) + "</select>") + fld("Note", inp("hnote", s.city.hospital.note, 200)) +
          '<h2 style="margin-top:16px">Activity feed</h2><p class="muted small">Automatic lines that go public without review (others wait in City activity):</p><div class="row" style="flex-wrap:wrap;gap:4px 16px">' + o.activityKinds.map(function (k) { return chk("auto", s.city.autoApprove.indexOf(k[0]) >= 0, k[1], k[0]); }).join("") + "</div>" +
          '<h2 style="margin-top:16px">Public map</h2>' + chk("mapOn", s.city.map.enabled, "Show a map of public service locations (hospitals, announced events; never units or incidents)") +
          fld("Places", area("points", s.city.map.points.map(function (p) { return [p.name, p.kind, p.x, p.y, p.note].join(" | "); }).join("\n"), 4), "One per line: <code>Name | Kind | x | y | note</code> using in-game coordinates (Pillbox Hill is about 307 | -595). Kind \"Hospital\" draws a red cross.") +
          '<div class="f wf"><span>Map picture (optional)</span><div data-mapimg>' + (s.city.map.image ? img(s.city.map.image) + ' <button type="button" class="btn sm ghost" data-rmmap>Remove</button>' : '<span class="muted small">None: a plain grid is drawn.</span>') + '</div><input type="file" accept="image/png,image/jpeg,image/webp" data-addmap style="margin-top:8px"><small class="muted">Only a picture you have the right to use, covering x −4000…4500 and y −4000…8000 with north up.</small></div>',
        recruit: '<p>Recruitment is <b>' + (d.recruitmentOpen ? "open" : "closed") + '</b>. <button type="button" class="btn sm" data-recr="' + (d.recruitmentOpen ? "0" : "1") + '">' + (d.recruitmentOpen ? "Close recruitment" : "Open recruitment") + '</button> <span class="muted small">(takes effect at once; applications use the existing form at /ems/apply)</span></p>' +
          fld("Headline", inp("rHead", s.recruitment.headline, 120)) + fld("Open positions", area("rPos", s.recruitment.positions.map(function (p) { return [p.title, p.about, p.requirements].join(" | "); }).join("\n"), 3), "One per line: <code>Title | about | requirements</code>") +
          fld("Requirements", area("rReq", s.recruitment.requirements, 4, 3000)) + fld("What we expect", area("rExp", s.recruitment.expectations, 4, 3000)) + fld("How to apply (process)", area("rProc", s.recruitment.process, 4, 3000)) + fld("Training", area("rTrain", s.recruitment.training, 4, 3000)) +
          '<h2 style="margin-top:20px">Application test</h2><p class="muted small">Every applicant answers these on the apply form. Command staff see the answers on each application, and the knowledge questions are scored for you. The right answers are never shown to applicants.</p>' +
          fld("Questions", '<textarea name="rTest" rows="18" style="font-family:ui-monospace,Consolas,monospace;font-size:12.5px">' + esc(d.testText) + "</textarea>", "<code># Section</code> starts a section. <code>[short]</code>, <code>[long]</code>, <code>[yesno]</code> or <code>[choice]</code> starts a question; add <code>*</code> to make it required, e.g. <code>[choice*]</code>. Under a choice question, list options with <code>-</code> and mark the right one with <code>+</code> (leave it out for opinion questions).") +
          '<button type="button" class="btn sm ghost" data-testdefault>Reset to the PHMC default test</button>' +
          fld("FAQ", area("rFaq", s.recruitment.faq.map(function (f) { return f.q + " | " + f.a; }).join("\n"), 4), "One per line: <code>Question | Answer</code>"),
        contact: fld("About heading", inp("aboutTitle", s.about.title, 80)) + fld("About PHMC", area("aboutBody", s.about.body, 8, 6000), "Blank lines make paragraphs. Lines starting with <code># </code> are headings, <code>- </code> make a list.") +
          fld("Contact text", area("cText", s.contact.text, 2, 600)) + fld("Address", inp("cAddr", s.contact.address, 160)) + fld("Hours", inp("cHours", s.contact.hours, 120)) + fld("Phone (in game)", inp("cPhone", s.contact.phone, 40)) + fld("Email", inp("cEmail", s.contact.email, 180)) + fld("Discord invite", inp("cDiscord", s.contact.discord, 300, "https://discord.gg/…")) +
          fld("Footer text", inp("footer", s.footer.text, 300)) + fld("Archive expired notices after (days)", '<input type="number" name="archDays" min="0" max="365" value="' + esc(s.bulletin.archiveAfterDays) + '" style="max-width:120px">', "0 = as soon as they expire."),
      };
      return head("Public website", "Edit a draft, preview it as visitors will see it, then publish. Every published version is kept in Control centre → Settings history and can be restored.",
        '<div class="row" style="gap:6px">' + (d.hasDraft ? E.badge("Unpublished changes", "warn") : E.badge("Draft = published", "good")) + "</div>") + tabs("") +
        '<form data-site novalidate><div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:12px">' + SUBS.map(function (t) { return '<button type="button" class="btn sm' + (t[0] === sub ? " pri" : " ghost") + '" data-sub="' + t[0] + '">' + t[1] + "</button>"; }).join("") + "</div>" +
        SUBS.map(function (t) { return '<div class="card" data-pane="' + t[0] + '"' + (t[0] === sub ? "" : " hidden") + ">" + panes[t[0]] + "</div>"; }).join("") +
        '<div class="msg bad" data-err hidden></div><div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap;position:sticky;bottom:0;background:var(--bg,#0b1220);padding:10px 0"><button class="btn" data-save>Save draft</button><button type="button" class="btn" data-preview>Save and preview</button><button type="button" class="btn pri" data-publish>Publish</button>' + (d.hasDraft ? '<button type="button" class="btn ghost" data-discard>Discard draft</button>' : "") + "</div></form>";
    });
  }, { title: "Public website", perm: "web.manage", after: function () {
    var f = $("[data-site]"); if (!f) return;
    $$("[data-sub]", f).forEach(function (b) { b.onclick = function () { $$("[data-sub]", f).forEach(function (x) { x.className = "btn sm " + (x === b ? "pri" : "ghost"); }); $$("[data-pane]", f).forEach(function (p) { p.hidden = p.dataset.pane !== b.dataset.sub; }); history.replaceState({}, "", "/ems/admin/website?s=" + b.dataset.sub); }; });
    $$("[data-up],[data-down]", f).forEach(function (b) { b.onclick = function () { var li = b.closest("li"), up = b.hasAttribute("data-up"), sib = up ? li.previousElementSibling : li.nextElementSibling; if (sib) li.parentNode.insertBefore(li, up ? sib : sib.nextSibling); }; });
    var wireRm = function () { $$("[data-rmimg]", f).forEach(function (b) { b.onclick = function () { b.parentNode.remove(); }; }); };
    wireRm();
    $("[data-addhero]", f).onchange = function (e) { var i = e.target; if (!i.files[0]) return; upload(i.files[0]).then(function (r) { i.value = ""; if (!r.success) return E.toast(r.message, true); $("[data-heroimgs]", f).insertAdjacentHTML("beforeend", '<span data-img="' + esc(r.id) + '">' + img(r.id) + ' <button type="button" class="btn sm ghost" data-rmimg>Remove</button></span>'); wireRm(); }); };
    var mapId = null; var mi = $("[data-mapimg] img", f); if (mi) mapId = mi.src.split("/").pop();
    var wireMap = function () { var b = $("[data-rmmap]", f); if (b) b.onclick = function () { mapId = null; $("[data-mapimg]", f).innerHTML = '<span class="muted small">None: a plain grid is drawn.</span>'; }; };
    wireMap();
    $("[data-addmap]", f).onchange = function (e) { var i = e.target; if (!i.files[0]) return; upload(i.files[0]).then(function (r) { i.value = ""; if (!r.success) return E.toast(r.message, true); mapId = r.id; $("[data-mapimg]", f).innerHTML = img(r.id) + ' <button type="button" class="btn sm ghost" data-rmmap>Remove</button>'; wireMap(); }); };
    var td = $("[data-testdefault]", f); if (td) td.onclick = function () { E.confirm("Reset the test?", "The questions are replaced with the PHMC default set (17 questions). Nothing changes for applicants until you publish.", "Reset").then(function (ok) { if (ok) E.api("GET", "/web/site").then(function (d) { f.elements.rTest.value = d.testDefault; }); }); };
    var rb = $("[data-recr]", f); if (rb) rb.onclick = function () { var open = rb.dataset.recr === "1"; E.confirm(open ? "Open recruitment?" : "Close recruitment?", open ? "The Apply button appears on the public site and the application form accepts applications." : "The application form stops accepting new applications.", open ? "Open" : "Close").then(function (ok) { if (ok) E.api("PUT", "/web/recruitment", { open: open }).then(function (r) { E.toast(r.success ? (open ? "Recruitment is open." : "Recruitment is closed.") : r.message, !r.success); if (r.success) E.route(); }); }); };
    var all = function (n) { return $$('[name="' + n + '"]', f).filter(function (x) { return x.checked; }).map(function (x) { return x.value; }); };
    var v = function (n) { var el = f.elements[n]; return el ? el.value : ""; }, c = function (n) { var el = f.elements[n]; return !!(el && el.checked); };
    var collect = function () {
      var keys = function (pre) { return $$('[name^="' + pre + '"]', f).map(function (x) { return x.name.slice(pre.length); }); };
      return {
        hero: { heading: v("heroHeading"), tagline: v("heroTagline"), text: v("heroText"), images: $$("[data-img]", f).map(function (x) { return x.dataset.img; }), buttons: lines(v("heroButtons")).map(function (p) { return { label: p[0], href: p[1] || "" }; }) },
        sections: $$("[data-sec]", f).map(function (li) { return { key: li.dataset.sec, on: c("sec_" + li.dataset.sec) }; }),
        nav: keys("navl_").map(function (k) { return { key: k, label: v("navl_" + k), on: c("nav_" + k) }; }),
        appearance: { accent: v("accent"), font: v("font") }, meta: { title: v("metaTitle"), description: v("metaDesc") }, social: lines(v("social")).map(function (p) { return { label: p[0], url: p[1] || "" }; }),
        directory: { enabled: c("dirOn"), listAll: c("listAll"), ranks: all("rank"), fields: keys("fld_").reduce(function (o, k) { o[k] = c("fld_" + k); return o; }, {}) },
        city: { liveStatus: c("liveOn"), stats: all("stat"), showActiveCalls: c("showCalls"), updateSeconds: Number(v("every")), autoApprove: all("auto"), hospital: { state: v("hstate"), note: v("hnote") },
          map: { enabled: c("mapOn"), image: mapId, points: lines(v("points")).map(function (p) { return { name: p[0], kind: p[1], x: Number(p[2]), y: Number(p[3]), note: p[4] || "" }; }) } },
        statuses: keys("stl_").map(function (k) { return { key: k, label: v("stl_" + k), public: c("stp_" + k) }; }),
        recruitment: { questionsText: v("rTest"), headline: v("rHead"), positions: lines(v("rPos")).map(function (p) { return { title: p[0], about: p[1] || "", requirements: p[2] || "" }; }), requirements: v("rReq"), expectations: v("rExp"), process: v("rProc"), training: v("rTrain"), faq: lines(v("rFaq")).map(function (p) { return { q: p[0], a: p.slice(1).join(" | ") }; }) },
        about: { title: v("aboutTitle"), body: v("aboutBody") }, contact: { text: v("cText"), address: v("cAddr"), hours: v("cHours"), phone: v("cPhone"), email: v("cEmail"), discord: v("cDiscord") }, footer: { text: v("footer") }, bulletin: { archiveAfterDays: Number(v("archDays")) },
      };
    };
    var err = $("[data-err]", f);
    var save = function () { err.hidden = true; return E.api("PUT", "/web/site", { site: collect() }).then(function (r) { if (!r.success) { err.textContent = r.message; err.hidden = false; } return r; }); };
    f.onsubmit = function (e) { e.preventDefault(); save().then(function (r) { if (r.success) { E.toast(r.message); E.route(); } }); };
    $("[data-preview]", f).onclick = function () { var w = window.open("about:blank", "_blank"); save().then(function (r) { if (r.success && w) w.location = "/ems?preview=1"; else if (w) w.close(); }); };
    $("[data-publish]", f).onclick = function () { save().then(function (r) { if (!r.success) return; E.dialog({ title: "Publish the website?", body: '<p style="margin-top:0">Visitors see the new version at once.</p>' + fld("What changed (for the history)", inp("reason", "", 300)), ok: "Publish", submit: function (d) { return E.send("POST", "/web/site/publish", { reason: d.reason.value }); } }).then(function (res) { if (res && res.success) { E.toast(res.message); E.route(); } }); }); };
    var dc = $("[data-discard]", f); if (dc) dc.onclick = function () { E.confirm("Discard the draft?", "Your unpublished changes are thrown away. The published site doesn't change.", "Discard", true).then(function (ok) { if (ok) E.api("POST", "/web/site/discard").then(function () { E.route(); }); }); };
  } });

  /* =================== medical team (who is listed, approve profile requests) =================== */
  E.page(/^\/ems\/admin\/website\/team$/, function () {
    return E.api("GET", "/web/team").then(function (d) {
      if (!d.success) return E.errorBox(d);
      var waiting = d.items.filter(function (m) { return m.pending; });
      return head("Medical team on the website", (d.listAll ? "Every active member is listed automatically. Untick <b>Shown</b> to hide someone." : "Only members you tick appear on the public Our Medical Team page.") + " Nothing private is ever shown: the page uses the fields chosen in Website → Medical team page.") + tabs("/team") +
        (waiting.length ? '<div class="card"><h2>Waiting for approval</h2>' + waiting.map(function (m) { return '<div style="border-top:1px solid var(--line);padding:10px 0"><b>' + esc(m.name) + "</b> " + E.badge(m.rank) + (m.pending.wantListed === false ? " " + E.badge("asks to be removed", "warn") : "") + '<p class="small" style="margin:6px 0"><b>Specialization:</b> ' + esc(m.pending.specialization || "–") + '</p><p class="small" style="white-space:pre-wrap;margin:0 0 8px">' + esc(m.pending.bio) + '</p><button class="btn sm pri" data-ok="' + m.id + '">Approve</button> <button class="btn sm" data-no="' + m.id + '">Reject</button></div>'; }).join("") + "</div>" : "") +
        E.table(["Member", "Rank", "Status", "Shown", "Featured", "Photo", ""], d.items.map(function (m) { return [esc(m.name), esc(m.rank) + (m.rankShown ? "" : ' <span class="muted small">(rank not shown)</span>'), E.statusBadge(m.status), '<input type="checkbox" data-t="listed" data-id="' + m.id + '"' + (m.listed ? " checked" : "") + ' aria-label="Listed">', '<input type="checkbox" data-t="featured" data-id="' + m.id + '"' + (m.featured ? " checked" : "") + ' aria-label="Featured">', m.hasPhoto ? '<label class="small"><input type="checkbox" data-t="hidePhoto" data-id="' + m.id + '"' + (m.hidePhoto ? " checked" : "") + "> hide</label>" : '<span class="muted small">none</span>', '<button class="btn sm ghost" data-edit="' + m.id + '">Edit text</button>']; }));
    }).then(function (html) { return html; });
  }, { title: "Website: medical team", perm: "web.manage", after: function () {
    $$("[data-t]").forEach(function (c) { c.onchange = function () { var b = {}; b[c.dataset.t] = c.checked; E.api("PUT", "/web/team/" + c.dataset.id, b).then(function (r) { E.toast(r.success ? "Saved." : r.message, !r.success); }); }; });
    $$("[data-ok]").forEach(function (b) { b.onclick = function () { E.api("POST", "/web/team/" + b.dataset.ok + "/approve", {}).then(function (r) { E.toast(r.success ? "Approved." : r.message, !r.success); E.route(); }); }; });
    $$("[data-no]").forEach(function (b) { b.onclick = function () { E.dialog({ title: "Reject the change", body: fld("Why (they will see this)", area("note", "", 3, 300)), ok: "Reject", danger: true, submit: function (f) { return E.send("POST", "/web/team/" + b.dataset.no + "/reject", { note: f.note.value }); } }).then(function (r) { if (r) E.route(); }); }; });
    $$("[data-edit]").forEach(function (b) { b.onclick = function () { E.api("GET", "/web/team").then(function (d) { var m = d.items.filter(function (x) { return x.id === b.dataset.edit; })[0]; E.dialog({ title: m.name, body: fld("Specialization", inp("specialization", m.specialization, 80)) + fld("Biography", area("bio", m.bio, 6, 600)), submit: function (f) { return E.send("PUT", "/web/team/" + m.id, { bio: f.bio.value, specialization: f.specialization.value }); } }).then(function (r) { if (r) E.route(); }); }); }; });
  } });

  /* =================== newsroom =================== */
  var stBadge = function (a) { return a.scheduled ? E.badge("Scheduled " + E.fmt.dt(a.publishAt), "info") : E.badge(a.status, { Published: "good", Pending: "warn", Draft: "", Archived: "" }[a.status]); };
  E.page(/^\/ems\/admin\/website\/news$/, function () {
    var st = E.params().get("status") || "";
    return E.api("GET", "/web/news" + (st ? "?status=" + st : "")).then(function (d) {
      if (!d.success) return E.errorBox(d);
      return head("Newsroom", d.canPublish ? "Write, schedule and publish articles." : "Write articles and send them for approval. Someone with publish permission puts them live.", '<a class="btn pri" href="/ems/admin/website/news/new">New article</a>') + tabs("/news") +
        '<div class="row" style="gap:6px;margin-bottom:12px">' + [["", "All"], ["Draft", "Drafts"], ["Pending", "Waiting for approval"], ["Published", "Published"], ["Archived", "Archived"]].map(function (t) { return '<a class="btn sm' + (t[0] === st ? " pri" : " ghost") + '" href="/ems/admin/website/news' + (t[0] ? "?status=" + t[0] : "") + '">' + t[1] + "</a>"; }).join("") + "</div>" +
        E.table(["Title", "Category", "Status", "Writer", "Updated"], d.items.map(function (a) { return ['<a href="/ems/admin/website/news/' + a.id + '">' + esc(a.title) + "</a>" + (a.featured ? " " + E.badge("featured", "info") : ""), esc(a.category), stBadge(a), esc(a.authorName), E.fmt.dt(a.updatedAt)]; }), E.empty("No articles yet", "Write the first one."));
    });
  }, { title: "Newsroom", perm: "web.news" });
  E.page(/^\/ems\/admin\/website\/news\/(new|[a-f0-9]{24})$/, function (id) {
    return (id === "new" ? E.api("GET", "/web/news?status=Draft").then(function (d) { return d.success ? { success: true, article: { title: "", category: d.categories[0], summary: "", body: "", status: "Draft", featured: false }, categories: d.categories, canPublish: d.canPublish } : d; }) : E.api("GET", "/web/news/" + id)).then(function (d) {
      if (!d.success) return E.errorBox(d);
      var a = d.article, pub = d.canPublish, locked = !pub && (a.status === "Published" || a.status === "Archived");
      return head(id === "new" ? "New article" : "Edit article", (a.id ? stBadge(a) + " " : "") + (a.slug && a.status === "Published" ? '<a href="/ems/news/' + esc(a.slug) + '" target="_blank" rel="noopener">View on the site ↗</a>' : ""), '<a class="btn ghost" href="/ems/admin/website/news">Back</a>') +
        '<form class="card" data-art data-id="' + esc(a.id || "") + '" novalidate>' + (locked ? '<div class="msg">Only someone who can publish may change a published article.</div>' : "") +
        fld("Title", inp("title", a.title, 140)) + fld("Category", '<select name="category">' + E.opts(d.categories, a.category) + "</select>") + fld("Summary", area("summary", a.summary, 2, 300)) +
        fld("Article", area("body", a.body, 14, 20000), "Blank lines make paragraphs. <code># Heading</code>, <code>- list item</code>, <code>**bold**</code>.") +
        '<div class="f wf"><span>Cover picture</span><div data-cover>' + (a.coverId ? img(a.coverId) + ' <button type="button" class="btn sm ghost" data-rmcover>Remove</button>' : '<span class="muted small">None</span>') + '</div><input type="file" accept="image/png,image/jpeg,image/webp" data-addcover style="margin-top:6px"></div>' +
        chk("featured", a.featured, "Featured (shown first)") + (pub ? fld("Publish at (leave empty for now)", '<input type="datetime-local" name="publishAt" value="' + esc(a.scheduled ? dtLocal(a.publishAt) : "") + '">', "A future time schedules it.") : "") +
        '<div class="msg bad" data-err hidden></div><div class="row" style="gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn">Save</button><button type="button" class="btn" data-prev>Preview</button>' +
        (a.status === "Draft" && !pub ? '<button type="button" class="btn pri" data-to="Pending">Send for approval</button>' : "") +
        (pub && a.status !== "Published" ? '<button type="button" class="btn pri" data-to="Published">Publish</button>' : "") +
        (pub && a.status === "Published" ? '<button type="button" class="btn" data-to="Draft">Unpublish</button>' : "") +
        (a.id && a.status !== "Archived" && (pub || a.status !== "Published") ? '<button type="button" class="btn ghost" data-to="Archived">Archive</button>' : "") +
        (a.id && (a.status === "Draft" || a.status === "Archived") ? '<button type="button" class="btn bad" data-del>Delete</button>' : "") + "</div></form><div data-preview></div>";
    });
  }, { title: "Article", perm: "web.news", after: function () {
    var f = $("[data-art]"); if (!f) return;
    var cover; var ci = $("[data-cover] img", f); cover = ci ? ci.src.split("/").pop() : null;
    var wireCov = function () { var b = $("[data-rmcover]", f); if (b) b.onclick = function () { cover = null; $("[data-cover]", f).innerHTML = '<span class="muted small">None</span>'; }; };
    wireCov();
    $("[data-addcover]", f).onchange = function (e) { var i = e.target; if (!i.files[0]) return; upload(i.files[0]).then(function (r) { i.value = ""; if (!r.success) return E.toast(r.message, true); cover = r.id; $("[data-cover]", f).innerHTML = img(r.id) + ' <button type="button" class="btn sm ghost" data-rmcover>Remove</button>'; wireCov(); }); };
    var err = $("[data-err]", f);
    var body = function (extra) { var b = { title: f.title.value, category: f.category.value, summary: f.summary.value, body: f.body.value, cover: cover, featured: f.featured.checked }; if (f.publishAt) b.publishAt = fromLocal(f.publishAt.value); return Object.assign(b, extra || {}); };
    var save = function (extra) { err.hidden = true; var id = f.dataset.id; return E.api(id ? "PUT" : "POST", "/web/news" + (id ? "/" + id : ""), body(extra)).then(function (r) { if (!r.success) { err.textContent = r.message; err.hidden = false; return r; } if (!id && extra && extra.status) return E.api("PUT", "/web/news/" + r.article.id, { status: extra.status }).then(function (r2) { if (!r2.success) { err.textContent = r2.message; err.hidden = false; } r2.article = r2.article || r.article; return r2; }); return r; }); };
    f.onsubmit = function (e) { e.preventDefault(); save().then(function (r) { if (r.success) { E.toast("Saved."); E.go("/ems/admin/website/news/" + r.article.id, true); } }); };
    $$("[data-to]", f).forEach(function (b) { b.onclick = function () { save({ status: b.dataset.to }).then(function (r) { if (r.success) { E.toast({ Pending: "Sent for approval.", Published: r.article.scheduled ? "Scheduled." : "Published.", Draft: "Unpublished.", Archived: "Archived." }[b.dataset.to]); E.go("/ems/admin/website/news/" + r.article.id, true); } }); }; });
    $("[data-prev]", f).onclick = function () { var b = body(); $("[data-preview]").innerHTML = '<div class="site" style="min-height:0;border-radius:14px;margin-top:14px;padding:30px"><div class="s-article"><div class="s-cat">' + esc(b.category) + '</div><h1 style="margin:6px 0 10px">' + esc(b.title) + "</h1>" + (b.summary ? '<p class="lead">' + esc(b.summary) + "</p>" : "") + (cover ? '<img class="cover" src="/ems/api/v1/files/' + esc(cover) + '" alt="">' : "") + '<div class="s-prose">' + E.site.prose(b.body) + "</div></div></div>"; $("[data-preview]").scrollIntoView({ behavior: "smooth" }); };
    var del = $("[data-del]", f); if (del) del.onclick = function () { E.confirm("Delete this article?", "It is removed for good (the audit log keeps a record that it existed).", "Delete", true).then(function (ok) { if (ok) E.api("DELETE", "/web/news/" + f.dataset.id).then(function (r) { E.toast(r.success ? "Deleted." : r.message, !r.success); if (r.success) E.go("/ems/admin/website/news"); }); }); };
  } });

  /* =================== bulletin board =================== */
  var noticeForm = function (n, cats) {
    return fld("Heading", inp("title", n.title, 140)) + '<div class="row" style="gap:10px;flex-wrap:wrap">' + fld("Category", '<select name="category">' + E.opts(cats, n.category) + "</select>") + fld("Priority", '<select name="priority">' + E.opts(["Normal", "Important", "Urgent"], n.priority) + "</select>") + fld("Who sees it", '<select name="visibility">' + E.opts([["public", "Everyone (public site)"], ["staff", "Staff only"]], n.visibility) + "</select>") + fld("Status", '<select name="status">' + E.opts(["Draft", "Published", "Archived"], n.status) + "</select>") + "</div>" +
      fld("Notice", area("body", n.body, 6, 4000)) + fld("Link (optional)", inp("link", n.link, 300, "/ems/join or https://…")) +
      '<div class="row" style="gap:10px;flex-wrap:wrap">' + fld("Show from (optional)", '<input type="datetime-local" name="publishAt" value="' + esc(dtLocal(n.publishAt)) + '">') + fld("Expires (optional)", '<input type="datetime-local" name="expiresAt" value="' + esc(dtLocal(n.expiresAt)) + '">', "Expired notices are archived automatically.") + "</div>" +
      chk("pinned", n.pinned, "Pinned to the top") + " " + chk("featured", n.featured, "Featured") +
      '<div class="f wf"><span>Picture (optional)</span><input type="hidden" name="image" value="' + esc(n.imageId || "") + '"><div data-nimg>' + (n.imageId ? img(n.imageId) : "") + '</div><input type="file" accept="image/png,image/jpeg,image/webp" data-addnimg></div>';
  };
  var noticeBody = function (f) { return { title: f.title.value, category: f.category.value, priority: f.priority.value, visibility: f.visibility.value, status: f.status.value, body: f.body.value, link: f.link.value, publishAt: fromLocal(f.publishAt.value), expiresAt: fromLocal(f.expiresAt.value), pinned: f.pinned.checked, featured: f.featured.checked, image: f.image.value || null }; };
  var wireNimg = function (f) { $("[data-addnimg]", f).onchange = function (e) { var i = e.target; if (!i.files[0]) return; upload(i.files[0]).then(function (r) { i.value = ""; if (!r.success) return E.toast(r.message, true); f.image.value = r.id; $("[data-nimg]", f).innerHTML = img(r.id) + ' <button type="button" class="btn sm ghost" data-rmn>Remove</button>'; $("[data-rmn]", f).onclick = function () { f.image.value = ""; $("[data-nimg]", f).innerHTML = ""; }; }); }; };
  E.page(/^\/ems\/admin\/website\/bulletin$/, function () {
    var st = E.params().get("status") || "";
    return E.api("GET", "/web/notices" + (st ? "?status=" + st : "")).then(function (d) {
      if (!d.success) return E.errorBox(d);
      E._noticeCats = d.categories; E._notices = d.items;
      return head("Bulletin board", "Public and staff notices. Visitors can share a notice or report something wrong with it (the reports arrive in Enquiries).", '<button class="btn pri" data-newn>New notice</button>') + tabs("/bulletin") +
        '<div class="row" style="gap:6px;margin-bottom:12px">' + [["", "Current"], ["Draft", "Drafts"], ["Published", "Published"], ["Archived", "Archived"]].map(function (t) { return '<a class="btn sm' + (t[0] === st ? " pri" : " ghost") + '" href="/ems/admin/website/bulletin' + (t[0] ? "?status=" + t[0] : "") + '">' + t[1] + "</a>"; }).join("") + "</div>" +
        E.table(["Notice", "Category", "Priority", "Who", "Status", "Expires", ""], d.items.map(function (n) { return [(n.pinned ? "📌 " : "") + esc(n.title), esc(n.category), E.badge(n.priority, { Urgent: "bad", Important: "warn" }[n.priority] || ""), n.visibility === "staff" ? "Staff" : "Public", E.badge(n.expired ? "Expired" : n.status, n.status === "Published" && !n.expired ? "good" : ""), n.expiresAt ? E.fmt.dt(n.expiresAt) : "–", '<button class="btn sm ghost" data-editn="' + n.id + '">Edit</button>']; }), E.empty("No notices", "Post the first one."));
    });
  }, { title: "Bulletin board", perm: "web.bulletin", after: function () {
    var open = function (n) { E.dialog({ title: n.id ? "Edit notice" : "New notice", wide: true, body: noticeForm(n, E._noticeCats), onOpen: wireNimg, submit: function (f) { return E.send(n.id ? "PUT" : "POST", "/web/notices" + (n.id ? "/" + n.id : ""), noticeBody(f)); } }).then(function (r) { if (r) { E.toast("Saved."); E.route(); } }); };
    var nb = $("[data-newn]"); if (nb) nb.onclick = function () { open({ title: "", category: E._noticeCats[0], priority: "Normal", visibility: "public", status: "Published", body: "", link: "" }); };
    $$("[data-editn]").forEach(function (b) { b.onclick = function () { open(E._notices.filter(function (n) { return n.id === b.dataset.editn; })[0]); }; });
  } });

  /* =================== city activity feed =================== */
  E.page(/^\/ems\/admin\/website\/activity$/, function () {
    return E.api("GET", "/web/activity").then(function (d) {
      if (!d.success) return E.errorBox(d);
      return head("City activity feed", "Lines shown on City operations. Automatic lines wait here unless their kind is set to go public by itself (Website → City operations). Never write patient or incident details.", '<button class="btn pri" data-adda>Add a line</button>') + tabs("/activity") +
        E.table(["When", "Line", "Source", "Status", ""], d.items.map(function (a) { return [E.fmt.dt(a.at), esc(a.text), a.source === "auto" ? "Automatic" : "Manual" + (a.byName ? " · " + esc(a.byName) : ""), E.badge(a.status, { Approved: "good", Pending: "warn" }[a.status] || ""), (a.status !== "Approved" ? '<button class="btn sm" data-act="Approved" data-id="' + a.id + '">Approve</button> ' : "") + (a.status !== "Hidden" ? '<button class="btn sm ghost" data-act="Hidden" data-id="' + a.id + '">Hide</button>' : "")]; }), E.empty("Nothing yet", "Lines appear here as things happen."));
    });
  }, { title: "City activity", perm: "web.manage", after: function () {
    $$("[data-act]").forEach(function (b) { b.onclick = function () { E.api("PUT", "/web/activity/" + b.dataset.id, { status: b.dataset.act }).then(function (r) { E.toast(r.success ? "Done." : r.message, !r.success); E.route(); }); }; });
    var ad = $("[data-adda]"); if (ad) ad.onclick = function () { E.dialog({ title: "Add an activity line", body: fld("Line", inp("text", "", 240, "e.g. CPR awareness session at Legion Square, Saturday 8 pm")) + fld("Link (optional)", inp("link", "", 300, "/ems/bulletin")), ok: "Publish", submit: function (f) { return E.send("POST", "/web/activity", { text: f.text.value, link: f.link.value }); } }).then(function (r) { if (r) E.route(); }); };
  } });

  /* =================== enquiries =================== */
  E.page(/^\/ems\/admin\/website\/enquiries$/, function () {
    var st = E.params().get("status") || "New";
    return E.api("GET", "/web/enquiries?status=" + st).then(function (d) {
      if (!d.success) return E.errorBox(d);
      return head("Website enquiries", "Messages from the public contact form: general and recruitment enquiries, and reports of incorrect information.") + tabs("/enquiries") +
        '<div class="row" style="gap:6px;margin-bottom:12px">' + ["New", "Handled", "Spam"].map(function (t) { return '<a class="btn sm' + (t === st ? " pri" : " ghost") + '" href="/ems/admin/website/enquiries?status=' + t + '">' + t + "</a>"; }).join("") + "</div>" +
        (d.items.length ? d.items.map(function (e) { return '<div class="card"><div class="spread"><b>' + esc(e.name) + "</b>" + E.badge({ general: "General", recruitment: "Recruitment", correction: "Correction" }[e.kind], e.kind === "correction" ? "warn" : "info") + '</div><p class="muted small" style="margin:2px 0 8px">' + E.fmt.dt(e.at) + (e.contact ? " · " + esc(e.contact) : "") + (e.about ? " · about: " + esc(e.about) : "") + '</p><p style="white-space:pre-wrap;margin:0 0 10px">' + esc(e.message) + "</p>" + (e.handledByName ? '<p class="muted small">' + esc(e.status) + " by " + esc(e.handledByName) + (e.note ? ": " + esc(e.note) : "") + "</p>" : "") +
          (e.status !== "Handled" ? '<button class="btn sm pri" data-enq="Handled" data-id="' + e.id + '">Mark handled</button> ' : "") + (e.status !== "Spam" ? '<button class="btn sm ghost" data-enq="Spam" data-id="' + e.id + '">Spam</button>' : "") + "</div>"; }).join("") : '<div class="card">' + E.empty("Nothing here", st === "New" ? "No new messages." : "") + "</div>");
    });
  }, { title: "Enquiries", perm: "web.manage", after: function () {
    $$("[data-enq]").forEach(function (b) { b.onclick = function () { E.api("PUT", "/web/enquiries/" + b.dataset.id, { status: b.dataset.enq }).then(function (r) { E.toast(r.success ? "Done." : r.message, !r.success); E.route(); }); }; });
  } });

  /* =================== staff: unit status, public profile, directory, bulletin =================== */
  var ST_KIND = { available: "good", call: "bad", transport: "warn", hospital: "info", break: "", off: "", unavailable: "", leave: "info" };
  E.dashboardCards.push(function () {
    return E.api("GET", "/me/unit-status").then(function (d) {
      if (!d.success) return "";
      return '<div class="card" data-unitcard><div class="spread"><h2 style="margin:0">My unit status</h2>' + E.badge(d.labels[d.shown] || d.shown, ST_KIND[d.shown]) + '</div><p class="muted small">What the public site and dispatch see is worked out from your PHMC duty, your verified game connection and your calls' + (d.live ? "" : " (the game connection isn't live right now, so nobody counts as available)") + '. While on duty you can set:</p><div class="row" style="gap:6px">' +
        d.choices.map(function (c) { return '<button class="btn sm' + (c.key === d.mine ? " pri" : "") + '" data-unit="' + c.key + '">' + esc(c.label) + "</button>"; }).join("") + "</div></div>";
    });
  });
  E.ready.push(function (path) { if (path !== "/ems/dashboard") return; $$("[data-unit]").forEach(function (b) { b.onclick = function () { E.api("PUT", "/me/unit-status", { status: b.dataset.unit }).then(function (r) { E.toast(r.success ? "Status set." : r.message, !r.success); if (r.success) E.route(); }); }; }); });

  E.memberSections.push({ show: function (m) { return E.me && m.id === E.me.id; }, html: function () {
    return E.api("GET", "/me/public-profile").then(function (p) {
      if (!p.success) return "";
      return '<div class="card"><h2>Public website profile</h2><p class="muted small">' + (p.listed ? "You are listed on the public Our Medical Team page." : "You aren't listed on the public website.") + " Changes go to a website manager for approval.</p>" +
        (p.pending ? '<div class="msg">A change is waiting for approval (sent ' + E.fmt.dt(p.pending.at) + ").</div>" : "") +
        '<form data-pubprof novalidate>' + fld("Specialization", inp("specialization", p.pending ? p.pending.specialization : p.specialization, 80, "e.g. Trauma care")) + fld("Short biography (public)", area("bio", p.pending ? p.pending.bio : p.bio, 4, 600)) + chk("wantListed", p.pending ? p.pending.wantListed !== false : true, "Show me on the public website") +
        '<div class="msg bad" data-err hidden></div><button class="btn">Send for approval</button></form></div>';
    });
  }, wire: function () {
    var f = $("[data-pubprof]"); if (!f) return;
    f.onsubmit = function (e) { e.preventDefault(); var err = $("[data-err]", f); err.hidden = true; E.api("POST", "/me/public-profile", { bio: f.bio.value, specialization: f.specialization.value, wantListed: f.wantListed.checked }).then(function (r) { if (!r.success) { err.textContent = r.message; err.hidden = false; return; } E.toast(r.message); E.route(); }); };
  } });

  E.page(/^\/ems\/staff\/directory$/, function () {
    return E.api("GET", "/staff/directory").then(function (d) {
      if (!d.success) return E.errorBox(d);
      var LBL = { available: "Available", call: "On a call", transport: "Transporting", hospital: "At hospital", break: "On break", off: "Off duty", unavailable: "Unavailable", leave: "On leave" };
      return head("Staff directory", "Everyone in PHMC, with their current status.", '<input type="search" placeholder="Search" data-dirq style="max-width:220px" aria-label="Search the directory">') +
        E.table(["Name", "Call sign", "Rank", "Department", "Status"], d.items.map(function (m) { return [esc(m.name), esc(m.callSign || "–"), esc(m.rank), esc(m.department || "–"), E.badge(LBL[m.status] || m.status, ST_KIND[m.status])]; }), E.empty("Nobody yet"), function (i) { return ' data-name="' + esc(d.items[i].name.toLowerCase()) + '"'; });
    });
  }, { title: "Staff directory", after: function () { var q = $("[data-dirq]"); if (q) q.oninput = function () { var t = q.value.toLowerCase(); $$("tr[data-name]").forEach(function (r) { r.hidden = r.dataset.name.indexOf(t) < 0; }); }; } });

  E.page(/^\/ems\/staff\/bulletin$/, function () {
    return E.api("GET", "/staff/bulletin").then(function (d) {
      if (!d.success) return E.errorBox(d);
      return head("Bulletin board", "Public notices and staff-only notices.", E.can("web.bulletin") ? '<a class="btn" href="/ems/admin/website/bulletin">Manage</a>' : "") +
        (d.items.length ? d.items.map(function (n) { return '<div class="card"><div class="spread"><b>' + (n.pinned ? "📌 " : "") + esc(n.title) + "</b><span>" + (n.staffOnly ? E.badge("Staff only", "info") + " " : "") + (n.priority !== "Normal" ? E.badge(n.priority, n.priority === "Urgent" ? "bad" : "warn") : "") + '</span></div><p class="muted small" style="margin:2px 0 8px">' + esc(n.category) + " · " + E.fmt.date(n.at) + (n.author ? " · " + esc(n.author) : "") + '</p><div style="white-space:pre-wrap">' + esc(n.body) + "</div>" + (n.link ? '<p><a href="' + esc(n.link) + '">Open link</a></p>' : "") + "</div>"; }).join("") : '<div class="card">' + E.empty("No notices", "") + "</div>");
    });
  }, { title: "Bulletin board" });
})();
