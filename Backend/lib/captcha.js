// Picture CAPTCHA for the sign-in and "forgot" forms. No dependency.
//
//   const c = captcha.make()            -> { token, svg }   (send both to the page)
//   captcha.check(token, answer)        -> true / false     (each token works once, for 5 minutes)
//
// The letters are drawn as line paths, never as <text>, so the answer can't be read from the SVG.
// The token is signed with JWT_SECRET and holds only a hash of the answer, so the server keeps
// no state except a short list of tokens already used.
const crypto = require("crypto");

const LIFE_MS = 5 * 60 * 1000;
const LEN = 6;
// Strokes on a 4 x 6 grid. Letters that look alike (0/O, 1/I, 2/Z, 4/A, 5/S, 8/B, G) are left out.
const GLYPHS = {
  A: [[[0, 6], [2, 0], [4, 6]], [[1, 3.6], [3, 3.6]]],
  C: [[[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5]]],
  D: [[[0, 0], [0, 6], [2.5, 6], [4, 4.5], [4, 1.5], [2.5, 0], [0, 0]]],
  E: [[[4, 0], [0, 0], [0, 6], [4, 6]], [[0, 3], [3, 3]]],
  F: [[[4, 0], [0, 0], [0, 6]], [[0, 3], [3, 3]]],
  H: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]],
  J: [[[4, 0], [4, 5], [3, 6], [1, 6], [0, 5]]],
  K: [[[0, 0], [0, 6]], [[4, 0], [0, 3.6]], [[1.4, 2.5], [4, 6]]],
  L: [[[0, 0], [0, 6], [4, 6]]],
  M: [[[0, 6], [0, 0], [2, 3], [4, 0], [4, 6]]],
  N: [[[0, 6], [0, 0], [4, 6], [4, 0]]],
  P: [[[0, 6], [0, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]]],
  R: [[[0, 6], [0, 0], [3, 0], [4, 1], [4, 2], [3, 3], [0, 3]], [[2, 3], [4, 6]]],
  T: [[[0, 0], [4, 0]], [[2, 0], [2, 6]]],
  U: [[[0, 0], [0, 5], [1, 6], [3, 6], [4, 5], [4, 0]]],
  V: [[[0, 0], [2, 6], [4, 0]]],
  W: [[[0, 0], [1, 6], [2, 2.5], [3, 6], [4, 0]]],
  X: [[[0, 0], [4, 6]], [[4, 0], [0, 6]]],
  Y: [[[0, 0], [2, 3], [4, 0]], [[2, 3], [2, 6]]],
  3: [[[0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3], [1.5, 3]], [[3, 3], [4, 4], [4, 5], [3, 6], [1, 6], [0, 5]]],
  6: [[[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]]],
  7: [[[0, 0], [4, 0], [1.5, 6]]],
  9: [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0], [0, 1], [0, 2], [1, 3], [4, 3]]],
};
const CHARS = Object.keys(GLYPHS);

const secret = () => process.env.JWT_SECRET || "dev-only-secret";
const sign = (s) => crypto.createHmac("sha256", secret()).update(s).digest("base64url");
const hashAnswer = (a, nonce) => sign("captcha:" + nonce + ":" + String(a).toUpperCase());
const rnd = (a, b) => a + Math.random() * (b - a);
const n1 = (v) => Math.round(v * 10) / 10;

function drawSvg(text) {
  const W = 240, H = 64, step = 37, start = 16;
  const hues = [210, 222, 200, 230, 215, 205];
  let paths = "";
  // background noise: curves and dots in soft colours
  let noise = "";
  for (let i = 0; i < 6; i++) {
    noise += `<path d="M${n1(rnd(0, 30))} ${n1(rnd(5, H - 5))} Q${n1(rnd(60, 180))} ${n1(rnd(-20, H + 20))} ${n1(rnd(190, W))} ${n1(rnd(5, H - 5))}" stroke="hsl(${Math.round(rnd(190, 240))} 60% ${Math.round(rnd(60, 80))}%)" stroke-width="${n1(rnd(1, 2.4))}" fill="none"/>`;
  }
  for (let i = 0; i < 40; i++) noise += `<circle cx="${n1(rnd(0, W))}" cy="${n1(rnd(0, H))}" r="${n1(rnd(0.6, 1.8))}" fill="hsl(${Math.round(rnd(190, 250))} 50% ${Math.round(rnd(45, 75))}%)"/>`;
  [...text].forEach((ch, i) => {
    const sx = rnd(4.4, 5.2), sy = rnd(6, 7), rot = rnd(-0.22, 0.22), skew = rnd(-0.18, 0.18);
    const ox = start + i * step + rnd(-3, 3), oy = rnd(9, 15);
    const cx = 2, cy = 3, cos = Math.cos(rot), sin = Math.sin(rot);
    const at = ([x, y]) => {
      // jitter each point a little so no two drawings of a letter match
      let px = (x - cx + rnd(-0.18, 0.18)) * sx + (y - cy) * skew * sy, py = (y - cy + rnd(-0.18, 0.18)) * sy;
      return [n1(ox + cx * sx + px * cos - py * sin), n1(oy + cy * sy + px * sin + py * cos)];
    };
    const d = GLYPHS[ch].map((stroke) => "M" + stroke.map(at).map((p) => p.join(" ")).join(" L")).join(" ");
    paths += `<path d="${d}" stroke="hsl(${hues[i % hues.length]} 70% ${Math.round(rnd(22, 34))}%)" stroke-width="${n1(rnd(2.6, 3.4))}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  });
  // one line through the letters
  const strike = `<path d="M8 ${n1(rnd(25, 45))} C80 ${n1(rnd(10, 60))} 160 ${n1(rnd(10, 60))} 232 ${n1(rnd(25, 45))}" stroke="hsl(220 45% 45% / .55)" stroke-width="1.6" fill="none"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Security code picture"><rect width="${W}" height="${H}" rx="10" fill="#EEF3FB"/>${noise}${paths}${strike}</svg>`;
}

function make() {
  let text = "";
  for (let i = 0; i < LEN; i++) text += CHARS[crypto.randomInt(CHARS.length)];
  const nonce = crypto.randomBytes(9).toString("base64url");
  const exp = Date.now() + LIFE_MS;
  const body = `${nonce}.${exp}.${hashAnswer(text, nonce)}`;
  return { token: `${body}.${sign(body)}`, svg: drawSvg(text) };
}

// tokens already used (or tried), so each one works only once
const used = new Map();
setInterval(() => { const now = Date.now(); for (const [k, exp] of used) if (exp < now) used.delete(k); }, 60e3).unref();

function check(token, answer) {
  const parts = String(token || "").split(".");
  if (parts.length !== 4) return false;
  const [nonce, exp, hash, mac] = parts, body = `${nonce}.${exp}.${hash}`;
  const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  if (!same(mac, sign(body)) || Number(exp) < Date.now() || used.has(nonce)) return false;
  used.set(nonce, Number(exp)); // one try per picture, right or wrong
  const a = String(answer || "").replace(/\s+/g, "").toUpperCase().slice(0, 12);
  return same(hash, hashAnswer(a, nonce));
}

module.exports = { make, check, GLYPHS };
