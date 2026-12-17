-- Restarts and outages.
--   This resource (re)starts while players are already in the game: the first heartbeat, sent straight away,
--   carries everyone, so EMS Command picks them up without waiting for PlayerLoaded events.
--   EMS Command restarts or sleeps: heartbeats keep being sent; the first one that gets through brings it up to date.
--   The game server stops or crashes: EMS Command stops counting once heartbeats are missing for its stale timeout,
--   and closes hours at the last moment each player was seen. Nothing is resumed from an old record.
PHMC = PHMC or {}

function PHMC.ReconcileNow()
    for _, p in ipairs(PHMC.AllPayloads()) do PHMC.Reported[p.source] = p.citizenId end
    PHMC.SendHeartbeat(function(ok)
        if ok then print(('[phmc_ems_bridge] connected to EMS Command (%d EMS characters reported)'):format(#PHMC.AllPayloads()))
        else print('[phmc_ems_bridge] EMS Command did not answer yet; will keep trying every heartbeat') end
    end)
end
