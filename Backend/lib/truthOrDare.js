// Truth or Dare: rooms, turns, hearts and cards. The server decides everything; browsers only ask and draw.
// One room is changed by one plain function at a time (no awaits inside), so two taps can never both count.
const crypto = require("crypto");
const { Server } = require("socket.io");
const { LEVELS, VIBES, CATEGORIES, Question, Dare, Room, Player, Session, Consent, Pack, Report, Settings } = require("../models/TruthDare");
const starter = require("../data/truthOrDare");

const CONSENT_VERSION = 1, AVATARS = 12, MIN = 60e3;
const ms = (name, d) => { const n = Number(process.env[name]); return process.env.NODE_ENV !== "production" && n > 0 ? n : d; }; // shorter waits for tests only
const SPIN = ms("TOD_SPIN_MS", 4600), RESULT = ms("TOD_RESULT_MS", 1900), AWAY = ms("TOD_AWAY_MS", 30e3), HOST_AWAY = ms("TOD_HOST_MS", 20e3), LOBBY_AWAY = ms("TOD_HOST_MS", 3 * MIN); // longer in the lobby: the host is probably off sharing the link
const DEFAULTS = { publicRooms: false, privateRooms: true, maxPlayers: 6, level: "easy", expireMinutes: 60, custom: true, skips: 5, categories: CATEGORIES };

const rooms = new Map(); // code -> room
const live = new Map();  // player id -> Set of sockets
const pool = { truth: [], dare: [] };
let settings = { ...DEFAULTS }, io = null, ready = null;

class Oops extends Error {}
const need = (ok, words) => { if (!ok) throw new Oops(words); };
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const token = (n = 18) => crypto.randomBytes(n).toString("base64url");
const ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
const code = (n) => Array.from({ length: n }, () => ABC[crypto.randomInt(ABC.length)]).join("");
const one = (a) => a[crypto.randomInt(a.length)];

/* ------------------------------------------------------------------ words */
const clean = (s, n) => (typeof s === "string" ? s : "").normalize("NFKC").replace(/[\p{C}\p{Z}<>]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, n); // no hidden or direction-flipping characters
const keyOf = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
// Custom cards go through this and then through the host. It can't catch everything, which is why the host decides and anyone can report.
const RULES = [
  [/https?:|www\.|\b[\w-]+\.(com|in|net|org|me|co|ly|gg)\b/i, "Links aren't allowed in cards."],
  [/(\d[\s-]?){8,}|\S+@\S+\.\w+/, "Leave out phone numbers and email addresses."],
  [/\b(minors?|under\s?-?age[d]?|child(ren|hood)?|kids?|toddler|bab(y|ies) (girl|boy)|pre-?teens?|teens?|teenage[rd]?s?|school\s?-?(girl|boy|kid)s?|lolis?|shota|little (girl|boy)s?|jailbait|(?:[1-9]|1[0-7])[\s-]*(?:years?[\s-]*old|y\/?o)\b)/i, "Cards must be about adults only."],
  [/\b(rape[sd]?|rapist|molest\w*|incest\w*|bestial\w*|roofie\w*|non-?consen\w*|forc(e|ed|ing) (him|her|them|someone|somebody|you|me)|against (his|her|their|your) will|passed out|unconscious|drugged?)\b/i, "Everything in this game has to be something people agree to."],
  [/^\W*(please )?(strip|undress|get (naked|topless)|flash|film|record) |\b(send|show|share|post) (us |me |them |everyone |someone )?(an? |your |some )?(nudes?|naked|(intimate|private|sexy|hot|dirty) (pics?|photos?|pictures?|videos?))/i, "No cards that ask for nudity or private pictures."],
  [/\b(nudes?|naked|dick ?pics?|sex ?tapes?|strip|undress|get topless|flash (us|your|the)|take off (your|all|his|her) (clothes|shirt|top|pants|underwear|bra)|remove (your|his|her) (clothes|shirt|top|pants|underwear|bra)|(send|show|share) (us |me |everyone )?(an? |your )?(nude|intimate|private|sexy|hot) (pics?|photos?|pictures?|videos?)|masturbat\w*|orgasm for|have sex with|give (him|her|someone) (a )?(blow|hand) ?job|(touch|grope|lick|suck|finger) (his|her|their|your|someone))/i, "No dares that need nudity, intimate pictures or sexual contact.", "dare"], // a truth may talk about it, a dare may not ask for it
  [/\b(kill yourself|suicide|self[- ]?harm|cut yourself|choke (yourself|him|her)|cocaine|heroin|meth|bleach|gun|knife)\b/i, "That could hurt someone. Try a safer one."],
];
function checkText(s, kind) { const t = clean(s, 240); need(t.length >= 8, "Write at least a few words."); for (const [r, why, only] of RULES) need((only && only !== kind) || !r.test(t), why); return t; }
const checkKind = (k) => { need(k === "truth" || k === "dare", "Choose Truth or Dare."); return k; };
const checkLevel = (l) => { need(LEVELS.includes(l), "Choose a level from the list."); return l; };
const checkVibe = (v) => { need(typeof v === "string" && Object.hasOwn(VIBES, v), "Choose a vibe from the list."); return v; }, isVibe = (v) => typeof v === "string" && Object.hasOwn(VIBES, v);
function checkNick(s) { const n = clean(s, 16); need(n.length >= 2, "Your nickname needs at least 2 letters."); need(!/https?:|www\./i.test(n), "Choose a different nickname."); return n; }

