-- PHMC duty from inside the game. The game server sends the player's verified identity; EMS Command's duty engine
-- decides everything (whether they're linked, whether hours count). Nothing is calculated here.
PHMC = PHMC or {}

local busy = {}
local function ask(source, action)
    if busy[source] then return end
    local payload = PHMC.PlayerPayload(source)
    if not payload then return PHMC.Framework.Notify(source, 'Load a character first.', 'error') end
    busy[source] = true
    PHMC.Request('/duty', { action = action, framework = PHMC.Framework.name, player = payload }, function(ok, status, data)
        busy[source] = nil
        if status == 0 then return PHMC.Framework.Notify(source, 'PHMC EMS Command could not be reached. Try again in a minute.', 'error') end
        local msg = (data and data.message) or (ok and 'Done.' or 'PHMC EMS Command refused that.')
        PHMC.Framework.Notify(source, 'PHMC EMS: ' .. msg, (ok and data.success ~= false) and 'success' or 'error')
        if ok and data.success ~= false then PHMC.Reported[source] = payload.citizenId end
    end)
end
PHMC.DutyAsk = ask

function PHMC.LinkAsk(source, code)
    local payload = PHMC.PlayerPayload(source)
    if not payload then return PHMC.Framework.Notify(source, 'Load the character you want to link first.', 'error') end
    PHMC.Request('/link', { code = code, framework = PHMC.Framework.name, player = payload }, function(ok, status, data)
        if status == 0 then return PHMC.Framework.Notify(source, 'PHMC EMS Command could not be reached. Try again in a minute.', 'error') end
        PHMC.Framework.Notify(source, 'PHMC EMS: ' .. ((data and data.message) or 'Link failed.'), (ok and data.success ~= false) and 'success' or 'error')
    end)
end
