# HIICROW EMS Command (PHMC)

A command system for the Pillbox Hill Medical Centre EMS department of a GTA RP / FiveM server. It lives on
hiicrow.site at **`/ems`**. It is a student-built tool for a game community, not a real medical service, and it is
**completely separate from the college portal and Hiicrow Fitness**: its own accounts, sessions, cookies, permissions
and audit log. College admins have no access to EMS, and EMS accounts have none to the college or fitness.

The plan and audit behind it: [`ems-plan.md`](ems-plan.md). Test results: [`TEST-REPORT.md`](TEST-REPORT.md).

## Where things are

| Part | Files |
|---|---|
| API (mounted at `/api/ems/v1`) | `Backend/routes/ems/*.js` (index, auth, access, people, settings, views) |
| Rules and helpers | `Backend/lib/ems/permissions.js` (permission list, SOP ranks), `Backend/lib/ems/auth.js` (sessions, CSRF, checks, audit) |
| Database models | `Backend/models/ems/core.js` (collections all start with `ems`) |
| Pages | `Frontend/ems.html`, `Frontend/ems/*.js`, `Frontend/ems/ems.css` |
| Proxy | `netlify.toml` sends `/ems/api/v1/*` to Render's `/api/ems/v1/*`, and `/ems/*` to `ems.html`. `scripts/dev.js` does the same locally |

The browser only ever calls `/ems/api/v1/...` on hiicrow.site itself, so the sign-in cookie is first-party.

## Signing in and security

- **First run.** With no Director yet, `/ems/setup` asks for the code in the server's `EMS_SETUP_CODE` environment
  variable (12+ characters) and creates the first Director. Once a Director exists, setup is switched off for good.
  You can remove `EMS_SETUP_CODE` afterwards.
- **New members** never get a password from anyone. Command staff create the account and get a one-time link
  (`/ems/reset/…`, valid 24 hours) to send privately; the member chooses their own password. The same button makes a
  password-reset link later. A newer link cancels the older one.
- **Passwords:** at least 10 characters with a letter and a number, not containing the username. Stored only as bcrypt
  hashes.
- **Sessions:** an httpOnly, `SameSite=Strict` cookie `phmc_ems_sid` on path `/ems` (Secure on the live site). Only a
  hash of it is stored. Signed out after 12 idle hours or 7 days at most (changeable in Security). Every change needs
  the `X-EMS-CSRF` header the page gets at sign-in. An `Authorization` header is ignored, so college or fitness tokens
  do nothing here.
- **Lockout:** 5 wrong passwords lock the account for 15 minutes (changeable); sign-in attempts are also limited per
  IP. The message never says whether the username exists.
- Changing your password signs out your other devices; a reset link signs out everything. Suspended, Terminated and
  Pending accounts can't sign in and are signed out immediately.
- Every page and answer is `no-store` and `noindex`.

## Ranks, roles and permissions

- The 15 ranks, their order, divisions and call-sign prefixes come from **SOP v5.0** (Hierarchy and Chain of Command):
  Executive Command (Director, Chief, Deputy Chief, Assistant Director), Medical Command (CMO, MO, Senior Doctor,
  Doctor, Resident) and Field Operations (Lead Paramedic, Combat Medic, Paramedic, AEMT, EMT, Trainee).
- Default permissions per rank follow the SOP's **Rank Authority Matrix (§33)**: "Train" gives FTO duties, "Promote:
  limited" gives promotion recommendations, "Promote: yes" gives approval, and the same for discipline. System and
  integration settings start with the Director only.
- A member's access = their rank's defaults + their roles (and the roles those inherit) + permissions granted to them
  − permissions denied to them. Directors have everything; Director access can't be given through permissions or
  roles.
- **No escalation:** nobody can grant, deny, or put into a role or rank a permission they don't hold themselves;
  nobody can change their own access or a Director's; you can only manage members below your rank; ranks at or above
  yours, and the rank order, are for the Director only.
- **Director access** is given or removed only by a Director, who must re-enter their password. The last Director
  can't be removed.

## Audit log

Every important action (sign-ins, failures, locks, account changes, rank and status changes, permissions, roles, ranks,
settings, Director access) is recorded with who did it, their rank at the time, the target, and before/after values.
Records can't be edited or deleted: there is no route for it and the database model refuses updates and deletes.
Sign-in attempts are kept for a year.

## Pages

