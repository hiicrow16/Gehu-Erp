// A certificate as a landscape A4 PDF with its verification code and link (pdfkit, built-in fonts).
const PDFDocument = require("pdfkit");
const KEEP = new Set("–—‘’“”•…".split(""));
const t = (s) => String(s === null || s === undefined ? "" : s).replace(/[^\n\x20-\xff]/g, (c) => (KEEP.has(c) ? c : "?"));

function certificatePdf({ cert, hospital, tz, verifyUrl }) {
  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 0, info: { Title: t(`${cert.title} — ${cert.memberName}`), Creator: "EMS Command" } });
  const W = doc.page.width, H = doc.page.height, ink = "#0f172a", muted = "#64748b", accent = "#b91c1c";
  const day = (d) => new Date(d).toLocaleDateString("en-GB", { timeZone: tz, day: "numeric", month: "long", year: "numeric" });
  doc.rect(24, 24, W - 48, H - 48).lineWidth(3).strokeColor(accent).stroke();
  doc.rect(34, 34, W - 68, H - 68).lineWidth(0.8).strokeColor("#cbd5e1").stroke();
  const c = (text, y, font, size, color, opts = {}) => doc.font(font).fontSize(size).fillColor(color).text(t(text), 60, y, { width: W - 120, align: "center", ...opts });
  c([hospital.name, hospital.department].filter(Boolean).join(" · ") || "EMS Command", 70, "Helvetica-Bold", 13, accent, { characterSpacing: 1.5 });
  c(cert.kind === "Award" ? "AWARD" : "CERTIFICATE", 120, "Helvetica-Bold", 34, ink, { characterSpacing: 4 });
  c("This certifies that", 185, "Helvetica", 13, muted);
  c(cert.memberName + (cert.memberEmsId ? `  (${cert.memberEmsId})` : ""), 210, "Helvetica-Bold", 28, ink);
  c(cert.kind === "Course" ? "has completed" : cert.kind === "Award" ? "has received" : "holds", 258, "Helvetica", 13, muted);
  c(cert.title, 282, "Helvetica-Bold", 22, accent);
  if (cert.details) c(cert.details, 318, "Helvetica-Oblique", 11, muted);
  c(`Issued ${day(cert.issuedAt)}${cert.expiresAt ? "  ·  Valid until " + day(cert.expiresAt) : ""}  ·  by ${cert.issuedByName}`, 360, "Helvetica", 11, ink);
  if (cert.state !== "Valid") c(cert.state.toUpperCase(), 390, "Helvetica-Bold", 16, accent);
  c(`Verification code ${cert.code}`, H - 120, "Courier-Bold", 13, ink);
  c(`Check it at ${verifyUrl}`, H - 100, "Helvetica", 10, muted);
  c("Role-play document for a GTA V roleplay community. Not a real medical qualification.", H - 70, "Helvetica-Oblique", 8, muted);
  doc.end();
  return doc;
}
module.exports = { certificatePdf };
