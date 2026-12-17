# GEHU Portal

An unofficial, student-built portal for Graphic Era Hill University: a public website plus
student, faculty and admin dashboards, backed by Node/Express and MongoDB.

## What it does

| Who | Features |
|---|---|
| **Visitors** | Homepage, programme finder, admission form with document upload and a tracking ID, admission and order tracking, college store (cart, coupons, UPI or cash), previous-year question papers (browse and share), help/FAQ, team page, feedback |
| **Students** | Dashboard (attendance %, subjects needing attention, pending work, next exam), subjects, attendance history, timetable, exams and published results, assignments (mark done), notices, store orders (track, cancel), **leave applications**, digital ID card with a rotating QR code, **change password** |
| **Faculty** | Dashboard, subject and student lists, mark attendance (manual or face recognition), assignments, enter and publish marks, notices, **leave requests from their students**, verify a student's QR ID, **change password** |
| **Admin** | Students, courses, subjects, departments, semesters (with bulk promotion), faculty and subject assignment, notices, attendance, admissions review (documents, status, notes), store orders and the full Store Manager, academics manager (timetable, exams, results), face enrolment, question-paper review, **all leave requests**, feedback, audit log of every change, **change password** |

Every page shares one design (`Frontend/gehu.css` for the homepage and PYQ page, `Frontend/shell.css`
for login/apply/store/404, `Frontend/portal.css` for every dashboard and admin tool).

## Haldwani Drive game (added Dec 2026)

`Frontend/game.html` (+ `game/game.js`, `game/game3d.js`, `game/net.js`, `game/game.css`, `game/haldwani-map.json`) is an open-city 3D
driving game on the **real street map of Haldwani**, from Kathgodam station to the GEHU campus on Bareilly Road.
It's launched from the "Play" section of `haldwani.html`.

- **Modes:** Explore GEHU (walk in through the main gate), Campus Run (station to GEHU against the clock), City Rides (pick-up/drop passenger jobs), Free Roam.
- **Features:** car physics with drift and boost, GPS route (A* on the real road graph), minimap, zoomable city
  map with landmarks, traffic that keeps left (cars, e-rickshaws, buses, bikes, cows), procedural buildings and
  trees, generated sound, touch controls on phones. Best times and cash are saved in the browser.
- **Map data:** © OpenStreetMap contributors, licensed under the ODbL. The credit must stay visible in the game.
  `haldwani-map.json` was built from an Overpass API export (roads, river, rail, named places) and simplified.
  Buildings in the game are generated, not real footprints, except the GEHU campus (below).
- **3D view:** `game3d.js` renders the world with three.js (`vendor/three`): textured roads with lane markings,
  buildings with windows, rooftop water tanks and stair rooms, electricity poles, the Gaula riverbed, the railway,
  the Kumaon foothills to the north, sun shadows and 5 cameras (C to switch). `game.js` still runs the physics and
  missions; V in a vehicle (or the 2D button) switches to the original top-down map view, which is also used if WebGL is missing.
- **Look:** on computers it uses physically based materials with sky reflections (clear-coat car paint, glass,
  chrome, water), bloom, a colour grade and vignette. Phones and tablets get a lighter version; force either with
  `?quality=high` or `?quality=low` on `game.html`.
- **Morning, day, sunset, night** (T), and clear, cloudy, rain or fog (O opens Settings): at night the windows light up, street lights cast pools of light,
  shop signs glow, your headlights come on and stars come out.
- **Street life:** shopfronts with signboards, awnings and shutters on the bigger roads, pedestrians who step out
  of your way, skid marks, tyre smoke when you drift or brake hard, and dust when you leave the road.
- **Start anywhere:** after picking a mode you choose the start: your GPS location (works on localhost or https;
  the position never leaves the browser), a typed area, road or landmark, typed coordinates like `29.2183, 79.5130`,
  or the default start. Places outside the game map are refused with the distance to Haldwani.
