/* haldwani.js - programme finder and count-up figures for haldwani.html.
   Programme list taken from the Haldwani department pages on gehu.ac.in (December 2026).
   To change it, edit PROGRAMMES below; `course` must match an <option value> in apply.html. */
(function () {
  var DEPTS = {
    cse: "Computer Science & Engineering",
    ca: "Computer Applications",
    mgmt: "Management",
    com: "Commerce",
    hm: "Hospitality",
    media: "Media & Mass Communication"
  };
  var PROGRAMMES = [
    { d: "cse", l: "UG", n: "B.Tech Computer Science & Engineering", course: "B.Tech", t: "Programming, systems and software engineering, with labs, workshops and guest lectures built into the course." },
    { d: "cse", l: "UG", n: "B.Tech CSE (Hons) with specialisation", course: "B.Tech CSE (Hons)", t: "The CSE degree with a specialisation track such as AI & Machine Learning or Cyber Security." },
    { d: "cse", l: "UG", n: "B.Tech AI & Data Science", course: "B.Tech AI & Data Science", t: "Machine learning, statistics and data engineering on top of a computer-science core." },
    { d: "cse", l: "PG", n: "M.Tech Computer Science & Engineering", course: "M.Tech CSE", t: "Postgraduate study and research in advanced computing." },
    { d: "ca", l: "UG", n: "BCA", course: "BCA", t: "Programming, databases, web development and software engineering." },
    { d: "ca", l: "UG", n: "BCA AI & Data Science", course: "BCA AI & Data Science", t: "Computer applications with an artificial-intelligence and data focus." },
    { d: "ca", l: "UG", n: "B.Sc Information Technology", course: "B.Sc IT", t: "Networks, systems and applications for IT careers." },
    { d: "ca", l: "UG", n: "B.Sc Animation & Gaming", course: "B.Sc Animation & Gaming", t: "Design, 3D animation and game development." },
    { d: "mgmt", l: "UG", n: "BBA", course: "BBA", t: "Marketing, finance, HR and operations, with ethics, communication and entrepreneurship." },
    { d: "mgmt", l: "UG", n: "BBA Business Analytics", course: "BBA Business Analytics", t: "Management with data and analytics tools for decision-making." },
    { d: "mgmt", l: "UG", n: "BBA (Hons) E-commerce & Digital Marketing", course: "BBA (Hons) E-commerce & Digital Marketing", t: "Online business, digital campaigns and marketplaces." },
    { d: "mgmt", l: "UG", n: "BBA (Hons) Artificial Intelligence", course: "BBA (Hons) Artificial Intelligence", t: "Business administration with applied AI." },
    { d: "mgmt", l: "PG", n: "MBA", course: "MBA", t: "Strategy, organisational behaviour and international business, with case studies and industry projects." },
    { d: "com", l: "UG", n: "B.Com (Hons)", course: "B.Com (Hons)", t: "Accounting, finance and business law, with a computer lab for accounting tools." },
    { d: "com", l: "UG", n: "B.Com (Hons) with Research", course: "B.Com (Hons) with Research", t: "The honours commerce degree with a research component." },
    { d: "com", l: "UG", n: "B.Com (Hons) International Finance", course: "B.Com (Hons) International Finance", t: "Commerce with a focus on global finance and reporting." },
    { d: "hm", l: "UG", n: "Bachelor of Hotel Management", course: "BHM", t: "Food & beverage, front office, revenue and events, with industry internships." },
    { d: "hm", l: "UG", n: "B.Sc Hotel Management", course: "B.Sc Hotel Management", t: "Hospitality operations and service management." },
    { d: "media", l: "UG", n: "BJMC Journalism & Mass Communication", course: "BJMC", t: "Reporting, writing, editing and media for print, broadcast and digital." }
  ];
  var LEVEL = { UG: "Undergraduate", PG: "Postgraduate" };
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* ---------- programme finder ---------- */
  function finder() {
    var grid = document.getElementById("hlGrid"), chips = document.getElementById("hlChips"), levels = document.getElementById("hlLevels"), count = document.getElementById("hlCount");
    if (!grid) return;
    var state = { d: "all", l: "all" };
    var html = '<button type="button" class="hl-chip" data-d="all" aria-pressed="true">All<b>' + PROGRAMMES.length + "</b></button>";
    Object.keys(DEPTS).forEach(function (k) {
      var n = PROGRAMMES.filter(function (p) { return p.d === k; }).length;
      html += '<button type="button" class="hl-chip" data-d="' + k + '" aria-pressed="false">' + DEPTS[k] + "<b>" + n + "</b></button>";
    });
    chips.innerHTML = html;

    function render() {
      var list = PROGRAMMES.filter(function (p) { return (state.d === "all" || p.d === state.d) && (state.l === "all" || p.l === state.l); });
      grid.innerHTML = list.map(function (p, i) {
        var href = "apply.html?campus=Haldwani&course=" + encodeURIComponent(p.course);
        return '<a class="hl-card' + (reduce ? "" : " enter") + '" style="--k:' + i + '" href="' + href + '">' +
          '<span class="meta"><span>' + esc(DEPTS[p.d]) + "</span><span>" + LEVEL[p.l] + "</span></span>" +
          "<h3>" + esc(p.n) + "</h3><p>" + esc(p.t) + '</p><span class="go">Apply for Haldwani</span></a>';
      }).join("") || '<p class="hl-card"><span>No programme matches. Try another filter.</span></p>';
      count.textContent = "Showing " + list.length + " of " + PROGRAMMES.length + " programmes";
    }
    chips.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      state.d = b.getAttribute("data-d");
      Array.prototype.forEach.call(chips.children, function (c) { c.setAttribute("aria-pressed", String(c === b)); });
      render();
    });
    levels.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      state.l = b.getAttribute("data-l");
      Array.prototype.forEach.call(levels.children, function (c) { c.setAttribute("aria-pressed", String(c === b)); });
      render();
    });
    render();
  }

  /* ---------- figures count up once they are on screen ---------- */
  function countUp() {
    var els = Array.prototype.slice.call(document.querySelectorAll("[data-count]"));
    function run(el) {
      var to = +el.getAttribute("data-count"), start = performance.now(), dur = 1600;
      var fmt = function (n) { return Math.round(n).toLocaleString("en-IN"); };
      if (reduce) { el.textContent = fmt(to); return; }
      (function step(t) {
        var k = Math.min(1, (t - start) / dur), e = 1 - Math.pow(1 - k, 4);
        el.textContent = fmt(to * e);
        if (k < 1) requestAnimationFrame(step);
      })(start);
    }
    if (!("IntersectionObserver" in window)) { els.forEach(run); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (en) { if (en.isIntersecting) { run(en.target); io.unobserve(en.target); } });
    }, { threshold: 0.6 });
    els.forEach(function (el) { io.observe(el); });
  }


  /* ---------- game teaser: live preview of the real map with moving traffic ---------- */
  function gamePreview() {
    var cv = document.getElementById("hlGameMap"); if (!cv) return;
    var started = false;
    function start() {
      if (started) return; started = true;
      fetch("game/haldwani-map.json").then(function (r) { return r.json(); }).then(function (M) {
        var ctx = cv.getContext("2d"), dpr = Math.min(window.devicePixelRatio || 1, 2);
        // frame central Haldwani: Kathgodam road to Mangal Parao
        var cx = 900, cy = -600, span = 6200;
        var mains = M.roads.filter(function (r) { return r[0] <= 2 && r[2].length >= 6; });
        var dots = [];
        for (var i = 0; i < 26; i++) { var r = mains[(Math.random() * mains.length) | 0]; dots.push({ p: r[2], t: Math.random(), v: (0.04 + Math.random() * 0.08) * (Math.random() < 0.5 ? 1 : -1), you: i === 0 }); }
        var base = document.createElement("canvas"), running = false;
        function size() {
          var b = cv.getBoundingClientRect(); cv.width = base.width = Math.max(1, b.width * dpr); cv.height = base.height = Math.max(1, b.height * dpr);
          var o = base.getContext("2d"), W = base.width, H = base.height, s = Math.max(W, H) / span;
          o.fillStyle = "#cfd3b8"; o.fillRect(0, 0, W, H);
          o.setTransform(s, 0, 0, s, W / 2 - cx * s, H / 2 - cy * s); o.lineCap = o.lineJoin = "round";
          M.rivers.forEach(function (r) { o.beginPath(); for (var i = 0; i < r.length; i += 2) o[i ? "lineTo" : "moveTo"](r[i], r[i + 1]); o.strokeStyle = "#8dbbd5"; o.lineWidth = 90; o.stroke(); });
          [[4, "#eef0e6", 1.2], [3, "#ffffff", 2], [2, "#ffffff", 2.6], [1, "#f2c46d", 3.6], [0, "#f2c46d", 4.2]].forEach(function (g) {
            o.beginPath(); M.roads.forEach(function (r) { if (r[0] !== g[0]) return; var p = r[2]; for (var i = 0; i < p.length; i += 2) o[i ? "lineTo" : "moveTo"](p[i], p[i + 1]); });
            o.strokeStyle = g[1]; o.lineWidth = g[2] * dpr / s; o.stroke();
          });
        }
        size(); addEventListener("resize", size);
        function at(p, t) {
          var n = p.length / 2 - 1, f = Math.max(0, Math.min(n - 1e-6, t * n)), i = Math.floor(f), k = f - i;
          return [p[i * 2] + (p[i * 2 + 2] - p[i * 2]) * k, p[i * 2 + 1] + (p[i * 2 + 3] - p[i * 2 + 1]) * k];
        }
        var last = performance.now();
        function draw(now) {
          var dt = Math.min(0.05, (now - last) / 1000); last = now;
          var W = cv.width, H = cv.height, s = Math.max(W, H) / span;
          ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(base, 0, 0);
          dots.forEach(function (d) {
            if (!reduce) { d.t += d.v * dt * 0.3; if (d.t > 1 || d.t < 0) { d.v *= -1; d.t = Math.max(0, Math.min(1, d.t)); } }
            var q = at(d.p, d.t), x = W / 2 + (q[0] - cx) * s, y = H / 2 + (q[1] - cy) * s;
            ctx.beginPath(); ctx.arc(x, y, (d.you ? 6 : 3) * dpr, 0, 6.283); ctx.fillStyle = d.you ? "#7B2230" : "#17243A"; ctx.fill();
            if (d.you) { ctx.strokeStyle = "#fff"; ctx.lineWidth = 2 * dpr; ctx.stroke(); }
          });
          ctx.font = "600 " + 11 * dpr + "px 'Public Sans', sans-serif"; ctx.textBaseline = "middle";
          M.marks.forEach(function (m) {
            var x = W / 2 + (m[2] - cx) * s, y = H / 2 + (m[3] - cy) * s; if (x < 0 || y < 0 || x > W || y > H) return;
            ctx.fillStyle = "#7B2230"; ctx.beginPath(); ctx.arc(x, y, 4 * dpr, 0, 6.283); ctx.fill();
            if (/Station|Cineplex|Kotwali|MBPG|Sushila/.test(m[0])) { var tw = ctx.measureText(m[0]).width; ctx.fillStyle = "rgba(23,36,58,.85)"; ctx.fillRect(x + 7 * dpr, y - 9 * dpr, tw + 10 * dpr, 18 * dpr); ctx.fillStyle = "#fff"; ctx.fillText(m[0], x + 12 * dpr, y); }
          });
          if (!reduce && visible) requestAnimationFrame(draw); else running = false;
        }
        var visible = true;
        if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { var was = visible; visible = es[0].isIntersecting; if (visible && !running && !reduce) { running = true; last = performance.now(); requestAnimationFrame(draw); } }).observe(cv);
        running = true; requestAnimationFrame(draw);
      }).catch(function () {});
    }
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); start(); } }, { rootMargin: "300px" });
      io.observe(cv);
    } else start();
  }

  function boot() { finder(); countUp(); gamePreview(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
