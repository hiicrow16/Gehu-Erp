// One command to run the whole site on your computer:   npm run dev
//   Frontend  ->  http://localhost:5500   (a tiny built-in static server, nothing to install)
//   Backend   ->  http://localhost:5000   (auto-restarts when you edit backend files)
// Or run just one:  npm run dev:frontend   /   npm run dev:backend
// Ctrl+C stops both.

const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const FRONT = path.join(ROOT, "Frontend");
const BACK = path.join(ROOT, "Backend");
const PORT = Number(process.env.FRONTEND_PORT) || 5500;
const only = process.argv[2]; // "frontend" | "backend" | undefined (both)

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".ico": "image/x-icon", ".gif": "image/gif", ".mp4": "video/mp4", ".webm": "video/webm", ".woff": "font/woff",
  ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".pdf": "application/pdf",
};

function startFrontend() {
  const server = http.createServer((req, res) => {
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch (e) { res.writeHead(400); return res.end("Bad request"); }
    // The same two rules as netlify.toml: /special/api/* goes to the backend, other /special/* pages get an empty shell
    if (rel.startsWith("/special/api/") || rel.startsWith("/ems/api/v1/")) { // EMS (docs/ems.md) is passed on the same way
      const to = rel.startsWith("/ems/") ? req.url.replace("/ems/api/v1/", "/api/ems/v1/") : req.url.replace("/special/api/", "/api/special/");
      const up = http.request({ host: "127.0.0.1", port: Number(process.env.BACKEND_PORT) || 5000, method: req.method, headers: req.headers, path: to }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
      up.on("error", () => { if (!res.headersSent) res.writeHead(502, { "Content-Type": "application/json" }); res.end('{"success":false,"message":"Backend is not running"}'); });
      return void req.pipe(up);
    }
    if (rel === "/admin/truth-or-dare") rel = "/admin-truth-or-dare.html"; else if (rel.startsWith("/truth-or-dare/")) rel = "/truth-or-dare.html";
    if (rel === "/fitness" || rel.startsWith("/fitness/")) rel = "/fitness.html";
    if (rel === "/ems" || (rel.startsWith("/ems/") && !/\.(js|css|png|svg|webp|jpg|ico|webmanifest)$/.test(rel))) rel = "/ems.html";
    if (rel === "/special/manage") rel = "/special-manage.html"; else if (rel.startsWith("/special/")) rel = "/special.html";
    let file = path.normalize(path.join(FRONT, rel));
    if (file !== FRONT && !file.startsWith(FRONT + path.sep)) { res.writeHead(403); return res.end("Forbidden"); } // never leave Frontend/
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    // Like Netlify/Vercel "clean URLs": /login also serves login.html
    if (!fs.existsSync(file) && fs.existsSync(file + ".html")) file += ".html";
    if (!fs.existsSync(file)) {
      // Pages get the site's 404 page (like Netlify/Vercel); missing images/scripts get a plain 404
      const page404 = path.join(FRONT, "404.html");
      if ((!path.extname(rel) || /\.html?$/i.test(rel)) && fs.existsSync(page404)) {
        res.writeHead(404, { "Content-Type": TYPES[".html"], "Cache-Control": "no-store" });
        return fs.createReadStream(page404).pipe(res);
      }
      res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found: " + rel);
    }
    const stat = fs.statSync(file);
    const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ""); // video seeking
    const base = { "Content-Type": type, "Cache-Control": "no-store", "Accept-Ranges": "bytes" };
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(stat.size - Number(range[2]), 0);
      const end = range[1] && range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
      if (start > end || start >= stat.size) { res.writeHead(416, { "Content-Range": `bytes */${stat.size}` }); return res.end(); }
      res.writeHead(206, { ...base, "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Content-Length": end - start + 1 });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...base, "Content-Length": stat.size });
    fs.createReadStream(file).pipe(res);
  });
  server.on("error", (e) => {
    console.error(e.code === "EADDRINUSE" ? `[frontend] Port ${PORT} is busy. Close the other server, or run with FRONTEND_PORT=5501.` : `[frontend] ${e.message}`);
    process.exit(1);
  });
  server.listen(PORT, () => console.log(`[frontend] http://localhost:${PORT}   (serving ${path.relative(process.cwd(), FRONT) || "."})`));
}

function startBackend() {
  if (!fs.existsSync(path.join(BACK, "node_modules"))) {
    console.error("[backend] Dependencies missing. Run once:  cd Backend && npm install");
    process.exit(1);
  }
  if (!fs.existsSync(path.join(BACK, ".env.local")) && !fs.existsSync(path.join(BACK, ".env"))) {
    console.error("[backend] No Backend/.env.local or Backend/.env found. Copy Backend/.env.local.example to Backend/.env.local first.");
    process.exit(1);
  }
  // Watch only our own code: plain --watch also follows node_modules, and OneDrive touching
  // those files made the server restart over and over.
  const watched = ["server.js", "config", "lib", "middleware", "models", "routes"]
    .filter((p) => fs.existsSync(path.join(BACK, p)))
    .map((p) => "--watch-path=" + p);
  const child = spawn(process.execPath, ["--dns-result-order=ipv4first", ...watched, "server.js"], { cwd: BACK, stdio: "inherit" });
  child.on("exit", (code) => process.exit(code || 0));
  const stop = () => { child.kill(); process.exit(0); };
  process.on("SIGINT", stop); process.on("SIGTERM", stop);
}

if (only !== "backend") startFrontend();
if (only !== "frontend") startBackend();