| Address | Who | What |
|---|---|---|
| `/ems/login`, `/ems/setup`, `/ems/reset/<link>` | anyone | sign in, first run, set a password |
| `/ems/dashboard` | members | profile card (later phases add duty, announcements …) |
| `/ems/profile`, `/ems/profile/security` | members | own details, change password, devices, sign-in history |
| `/ems/roster`, `/ems/roster/<id>` | `personnel.view` | members, filters, add member, edit, rank, status, archive, links, access |
| `/ems/admin/ranks` | `sys.ranks` | ranks, defaults, minimum hours, order |
| `/ems/admin/roles` | `sys.roles` / `sys.admins` | roles and inheritance |
| `/ems/admin/audit` | `sys.audit` | the audit log |
| `/ems/admin/security` | `sys.security` | failed sign-ins, locked accounts, session rules |
| `/ems/admin/settings` | `sys.settings` / `sys.branding` / `duty.config` | hospital identity, colours, timezone, ID prefix, duty limit, Director access |
| `/ems/duty`, `/ems/shifts` | members | own duty log; shifts |
| `/ems/command`, `/ems/duty/admin` | `duty.view` (command also `personnel.view`) | command dashboard; duty records |
| `/ems/admin/departments`, `/ems/roster/positions`, `/ems/roster/import`, `/ems/roster/sheet` | see above | departments, call-sign positions, roster import, sheet view + Excel |
| `/ems/announcements`, `/ems/notifications` | members (posting: `ann.*`) | announcements; own notifications (Phase 5) |
| `/ems/admin/discord`, `/ems/admin/google` | `int.discord`; `int.google` / `int.drive` | integrations, sync log (Phases 5–6) |
| `/ems/admin/backup` | the Director | backup download and restore steps (Phase 6) |
| `/ems/reports`, `/ems/fleet`, `/ems/analytics` | members; `assets.view`; `duty.view` / `reports.view` / `hr.promotions` | reports, fleet & equipment, analytics (Phase 7) |

Times are stored in UTC and shown in the hospital's timezone (Asia/Kolkata by default).

## Duty, roster and dashboards (Phase 2)

- **Clock in / out** from the dashboard's Duty card (live timer, this week against the rank's minimum, last 14 days).
  A member can have only one open session (the database enforces it, so two taps can't make two). Only Active members
  can go on duty; On Leave members are told why. A session left open longer than the set limit (12 h by default,
  Settings → Duty) is closed at that length and marked "closed automatically".
- **Weeks run Monday to Sunday in the hospital's timezone.** A session that crosses midnight is split between days
  and weeks by the minute.
- **Corrections** (`duty.correct`): add a missed session, change times, remove or restore a session, or clock someone
  out. Each needs a reason, keeps the original times in the session's history (shown on the member's page and in the
  sessions CSV) and goes into the audit log. Nobody can correct their own hours, and only for members below them.
  Sessions can't overlap, be in the future, or be longer than 24 hours.
- **Duty records** (`duty.view`): who is on duty now, hours per member for any dates with the rank minimum
  ("Not yet" during the current week, "Missed" after), CSV of hours or of every session (`duty.export`). CSV cells that
  start like a formula are made safe for spreadsheets.
- **Shifts:** command staff (`duty.shifts`) plan shifts with optional places; open shifts let members sign themselves up
  (never past the limit), others are filled by command. Members see their next shifts on the dashboard.
- **Command dashboard** (`duty.view` or `personnel.view`): members by status, on duty now, hours this week, members
  below their minimum so far, positions filled, new members, department hours per day and members per rank charts,
  most hours this week. All numbers come straight from the records.
- **Departments** (`personnel.departments`): sub-units like the Find & Save Unit; members are placed from their
  profile, and the roster filters by department.
- **Positions:** the numbered call signs of the roster sheet (X-100 Director … T-253 Trainee). A position belongs to
  a rank; filling it sets the member's call sign. Changing rank, terminating or archiving frees it.
- **Roster export** (CSV, `personnel.edit` or `reports.export`), never with passwords or Discord IDs.
- **Roster import** (`/ems/roster/import`, needs `personnel.create` and `personnel.edit`): upload the roster `.xlsx`
  (or a `.csv` with the same headers). A preview shows the positions, the people with names (new account or update of
  a matching member), and everything that needs a look. Nothing is saved until you press Import. The current
  `Pillbox_Hill_LSEMS_Roster.xlsx` has 52 positions and no names: the import adds the positions and the missing rank
  call-sign prefixes, and lists the three rows marked Active/Suspended without a name for you to add by hand.
  Contact numbers and strike status are never imported (strikes belong in discipline). New accounts get welcome links,
  shown once.
  It also reads the department's Google Sheet layout (download it as .xlsx): the tab with the RANK / CALL SIGN header
  is used whatever it's called, ▌ section titles, a second header row of sub-department ticks (FTP, Food Safety, MODD,
  Forensic, Surgeon, Therapist, Find & Save Ground/Water/Bike/Air, CID) and "Mail ID / Discord ID". Sheet ranks are
  matched to the website's ranks ("Chief of EMS" → Chief, "Resident Doctor" → Resident, "Medical Trainee" → Trainee);
  ranks the website doesn't have (Medical Director, Senior Paramedic, Resident Paramedic) are listed, never guessed.
- **Roster sheet** (`/ems/roster/sheet`, `personnel.view`): the roster laid out like the Google Sheet: rank blocks of
  call-sign positions with holder, Active / Vacant / LOA, joining and promotion dates and sub-department ticks;
  Discord IDs only for `personnel.edit`. **Download Excel** (`personnel.edit` or `reports.export`, audited) gives the
  same sheet as a styled `.xlsx`.

## SOP library and field training (Phase 3)

