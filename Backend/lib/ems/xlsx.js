// A small .xlsx reader for imports (roster, training sheet): reads the zip with Node's own zlib and returns each
// sheet's cells as rows of text. No formulas are run and nothing in the file is executed. Limits keep a hostile file
// (zip bomb, huge sheet) from using up the server.
const zlib = require("zlib");
const MAX_ENTRY = 20 * 1024 * 1024, MAX_ROWS = 5000, MAX_COLS = 60;

function entries(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("not a zip");
  const count = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  const out = {};
  for (let n = 0; n < count && n < 2000; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("bad zip");
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nl);
    out[name] = { method, csize, usize, local };
    p += 46 + nl + el + cl;
  }
  return out;
}
function read(buf, e) {
  if (!e) return null;
  if (e.usize > MAX_ENTRY) throw new Error("too big");
  const start = e.local + 30 + buf.readUInt16LE(e.local + 26) + buf.readUInt16LE(e.local + 28);
  const raw = buf.subarray(start, start + e.csize);
  const data = e.method === 0 ? raw : e.method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: MAX_ENTRY }) : null;
  if (!data) throw new Error("unsupported compression");
  return data.toString("utf8");
}
const unxml = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, "&");
const texts = (s) => unxml((s.match(/<t(?:\s[^>]*)?>[^<]*<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, "")).join(""));
const colIndex = (c) => { let n = 0; for (const ch of c) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

// → [{ name, rows: [[cell, …], …] }]
function readXlsx(buf) {
  const z = entries(buf);
  const shared = [];
  const ss = read(buf, z["xl/sharedStrings.xml"]);
  if (ss) for (const m of ss.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(texts(m[1]));
  const wb = read(buf, z["xl/workbook.xml"]) || "", rels = read(buf, z["xl/_rels/workbook.xml.rels"]) || "";
  const target = {}; for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) { const id = /Id="([^"]+)"/.exec(m[0]), t = /Target="([^"]+)"/.exec(m[0]); if (id && t) target[id[1]] = t[1].replace(/^\/?(xl\/)?/, "xl/"); }
  const sheets = [];
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const name = unxml((/name="([^"]*)"/.exec(m[0]) || [])[1] || ""), rid = (/r:id="([^"]+)"/.exec(m[0]) || [])[1];
    const xml = read(buf, z[target[rid]]); if (!xml) continue;
    const rows = [];
    for (const r of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
      if (rows.length >= MAX_ROWS) break;
      const rn = +((/r="(\d+)"/.exec(r[1]) || [])[1] || rows.length + 1), row = [];
      for (const c of r[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = (/r="([A-Z]+)\d+"/.exec(c[1]) || [])[1]; if (!ref) continue;
        const ci = colIndex(ref); if (ci >= MAX_COLS) continue;
        const t = (/t="(\w+)"/.exec(c[1]) || [])[1], body = c[2] || "", v = (/<v>([^<]*)<\/v>/.exec(body) || [])[1];
        row[ci] = t === "s" ? shared[+v] || "" : t === "inlineStr" ? texts(body) : t === "str" || t === "b" ? unxml(v || "") : v !== undefined ? unxml(v) : "";
      }
      rows[rn - 1] = Array.from({ length: row.length }, (_, i) => (row[i] == null ? "" : String(row[i])));
    }
    sheets.push({ name, rows: Array.from({ length: rows.length }, (_, i) => rows[i] || []) });
  }
  return sheets;
}
// Excel day numbers (1900 system) → Date; also accepts written dates
function excelDate(v) {
  const s = String(v || "").trim(); if (!s) return null;
  if (/^\d{4,6}(\.\d+)?$/.test(s)) { const n = +s; if (n > 20000 && n < 80000) return new Date(Math.round((n - 25569) * 864e5)); return null; }
  const d = new Date(s); return isNaN(d) ? null : d;
}
module.exports = { readXlsx, excelDate, entries, read, unxml };
