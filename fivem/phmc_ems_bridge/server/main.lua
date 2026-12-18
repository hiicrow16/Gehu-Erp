-- Start-up: pick the framework, load the key, hook the lifecycle events, register commands, start heartbeats.
PHMC = PHMC or {}

CreateThread(function()
    Wait(1000) -- let the framework finish starting
    local fw, err = PHMC.LoadFramework()
    if not fw then
        print('^1[phmc_ems_bridge] NOT STARTED: ' .. err .. '^0')
        return
    end
    PHMC.Framework = fw
    if not PHMC.LoadSecret() then
        print(('^1[phmc_ems_bridge] NOT STARTED: no server key. Add to server.cfg:  set %s "the key from EMS Command"^0'):format(Config.SecretConvar))
        return
    end
    if not Config.ApiUrl:match('^https://') and not Config.ApiUrl:match('^http://127%.0%.0%.1') and not Config.ApiUrl:match('^http://localhost') then
        print('^1[phmc_ems_bridge] NOT STARTED: Config.ApiUrl must use https://^0')
        return
    end
    print(('[phmc_ems_bridge] %s using %s, server "%s"'):format(PHMC.Version, fw.name, Config.ServerId))
    PHMC.RegisterLifecycle()
    PHMC.RegisterCommands()
    PHMC.RegisterDispatchCommands()
    PHMC.ReconcileNow()
    Wait((Config.HeartbeatInterval or 30) * 1000)
    PHMC.StartHeartbeat()
end)