**SOP.** Command staff upload the Word SOP (`.docx`, headings in Word's Heading 1 / Heading 2 styles, like `LSEMS - SOP (v5.0).docx`). It becomes a **draft**: nothing changes for members until it's published.
- Only text, lists and tables are kept. No HTML, images, links or macros from the file reach the site; pages escape all text.
- *Check the wording* lists names in the text that may belong to another organisation (Mount Zonah, San Andreas Medic Department, other hospitals, dotted abbreviations). Nothing is changed unless someone replaces it. Procedures are never rewritten automatically.
- Drafts are edited section by section in a plain-text format (`## Heading`, `- list item`, `**Lead** — text`, `| table | row |`), with find-and-replace and add/delete section.
- *Publish* (`sop.publish`) makes the draft the one live version and archives the previous one (kept, read-only). Optionally every member is asked to confirm they've read it; each version needs its own confirmation. Command sees who has confirmed.
- Members read by section (table of contents by part, next/previous, print), search with snippets, and see which sections are new or changed since the version before.
- A new version starts as a copy of an existing one ("New draft from this").

**Field training (SOP §19, §34, Appendix B).**
- A rank's *Members of this rank can be FTOs* switch follows §34 (seeded on for Paramedic, Combat Medic, Lead Paramedic, Senior Doctor and above). An FTO must hold such a rank **and** be FTO-certified (`training.certify`). Removing a certification needs a reason and leaves their open trainees needing a new FTO.
- `training.assignTrainees` starts a file (one open file per trainee, only for members below you); `training.assignFto` picks the FTO.
- The assigned FTO (with `training.fto`) or training staff (`training.edit`) tick the 11 FTP checklist items and record the written exam (score 0–100) and the practical evaluation. Every tick shows who and when. The trainee can see but not change their file.
- FTO-certified members write Appendix B evaluations (6 criteria, Meets yes/no + notes, recommendation). "Sign off to next rank" needs every criterion met.
- The file shows **Ready for Sign-off** when every item is ticked, both exams are passed and the latest evaluation recommends sign-off. An approver (`training.approve`, not the trainee's own FTO unless a Director) then marks it Passed. Not passed and withdraw need a reason.
- **Passing never changes a rank.** Command changes the rank from the member's profile.
- The checklist and criteria lists are editable (FTOs page); new files use the new lists, existing files keep theirs.
- *Import FTP sheet* reads the FTP Training Tracker (.xlsx): names are matched to the roster, ticks become done items labelled "FTP sheet", the FTO is set if they qualify. The sheet's example row and status key are skipped. Everything is previewed first.

| Page | Path | Who |
|---|---|---|
| SOP (read, search, confirm) | `/ems/sop`, `/ems/sop/<section>` | `sop.view` |
| Versions, drafts, editor | `/ems/sop/versions`, `/ems/sop/v/<id>` | `sop.edit` / `sop.publish` / `sop.versions` / `sop.upload` |
| Import a Word SOP | `/ems/sop/import` | `sop.upload` |
| Who has read it | `/ems/sop/acks` | `sop.publish` or `personnel.view` |
| Field training | `/ems/training`, `/ems/training/<id>` | everyone (own file / own trainees); staff see all |
| FTOs and training lists | `/ems/training/ftos` | `training.certify` / `training.assignFto` / `training.edit` |
| Import FTP sheet | `/ems/training/import` | `training.assignTrainees` |

## HR and calendar (Phase 4)

**Recruitment.** The public form is at `/ems/apply` (closed until someone with `hr.applications` opens it on the Recruitment page, with optional intro text).
- It's protected by the site's picture CAPTCHA, a hidden honeypot field and a limit of 10 tries an hour per address.
- One open application per Discord name. **No account exists until an application is accepted.**
- Recruiters keep private notes and move applications through New → Reviewing → Interview, then Accept or Reject (a reason is kept).
- Accepting (also needs `personnel.create`) makes the account at the lowest rank by default (only ranks below yours) and gives a one-time welcome link to send on Discord. The applicant chooses their own password.

**Leave (SOP §20).** Any member can request leave for today onwards (at most 90 days, no overlaps).
- `hr.leave` approves or denies (a reason is needed to deny) for members below them, never their own.
- **Leave over two weeks needs an Assistant Director or higher.**
- While approved leave runs, the member's status is On Leave (so they can't clock in) and goes back to Active when it ends or is cancelled. This is checked at least once a minute while the site is in use.
- The duty card shows the leave instead of the clock button.

**Promotions (§41, Appendix F).** `hr.promotions.recommend` recommends a member below them to a higher rank, but never above the recommender's own rank.
- A recommendation needs a written reason and a scorecard of at least the four core categories (1–5).
- Facts are recorded with it: days in rank, duty hours in the last 4 weeks, training status, active strike points.
- `hr.promotions` approves or denies. The approver must be **at least one rank above the position sought**.
- **Unresolved strikes block approval.**
- Approval changes the rank, records the date, frees a call-sign position of the old rank, and is audited. Nothing is ever promoted automatically.

**Discipline (§11, §37) is private.** Only the member, `hr.discipline` and the Director see it.
- `hr.discipline.limited` (Lead Paramedic) can only give verbal warnings and sees only the ones they gave.
- A strike carries 1–3 points. After issuing one, the page shows the §11 guidance (1: suspension of position, 2: suspension or demotion, 3: removal). Any suspension, demotion or removal is still a separate status or rank change.
- Members see their record under *My record*. They can appeal an active record **once, in writing, within 14 days**.
- An appeal is decided by `hr.discipline`, and **not by whoever issued the record** (unless a Director). The decision is final.
- Records can also be expired or overturned with a reason.

**Calendar.** `cal.manage` schedules meetings, training sessions and events.
- An event can be for everyone, for chosen ranks, or for one department, and can be marked required.
- Members see only what's for them and answer Going / Maybe / Can't go.
- Managers see the replies and take attendance once the event has started.
- The month view (Monday first, hospital timezone) also shows shifts and leave: everyone's for command, only your own for others.

**Member picker.** HR and training dialogs list members through `GET /members/pick`, which returns only names of non-terminated members below you. That way a Lead Paramedic or Senior Doctor can pick someone without the full roster permission.

| Page | Path | Who |
|---|---|---|
| Apply (public) | `/ems/apply` | anyone, when open |
| Recruitment | `/ems/recruitment`, `/ems/recruitment/<id>` | `hr.applications` |
| Leave | `/ems/leave` | everyone (own); `hr.leave` / `personnel.view` see all |
| Promotions | `/ems/promotions` | `hr.promotions`, `hr.promotions.recommend` |
| Discipline | `/ems/discipline` | `hr.discipline`, `hr.discipline.limited` |
| My record | `/ems/my-record` | everyone (own) |
| Calendar | `/ems/calendar`, `/ems/calendar/<id>` | everyone; `cal.manage` creates |

## Announcements, notifications and Discord (Phase 5)

- **Announcements** (`/ems/announcements`): title, plain-text message, priority (notice, important, emergency), pin, optional expiry, and an audience (some ranks and/or one department; none ticked means everyone). Permissions: `ann.create`, `ann.edit`, `ann.delete` (archive/restore), `ann.schedule` (anything going out more than a minute from now, at most 90 days ahead), `ann.emergency`. Managers also see scheduled and expired ones, and "who has read it" counts. Members only ever see what is live and meant for them.
- **Scheduled announcements** go out from a sweep every 30 seconds. On Render's free plan the backend sleeps after ~15 idle minutes, so one due while it sleeps goes out when it next wakes (the next visit). Pages never show it early.
- **Emergency notices** show as a red banner at the top of every page for the members they're for, until each person presses "I've read it".
- **Notifications** (the bell, and `/ems/notifications`, kept 90 days): new announcements; leave requests (to `hr.leave` holders) and decisions; promotions to decide and their results; discipline records (the notification never repeats the reason), appeals and appeal results; field training start, FTO changes and the result; a new SOP version; new and cancelled events; new applications (to `hr.applications` holders).
- **Live updates**: Socket.IO at `/ems/api/v1/live`, long-polling only (Netlify's proxy doesn't carry websockets, and the session cookie belongs to the site). The connection is refused without a valid EMS session cookie or from another site's origin; signed-out sessions are dropped within a minute. If the backend is asleep the page keeps retrying quietly; everything is still loaded from the API, so nothing is lost.
- **Discord** (`/ems/admin/discord`, `int.discord`): works with **several Discord servers** (up to 10). Each server has its own rank → role map, its own optional "admin roles" for rank changes made there, slash commands on or off, and its own list of **channels** (up to 40). For each channel you tick what gets posted there: announcements (normal, important, emergency, each separately), calendar events, duty clock-in/out, promotions and demotions, new members, leave approved, new job applications, discipline issued (meant for a private command channel; never the reason, only who and what kind), new SOP versions, field training started/finished. Several kinds can share a channel.
  - **Department channels**: tick departments on a channel and it gets announcements and events for those departments only; a channel with no department ticked gets the ones meant for everyone.
  - **Who can see it**: with *Bot sets who can see it*, the bot edits that channel's Discord permissions so the chosen ranks' roles (plus any extra roles) may view it, `@everyone` may not, and the bot keeps its own access. Other roles' overwrites are left alone; a rank role that is no longer chosen loses only its "view". It is applied when the server is saved (new IDs are checked first) or with *Apply channel access now*, and needs **Manage Roles**. Giving someone a rank role in Discord (or promoting them on the website, which gives the role) therefore opens those channels to them.
  - An announcement or event **meant for some ranks only** is posted only to channels whose access the bot manages and that only those ranks can see; if there is none, it isn't posted to Discord (it is still on the website). Nothing private is posted to an open channel.
  - Rank roles follow a rank change in **every** server; a rank change made in one server (by an authorised member, see below) is applied on the website and then copied to the other servers.
  - Embeds never ping anyone, except `@everyone` on emergency announcements in a channel where that is ticked. Members need their Discord ID on their profile for roles and slash commands.
  - The first version's single server and three fixed channels (announcements, emergency, log) carry over as the first server's channels; the old API fields still edit that first server.
  With **Bot connection** on, the same bot also answers slash commands and notices rank roles changed in Discord (see [ems-fivem.md](ems-fivem.md)). Until the server has `DISCORD_BOT_TOKEN` the page shows **Pending: credentials needed** with the exact steps, the check button is disabled and nothing is sent. With a token it stays off until a check passes (the bot, every server that is switched on, and that each channel belongs to its server; the message names the server and channel that failed) and someone turns it on. Discord being down never blocks anything here: the announcement or rank change is saved, and the sync log (`int.synclogs`) records the failure. The token is never returned, logged or audited.

## Google Sheets, Google Drive and backups (Phase 6)

- **Google Sheets** (`/ems/admin/google`, `int.google`): one-way export into one spreadsheet, four tabs: Roster, Duty hours (last 7 and 28 days, weekly minimum, on duty now), Leave (current and coming) and Events (coming). Each export clears and rewrites those tabs; the first row says edits there are not read back. Discipline records and anything about passwords are never exported. "Export now", or once a day automatically.
- **Google Drive** (`int.drive`): uploads a full backup file (below) into one folder. "Back up now", or once a week automatically.
- Both use a Google **service account** through Google's REST APIs (no extra library; the token request is signed with Node's own crypto). Until the server has `GOOGLE_SERVICE_ACCOUNT_JSON` the page says **Pending: credentials needed** with the exact steps, the check buttons are disabled and nothing is sent. With a key, the page shows the service account's email to share the spreadsheet and folder with (as Editor); each needs a passing check before it can be turned on, and changing its ID turns it off again until it is checked. A pasted link works as well as an ID. Google being down never breaks anything here: the failure is shown on the page and in the sync log. The key is never returned, logged or audited.
- Automatic runs happen from an hourly sweep while the backend is awake. On Render's free plan the backend sleeps after ~15 idle minutes, so a run that falls due while it sleeps happens on the next visit.

