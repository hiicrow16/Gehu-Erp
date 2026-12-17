# EMS Command: FiveM, Discord and the website together

How PHMC EMS Command, the Discord bot and the FiveM server (QBCore or Qbox) share duty, ranks and identity. The
game-side install guide is [`fivem/phmc_ems_bridge/README.md`](../fivem/phmc_ems_bridge/README.md).

## Status

| Part | State |
|---|---|
| Website pages, duty engine, bridge API | built and tested locally (throwaway database) |
| FiveM resource, QBCore | **Pending**: tested only against a simulated QBCore server |
| FiveM resource, Qbox | **Pending**: tested only against a simulated Qbox server |
| Discord bot (slash commands, rank roles from Discord) | **Pending**: tested only against a stand-in Discord; posting an announcement was also checked on the real Discord server from the local dev server |
| Google Sheets two-way sync | **Not built.** The Sheets export is one-way (website → Sheets) and now uses the same hours as everything else |

"Tested against a simulated server" means the real Lua files ran in Lua 5.4 with stand-ins that fire the same
events, with the same arguments, as qb-core and qbx_core (checked against their source code). It is not proof that
it works on your server's versions; see the README's "Testing it on your server".

## The pieces

```
FiveM server (QBCore / Qbox)            EMS Command backend (Render)               Discord
  phmc_ems_bridge  ── signed HTTPS ──▶  /api/ems/v1/bridge/*  ◀── REST ──▶  bot (REST + gateway,
  (player events, heartbeat,            duty engine, sync log,                 runs inside the backend)
   in-game commands)                    website pages  ◀──── browser (members, command staff)
```

- **The website is the source of truth** for members, ranks, PHMC duty and hours. Discord and the game report to it
  and are told by it.
- The bridge endpoint (`/api/ems/v1/bridge`, also reachable as `https://hiicrow.site/ems/api/v1/bridge`) accepts only
  requests signed by a registered game server. It has nothing to do with website sessions or the college portal.
- The bot runs inside the backend process: no extra hosting. On Render's free plan the backend sleeps after ~15
  quiet minutes; the FiveM heartbeat (every 30 s) keeps it awake while the game server is up.

## Identity

Three identities are linked to one PHMC member:

| Identity | Where it's set | Proof |
|---|---|---|
| EMS Command account | created by command staff | password sign-in |
| Discord account | Discord ID on the member's profile | set by command staff |
| Game character (`citizenid`) | profile → Game characters | a one-time link code typed in the game (`/emslink`), or picked by command staff from characters online |

The game server sends a character's `citizenid`, name, job, grade and job duty, plus a **fingerprint** of the
player's licence (`sha256("phmc-license:" + license)`), never the licence itself. If the same `citizenid` later
arrives with a different licence fingerprint, it isn't treated as that member.

## When hours count

The duty engine (`Backend/lib/ems/dutyEngine.js`) decides. With **Require FiveM connection** on, an eligible
duty segment is open only while **all** of these hold:

1. PHMC duty is on (clocked in on the website, with `/clockin` in Discord, or `/emsclockin` in the game);
2. connected to a game server that is reporting (heartbeat within the stale timeout, 90 s by default);
3. the account is Active;
4. the character is linked and verified;
5. the character is on an EMS job (`ambulance` by default);
6. MODE A only: the framework's job duty is on.

Never on their own: being signed in to the website, being online in Discord, or being connected to the game.

Every change re-evaluates the member at once and opens or closes a segment at that moment. A segment closed
because the server went quiet ends at the last time the player was seen, not when the silence was noticed. Times are
stored in UTC and shown in the hospital's timezone (Asia/Kolkata).

**Switching over.** With *Require FiveM connection* off (the starting state) hours come from PHMC duty, as before.
When the Director switches it on, the time is recorded; from then on only segments count. Duty from before keeps
counting up to that moment and is labelled "website (before FiveM)". Switching it on is refused until a game server
is reporting.

Everything that shows hours (My duty, the dashboard, reports, promotion checks, analytics, the Sheets export, the
Discord commands) uses the same calculation (`E.intervals`).

## The bridge protocol

Every request: `POST <ApiUrl>/<endpoint>` with JSON and these headers:

| Header | Value |
|---|---|
| `X-PHMC-Server` | the server ID |
| `X-PHMC-Time` | Unix seconds; refused if more than 60 s off |
| `X-PHMC-Nonce` | random, single use (kept 10 minutes; a repeat is refused with 409) |
| `X-PHMC-Signature` | hex HMAC-SHA256 of `time \n nonce \n POST \n /endpoint \n body`, keyed with the hex SHA-256 of the server key |

