# HIICROW EMS Command (PHMC): audit and architecture plan

Status: **plan only, waiting for the owner's approval. No EMS code has been written.** Nothing is deployed without
the owner's OK. Each phase is built and tested on a throwaway database, shown to the owner, and the next phase
starts only after approval.

This is a role-play tool for a GTA RP / FiveM EMS department. It is not a real medical system. Pages will say that it is
student-built and not linked to any real hospital or service.

## 1. What the audit found

### The site today
- **Frontend**: static vanilla HTML/JS on Netlify (`Frontend/`, `netlify.toml`). No framework. Each app is one HTML
  page plus scripts (for example `fitness.html` with `Frontend/fit/*.js`). `/fitness/*` addresses all open the
  same page.
- **Backend**: Node + Express 4 + Mongoose 9 on Render's free plan (`gehu-erp-backend.onrender.com`). MongoDB
  Atlas. Already installed: bcryptjs, jsonwebtoken, multer, socket.io (used by Truth or Dare on its own path).
- **Both sites deploy by themselves on every push to `main`.**
- **College auth**: `/api/auth`, a JWT kept in `localStorage.token`, roles student, faculty, admin.
- **A model to follow**: Hiicrow Fitness (`/api/fitness`) already has its own accounts, its own signing key,
  its own middleware and its own `fit*` collections. College tokens never work there and fitness tokens never work
  on college routes. EMS will be built the same way, but more strictly (section 3).
- **A Netlify proxy already exists**: `/special/api/*` → Render. EMS can use the same trick so its login cookie
  belongs to hiicrow.site itself (section 3).

### Your source files (found in Downloads; nothing imported yet)
| File | What's in it |
|---|---|
| `PHMC_EMS_FTP_Field_Training_Program_Proper.xlsx` | One sheet, "FTP Training Tracker". Columns: Name, Rank, the 11 checklist items (UI/Orientation … Field Scenario) as ☑/☐, FTO/Trainer, Final Status. **Only one example row** ("Trainee Name", EMT, "FTO Name", IN TRAINING); the other rows are empty. |
| `Pillbox_Hill_LSEMS_Roster.xlsx` | One sheet, "Roster". Department overview (52 slots: 2 active, 1 suspended, 49 vacant). Sections Command Staff, Senior Clinical Staff, and others. Columns: Rank (numbered 15 Director … 1), Call Sign (X-100, CMO-105, MO-110 …), Name, Status, Joining Date, Last Promo Date, Relations Department, Strike Status, and specialisation ticks (MFC, Forensic, Surgeon, Therapist, Find & Save Unit). |
| SOP: **no `LSEMS - SOP (v4.0).docx` exists.** Found: | `LSEMS - SOP (v5.0).docx` (21 Aug 2026, 6,442 words, 53 headings; its revision history says 5.0 expanded the **4.0 baseline**, and it matches your 15-rank list) · `LSEMS - SOP (v3.0).docx` · `LSEMS - SOP FCRP.docx` and `(updated)` · `Copy of LSEMS - SOP FCRP 2.0.docx` · `LSEMS_SOP_Origin_NewRanks.docx` (30 Nov 2026, newest file, but a different rank set: no Combat Medic, Lead Paramedic or Assistant Director) · `Documents/LSEMS - SOP.docx`. **Which one is the source needs your answer.** |

The roster section headings and the SOP's "Hierarchy / Chain of Command" will seed the rank list. Real names in
the roster are imported only after you see a preview and approve it.

## 2. Hosting: one real blocker

Render's **free** web service sleeps after about 15 minutes without visitors and takes 30–60 s to wake. That's
fine for web pages, but the spec needs things that must keep running:
- a Discord bot that stays connected and answers slash commands (Discord wants an answer within 3 seconds),
- background jobs: Google Sheets sync, scheduled announcements, meeting and duty reminders, daily summaries,
- Socket.IO live updates.

Options (your choice, before Phase 5):
1. **Render Starter for the backend, about US$7 a month.** Always on. Simplest and reliable. The bot and the jobs run
   inside the same service.
2. **A separate always-on worker** (a Render background worker, also paid, or a free host that allows one
   always-on process). It runs the bot and the jobs; the website stays as it is.
3. **Stay free.** Everything web-based works. Discord gets messages *from* the site (sent through Discord's API
   when something happens), but **slash commands and reminders can't be relied on**, and they would be marked
   "needs an always-on server". I won't fake them.

Phases 1–4 don't depend on this choice.

## 3. Keeping EMS and the college apart (mandatory)