/* ------------------------------------------------------------------ settings and the card piles */
function tidySettings(d) {
  const s = { ...DEFAULTS, ...(d && typeof d === "object" ? d : {}) }, n = (v, a, b, or) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : or; };
  const cats = CATEGORIES.filter((c) => Array.isArray(s.categories) && s.categories.includes(c));
  return { publicRooms: s.publicRooms === true, privateRooms: s.privateRooms !== false, maxPlayers: n(s.maxPlayers, 2, 6, 6), level: isVibe(s.level) ? s.level : "easy", expireMinutes: n(s.expireMinutes, 10, 1440, 60), custom: s.custom !== false, skips: n(s.skips, 1, 10, 5), categories: cats.length ? cats : CATEGORIES };
}
async function saveSettings(d) { settings = tidySettings({ ...settings, ...d }); await Settings.updateOne({ key: "main" }, { data: settings }, { upsert: true }); return settings; }
async function loadCards() { const [t, d] = await Promise.all([Question.find({ on: true }).lean(), Dare.find({ on: true }).lean()]), f = (c) => ({ id: String(c._id), text: c.text, level: c.level, category: c.category, seats: c.seats || "any" }); pool.truth = t.map(f); pool.dare = d.map(f); }
// The starter cards go in once. Cards an admin deletes later stay deleted.
async function seed() {
  const s = await Settings.findOneAndUpdate({ key: "main" }, { $setOnInsert: { key: "main", data: DEFAULTS } }, { upsert: true, returnDocument: "after" }); settings = tidySettings(s.data); const had = s.seeded || 0, latest = Math.max(...starter.map((c) => c.added)); if (had >= latest) return; const add = starter.filter((c) => c.added > had);
  for (const [M, kind] of [[Question, "truth"], [Dare, "dare"]]) {
    await M.bulkWrite(add.filter((c) => c.kind === kind).map((c) => ({ updateOne: { filter: { key: keyOf(c.text) }, update: { $setOnInsert: { text: c.text, key: keyOf(c.text), level: c.level, category: c.category, seats: c.seats, on: true } }, upsert: true } })));
    if (had === 1) await M.updateMany({ key: { $in: starter.filter((c) => c.kind === kind && c.seats === "group").map((c) => keyOf(c.text)) } }, { seats: "group" });
  }
  await Settings.updateOne({ key: "main" }, { seeded: latest }); console.log(`Truth or Dare: ${add.length} starter cards added`);
}

/* ------------------------------------------------------------------ keeping a copy in the database */
const saving = new Map();
function save(r) { // one write at a time for each room, always of the newest state
  const s = saving.get(r.code) || { busy: false, again: false }; saving.set(r.code, s); if (s.busy) { s.again = true; return s.done; }
  s.busy = true; s.done = (async () => { do { s.again = false; const { timers, ...state } = r; try { await Room.updateOne({ _id: r.id }, { code: r.code, open: !r.closed, closedBy: r.closed, state: JSON.parse(JSON.stringify(state)) }, { upsert: true }); } catch (e) { console.error("Truth or Dare save failed:", e.message); } } while (s.again); s.busy = false; if (r.closed) saving.delete(r.code); })(); return s.done;
}
const quiet = (p) => Promise.resolve(p).catch((e) => console.error("Truth or Dare:", e.message));

/* ------------------------------------------------------------------ rooms */
const online = (p) => (live.get(p.id) || { size: 0 }).size > 0, find = (r, id) => r.players.find((p) => p.id === id), playing = (r) => ["spin", "choose", "card", "result", "wait"].includes(r.phase);
const here = (r) => r.players.filter(online);
function stop(r, k) { if (r.timers[k]) { clearTimeout(r.timers[k]); r.timers[k] = null; } }
function after(r, k, t, f) { stop(r, k); r.timers[k] = setTimeout(() => { r.timers[k] = null; if (!r.closed) { try { f(); } catch (e) { console.error("Truth or Dare timer:", e); } } }, t); r.timers[k].unref(); }

function view(r, me) {
  const t = r.turn, host = r.host === me.id, cards = (a) => a.map((c) => ({ id: c.id, kind: c.kind, level: c.level, text: c.text, by: c.by, on: c.on, pack: c.pack }));
  return { v: r.v, code: r.code, name: r.name, phase: r.phase, host: r.host, you: me.id, level: r.level, locked: r.locked, open: r.public, max: r.max, skips: r.skips, categories: r.categories, custom: r.custom && settings.custom, heat: VIBES[r.level].rises && playing(r) ? heat(r) : undefined, game: r.game && { no: r.game.no, truths: r.game.truths, dares: r.game.dares, skipped: r.game.skipped },
    players: r.players.map((p) => ({ id: p.id, nick: p.nick, avatar: p.avatar, hearts: p.hearts, on: online(p), ok: agreed(r, p), done: p.done, truths: p.truths, dares: p.dares })),
    turn: t && { no: t.no, player: t.player, kind: t.kind, text: t.card && t.card.text, id: t.card && !t.card.custom ? t.card.id : undefined, custom: !!(t.card && t.card.custom), result: t.result, wait: r.phase === "spin" ? Math.max(0, t.at + SPIN - Date.now()) : undefined }, spin: SPIN,
    customs: host ? cards(r.customs) : undefined, pending: host ? cards(r.pending) : undefined, packs: host ? r.packs : undefined, mine: r.pending.filter((c) => c.from === me.id).length };
}
function push(r, event) { // everyone gets the same moment, each with only what they may see
  r.v++; r.active = Date.now(); save(r); for (const p of r.players) for (const s of live.get(p.id) || []) s.emit("state", view(r, p), event || null);
}
const toAll = (r, name, data) => { for (const p of r.players) for (const s of live.get(p.id) || []) s.emit(name, data); };

