-- The interface every framework adapter implements. The duty logic (server/*.lua) only ever talks to this, so
-- QBCore and Qbox share one implementation of everything except the framework calls themselves.
PHMC = PHMC or {}
PHMC.Adapters = PHMC.Adapters or {}

PHMC.Interface = {
    'IsAvailable',               -- () -> bool: the framework's resource is started
    'Init',                      -- () -> bool, err
    'GetPlayer',                 -- (source) -> framework player object or nil
    'GetPlayerByCitizenId',      -- (citizenid) -> framework player object or nil
    'GetPlayerData',             -- (player object) -> PlayerData table
    'GetAllPlayers',             -- () -> { [source] = player object }
    'Notify',                    -- (source, message, type)  type: 'success' | 'error' | 'primary'
    'SetJobGrade',               -- (source, job, grade) -> bool, message
    'RegisterPlayerLoadedHandler',   -- (cb(source))
    'RegisterPlayerUnloadHandler',   -- (cb(source))  character logout (not a disconnect)
    'RegisterPlayerDroppedHandler',  -- (cb(source, reason))
    'RegisterJobUpdateHandler',      -- (cb(source))
    'RegisterDutyUpdateHandler',     -- (cb(source))
}

-- Fill in the read helpers that are the same for both frameworks (their PlayerData has the same shape:
-- citizenid, license, job.name, job.grade.level, job.grade.name, job.onduty, charinfo.firstname/lastname).
function PHMC.CompleteAdapter(a)
    for _, fn in ipairs(PHMC.Interface) do
        assert(type(a[fn]) == 'function', ('adapter %s is missing %s'):format(a.name or '?', fn))
    end
    local function data(source)
        local p = a.GetPlayer(source)
        return p and a.GetPlayerData(p) or nil
    end
    a.IsPlayerLoaded = function(source) local d = data(source); return d ~= nil and d.citizenid ~= nil end
    a.GetCitizenId = function(source) local d = data(source); return d and d.citizenid or nil end
    a.GetLicense = function(source) local d = data(source); return d and d.license or nil end
    a.GetJob = function(source) local d = data(source); return d and d.job and d.job.name or nil end
    a.GetJobGrade = function(source)
        local d = data(source)
        if not d or not d.job then return 0, '' end
        local g = d.job.grade
        if type(g) == 'table' then return tonumber(g.level) or 0, tostring(g.name or '') end
        return tonumber(g) or 0, ''
    end
    a.GetJobDuty = function(source) local d = data(source); return d ~= nil and d.job ~= nil and d.job.onduty == true end
    a.GetCharName = function(source)
        local d = data(source)
        if d and d.charinfo then return (((d.charinfo.firstname or '') .. ' ' .. (d.charinfo.lastname or '')):gsub('^%s+', ''):gsub('%s+$', '')) end
        return ''
    end
    return a
end
