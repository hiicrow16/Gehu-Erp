-- SHA-256 and HMAC-SHA256 in plain Lua 5.4 (FiveM has no crypto library for Lua). Used to sign every request
-- to EMS Command, so the server key itself is never sent.
PHMC = PHMC or {}

local K = {
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
}
local M = 0xffffffff
local function rrot(x, n) return ((x >> n) | (x << (32 - n))) & M end

local function sha256(msg)
    local len = #msg
    msg = msg .. '\128' .. string.rep('\0', (55 - len) % 64) .. string.pack('>I8', len * 8)
    local H = { 0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19 }
    local w = {}
    for i = 1, #msg, 64 do
        for j = 0, 15 do w[j] = string.unpack('>I4', msg, i + j * 4) end
        for j = 16, 63 do
            local a, b = w[j - 15], w[j - 2]
            local s0 = rrot(a, 7) ~ rrot(a, 18) ~ (a >> 3)
            local s1 = rrot(b, 17) ~ rrot(b, 19) ~ (b >> 10)
            w[j] = (w[j - 16] + s0 + w[j - 7] + s1) & M
        end
        local a, b, c, d, e, f, g, h = H[1], H[2], H[3], H[4], H[5], H[6], H[7], H[8]
        for j = 0, 63 do
            local S1 = rrot(e, 6) ~ rrot(e, 11) ~ rrot(e, 25)
            local ch = (e & f) ~ ((~e & M) & g)
            local t1 = (h + S1 + ch + K[j + 1] + w[j]) & M
            local S0 = rrot(a, 2) ~ rrot(a, 13) ~ rrot(a, 22)
            local maj = (a & b) ~ (a & c) ~ (b & c)
            local t2 = (S0 + maj) & M
            h, g, f, e, d, c, b, a = g, f, e, (d + t1) & M, c, b, a, (t1 + t2) & M
        end
        H[1] = (H[1] + a) & M; H[2] = (H[2] + b) & M; H[3] = (H[3] + c) & M; H[4] = (H[4] + d) & M
        H[5] = (H[5] + e) & M; H[6] = (H[6] + f) & M; H[7] = (H[7] + g) & M; H[8] = (H[8] + h) & M
    end
    return string.pack('>I4I4I4I4I4I4I4I4', H[1], H[2], H[3], H[4], H[5], H[6], H[7], H[8])
end

local function hex(s) return (s:gsub('.', function(ch) return string.format('%02x', ch:byte()) end)) end

local function hmac(key, msg)
    if #key > 64 then key = sha256(key) end
    key = key .. string.rep('\0', 64 - #key)
    local o, i = {}, {}
    for n = 1, 64 do
        local b = key:byte(n)
        o[n] = string.char(b ~ 0x5c); i[n] = string.char(b ~ 0x36)
    end
    return sha256(table.concat(o) .. sha256(table.concat(i) .. msg))
end

PHMC.Sha256Hex = function(s) return hex(sha256(s)) end
PHMC.HmacHex = function(key, msg) return hex(hmac(key, msg)) end
PHMC.RandomHex = function(n)
    local t = {}
    for k = 1, n do t[k] = string.format('%x', math.random(0, 15)) end
    return table.concat(t)
end
