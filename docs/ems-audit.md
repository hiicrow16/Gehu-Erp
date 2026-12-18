# EMS Command: Phase 0 audit (2026-12-18)

This is the audit the master prompt asks for before any large change. Labels: **Not started · In progress ·
Implemented · Tested · Production verified · Blocked.** "Tested" means automated tests on the throwaway database
`gehu_tod_test`. "Production verified" needs the real environment.

## A. Architecture

- **Frontend:** `Frontend/ems/*.js`, vanilla JS (no build step), served by Netlify at `hiicrow.site/ems`.
  - `core.js` holds the router and the UI kit. Each module file registers its own pages and nav items.
- **Backend:** Node/Express on Render (free plan).
  - EMS lives entirely under `/api/ems/v1` (`routes/ems/*`), plus `/api/ems/v1/bridge` for signed FiveM requests.
  - Live updates use socket.io long-polling (`lib/ems/live.js`).
  - Two background services: the duty engine (`lib/ems/dutyEngine.js`) and the Discord gateway bot (`lib/ems/discordBot.js`).
- **Database:** MongoDB. EMS collections are all `ems*` (36 models), separate from the college collections.
- **FiveM:** `fivem/phmc_ems_bridge`. It has separate QBCore and Qbox adapters under `frameworks/`.
  - HMAC-signed requests, with a nonce to stop replays.
  - Each heartbeat pulls its settings from the website: jobs, heartbeat interval, stale timeout and duty mode.
- **Discord:** the REST API plus a gateway connection inside the backend. The bot token exists only as an environment variable.
- **Google:** a service account. Its key exists only as an environment variable.

## B. Existing features (all Implemented + Tested locally; core flows live on hiicrow.site)

| Area | What exists |
|---|---|
| Accounts | First-run setup, sign-in, lockout, sessions, password reset/welcome links, login history |
| Ranks & permissions | 15 ranks (DB, reorderable, renamable), ~70 permission keys, custom roles, per-member grants/denies, Director grant/revoke |
| Personnel | Roster, profiles, statuses, call signs, departments, positions (slots), CSV + Excel export, sheet view, .xlsx/.csv import |
| Duty | Clock in/out from web, Discord and game; corrections with history; void; force-out; weekly minimums; reports; FiveM-verified hours mode |
| Shifts & calendar | Shifts with join/leave, events with RSVP and attendance |
| HR | Recruitment (public form, statuses, notes), leave, promotions (with checks), discipline (strikes, appeals) |
| SOP | .docx import, editor, versions, publish, acknowledgements, search, wording check |
| Training | FTP checklist, written/practical exams, FTO evaluations, sign-off rules, FTP sheet import |
| Records | 7 report forms with PDF, addenda, review; fleet & equipment register; analytics |
| Comms | Announcements (targeted by rank/department, read tracking), notifications, emergency banner |
| Discord | Several servers, channels by purpose, rank→role sync both ways, channel access by rank, slash commands |
| FiveM | Servers with rotating keys, identity links, heartbeats, duty segments, monitor, sync log with approvals, grade sync |
| Google | Sheets export (4 tabs), Drive backup |
| Admin | Settings (identity, colours, timezone, ID prefix, security, duty), logos, audit log, JSON backup |

FiveM / QBCore / Qbox status: **Implemented + Tested** against simulated frameworks only. They are **not production
verified** until you run them on your real server.

## C. Database

- All 36 collections are `ems*`.
- Settings are one document, `emsSettings/main`, with typed sub-objects: hospital, branding, security, discord, fivem, google, recruitment, training and duty.
  - It also has `extra`, a free-form slot for later modules.
- The audit log can't be changed: the model blocks updates and deletes.
- Duty history is never deleted. Voided sessions stay, marked void.

## D. Admin panel today

The Admin group in the nav has these pages: Ranks, Roles and permissions, Audit log, Security, Settings, Discord, Google, Backup, FiveM servers & rules, and Sync log.
Each page is permission-gated on both the server and the page.

**Missing:**
- one "control centre" overview
- a module on/off switch
- settings history with restore

## E. Discord

The Admin Panel already manages:
- servers, channels and what each channel receives
- rank roles, admin roles
- rank sync in both directions, with optional approval
- the slash-command switch and the connection check

Only the token is code-level, and that is on purpose.

**Gaps:**
- Recruitment, dispatch and admin-log channel purposes are not separate kinds yet.
- Command permissions are fixed per command.

