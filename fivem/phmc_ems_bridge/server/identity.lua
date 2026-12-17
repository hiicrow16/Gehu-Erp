-- What EMS Command learns about a player. Everything comes from the framework on this server (never from the
-- player's game). The Rockstar licence is hashed here, so the licence itself never leaves the server.
PHMC = PHMC or {}

local function isEmsJob(job)
    for _, j in ipairs(PHMC.EmsJobs or Config.EmsJobs) do if j == job then return true end end
    return false
end
PHMC.IsEmsJob = isEmsJob

-- the payload for one player, or nil if no character is loaded
function PHMC.PlayerPayload(source)
    local F = PHMC.Framework
    if not F or not F.IsPlayerLoaded(source) then return nil end
    local grade, gradeName = F.GetJobGrade(source)
    local license = F.GetLicense(source)
    return {
        source = tonumber(source),
        citizenId = F.GetCitizenId(source),
        licenseHash = license and PHMC.Sha256Hex('phmc-license:' .. license) or nil,
        name = F.GetCharName(source),
        job = F.GetJob(source) or '',
        grade = grade,
        gradeName = gradeName,
        jobDuty = F.GetJobDuty(source),
    }
end

-- should this player be reported at all? ('ems' mode: only characters on an EMS job)
function PHMC.ShouldReport(payload)
    if not payload then return false end
    if Config.ReportPlayers == 'all' then return true end
    return isEmsJob(payload.job)
end

-- every loaded player we report, for heartbeats and start-up reconciliation
function PHMC.AllPayloads()
    local list = {}
    for src in pairs(PHMC.Framework.GetAllPlayers()) do
        local p = PHMC.PlayerPayload(src)
        if PHMC.ShouldReport(p) then list[#list + 1] = p end
    end
    return list
end
