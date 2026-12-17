// Reads a Word .docx SOP into sections of plain blocks (paragraph, list item, sub-heading, table). Only text is
// kept: no HTML, styles, images, links or macros from the file ever reach the site.
//   Heading 1 "PART …"        → starts a part (no section)
//   other Heading 1 / Heading 2 → starts a section ("19. Field Training Program (FTO)" → number 19)
//   a short paragraph that is all bold → a sub-heading inside the section
//   a paragraph whose first words are bold → { lead: "Patient Permission", text: "Before performing …" }
const { entries, read, unxml } = require("./xlsx");

const runs = (p) => [...p.matchAll(/<w:r\b[^>]*>([\s\S]*?)<\/w:r>/g)].map((m) => {
  const r = m[1], bold = /<w:b(?:\s+w:val="(?:true|1|on)")?\s*\/>/.test(r) && !/<w:b\s+w:val="(?:false|0|off)"/.test(r);
  const text = [...r.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:br\/>/g)].map((t) => (t[1] !== undefined ? unxml(t[1]) : t[0] === "<w:tab/>" ? " " : "\n")).join("");
  return { bold, text };
}).filter((x) => x.text);
const plain = (p) => runs(p).map((r) => r.text).join("").replace(/[ \t]+/g, " ").trim();

function blocksOf(xml) {
  const out = [];
  const body = (xml.match(/<w:body>([\s\S]*)<\/w:body>/) || [])[1] || "";
  for (const m of body.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*\/>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/g)) {
    const b = m[0];
    if (b.startsWith("<w:tbl")) {
      const rows = [...b.matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)].map((r) => [...r[1].matchAll(/<w:tc>([\s\S]*?)<\/w:tc>/g)].map((c) => [...c[1].matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)].map((p) => plain(p[0])).filter(Boolean).join("\n").slice(0, 2000)));
      if (rows.length) out.push({ t: "table", rows: rows.slice(0, 200).map((r) => r.slice(0, 12)) });
      continue;
    }
    const style = (/<w:pStyle w:val="([^"]+)"/.exec(b) || [])[1] || "", rs = runs(b), text = rs.map((r) => r.text).join("").replace(/[ \t]+/g, " ").trim();
    if (!text) continue;
    if (/^Heading1$|^Title$/i.test(style)) { out.push({ t: "h1", text }); continue; }
    if (/^Heading[23]$/i.test(style)) { out.push({ t: /3/.test(style) ? "h3" : "h2", text }); continue; }
    const li = /<w:numPr>/.test(b) || /^List/i.test(style);
    const allBold = rs.every((r) => r.bold || !r.text.trim());
    if (!li && allBold && text.length <= 90 && !/[.:]$/.test(text)) { out.push({ t: "h3", text }); continue; }
    let lead = "", rest = text;
    if (rs[0] && rs[0].bold) { let i = 0; while (i < rs.length && (rs[i].bold || !rs[i].text.trim())) lead += rs[i++].text; lead = lead.trim(); if (lead && i < rs.length && lead.length <= 80) rest = rs.slice(i).map((r) => r.text).join("").replace(/^\s*[—–:-]\s*/, "").trim(); else lead = ""; }
    out.push(lead ? { t: li ? "li" : "p", lead: lead.replace(/\s*[—–:-]$/, ""), text: rest } : { t: li ? "li" : "p", text });
  }
  return out;
}

// → { sections: [{ number, title, part, blocks }], front: { version, effective } }
function readSop(buf) {
  const z = entries(buf), xml = read(buf, z["word/document.xml"]);
  if (!xml) throw new Error("not a Word document");
  const blocks = blocksOf(xml).slice(0, 20000);
  const sections = []; let part = "", cur = { number: "", title: "Cover", part: "", blocks: [] };
  const flush = () => { if (cur.blocks.length || cur.title !== "Cover") sections.push(cur); };
  for (const b of blocks) {
    if (b.t === "h1" || b.t === "h2") {
      if (/^PART\b/i.test(b.text)) { flush(); part = b.text; cur = { number: "", title: b.text, part, blocks: [], partIntro: true }; continue; }
      flush();
      const m = /^(\d{1,3})\.\s+(.+)$/.exec(b.text);
      cur = { number: m ? m[1] : "", title: (m ? m[2] : b.text).slice(0, 160), part, blocks: [] };
      continue;
    }
    cur.blocks.push(b);
  }
  flush();
  const all = blocks.filter((b) => b.text).map((b) => b.text).join("\n");
  const version = (/Document Version:\s*([\d.]+)/i.exec(all) || [])[1] || "", effective = (/Effective Date:\s*([^\n]+)/i.exec(all) || [])[1] || "";
  return { sections: sections.filter((s) => !/^table of contents$/i.test(s.title)).map((s) => ({ ...s, title: s.title.trim() })), front: { version, effective: effective.trim() } };
}
module.exports = { readSop };