### Backup and restore

- **Download** (`/ems/admin/backup`, the Director only): one `.json` file with every EMS collection (roster, ranks, roles, duty, shifts, SOP versions and acknowledgements, training, HR, events, announcements, reports, fleet, settings and the most recent 20,000 audit entries) in MongoDB Extended JSON, so ids and dates keep their types. It has **no password hashes, sessions or password links**. It is still personal data: keep it private.
- **Restore**, on the computer with the project, from the `Backend` folder:
  ```powershell
  node scripts/ems-restore.js path\to\ems-command-backup.json
  ```
  It restores into `MONGODB_URI` (`Backend/.env.local` first, then `.env`), prints the database it is using, and refuses if that database already has EMS members; add `--replace` to delete the EMS data there first. It only ever touches `ems…` collections, never the college portal's data, and refuses a file that names anything else. Afterwards start the server (it rebuilds the indexes) and send each member a new password link, since backups hold no passwords.
- Logos and profile photos (GridFS `emsFiles`) are not in the JSON file; re-upload them after a restore to a new database. MongoDB Atlas's own backups (or `mongodump`) cover everything including files.

## Reports, fleet, analytics, logos and photos (Phase 7)

- **Reports** (`/ems/reports`): the SOP v5.0 Part III forms: C ambulance inspection, D MCI checklist, E patient care report (PCR), G bed status / diversion, H monthly QA/QI (needs `reports.approve`), I after-action report (flagged late if submitted more than 48 hours after the incident), J fleet & equipment audit. Appendix A is reference only, B lives in field training and F in promotions. A report is a private draft until submitted (nobody else can see a draft, not even command). Submitting checks the required fields first and creates nothing if something is missing. Reviewers (`reports.approve`, never on their own report unless Director) approve it or return it with a note; a returned report can be fixed and resubmitted. After submission a report is **never edited**: corrections are dated, signed addenda (SOP §29). Each report prints as an A4 PDF; `reports.export` downloads one form's reports as CSV (cells starting with = + - @ are neutralised).
- **What a report changes**: an inspection updates the vehicle's last inspection and tells fleet managers if an item failed; an audit with Fail / Out of Service takes the item out of service (with the reason in its history) and tells fleet managers; a bed-status report of Red or Diversion tells every member (Diversion as urgent). Everyone with `reports.approve` is told when a report is waiting.
- **Fleet & equipment** (`/ems/fleet`, view `assets.view`, manage `assets.manage`): vehicles and equipment with ID, type, plate, department, who it's assigned to, status (In Service, Maintenance, Out of Service, Retired) with a reason and history, last inspection and last audit. Anything not audited in 7 days is marked due (SOP §38).
- **Analytics** (`/ems/analytics`, for `duty.view`, `reports.view` or `hr.promotions`): 4, 12 or 26 weeks of duty hours, members on duty, reports, leave days, applications, promotions, discipline and training, from real records only; members by rank; table view; CSV export with `reports.export` or `duty.export`.
- **Logos** (Settings, `sys.branding`): EMS logo, hospital logo, sign-in page logo, browser tab icon, default photo. **Profile photos**: members change their own on My profile; command (`personnel.edit`) can change those of members below them. PNG, JPG or WebP only, checked by the file's first bytes (never SVG), up to 1 MB (icon 256 KB), stored in MongoDB GridFS because Render's disk is wiped on restart. Logos are public (the sign-in page shows them); photos need an EMS session. Replacing or removing one deletes the old file.

