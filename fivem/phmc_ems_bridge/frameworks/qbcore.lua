-- QBCore adapter. Uses qb-core's server API only (checked against qbcore-framework/qb-core main):
--   exports['qb-core']:GetCoreObject()          the core object
--   QBCore.Functions.GetPlayer(source)          → Player (Player.PlayerData, Player.Functions)
--   QBCore.Functions.GetPlayerByCitizenId(cid)
--   QBCore.Functions.GetQBPlayers()             → { [source] = Player }
--   'QBCore:Server:PlayerLoaded' (Player)       character loaded
--   'QBCore:Server:OnPlayerUnload' (source)     character logout, and ALSO fired on disconnect (see below)
--   'QBCore:Server:OnJobUpdate' (source, job)   job set, and also fired by SetJobDuty
--   'QBCore:Server:SetDuty' (source, onDuty)    the duty toggle (QBCore:ToggleDuty)
--   'QBCore:Notify' client event (text, type, length)
--   Player.Functions.SetJob(job, grade)
-- Nothing in qb-core is modified.
PHMC = PHMC or {}
local QBCore = nil
local A = { name = 'qbcore', resource = 'qb-core' }

function A.IsAvailable() return GetResourceState('qb-core') == 'started' end
function A.Init()
    local ok, core = pcall(function() return exports['qb-core']:GetCoreObject() end)
    if not ok or not core or not core.Functions then return false, 'qb-core did not return its core object' end
    QBCore = core
    return true
end
function A.GetPlayer(source) return QBCore.Functions.GetPlayer(tonumber(source)) end
function A.GetPlayerByCitizenId(cid) return QBCore.Functions.GetPlayerByCitizenId(cid) end
function A.GetPlayerData(p) return p and p.PlayerData or nil end
function A.GetAllPlayers() return QBCore.Functions.GetQBPlayers() or {} end
function A.Notify(source, message, kind) TriggerClientEvent('QBCore:Notify', source, message, kind or 'primary', 7500) end
function A.SetJobGrade(source, job, grade)
    local p = A.GetPlayer(source)
    if not p then return false, 'player not loaded' end
    if not QBCore.Shared.Jobs[job] then return false, 'no such job: ' .. tostring(job) end
    local grades = QBCore.Shared.Jobs[job].grades or {}
    if not grades[tostring(grade)] and not grades[tonumber(grade)] then return false, ('job %s has no grade %s'):format(job, tostring(grade)) end
    local ok = p.Functions.SetJob(job, grade)
    return ok ~= false, ok ~= false and 'set' or 'SetJob refused'
end

function A.RegisterPlayerLoadedHandler(cb)
    AddEventHandler('QBCore:Server:PlayerLoaded', function(player)
        if player and player.PlayerData then cb(player.PlayerData.source) end
    end)
end
-- QBCore fires OnPlayerUnload both for a character logout and while a player disconnects. A disconnect is handled
-- by the dropped handler, so here we only act if the player is still connected a moment later (a real logout).
function A.RegisterPlayerUnloadHandler(cb)
    AddEventHandler('QBCore:Server:OnPlayerUnload', function(source)
        local src = tonumber(source)
        SetTimeout(1000, function() if src and GetPlayerName(src) then cb(src) end end)
    end)
end
function A.RegisterPlayerDroppedHandler(cb)
    AddEventHandler('playerDropped', function(reason) cb(source, reason) end)
end
function A.RegisterJobUpdateHandler(cb)
    AddEventHandler('QBCore:Server:OnJobUpdate', function(source) cb(tonumber(source)) end)
end
function A.RegisterDutyUpdateHandler(cb)
    AddEventHandler('QBCore:Server:SetDuty', function(source) cb(tonumber(source)) end)
end

PHMC.Adapters.qbcore = A
