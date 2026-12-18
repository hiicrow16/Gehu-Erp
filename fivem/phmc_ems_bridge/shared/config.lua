-- Defaults for anything missing from config.lua, and the resource version reported to EMS Command.
Config = Config or {}
PHMC = PHMC or {}
PHMC.Version = '1.1.0'

local defaults = {
    Framework = 'auto', ApiUrl = 'https://hiicrow.site/ems/api/v1/bridge', ServerId = 'phmc-main', ServerName = 'PHMC RP',
    SecretConvar = 'phmc_ems_secret', HeartbeatInterval = 30, StaleTimeout = 90, EmsJobs = { 'ambulance' }, ReportPlayers = 'ems',
    AllowGradeSync = false, GradeSyncJobs = { 'ambulance' }, Debug = false,
    Commands = { clockIn = 'emsclockin', clockOut = 'emsclockout', duty = 'emsduty', status = 'emsstatus', link = 'emslink' },
}
for k, v in pairs(defaults) do
    if Config[k] == nil then Config[k] = v end
end
for k, v in pairs(defaults.Commands) do
    if Config.Commands[k] == nil then Config.Commands[k] = v end
end
