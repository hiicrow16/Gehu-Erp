// Builds SAEMS-SOP-v2.0.docx from SAEMS-SOP-v2.0.md, in the shape EMS Command's SOP import reads:
//   "# PART …" → Heading 1 (a part), "## 12. Title" → Heading 2 (section 12), "**Title**" alone → bold sub-heading,
//   "**Lead:** text" → bold lead words, "- item" → bullet, "| a | b |" → table (first row bold), anything else → paragraph.
// Run: node ems-content/build-sop-docx.js
const fs = require("fs"), path = require("path");
const { writeZip } = require("../Backend/lib/ems/zip");
const src = fs.readFileSync(path.join(__dirname, "SAEMS-SOP-v2.0.md"), "utf8").split(/\r?\n/);
const x = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const run = (t, o = {}) => `<w:r>${o.b || o.color || o.size ? `<w:rPr>${o.b ? "<w:b/>" : ""}${o.color ? `<w:color w:val="${o.color}"/>` : ""}${o.size ? `<w:sz w:val="${o.size}"/>` : ""}</w:rPr>` : ""}<w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
const para = (inner, style, extra = "") => `<w:p>${style || extra ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}${extra}</w:pPr>` : ""}${inner}</w:p>`;
const body = [];
let table = null;
const flushTable = () => {
  if (!table) return;
  const cols = Math.max(...table.map((r) => r.length)), w = Math.floor(9360 / cols);
  body.push(`<w:tbl><w:tblPr><w:tblStyle w:val="SopTable"/><w:tblW w:w="5000" w:type="pct"/><w:tblLook w:val="04A0" w:firstRow="1"/></w:tblPr><w:tblGrid>${Array(cols).fill(`<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>` +
    table.map((r, i) => `<w:tr>${Array.from({ length: cols }, (_, j) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${i === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="1E3A8A"/>' : ""}</w:tcPr>${para(r[j] ? run(r[j], i === 0 ? { b: true, color: "FFFFFF" } : {}) : "")}</w:tc>`).join("")}</w:tr>`).join("") + "</w:tbl>");
  body.push(para(""));
  table = null;
};
for (const line of src) {
  const l = line.trimEnd();
  if (l.startsWith("|")) { (table = table || []).push(l.trim().slice(1, -1).split("|").map((c) => c.trim())); continue; }
  flushTable();
  if (!l.trim()) continue;
  let m;
  if ((m = /^@title (.+)$/.exec(l))) body.push(para(run(m[1]), "Title"));
  else if ((m = /^@subtitle (.+)$/.exec(l))) body.push(para(run(m[1]), "Subtitle"));
  else if ((m = /^# (.+)$/.exec(l))) body.push(para(run(m[1]), "Heading1"));
  else if ((m = /^## (.+)$/.exec(l))) body.push(para(run(m[1]), "Heading2"));
  else if ((m = /^### (.+)$/.exec(l))) body.push(para(run(m[1]), "Heading3"));
  else if ((m = /^- (.+)$/.exec(l))) body.push(para(inline(m[1]), "ListBullet", '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'));
  else if ((m = /^\*\*([^*]+)\*\*$/.exec(l))) body.push(para(run(m[1], { b: true }), "SubHead"));
  else body.push(para(inline(l)));
}
flushTable();
function inline(t) { const m = /^\*\*([^*]+)\*\*\s*(.*)$/.exec(t); return m ? run(m[1], { b: true }) + (m[2] ? run(" " + m[2]) : "") : run(t); }

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
const sty = (id, name, rpr, ppr = "", based = "Normal") => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${based}"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="100" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
${sty("Title", "Title", '<w:b/><w:color w:val="1E3A8A"/><w:sz w:val="44"/>', '<w:spacing w:after="80"/>')}
${sty("Subtitle", "Subtitle", '<w:color w:val="B91C1C"/><w:sz w:val="26"/>', '<w:spacing w:after="240"/>')}
${sty("Heading1", "heading 1", '<w:b/><w:color w:val="FFFFFF"/><w:sz w:val="28"/>', '<w:keepNext/><w:pageBreakBefore/><w:shd w:val="clear" w:color="auto" w:fill="B91C1C"/><w:spacing w:before="0" w:after="200"/><w:outlineLvl w:val="0"/>')}
${sty("Heading2", "heading 2", '<w:b/><w:color w:val="1E3A8A"/><w:sz w:val="28"/>', '<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="2" w:color="B91C1C"/></w:pBdr><w:spacing w:before="320" w:after="120"/><w:outlineLvl w:val="1"/>')}
${sty("Heading3", "heading 3", '<w:b/><w:color w:val="1E3A8A"/><w:sz w:val="23"/>', '<w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="2"/>')}
${sty("SubHead", "Sub heading", '<w:b/><w:color w:val="1E3A8A"/>', '<w:keepNext/><w:spacing w:before="160" w:after="60"/>')}
${sty("ListBullet", "List Bullet", "", '<w:spacing w:after="40"/>')}
<w:style w:type="table" w:styleId="SopTable"><w:name w:val="SOP Table"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:color="CBD5E1"/><w:insideV w:val="single" w:sz="4" w:color="CBD5E1"/></w:tblBorders><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
</w:styles>`;
const numbering = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="260"/></w:pPr><w:rPr><w:color w:val="B91C1C"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
const files = [
  { name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
  { name: "_rels/.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
  { name: "word/_rels/document.xml.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>' },
  { name: "docProps/core.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>S.A.E.M.S. Standard Operating Procedures v2.0</dc:title><dc:creator>S.A.E.M.S. Command</dc:creator></cp:coreProperties>` },
  { name: "word/document.xml", data: doc }, { name: "word/styles.xml", data: styles }, { name: "word/numbering.xml", data: numbering },
];
const out = path.join(__dirname, "SAEMS-SOP-v2.0.docx");
fs.writeFileSync(out, writeZip(files));
console.log("wrote", out, fs.statSync(out).size, "bytes,", body.length, "blocks");