EMS Command keeps only the SHA-256 of the key. Endpoints: `/heartbeat` (players, health; answers with settings and
queued messages), `/player` (loaded, job, duty, seen, unloaded, dropped), `/duty` (on, off, status from in-game
commands), `/link` (a link code), `/commands/ack` (results of notifications and grade changes). Each server is
limited to 240 requests a minute. Switching off "Accept reports from game servers" refuses them all (503).

## Discord

The bot is one Discord application with one token (`DISCORD_BOT_TOKEN` on Render):

- **REST** (always, once Discord is on): posts to each channel by kind (announcements, duty, promotions, leave, SOP,
  training, events...), giving and removing rank roles in every server when a rank changes on the website, creating
  missing rank roles, and setting who can see channels whose access the bot manages. Several servers: see
  [ems.md](ems.md) → Discord.
- **Gateway** (when *Bot connection* is on): slash commands and noticing rank roles changed in Discord, in every
  server that is set up and switched on (each server can turn its slash commands off). A rank change accepted in one
  server is copied to the other servers.

Slash commands, all answered privately: `/clockin /clockout /duty /myhours /roster /staff /announcements /sop
/training /leave /emsstatus /dutyreport`. They work for members whose Discord ID is on their profile.

**A rank role changed by hand in Discord** (only with *Accept rank changes made in Discord* on):

1. The bot reads Discord's audit log to find who did it.
2. The bot itself → ignored (its own change). A role the bot just added coming back → ignored (no loops).
3. A linked PHMC member allowed to make that change on the website (and holding one of the listed Discord admin roles,
   if any are listed) → applied on the website, the old rank role removed in Discord.
4. A linked member not allowed → refused, the roles put back.
5. Someone not linked, or the audit log not readable → **held for approval** on *Sync log & approvals*; approving
   applies it, rejecting puts the roles back.
6. More than one rank role added at once → ignored; fix it in Discord.

What the bot needs: the **Server Members Intent** (Developer Portal → Bot), scopes `bot` and
`applications.commands`, permissions View Channels, Send Messages, Embed Links, **Manage Roles**, **View Audit Log**,
and its own role dragged **above** every rank role. Without the Members Intent the bot falls back to slash commands
only and says so on the Discord page.

## Rank → job grade (optional)

Off by default. When a rank changes, EMS Command can ask the game to set the matching job grade
(*FiveM servers & rules → Rank → in-game job grade*). It happens only if the Director switches it on **and** the
game server's `config.lua` has `Config.AllowGradeSync = true` for that job. The framework refuses grades that don't
exist; the refusal shows under *Recent messages to the game*.

## Pages and permissions

| Page | Permission |
|---|---|
| Duty → FiveM monitor (`/ems/admin/fivem`) | `fivem.monitor` |
| Administration → FiveM servers & rules (`/ems/admin/fivem/setup`) | `int.fivem` |
| Administration → Sync log & approvals (`/ems/admin/sync`) | view: `int.synclogs`, `sync.approve` or `fivem.monitor`; decide: `sync.approve` |
| Member profile → Game characters | view: `fivem.link` or `fivem.monitor`; link codes, picking, unlinking: `fivem.link` (members below your rank) |
| Dashboard / My duty status line | everyone (their own) |

In a **new** installation the four command ranks get `fivem.monitor`, `fivem.link` and `sync.approve`;
`int.fivem`, like the other integrations, is the Director's unless given out. An existing installation keeps its
ranks as they are: the Director has everything and gives these to other ranks on the Ranks page.

## Data

New collections, all `ems…`: `emsFiveMServers`, `emsPlayerIdentityLinks`, `emsLinkCodes` (expire),
`emsFiveMConnections`, `emsDutySegments`, `emsHeartbeats` (3 days), `emsBridgeNonces` (10 minutes),
`emsBridgeCommands` (7 days), `emsSyncEvents`. Duty sessions gained `via` (web, discord, game, added). Nothing in the
college portal's collections changes.

## Tests

Local runs against a throwaway database (`gehu_tod_test`), recorded in `docs/TEST-REPORT.md`:

- `fivemapi` (120): the real Lua resource on simulated QBCore and Qbox: framework detection, signing (unsigned, wrong
  key, unknown server, old time, replay, changed body, wrong endpoint), link codes, the conditions, MODE A/B,
  disconnect and reconnect, character logout and switch, job change, in-game commands, the monitor, missed
  heartbeats (closed at last seen), resource restart, grade sync, unlinking, require FiveM.
- `emsbot` (61): the bot against a stand-in Discord gateway: connecting, intents, command registration, every slash
  command, rank changes from Discord (off, authorised, echo, unauthorised, bot's own, unknown → approve, no audit →
  reject, two roles, admin roles), website → Discord and its echo, Members Intent off.
- `emsui8` (36): the pages in Chrome on desktop and phone with the real Lua resource running.
- `luacrypto` (250): the Lua SHA-256 / HMAC against Node's.
