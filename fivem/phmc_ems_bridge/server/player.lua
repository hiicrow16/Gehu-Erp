-- Player lifecycle → EMS Command. Loaded, character logout, disconnect, job change and job-duty change are each
-- reported once, as they happen. If a report is lost (EMS Command asleep or unreachable) nothing is retried with
-- old data: the next heartbeat carries the full list of who is in the game, and EMS Command corrects itself from
-- that. A missed report can only make hours start late or stop early, never add time.
PHMC = PHMC or {}
PHMC.Reported = PHMC.Reported or {} -- [source] = citizenId last reported (to report a logout/disconnect/job loss)

local function report(event, source, extra)
    local payload = PHMC.PlayerPayload(source)
    local body = { event = event, framework = PHMC.Framework.name }
    if event == 'unloaded' or event == 'dropped' then
        local cid = PHMC.Reported[source]
        PHMC.Reported[source] = nil
        if not cid then return end
        body.player = { source = tonumber(source), citizenId = cid }
        body.reason = extra
    else
        if not payload then return end
        if not PHMC.ShouldReport(payload) then
            -- left the EMS job (in 'ems' mode): tell EMS Command once so counting stops, then stop reporting them
            if PHMC.Reported[source] == payload.citizenId then
                PHMC.Reported[source] = nil
                body.player = payload
                PHMC.Request('/player', body)
            end
            return
        end
        -- a different character on the same player number (character switch without a logout event)
        if PHMC.Reported[source] and PHMC.Reported[source] ~= payload.citizenId then
            PHMC.Request('/player', { event = 'unloaded', framework = PHMC.Framework.name, player = { source = tonumber(source), citizenId = PHMC.Reported[source] } })
        end
        PHMC.Reported[source] = payload.citizenId
        body.player = payload
    end
    PHMC.Request('/player', body, function(ok, _, data)
        if ok and event == 'loaded' and data and data.mismatch then
            PHMC.Framework.Notify(source, 'PHMC EMS: this character\'s link does not match your account. Ask command staff to check it.', 'error')
        end
    end)
end

function PHMC.RegisterLifecycle()
    local F = PHMC.Framework
    F.RegisterPlayerLoadedHandler(function(source) report('loaded', source) end)
    F.RegisterPlayerUnloadHandler(function(source) report('unloaded', source) end)
    F.RegisterPlayerDroppedHandler(function(source, reason) report('dropped', source, reason) end)
    F.RegisterJobUpdateHandler(function(source) SetTimeout(250, function() report('job', source) end) end)
    F.RegisterDutyUpdateHandler(function(source) SetTimeout(250, function() report('duty', source) end) end)
end
