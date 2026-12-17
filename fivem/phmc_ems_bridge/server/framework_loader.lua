-- Picks exactly one framework adapter. 'auto': Qbox if qbx_core is started (Qbox also "provides" qb-core, so it is
-- checked first), otherwise QBCore. If neither is running the bridge stops with a clear message.
PHMC = PHMC or {}

function PHMC.LoadFramework()
    local want = string.lower(tostring(Config.Framework or 'auto'))
    local order
    if want == 'auto' then order = { 'qbox', 'qbcore' }
    elseif want == 'qbox' or want == 'qbcore' then order = { want }
    else return nil, ("Config.Framework must be 'auto', 'qbcore' or 'qbox' (got '%s')"):format(want) end
    local tried = {}
    for _, name in ipairs(order) do
        local a = PHMC.Adapters[name]
        if a and a.IsAvailable() then
            local ok, err = a.Init()
            if ok then return PHMC.CompleteAdapter(a) end
            tried[#tried + 1] = name .. ': ' .. tostring(err)
        else
            tried[#tried + 1] = name .. ': ' .. (a and a.resource or name) .. ' is not started'
        end
    end
    return nil, 'no supported framework found (' .. table.concat(tried, '; ') .. ')'
end
