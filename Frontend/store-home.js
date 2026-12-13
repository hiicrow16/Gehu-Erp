/* Home page: a few live products from the college store (managed in Admin > Store Manager).
   Needs config.js (window.API_BASE). If the backend can't be reached, the section simply shows a link. */
(function () {
  var grid = document.getElementById("storeHomeGrid");
  if (!grid || !window.API_BASE) return;
  var API = String(window.API_BASE), ORIGIN = API.replace(/\/api\/?$/, "");
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function asset(u) { return !u ? "" : /^(https?:|data:)/i.test(u) ? u : u.indexOf("/api/") === 0 ? ORIGIN + u : u; }
  function fail() { grid.innerHTML = '<p class="fine">Browse uniforms, books and stationery in the college store.</p>'; }

  function sample(p) { return !p.image && window.gehuSamplePhoto ? window.gehuSamplePhoto(p.id) : ""; }
  // No photo yet: a typeset monogram of the name instead of an emoji
  function mono(name) {
    var w = String(name || "").replace(/\(.*?\)/g, "").split(/\s+/).filter(function (x) { return /^[A-Za-z]/.test(x) && !/^(of|and|the|for|with|set|pack)$/i.test(x); });
    var m = (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || "G").slice(0, 2)).toUpperCase();
    return '<span class="sh-mono" aria-hidden="true">' + esc(m) + '</span>';
  }
  fetch(API + "/store/items").then(function (r) { return r.json(); }).then(function (d) {
    if (!d.success || !d.items.length) return fail();
    // prefer in-stock items; photos first so the strip looks good, then best sellers
    var list = d.items.filter(function (p) { return p.stock > 0; });
    list.sort(function (a, b) { return (!!b.image - !!a.image) || (!!sample(b) - !!sample(a)) || (b.sold - a.sold); });
    grid.innerHTML = list.slice(0, 4).map(function (p) {
      var src = p.image ? asset(p.image) : sample(p);
      var pic = src ? '<img src="' + esc(src) + '" alt="" loading="lazy" width="320" height="240">' + (p.image ? "" : '<span class="store-sample">Sample photo</span>') : mono(p.name);
      return '<a class="sh-card" href="store.html"><div class="sh-pic">' + pic + '</div><div class="sh-info"><span class="sh-cat">' + esc(p.category) + '</span><b>' + esc(p.name) + '</b><span class="sh-price">\u20B9' + Number(p.price).toLocaleString("en-IN") + '</span></div></a>';
    }).join("") || '<p class="fine">New items are on the way. Check the store soon.</p>';
    var broken = grid.querySelectorAll(".sh-pic img");
    [].forEach.call(broken, function (img) { img.addEventListener("error", function () { img.parentNode.innerHTML = mono(img.closest(".sh-card").querySelector("b").textContent); }); });
  }).catch(fail);
})();