## FiveM, Discord bot and the website together

The FiveM bridge resource (QBCore and Qbox), the duty engine that decides when hours count, game-character links,
the FiveM monitor, the Discord bot's slash commands and rank roles changed in Discord, and the sync log with
approvals are described in **[ems-fivem.md](ems-fivem.md)**. The game-side install guide is
`fivem/phmc_ems_bridge/README.md`. The FiveM parts are **pending** until tested on the real game server.

## Control centre (master plan Phase 1)

`/ems/admin/control`. You need "Configure system settings", "Switch modules on and off" or "View the audit log" to open it.

- **Overview:** website and database health, Discord / FiveM / Google status (with "pending" when the server has no
  token or key), modules, the latest settings changes, and the short list of things that need the server rather
  than this panel (tokens, keys, the FiveM resource's own `config.lua` basics, new code).
- **Settings history:** every settings change from every admin page (branding, system, security, duty, Discord,
  FiveM, Google, recruitment, training lists, HR rules, modules) is saved as a numbered version: settings, before →
  after, who, reason, when, and whether it has been applied. FiveM rule changes show "waiting" until each game
  server has sent a heartbeat after the change (that's when it picks the new rules up).
  - **Restore** puts back what one version replaced. It's refused if any of those settings changed again later
    (restore the later version first), so a rollback never overwrites a newer change. A restore never switches
    Discord, Google or "Require FiveM connection" back on; those need a passing check on their own page.
    Restores are saved as new versions and audited.
- **Modules:** Recruitment, Leave, Promotions, Discipline, Field training, Calendar, Shifts, Reports, Fleet &
  equipment, Analytics. Off hides the pages (nav and direct links) and the server refuses the API; the data is kept.
  Analytics needs Reports. Open pages update live when a module is switched.
- **HR rules:** appeal window, the strike guidance text and its SOP section, the promotion scorecard and the
  specialisation list (also the roster sheet's tick columns). They were fixed in code before; the defaults are the
  old values.

## People and dispatch (master plan phases 3 to 6)

- **Org chart** (Department → Org chart): ranks by division with who holds them, and the department tree. Departments can sit inside another (no loops) and have a head and up to 10 supervisors. Deleting a department moves its sub-departments up one level.
- **Profile fields** (Control centre → Profile fields): extra fields on every profile. Types: short text, long text, number, date, choice list, yes/no. Each can be required, staff-only, or editable by the member.
- **Awards, reviews, temporary access** are on each profile and on **My profile**. Reviews use the HR scorecard; the member acknowledges them. Temporary access (Director / sys.admins) lasts 1 hour to 30 days, can't be given to yourself, only covers permissions you hold, and ends by itself.
- **Discord**: new channel purposes (dispatch, academy, inventory, automation, admin log). Single slash commands can be switched off; they are removed from Discord at the next registration, and an old client using one is told it's off.
- **Dispatch** (Operations → Dispatch): calls with priority P1 to P4, type, location, postal. Members on PHMC duty attach themselves (switchable), dispatchers assign. A unit can be on one call at a time. Units on duty get a notification for P1 and P2 calls (setting). Every change goes on the call timeline and refreshes open boards live.
- **Game calls**: the bridge resource 1.1.0 adds `exports.phmc_ems_bridge:CreateCall({...})` for other scripts (a repeated `externalId` returns the first call), `/emsattach NUMBER` (sets a GPS waypoint) and `/emsunit enroute|onscene|transporting|hospital|clear`. Tested in the Lua harness only, not yet on a live QBCore or Qbox server.

## Patients, academy, shifts and stock (master plan phases 7 to 10)

- **Patient records** (Operations → Patient records): role-play characters with citizen ID, blood type, allergies, conditions, flags (DNR, Violent …) and encounters that can link a report (PCR-…) and a dispatch call (CALL-…). Every opening of a record is in the audit log. Members can read and write records; archive hides one from search.
- **Certificates** (Training → Certificates): issued by command staff (certs.issue) or by passing an academy course. Each has a 12-character code; anyone can check it at **/ems/verify** without signing in (name, title, dates, valid / expired / revoked only). Each has a PDF. Holders are reminded 14 days before a certificate runs out.
- **Academy** (Training → Academy): courses with lessons and a question bank. The server draws the questions, shuffles the choices and keeps the answers; it enforces the pass mark, time limit, number of attempts and the wait before a retake. A pass can issue a certificate valid for a set number of days. Staff assign courses with a due date and can reset someone's attempts (audited with the old scores).
- **Shifts**: shift types with colours (Shifts → Rules), swap requests (to a named member or anyone; command approval is a setting), and attendance worked out from PHMC duty sessions: present, late (setting), left early, missed. Staff with shifts.swap can change a status with a reason. Each profile shows the last 30 days.
- **Inventory** (Operations → Inventory): stock items by category and location. Members record what they used (never below zero, even two at once); stock managers add stock and record counts with a reason. One alert (bell and the Discord inventory channel) when an item reaches its minimum, until it's restocked. **Fleet maintenance** plans and signs off jobs per vehicle; signing off can put the vehicle back in service. Inventory needs the Fleet module on.

## Forms, automation, documents and two-factor (master plan phases 11 to 14)

- **Operations analytics** (Analytics → Operations): calls by priority and type, median time from a call to the first unit and to "On scene", busiest units, shift attendance, academy pass rates, certificates running out, stock used most. Only real records count.
- **Forms** (HR → Forms): command staff (forms.manage) build forms from short text, long text, number, date, choice and tick-box questions, and pick who sees and decides the answers. Members fill them in; reviewers approve or reject with a reason, and the member is told.
- **Automation** (Admin → Automation, automation.manage): "when this happens, if these conditions hold, do these things". Triggers: a call is created, a course is passed, a certificate expires within 14 days, stock reaches its minimum, a form is sent, a member account is made, a shift swap is approved. Actions: notify everyone with a permission, notify the member it's about, post to a Discord channel purpose, assign a course. Text uses {{placeholders}} filled with plain text. Nothing typed in a rule is ever run as code. Every run is logged.
- **My notifications** (My profile): untick kinds you don't want in your bell. Urgent ones always arrive.
- **Documents** (Operations → Documents): PDFs, pictures, Word / Excel / PowerPoint and .txt / .csv files up to 10 MB, checked by their first bytes, in folders, with versions and a "who can see it" permission. PDFs and pictures open in a sandboxed tab; other files download. Google Docs / Sheets / Drive files can be added as links (links only: nothing is copied from Google). Archive first; only a Director deletes for good.
- **Two-factor sign-in** (My profile → Password and sessions): after the password, a 6-digit code from an authenticator app, or one of ten one-time recovery codes. Settings → Security can require it for the Director and anyone with system permissions, or for everyone; members who need it and haven't set it up can only open the setup page. An admin above a member can reset it (lost phone), which signs them out everywhere. Secrets are encrypted: set `EMS_TOTP_KEY` on Render (long random text) to keep the key outside the database.

## Public PHMC website (front page at /ems)

`/ems` is now the public PHMC website. Nobody needs to sign in to see it; staff use the separate **EMS Personnel Sign In** button.

- **Pages**: Home (`/ems`), About PHMC (`/ems/about`), Our Medical Team (`/ems/team`, one page per doctor), City Operations (`/ems/city`), News & Announcements (`/ems/news`), Bulletin Board (`/ems/bulletin`), Recruitment (`/ems/join`, since `/ems/recruitment` is the staff review page), Contact (`/ems/contact`).
- **Live city status**: personnel, available, on calls, transporting, off duty, active units, and active calls only if you allow it. Each number is worked out on the server.
  - A member counts as **available** only when all of these hold: their account is active, they are on PHMC duty, their game character is linked and verified, they are connected to a game server that has sent a heartbeat within the stale timeout, their game job is an EMS job (and job duty is on, if that's required), they aren't attached to a call, and they haven't set On break or Unavailable.
  - Clocking in on the website alone never makes anyone available.
  - With no game server connected, or a quiet one, the site says **Live status paused** and gives the last verified time; nobody is shown as available.
  - Pages update through a second Socket.IO channel, `/ems/api/v1/live-public`. It needs no sign-in, carries no data (only "status changed" or "content changed"), and works with polling only. Pages also refresh on a timer.
- **Medical team**: by default every active member (of the ranks ticked in the manager) is listed, and a manager can hide anyone. Untick "List every active member" to list only approved members. Members can send a biography and specialization for approval from My profile.
- **Application test**: the apply form (`/ems/apply`) includes a test written for PHMC, with 17 questions in 4 sections: about you, your character, medical knowledge (7 multiple-choice questions scored on the server) and RP scenarios.
  - Edit it in Public website → Recruitment, as text: `# Section`, `[short*]`/`[long]`/`[yesno]`/`[choice*]` questions, `-` options and `+` for the right one. It goes live when you publish.
  - Right answers are never sent to applicants. Reviewers see every answer, right/wrong marks and the score on the application.
  - What visitors see (photo, bio, rank, department, availability, specialization, qualifications, achievements, joined, service) is chosen in the manager.
  - Usernames, EMS IDs, Discord and game identifiers, notes, discipline and patient data are never sent; the public API builds every answer field by field.
- **Newsroom**: draft → (send for approval) → publish now or at a set time → unpublish → archive → delete. Writing needs `web.news`; publishing, scheduling and unpublishing need `web.publish`.
- **Bulletin board** (`web.bulletin`): public or staff-only notices with category, priority, picture, link, pin, feature, show-from and expiry. Expired notices are archived automatically.
  - Visitors can share a notice or report it as incorrect through the contact form.
- **Contact form**: general enquiries, recruitment enquiries and corrections. Spam is held back by a CAPTCHA picture, a hidden field, a rate limit, and a limit on links. The IP is stored only as a hash and never shown. Messages arrive under Public website → Enquiries.
- **City activity feed**: only approved lines are public. Automatic lines (a unit became available, news published, an important notice, recruitment opened or closed, hospital status changed) wait for approval unless you set that kind to go public on its own.
  - Never put patient or incident details in a line.
- **Public map** (off by default): hospitals and announced locations at in-game coordinates on a plain grid, or on a map picture you have the right to use. It never shows units or incidents.
- **Public Website Manager** (Administration → Public website, `web.manage`, Director only by default):
  - Subsections: Homepage (hero, buttons, pictures, section order and switches, navigation), Appearance (accent colour, font, page metadata, social links), Medical team page, City operations (numbers shown, status wording and visibility, hospital status, activity auto-approval, map), Recruitment (open or close, positions, requirements, process, training, FAQ), About, contact and footer.
  - Edits go to a draft. **Save and preview** opens `/ems?preview=1`, which only website managers can see. **Publish** writes a settings version, which you can compare and restore in Control centre → Settings history.
- **Sign-in landing**: the Director goes to the control centre, command staff (personnel.edit + duty.view) to the command dashboard, dispatch supervisors to dispatch, and everyone else to their dashboard. Every page and API still checks permissions on the server.
- **Staff side**: a "My unit status" card on the dashboard (available, on break or unavailable; it counts only while on duty), the staff directory with current statuses, and the staff bulletin.
- **New permissions**: `web.manage` (Director), `web.news`, `web.publish` and `web.bulletin` (given once to command ranks). The module switch is "Public website"; with it off, `/ems` goes to sign-in as before.

## Recruitment pipeline, promotions, pay, certificates for citizens, the app (December 2026)

- **Sign in with Discord on the apply form** (Recruitment → settings): off, optional or required. Applicants sign in with Discord (only the `identify` scope), so the Discord name and ID on the application come from Discord and can't be typed. One open application per Discord account.
  - An optional required role (server ID, role ID, the name shown) is checked with the bot, which must be in that server.
  - **Pending until set up:** it needs `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET` on Render, and the redirect `https://hiicrow.site/ems/api/v1/apply/discord/callback` added under Developer Portal → OAuth2 → Redirects. Until then the settings say it isn't connected, and applicants type their Discord name.
- **Pass mark**: a % of the scored test questions. With "a pass moves the application to Interview" ticked, passing applicants go straight to Interview.
- **Applicant status link**: every application gets a private link (`/ems/apply/status/…`) showing its stage. In Interview the applicant books a free interview time there, or cancels up to an hour before.
- **Interview slots**: recruiters open times on the Recruitment page (several in a row). A booking goes on the calendar as an Interview and notifies the interviewer. Removing a booked slot tells the applicant.
- **Discord messages to applicants**: the bot messages them when the application is received, moves to Interview or is rejected or accepted, and when an interview is booked or cancelled. Each message, delivered or not, is listed on the application. They need `DISCORD_BOT_TOKEN`, and an applicant who shares no server with the bot or blocks DMs won't get them.
- **Public website → Discord**: channels can take "Public website: news / important and urgent notices / recruitment opened or closed / hospital status". Published news posts with its summary and a link.
- **Promotion suggestions**: each rank can have promotion rules (days in rank, duty hours in the last 28 days, certificates held). The Promotions page lists who meets them ("Ready for promotion") and who is close, with a Recommend button. Nothing is promoted by itself.
- **Pay** (`/ems/pay`, `hr.pay`): verified duty hours in a week (Monday to Sunday) × the rank's pay per hour.
  - A draft can be adjusted (with a reason). Approval needs `hr.pay.approve` (Director only by default); then comes the payout file (citizen ID, name, amount) and "mark paid". Excel export at any time.
  - Nothing pays anyone: people pay in the city from the file.
- **Medical certificates for citizens**: a public form at `/ems/medical` (linked from the City page): medical clearance, fitness, psychological evaluation, driving fitness, other.
  - Doctors (`med.requests`, given to doctor and command ranks) arrange the examination and issue the certificate on Certificate requests. The citizen follows it on a private link and gets a code anyone can check at `/ems/verify`.
- **Installable app and push notifications**: EMS Command can be installed from the browser (manifest and service worker under `/ems/`). On My profile → App and notifications, each device can turn on push. Every bell notification is then also pushed to the device.
  - The push keys are made once and kept in the database; nothing to set.
  - On iPhone, push works only after Add to Home Screen.
- **Keep-awake**: on Render the server calls its own health check every 13 minutes, so it doesn't fall asleep. Set `KEEP_AWAKE=off` to stop it. One always-on free service fits Render's 750 free hours a month.

## Render free plan: what to expect

- The backend sleeps after ~15 minutes without visitors; the first visit after that waits ~30–60 seconds while it wakes. EMS pages keep retrying quietly and the live connection reconnects by itself.
- Scheduled announcements, the daily Sheets export and the weekly Drive backup run while it is awake; anything that fell due while asleep runs within a minute or so of the next visit. Nothing is lost, only delayed.
- Live updates use long-polling (one small request about every 20 seconds per open page), which is well within the free plan.

## Settings (environment)

| Variable | Needed | What |
|---|---|---|
| `EMS_SETUP_CODE` | first run only | the code for `/ems/setup` (12+ characters). Remove it once the Director exists if you like |
| `NODE_ENV=production` | already set on Render | makes the cookie Secure |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | only for Google Sheets / Drive | the service account's whole JSON key file (or the same text base64-encoded). Set it on Render only |
| `DISCORD_BOT_TOKEN` | only for Discord | the bot's token from the Discord Developer Portal (Bot → Reset Token). Set it on Render only, never in the code or chat |
| `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` | only for Discord sign-in on the apply form | the bot application's Client ID and Client Secret (Developer Portal → OAuth2). Render only |
| `KEEP_AWAKE` | optional | `off` stops the 13-minute self-ping on Render |
| `EMS_SITE_URL` | optional | the site address used in links inside Discord answers (default `https://hiicrow.site`) |
