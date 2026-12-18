Config = Config or {}

-- 'auto' (Qbox if qbx_core is running, otherwise QBCore), 'qbcore' or 'qbox'
Config.Framework = 'auto'

-- EMS Command's bridge address. Either works:
--   https://hiicrow.site/ems/api/v1/bridge                 (through the website)
--   https://gehu-erp-backend.onrender.com/api/ems/v1/bridge (straight to the backend; one hop fewer)
Config.ApiUrl = 'https://hiicrow.site/ems/api/v1/bridge'

-- The server ID you registered on EMS Command (Administration → FiveM → Game servers).
Config.ServerId = 'phmc-main'
Config.ServerName = 'PHMC RP'

-- The server key is NOT kept in this file. Put it in server.cfg with `set` (never `setr`, which would send it
-- to every player's game):
--     set phmc_ems_secret "the key EMS Command showed you"
Config.SecretConvar = 'phmc_ems_secret'

-- Seconds between heartbeats. EMS Command can ask for a different value; its answer wins.
Config.HeartbeatInterval = 30
-- Shown on EMS Command only. EMS Command itself pauses duty hours when heartbeats stop for this long.
Config.StaleTimeout = 90

-- Your ambulance job name(s). EMS Command has the authoritative list; this one is used until it answers.
Config.EmsJobs = { 'ambulance' }

-- Which players are reported to EMS Command:
--   'ems' = only characters on an EMS job (recommended: nobody else's character is shared)
--   'all' = every loaded character (lets command staff link characters that are on another job)
Config.ReportPlayers = 'ems'

-- In-game commands
Config.Commands = {
    clockIn = 'emsclockin',
    clockOut = 'emsclockout',
    duty = 'emsduty',
    status = 'emsstatus',
    link = 'emslink',
    attach = 'emsattach', -- take a dispatch call: /emsattach 12
    unit = 'emsunit',     -- your unit status on that call: /emsunit onscene
}

-- PHMC rank → framework job grade. Even when the Director switches it on in EMS Command, this server only applies
-- grade changes if this is true, and only for these jobs. Off by default.
Config.AllowGradeSync = false
Config.GradeSyncJobs = { 'ambulance' }

Config.Debug = false
