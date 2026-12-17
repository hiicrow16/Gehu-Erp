// A report as a printable A4 PDF (pdfkit, built-in Helvetica: no font files to ship).
const PDFDocument = require("pdfkit");

// Helvetica covers Latin-1 plus a few typographic marks; anything else becomes "?" instead of breaking the page
const KEEP = new Set("–—‘’“”•…€™".split(""));
const t = (s) => String(s === null || s === undefined ? "" : s).replace(/\r/g, "").replace(/[^\n\x20-\xff]/g, (c) => (KEEP.has(c) ? c : "?"));

function reportPdf({ report, form, hospital, tz, assetLabel }) {
  const doc = new PDFDocument({ size: "A4", margins: { top: 50, bottom: 60, left: 50, right: 50 }, info: { Title: t(`${report.ref} ${form.title}`), Author: t(report.authorName || ""), Creator: "EMS Command" }, bufferPages: true });
  const W = doc.page.width - 100, ink = "#111827", muted = "#6b7280", line = "#d1d5db";
  const dt = (d) => (d ? new Date(d).toLocaleString("en-GB", { timeZone: tz, dateStyle: "medium", timeStyle: "short" }) : "–");
  const ensure = (h) => { if (doc.y + h > doc.page.height - 70) doc.addPage(); };

  doc.fillColor(muted).font("Helvetica").fontSize(9).text(t([hospital.name, hospital.department].filter(Boolean).join(" · ")), { width: W });
  doc.moveDown(0.3).fillColor(ink).font("Helvetica-Bold").fontSize(17).text(t(form.title), { width: W });
  doc.font("Helvetica").fontSize(9).fillColor(muted).text(t(`SOP v5.0 Appendix ${form.appendix} · ${form.section}`), { width: W });
  doc.moveDown(0.8);
  const meta = [["Reference", report.ref], ["Status", report.status], ["Written by", report.authorName], ["Incident time", form.when ? dt(report.incidentAt) : null], ["Submitted", report.submittedAt ? dt(report.submittedAt) : "not yet"],
    [report.status === "Approved" ? "Approved by" : report.status === "Returned" ? "Returned by" : null, report.reviewedByName ? `${report.reviewedByName}, ${dt(report.reviewedAt)}` : null]].filter((m) => m[0] && m[1]);
  const y0 = doc.y; doc.rect(50, y0 - 4, W, Math.ceil(meta.length / 2) * 16 + 8).fillAndStroke("#f3f4f6", line);
  meta.forEach((m, i) => { const x = 58 + (i % 2) * (W / 2), y = y0 + Math.floor(i / 2) * 16; doc.fillColor(muted).font("Helvetica").fontSize(8.5).text(t(m[0]), x, y, { width: 80 }); doc.fillColor(ink).font("Helvetica-Bold").text(t(m[1]), x + 82, y, { width: W / 2 - 92, height: 12, ellipsis: true }); });
  doc.x = 50; doc.y = y0 + Math.ceil(meta.length / 2) * 16 + 16;
  if (report.reviewNote) { doc.fillColor(muted).font("Helvetica-Oblique").fontSize(9).text(t("Review note: " + report.reviewNote), 50, doc.y, { width: W }); doc.moveDown(0.6); }

  for (const f of form.fields) {
    const v = report.data ? report.data[f.key] : undefined;
    if (f.type === "check") {
      ensure(18); const y = doc.y;
      doc.lineWidth(1).strokeColor(ink).rect(52, y + 1, 9, 9).stroke();
      if (v) doc.moveTo(54, y + 6).lineTo(56.5, y + 8.5).lineTo(60, y + 2.5).lineWidth(1.6).stroke();
      doc.fillColor(ink).font("Helvetica").fontSize(10).text(t(f.label), 68, y, { width: W - 18 }); doc.x = 50; doc.moveDown(0.35);
      continue;
    }
    const val = f.type === "asset" ? assetLabel || "–" : v === null || v === undefined || v === "" ? "–" : String(v);
    ensure(34);
    doc.fillColor(muted).font("Helvetica-Bold").fontSize(8.5).text(t(f.label.toUpperCase()), 50, doc.y, { width: W, characterSpacing: 0.3 });
    doc.moveDown(0.15).fillColor(ink).font("Helvetica").fontSize(10.5).text(t(val), { width: W });
    doc.moveDown(0.25).strokeColor(line).lineWidth(0.6).moveTo(50, doc.y).lineTo(50 + W, doc.y).stroke(); doc.moveDown(0.5);
  }
  if ((report.addenda || []).length) {
    ensure(40); doc.moveDown(0.5).fillColor(ink).font("Helvetica-Bold").fontSize(12).text("Addenda", 50, doc.y); doc.moveDown(0.3);
    for (const a of report.addenda) { ensure(30); doc.fillColor(muted).font("Helvetica").fontSize(8.5).text(t(`${dt(a.at)} · ${a.byName}`)); doc.fillColor(ink).fontSize(10).text(t(a.text), { width: W }); doc.moveDown(0.5); }
  }
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    doc.fillColor(muted).font("Helvetica").fontSize(8).text(t(`${report.ref} · printed ${dt(new Date())} from EMS Command · page ${i + 1} of ${range.count}`), 50, doc.page.height - 40, { width: W, align: "center", lineBreak: false });
  }
  doc.end();
  return doc;
}

module.exports = { reportPdf };