- **Vehicles:** car, sports car, jeep, motorbike, scooter, bicycle, e-rickshaw, bus, truck, tractor and helicopter, each with its
  own speed, size and handling (the `VEH` table in `game.js`; 3D models in `game/vehicles3d.js`). F gets out of and into any of
  them: your own, parked ones, and ones in traffic (the driver gets out and walks off). In Free Roam, G or the Vehicles button
  puts you straight into any of them. A hard crash throws you off a two-wheeler.
  - Helicopter: Space goes up, Shift down, W/S forward and back, A/D turn. Let go and it hovers. The ceiling is 130 m, and you can
    only get out on the ground. The helicopter and sports car are only found in Free Roam.
  - Online, others see the vehicle you are in (or last used). Empty parked vehicles are separate for each player.
    The order of `VEH` is the vehicle number sent over the network, so add new kinds at the end and raise `KINDS` in `gameServer.js`.
- **On foot:** W/S walk, Shift runs, Space jumps, V switches first and third person, E opens doors. Click the game to look round
  with the mouse (A/D then step sideways, Esc frees the mouse), or drag. Phones drag to look and have buttons for the rest.
- **Finding a room:** M opens the map. On campus it shows the building plans with a floor chooser and a search box. Pick a room and
  a line on the ground leads there, indoors too (`game/guide.js`).
- **Campus life:** doors, fans, guards, teachers, canteen staff, student groups and rain are in `game/life3d.js`; footsteps, birds,
  voices and other sounds are in `game/ambience.js`. Who stands where is `post(...)` in `campus.js`.
- **Realistic look:** textures, skies, trees and people are in `game/assets/` (about 14 MB, free licences, listed in `CREDITS.md` there;
  keep that file). Code: `real.js`, `people3d.js`, `entrance3d.js`, `interior3d.js`, `car3d.js`. If the pictures cannot load, the
  game falls back to the simpler drawn look. Picture quality goes from Low to Ultra in Settings.
- **Campus grounds:** `game/grounds.js` is the plan of everything outdoors (roads, paths, bays, signs, benches, beds) and
  `game/grounds3d.js` draws it. Move or add things in the first file; the 2D map follows by itself.
- **Health, food, people, fighting (Phase 4):** E also buys food, talks and sits. Click or J punches, R kicks, right click or L blocks,
  Q dodges, X gives up to security. Fighting and the moving clock have switches in Settings. `game/food.js` has the food, prices and
  hunger values and where the counters are; `game/vitals.js` has your health, hunger, stamina and the security levels (numbers at the top,
  in `RULE`); `game/mobs3d.js` is what the campus people do; `game/acts3d.js` the movements; `game/food3d.js` the food models and kitchen.
- **Documents:** `docs/game/` has the audit, campus reference (what is real and what is a guess), roadmap and status.
- **Haldwani details:** flat-roofed, tin-roofed and half-built brick houses, compound walls, bilingual direction boards
  (distances are estimates: straight line + 25%), a train on the real railway line, forested foothills, birds.
- **Play with other people:** pick "Other people" in the menu, with a nickname and an optional room code (empty = the
  public city, 32 players per room). Players see each other walk and drive, chat (Enter), gesture (1-5: wave, namaste,
  dance, cheer, high five), ask a driver for a ride (F next to their car; the driver accepts with Y), jump to each other
  ("Go to" in the People panel, Free Roam only) and mute anyone. Gestures also work alone: passers-by answer.
  - Server: `Backend/lib/gameServer.js`, a WebSocket relay at `/api/play` on the normal backend, with no extra package.
    Nothing is stored and no login is used. It limits message size and rate, strips links from chat and checks the
    site's origin, but there is no word filter or reporting, so think about that before promoting the public city.
  - It needs the backend running (`npm run dev` starts both). On the live site it needs the backend deployed too. Rooms
    live in one server process, so run a single instance.
  - With a GPS start, online players begin at the nearest landmark instead, so nobody sees where you really are.