| | College (unchanged) | EMS (new) |
|---|---|---|
| Pages | existing `index.html`, `login.html`, `admin-dashboard.html` … | `/ems`, `/ems/login`, `/ems/dashboard`, `/ems/duty`, `/ems/roster`, `/ems/sop`, `/ems/training`, `/ems/announcements`, `/ems/recruitment`, `/ems/reports`, `/ems/admin`, `/ems/admin/settings`, public `/ems/apply` |
| API | `/api/auth`, `/api/students` … | `/api/ems/v1/*` only |
| Sign-in | JWT in `localStorage.token` | **httpOnly, Secure, SameSite=Strict cookie `phmc_ems_sid`** holding a random session id. Sessions are stored server-side in `emsSessions` (revocable, expiring). No token is readable by page scripts. |
| Key | `JWT_SECRET` | its own `EMS_SESSION_SECRET` (required in production, refuses to start without it) |
| Middleware | `routes/auth` middleware | `lib/ems/auth.js`: `emsSession`, `emsCan(permission)`. Mounted only on `/api/ems/v1`. A college `Authorization: Bearer` header is ignored there. |
| Data | existing collections | only `ems*` collections (section 5). Separate audit log `emsAuditLogs`. |
| CSRF | n/a | every state-changing request needs an `X-EMS-CSRF` header matching the session's CSRF token |

- The cookie works because Netlify forwards `hiicrow.site/ems/api/*` to Render (like `/special/api/*`), so the
  cookie belongs to hiicrow.site itself. Locally, `scripts/dev.js` forwards the same way.
- **College routes are not moved.** The spec suggests `/college/login`, but moving the working portal would break
  links and isn't needed for isolation. If you want `/college/*` addresses later, they can be added as aliases.
- Automated tests will prove the separation: a college admin token and cookie get 401 on every EMS route, an EMS
  session gets 401 on college routes, fitness tokens get 401 on both, and the same applies the other way round.

## 4. Ranks and permissions

- **Ranks** are data (`emsRanks`): name, order, short code, call-sign prefix, minimum weekly duty hours,
  promotion and training requirements, and default permissions. They start as your 15 ranks, Director to
  Trainee. The Director can rename, add, reorder and remove unused ranks.
- **Permissions** are separate from rank. There's a fixed list of permission keys (personnel.view,
  personnel.create, duty.correct, sop.publish, training.certify, hr.discipline, integrations.discord,
  system.branding, audit.view …, about 45 in all, grouped as in the spec).
- **Roles** (`emsRoles`) are named bundles of permissions. They can be templates or custom, and can inherit from
  another role.
- A member's effective permissions = rank defaults + their roles + individual grants − individual denials.
- **Director** is a protected flag, not a permission. It can be held only through a Director-to-Director handover
  or the first-run setup. Nobody can give themselves a permission they don't hold, edit their own permissions, or
  touch the Director's. Every change is audited with the before and after values.
- **First run**: a one-time setup creates the first Director. It needs an `EMS_SETUP_CODE` from the server's
  environment and is switched off once a Director exists. A college admin can't do it.

## 5. Data (MongoDB, all `ems*`, separate from college and fitness)

`emsUsers`, `emsSessions`, `emsLoginEvents`, `emsRanks`, `emsRoles`, `emsDepartments` (with divisions and
specialisations such as MFC, Forensic, Surgeon, Therapist, Find & Save), `emsDutySessions`, `emsDutyCorrections`,
`emsShifts`, `emsAnnouncements`, `emsAnnouncementReads`, `emsSopDocuments` (with sections and versions),
`emsSopAcks`, `emsTrainingRecords`, `emsTrainingEvaluations`, `emsLeaveRequests`, `emsPromotionRequests`,
`emsApplications`, `emsDiscipline`, `emsMeetings`, `emsMeetingAttendance`, `emsReports`, `emsAssets`,
`emsAssetLogs`, `emsNotifications`, `emsSettings` (identity, branding, timezone; never secrets),
`emsDiscordConfig`, `emsGoogleConfig`, `emsSyncJobs`, `emsSyncConflicts`, `emsSyncHistory`, `emsAuditLogs`
(insert-only, no update or delete route).

Every record that syncs with Sheets carries a permanent id, `updatedAt`, `version`, `source` and `syncState`.
Times are stored in UTC and shown in the configured timezone (default Asia/Kolkata). Uploads (logos, documents,
evidence) are stored in MongoDB GridFS like fitness photos, with type and size checks; Google Drive mirroring
comes in Phase 6. Secrets (bot token, Google key) live only in Render's environment, never in the database or the
page.

## 6. Integrations: what's real, and what I need from you