function shut(r, why) { if (r.closed) return; r.closed = why; Object.keys(r.timers).forEach((k) => stop(r, k)); endSession(r); toAll(r, "closed", why); for (const p of r.players) live.delete(p.id); rooms.delete(r.code); save(r); }
function endSession(r) { const g = r.game; if (!g || g.over) return; g.over = true; quiet(Session.updateOne({ _id: g.id }, { endedAt: new Date(), turns: g.no, truths: g.truths, dares: g.dares, skips: g.skipped })); }

/* --- cards --- */
const fits = (r, c) => c.seats === "any" || (c.seats === "duo") === (r.players.length === 2);
// Spicy: two turns each on Easy, two on Medium, and Hard from then on
const heat = (r) => VIBES.spicy.from[Math.min(2, Math.max(0, Math.floor(((r.game ? r.game.no : 1) - 1) / (2 * Math.max(2, r.players.length)))))];
const inVibe = (r, c) => { const v = VIBES[r.level]; return v.from.includes(c.level) && (!v.only || v.only(c)); };
const classic = (l) => ["easy", "medium", "hard", "extreme"].includes(l);
// a card somebody wrote: on the classic levels it must be that level, elsewhere the plain ones may join in
const ownFits = (r, c) => r.level === "custom" || c.level === r.level || (!classic(r.level) && (c.level === "easy" || VIBES[r.level].from.includes(c.level)));
const usable = (r, c) => fits(r, c) && inVibe(r, c) && settings.categories.includes(c.category) && r.categories.includes(c.category) && !r.off.includes(c.id);
function pile(r, kind) { const own = r.custom && settings.custom ? r.customs.filter((c) => c.kind === kind && c.on && ownFits(r, c) && (!c.pack || r.packs.some((p) => p.code === c.pack && p.on))).map((c) => ({ ...c, custom: true })) : []; let main = pool[kind].filter((c) => usable(r, c)); if (VIBES[r.level].rises) { const h = heat(r), now = main.filter((c) => c.level === h); if (now.length) main = now; } return { main, own }; }
function draw(r, kind) {
  const { main, own } = pile(r, kind), all = [...main, ...own]; need(all.length, `There are no ${kind} cards left on. The host can switch some on.`);
  let used = new Set(r.used[kind]), fresh = all.filter((c) => !used.has(c.id));
  if (!fresh.length) { const ids = new Set(all.map((c) => c.id)), last = r.used[kind][r.used[kind].length - 1]; r.used[kind] = r.used[kind].filter((i) => !ids.has(i)); fresh = all.length > 1 ? all.filter((c) => c.id !== last) : all; } // every card seen: start the pile again
  const seen = new Set(r.seen), unseen = fresh.filter((c) => !seen.has(c.id)); if (unseen.length) fresh = unseen; // cards these people had in an earlier room come last
  const some = (f, chance) => { const a = fresh.filter(f); if (a.length && a.length < fresh.length) fresh = crypto.randomInt(100) < chance ? a : fresh.filter((c) => !f(c)); };
  some((c) => c.custom, 40); if (!fresh[0].custom) { const v = VIBES[r.level]; if (v.from.length > 1 && !v.rises) some((c) => c.level === v.from[0], 65); some((c) => c.seats === "duo", 70); } const c = one(fresh); // a mixed vibe deals mostly its own cards
  r.used[kind].push(c.id); return { id: c.id, text: c.text, custom: !!c.custom, pack: c.pack };
}
const enough = (r) => { for (const k of ["truth", "dare"]) { const p = pile(r, k); need(p.main.length + p.own.length, r.level === "custom" ? "Add at least one question and one dare of your own first. Use Custom cards." : `There are no ${k} cards switched on for this vibe.`); } };