- **GEHU Haldwani campus** (`game/campus.js` = layout, walls, floors and names; `game/campus3d.js` = the 3D models;
  `game/tower3d.js` = the nine-floor block). The menu has "Explore GEHU", and Campus Run ends at the
  main gate. You can walk into the main building and the nine-floor block.
  - **Nine-floor block:** stairs and two lifts go to all nine floors and the roof. In a lift, tap a floor or press 0-8 (9 = roof).
    A helicopter can land on the roof and you can get out there. The flat map shows the plan of the floor you are on.
  - From OpenStreetMap: outlines and positions of the buildings, gate, boundary wall, drives, lawns, courts, kiosks and flagpole.
  - From Google Maps (looked at, nothing copied): the labels for the canteen, open auditorium, mechanical lab and CSIT block, the
    roofs, parked buses, court colours, orchard and fields; the courtyard and entrance hall of the nine-floor block.
  - From visitor photos and gehu.ac.in (looked at, not copied): the maroon band and slanted fins, porch, gate, sign, the Admission
    Office path with its gateposts and pots, the Nescafe kiosk and the computer lab. The nine-floor block's brick, frame and paired
    windows follow a photo taken **while it was being built**.
  - **Guessed:** the finished look of the nine-floor block and everything inside it, the other rooms of the main building, and all
    furniture. To change the block's rooms, edit `PLAN` in `campus.js`; for the main building, edit `inner`, its furniture,
    `signs` and `rooms`.
- **Quality adapts:** the game watches its frame time and changes resolution, draw distance, grass and shadow rate by itself
  (remembered as `hd-level` in the browser). Settings can fix it to Low, Medium or High.
- `?mode=campus|jobs|free` on `game.html` opens the start picker for that mode.

## Haldwani campus page (added Dec 2026)

`Frontend/haldwani.html` (+ `haldwani.css`, `haldwani.js`) is a full guide to the Haldwani campus: a
filterable list of its 19 programmes (from the Haldwani department pages on gehu.ac.in, Dec 2026), facilities,
2026 campus events, university-wide figures, admission steps and contacts, and an FAQ. Every "Apply" button
opens `apply.html?campus=Haldwani&course=...` with both fields pre-filled.

Applications now carry an optional **preferred campus** (Dehradun / Bhimtal / Haldwani). Admins can filter
Admissions by campus. To change the programme list, edit `PROGRAMMES` in `haldwani.js`; each `course` must
match an option in `apply.html`.

## Premium motion layer (added Dec 2026)

`Frontend/premium.css` + `Frontend/premium.js` sit on top of the homepage design:
momentum scrolling (Lenis, desktop mouse/trackpad only), a scroll progress line, headlines that rise
word by word, numbered section labels ("01 —— About the university"), a campus marquee under the hero,
a scroll cue, button labels that roll on hover, numbered programme cards with a hover fill, photos that
settle from a slight zoom, and an oversized "Graphic Era" wordmark in the footer. Login, Apply, Store and
404 get the headline reveal only.

Everything is decoration: with JavaScript off or the OS "reduce motion" setting on, the pages look and work
exactly as before. To switch it off, remove the `premium.css` / `premium.js` lines from the page.

## Leave applications and change password (added Dec 2026)

- **Students** open *Leave* in their dashboard: pick a type (Medical, Personal, Family, Event / Competition, Other),
  the first and last day and a reason. They see each application's status and the reviewer's note, and can
  withdraw it while it is still Pending. Rules: last day not before first day, at most 60 days, can't start
  more than 30 days ago, no overlapping open applications, at most 5 pending at once.
- **Faculty** open *Leave Requests*: only students in the course + semester of a subject they teach. Approve or
  reject with an optional note. A badge shows how many are waiting.
- **Admin** sees every application under *Leave Requests*. Approvals and rejections go into the audit log.
- **Everyone signed in** can change their own password under *Account* (needs the current password; at least
  6 characters; 10 attempts per 15 minutes). Admin can still reset anyone's password from Manage Students.
- API: `GET /api/leaves/me`, `POST /api/leaves`, `DELETE /api/leaves/:id` (student);
  `GET /api/leaves?status=`, `PATCH /api/leaves/:id` (faculty, admin); `POST /api/auth/change-password`.
  Code: `Backend/models/Leave.js`, `Backend/routes/leaves.js`, `Frontend/leave-review.js`, `Frontend/account.js`.
