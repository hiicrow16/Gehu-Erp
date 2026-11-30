# GEHU ERP — Phase 1 (real backend foundation)

## Read this first: what's actually in this zip

Your original upload was a small static-HTML frontend talking to a ~70-line
Express backend that stored everything in in-memory JavaScript arrays (no
database at all) and checked plain-text passwords. There was no faculty
role, no store, no models, and the login/API URLs were hardcoded to
`localhost` in three separate files.

Building the full spec you described — 15+ database models, three complete
role-based dashboards, a working e-commerce store with cart/checkout,
notifications, global search, admissions/results/assignments workflows, and
a verified production deployment — is realistically weeks of engineering
work. I'm not going to hand you a zip that *claims* all of that is done when
it isn't; that would leave you debugging things I told you were finished.

**What this zip actually contains, verified:**

- A real MongoDB/Mongoose backend: `User`, `Student`, `Faculty`, `Course`,
  `Subject`, `Attendance`, `Notice` models with proper relationships.
- Real authentication: bcrypt-hashed passwords, JWT tokens, role-based
  middleware (`protect` + `authorize`). No plaintext passwords anywhere.
- Working REST APIs for auth, students, faculty, courses, subjects,
  attendance (with auto-calculated percentage), and notices — all
  protected, all backed by the database, not hardcoded arrays.
- The public landing site (your redesigned `index.html`), `login.html`,
  and `apply.html`, wired to the real `/api/auth/login` endpoint via a
  single configurable `config.js` (no more hardcoded `localhost` scattered
  across files).
- Admin dashboard: add/delete students, mark attendance, view a student's
  attendance history — all hitting the real database through the API.
- Student dashboard: shows the student's own profile, their course's
  subjects (pulled from the database via course+semester, not a hardcoded
  subject map), and their real attendance percentage. I removed the fake
  hardcoded "Assignments Due: 2" and "CGPA: 8.4" cards that were in the
  original — those features don't exist yet, so showing fabricated numbers
  would be dishonest.

**What I verified:** every JS file (backend routes/models/middleware, and
every inline `<script>` block in the HTML pages) passes `node --check` with
no syntax errors. I could not run a live end-to-end test against a real
MongoDB instance in this sandbox (no network access to Atlas or a Mongo
binary), so test the full login → dashboard → attendance flow yourself
after you plug in a real `MONGODB_URI` — see "Local setup" below.

**What is NOT in this zip yet** (from your original 23-point spec):

- Faculty dashboard UI (the backend API for faculty exists; there's no
  frontend page for it)
- College store / cart / orders / admin store management
- Assignments, results, admissions workflow, events, leave applications,
  notifications UI, global search UI
