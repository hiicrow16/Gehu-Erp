/* premium.js - the "agency" layer for the homepage (styles in premium.css).
   Adds: momentum scrolling (Lenis, desktop only), scroll progress line, masked word reveals on
   headlines, numbered section labels, a campus marquee, a hero scroll cue, rolling button labels
   and an oversized footer wordmark.
   Everything is progressive: if this file fails or the visitor prefers reduced motion, the
   homepage works exactly as before. */
(function () {
  var doc = document, root = doc.documentElement;
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var finePointer = window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches;
  var $$ = function (s, c) { return Array.prototype.slice.call((c || doc).querySelectorAll(s)); };

  /* ---------- reveal helper: add .in once an element is on screen ---------- */
  var io = "IntersectionObserver" in window && !reduce
    ? new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
      }, { threshold: 0.2, rootMargin: "0px 0px -8% 0px" })
    : null;
  function watch(el) { if (io) io.observe(el); else el.classList.add("in"); }

  /* ---------- headlines: wrap each word in a mask so it can rise into view ---------- */
  function splitWords(el) {
    if (el.classList.contains("pm-split")) return;
    var i = 0;
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var parts = n.textContent.split(/(\s+)/), frag = doc.createDocumentFragment();
          parts.forEach(function (p) {
            if (!p) return;
            if (/^\s+$/.test(p)) { frag.appendChild(doc.createTextNode(" ")); return; }
            var w = doc.createElement("span"), inner = doc.createElement("span");
            w.className = "w"; inner.textContent = p; inner.style.setProperty("--i", i++);
            w.appendChild(inner); frag.appendChild(w);
          });
          n.parentNode.replaceChild(frag, n);
        } else if (n.nodeType === 1 && n.tagName !== "BR") {
          walk(n);
        }
      });
    })(el);
    el.setAttribute("aria-label", el.textContent.replace(/\s+/g, " ").trim()); // read as one phrase, not word by word
    $$(".w", el).forEach(function (w) { w.setAttribute("aria-hidden", "true"); });
    el.classList.add("pm-split");
  }

  /* ---------- section labels: "01 ——— Academics" ---------- */
  function numberLabels() {
    $$("main .section .label").forEach(function (label, i) {
      if (label.classList.contains("pm-num")) return;
      var n = doc.createElement("span"); n.className = "pm-n"; n.setAttribute("aria-hidden", "true");
      n.textContent = (i + 1 < 10 ? "0" : "") + (i + 1);
      var rule = doc.createElement("i"); rule.className = "pm-rule"; rule.setAttribute("aria-hidden", "true");
      label.insertBefore(rule, label.firstChild);
      label.insertBefore(n, label.firstChild);
      label.classList.add("pm-num");
      watch(label);
    });
  }

  /* ---------- campus marquee between the hero and the first section ---------- */
  function marquee() {
    var after = doc.getElementById("pulse") || doc.querySelector(".unofficial");
    if (!after || doc.querySelector(".pm-marquee")) return;
    var words = ["Dehradun", "Bhimtal", "Haldwani", "Since 2011", "B.Tech", "BCA", "BBA", "MBA"];
    var group = '<div class="pm-group">' + words.map(function (w) { return "<span>" + w + "</span><i></i>"; }).join("") + "</div>";
    var band = doc.createElement("div");
    band.className = "pm-marquee"; band.setAttribute("aria-hidden", "true"); // decoration; the same facts are in the hero
    band.innerHTML = '<div class="pm-track">' + group + group + "</div>";
    after.parentNode.insertBefore(band, after.nextSibling);
  }

  /* ---------- hero scroll cue ---------- */
  function scrollCue() {
    var hero = doc.querySelector(".hero");
    if (!hero || hero.querySelector(".pm-cue")) return;
    var a = doc.createElement("a");
    a.className = "pm-cue"; a.href = "#about"; a.textContent = "Scroll";
    a.setAttribute("aria-label", "Scroll to the next section");
    hero.appendChild(a);
  }

  /* ---------- buttons: label rolls up to a copy of itself on hover ---------- */
  function rollButtons() {
    if (!finePointer) return;
    $$(".btn, .text-link").forEach(function (b) {
      if (b.querySelector(".pm-roll") || b.children.length) return; // only plain-text buttons
      var t = b.textContent.trim(); if (!t) return;
      b.innerHTML = '<span class="pm-roll"><span data-t="' + t.replace(/"/g, "&quot;") + '">' + t + "</span></span>";
      b.setAttribute("aria-label", b.getAttribute("aria-label") || t);
    });
  }

  /* ---------- footer wordmark ---------- */
  function wordmark() {
    var bottom = doc.querySelector(".footer .foot-bottom");
    if (!bottom || doc.querySelector(".pm-wordmark")) return;
    var w = doc.createElement("div");
    w.className = "pm-wordmark"; w.setAttribute("aria-hidden", "true");
    w.innerHTML = "<span>Graphic Era</span>";
    bottom.parentNode.insertBefore(w, bottom);
    watch(w);
  }

  /* ---------- scroll progress + momentum scrolling ---------- */
  function scrolling() {
    var bar = doc.createElement("div");
    bar.className = "pm-progress"; bar.setAttribute("aria-hidden", "true");
    doc.body.appendChild(bar);
    var ticking = false;
    function progress() {
      ticking = false;
      var max = root.scrollHeight - innerHeight;
      bar.style.setProperty("--p", max > 0 ? Math.min(1, scrollY / max).toFixed(4) : 0);
    }
    addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(progress); } }, { passive: true });
    progress();

    // Lenis: desktop mouse/trackpad only (touch keeps native scrolling), never under reduced motion
    if (reduce || !finePointer || typeof window.Lenis !== "function") return;
    var lenis = new window.Lenis({ lerp: 0.1, wheelMultiplier: 1, smoothWheel: true });
    window.gehuLenis = lenis;
    (function raf(t) { lenis.raf(t); requestAnimationFrame(raf); })(performance.now());

    // The command palette and menus lock the page with overflow:hidden on <html>: pause Lenis meanwhile
    new MutationObserver(function () {
      if (root.style.overflow === "hidden" || doc.body.style.overflow === "hidden") lenis.stop(); else lenis.start();
    }).observe(root, { attributes: true, attributeFilter: ["style"] });
    new MutationObserver(function () {
      if (doc.body.style.overflow === "hidden") lenis.stop(); else if (root.style.overflow !== "hidden") lenis.start();
    }).observe(doc.body, { attributes: true, attributeFilter: ["style"] });

    // In-page links: glide with Lenis, leaving room for the fixed header
    doc.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a || a.hasAttribute("data-help-tab")) return;          // gehu.js handles those itself
      var id = a.getAttribute("href");
      var target = id === "#top" || id === "#" ? 0 : doc.querySelector(id);
      if (target === null) return;
      e.preventDefault();
      var head = doc.getElementById("siteHeader");
      lenis.scrollTo(target, { offset: target === 0 ? 0 : -((head && head.offsetHeight) || 72), duration: 1.4 });
      if (id.length > 1) history.replaceState(null, "", id);
    });
  }

  function boot() {
    // Inner pages (login, apply, store, 404) get only the headline reveal; the rest is homepage-only
    if (!doc.querySelector(".hero") && !doc.body.classList.contains("pm-full")) {
      if (!reduce) $$(".auth-box h2, .section-title, .nf h1").forEach(function (h) { splitWords(h); requestAnimationFrame(function () { h.classList.add("in"); }); });
      return;
    }
    if (!reduce) {
      $$("main .h2").forEach(function (h) { splitWords(h); watch(h); });
      // the hero title is left alone: hiding it to animate it would delay the first thing people read
    }
    numberLabels(); marquee(); scrollCue(); rollButtons(); wordmark(); scrolling();
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot); else boot();
})();
