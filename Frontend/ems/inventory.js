// HIICROW EMS Command, master plan Phase 10: inventory with low-stock alerts, and fleet maintenance.
(function () {
  "use strict";
  var E = window.EMS, $ = E.$, $$ = E.$$, esc = E.esc;
  E.navItem({ group: "Operations", href: "/ems/inventory", label: "Inventory", icon: "truck", show: function () { return E.can("inventory.view"); } });

  var itemForm = function (cats, i) {
    i = i || { name: "", category: cats[0], unit: "each", sku: "", location: "", minQty: 0, notes: "" };
    return '<div class="form"><div class="two"><label class="f"><span>Name</span><input class="in" name="name" maxlength="80" value="' + esc(i.name) + '"></label><label class="f"><span>Category</span><select class="in" name="category">' + E.opts(cats, i.category) + "</select></label></div>" +
      '<div class="two"><label class="f"><span>Unit</span><input class="in" name="unit" maxlength="20" value="' + esc(i.unit) + '"></label><label class="f"><span>Where it\'s kept</span><input class="in" name="location" maxlength="60" value="' + esc(i.location) + '" placeholder="e.g. Pillbox store, AMB-01"></label></div>' +
      '<div class="two"><label class="f"><span>Alert when at or below</span><input class="in" type="number" min="0" name="minQty" value="' + i.minQty + '"></label>' + (i.id ? '<label class="f"><span>Code (optional)</span><input class="in" name="sku" maxlength="30" value="' + esc(i.sku) + '"></label>' : '<label class="f"><span>Starting quantity</span><input class="in" type="number" min="0" name="quantity" value="0"></label>') + "</div>" +
      '<label class="f"><span>Notes</span><input class="in" name="notes" maxlength="500" value="' + esc(i.notes) + '"></label>' + (i.id ? '<label class="check"><input type="checkbox" name="archived"' + (i.archived ? " checked" : "") + "> Archived</label>" : "") + "</div>";
  };

  E.page(/^\/ems\/inventory$/, function () {
    var p = E.params(), q = (p.get("low") === "1" ? "?low=1" : "") + (p.get("category") ? (p.get("low") === "1" ? "&" : "?") + "category=" + encodeURIComponent(p.get("category")) : "");
    return E.api("GET", "/inventory" + q).then(function (d) {
      if (!d.success) return E.errorBox(d); E._inv = d;
      return '<div class="page-head"><div><h1>Inventory</h1><p class="sub">Record what you use. Stock managers get an alert when an item reaches its minimum.</p></div><div class="row"><a class="btn" href="/ems/inventory/maintenance">Fleet maintenance</a>' + (d.canManage ? '<a class="btn" href="/ems/inventory/usage">Usage</a><button class="btn pri" data-additem>New item</button>' : "") + "</div></div>" +
        (d.low ? '<div class="msg warn"><b>' + d.low + "</b> item" + (d.low === 1 ? " is" : "s are") + ' at or below the minimum. <a href="/ems/inventory?low=1">Show them</a></div>' : "") +
        '<div class="filters"><a class="btn sm' + (!p.get("category") && !p.get("low") ? " pri" : "") + '" href="/ems/inventory">All</a>' + d.categories.map(function (c) { return '<a class="btn sm' + (p.get("category") === c ? " pri" : "") + '" href="/ems/inventory?category=' + encodeURIComponent(c) + '">' + esc(c) + "</a>"; }).join("") + "</div>" +
        E.table(["Item", "Where", "In stock", "Minimum", ""], d.items.map(function (i) {
          return ["<b>" + esc(i.name) + '</b><div class="muted small">' + esc(i.category) + (i.sku ? " · " + esc(i.sku) : "") + "</div>", esc(i.location || "–"), "<b>" + i.quantity + "</b> " + esc(i.unit) + " " + (i.out ? E.badge("Out", "bad") : i.low ? E.badge("Low", "warn") : ""), i.minQty || "–",
            '<div class="row" style="justify-content:flex-end"><button class="btn sm" data-mv="Out" data-id="' + i.id + '">Used</button>' + (d.canManage ? '<button class="btn sm" data-mv="In" data-id="' + i.id + '">Stock in</button><button class="btn sm" data-mv="Count" data-id="' + i.id + '">Count</button><button class="btn sm" data-edit="' + i.id + '">Edit</button>' : "") + '<button class="btn sm" data-hist="' + i.id + '">History</button></div>'];
        }), E.empty("No items", d.canManage ? "Add the first stock item." : "Stock managers haven't added items yet."));
    });
  }, { title: "Inventory", perm: "inventory.view", after: function () {
    var d = E._inv; if (!d) return; var byId = function (id) { return d.items.filter(function (x) { return x.id === id; })[0]; };
    var b = $("[data-additem]"); if (b) b.onclick = function () { E.dialog({ title: "New item", wide: true, body: itemForm(d.categories), ok: "Add", submit: function (f) { var v = E.formData(f); v.quantity = Number(v.quantity || 0); v.minQty = Number(v.minQty || 0); return E.send("POST", "/inventory", v); } }).then(function (r) { if (r) E.route(); }); };
    $$("[data-edit]").forEach(function (x) { x.onclick = function () { var i = byId(x.dataset.edit); E.dialog({ title: "Edit " + i.name, wide: true, body: itemForm(d.categories, i), submit: function (f) { var v = E.formData(f); v.minQty = Number(v.minQty || 0); v.archived = !!(f.archived && f.archived.checked); return E.send("PUT", "/inventory/" + i.id, v); } }).then(function (r) { if (r) E.route(); }); }; });
    $$("[data-mv]").forEach(function (x) { x.onclick = function () {
      var i = byId(x.dataset.id), k = x.dataset.mv, lbl = { Out: "How many did you use?", In: "How many came in?", Count: "How many are there now?" }[k];
      E.dialog({ title: (k === "Out" ? "Used: " : k === "In" ? "Stock in: " : "Count: ") + i.name, body: '<div class="form"><label class="f"><span>' + lbl + ' (' + esc(i.unit) + ')</span><input class="in" type="number" min="' + (k === "Count" ? 0 : 1) + '" name="qty" value="' + (k === "Count" ? i.quantity : 1) + '"></label>' + (k === "Out" ? '<label class="f"><span>Dispatch call (optional)</span><input class="in" name="call" placeholder="e.g. CALL-0007"></label>' : "") + '<label class="f"><span>' + (k === "Count" ? "Why it differs" : "Note (optional)") + '</span><input class="in" name="reason" maxlength="200"></label></div>', ok: "Save",
        submit: function (f) { var v = E.formData(f); v.qty = Number(v.qty); v.kind = k; return E.send("POST", "/inventory/" + i.id + "/move", v); } }).then(function (r) { if (r) E.route(); });
    }; });
    $$("[data-hist]").forEach(function (x) { x.onclick = function () { var i = byId(x.dataset.hist); E.api("GET", "/inventory/" + i.id + "/history").then(function (h) {
      E.dialog({ title: "History: " + i.name, wide: true, body: h.items.length ? E.table(["When", "What", "Change", "After", "Who", "Note"], h.items.map(function (t) { return [E.fmt.dt(t.at), esc(t.kind), (t.qty > 0 ? "+" : "") + t.qty, t.after, esc(t.byName), esc(t.reason)]; })) : '<p class="muted">No movements yet.</p>', ok: "Close" });
    }); }; });
  } });

  E.page(/^\/ems\/inventory\/usage$/, function () {
    return E.api("GET", "/inventory/usage?days=30").then(function (d) {
      if (!d.success) return E.errorBox(d);
      return '<div class="page-head"><div><h1>Usage, last ' + d.days + ' days</h1></div><a class="btn" href="/ems/inventory">Inventory</a></div>' + E.table(["Item", "Used", "Times"], d.items.map(function (u) { return [esc(u.name), u.used, u.times]; }), E.empty("Nothing used yet", ""));
    });
  }, { title: "Usage", perm: "inventory.manage" });

  E.page(/^\/ems\/inventory\/maintenance$/, function () {
    var all = E.params().get("all") === "1";
    return Promise.all([E.api("GET", "/inventory/maintenance" + (all ? "?all=1" : "")), E.api("GET", "/assets")]).then(function (r) {
      var d = r[0]; if (!d.success) return E.errorBox(d); E._mt = { d: d, assets: (r[1].items || []) };
      return '<div class="page-head"><div><h1>Fleet maintenance</h1><p class="sub">' + (all ? "Every job." : "Jobs still to do.") + '</p></div><div class="row"><a class="btn" href="/ems/inventory/maintenance' + (all ? "" : "?all=1") + '">' + (all ? "Only to do" : "Show done too") + '</a><a class="btn" href="/ems/fleet">Fleet</a>' + (d.canManage ? '<button class="btn pri" data-addm>Plan a job</button>' : "") + "</div></div>" +
        E.table(["Vehicle / equipment", "Job", "Due", "Done", ""], d.items.map(function (m) { return ['<b class="mono">' + esc(m.asset.code || "") + "</b> " + esc(m.asset.name || ""), E.badge(m.kind, "info") + " " + esc(m.title) + (m.notes ? '<div class="muted small">' + esc(m.notes) + "</div>" : ""), m.dueAt ? E.fmt.date(m.dueAt) + (m.overdue ? " " + E.badge("Overdue", "bad") : "") : "–", m.doneAt ? E.fmt.date(m.doneAt) + '<div class="muted small">' + esc(m.doneByName) + "</div>" : "–", !m.doneAt && d.canManage ? '<button class="btn sm good" data-donem="' + m.id + '">Done</button>' : ""]; }), E.empty("Nothing to do", ""));
    });
  }, { title: "Fleet maintenance", perm: "assets.view", after: function () {
    var x = E._mt; if (!x) return;
    var b = $("[data-addm]"); if (b) b.onclick = function () { E.dialog({ title: "Plan a maintenance job", body: '<div class="form"><label class="f"><span>Vehicle / equipment</span><select class="in" name="asset">' + E.opts(x.assets.map(function (a) { return [a.id, a.code + " " + (a.name || a.type || "")]; })) + '</select></label><div class="two"><label class="f"><span>Kind</span><select class="in" name="kind">' + E.opts(["Service", "Repair", "Inspection", "Cleaning", "Other"]) + '</select></label><label class="f"><span>Due</span><input class="in" type="date" name="dueAt"></label></div><label class="f"><span>What needs doing</span><input class="in" name="title" maxlength="100"></label><label class="f"><span>Notes</span><input class="in" name="notes" maxlength="1000"></label></div>', ok: "Plan", submit: function (f) { return E.send("POST", "/inventory/maintenance", E.formData(f)); } }).then(function (r) { if (r) E.route(); }); };
    $$("[data-donem]").forEach(function (y) { y.onclick = function () { E.dialog({ title: "Mark as done", body: '<div class="form"><label class="f"><span>Notes (optional)</span><input class="in" name="notes" maxlength="1000"></label><label class="check"><input type="checkbox" name="back" checked> Put it back in service if it was in maintenance</label></div>', ok: "Done", submit: function (f) { return E.send("POST", "/inventory/maintenance/" + y.dataset.donem + "/done", { notes: E.formData(f).notes, backInService: f.back.checked }); } }).then(function (r) { if (r) E.route(); }); }; });
  } });
})();