- Course→subject auto-assignment UI (the API supports it; admin UI to
  manage subjects isn't built)
- Production build tooling, rate limiting, input-validation library,
  automated tests

These are the honest next phases. I'd suggest tackling them in a follow-up
in this order: (1) admin UI for courses/subjects/notices, (2) faculty
dashboard, (3) the store, (4) the remaining workflows — each is a scoped
enough chunk that I can build and actually verify it in one pass.

---

## Store Manager (admin) - added

The college store is now fully managed from the website. Log in as admin, then open
**Admin Dashboard > Store Manager** (or the account menu > Store Manager) - page: `Frontend/admin-store.html`.

| Tab | What the admin can do |
|---|---|
| Products | Add / edit / hide / delete products, **upload, replace or remove the photo**, price, description, sizes, colors, emoji, category (rename categories), reorder what customers see |
| Orders | Verify payment, move orders through Processing > Ready > Completed, cancel, refunds |
| Stock | Set / add / remove stock and low-stock warning levels |
| Coupons | Create, edit, switch off, delete coupons (percent / flat, minimum order, expiry, once per customer, usage limit) |
| Settings | Store notice banner, student discount, UPI ID and **UPI QR image** |

How it works / things to know:

- Products, coupons and settings now live in MongoDB (`Product`, `Coupon`, `StoreSettings`). The first
  time the server starts it copies the old built-in list (`lib/storeCatalog.js`, `lib/coupons.js`) into the
  database **once**; existing stock numbers are kept. After that, editing those files has no effect.
- Photos are stored **in MongoDB** (`StoreImage`), not on disk, so they survive Render redeploys.
  They are shrunk in the browser before upload (max 1000 px) and served publicly at `/api/store/images/:id`.
  Only JPG / PNG / WEBP are accepted (real file signature is checked; SVG is refused). Max 2.5 MB.
- "Hidden" products disappear from the shop and can't be ordered; deleting a product keeps past orders intact.
- Prices, discounts and stock are still calculated on the server at checkout - the browser is never trusted.
- Every admin change is written to the Audit Log (entities: Product, Coupon, StoreSettings, Stock, Order).
- The store is on the home page too: a "Store" link in the top menu and a live products strip (`Frontend/store-home.js`).

New API (all admin-only unless noted): `GET/POST /api/store/products`, `PUT/DELETE /api/store/products/:id`,
`POST/DELETE /api/store/products/:id/image`, `POST /api/store/products/reorder`, `POST /api/store/categories/rename`,
`GET/POST /api/store/coupons`, `PUT/DELETE /api/store/coupons/:code`, `GET/PUT /api/store/settings`,
`POST/DELETE /api/store/settings/upi-qr`; public: `GET /api/store/items`, `GET /api/store/images/:id`.

---

## Project structure

```
Backend/
  server.js              Express app entrypoint
  config/db.js            Mongo connection
  models/                 User, Student, Faculty, Course, Subject, Attendance, Notice
  middleware/auth.js       JWT verify + role-based authorize()
  routes/                  auth, students, faculty, courses, subjects, attendance, notices
  seed/seed.js             one-time script to create the first admin login
  render.yaml              Render deploy blueprint (see "Deploying" below)
  .env.example
  package.json
Frontend/
  config.js                <- set your backend URL here for production
  index.html, login.html, apply.html   (public site)
  admin-dashboard.html, student-dashboard.html
  script.js, style.css, images
netlify.toml               Netlify build config (points at Frontend/)
vercel.json                Vercel build config (points at Frontend/)
.gitignore                 keeps node_modules/.env out of git
```

## Environment variables (`Backend/.env`)

Copy `Backend/.env.example` to `Backend/.env` and fill in:

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | Your MongoDB connection string (Atlas or self-hosted) |
| `JWT_SECRET` | Long random string used to sign login tokens |
| `JWT_EXPIRES_IN` | Token lifetime, e.g. `7d` |
| `PORT` | Port the backend listens on (default 5000) |
| `CLIENT_URL` | Comma-separated list of frontend origins allowed by CORS |
| `ADMIN_SEED_USERNAME` / `ADMIN_SEED_PASSWORD` | Used once by `npm run seed:admin` |

Never commit `.env` — only `.env.example` should go in git.

## Local setup

```bash
cd Backend
npm install
cp .env.example .env
# edit .env: at minimum set MONGODB_URI and JWT_SECRET

npm run seed:admin      # creates your first admin login (uses ADMIN_SEED_* from .env)
npm start                # or: npm run dev
```

The backend runs at `http://localhost:5000`. Health check:
`curl http://localhost:5000/api/health`.

For the frontend, no build step is needed (it's static HTML). Just serve
the `Frontend/` folder — e.g. `npx serve Frontend` or open the files in
VS Code's Live Server — and make sure `Frontend/config.js` points at your
backend:

```js
window.API_BASE = "http://127.0.0.1:5000/api";
```

Log in with the admin account you seeded. As admin, use "Manage Students"
to create student logins (this creates both the `User` and `Student`
records). You'll also need to create at least one `Course` and some
`Subject` records before a student dashboard shows real subjects — there's
no admin UI for that yet, so for now use a tool like Postman/curl against
`POST /api/courses` and `POST /api/subjects` (both admin-only, need your
JWT in the `Authorization: Bearer <token>` header).

## Deploying to hiicrow.site

You'll need three pieces: a hosted MongoDB, a hosted Node backend, and
hosting for the static frontend — then point your domain at them.

1. **MongoDB** — create a free/paid cluster on MongoDB Atlas, add a
   database user, allow network access from your backend host's IP (or
   `0.0.0.0/0` if your host has no fixed IP), and copy the connection
   string into `MONGODB_URI`.

2. **Backend hosting (Render)** — push this repo to GitHub, then on
   [render.com](https://render.com) choose "New +" → "Blueprint" and point
   it at the repo; it will read `Backend/render.yaml` automatically and
   create the service for you. Fill in the secret env vars it prompts for
   (`MONGODB_URI`, `JWT_SECRET`, `CLIENT_URL`, `ADMIN_SEED_USERNAME`,
   `ADMIN_SEED_PASSWORD`) in the dashboard — never commit real values into
   `.env`. (No Render account yet, or prefer Railway/Fly.io/a VPS instead?
   `render.yaml` is only used by Render — any other Node host works too,
   just set the same env vars manually.) Once deployed, add a custom
   domain `api.hiicrow.site` under the service's Settings → Custom
   Domains — Render shows you the exact CNAME target to add at Namecheap.

3. **Frontend hosting (Netlify or Vercel)** — since it's static HTML,
   `netlify.toml` and `vercel.json` at the repo root are already set up to
   build from the `Frontend/` folder — just "Import Project" from the same
   GitHub repo on either platform and it auto-detects the config. Add
   `hiicrow.site` and `www.hiicrow.site` as custom domains in that
   project's dashboard — it'll show you the exact A record / CNAME to add
   at Namecheap.

4. **Wire them together** — edit `Frontend/config.js` before deploying:
   ```js
   window.API_BASE = "https://api.hiicrow.site/api";
   ```

5. **CORS** — set `CLIENT_URL=https://hiicrow.site,https://www.hiicrow.site`
   in the backend's environment so the browser is allowed to call it.

6. **DNS at Namecheap** — Domain List → Manage next to `hiicrow.site` →
   Advanced DNS → Host Records. Remove Namecheap's default parked-page
   records first, then add the A record (root `@`) and CNAME records
   (`www`, `api`) using the exact values your frontend/backend hosts gave
   you in steps 2-3. DNS changes usually take 15 minutes to a few hours to
   propagate; both hosts auto-issue free HTTPS certificates once it
   resolves.

## Security notes

- Passwords are bcrypt-hashed (`models/User.js`); never stored plain text.
- All non-login routes require a valid JWT (`middleware/auth.js`); role
  checks (`authorize('admin')`, etc.) stop students/faculty from hitting
  admin-only endpoints even if they guess the URL.
- CORS is restricted to the origins you list in `CLIENT_URL` — don't leave
  it as `*` in production.
- `.env` is not included in this zip; only `.env.example` is. Generate a
  fresh `JWT_SECRET` for production rather than reusing any example value.

---

## Face-recognition attendance (added)

Uses the photo on each person's **ID card** as their face template — students and faculty.

**Pages**
- `Frontend/admin-face.html` (admin) — upload ID photos one by one, or bulk-select many files named by ID
  (e.g. `GEHU2301.jpg` → matched to Student ID / Faculty ID). Rejects photos with no face or several faces.
- `Frontend/face-attendance.html` (faculty + admin) — open the camera, pick subject/date; recognised students
  are marked Present automatically. "Mark everyone else Absent & finish" closes the session.
  Admin can switch to **Faculty check-in** mode (gate camera, first scan of the day is kept).
- Links added to the faculty sidebar and the admin dashboard.

**How it works**
- Face detection/matching runs in the browser (self-hosted `@vladmandic/face-api` in `Frontend/vendor/face-api`,
  no third-party calls). Only a 128-number template + a small resized ID photo is stored (MongoDB, `FaceProfile`).
- Match must be seen in 3 consecutive frames, distance < 0.5, plus an optional blink check against held-up photos.
- Backend: `Backend/routes/face.js` (`/api/face/*`), models `FaceProfile`, `FacultyAttendance`; `Attendance.method` is now `manual|face`.
- No new env vars or npm packages needed. Redeploy the backend and frontend.

**Limits / be aware**
- Blink check is basic liveness, not bank-grade; a video of the person can still fool it. Use with a teacher present.
- Accuracy depends on the ID photo quality (clear, front-facing, one face) and classroom lighting.
- Face templates are biometric data: get consent, restrict admin access, delete profiles when people leave.
- Not tested here against a real MongoDB or real faces (no DB/camera in the build sandbox) — test with 3-4 people first.

## Homepage redesign notes
- `Frontend/index.html`, `gehu.css`, `gehu.js` — editorial homepage (Newsreader + Public Sans, self-hosted in `fonts/`; palette #F7F6F2 / #17243A / #252525 / #777873, burgundy #7B2230 accent).
- Login, apply, store, help/tracking, notices feed and face-attendance links are unchanged.
- Only four real photographs exist in the project (campus lawn, lecture hall, volleyball, Grafest poster). To add labs / library / hostel photos, drop real images in `Frontend/img/` and add a `<figure class="photo">` where the comment in the Campus section says.
- `index-classic.html` and `index-dark.html` are the earlier versions, kept for reference.

---

## Homepage pass 2 (Oct 2026): what changed, how to run and test

**Files changed**
- `Frontend/index.html` — unverified Grafest date removed (now "April 2026"; poster caption no longer claims a year); eligibility/address corrections from the earlier fact-check.
- `Frontend/gehu.css` — hero perspective for the depth effect; tighter staggered Campus-life layout; Research rows react on hover; optional `.p-photo` slot for program photographs; reduced-motion rules extended; signed-in menu label in sentence case.
- `Frontend/gehu.js` — `heroDepth()` (the one 3D effect) and `mobilePortal()` (phone menu links signed-in users to their own dashboard).
- `README.md` — this section.

**The 3D effect**: the hero photograph turns up to about 1° toward the mouse while the headline block moves a few pixels the opposite way. CSS transforms only (no Three.js — a single photo has no depth data, and a 3D library would add hundreds of KB for no visible gain). Mouse only; off on touch devices and under `prefers-reduced-motion`.

**Adding program photographs** (none exist in the project yet): put a real GEHU photo in `Frontend/img/programs/` (WebP, about 1200x800) and add this as the first child of the matching `<a class="program">` in `index.html`:
`<div class="p-photo"><img src="img/programs/btech.webp" alt="Describe the photo" width="1200" height="800" loading="lazy" decoding="async"></div>`
Hover zoom and spacing are already styled.

### Running locally AND live (same code, no edits)

The project now works in both places without changing any file when you switch.

| | Local (your computer) | Live (hiicrow.site + Render) |
|---|---|---|
| Frontend | `http://localhost:5500` | hiicrow.site |
| Backend | `http://localhost:5000` | the Render service |
| Database | local MongoDB (recommended) | Atlas |
| Picks API address | automatically, from the page's hostname (`Frontend/config.js`) | automatically |
| Settings from | `Backend/.env.local`, then `Backend/.env` | Render environment variables |

**One-time local setup**
1. Install Node 18+ and (recommended) MongoDB Community Server, or make a separate free Atlas database just for testing.
2. `cd Backend && npm install`
3. Copy `Backend/.env.local.example` to `Backend/.env.local` and adjust it. The defaults use a local MongoDB.
   Settings in `.env.local` override `.env`, so your live `.env` can stay untouched.
4. `npm run seed:admin` (from `Backend/`) to create your local admin login.

**Every time**: from the project root run `npm run dev`. It starts the frontend on port 5500 and the backend on 5000
(the backend restarts when you edit it). Open `http://localhost:5500`. A small green **LOCAL BACKEND** badge in the
corner confirms which backend the page is using. Use `npm run dev:frontend` or `npm run dev:backend` to run only one.
VS Code Live Server also works: any localhost / 127.0.0.1 / 192.168.x.x port is accepted by the backend while developing.

**Going live**: deploy as before. On Render keep `NODE_ENV=production` (already in `render.yaml`) and set `CLIENT_URL`
to your real site. In production `.env.local` is ignored and only the origins in `CLIENT_URL` can call the API.

**Mixing them**: on a *local* page add `?api=live` to the address to point it at the live backend (the badge turns red,
because you are then touching real data), and `?api=local` to switch back. The live website ignores this and always uses the live backend.

**Safety note**: if `Backend/.env.local` is missing, the local backend falls back to `.env`, which may point at your
live database. The startup log then prints `WARNING: this LOCAL server is connected to a REMOTE database`. Don't test
deletes or edits in that state.

**Test checklist**: nav links and mobile menu; Apply links (`apply.html?course=...`); program finder; notices strip and news list (needs a public notice in the database); Help tabs (FAQ, track order, track admission, ticket, cheat notes); login for student, faculty and admin; open the page with "reduce motion" enabled in the OS and confirm nothing moves.

**Not verified**: admission deadlines (the official site lists none), the exact Grafest dates, placement figures, and anything that needs the live database or backend.

---

## Previous year question papers (PYQ)

Anyone can upload a past question paper; nothing is public until an admin approves it.

- **Public page** `Frontend/pyq.html` — browse approved papers (filter by course, semester, year, exam type, subject) and a "Share a question paper" form. No login needed. Linked from the homepage footer, the Academics section, the search palette and the student dashboard.
- **Admin page** `Frontend/admin-pyq.html` — queue of Waiting / Approved / Rejected papers. Preview the file, edit the subject / semester / year / type / course, then Approve or Reject (with a reason), or Delete. Linked from the admin dashboard ("Question Papers").
- **API** `Backend/routes/pyq.js` (mounted at `/api/pyq`), model `Backend/models/Pyq.js`. Public: `GET /meta`, `GET /`, `POST /`, `GET /:id/file` (approved only). Admin: `GET /admin/list`, `PATCH /admin/:id/review`, `DELETE /admin/:id`. Approve / reject / delete are written to the audit log.

**Safeguards**: PDF / JPG / PNG / WEBP only, checked by the file's real bytes (not its name); 6 MB limit; identical file can't be uploaded twice; 5 saved uploads per visitor per hour; hidden honeypot field for bots; text fields stripped of tags; a "I'm allowed to share this" tick box; only a salted hash of the uploader's IP is stored.

**Things to know**
- Files are stored in MongoDB (the host's disk is wiped on redeploy). A typical scan is 0.5–2 MB, so a free 512 MB Atlas cluster holds hundreds of papers. Raise or lower `MAX_BYTES` in `routes/pyq.js` if needed.
- The upload limiter is in memory: it resets when the server restarts and is per server instance.
- Uploaders are anonymous, so always preview a file before approving it. Past papers can be copyrighted material of the university; decide your policy and edit the wording on the form if needed.
- No email/notification is sent to the uploader on approval or rejection.