/* --- turns --- */
function next(r) {
  ["step", "away"].forEach((k) => stop(r, k)); const a = here(r); if (a.length < 2 || a.some((p) => !agreed(r, p))) { r.phase = "wait"; r.turn = null; return push(r); }
  const few = Math.min(...a.map((p) => p.turns)), w = a.map((p) => (1 / (1 + p.turns - few) ** 2) * (p.id === r.last ? 0.25 : 1)); // random, but nobody waits forever
  let x = (crypto.randomInt(1e9) / 1e9) * w.reduce((m, n) => m + n, 0), i = 0; while (i < a.length - 1 && (x -= w[i]) > 0) i++; const p = a[i];
  p.turns++; r.last = p.id; r.game.no++; r.turn = { no: r.game.no, player: p.id, kind: null, card: null, result: null, at: Date.now() }; r.phase = "spin"; push(r, { type: "spin" }); after(r, "step", SPIN, () => toChoose(r));
}
function toChoose(r) { if (r.phase !== "spin") return; r.phase = "choose"; push(r); watch(r); }
function finish(r, result, event) { r.turn.result = result; r.phase = "result"; stop(r, "away"); push(r, event); after(r, "step", RESULT, () => next(r)); }
// if the player whose turn it is has lost the connection, wait a little, then move on. It never costs a heart.
function watch(r) {
  stop(r, "away"); if (!["choose", "card"].includes(r.phase)) return; const p = find(r, r.turn.player); if (p && online(p)) return;
  after(r, "away", AWAY, () => { const q = r.turn && find(r, r.turn.player); if (!["choose", "card"].includes(r.phase) || (q && online(q))) return; if (!here(r).length) return; finish(r, "away", { type: "away", nick: q ? q.nick : "" }); });
}
function newHost(r) { const o = r.players.filter((p) => p.id !== r.host && online(p)).sort((a, b) => a.joined - b.joined)[0]; if (!o) return false; r.host = o.id; return { type: "host", nick: o.nick }; }
function came(r, p) { if (r.host === p.id) stop(r, "host"); if (!r.players.some((x) => x.id === r.host && online(x)) && !r.timers.host) hostGone(r); if (r.phase === "wait" && here(r).length > 1) return next(r); push(r); watch(r); }
function hostGone(r) { after(r, "host", playing(r) ? HOST_AWAY : LOBBY_AWAY, () => { const h = find(r, r.host); if (h && online(h)) return; const e = newHost(r); if (e) push(r, e); }); }
function went(r, p) { if (r.closed || !find(r, p.id)) return; if (r.host === p.id) hostGone(r); push(r); watch(r); }

function remove(r, p, how) {
  const turn = r.turn && r.turn.player === p.id && ["spin", "choose", "card"].includes(r.phase);
  if (playing(r)) r.seats.push({ dev: p.dev, hearts: p.hearts }); // whoever takes this seat gets the hearts that were left
  r.players = r.players.filter((x) => x !== p); for (const s of live.get(p.id) || []) { s.data.room = s.data.player = null; s.emit("out", how); } live.delete(p.id); quiet(Player.updateOne({ room: r.id, player: p.id }, { leftAt: new Date() }));
  if (!r.players.length) return shut(r, "empty"); if (r.host === p.id) { stop(r, "host"); if (!newHost(r)) r.host = r.players.slice().sort((a, b) => a.joined - b.joined)[0].id; }
  const e = { type: how === "kicked" ? "kicked" : "left", nick: p.nick }; if (playing(r) && r.players.length < 2) { push(r, e); return next(r); } // alone: nobody could press Done, so the game waits
  if (turn) { stop(r, "step"); finish(r, "left", e); } else push(r, e);
}

/* ------------------------------------------------------------------ vibes for two, and the ones where both must say yes and skipping is free */
const two = (r) => !!VIBES[r.level].two, extreme = (r) => !!VIBES[r.level].agree, agreed = (r, p) => !extreme(r) || (r.agreed || []).includes(p.id);
function setLevel(r, level, by) {
  if (level === r.level && r.agreed) return; const was = two(r); r.level = level; r.agreed = [by.id]; if (level === "custom") r.custom = true;
  if (two(r)) { if (!was) r.wide = r.max; r.max = 2; } else if (was) r.max = Math.min(settings.maxPlayers, r.wide || settings.maxPlayers);
}

/* ------------------------------------------------------------------ what a browser may ask for */
const strikes = new Map(); // a brake for guessing codes and making rooms: address + what -> times. A whole campus can share one address.
function brake(ip, what, max, span, words) { const k = what + ip, now = Date.now(), a = (strikes.get(k) || []).filter((t) => now - t < span); need(a.length < max, words || "Slow down a little, then try again."); a.push(now); strikes.set(k, a); }
const roomOf = (c) => rooms.get(clean(c, 8).toUpperCase());
function seat(s) { const r = s.data.room && rooms.get(s.data.room), p = r && find(r, s.data.player); need(p, "You're not in this room any more."); return [r, p]; }
function hostOnly(s) { const [r, p] = seat(s); need(r.host === p.id, "Only the host can do that."); return [r, p]; }
function attachTo(s, r, p) { if (s.data.player === p.id && s.data.room === r.code && online(p)) return; detach(s); s.data.room = r.code; s.data.player = p.id; if (!live.has(p.id)) live.set(p.id, new Set()); live.get(p.id).add(s); }
function detach(s) { const id = s.data.player, r = s.data.room && rooms.get(s.data.room), set = live.get(id); s.data.room = s.data.player = null; if (!set) return; set.delete(s); if (!set.size) { live.delete(id); const p = r && find(r, id); if (p) went(r, p); } }
function newPlayer(b, r) {
  need(b.consent === true, "Please confirm that you're 18 or older first."); const nick = checkNick(b.nick); need(!r.players.some((x) => keyOf(x.nick) === keyOf(nick)), "Someone here already has that nickname.");
  const key = token(24), p = { id: token(9), nick, avatar: Number.isInteger(b.avatar) && b.avatar >= 0 && b.avatar < AVATARS ? b.avatar : 0, key: sha(key), dev: sha(clean(b.device, 64) || key), hearts: r.skips, turns: 0, done: 0, truths: 0, dares: 0, joined: Date.now() }; return [p, key];
}
// each browser remembers which cards it has had, so a new room can start with ones they haven't. Only used to choose the order.
function sawBefore(r, b) { if (Array.isArray(b.seen)) r.seen = [...new Set([...(r.seen || []), ...b.seen.slice(-400).filter((x) => typeof x === "string" && /^[a-f0-9]{24}$/.test(x))])].slice(-1500); }
const note = (r, p) => Promise.all([Consent.create({ room: r.id, player: p.id, version: CONSENT_VERSION }), Player.create({ room: r.id, player: p.id, nick: p.nick, avatar: p.avatar })]);
const same = (r, turn) => need(r.turn && r.turn.no === turn, "That turn is already over."); // a late or doubled tap
const mix = (a) => { const c = CATEGORIES.filter((x) => Array.isArray(a) && a.includes(x)); return c.length ? c : [...CATEGORIES]; };
const card = (b) => ({ kind: checkKind(b.kind), level: b.level === "custom" || b.level === "spicy" ? "easy" : checkLevel(b.level), text: checkText(b.text, b.kind) });
const mongoId = () => new (require("mongoose").Types.ObjectId)().toString();

