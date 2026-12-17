-- Every Config.HeartbeatInterval seconds: "this server is alive, and these are the EMS characters in the game".
-- EMS Command answers with its current rules and any queued work (a notification for a member, or an approved
-- job-grade change), which is carried out here and reported back.
PHMC = PHMC or {}
local started = os.time()
PHMC.LastHeartbeat = { ok = false, at = 0, status = 0, message = 'not sent yet' }

local function allowedGradeJob(job)
    for _, j in ipairs(Config.GradeSyncJobs or {}) do if j == job then return true end end
    return false
end

local function runCommands(list)
    if type(list) ~= 'table' or #list == 0 then return end
    local results = {}
    for _, c in ipairs(list) do
        local player = PHMC.Framework.GetPlayerByCitizenId(c.citizenId)
        local src = player and PHMC.Framework.GetPlayerData(player).source or nil
        local ok, result = false, 'character not in the game'
        if src then
            if c.type == 'notify' then
                PHMC.Framework.Notify(src, 'PHMC EMS: ' .. tostring(c.data and c.data.text or ''), c.data and c.data.kind or 'primary')
                ok, result = true, 'shown'
            elseif c.type == 'setGrade' then
                local job, grade = c.data and c.data.job, c.data and tonumber(c.data.grade)
                if not Config.AllowGradeSync then result = 'grade sync is off in config.lua on the game server'
                elseif not allowedGradeJob(job) then result = 'job ' .. tostring(job) .. ' is not in Config.GradeSyncJobs'
                elseif not grade then result = 'no grade'
                else ok, result = PHMC.Framework.SetJobGrade(src, job, grade) end
            else result = 'unknown command' end
        end
        results[#results + 1] = { id = c.id, ok = ok, result = result }
    end
    PHMC.Request('/commands/ack', { results = results })
end

function PHMC.SendHeartbeat(cb)
    local fw = PHMC.Framework
    PHMC.Request('/heartbeat', {
        serverName = Config.ServerName,
        framework = fw.name,
        resourceVersion = PHMC.Version,
        playerCount = #GetPlayers(),
        health = { uptime = os.time() - started, maxPlayers = GetConvarInt('sv_maxclients', 48), frameworkState = GetResourceState(fw.resource) },
        players = PHMC.AllPayloads(),
    }, function(ok, status, data)
        PHMC.LastHeartbeat = { ok = ok, at = os.time(), status = status, message = ok and 'ok' or tostring(data and data.message or 'no answer') }
        if ok and data then
            if data.config then
                if type(data.config.emsJobs) == 'table' and #data.config.emsJobs > 0 then PHMC.EmsJobs = data.config.emsJobs end
                local hb = tonumber(data.config.heartbeatInterval)
                if hb and hb >= 10 and hb <= 300 then PHMC.HeartbeatInterval = hb end
            end
            -- remember who EMS Command now knows about
            for _, p in ipairs(PHMC.AllPayloads()) do PHMC.Reported[p.source] = p.citizenId end
            runCommands(data.commands)
            if data.recovered then print('[phmc_ems_bridge] EMS Command is receiving heartbeats again.') end
        elseif status == 401 or status == 409 then
            print('[phmc_ems_bridge] EMS Command refused the heartbeat: ' .. tostring(data and data.message) .. ' (check Config.ServerId, the server key and the server clock)')
        end
        if cb then cb(ok) end
    end)
end

function PHMC.StartHeartbeat()
    PHMC.HeartbeatInterval = Config.HeartbeatInterval
    CreateThread(function()
        while true do
            PHMC.SendHeartbeat()
            Wait(math.max(10, PHMC.HeartbeatInterval or 30) * 1000)
        end
    end)
end
