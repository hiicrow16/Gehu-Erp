-- Dispatch from the game (EMS Command master plan Phase 6). NOT YET TESTED ON A LIVE QBCORE OR QBOX SERVER.
-- Other resources create calls with the server-side export:
--     exports.phmc_ems_bridge:CreateCall({ title = 'Unconscious person', type = 'Medical', priority = 1,
--         location = 'Legion Square', postal = '7012', coords = vector3(x, y, z), caller = 'Pedestrian', externalId = 'cad-123' })
-- externalId is optional: send the same one again and EMS Command returns the first call instead of making a second.
-- Players answer with /emsattach NUMBER and /emsunit STATUS. EMS Command checks they're linked, on PHMC duty and allowed.
PHMC = PHMC or {}

local function coordsOf(c)
    if not c then return nil end
    return { x = c.x + 0.0, y = c.y + 0.0, z = (c.z or 0) + 0.0 }
end

function PHMC.CreateCall(call, cb)
    cb = cb or function() end
    if type(call) ~= 'table' or type(call.title) ~= 'string' then return cb(false, 'title is required') end
    local body = {
        title = call.title, type = call.type, priority = call.priority, location = call.location, postal = call.postal,
        coords = coordsOf(call.coords), details = call.details, caller = call.caller, externalId = call.externalId,
    }
    PHMC.Request('/calls', body, function(ok, status, data)
        if ok and data and data.success then cb(true, data.call) else cb(false, (data and data.message) or ('HTTP ' .. tostring(status))) end
    end)
end
exports('CreateCall', function(call, cb) PHMC.CreateCall(call, cb) end)

local STATUSES = { ['en route'] = 'En route', ['onscene'] = 'On scene', ['on scene'] = 'On scene', ['transporting'] = 'Transporting',
    ['at hospital'] = 'At hospital', ['hospital'] = 'At hospital', ['cleared'] = 'Cleared', ['clear'] = 'Cleared', ['enroute'] = 'En route' }

local busy = {}
local function respond(source, body)
    if busy[source] then return end
    local payload = PHMC.PlayerPayload(source)
    if not payload then return PHMC.Framework.Notify(source, 'Load a character first.', 'error') end
    body.player = payload; body.framework = PHMC.Framework.name
    busy[source] = true
    PHMC.Request('/calls/respond', body, function(ok, status, data)
        busy[source] = nil
        if status == 0 then return PHMC.Framework.Notify(source, 'PHMC EMS Command could not be reached.', 'error') end
        local good = ok and data and data.success
        PHMC.Framework.Notify(source, 'PHMC Dispatch: ' .. ((data and data.message) or 'refused'), good and 'success' or 'error')
        if good and data.call and data.call.coords and body.action == 'attach' then
            TriggerClientEvent('phmc_ems_bridge:waypoint', source, data.call.coords.x, data.call.coords.y)
        end
    end)
end

function PHMC.RegisterDispatchCommands()
    local C = Config.Commands
    RegisterCommand(C.attach or 'emsattach', function(source, args)
        if source <= 0 then return end
        local n = tonumber(args[1] or '')
        if not n then return PHMC.Framework.Notify(source, 'Usage: /' .. (C.attach or 'emsattach') .. ' CALLNUMBER', 'error') end
        respond(source, { action = 'attach', call = n })
    end, false)
    RegisterCommand(C.unit or 'emsunit', function(source, args)
        if source <= 0 then return end
        local s = STATUSES[table.concat(args, ' '):lower()]
        if not s then return PHMC.Framework.Notify(source, 'Usage: /' .. (C.unit or 'emsunit') .. ' enroute | onscene | transporting | hospital | clear', 'error') end
        respond(source, { action = 'status', status = s })
    end, false)
end
