-- Chat suggestions and a GPS waypoint for an attached call. No duty logic, identity or keys live in the player's game.
CreateThread(function()
    local C = Config.Commands
    TriggerEvent('chat:addSuggestion', '/' .. C.clockIn, 'Go on PHMC EMS duty')
    TriggerEvent('chat:addSuggestion', '/' .. C.clockOut, 'Go off PHMC EMS duty')
    TriggerEvent('chat:addSuggestion', '/' .. C.duty, 'Your PHMC duty status and whether hours are counting')
    TriggerEvent('chat:addSuggestion', '/' .. C.status, 'PHMC EMS bridge status')
    TriggerEvent('chat:addSuggestion', '/' .. (C.attach or 'emsattach'), 'Take a PHMC dispatch call', { { name = 'number', help = 'the call number' } })
    TriggerEvent('chat:addSuggestion', '/' .. (C.unit or 'emsunit'), 'Your unit status on your call', { { name = 'status', help = 'enroute, onscene, transporting, hospital, clear' } })
    TriggerEvent('chat:addSuggestion', '/' .. C.link, 'Link this character to your PHMC EMS account', { { name = 'code', help = 'the 8-character code from command staff' } })
end)

-- EMS Command sends the call location after /emsattach; only sets a GPS waypoint.
RegisterNetEvent('phmc_ems_bridge:waypoint', function(x, y)
    if type(x) == 'number' and type(y) == 'number' then SetNewWaypoint(x + 0.0, y + 0.0) end
end)