| Integration | How | What you'll need to provide (in Render's environment, never in chat) |
|---|---|---|
| Discord bot | `discord.js` (Apache-2.0): slash commands, messages to configured channels, role sync. Every command checks the linked EMS account and its permissions on the website; a Discord role never grants anything. | A Discord application with a bot (`EMS_DISCORD_TOKEN`, application id), the server id, the bot invited with Manage Roles and the right channel access. Optional: OAuth2 client id and secret for "Link my Discord". |
| Google Sheets (two-way) | `googleapis` (Apache-2.0) with a **service account** (least privilege: only the sheets you share with it). Website → sheet on every change; sheet → website by polling every few minutes (Sheets has no instant change event), with version and timestamp checks. A conflict is never silently overwritten: it goes to a review list. Only mapped columns sync, and never passwords, sessions, permissions or settings. | A Google Cloud project with the Sheets and Drive APIs on, a service-account key (`EMS_GOOGLE_KEY`, kept in env only), and each sheet shared with the service account's email. |
| Google Drive | the same service account, one PHMC folder shared with it | as above |

Until they're set and a real test call succeeds, the admin screens say "Not connected" and explain what's missing.
New packages (`discord.js`, `googleapis`, `cookie-parser`, and `pdfkit` (MIT) for real PDF files) are installed only when their phase starts, with your OK.

## 7. Frontend

- `Frontend/ems.html` plus `Frontend/ems/*.js` and `ems.css`, the same vanilla approach as fitness. No build step.
- Design: dark navy and charcoal with medical blue, a collapsible sidebar, top bar with search, notifications and
  profile menu, breadcrumbs, tables, status badges, loading, empty and error states, toasts and confirmation
  dialogs. Branding (name, abbreviation, logos, three colours, favicon) is read from `emsSettings` and used
  everywhere, PDFs included.
- Charts are drawn with the site's own SVG code (no chart library). Live updates use Socket.IO on its own path
  (`/api/ems/socket`) with the EMS session cookie.
- Phone first for clock in/out, announcements, roster and leave.

## 8. Phases (each one tested and approved before the next)

| Phase | Builds | Depends on |
|---|---|---|
| **1. Foundation** | EMS login (cookie sessions, rate limit, lockout, login history, reset by an admin link, revoke sessions), first-Director setup, ranks, roles, permission editor, audit log, settings skeleton, the isolation tests, the app shell (sidebar, dashboard frame, profile menu). Plus the Netlify proxy and dev proxy. | nothing |
| **2. People and duty** | Personnel roster (add, edit, archive, rank change, departments, specialisations, call signs, search, filters, export CSV), profile pages, roster import from `Pillbox_Hill_LSEMS_Roster.xlsx` (preview first), clock in/out, hours (day, week, month, total in the set timezone), on-duty list, shifts, minimum hours, corrections with reasons and audit, attendance export, member and command dashboards with real numbers and charts. | 1 |
| **3. SOP and training** | SOP imported into sections from the version you choose, search, categories, versions with draft → published, PHMC wording shown but procedures unchanged, acknowledgements. Field Training Program with the 11-item checklist, FTO assignments, hours, remarks, evaluations, recommend, approve and certify, statuses, export; import of the FTP sheet. | 2 |
| **4. HR and calendar** | Public `/ems/apply` with configurable questions, review board, interviews, accept → account created only then; leave; promotion requests with eligibility shown (never automatic); private discipline (warnings, strikes, investigations, suspensions, demotions, terminations, appeals); meetings and training calendar with attendance and minutes. | 2 |
| **5. Communication and Discord** | Announcements (rich text, images, attachments, priority, schedule, expiry, rank targeting, pin, read receipts), notification centre and preferences, Socket.IO live updates, the Discord bot with the commands in the spec, role mapping and sync, the per-notification on/off switches, the integration dashboard. | 1–4 + hosting choice |
| **6. Google** | Connection test, sheet and worksheet picking, column mapping, two-way sync with versions, conflicts, retries, history, pause/resume, manual sync; Drive document library with versions. | 2–3 + Google credentials |
| **7. Customisation, reports, assets, analytics** | Hospital settings with logo upload, crop and preview, colours applied everywhere; the 9 report forms with ids, approval and PDF; vehicles and equipment; analytics with filters and CSV, Excel-compatible and PDF export. | 1–6 |
| **8. Hardening and deploy** | Security tests on direct API calls (privilege escalation, isolation, CSRF, uploads, secret exposure), phone pass, full re-run of every suite (EMS, fitness and college), backup and restore steps, health check, deploy checklist. **Deploy only with your OK.** | all |

Realistically, each phase is as big as one of the fitness phases or bigger. Phase 1 alone is the
security-critical core.

## 9. Questions before starting

1. **Which SOP file is the source?** v5.0 (built on 4.0, matches your 15 ranks), or another one.
2. **Hosting** (section 2): decide before Phase 5. Phases 1–4 can start now.
3. **Roster import**: the roster sheet has real member names. Import them in Phase 2 after a preview?
