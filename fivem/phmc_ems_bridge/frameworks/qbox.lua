-- Qbox adapter. Uses qbx_core's native server exports (checked against Qbox-project/qbx_core main), not the
-- QBCore compatibility bridge, so it works with `setr qbx:enablebridge false`:
--   exports.qbx_core:GetPlayer(source)           → player (player.PlayerData)
--   exports.qbx_core:GetPlayerByCitizenId(cid)
--   exports.qbx_core:GetQBPlayers()              → { [source] = player }
--   exports.qbx_core:SetJob(identifier, job, grade)   (returns false if the job or grade doesn't exist)
--   exports.qbx_core:Notify(source, text, type, duration)  (shown through ox_lib)
--   'QBCore:Server:PlayerLoaded' (player)        character loaded (Qbox keeps this event name)
--   'QBCore:Server:OnPlayerUnload' (source)      character logout only (Qbox does not fire it on disconnect)
--   'QBCore:Server:OnJobUpdate' (source, job)    primary job changed
--   'qbx_core:server:onGroupUpdate' (source, job, grade?)  job added/removed
--   'QBCore:Server:SetDuty' (source, onDuty)     fired by SetJobDuty, including the duty toggle
-- Nothing in qbx_core is modified.
PHMC = PHMC or {}
local A = { name = 'qbox', resource = 'qbx_core' }

function A.IsAvailable() return GetResourceState('qbx_core') == 'started' end
function A.Init()
    local ok, res = pcall(function() return exports.qbx_core:GetQBPlayers() end)
    if not ok or type(res) ~= 'table' then return false, 'qbx_core exports are not available' end
    return true
end
function A.GetPlayer(source) return exports.qbx_core:GetPlayer(tonumber(source)) end
function A.GetPlayerByCitizenId(cid) return exports.qbx_core:GetPlayerByCitizenId(cid) end
function A.GetPlayerData(p) return p and p.PlayerData or nil end
function A.GetAllPlayers() return exports.qbx_core:GetQBPlayers() or {} end
function A.Notify(source, message, kind) exports.qbx_core:Notify(source, message, kind == 'primary' and 'inform' or kind, 7500) end
function A.SetJobGrade(source, job, grade)
    local ok, err = exports.qbx_core:SetJob(tonumber(source), job, tonumber(grade))
    if ok == false then return false, type(err) == 'table' and (err.message or err.code) or tostring(err or 'SetJob refused') end
    return true, 'set'
end

function A.RegisterPlayerLoadedHandler(cb)
    AddEventHandler('QBCore:Server:PlayerLoaded', function(player)
        if player and player.PlayerData then cb(player.PlayerData.source) end
    end)
end
function A.RegisterPlayerUnloadHandler(cb)
    AddEventHandler('QBCore:Server:OnPlayerUnload', function(source) cb(tonumber(source)) end)
end
function A.RegisterPlayerDroppedHandler(cb)
    AddEventHandler('playerDropped', function(reason) cb(source, reason) end)
end
function A.RegisterJobUpdateHandler(cb)
    AddEventHandler('QBCore:Server:OnJobUpdate', function(source) cb(tonumber(source)) end)
    AddEventHandler('qbx_core:server:onGroupUpdate', function(source) cb(tonumber(source)) end)
end
function A.RegisterDutyUpdateHandler(cb)
    AddEventHandler('QBCore:Server:SetDuty', function(source) cb(tonumber(source)) end)
end

PHMC.Adapters.qbox = A