## F. FiveM

Managed in the Admin Panel: game servers and keys, required jobs, job-duty mode, heartbeat, stale timeout, allowed clock sources, grade map and sync on/off.
The resource reads these from the website on each heartbeat, so most changes apply without a restart.

`config.lua` keeps four things:
- the API URL and server id
- the secret convar name
- which commands exist

Changing those needs a resource restart, which is correct for secrets.

There is no dispatch or MDT yet.

## G. Authentication and permissions

- EMS uses its own cookie (`phmc_ems_sid`), CSRF header, password hashing (bcrypt), lockouts and sessions.
- Permissions are checked on the server (`A.can`, `A.has`), never taken from the client.
- The Director account can't be locked out: there's always at least one Director, and grants need `sys.admins`.

## H. College separation

- EMS uses separate routes, models, cookie, sessions, permissions and audit log.
- No EMS file imports the college User/Admin models, and the college admin gets no EMS access.
- **Passes.**

## I. Hardcoded configuration (what should move to the Admin Panel)

| Where | Value | Should be admin-editable? |
|---|---|---|
| `routes/ems/hr.js` | `APPEAL_DAYS = 14`, strike guide text (1/2/3), promotion scorecard criteria | **Yes**: Phase 1 |
| `models/ems/hr.js` | discipline kinds, event kinds, leave/promotion statuses | Kinds yes (Phase 3); workflow statuses stay code (logic depends on them) |
| `models/ems/core.js` | employment statuses | Labels could be, but sign-in rules depend on them; keep in code |
| `lib/ems/forms.js` | the 7 report forms | Yes, needs the form builder (Phase 12) |
| `models/ems/records.js` | asset kinds and statuses | Categories yes (Phase 10) |
| `routes/ems/org.js` | specialisation list (FTP, Food Safety, … CID) | **Yes**: Phase 1 |
| `lib/ems/discordBot.js` | slash command list | Per-command on/off: Phase 4 |
| `lib/ems/permissions.js` | permission catalogue, starting ranks | Catalogue stays code (each key guards code); ranks already in DB |
| `fivem/.../config.lua` | API URL, server id, secret convar | Stay code-level (secrets / bootstrapping) |
| env vars | Discord token, Google key, session secret | Stay env (never in DB or browser) |

**Module on/off:** none existed before Phase 1.

## J. Gap analysis vs. the master prompt

| Prompt item | Status |
|---|---|
| Dynamic config engine with versions, history, restore | Phase 1: **Implemented + Tested** (this change) |
| Module manager | Phase 1: **Implemented + Tested** (this change) |
| Org chart, sub-departments | Phase 3: **Tested** (sub-departments with loop check, supervisors, org chart page) |
| Temporary / expiring permissions, approval for self-grants | Phase 3: **Tested** (1 hour to 30 days, never to yourself, only permissions you hold, audited, end by themselves) |
| Configurable profile fields | Phase 3: **Tested** (Control centre → Profile fields; staff-only and self-edit options); awards, commendations and performance reviews also added |
| Dispatch + MDT | Phase 6: **Tested** locally (website board, units, timeline, live refresh; game calls through the signed bridge and the bridge Lua 1.1.0 in the Lua test harness). **Not production verified** on a real QBCore or Qbox server |
| Patient records (beyond the 7 report forms) | Phase 7: **Tested** (records, flags, encounters linked to reports and calls, every opening audited) |
| Academy courses / question banks / certifications with expiry | Phase 8: **Tested** (server-marked exams, shuffled choices, time limit, attempt limit, retake wait, certificates with a public check page and PDF, expiry reminders) |
| Shift swaps, attendance alerts | Phase 9: **Tested** (shift types, swaps with approval, attendance worked out from duty sessions, audited corrections) |
| Inventory with stock thresholds | Phase 10: **Tested** (categories, atomic stock use, one low-stock alert until restocked, counts, usage report, fleet maintenance jobs) |
| Form builder, workflow automation | Not started |
| Google two-way sync with field mapping | Not started (one-way export exists) |
| Document manager | Not started (SOP manager exists) |
| Two-factor sign-in | Not started |
| System health page | Partial (health endpoint, FiveM monitor, Discord check) |

## K. Security and compatibility

- **Free Render plan:** the server sleeps when nobody uses it. FiveM heartbeats keep it awake while the game server runs.
  - Background jobs pause while it sleeps. Anything "scheduled" must tolerate that.
