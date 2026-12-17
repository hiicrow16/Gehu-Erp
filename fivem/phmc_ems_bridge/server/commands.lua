-- In-game commands. They are registered on the server, so the player's game only sends the command text; the
-- identity, job and duty data come from the framework here.
PHMC = PHMC or {}

function PHMC.RegisterCommands()
    local C = Config.Commands
    RegisterCommand(C.clockIn, function(source) if source > 0 then PHMC.DutyAsk(source, 'on') end end, false)
    RegisterCommand(C.clockOut, function(source) if source > 0 then PHMC.DutyAsk(source, 'off') end end, false)
    RegisterCommand(C.duty, function(source) if source > 0 then PHMC.DutyAsk(source, 'status') end end, false)
    RegisterCommand(C.status, function(source)
        local hb = PHMC.LastHeartbeat
        local line = ('PHMC EMS bridge %s · %s · EMS Command %s'):format(PHMC.Version, PHMC.Framework.name,
            hb.ok and ('reachable (' .. (os.time() - hb.at) .. ' s ago)') or ('NOT reachable: ' .. hb.message))
        if source > 0 then
            PHMC.Framework.Notify(source, line, hb.ok and 'primary' or 'error')
            PHMC.DutyAsk(source, 'status')
        else print(line) end
    end, false)
    RegisterCommand(C.link, function(source, args)
        if source <= 0 then return end
        local code = tostring(args[1] or ''):upper():gsub('[^A-Z0-9]', '')
        if #code ~= 8 then return PHMC.Framework.Notify(source, 'Usage: /' .. C.link .. ' CODE (the 8-character code command staff gave you)', 'error') end
        PHMC.LinkAsk(source, code)
    end, false)
end