- A friendly `Frontend/404.html` is shown for unknown addresses (Netlify, Vercel and `npm run dev` all use it).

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
  models/                 User, Student, Faculty, Course, Subject, Department, AcademicTerm, Attendance,
                          FacultyAttendance, FaceProfile, Notice, Timetable, Exam, Result, Assignment,
                          Submission, Leave, Admission, Order, Product, Stock, Coupon, StoreSettings,
                          StoreImage, Pyq, CheatNote, Feedback, UsedIdToken, AuditLog
  middleware/              auth (JWT + roles), uploads
  lib/                     audit log, rate limiting, store pricing/stock/coupons, ID-card tokens
  routes/                  auth, students, faculty, courses, subjects, departments, terms, attendance,
                          academics, notices, leaves, admissions, store, pyq, face, idcard, cheatnotes,
                          feedback, support, audit
  seed/seed.js             one-time script to create the first admin login
  render.yaml              Render deploy blueprint (see "Deploying" below)
  .env.example
  package.json
Frontend/
  config.js                <- set your backend URL here for production
  index.html, login.html, apply.html, store.html, pyq.html, team.html, 404.html   (public site)
  student-dashboard.html, student-id.html                                         (students)
  faculty-dashboard.html, face-attendance.html, verify-id.html                    (faculty)
  admin-dashboard.html, admin-store.html, academics-admin.html, admin-face.html, admin-pyq.html (admin)
  gehu.css / shell.css / portal.css   the three stylesheets (see "What it does")
  account.js, leave-review.js          shared dashboard widgets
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
| `SMS_PROVIDER` and its keys | Optional order SMS (Twilio or Fast2SMS); blank = messages are only logged |
| `LIBRARY_*` | Library rules (loan days, limits, fine per day); blank = defaults, see `docs/library.md` |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Reserved: online fee payment is **not built**; leave blank |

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

**Faculty dashboard.** `faculty-dash.js` adds the welcome panel, next class, "Needs your attention" (classes not marked, leave requests,
unpublished marks), the week timetable and search. Attendance and marks always save to the class that was loaded, and unsaved attendance warns before leaving.

**New store items.** `Backend/lib/storeCatalog.js` now has 30 products (new category: Accessories). A shop that already started only
gets the new ones when the admin presses **Add new catalogue items** in Store Manager (`POST /api/store/products/new-items`).
It never changes existing products, prices or stock. The new prices and stock are placeholders: check them before going live.

**Admission dates.** Admin > Admissions > **Important dates** sets what the homepage shows (`GET`/`PUT /api/site/dates`).

**Faculty.** Assignments show who has marked them done, and Student Lists can be downloaded as CSV.

**Store photos.** The 30 built-in products have sample photos in `Frontend/img/store/` (free to use, sources in `CREDITS.txt`). They show with a
"Sample photo" tag until you upload your own in Admin > Store Manager, which replaces them. `store-samples.js` lists which products have one.

**Student dashboard and digital ID.** `dash.css` + `dash.js` (shared with the faculty dashboard) and `student-dash.js` add the search, welcome panel, course progress and
light/dark choice. The ID card's QR is a link to `verify-id.html#<code>`; staff scan it with that page (camera reading by
`vendor/jsQR.js`, on the device), a handheld scanner, or a phone camera. The live camera needs https or localhost; "Use a photo" works everywhere.

**Setting up the admin panel.** The admin dashboard shows a "Finish setting up" list until everything is in place
(`GET /api/setup/status`). "Add them for me" adds the departments and programmes from the application form
(`Backend/lib/starterData.js`; safe to repeat, never overwrites). Students, faculty, subjects and courses can be imported
from a CSV file. Approved applications have a "Create account" button that makes the student login. These screens live in
`Frontend/admin-setup.js`.

Log in with the admin account you seeded. As admin, use "Manage Students"
to create student logins (this creates both the `User` and `Student`
records). Create at least one course (Manage Courses) and its subjects
(Manage Subjects) before a student dashboard shows real subjects, then add
faculty and assign them subjects (Faculty & Assignments).

## Phone navigation, sharing and first paint
- `Frontend/portal-nav.js` (styles at the end of `portal.css`): on phones the student and faculty sidebars become a drawer
  with a top bar and bottom tabs. The open section is kept in the address (`student-dashboard.html#attendance`).
- `Frontend/quickbar.js`: bottom bar on phones for the public pages (Home, Apply, Store, Papers, Sign in/Dashboard).
- Student dashboard: next class with a countdown, "how many classes can I miss" per subject (75% rule), days to each exam,
  and "Add exams to my calendar" (an `.ics` file with a reminder one day before).