- **Socket.io long-polling works on Render.** The browser falls back cleanly.
- **Rate limits** exist on sign-in and the bridge.
- **The audit log can't be changed.**
- **Backups:** a Director-only JSON download, plus a weekly Drive backup when Google is on.
- **Risk:** one big `emsSettings` document. Concurrent edits to different keys are safe because the code uses `$set` per key.

## L. Migration plan

Each phase adds code. No existing collection is renamed or rewritten.
- New settings get defaults equal to today's hardcoded values, so behaviour doesn't change until an admin edits them.
- New collections are additive.

## M. Backup and rollback

- **Before each deploy:** Admin → Backup → Download (JSON of every EMS collection).
- **Code rollback:** `git revert <commit>` and push. Render and Netlify redeploy the previous code, and the data stays.
- **Settings rollback:** from Phase 1, Admin → Control centre → Settings history → Restore. It restores only the keys of that change, and only if nobody changed them since.

## N. Phase 1 (this change)

1. **Settings history.** Every settings change from any admin page is recorded as a numbered version in `emsConfigVersions`:
   - keys, before/after values, who made it, an optional reason, and when
   - a comparison view
   - a restore that refuses to overwrite a key changed later
   - secrets never stored
2. **Module manager.** Switches for Recruitment, Training, Calendar, Reports, Fleet & equipment, Analytics, Discord, FiveM and Google.
   - Off hides the module's pages and refuses its API, with a clear message.
   - Data is kept.
   - Each module shows its dependencies and integration status. Integrations can't be switched on until their credentials exist.
3. **Control centre overview** at `/ems/admin`: modules, integration health, recent config changes.
4. **HR rules editable:** appeal window, strike guide text, promotion scorecard, specialisation list.

Status: **Tested** (`emsctl` 53/53 API checks, `emsui9` 19/19 page checks in Chrome, all earlier suites re-run).
Production verified once you try it on hiicrow.site. Later phases follow the prompt's order and are not started.

## O. Phases 3 to 6 (18 Dec 2026)

| Phase | What | Status |
|---|---|---|
| 3 | Org chart, sub-departments, supervisors, profile fields, awards, reviews, temporary access | Tested (emsp3 38, emsui10) |
| 4–5 | Discord channel purposes for dispatch, academy, inventory, automation and an admin log; single slash commands on/off | Tested against the Discord stand-in (emsbot 67). Not production verified on real Discord |
| 6 | Dispatch: calls, units, statuses, notes, close/cancel/reopen, settings, game calls and /emsattach, /emsunit | Tested (emsdisp 46, emsui10). FiveM part **not production verified** |

New permissions reach existing ranks once, by the starting defaults (`lib/ems/permRollout.js`): members get dispatch.view; Paramedic, Doctor and above get dispatch.create; command ranks get dispatch.manage, hr.awards, hr.reviews. After that the Director's edits stand.
| 7 | Patient records and certificates with a public check page | Tested (emsp710, emsui11) |
| 8 | Academy | Tested (emsp710, emsui11) |
| 9 | Shift types, swaps, attendance | Tested (emsp710, emsui11) |
| 10 | Inventory and fleet maintenance | Tested (emsp710, emsui11) |

| 11 | Operations analytics (dispatch response times, units, attendance, academy pass rates, certificates, stock use) | Tested (emsp1114, emsui12) |
| 12 | Form builder with approval, automation rules (fixed triggers and actions only), personal notification muting | Tested (emsp1114, emsui12) |
| 13 | Document manager (uploads checked by content, versions, view permissions, Google links) | Tested (emsp1114, emsui12). Google files are **links only**: nothing is synced from Google Drive. |
| 14 | Two-factor sign-in (authenticator app codes, recovery codes, required for admins or everyone, admin reset) | Tested (emsp1114, emsui12). Set `EMS_TOTP_KEY` on Render (any long random text) to keep the encryption key outside the database; until then a random key is kept in the `emsKeys` collection, which backups leave out. |

| Public website | Public PHMC site at /ems, live availability with verification and staleness, medical team with approval and field visibility, newsroom, bulletin, activity feed, enquiries, Website Manager with draft, preview, publish and history, role-based sign-in landing | Tested (emsweb, emsui13). Live availability stays **paused** until a real QBCore or Qbox server sends heartbeats; the logic was tested with game-connection records written straight into the test database. |

None of phases 3 to 14 is **production verified** until it has been used on the live site; FiveM dispatch also needs a real QBCore or Qbox server.