const ACTIONS = {
  info: () => ({ settings: { publicRooms: settings.publicRooms, privateRooms: settings.privateRooms, maxPlayers: settings.maxPlayers, level: settings.level, skips: settings.skips, custom: settings.custom, categories: settings.categories }, cards: pool.truth.length + pool.dare.length, rooms: settings.publicRooms ? [...rooms.values()].filter((r) => r.public && !r.locked && r.players.length < r.max && here(r).length).slice(0, 20).map((r) => ({ code: r.code, name: r.name, players: r.players.length, max: r.max, level: r.level })) : [] }),
  // the only things someone outside a room can learn about it, and only with its code
  peek(s, b) { brake(s.data.ip, "peek", 200, 10 * MIN, "Too many tries. Wait a few minutes."); const r = roomOf(b.code); need(r, "There's no open room with that code. Check it, or ask for a new link."); const h = find(r, r.host); return { room: { code: r.code, name: r.name, host: h ? h.nick : "", avatar: h ? h.avatar : 0, players: r.players.length, max: r.max, locked: r.locked, level: r.level, playing: playing(r) } }; },
  async create(s, b) {
    brake(s.data.ip, "make", 60, 30 * MIN, "You've made a lot of rooms. Wait a little."); const pub = b.public === true; need(pub ? settings.publicRooms : settings.privateRooms, pub ? "Open rooms are switched off right now." : "New rooms are switched off right now."); need(rooms.size < 500, "The game is full right now. Try again soon.");
    let c; do c = code(6); while (rooms.has(c)); const max = Math.min(settings.maxPlayers, Math.max(2, Math.round(Number(b.max)) || settings.maxPlayers));
    const r = { id: mongoId(), code: c, name: clean(b.name, 28) || "Game night", public: pub, locked: false, max, level: isVibe(b.level) ? b.level : settings.level, skips: settings.skips, categories: mix(b.categories), custom: b.custom !== false, host: null, players: [], phase: "lobby", turn: null, game: null, last: null, off: [], seen: [], used: { truth: [], dare: [] }, customs: [], pending: [], packs: [], seats: [], banned: [], v: 0, active: Date.now(), closed: null, timers: {} };
    const [p, key] = newPlayer(b, r); await note(r, p); r.host = p.id; setLevel(r, r.level, p); if (two(r)) { r.wide = max; r.max = 2; } r.players.push(p); sawBefore(r, b); rooms.set(c, r); attachTo(s, r, p); push(r); return { code: c, key };
  },
  async join(s, b) {
    brake(s.data.ip, "join", 200, 10 * MIN); const r = roomOf(b.code); need(r, "That room has closed."); const full = () => { need(!r.closed, "That room has closed."); need(!r.locked, "The host has locked this room."); need(r.players.length < r.max, "This room is full."); };
    need(b.consent === true, "Please confirm that you're 18 or older first.");
    const dev = sha(clean(b.device, 64)), mine = clean(b.device, 64).length >= 20 && r.players.find((x) => x.dev === dev && (!online(x) || x.id === s.data.player)); // the same browser coming back takes its own seat again
    if (mine) { const key = token(24); mine.key = sha(key); await note(r, mine); need(!r.closed && find(r, mine.id), "That room has closed."); attachTo(s, r, mine); came(r, mine); return { code: r.code, key }; }
    full(); const [p, key] = newPlayer(b, r); need(!r.banned.includes(p.dev), "The host removed you from this room."); await note(r, p); full(); need(!r.players.some((x) => keyOf(x.nick) === keyOf(p.nick)), "Someone here already has that nickname.");
    if (playing(r) && r.seats.length) { const i = Math.max(0, r.seats.findIndex((x) => x.dev === p.dev)); p.hearts = r.seats.splice(i, 1)[0].hearts; } // leaving and coming back doesn't refill hearts
    if (playing(r)) p.turns = Math.min(...r.players.map((x) => x.turns)); r.players.push(p); sawBefore(r, b); attachTo(s, r, p); push(r, { type: "joined", nick: p.nick }); if (r.phase === "wait" && here(r).length > 1) next(r); return { code: r.code, key };
  },
  async resume(s, b) {
    brake(s.data.ip, "back", 2000, 10 * MIN); let r = roomOf(b.code);
    if (r && !here(r).length) { const d = await Room.findOne({ _id: r.id }).lean(); if (d && d.open && d.state.v > r.v && rooms.get(r.code) === r && !here(r).length) { Object.keys(r.timers).forEach((k) => stop(r, k)); r = bring(d); } } // the server was just replaced: the old one may have written later
    const h = sha(b.key), p = r && r.players.find((x) => x.key === h); need(p, "That game has ended, or you left it."); const was = online(p); attachTo(s, r, p); if (was) s.emit("state", view(r, p), null); else came(r, p); return { code: r.code };
  },
  leave(s) { const [r, p] = seat(s); remove(r, p, "left"); return {}; },

  start(s) { const [r] = hostOnly(s); need(!playing(r), "The game has already started."); need(here(r).length >= 2, "You need at least 2 players."); if (two(r)) need(r.players.length === 2, "This vibe is for exactly 2 players."); need(r.players.every((p) => agreed(r, p)), "The other player has to agree first."); enough(r); stop(r, "step"); r.skips = settings.skips; r.seats = []; r.last = null; r.players.forEach((p) => Object.assign(p, { hearts: r.skips, turns: 0, done: 0, truths: 0, dares: 0 })); r.game = { id: mongoId(), no: 0, truths: 0, dares: 0, skipped: 0, over: false }; quiet(Session.create({ _id: r.game.id, room: r.id, level: r.level, players: r.players.length })); toAll(r, "begin", null); next(r); return {}; },
  choose(s, b) { const [r, p] = seat(s); same(r, b.turn); need(r.phase === "choose" && r.turn.player === p.id, "It isn't your turn to choose."); const k = checkKind(b.kind); r.turn.card = draw(r, k); r.turn.kind = k; r.phase = "card"; push(r, { type: "card" }); watch(r); return {}; },
  agree(s) { const [r, p] = seat(s); need(extreme(r), "There's nothing to agree to."); if (!agreed(r, p)) r.agreed.push(p.id); if (r.phase === "wait" && here(r).length > 1) next(r); else push(r); return {}; },
  // somebody else has to agree that the player really did it
  done(s, b) { const [r, by] = seat(s); same(r, b.turn); need(r.phase === "card", "There's no card to finish."); need(r.turn.player !== by.id, "Another player has to press Done for you."); const p = find(r, r.turn.player); need(p, "That player has left."); p.done++; const k = r.turn.kind === "truth" ? "truths" : "dares"; p[k]++; r.game[k]++; finish(r, "done", { type: "done", nick: p.nick, by: by.nick }); return {}; },
  skip(s, b) { const [r, p] = seat(s); same(r, b.turn); if (extreme(r)) { need(r.phase === "card", "There's no card to skip."); r.game.skipped++; finish(r, "skip", { type: "free" }); return {}; } need(r.phase === "card" && r.turn.player === p.id, "It isn't your card."); need(b.confirm === true, "Confirm the skip first."); need(p.hearts > 0, "You have no skips left."); p.hearts--; r.game.skipped++; finish(r, "skip", { type: "heart", player: p.id, nick: p.nick, left: p.hearts }); return {}; },
  // the host can always move things on or change a card that isn't right for this group. Neither costs a heart.
  pass(s, b) { const [r] = hostOnly(s); same(r, b.turn); need(["choose", "card"].includes(r.phase), "Nothing to pass right now."); const p = find(r, r.turn.player); finish(r, "pass", { type: "pass", nick: p ? p.nick : "" }); return {}; },
  swap(s, b) { const [r] = hostOnly(s); same(r, b.turn); need(r.phase === "card", "There's no card to change."); r.turn.card = draw(r, r.turn.kind); push(r, { type: "swap" }); return {}; },
  end(s) { const [r] = hostOnly(s); need(playing(r), "There's no game running."); ["step", "away"].forEach((k) => stop(r, k)); endSession(r); r.phase = "ended"; r.turn = null; push(r, { type: "ended" }); return {}; },
  lobby(s) { const [r] = hostOnly(s); need(r.phase === "ended", "End the game first."); r.phase = "lobby"; push(r); return {}; },

  setup(s, b) { const [r] = hostOnly(s); need(!playing(r) || b.level === undefined || b.level === r.level, "End this game before changing the vibe."); if (b.level !== undefined) { const l = checkVibe(b.level); need(!VIBES[l].two || r.players.length <= 2, "This vibe is for exactly 2 players."); if (l !== r.level) setLevel(r, l, find(r, r.host)); } if (b.categories) r.categories = mix(b.categories); if (typeof b.custom === "boolean") r.custom = b.custom; if (typeof b.locked === "boolean") r.locked = b.locked; if (b.max !== undefined && !two(r)) r.max = Math.min(settings.maxPlayers, Math.max(2, r.players.length, Math.round(Number(b.max)) || 2)); push(r); return {}; },
  kick(s, b) { const [r, me] = hostOnly(s), p = find(r, b.player); need(p && p !== me, "That player isn't here."); if (online(p)) r.banned.push(p.dev); remove(r, p, "kicked"); return {}; },
  host(s, b) { const [r] = hostOnly(s), p = find(r, b.player); need(p && online(p), "That player isn't connected."); r.host = p.id; push(r, { type: "host", nick: p.nick }); return {}; },
  cards(s) { const [r] = hostOnly(s), f = (k) => pool[k].filter((c) => fits(r, c) && inVibe(r, c) && settings.categories.includes(c.category)).map((c) => ({ id: c.id, kind: k, text: c.text, category: c.category, on: !r.off.includes(c.id) })); return { cards: [...f("truth"), ...f("dare")] }; },
  toggle(s, b) { const [r] = hostOnly(s), id = String(b.id), own = r.customs.find((c) => c.id === id); if (own) own.on = b.on === true; else { need(pool.truth.some((c) => c.id === id) || pool.dare.some((c) => c.id === id), "That card is gone."); r.off = r.off.filter((x) => x !== id); if (b.on !== true) { r.off.push(id); try { enough(r); } catch (e) { r.off.pop(); throw new Oops("Keep at least one card of each kind on."); } } } push(r); return {}; },

  submit(s, b) { const [r, p] = seat(s); need(settings.custom && r.custom, "Custom cards are switched off in this room."); const c = { ...card(b), id: "c" + token(8), by: p.nick, from: p.id, on: true }; need(!r.customs.concat(r.pending).some((x) => keyOf(x.text) === keyOf(c.text)), "That card is already here."); need(r.customs.length < 200, "This room has enough custom cards."); if (r.host === p.id) r.customs.push(c); else { need(r.pending.filter((x) => x.from === p.id).length < 15 && r.pending.length < 60, "Wait for the host to look at the ones you sent."); r.pending.push(c); } push(r, r.host === p.id ? null : { type: "sent", nick: p.nick }); return {}; },
  review(s, b) { const [r] = hostOnly(s), i = r.pending.findIndex((c) => c.id === b.id); need(i >= 0, "That one was already handled."); const c = r.pending[i]; if (b.ok === true) { if (b.text !== undefined) c.text = checkText(b.text, c.kind); r.customs.push(c); } r.pending.splice(i, 1); push(r); return {}; },
  edit(s, b) { const [r] = hostOnly(s), c = r.customs.find((x) => x.id === b.id); need(c, "That card is gone."); if (b.remove === true) r.customs = r.customs.filter((x) => x !== c); else { const t = checkText(b.text, c.kind); c.text = t; if (b.level) c.level = checkLevel(b.level); } push(r); return {}; },

  async packSave(s, b) {
    need(settings.custom, "Custom cards are switched off right now."); brake(s.data.ip, "pack", 120, 30 * MIN); need(b.consent === true, "Please confirm that you're 18 or older first."); const own = sha(clean(b.owner, 80)); need(clean(b.owner, 80).length >= 20, "This browser can't save packs."); const name = clean(b.name, 40); need(name.length >= 2, "Give your pack a name."); need(Array.isArray(b.cards) && b.cards.length >= 1 && b.cards.length <= 60, "A pack has 1 to 60 cards.");
    const seen = new Set(), cards = b.cards.map((x, i) => { try { const c = card(x || {}); need(!seen.has(keyOf(c.text)), "It's in the pack twice."); seen.add(keyOf(c.text)); return { ...c, id: token(8) }; } catch (e) { throw e instanceof Oops ? new Oops(`Card ${i + 1}: ${e.message}`) : e; } });
    if (b.code) { const k = await Pack.findOneAndUpdate({ code: String(b.code), ownerHash: own }, { name, cards }, { returnDocument: "after" }); need(k, "You can only change your own packs."); return { code: k.code }; }
    need((await Pack.countDocuments({ ownerHash: own })) < 20, "You already have 20 packs."); const c = code(8); await Pack.create({ code: c, name, cards, ownerHash: own }); return { code: c };
  },
  async packs(s, b) { brake(s.data.ip, "list", 400, 10 * MIN); const o = clean(b.owner, 80); return { packs: o.length < 20 ? [] : (await Pack.find({ ownerHash: sha(o) }).sort({ updatedAt: -1 }).lean()).map((p) => ({ code: p.code, name: p.name, on: p.on, cards: p.cards.map((c) => ({ kind: c.kind, level: c.level, text: c.text })) })) }; },
  async packDelete(s, b) { await Pack.deleteOne({ code: String(b.code), ownerHash: sha(clean(b.owner, 80)) }); return {}; },
  async packGet(s, b) { brake(s.data.ip, "peek", 200, 10 * MIN, "Too many tries. Wait a few minutes."); need(b.consent === true, "Please confirm that you're 18 or older first."); const p = await Pack.findOne({ code: clean(b.code, 12).toUpperCase(), on: true }).lean(); need(p, "There's no pack with that code."); return { pack: { code: p.code, name: p.name, cards: p.cards.map((c) => ({ kind: c.kind, level: c.level, text: c.text })) } }; },
  async packAdd(s, b) { hostOnly(s); brake(s.data.ip, "peek", 200, 10 * MIN); need(settings.custom, "Custom cards are switched off right now."); const p = await Pack.findOne({ code: clean(b.code, 12).toUpperCase(), on: true }).lean(); need(p, "There's no pack with that code."); const [r] = hostOnly(s); need(!r.packs.some((x) => x.code === p.code), "That pack is already in this room."); need(r.customs.length + p.cards.length <= 200, "That's too many custom cards for one room."); const have = new Set(r.customs.map((c) => keyOf(c.text))), add = p.cards.filter((c) => !have.has(keyOf(c.text))); r.packs.push({ code: p.code, name: p.name, on: true, size: add.length }); r.customs.push(...add.map((c) => ({ id: "c" + token(8), kind: c.kind, level: c.level, text: c.text, by: p.name, pack: p.code, on: true }))); push(r); return { name: p.name }; },
  packSet(s, b) { const [r] = hostOnly(s), p = r.packs.find((x) => x.code === b.code); need(p, "That pack isn't in this room."); if (b.remove === true) { r.packs = r.packs.filter((x) => x !== p); r.customs = r.customs.filter((c) => c.pack !== p.code); } else p.on = b.on === true; push(r); return {}; },

  async report(s, b) { const [r] = seat(s); brake(s.data.ip, "report", 40, 30 * MIN); const c = r.turn && r.turn.card; need(c, "There's no card to report."); const k = r.turn.kind, own = c.custom; await Report.create({ text: c.text, kind: k, level: r.level, source: c.pack ? "pack" : own ? "custom" : "game", card: own ? undefined : c.id, pack: c.pack, reason: clean(b.reason, 200) }); return {}; },
  react(s, b) { const [r, p] = seat(s); const i = Number(b.i); need(Number.isInteger(i) && i >= 0 && i < 6, "?"); const now = Date.now(); if (now - (s.data.react || 0) < 350) return {}; s.data.react = now; toAll(r, "react", { i, player: p.id }); return {}; },
};

