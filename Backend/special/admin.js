/* The admin dashboard. Sent only to a signed-in admin. All text is put in with textContent, never as HTML. */
(function () {
  "use strict";
  const API = "/special/api/admin/", root = document.getElementById("app");
  const NAMES = { proposal: ["Proposal", "❤️"], birthday: ["Birthday", "🎂"], surprise: ["Special Surprise", "💝"], memories: ["Memories", "✨"] };
  const EXP = [["5m", "5 minutes"], ["15m", "15 minutes"], ["30m", "30 minutes"], ["1h", "1 hour"], ["3h", "3 hours"], ["6h", "6 hours"], ["12h", "12 hours"], ["24h", "24 hours"], ["2d", "2 days"], ["7d", "7 days"], ["30d", "30 days"]];
  const STATUS = { active: "Active", expiring: "Expiring soon", expired: "Expired", revoked: "Revoked" };
  const RESULT = { opened: "Opened", expired: "Tried after it expired", revoked: "Tried after you revoked it", "used-up": "Tried, but no visits were left" };
  const PAGES = [["overview", "Overview"], ["links", "Links"], ["proposal", "Proposal"], ["birthday", "Birthday"], ["surprise", "Surprise"], ["memories", "Memories"], ["history", "History"], ["settings", "Settings"]];
  let S = { links: [], schema: null, content: null, skew: 0 }, page = "overview", dirty = false, timer = 0;

  function h(tag, o, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(o || {})) { if (v === false || v === undefined || v === null) continue; if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "class") e.className = v; else if (k in e && k !== "list") e[k] = v; else e.setAttribute(k, v === true ? "" : v); }
    e.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false)); return e;
  }
  async function call(path, method, body) {
    const form = body instanceof FormData; let r;
    try { r = await fetch(API + path, { method: method || "GET", credentials: "same-origin", cache: "no-store", headers: { "X-Special": "1", ...(body && !form ? { "Content-Type": "application/json" } : {}) }, body: form ? body : body && JSON.stringify(body) }); } catch (e) { throw new Error("The server didn't answer. Check your internet and try again."); }
    const j = await r.json().catch(() => ({ message: "The server had a problem. Try again." }));
    if (r.status === 401) { dirty = false; say("You were signed out. Sign in again."); setTimeout(() => location.reload(), 1400); } if (!j.success) throw Object.assign(new Error(j.message), { problems: j.problems }); return j;
  }
  function say(t, bad) { const b = document.getElementById("say"); b.textContent = t; b.className = bad ? "bad on" : "on"; clearTimeout(say.t); say.t = setTimeout(() => (b.className = ""), bad ? 7000 : 3200); }
  const act = (f) => async (e) => { const b = e && e.currentTarget; if (b && b.tagName === "BUTTON") b.disabled = true; try { await f(e); } catch (x) { say(x.message, true); } finally { if (b && b.isConnected) b.disabled = false; } };
  function ask(title, text, yes) {
    return new Promise((done) => { const d = h("dialog", { class: "ask", onclose: () => { d.remove(); done(d.returnValue === "yes"); } }, h("form", { method: "dialog" }, h("h2", {}, title), h("p", {}, text), h("div", { class: "row end" }, h("button", { class: "quiet", value: "no" }, "Cancel"), h("button", { class: "danger", value: "yes" }, yes)))); document.body.append(d); d.showModal(); });
  }
  const when = (d) => new Date(d).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  function left(ms) { if (ms <= 0) return "Ended"; const m = Math.floor(ms / 6e4), d = Math.floor(m / 1440), hr = Math.floor((m % 1440) / 60); return d ? `${d} d ${hr} h` : hr ? `${hr} h ${m % 60} min` : m ? `${m} min` : `${Math.floor(ms / 1000)} s`; }
  const url = (l) => `${location.origin}/special/${l.experience}?token=${l.token}`;
  const label = (x) => NAMES[x][0] + " " + NAMES[x][1];

  /* ---------------------------------------------------------------- frame */
  function frame() {
    const nav = h("nav", { "aria-label": "Sections" }, PAGES.map(([k, n]) => h("button", { type: "button", "aria-current": k === page ? "page" : null, onclick: () => go(k) }, n)));
    root.replaceChildren(h("header", {}, h("strong", {}, "HIICROW"), h("span", {}, "Private Link Manager"), h("button", { class: "quiet", onclick: act(async () => { if (dirty && !(await ask("Leave without saving?", "Your changes on this page will be lost.", "Leave"))) return; dirty = false; await call("logout", "POST"); location.reload(); }) }, "Sign out")), nav, h("main", { id: "page" }), h("div", { id: "say", role: "status" }));
  }
  async function go(k) {
    if (dirty && !(await ask("Leave without saving?", "Your changes on this page will be lost.", "Leave"))) return; dirty = false; page = k; clearInterval(timer);
    document.querySelectorAll("nav button").forEach((b, i) => { if (PAGES[i][0] === k) { b.setAttribute("aria-current", "page"); b.scrollIntoView({ block: "nearest", inline: "nearest" }); } else b.removeAttribute("aria-current"); });
    const m = document.getElementById("page"); m.replaceChildren(h("p", { class: "hint" }, "Loading…")); scrollTo(0, 0);
    try { m.replaceChildren(...[await ({ overview, links: linksPage, history: historyPage }[k] || editor)(k)].flat(9).filter(Boolean)); } catch (e) { m.replaceChildren(h("p", { class: "bad" }, e.message), h("button", { onclick: () => go(k) }, "Try again")); }
  }
  async function loadLinks() { const j = await call("links"); S.links = j.links; S.skew = j.now - Date.now(); }
  addEventListener("beforeunload", (e) => { if (dirty) e.preventDefault(); });

  /* ---------------------------------------------------------------- overview */
  async function overview() {
    await loadLinks(); const n = (f) => S.links.filter(f).length, stat = (v, t) => h("div", {}, h("dt", {}, t), h("dd", {}, String(v)));
    return [h("h1", {}, "Overview"),
      h("dl", { class: "stats" }, stat(S.links.length, "Links made"), stat(n((l) => l.status === "active" || l.status === "expiring"), "Working now"), stat(n((l) => l.status === "expired"), "Expired"), stat(n((l) => l.status === "revoked"), "Revoked"), stat(S.links.reduce((a, l) => a + l.visits, 0), "Visits")),
      h("h2", {}, "Newest links"), S.links.length ? h("ul", { class: "links" }, S.links.slice(0, 4).map(linkRow)) : h("p", { class: "hint" }, "No links yet. Edit an experience, preview it, then make its link."),
      h("div", { class: "row" }, h("button", { class: "main", onclick: () => go("links") }, "Make a link"))];
  }

  /* ---------------------------------------------------------------- links */
  async function copy(t, done) { try { await navigator.clipboard.writeText(t); } catch (e) { const a = h("textarea", { value: t }); document.body.append(a); a.select(); document.execCommand("copy"); a.remove(); } say(done); }
  const invite = (l) => `${label(l.experience)}\n${url(l)}`;
  function linkRow(l) {
    const works = l.status === "active" || l.status === "expiring", time = h("span", { "data-end": l.expiresAt ? Date.parse(l.expiresAt) : "" }, l.expiresAt ? left(l.msLeft) : "No end"), again = act(async () => { await loadLinks(); refresh(); });
    const fact = (t, v) => h("div", {}, h("dt", {}, t), h("dd", {}, v));
    return h("li", { class: "link " + l.status }, h("div", { class: "top" }, h("strong", {}, label(l.experience)), l.note && h("span", { class: "note" }, l.note), h("span", { class: "tag " + l.status }, l.usedUp && l.status === "expired" ? "Expired: all visits used" : STATUS[l.status])),
      h("dl", {}, fact("Made", when(l.createdAt)), fact("Ends", l.expiresAt ? when(l.expiresAt) : "Never"), works && fact("Time left", time), fact("Visits", l.maxVisits === null ? `${l.visits}, no limit` : `${l.visits} of ${l.maxVisits}`)),
      h("div", { class: "row" },
        works && l.token && [h("button", { class: "main", onclick: () => copy(url(l), "Link copied") }, "Copy link"), h("button", { onclick: () => copy(invite(l), "Name and link copied") }, "Copy with name"),
          h("a", { class: "btn", href: "https://wa.me/?text=" + encodeURIComponent("Something is waiting for you ✨\n" + url(l)), target: "_blank", rel: "noopener noreferrer" }, "WhatsApp"),
          navigator.share && h("button", { onclick: () => navigator.share({ title: "For you", text: "Something is waiting for you ✨", url: url(l) }).catch(() => {}) }, "Share…")],
        works && !l.token && h("p", { class: "hint" }, "This link can't be copied any more. Replace it to get a new one."),
        h("button", { onclick: act(async (e) => { const li = e.currentTarget.closest("li"), old = li.querySelector(".past"); if (old) return old.remove(); const j = await call(`links/${l.id}/history`); li.append(h("ul", { class: "past" }, j.visits.length ? j.visits.map((v) => h("li", {}, `${when(v.at)}. ${RESULT[v.result] || v.result}, ${v.device}`)) : h("li", {}, "Nobody has opened it yet."))); }) }, "Usage"),
        h("button", { onclick: act(async () => { if (!(await ask("Replace this link?", works ? "The old link stops working now and you get a new one with the same settings." : "You get a new link with the same settings.", "Replace"))) return; const j = await call(`links/${l.id}/regenerate`, "POST"); await loadLinks(); refresh(); await copy(url(j.link), "New link made and copied"); }) }, "Replace"),
        works && h("button", { class: "danger", onclick: act(async () => { if (!(await ask("Revoke this link?", "It stops working straight away, even for someone who has it open.", "Revoke"))) return; await call(`links/${l.id}/revoke`, "POST"); say("Link revoked"); await again(); }) }, "Revoke")));
  }
  let filter = "all";
  function refresh() {
    const u = document.getElementById("list"); if (!u) { if (page === "overview") go("overview"); return; }
    const l = S.links.filter((x) => filter === "all" || (filter === "working" ? x.status === "active" || x.status === "expiring" : x.status === filter)); u.replaceChildren(...(l.length ? l.map(linkRow) : [h("li", { class: "hint" }, "No links here.")]));
  }
  async function linksPage() {
    await Promise.all([loadLinks(), loadContent()]);
    const sel = h("select", { name: "expiry", onchange: sync }, EXP.map(([v, t]) => h("option", { value: v }, t)), h("option", { value: "custom" }, "Custom length"), h("option", { value: "date" }, "Exact date and time"), h("option", { value: "never" }, "Never expires")); sel.value = S.content.settings.links.defaultExpiry;
    const use = h("select", { name: "use", onchange: sync }, h("option", { value: "many" }, "Any number of visits"), h("option", { value: "one" }, "One visit only"), h("option", { value: "max" }, "A set number of visits"));
    const extra = { custom: h("div", { class: "row" }, h("label", {}, "Length", h("input", { name: "len", type: "number", min: 1, value: 90, inputMode: "numeric" })), h("label", {}, "Unit", h("select", { name: "unit" }, h("option", { value: 1 }, "minutes"), h("option", { value: 60 }, "hours"), h("option", { value: 1440 }, "days")))),
      date: h("label", {}, "Ends on (your local time)", h("input", { name: "date", type: "datetime-local" })), never: h("label", { class: "check" }, h("input", { name: "sure", type: "checkbox" }), "Yes, this link should work until I revoke it") }, max = h("label", {}, "Visits allowed", h("input", { name: "max", type: "number", min: 1, value: 3, inputMode: "numeric" }));
    function sync() { for (const k in extra) extra[k].hidden = sel.value !== k; max.hidden = use.value !== "max"; } sync();
    const f = h("form", { class: "card make", onsubmit: async (e) => {
      e.preventDefault(); const b = f.querySelector("button.main"); b.disabled = true;
      try {
        const v = f.elements, j = await call("links", "POST", { experience: v.exp.value, note: v.note.value, expiry: sel.value, minutes: Number(v.len.value) * Number(v.unit.value), date: v.date.value ? new Date(v.date.value).toISOString() : "", confirmNever: v.sure.checked, maxVisits: use.value === "one" ? 1 : use.value === "max" ? Number(v.max.value) : null });
        v.note.value = ""; v.sure.checked = false; filter = "all"; document.getElementById("filter").value = "all"; await loadLinks(); refresh(); await copy(url(j.link), "Link made and copied"); document.getElementById("list").firstElementChild.scrollIntoView({ block: "center", behavior: "smooth" });
      } catch (x) { say(x.message, true); } b.disabled = false;
    } }, h("h2", {}, "Make a link"),
      h("fieldset", { class: "pick" }, h("legend", {}, "Experience"), Object.keys(NAMES).map((k, i) => h("label", {}, h("input", { type: "radio", name: "exp", value: k, checked: i === 0 }), h("span", {}, label(k))))),
      h("div", { class: "cols" }, h("label", {}, "Works for", sel), h("label", {}, "Visits", use), h("label", {}, "Note for yourself (optional)", h("input", { name: "note", maxLength: 80 }))), extra.custom, extra.date, extra.never, max,
      h("p", { class: "hint" }, "Refreshing the page is not a new visit. Opening the link in another browser or app is."), h("button", { class: "main" }, "Make link"));
    timer = setInterval(() => { document.querySelectorAll("[data-end]").forEach((x) => { if (x.dataset.end) x.textContent = left(x.dataset.end - Date.now() - S.skew); }); }, 1000);
    const list = h("ul", { class: "links", id: "list" }); setTimeout(refresh);
    return [h("h1", {}, "Links"), f, h("div", { class: "row between" }, h("h2", {}, "Your links"), h("label", { class: "inline" }, "Show", h("select", { id: "filter", onchange: act(async (e) => { filter = e.target.value; await loadLinks(); refresh(); }) }, [["all", "All"], ["working", "Working"], ["expiring", "Expiring soon"], ["expired", "Expired"], ["revoked", "Revoked"]].map(([v, t]) => h("option", { value: v }, t))))), list];
  }

  /* ---------------------------------------------------------------- history */
  async function historyPage() {
    const j = await call("history"), table = (heads, rows) => h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, heads.map((x) => h("th", { scope: "col" }, x)))), h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c) => h("td", {}, c)))))));
    return [h("h1", {}, "History"), h("h2", {}, "Visits"), j.visits.length ? table(["When", "Experience", "Note", "What happened", "Device"], j.visits.map((v) => [when(v.at), NAMES[v.experience] ? NAMES[v.experience][0] : v.experience, v.note, RESULT[v.result] || v.result, v.device])) : h("p", { class: "hint" }, "No visits yet."),
      h("h2", {}, "Admin actions"), table(["When", "Who", "Action", "Details"], j.log.map((l) => [when(l.at), l.who, l.action, l.detail]))];
  }

  /* ---------------------------------------------------------------- editors, drawn from the schema */
  async function loadContent() { const j = await call("content"); S.schema = j.schema; S.content = j.content; }
  const touch = () => { if (!dirty) { dirty = true; } const b = document.getElementById("save"); if (b) b.classList.add("on"); };
  // photos are made smaller here, which also removes the place and date hidden in the file
  async function shrink(file) {
    let bmp; try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) { throw new Error("This photo can't be read. Save it as JPG and try again."); } const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = h("canvas", { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) }); c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const b = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.86)); if (!b) throw new Error("This photo can't be read. Try a JPG."); return b;
  }
  async function upload(file, kind) { const d = new FormData(); d.append("name", file.name); d.append("file", kind === "photo" ? await shrink(file) : file, kind === "photo" ? "photo.jpg" : file.name); const j = await call("media", "POST", d); if (j.media.kind !== kind) throw new Error(kind === "photo" ? "Choose a photo." : "Choose a song."); return j.media._id; }
  function media(f, o) {
    const box = h("div", { class: "media" }), file = h("input", { type: "file", accept: f.t === "photo" ? "image/*" : "audio/*", class: "file", "aria-label": f.label, onchange: async () => { const x = file.files[0]; if (!x) return; pick.textContent = "Uploading…"; pick.disabled = true; try { o[f.k] = await upload(x, f.t); touch(); } catch (e) { say(e.message, true); } file.value = ""; pick.disabled = false; draw(); } }), pick = h("button", { type: "button", onclick: () => file.click() });
    function draw() { const id = o[f.k]; pick.textContent = id ? "Change" : f.t === "photo" ? "Choose photo" : "Choose song"; box.replaceChildren(...[id && (f.t === "photo" ? h("img", { src: API + "media/" + id, alt: "Chosen photo", loading: "lazy" }) : h("audio", { src: API + "media/" + id, controls: true, preload: "none" })), pick, id && h("button", { type: "button", class: "quiet", onclick: () => { o[f.k] = ""; touch(); draw(); } }, "Remove"), file].filter(Boolean)); }
    draw(); return h("div", { class: "field" }, h("span", { class: "lab" }, f.label), box, f.hint && h("small", {}, f.hint));
  }
  const WORDS = { easy: "Easy", normal: "Normal", hard: "Hard", hold: "Hold a heart", pattern: "Repeat a pattern", question: "Answer a question", shake: "Shake it loose" };
  function field(f, o, radio) {
    if (f.t === "photo" || f.t === "music") return media(f, o); if (f.t === "list") return listField(f, o);
    const set = (v) => { o[f.k] = v; touch(); };
    if (f.t === "bool") return h("label", { class: "check" }, h("input", { type: "checkbox", checked: o[f.k], onchange: (e) => { if (f.k === "right" && e.target.checked && radio) radio(o); set(e.target.checked); } }), f.label);
    let i;
    if (f.t === "long") { i = h("textarea", { value: o[f.k], rows: Math.min(9, Math.max(2, Math.ceil(String(o[f.k]).length / 60) + String(o[f.k]).split("\n").length - 1)), maxLength: 4000, oninput: (e) => set(e.target.value) }); }
    else if (f.t === "choice") { const t = (x) => WORDS[x] || (EXP.find((e) => e[0] === x) || [0, x])[1]; i = h("select", { onchange: (e) => set(e.target.value) }, f.options.map((x) => h("option", { value: x }, t(x)))); i.value = o[f.k]; }
    else if (f.t === "num") i = h("input", { type: "number", inputMode: "numeric", min: f.min, max: f.max, value: o[f.k], oninput: (e) => set(e.target.value === "" ? f.d : Number(e.target.value)), onchange: (e) => { e.target.value = Math.min(f.max, Math.max(f.min, Math.round(Number(e.target.value)) || f.d)); set(Number(e.target.value)); } });
    else i = h("input", { type: f.t === "date" ? "date" : "text", maxLength: f.t === "date" ? null : 200, value: o[f.k], oninput: (e) => set(e.target.value) });
    return h("label", { class: "field" }, f.label, i, f.hint && h("small", {}, f.hint));
  }
  const blank = (of) => Object.fromEntries(of.map((f) => [f.k, f.t === "list" ? Array.from({ length: f.min }, () => blank(f.of)) : f.t === "bool" ? false : f.t === "choice" ? f.d : f.t === "text" && f.k === "q" ? f.d || "" : ""]));
  function listField(f, o) {
    const box = h("div", { class: "rows" }), one = f.one.toLowerCase(), only = (me) => { o[f.k].forEach((r) => { if (r !== me) r.right = false; }); setTimeout(draw); }, tiny = f.of.length <= 3 && f.of.every((x) => x.t === "text" || x.t === "bool" || (x.t === "long" && f.of.length < 3));
    function draw() {
      const r = o[f.k], swap = (i, j) => { [r[i], r[j]] = [r[j], r[i]]; touch(); draw(); };
      box.replaceChildren(...r.map((row, i) => h("div", { class: "item" + (tiny ? " tiny" : ""), role: "group", "aria-label": `${f.one} ${i + 1}` }, !tiny && h("b", {}, `${f.one} ${i + 1}`), f.of.map((x) => field(x, row, only)),
        h("div", { class: "tools" }, i > 0 && h("button", { type: "button", class: "quiet", "aria-label": `Move ${one} ${i + 1} up`, onclick: () => swap(i, i - 1) }, "Up"), i < r.length - 1 && h("button", { type: "button", class: "quiet", "aria-label": `Move ${one} ${i + 1} down`, onclick: () => swap(i, i + 1) }, "Down"), r.length > f.min && h("button", { type: "button", class: "quiet", "aria-label": `Remove ${one} ${i + 1}`, onclick: () => { r.splice(i, 1); touch(); draw(); } }, "Remove")))),
        r.length < f.max ? h("button", { type: "button", class: "add", onclick: () => { r.push(blank(f.of)); touch(); draw(); } }, "Add " + one) : "");
    }
    draw(); return h("div", { class: "field" }, h("span", { class: "lab" }, f.label), box);
  }
  async function editor(k) {
    await loadContent(); const data = S.content[k], set = k === "settings";
    const save = async () => { const j = await call("content/" + k, "PUT", { data }); S.content[k] = j.data; dirty = false; document.getElementById("save").classList.remove("on"); say("Saved"); };
    const saving = (then) => async (e) => { const tab = then ? window.open("about:blank", "special-preview") : null, b = e.currentTarget; b.disabled = true; try { if (dirty || !then) await save(); if (then && tab) tab.location = `/special/${k}?preview=1`; else if (then) say("Allow pop-ups to see the preview.", true); } catch (x) { if (tab) tab.close(); say(x.message, true); } b.disabled = false; };
    return [h("h1", {}, set ? "Settings" : NAMES[k][0] + " editor"), h("p", { class: "hint" }, set ? "Names are used everywhere you write {her}, {me}, {nick} or {mynick}." : "Write {her}, {me}, {nick} or {mynick} and the names from Settings are filled in. A saved change shows in links you already sent."),
      S.schema[k].map((s, i) => { const d = h("details", { class: "card", open: i < 2 || set }, h("summary", {}, s.label), s.activity && h("label", { class: "check big" }, h("input", { type: "checkbox", checked: data[s.k].on, onchange: (e) => { data[s.k].on = e.target.checked; touch(); } }), "Include this activity"), s.fields.map((f) => field(f, data[s.k]))); return d; }),
      !set && h("button", { class: "quiet", onclick: act(async () => { if (!(await ask("Go back to the starter words?", "Everything you wrote in this experience is removed. Uploaded photos stay.", "Go back"))) return; dirty = false; await call("content/" + k, "DELETE"); go(k); }) }, "Go back to the starter words"), set && mediaLibrary(),
      h("div", { id: "save", class: "savebar" }, !set && h("button", { onclick: saving(true) }, "Save and preview"), h("button", { class: "main", onclick: saving(false) }, "Save"))];
  }
  function mediaLibrary() {
    const box = h("div", { class: "lib" }, "Loading…"); const draw = async () => { const j = await call("media"); box.replaceChildren(...(j.media.length ? j.media.map((m) => h("figure", {}, m.kind === "photo" ? h("img", { src: API + "media/" + m._id, alt: "", loading: "lazy" }) : h("div", { class: "song" }, "Song"), h("figcaption", {}, m.name || "No name", h("br"), Math.round(m.size / 1024) + " KB"), h("button", { class: "quiet", onclick: act(async () => { if (!(await ask("Delete this file?", m.name + " will be removed for good.", "Delete"))) return; await call("media/" + m._id, "DELETE"); await draw(); }) }, "Delete"))) : [h("p", { class: "hint" }, "Nothing uploaded yet.")])); };
    draw().catch((e) => (box.textContent = e.message)); return h("section", { class: "card" }, h("h2", {}, "Uploaded photos and songs"), box);
  }
  frame(); go("overview");
})();
