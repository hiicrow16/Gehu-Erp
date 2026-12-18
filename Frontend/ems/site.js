// PHMC public website: front page, about, medical team, doctor profiles, city operations, newsroom, bulletin board,
// recruitment and contact. Everything comes from /public/* (fields picked on the server). No sign-in needed.
// Live: a send-only Socket.IO channel says "status" or "content" changed and the page reloads that data;
// the status also refreshes on a timer (the update frequency set in the Public Website Manager).
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc;
  var S = { site: null, hospital: null, at: 0, preview: false };

  /* ---------- data ---------- */
  function loadSite(force) {
    var preview = E.params().get("preview") === "1";
    if (!force && S.site && Date.now() - S.at < 30000 && S.preview === preview) return Promise.resolve(S);
    return E.api("GET", "/public/site" + (preview ? "?preview=1" : ""), undefined, { quiet: true }).then(function (d) {
      if (d.success) { S.site = d.site; S.hospital = d.hospital; S.recruitmentOpen = d.recruitmentOpen; S.labels = d.labels; S.preview = d.preview; S.at = Date.now(); if (!E.hospital) E.hospital = d.hospital; }
      else { S.site = null; S.off = d.message || "The public website is switched off."; }
      return S;
    });
  }
  var q = function (k) { return S.preview ? (k.indexOf("?") < 0 ? k + "?preview=1" : k + "&preview=1") : k; };
  var logoUrl = function () { var L = (S.hospital && S.hospital.logos) || {}, id = L.emsLogo || L.hospitalLogo || L.loginLogo; return id ? "/ems/api/v1/files/" + id : ""; };
  var initials = function (n) { return String(n || "?").replace(/^dr\.?\s+/i, "").split(/\s+/).map(function (w) { return w[0]; }).join("").slice(0, 2).toUpperCase(); };
  var ago = function (iso) { if (!iso) return "never"; var s = Math.round((Date.now() - new Date(iso)) / 1000); return s < 60 ? "just now" : s < 3600 ? Math.round(s / 60) + " min ago" : s < 86400 ? Math.round(s / 3600) + " h ago" : E.fmt.date(iso); };
  // light formatting for articles and notices: "# " headings, "- " lists, **bold**, blank lines between paragraphs
  function prose(t) {
    var out = [], list = null;
    String(t || "").split(/\r?\n/).forEach(function (line) {
      var l = esc(line).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
      if (/^-\s+/.test(line)) { if (!list) { list = []; } list.push("<li>" + l.replace(/^-\s+/, "") + "</li>"); return; }
      if (list) { out.push("<ul>" + list.join("") + "</ul>"); list = null; }
      if (/^#{1,3}\s+/.test(line)) out.push("<h3>" + l.replace(/^#{1,3}\s+/, "") + "</h3>");
      else if (line.trim()) out.push("<p>" + l + "</p>");
    });
    if (list) out.push("<ul>" + list.join("") + "</ul>");
    return out.join("");
  }

  /* ---------- layout ---------- */
  var NAVHREF = { home: "/ems", about: "/ems/about", team: "/ems/team", city: "/ems/city", news: "/ems/news", bulletin: "/ems/bulletin", recruitment: "/ems/join", contact: "/ems/contact" };
  function layout(active, inner) {
    var s = S.site, h = S.hospital || {}, logo = logoUrl();
    var nav = s.nav.filter(function (n) { return n.on && (n.key !== "team" || s.directory.enabled); }).map(function (n) { return '<a href="' + q(NAVHREF[n.key]) + '"' + (n.key === active ? ' class="on" aria-current="page"' : "") + ">" + esc(n.label) + "</a>"; }).join("");
    var staff = E.me ? '<a class="s-staff" href="/ems/dashboard">Staff portal</a>' : '<a class="s-staff" href="/ems/login">EMS Personnel Sign In</a>';
    return '<div class="site f-' + esc(s.appearance.font) + '" style="--acc:' + esc(s.appearance.accent) + '">' +
      (S.preview ? '<div class="s-banner">Preview of the draft: visitors don\'t see this yet. <a href="/ems/admin/website">Back to the manager</a></div>' : "") +
      '<header class="s-head"><div class="wrap"><a class="s-brand" href="' + q("/ems") + '">' + (logo ? '<img src="' + logo + '" alt="">' : "") + "<span>" + esc(h.short || "PHMC") + "<small>" + esc(h.name || "Pillbox Hill Medical Centre") + '</small></span></a><button class="s-burger" aria-label="Menu" aria-expanded="false" data-burger>☰</button><nav class="s-nav" data-nav aria-label="Main">' + nav + staff + "</nav></div></header>" +
      '<main id="s-main">' + inner + "</main>" +
      '<footer class="s-foot"><div class="wrap"><div><b>' + esc(h.name || "Pillbox Hill Medical Centre") + "</b><br>" + esc(s.footer.text || "") + '<br><span class="small">A GTA RP / FiveM roleplay department on hiicrow.site. Not a real medical service.</span></div><div>' +
      s.social.map(function (x) { return '<a href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">' + esc(x.label) + "</a>"; }).join(" · ") + (s.social.length ? "<br>" : "") + '<a href="/ems/login">EMS personnel</a> · <a href="/ems/verify">Check a certificate</a> · <a href="' + q("/ems/contact") + '">Contact</a></div></div></footer></div>';
  }
  function pageHead(eyebrow, title, sub) { return '<section class="s-page-head"><div class="wrap"><div class="s-eyebrow">' + esc(eyebrow) + "</div><h1>" + esc(title) + "</h1>" + (sub ? '<p class="muted" style="max-width:60ch;margin:0">' + sub + "</p>" : "") + "</div></section>"; }
  function offPage() { return '<div class="site"><main style="padding:80px 20px"><div class="s-signin s-card" style="text-align:center"><h1 style="margin-top:0">Pillbox Hill Medical Centre</h1><p class="muted">' + esc(S.off || "The public website isn't available right now.") + '</p><a class="s-btn pri" href="/ems/login">EMS Personnel Sign In</a></div></main></div>'; }
  function wireLayout() {
    var b = $("[data-burger]"), n = $("[data-nav]"); if (b) b.onclick = function () { var o = n.classList.toggle("open"); b.setAttribute("aria-expanded", o ? "true" : "false"); };
    if ("IntersectionObserver" in window) { var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("s-in"); io.unobserve(e.target); } }); }, { threshold: 0.08 }); $$(".s-reveal").forEach(function (el) { io.observe(el); }); }
    else $$(".s-reveal").forEach(function (el) { el.classList.add("s-in"); });
    connectLive();
  }
  // a public page: load the site settings first, then the page's own data
  function pubPage(re, active, title, view, after) {
    E.page(re, function () { var args = arguments; return loadSite().then(function () { if (!S.site) return offPage(); return Promise.resolve(view.apply(null, args)).then(function (inner) { return layout(active, inner); }); }); },
      { public: true, site: true, title: title, after: function () { if (!S.site) return; wireLayout(); if (after) after(); } });
  }

  /* ---------- live ---------- */
  var liveTimer = null, listeners = { status: [], content: [] };
  function connectLive() {
    listeners = { status: [], content: [] };
    if (!E.pubSock && window.io) {
      E.pubSock = window.io(location.origin, { path: "/ems/api/v1/live-public", transports: ["polling"], reconnectionDelay: 3000, reconnectionDelayMax: 60000 });
      E.pubSock.on("public", function (m) { (m.kinds || []).forEach(function (k) { (listeners[k] || []).forEach(function (fn) { try { fn(); } catch (e) {} }); }); });
    }
  }
  var onLive = function (kind, fn) { listeners[kind].push(fn); };

  /* ---------- live status block ---------- */
  function countUp(el, to) { var from = Number(el.dataset.v || 0); el.dataset.v = to; if (from === to || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = to; return; } var t0 = performance.now(); (function step(t) { var k = Math.min(1, (t - t0) / 700); el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); })(t0); }
  function statusHtml() { return '<div data-status><div class="s-stats">' + [1, 2, 3, 4].map(function () { return '<div class="s-skel" style="height:96px"></div>'; }).join("") + "</div></div>"; }
  function renderStatus(d) {
    var box = $("[data-status]"); if (!box) return;
    if (!d.success) { box.innerHTML = '<div class="s-note">Live status is temporarily unavailable. Try again in a moment.</div>'; return; }
    if (!d.enabled) { box.innerHTML = '<p class="muted">Live status is switched off.</p>'; return; }
    var total = d.statuses.reduce(function (t, x) { return t + x.count; }, 0) || 1;
    var fresh = box.querySelector(".s-stats[data-ready]");
    if (!fresh) box.innerHTML = '<div class="spread" style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:14px"><span class="s-live' + (d.live ? "" : " stale") + '" data-livepill></span><span class="muted small" data-updated></span></div><div class="s-stats" data-ready>' +
      d.stats.map(function (x) { return '<div class="s-stat k-' + esc(x.key) + '"><b data-stat="' + esc(x.key) + '">0</b><span>' + esc(x.label) + "</span></div>"; }).join("") + '</div><div class="s-bars" role="img" data-bars></div><div class="s-legend" data-legend></div><div data-note></div>';
    var pill = box.querySelector("[data-livepill]"); pill.className = "s-live" + (d.live ? "" : " stale"); pill.textContent = d.live ? "Live from the city" : "Live status paused";
    box.querySelector("[data-updated]").textContent = d.live ? "Updated " + ago(d.at) : d.lastVerifiedAt ? "Last verified update: " + ago(d.lastVerifiedAt) : "No verified update yet";
    d.stats.forEach(function (x) { var el = box.querySelector('[data-stat="' + x.key + '"]'); if (el) countUp(el, x.value); });
    var bars = box.querySelector("[data-bars]"); bars.setAttribute("aria-label", d.statuses.map(function (x) { return x.label + ": " + x.count; }).join(", "));
    bars.innerHTML = d.statuses.filter(function (x) { return x.count; }).map(function (x) { return '<i class="k-' + esc(x.key) + '" style="flex-grow:' + x.count / total + '" title="' + esc(x.label) + ": " + x.count + '"></i>'; }).join("");
    box.querySelector("[data-legend]").innerHTML = d.statuses.map(function (x) { return '<span class="k-' + esc(x.key) + '">' + esc(x.label) + " " + x.count + "</span>"; }).join("");
    box.querySelector("[data-note]").innerHTML = d.note ? '<div class="s-note">' + esc(d.note) + "</div>" : "";
    var big = $("[data-bignum]"); if (big) { var av = d.statuses.filter(function (x) { return x.key === "available"; })[0]; countUp(big, av ? av.count : 0); }
    var hb = $("[data-heropill]"); if (hb) { hb.className = "s-live" + (d.live ? "" : " stale"); hb.textContent = d.live ? "Live" : d.lastVerifiedAt ? "Paused: last verified " + ago(d.lastVerifiedAt) : "Paused: game server not connected"; }
  }
  function startStatus() {
    var load = function () { return E.api("GET", "/public/status", undefined, { quiet: true }).then(function (d) { renderStatus(d); return d; }); };
    load().then(function (d) { clearInterval(liveTimer); liveTimer = setInterval(function () { if (!$("[data-status]")) return clearInterval(liveTimer); load(); }, ((d && d.updateSeconds) || 20) * 1000); });
    onLive("status", load);
  }
  function hospitalBadge(h) { var k = { Operational: "var(--good)", Busy: "var(--warn)", "Limited service": "var(--warn)", Closed: "var(--bad)" }[h.state] || "var(--good)"; return '<span class="s-hosp" style="--k:' + k + '">Hospital: ' + esc(h.state) + "</span>" + (h.note ? ' <span class="muted small">' + esc(h.note) + "</span>" : ""); }

  /* ---------- cards ---------- */
  function docCard(m) {
    return '<a class="s-card s-doc" href="' + q("/ems/team/" + m.id) + '"><div class="s-av">' + (m.photo ? '<img src="' + esc(m.photo) + '" alt="" loading="lazy">' : esc(initials(m.name))) + '</div><div style="min-width:0">' + (m.featured ? '<div class="s-feat">Featured</div>' : "") + "<h3>" + esc(m.name) + "</h3>" +
      (m.rank ? '<div class="s-rank">' + esc(m.rank) + (m.department ? " · " + esc(m.department) : "") + "</div>" : "") + (m.specialization ? '<div class="muted small">' + esc(m.specialization) + "</div>" : "") +
      (m.status ? '<div class="s-st k-' + esc(m.status.key) + '">' + esc(m.status.label) + "</div>" : "") + (m.bio ? '<p class="muted small" style="margin:8px 0 0">' + esc(m.bio) + (m.bio.length >= 160 ? "…" : "") + "</p>" : "") + "</div></a>";
  }
  function newsCard(a) { return '<a class="s-card s-news" href="' + q("/ems/news/" + a.slug) + '"><div class="cover">' + (a.cover ? '<img src="' + esc(a.cover) + '" alt="" loading="lazy">' : "PHMC") + '</div><div class="body"><span class="s-cat">' + esc(a.category) + "</span>" + (a.featured ? ' <span class="s-feat">· Featured</span>' : "") + "<h3>" + esc(a.title) + '</h3><p class="muted small" style="margin:0 0 8px">' + esc(a.summary) + '</p><span class="muted small">' + E.fmt.date(a.at) + (a.author ? " · " + esc(a.author) : "") + "</span></div></a>"; }
  function noticeCard(n, full) {
    return '<article class="s-card s-notice p-' + esc(n.priority) + '" id="n-' + esc(n.id) + '"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><span class="s-cat">' + esc(n.category) + "</span><span>" + (n.pinned ? '<span class="s-pin">📌 Pinned</span> ' : "") + (n.priority !== "Normal" ? '<span class="s-pin" style="color:' + (n.priority === "Urgent" ? "#fca5a5" : "#fcd34d") + '">' + esc(n.priority) + "</span>" : "") + (n.staffOnly ? ' <span class="s-pin" style="color:#93c5fd">Staff only</span>' : "") + "</span></div><h3>" + esc(n.title) + "</h3>" +
      (n.image && full ? '<img src="' + esc(n.image) + '" alt="" loading="lazy">' : "") + '<div class="s-prose small">' + (full ? prose(n.body) : "<p>" + esc(n.body.slice(0, 180)) + (n.body.length > 180 ? "…" : "") + "</p>") + "</div>" +
      '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap"><span class="muted small">' + E.fmt.date(n.at) + (n.author ? " · " + esc(n.author) : "") + (n.expiresAt ? " · until " + E.fmt.date(n.expiresAt) : "") + "</span>" + (full ? '<span style="display:flex;gap:6px">' + (n.link ? '<a class="s-btn sm" href="' + esc(n.link) + '"' + (/^https:/.test(n.link) ? ' target="_blank" rel="noopener noreferrer"' : "") + ">Open</a>" : "") + '<button class="s-btn sm" data-share="' + esc(n.id) + '" data-title="' + esc(n.title) + '">Share</button></span>' : "") + "</div></article>";
  }
  function feedHtml(items) { return items.length ? '<ul class="s-feed">' + items.map(function (a) { return '<li><time datetime="' + esc(a.at) + '">' + ago(a.at) + "</time><span>" + (a.link ? '<a href="' + q(a.link) + '">' + esc(a.text) + "</a>" : esc(a.text)) + "</span></li>"; }).join("") + "</ul>" : '<div class="s-empty">Nothing announced yet.</div>'; }

  /* ---------- home ---------- */
  pubPage(/^\/ems$/, "home", "Pillbox Hill Medical Centre", function () {
    var s = S.site, on = function (k) { return s.sections.some(function (x) { return x.key === k && x.on; }); };
    return Promise.all([
      on("team") && s.directory.enabled ? E.api("GET", "/public/team", undefined, { quiet: true }) : null,
      on("news") ? E.api("GET", "/public/news?limit=3", undefined, { quiet: true }) : null,
      on("bulletin") ? E.api("GET", "/public/bulletin", undefined, { quiet: true }) : null,
      on("city") ? E.api("GET", "/public/activity", undefined, { quiet: true }) : null,
      on("recruitment") ? E.api("GET", "/public/recruitment", undefined, { quiet: true }) : null,
    ]).then(function (r) {
      var h = s.hero, team = r[0], news = r[1], bull = r[2], act = r[3], rec = r[4];
      var hero = '<section class="s-hero"><div class="bg">' + h.images.map(function (id, i) { return '<img src="/ems/api/v1/files/' + esc(id) + '" alt=""' + (i === 0 ? ' class="on"' : "") + ">"; }).join("") + '</div><div class="grid-lines"></div><div class="wrap"><div>' +
        "<h1>" + esc(h.heading) + "</h1>" + (h.tagline ? '<p class="tag">' + esc(h.tagline) + "</p>" : "") +
        '<svg class="s-ecg" viewBox="0 0 600 46" preserveAspectRatio="none" aria-hidden="true"><path d="M0 23 H170 L182 23 L190 8 L200 40 L210 2 L222 34 L230 23 H380 L392 23 L400 12 L410 36 L420 23 H600" fill="none" stroke="currentColor" stroke-width="2"/></svg>' +
        "<p>" + esc(h.text) + '</p><div class="acts">' + h.buttons.map(function (b, i) { return '<a class="s-btn' + (i === 0 ? " pri" : "") + '" href="' + esc(/^\/ems/.test(b.href) ? q(b.href) : b.href) + '"' + (/^https:/.test(b.href) ? ' target="_blank" rel="noopener noreferrer"' : "") + ">" + esc(b.label) + "</a>"; }).join("") + '<a class="s-btn" href="/ems/login">EMS Personnel Sign In</a></div></div>' +
        (s.city.liveStatus ? '<div class="s-livebox"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h3>DOCTORS AVAILABLE NOW</h3><span class="s-live stale" data-heropill>Checking…</span></div><div class="s-big"><b data-bignum>0</b><span class="muted">in the city</span></div>' + hospitalBadge(s.city.hospital) + '<p class="muted small" style="margin:12px 0 0">Only doctors who are on duty, verified in the city and free for a new call count as available.</p><a class="s-btn sm" style="margin-top:12px" href="' + q("/ems/city") + '">City operations →</a></div>' : "") +
        "</div></section>";
      var blocks = {
        status: function () { return s.city.liveStatus ? '<section class="s-sec" id="status"><div class="wrap s-reveal"><div class="s-sechead"><div><div class="s-eyebrow">EMS operations</div><h2>Live city status</h2></div><a class="s-btn sm" href="' + q("/ems/city") + '">What\'s happening →</a></div>' + statusHtml() + "</div></section>" : ""; },
        team: function () { if (!team || !team.success) return ""; var list = team.items.slice(0, 6); return '<section class="s-sec alt" id="team"><div class="wrap s-reveal"><div class="s-sechead"><div><div class="s-eyebrow">Our medical team</div><h2>Meet the doctors serving the city</h2></div><a class="s-btn sm" href="' + q("/ems/team") + '">Whole team →</a></div>' + (list.length ? '<div class="s-grid">' + list.map(docCard).join("") + "</div>" : '<div class="s-empty">Doctor profiles appear here once they are approved for the public website.</div>') + "</div></section>"; },
        news: function () { if (!news || !news.success) return ""; return '<section class="s-sec" id="news"><div class="wrap s-reveal"><div class="s-sechead"><div><div class="s-eyebrow">PHMC newsroom</div><h2>Latest news</h2></div><a class="s-btn sm" href="' + q("/ems/news") + '">All news →</a></div>' + (news.items.length ? '<div class="s-grid">' + news.items.map(newsCard).join("") + "</div>" : '<div class="s-empty">No news published yet.</div>') + "</div></section>"; },
        bulletin: function () { if (!bull || !bull.success) return ""; var list = bull.items.slice(0, 4); return '<section class="s-sec alt" id="bulletin"><div class="wrap s-reveal"><div class="s-sechead"><div><div class="s-eyebrow">Community bulletin board</div><h2>Notices</h2></div><a class="s-btn sm" href="' + q("/ems/bulletin") + '">Bulletin board →</a></div>' + (list.length ? '<div class="s-grid">' + list.map(function (n) { return noticeCard(n, false); }).join("") + "</div>" : '<div class="s-empty">No notices right now.</div>') + "</div></section>"; },
        city: function () { if (!act || !act.success) return ""; return '<section class="s-sec" id="city"><div class="wrap s-reveal s-split"><div><div class="s-eyebrow">What\'s happening in the city</div><h2>City activity</h2><div data-feed>' + feedHtml(act.items.slice(0, 6)) + '</div></div><div><div class="s-card"><h3 style="margin-top:0">Hospital</h3>' + hospitalBadge(s.city.hospital) + '<p class="muted small">' + esc((S.hospital && S.hospital.location) || "") + '</p><a class="s-btn sm" href="' + q("/ems/city") + '">City operations →</a></div></div></div></section>'; },
        recruitment: function () { if (!rec || !rec.success) return ""; return '<section class="s-sec alt" id="recruitment"><div class="wrap s-reveal" style="display:flex;justify-content:space-between;gap:20px;align-items:center;flex-wrap:wrap"><div><div class="s-eyebrow">Recruitment</div><h2>' + esc(rec.headline || "Join PHMC") + '</h2><p class="muted" style="margin:0">' + (rec.open ? "Recruitment is <b style=\"color:#86efac\">open</b>. " + esc(rec.positions.length ? rec.positions.length + " position" + (rec.positions.length === 1 ? "" : "s") + " available." : "") : "Recruitment is closed right now. Check back soon.") + '</p></div><div style="display:flex;gap:10px">' + (rec.open ? '<a class="s-btn pri" href="/ems/apply">Apply now</a>' : "") + '<a class="s-btn" href="' + q("/ems/join") + '">Learn more</a></div></div></section>'; },
        about: function () { var a = s.about, txt = a.body || (S.hospital && S.hospital.description) || ""; return txt ? '<section class="s-sec" id="about"><div class="wrap s-reveal" style="max-width:860px"><div class="s-eyebrow">About</div><h2>' + esc(a.title) + '</h2><div class="s-prose">' + prose(txt) + '</div><a class="s-btn sm" href="' + q("/ems/about") + '">More about PHMC →</a></div></section>' : ""; },
        contact: function () { var c = s.contact; return '<section class="s-sec alt" id="contact"><div class="wrap s-reveal" style="display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap;align-items:center"><div><div class="s-eyebrow">Contact</div><h2>Get in touch</h2><p class="muted" style="margin:0">' + esc(c.text || "Questions, recruitment enquiries or a correction to something on this site.") + '</p></div><a class="s-btn pri" href="' + q("/ems/contact") + '">Contact PHMC</a></div></section>'; },
      };
      return hero + s.sections.filter(function (x) { return x.on && blocks[x.key]; }).map(function (x) { return blocks[x.key](); }).join("");
    });
  }, function () {
    if ($("[data-status]") || $("[data-bignum]")) startStatus();
    var imgs = $$(".s-hero .bg img"), i = 0; if (imgs.length > 1) { var t = setInterval(function () { if (!document.body.contains(imgs[0])) return clearInterval(t); imgs[i].classList.remove("on"); i = (i + 1) % imgs.length; imgs[i].classList.add("on"); }, 7000); }
    onLive("content", function () { S.at = 0; if (location.pathname.replace(/\/+$/, "") === "/ems") E.route(); });
  });

  /* ---------- about ---------- */
  pubPage(/^\/ems\/about$/, "about", "About PHMC", function () {
    var a = S.site.about, h = S.hospital || {};
    return pageHead("About PHMC", a.title, esc(h.description || "")) + '<section class="s-sec"><div class="wrap s-split"><div class="s-prose">' + (prose(a.body) || '<p class="muted">More about the department will be published here.</p>') + '</div><div class="s-card"><dl class="s-kv">' +
      (h.name ? "<dt>Hospital</dt><dd>" + esc(h.name) + "</dd>" : "") + (h.department ? "<dt>Department</dt><dd>" + esc(h.department) + "</dd>" : "") + (h.location ? "<dt>Location</dt><dd>" + esc(h.location) + "</dd>" : "") + "<dt>Status</dt><dd>" + hospitalBadge(S.site.city.hospital) + "</dd></dl></div></div></section>";
  });

  /* ---------- medical team ---------- */
  pubPage(/^\/ems\/team$/, "team", "Our medical team", function () {
    var p = E.params(), qs = ["q", "rank", "status"].filter(function (k) { return p.get(k); }).map(function (k) { return k + "=" + encodeURIComponent(p.get(k)); }).join("&");
    return E.api("GET", "/public/team" + (qs ? "?" + qs : ""), undefined, { quiet: true }).then(function (d) {
      if (!d.success) return pageHead("Our medical team", "Meet our medical team", "") + '<section class="s-sec"><div class="wrap"><div class="s-empty">' + esc(d.message) + "</div></div></section>";
      return pageHead("Our medical team", "Meet our medical team", "The doctors and EMS personnel serving Los Santos." + (d.live ? "" : " Live availability is paused right now.")) +
        '<section class="s-sec"><div class="wrap"><form class="s-chips" data-teamf style="align-items:center"><input class="s-input" name="q" placeholder="Search by name" value="' + esc(p.get("q") || "") + '" style="max-width:260px" aria-label="Search by name">' +
        '<select class="s-input" name="rank" style="max-width:220px" aria-label="Rank"><option value="">All ranks</option>' + d.ranks.map(function (r) { return '<option' + (p.get("rank") === r ? " selected" : "") + ">" + esc(r) + "</option>"; }).join("") + "</select>" +
        (d.statuses.length ? '<select class="s-input" name="status" style="max-width:220px" aria-label="Availability"><option value="">Any availability</option>' + d.statuses.map(function (x) { return '<option value="' + esc(x.key) + '"' + (p.get("status") === x.key ? " selected" : "") + ">" + esc(x.label) + "</option>"; }).join("") + "</select>" : "") +
        '<button class="s-btn sm">Search</button></form>' + (d.items.length ? '<div class="s-grid">' + d.items.map(docCard).join("") + "</div>" : '<div class="s-empty">' + (qs ? "Nobody matches that search." : "Doctor profiles appear here once they are approved for the public website.") + "</div>") + "</div></section>";
    });
  }, function () {
    var f = $("[data-teamf]"); if (f) { f.onsubmit = function (e) { e.preventDefault(); var v = []; ["q", "rank", "status"].forEach(function (k) { if (f[k] && f[k].value) v.push(k + "=" + encodeURIComponent(f[k].value)); }); if (S.preview) v.push("preview=1"); E.go("/ems/team" + (v.length ? "?" + v.join("&") : "")); }; $$("select", f).forEach(function (s) { s.onchange = function () { f.requestSubmit ? f.requestSubmit() : f.onsubmit(new Event("submit")); }; }); }
    onLive("status", function () { if (/^\/ems\/team$/.test(location.pathname)) E.route(); });
  });
  pubPage(/^\/ems\/team\/([a-f0-9]{24})$/, "team", "Doctor profile", function (id) {
    return E.api("GET", "/public/team/" + id, undefined, { quiet: true }).then(function (d) {
      if (!d.success) return pageHead("Our medical team", "Profile not found", "This profile isn't public.") + '<section class="s-sec"><div class="wrap"><a class="s-btn" href="' + q("/ems/team") + '">Back to the team</a></div></section>';
      var m = d.member;
      return '<section class="s-page-head"><div class="wrap" style="display:flex;gap:26px;align-items:center;flex-wrap:wrap"><div class="s-av lg">' + (m.photo ? '<img src="' + esc(m.photo) + '" alt="Photo of ' + esc(m.name) + '">' : esc(initials(m.name))) + '</div><div><div class="s-eyebrow">' + esc(m.department || "Pillbox Hill Medical Centre") + "</div><h1>" + esc(m.name) + "</h1>" + (m.rank ? '<div class="s-rank" style="font-size:1.05rem">' + esc(m.rank) + "</div>" : "") +
        (m.status ? '<div class="s-st k-' + esc(m.status.key) + '" style="font-size:.9rem">' + esc(m.status.label) + (m.status.live ? "" : " (last verified)") + "</div>" : "") + (m.onLeave ? '<div class="muted small">On leave</div>' : "") + "</div></div></section>" +
        '<section class="s-sec"><div class="wrap s-split"><div>' + (m.bio ? '<h2 style="font-size:1.3rem">Biography</h2><div class="s-prose">' + prose(m.bio) + "</div>" : "") +
        (m.achievements && m.achievements.length ? '<h2 style="font-size:1.3rem;margin-top:26px">Achievements</h2><ul class="s-feed">' + m.achievements.map(function (a) { return "<li><time>" + E.fmt.date(a.at) + "</time><span><b>" + esc(a.kind) + ":</b> " + esc(a.title) + "</span></li>"; }).join("") + "</ul>" : "") +
        '</div><div class="s-card"><dl class="s-kv">' + (m.rank ? "<dt>Rank</dt><dd>" + esc(m.rank) + "</dd>" : "") + (m.department ? "<dt>Department</dt><dd>" + esc(m.department) + "</dd>" : "") + (m.specialization ? "<dt>Specialization</dt><dd>" + esc(m.specialization) + "</dd>" : "") +
        (m.joined ? "<dt>Joined</dt><dd>" + E.fmt.date(m.joined) + "</dd>" : "") + (m.service ? "<dt>Service</dt><dd>" + esc(m.service.rank) + " since " + E.fmt.date(m.service.since) + "</dd>" : "") + "</dl>" +
        (m.certifications && m.certifications.length ? '<h3 style="margin:18px 0 6px;font-size:1rem">Qualifications</h3><ul style="margin:0;padding-left:18px">' + m.certifications.map(function (c) { return "<li>" + esc(c.title) + ' <span class="muted small">' + E.fmt.date(c.at) + "</span></li>"; }).join("") + "</ul>" : "") +
        '<p class="small" style="margin-top:18px"><a href="' + q("/ems/contact?kind=correction&about=" + encodeURIComponent("Profile: " + m.name)) + '">Report something wrong on this profile</a></p></div></div></section>';
    });
  });

  /* ---------- city operations ---------- */
  function mapHtml(m) {
    // game coordinates → the picture: x -4000…4500, y -4000…8000 (whole map), north up
    var X0 = -4000, X1 = 4500, Y0 = -4000, Y1 = 8000, W = 850, H = 1200;
    var px = function (x) { return ((x - X0) / (X1 - X0)) * W; }, py = function (y) { return H - ((y - Y0) / (Y1 - Y0)) * H; };
    var grid = ""; for (var gx = -4000; gx <= 4500; gx += 1000) grid += '<line x1="' + px(gx) + '" y1="0" x2="' + px(gx) + '" y2="' + H + '" stroke="rgba(255,255,255,.05)"/>'; for (var gy = -4000; gy <= 8000; gy += 1000) grid += '<line x1="0" y1="' + py(gy) + '" x2="' + W + '" y2="' + py(gy) + '" stroke="rgba(255,255,255,.05)"/>';
    return '<div class="s-map">' + (m.image ? '<img src="/ems/api/v1/files/' + esc(m.image) + '" alt="">' : "") + '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Map of public PHMC service locations">' + (m.image ? "" : grid + '<text x="' + px(0) + '" y="' + py(7400) + '" fill="rgba(255,255,255,.25)" font-size="26" text-anchor="middle">Blaine County</text><text x="' + px(200) + '" y="' + py(-2400) + '" fill="rgba(255,255,255,.25)" font-size="26" text-anchor="middle">Los Santos</text>') +
      m.points.map(function (p) { var x = px(p.x), y = py(p.y), hosp = /hosp/i.test(p.kind); return '<g><title>' + esc(p.name + " (" + p.kind + ")" + (p.note ? ": " + p.note : "")) + '</title><circle cx="' + x + '" cy="' + y + '" r="' + (hosp ? 13 : 9) + '" fill="' + (hosp ? "#ef4444" : "#3b82f6") + '" stroke="#0a111f" stroke-width="3"/>' + (hosp ? '<path d="M' + (x - 6) + " " + y + "h12M" + x + " " + (y - 6) + 'v12" stroke="#fff" stroke-width="3"/>' : "") + '<text x="' + (x + 18) + '" y="' + (y + 6) + '" fill="#eef3fb" font-size="22">' + esc(p.name) + "</text></g>"; }).join("") + "</svg></div>";
  }
  pubPage(/^\/ems\/city$/, "city", "City operations", function () {
    var s = S.site;
    return Promise.all([E.api("GET", "/public/activity", undefined, { quiet: true }), E.api("GET", "/public/bulletin?category=" + encodeURIComponent("Upcoming activities"), undefined, { quiet: true }), E.api("GET", "/public/recruitment", undefined, { quiet: true })]).then(function (r) {
      var act = r[0].items || [], up = r[1].items || [], rec = r[2];
      return pageHead("City operations", "What's happening in the city?", "Live EMS availability and public updates from Pillbox Hill Medical Centre. Patient details, exact incident locations and unit positions are never shown.") +
        (s.city.liveStatus ? '<section class="s-sec"><div class="wrap"><div class="s-sechead"><div><div class="s-eyebrow">EMS operations</div><h2>Live city status</h2></div>' + hospitalBadge(s.city.hospital) + "</div>" + statusHtml() + "</div></section>" : "") +
        '<section class="s-sec alt"><div class="wrap s-split"><div><div class="s-eyebrow">Activity</div><h2>City activity feed</h2><div data-feed>' + feedHtml(act) + "</div></div><div>" +
        '<div class="s-card" style="margin-bottom:16px"><h3 style="margin-top:0">Upcoming activities</h3>' + (up.length ? up.slice(0, 5).map(function (n) { return '<p style="margin:0 0 10px"><b>' + esc(n.title) + '</b><br><span class="muted small">' + esc(n.body.slice(0, 120)) + "</span></p>"; }).join("") : '<p class="muted small">Nothing scheduled right now.</p>') + "</div>" +
        '<div class="s-card"><h3 style="margin-top:0">Recruitment</h3><p class="muted small">' + (rec.open ? "Recruitment is open." : "Recruitment is closed right now.") + '</p><a class="s-btn sm" href="' + q("/ems/join") + '">Recruitment →</a></div>' +
        '<div class="s-card" style="margin-top:16px"><h3 style="margin-top:0">Medical certificates</h3><p class="muted small">Need a medical clearance or fitness certificate for a job, licence or police application? Ask a PHMC doctor.</p><a class="s-btn sm" href="' + q("/ems/medical") + '">Request a certificate →</a> <a class="s-btn sm ghost" href="' + q("/ems/verify") + '">Check a certificate</a></div></div></div></section>' +
        (s.city.map.enabled ? '<section class="s-sec"><div class="wrap"><div class="s-eyebrow">Map</div><h2>Public service locations</h2><p class="muted">Hospitals and announced public service locations only.</p>' + mapHtml(s.city.map) + "</div></section>" : "");
    });
  }, function () {
    if ($("[data-status]")) startStatus();
    onLive("content", function () { E.api("GET", "/public/activity", undefined, { quiet: true }).then(function (d) { var f = $("[data-feed]"); if (f && d.success) { f.innerHTML = feedHtml(d.items); var li = f.querySelector("li"); if (li) li.classList.add("new"); } }); });
  });

  /* ---------- newsroom ---------- */
  pubPage(/^\/ems\/news$/, "news", "Newsroom", function () {
    var p = E.params(), qq = p.get("q") || "", cat = p.get("category") || "";
    return E.api("GET", "/public/news?limit=30" + (qq ? "&q=" + encodeURIComponent(qq) : "") + (cat ? "&category=" + encodeURIComponent(cat) : ""), undefined, { quiet: true }).then(function (d) {
      return pageHead("PHMC newsroom", "News & announcements", "Department announcements, new staff, training, medical awareness and hospital updates.") +
        '<section class="s-sec"><div class="wrap"><form class="s-chips" data-newsf><input class="s-input" name="q" placeholder="Search news" value="' + esc(qq) + '" style="max-width:260px" aria-label="Search news"><button class="s-btn sm">Search</button></form><div class="s-chips"><a class="s-chip' + (!cat ? " on" : "") + '" href="' + q("/ems/news") + '">All</a>' +
        (d.categories || []).map(function (c) { return '<a class="s-chip' + (cat === c ? " on" : "") + '" href="' + q("/ems/news?category=" + encodeURIComponent(c)) + '">' + esc(c) + "</a>"; }).join("") + "</div>" +
        ((d.items || []).length ? '<div class="s-grid">' + d.items.map(newsCard).join("") + "</div>" : '<div class="s-empty">' + (qq || cat ? "No articles match." : "No news published yet.") + "</div>") + "</div></section>";
    });
  }, function () { var f = $("[data-newsf]"); if (f) f.onsubmit = function (e) { e.preventDefault(); E.go(q("/ems/news?q=" + encodeURIComponent(f.q.value))); }; onLive("content", function () { if (location.pathname === "/ems/news") E.route(); }); });
  pubPage(/^\/ems\/news\/([a-z0-9-]{3,80})$/, "news", "News", function (slug) {
    return E.api("GET", "/public/news/" + slug, undefined, { quiet: true }).then(function (d) {
      if (!d.success) return pageHead("PHMC newsroom", "Article not found", "It may have been unpublished.") + '<section class="s-sec"><div class="wrap"><a class="s-btn" href="' + q("/ems/news") + '">All news</a></div></section>';
      var a = d.article; document.title = a.title + " · PHMC";
      return '<section class="s-sec"><div class="wrap s-article"><a class="muted small" href="' + q("/ems/news") + '">← Newsroom</a><div class="s-cat" style="margin-top:18px">' + esc(a.category) + '</div><h1 style="font-size:clamp(1.8rem,3.4vw,2.6rem);margin:6px 0 10px;line-height:1.15">' + esc(a.title) + '</h1><p class="muted small">' + E.fmt.date(a.at) + (a.author ? " · " + esc(a.author) : "") + "</p>" +
        (a.summary ? '<p class="lead">' + esc(a.summary) + "</p>" : "") + (a.cover ? '<img class="cover" src="' + esc(a.cover) + '" alt="">' : "") + '<div class="s-prose">' + prose(a.body) + '</div><p><button class="s-btn sm" data-sharearticle>Share</button></p></div></section>' +
        (d.more.length ? '<section class="s-sec alt"><div class="wrap"><h2 style="font-size:1.3rem">More news</h2><div class="s-grid">' + d.more.map(newsCard).join("") + "</div></div></section>" : "");
    });
  }, function () { var b = $("[data-sharearticle]"); if (b) b.onclick = function () { share(document.title, location.href); }; });

  /* ---------- bulletin board ---------- */
  function share(title, url) {
    if (navigator.share) return navigator.share({ title: title, url: url }).catch(function () {});
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { E.toast("Link copied."); }, function () { window.prompt("Copy this link:", url); });
  }
  pubPage(/^\/ems\/bulletin$/, "bulletin", "Bulletin board", function () {
    var cat = E.params().get("category") || "";
    return E.api("GET", "/public/bulletin" + (cat ? "?category=" + encodeURIComponent(cat) : ""), undefined, { quiet: true }).then(function (d) {
      return pageHead("Community bulletin board", "PHMC community bulletin board", "Official notices, recruitment, medical awareness and upcoming activities. " + (E.me ? '<a href="/ems/staff/bulletin">Staff notices</a>' : "")) +
        '<section class="s-sec"><div class="wrap"><div class="s-chips"><a class="s-chip' + (!cat ? " on" : "") + '" href="' + q("/ems/bulletin") + '">All</a>' + (d.categories || []).map(function (c) { return '<a class="s-chip' + (cat === c ? " on" : "") + '" href="' + q("/ems/bulletin?category=" + encodeURIComponent(c)) + '">' + esc(c) + "</a>"; }).join("") + "</div>" +
        ((d.items || []).length ? '<div class="s-grid" style="grid-template-columns:repeat(auto-fill,minmax(320px,1fr))">' + d.items.map(function (n) { return noticeCard(n, true); }).join("") + "</div>" : '<div class="s-empty">No notices ' + (cat ? "in this category " : "") + "right now.</div>") +
        '<p class="small muted" style="margin-top:24px">Something wrong on a notice? <a href="' + q("/ems/contact?kind=correction") + '">Tell us</a>.</p></div></section>';
    });
  }, function () {
    $$("[data-share]").forEach(function (b) { b.onclick = function () { share(b.dataset.title, location.origin + "/ems/bulletin#n-" + b.dataset.share); }; });
    if (location.hash) { var el = document.querySelector(location.hash.replace(/[^#a-z0-9-]/gi, "")); if (el) el.scrollIntoView({ block: "center" }); }
    onLive("content", function () { if (location.pathname === "/ems/bulletin") E.route(); });
  });

  /* ---------- recruitment ---------- */
  pubPage(/^\/ems\/join$/, "recruitment", "Recruitment", function () {
    return E.api("GET", "/public/recruitment", undefined, { quiet: true }).then(function (d) {
      var block = function (t, x) { return x ? '<div class="s-card" style="margin-bottom:14px"><h3 style="margin-top:0">' + esc(t) + '</h3><div class="s-prose small">' + prose(x) + "</div></div>" : ""; };
      return pageHead("Recruitment", d.headline || "Join the PHMC medical team", (d.open ? '<span class="s-live">Recruitment open</span>' : '<span class="s-live stale">Recruitment closed</span>') + (d.intro ? " " + esc(d.intro) : "")) +
        '<section class="s-sec"><div class="wrap s-split"><div>' + (d.positions.length ? '<h2 style="font-size:1.3rem">Open positions</h2><div class="s-grid" style="margin-bottom:24px">' + d.positions.map(function (p) { return '<div class="s-card"><h3 style="margin-top:0">' + esc(p.title) + '</h3><p class="muted small">' + esc(p.about) + "</p>" + (p.requirements ? '<p class="small"><b>Requirements:</b> ' + esc(p.requirements) + "</p>" : "") + "</div>"; }).join("") + "</div>" : "") +
        block("Requirements", d.requirements) + (d.test && d.test.questions ? '<div class="s-card" style="margin-bottom:14px"><h3 style="margin-top:0">Application test</h3><p class="muted small" style="margin:0 0 8px">The application form includes a short test of ' + d.test.questions + " questions" + (d.test.scored ? ", " + d.test.scored + " of them on basic medical knowledge" : "") + '. Answer in your own words. Command staff read every answer.</p>' + (d.test.sections.length ? '<ul class="small" style="margin:0 0 10px;padding-left:18px">' + d.test.sections.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>" : "") + (d.open ? '<a class="s-btn sm pri" href="/ems/apply">Start the application</a>' : '<span class="muted small">Opens when recruitment opens.</span>') + "</div>" : "") + block("What we expect", d.expectations) + block("How to apply", d.process) + block("Training", d.training) +
        (d.faq.length ? '<h2 style="font-size:1.3rem;margin-top:24px">Frequently asked questions</h2><div class="s-faq">' + d.faq.map(function (f) { return "<details><summary>" + esc(f.q) + "</summary><p>" + esc(f.a) + "</p></details>"; }).join("") + "</div>" : "") +
        '</div><div><div class="s-card" style="position:sticky;top:90px"><h3 style="margin-top:0">' + (d.open ? "Ready to apply?" : "Applications are closed") + '</h3><p class="muted small">' + (d.open ? "The application takes a few minutes. Command staff review every application." : "We'll announce the next recruitment drive on the newsroom and bulletin board.") + "</p>" +
        (d.open ? '<a class="s-btn pri" href="/ems/apply">Apply now</a>' : "") + ' <a class="s-btn" href="' + q("/ems/contact?kind=recruitment") + '">Ask a question</a></div></div></div></section>';
    });
  });

  /* ---------- contact ---------- */
  pubPage(/^\/ems\/contact$/, "contact", "Contact", function () {
    var c = S.site.contact, p = E.params(), kind = ["general", "recruitment", "correction"].indexOf(p.get("kind")) >= 0 ? p.get("kind") : "general";
    return E.api("GET", "/public/enquiry", undefined, { quiet: true }).then(function (cap) {
      return pageHead("Contact", "Contact PHMC", esc(c.text || "Questions, recruitment enquiries or corrections. Command staff read every message.")) +
        '<section class="s-sec"><div class="wrap s-split"><form class="s-card s-form" data-enq novalidate><h2 style="font-size:1.2rem;margin-top:0">Send a message</h2>' +
        '<label><span>About</span><select class="s-input" name="kind"><option value="general"' + (kind === "general" ? " selected" : "") + '>General enquiry</option><option value="recruitment"' + (kind === "recruitment" ? " selected" : "") + '>Recruitment enquiry</option><option value="correction"' + (kind === "correction" ? " selected" : "") + ">Report something incorrect on this site</option></select></label>" +
        '<label><span>Your name (your character\'s name is fine)</span><input class="s-input" name="name" maxlength="80" autocomplete="name"></label><label><span>How to reach you (Discord name or email, optional)</span><input class="s-input" name="contact" maxlength="120"></label>' +
        '<label' + (kind === "correction" ? "" : ' hidden') + ' data-about><span>What is wrong (which page or notice)</span><input class="s-input" name="about" maxlength="200" value="' + esc(p.get("about") || "") + '"></label>' +
        '<label><span>Message</span><textarea class="s-input" name="message" rows="5" maxlength="2000"></textarea></label><input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">' +
        (cap.captcha ? '<label><span>Type the letters in the picture</span><div style="display:flex;gap:10px;align-items:center"><span data-cap style="background:#fff;border-radius:8px;display:inline-block;line-height:0">' + cap.captcha.svg + '</span><input class="s-input" name="captcha" maxlength="8" autocomplete="off" style="max-width:140px"></div><input type="hidden" name="captchaToken" value="' + esc(cap.captcha.token) + '"></label>' : "") +
        '<div data-msg></div><button class="s-btn pri">Send</button></form><div class="s-card"><h3 style="margin-top:0">Pillbox Hill Medical Centre</h3><dl class="s-kv">' + (c.address || (S.hospital && S.hospital.location) ? "<dt>Address</dt><dd>" + esc(c.address || S.hospital.location) + "</dd>" : "") + (c.hours ? "<dt>Hours</dt><dd>" + esc(c.hours) + "</dd>" : "") + (c.phone ? "<dt>Phone</dt><dd>" + esc(c.phone) + "</dd>" : "") +
        (c.email ? '<dt>Email</dt><dd><a href="mailto:' + esc(c.email) + '">' + esc(c.email) + "</a></dd>" : "") + (c.discord ? '<dt>Discord</dt><dd><a href="' + esc(c.discord) + '" target="_blank" rel="noopener noreferrer">Join our Discord</a></dd>' : "") + "</dl><p class=\"muted small\">In an emergency in the city, call EMS in game. This form isn't watched live.</p></div></div></section>";
    });
  }, function () {
    var f = $("[data-enq]"); if (!f) return;
    f.kind.onchange = function () { $("[data-about]", f).hidden = f.kind.value !== "correction"; };
    f.onsubmit = function (e) { e.preventDefault(); var d = E.formData(f), msg = $("[data-msg]", f), btn = $("button", f); E.busy(btn, true);
      E.api("POST", "/public/enquiry", d, { quiet: true }).then(function (r) { E.busy(btn, false);
        if (!r.success) { msg.innerHTML = '<div class="s-msg bad">' + esc(r.message) + "</div>"; E.api("GET", "/public/enquiry", undefined, { quiet: true }).then(function (c) { if (c.captcha && f.captchaToken) { $("[data-cap]", f).innerHTML = c.captcha.svg; f.captchaToken.value = c.captcha.token; f.captcha.value = ""; } }); return; }
        f.innerHTML = '<h2 style="font-size:1.2rem;margin-top:0">Thank you</h2><div class="s-msg good">Your message reached PHMC command staff.</div>'; }); };
  });

  E.site = { load: loadSite, prose: prose };
})();
