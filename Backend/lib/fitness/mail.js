// Email for Hiicrow Fitness (address checks, password resets) through Brevo's free plan: about 300 emails a day.
// Set BREVO_API_KEY and MAIL_FROM (an address you verified in Brevo); MAIL_FROM_NAME is optional.
// Without them, email is simply "not set up" and the pages say so; nothing else breaks.
const ready = () => !!(process.env.BREVO_API_KEY && process.env.MAIL_FROM);
const site = () => String(process.env.FITNESS_SITE_URL || (process.env.CLIENT_URL || "https://hiicrow.site").split(",")[0]).trim().replace(/\/+$/, "");

async function send(to, subject, text) {
  if (!ready()) { const e = new Error("Email isn't set up on this site yet."); e.status = 503; throw e; }
  const r = await fetch(process.env.BREVO_API_URL || "https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ sender: { email: process.env.MAIL_FROM, name: process.env.MAIL_FROM_NAME || "Hiicrow Fitness" }, to: [{ email: to }], subject, textContent: text }),
    signal: AbortSignal.timeout(15e3),
  });
  if (!r.ok) { console.warn("Fitness mail failed:", r.status); const e = new Error("The email couldn't be sent. Try again later."); e.status = 502; throw e; }
}
module.exports = { ready, send, site };
