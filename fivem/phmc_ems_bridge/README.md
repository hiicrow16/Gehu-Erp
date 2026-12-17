# phmc_ems_bridge

Connects a FiveM server running **QBCore** or **Qbox** to **PHMC EMS Command** (hiicrow.site/ems), so duty hours
can be based on verified time in the game. One resource for both frameworks.

> **Status: pending.** This resource has been tested only against simulated QBCore and Qbox servers (the real Lua
> files, run in Lua 5.4, with stand-ins that fire the same events as qb-core and qbx_core). It has **not** yet run
> on a real FiveM server. Treat it as pending until you have done the checks in "Testing it on your server" below,
> on each framework you use.

## What it does

- Tells EMS Command which characters on an EMS job are in the game: on character load, job change, job-duty change,
  character logout, disconnect, and in a heartbeat every 30 seconds (which also fixes anything missed, such as a
  resource restart).
- In-game commands: `/emsclockin`, `/emsclockout`, `/emsduty`, `/emsstatus`, `/emslink CODE`.
- Shows players notices from EMS Command (for example "PHMC duty ON (website)").
- Optionally sets a member's job grade when their rank changes on EMS Command (off unless switched on in **both**
  EMS Command and `config.lua`).

It never sends a player's raw licence (only a one-way fingerprint of it), never reads chat, and players can't reach
EMS Command through it: every request comes from the server, signed with the server's key.

## Requirements

- FiveM server artifacts recent enough for `fx_version 'cerulean'` and `lua54 'yes'`.
- **QBCore** (`qb-core`) **or Qbox** (`qbx_core`, with `ox_lib` for notifications). Nothing else.
- The server must be able to make HTTPS requests to `hiicrow.site` (or to the Render backend).

## Install

1. **Register the server on EMS Command.** Sign in as the Director (or anyone with *Manage FiveM servers*) →
   **Administration → FiveM servers & rules → Add a game server**. Pick a server ID such as `phmc-main`. EMS Command
   shows a **key once**, with the exact `server.cfg` line. Copy it now; it can't be shown again (make a new one if
   it's lost).
2. **Copy this folder** into your server's `resources` folder (for example `resources/[phmc]/phmc_ems_bridge`).
3. **server.cfg**, after your framework:

   ```cfg
   # QBCore
   ensure qb-core
   # or Qbox
   # ensure ox_lib
   # ensure qbx_core

   set phmc_ems_secret "the key EMS Command showed you"
   ensure phmc_ems_bridge
   ```

   Use `set`, **never `setr`**: `setr` sends the value to every player's game. Don't put the key in `config.lua`,
   in a repository or in chat.
4. **config.lua**: set `Config.ServerId` to the server ID from step 1. Check `Config.EmsJobs` (default
   `ambulance`). `Config.Framework = 'auto'` picks Qbox if `qbx_core` is running, otherwise QBCore; set `'qbcore'` or
   `'qbox'` to force one.
5. Start or restart the server. The console prints `[phmc_ems_bridge] 1.0.0 using qbox, server "phmc-main"` (or `qbcore`)
   and `connected to EMS Command (… EMS characters reported)`. On EMS Command the server changes from **Pending: never connected** to **Reporting**.

If it can't start, the console says why: no framework found, the key missing (`set phmc_ems_secret` not in
server.cfg), or an address that isn't https.

## QBCore notes

- Uses `exports['qb-core']:GetCoreObject()`, `QBCore.Functions.GetPlayer`, the events
  `QBCore:Server:PlayerLoaded`, `QBCore:Server:OnPlayerUnload`, `QBCore:Server:OnJobUpdate`, `QBCore:Server:SetDuty`,
  and the native `playerDropped`. Notices use `QBCore:Notify`.
- In QBCore, `OnPlayerUnload` also fires when a player disconnects; the bridge waits a second and treats it as a
  logout only if the player is still connected.
- Grade sync uses `Player.Functions.SetJob(job, grade)` and only for grades that exist in `QBCore.Shared.Jobs`.

## Qbox notes

- Uses the `qbx_core` exports (`GetPlayer`, `GetPlayerByCitizenId`, `GetQBPlayers`, `SetJob`, `Notify`), the events
  `QBCore:Server:PlayerLoaded`, `QBCore:Server:OnPlayerUnload`, `QBCore:Server:OnJobUpdate`,
  `qbx_core:server:onGroupUpdate`, `QBCore:Server:SetDuty`, and the native `playerDropped`.
- Qbox also provides `qb-core`, so the bridge checks for `qbx_core` first.
- Grade sync uses `exports.qbx_core:SetJob`; Qbox refuses grades that don't exist and the refusal is shown on EMS
  Command.

## Linking characters

A character's time counts only once it is linked to a PHMC member and verified. Two ways:

- **Link code (recommended):** on EMS Command open the member's profile → *Game characters* → **Make a link code**.
  In the game, on that character, the member types `/emslink CODE`. It works once and expires in 30 minutes.
- **Pick from the game:** while the character is online on an EMS job, command staff can pick it on the profile.

One character can be linked to one member only. Unlinking needs a reason and is kept in the history.

## When hours count

On EMS Command → *FiveM servers & rules*:

- **Require FiveM connection** off (the starting state): PHMC duty counts the same way it always has.
- **Require FiveM connection** on: hours count only while **all** of these are true: PHMC duty on (from the website,
  Discord or `/emsclockin`), connected to a reporting server, account active, character linked and verified, on an
  EMS job, and (MODE A) the framework's job duty on. MODE B drops the job-duty condition.

Being signed in to the website, online in Discord, or connected to the game alone never counts. When the server
stops sending heartbeats for the stale timeout (90 s by default), counting stops at the last moment the player was
seen: no time is invented.

## Testing it on your server

Do this once on each framework you use, then tell EMS Command staff it's confirmed:

1. `/emsstatus` in the server console: says EMS Command is reachable.
2. Make a link code for a test member, `/emslink CODE` in the game: "Linked".
3. Go on duty in the framework, then `/emsclockin`: the FiveM monitor shows the member **counting**.
4. Toggle the framework's job duty off: counting stops (MODE A). On again: it resumes.
5. Change job away from ambulance and back; log out the character and back in; disconnect and reconnect: counting
   stops and resumes each time.
6. `restart phmc_ems_bridge` while the member is in the game: they stay counting with one open session.
7. Stop the resource for two minutes: EMS Command marks the server **Not reporting** and command staff get a
   notification.

## Files

| File | What |
|---|---|
| `config.lua` | the settings you change |
| `shared/framework.lua` | the adapter interface both frameworks implement |
| `frameworks/qbcore.lua`, `frameworks/qbox.lua` | the two adapters |
| `server/framework_loader.lua` | picks the adapter |
| `server/crypto.lua` | SHA-256 / HMAC for signing (pure Lua) |
| `server/api.lua` | signed requests to EMS Command |
| `server/player.lua`, `server/identity.lua` | player lifecycle and what is reported |
| `server/duty.lua`, `server/commands.lua` | in-game commands |
| `server/heartbeat.lua`, `server/recovery.lua` | heartbeat, messages from EMS Command, restart recovery |
| `client/main.lua` | chat suggestions only |