- Link previews use `img/share.jpg` (1200x630). Public pages are listed in `sitemap.xml`; add new ones there. Signed-in and
  admin pages carry `noindex`.
- Opening animation (sunrise over the hills): `intro.js` + `intro.css`, used by `index.html` and `login.html` (faster there).
  Plays once per visit on each page, any tap or key skips it, off for reduced motion. Add `?intro` to see it again.
  The developer photo in it and on the login page is `img/hiicrow.jpg`.
- The hero text animates by movement only, never by opacity, so it is readable from the first paint.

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
1. Install Node 20.19 or newer and (recommended) MongoDB Community Server, or make a separate free Atlas database just for testing.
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

## Private experiences

Four private pages opened only with a secret link, and their admin page. How to use, change and deploy them: `docs/special/README.md`.

## Truth or Dare

A live multiplayer game for adults at `/truth-or-dare`, with its admin page at `/admin/truth-or-dare`. See [docs/truth-or-dare.md](docs/truth-or-dare.md).

## ERP modules (Dec 2026)

Each module has its own page in `docs/`, tested on a throwaway database (see `docs/TEST-REPORT.md`):

| Module | Who uses it | Doc |
|---|---|---|
| Assignments | teachers post and mark; students hand in | `docs/assignments.md` |
| Grievances | students raise; admin assigns; teachers reply | `docs/grievances.md` |
| Fees | admin bills and records payments; students see dues and receipts | `docs/fees.md` |
| Library | admin lends and returns; students renew and queue | `docs/library.md` |
| Certificates | students ask; admin approves; anyone checks on `verify-cert.html` | `docs/certificates.md` |
| Placement | admin posts drives; eligible students apply | `docs/placement.md` |
| Course materials | teachers share notes and links; students download | `docs/materials.md` |
| Event sign-ups | staff open sign-ups on Event notices; students register | `docs/events.md` |
| Import students | admin adds students from CSV | `docs/student-import.md` |
| Status page, install and offline | everyone | `docs/status-and-offline.md` |

Running it all on your computer: `docs/INSTALL.md`.

### Academic rules (Dec 2026)

- Semester marks, UGC 10-point grades, SGPA/CGPA and back papers: see [docs/grading.md](docs/grading.md). Check the starting numbers against GEHU's ordinance.
- Academic calendar, days without classes and undoing a semester move: see [docs/calendar.md](docs/calendar.md).
- Parent view links: see [docs/parent-view.md](docs/parent-view.md).

## Robo, the assistant (Dec 2026)

A robot assistant on the home, sign-in, admissions and dashboard pages answers questions from each person's own
portal data (attendance, classes, holidays, exams, results, fees, library, assignments). It's free by default;
set `ANTHROPIC_API_KEY` on the backend to also answer free-form questions with Claude (billed per question).
See `docs/assistant.md`.

## Hiicrow Fitness (Dec 2026, in progress)

A free activity tracker at `/fitness`, with its own accounts, or sign in with a GEHU portal account. So far it has
accounts, profiles, follow requests, blocking, reports, notifications, settings, GPS recording on an OpenStreetMap
map, activity pages, a route planner, a feed with kudos, comments and photos, weekly and monthly stats and
personal records, and importing GPX/TCX/FIT files (kept as uploaded) with duplicate checks, merge, split
and undo, and heart-rate, power and cadence charts with per-km splits and zones from those files, plus gear (shoe and bike distance), weekly/monthly/yearly goals and
fixed week-by-week training plans, an emergency contact, an opt-in live location link that stops by itself, and a
zip download of all your data, clubs with events and a group live map for people going, a heatmap and
popular routes built only from public activities, importing GPX/TCX/FIT files as routes, quality rules that keep
impossible speeds out of records and the heatmap, and a private Year in Sport recap. It is on the front page, and
the portal admin moderates it from the admin dashboard (Hiicrow Fitness, with a Review tab). Segments,
leaderboards and challenges are postponed for later. See `docs/fitness.md` and, before deploying,
`docs/fitness-deploy-checklist.md`.