/* ------------------------------------------------------------------ start */
function bring(d) { const r = { ...d.state, id: String(d._id), timers: {} }; rooms.set(r.code, r); if (r.phase === "spin") r.phase = "choose"; if (r.phase === "result") { r.phase = "wait"; r.turn = null; } return r; }
function attach(server, { allowOrigin, trustProxy }) {
  ready = (async () => {
    await seed(); await loadCards();
    for (const d of await Room.find({ open: true }).lean()) if (!d.state.closed) bring(d);
    if (rooms.size) console.log(`Truth or Dare: ${rooms.size} room(s) brought back`);
  })(); ready.catch((e) => console.error("Truth or Dare could not start:", e.message));
  const okOrigin = (o) => allowOrigin(o);
  io = new Server(server, { path: "/api/tod/socket", serveClient: false, destroyUpgrade: false, maxHttpBufferSize: 64e3, pingInterval: 10e3, pingTimeout: 12e3, cors: { origin: (o, cb) => cb(null, okOrigin(o)) }, allowRequest: (req, cb) => cb(null, okOrigin(req.headers.origin)) });
  io.on("connection", (s) => {
    s.data.ip = (trustProxy && String(s.handshake.headers["x-forwarded-for"] || "").split(",").pop().trim()) || s.handshake.address; let tokens = 40, at = Date.now();
    s.on("ask", async (name, body, reply) => {
      if (typeof reply !== "function") return; const now = Date.now(); tokens = Math.min(40, tokens + (now - at) / 150); at = now; if (tokens < 1) return reply({ ok: false, error: "Slow down a little." }); tokens--;
      try { await ready; need(typeof name === "string" && Object.hasOwn(ACTIONS, name), "Unknown request."); reply({ ok: true, ...(await ACTIONS[name](s, body && typeof body === "object" ? body : {})) }); }
      catch (e) { if (!(e instanceof Oops)) console.error("Truth or Dare:", name, e); reply({ ok: false, error: e instanceof Oops ? e.message : "Something went wrong. Try again." }); }
    });
    s.on("disconnect", () => detach(s));
  });
  setInterval(() => { const now = Date.now(); for (const r of rooms.values()) if (now - r.active > settings.expireMinutes * MIN) shut(r, "expired"); for (const [k, a] of strikes) if (now - a[a.length - 1] > 30 * MIN) strikes.delete(k); }, 30e3).unref();
}

// for the admin dashboard
const admin = {
  get settings() { return settings; }, saveSettings, loadCards, checkText, checkKind, checkLevel, keyOf, Oops, need, ready: () => ready,
  rooms: () => [...rooms.values()].sort((a, b) => b.active - a.active).map((r) => ({ code: r.code, name: r.name, level: r.level, phase: r.phase, public: r.public, locked: r.locked, max: r.max, turn: r.game ? r.game.no : 0, active: r.active, players: r.players.map((p) => ({ id: p.id, nick: p.nick, host: p.id === r.host, on: online(p), hearts: p.hearts })) })),
  close(c) { const r = rooms.get(c); need(r, "That room has already closed."); shut(r, "admin"); }, removePlayer(c, id) { const r = rooms.get(c), p = r && find(r, id); need(p, "That player has already left."); r.banned.push(p.dev); remove(r, p, "kicked"); },
};
module.exports = { attach, admin };
