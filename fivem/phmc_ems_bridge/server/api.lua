-- Signed requests to EMS Command. The signature (HMAC-SHA256 with key = sha256(server key)) covers the time, a
-- one-time nonce, the method, the endpoint and the exact body, so a request can't be forged, changed or replayed.
PHMC = PHMC or {}
local signingKey = nil

function PHMC.LoadSecret()
    local secret = GetConvar(Config.SecretConvar, '')
    if secret == '' then return false end
    signingKey = PHMC.Sha256Hex(secret)
    return true
end

local function debug(...) if Config.Debug then print('[phmc_ems_bridge]', ...) end end
PHMC.Debug = debug

-- endpoint: '/heartbeat', '/player', '/duty', '/link', '/commands/ack'
function PHMC.Request(endpoint, payload, cb)
    cb = cb or function() end
    if not signingKey then return cb(false, 0, { message = 'no server key (set ' .. Config.SecretConvar .. ' in server.cfg)' }) end
    local body = json.encode(payload or {})
    local t = tostring(os.time())
    local nonce = PHMC.RandomHex(32)
    local sig = PHMC.HmacHex(signingKey, t .. '\n' .. nonce .. '\nPOST\n' .. endpoint .. '\n' .. body)
    local url = Config.ApiUrl:gsub('/+$', '') .. endpoint
    PerformHttpRequest(url, function(status, text)
        local data = nil
        if text and text ~= '' then
            local ok, decoded = pcall(json.decode, text)
            if ok then data = decoded end
        end
        data = data or {}
        local ok = status >= 200 and status < 300 and data.success ~= false
        if not ok then debug(endpoint, 'failed', status, data.message or text) end
        cb(ok, status, data)
    end, 'POST', body, {
        ['Content-Type'] = 'application/json',
        ['X-PHMC-Server'] = Config.ServerId,
        ['X-PHMC-Time'] = t,
        ['X-PHMC-Nonce'] = nonce,
        ['X-PHMC-Signature'] = sig,
    })
end
