-- Chat suggestions only. No duty logic, identity or keys live in the player's game.
CreateThread(function()
    local C = Config.Commands
    TriggerEvent('chat:addSuggestion', '/' .. C.clockIn, 'Go on PHMC EMS duty')
    TriggerEvent('chat:addSuggestion', '/' .. C.clockOut, 'Go off PHMC EMS duty')
    TriggerEvent('chat:addSuggestion', '/' .. C.duty, 'Your PHMC duty status and whether hours are counting')
    TriggerEvent('chat:addSuggestion', '/' .. C.status, 'PHMC EMS bridge status')
    TriggerEvent('chat:addSuggestion', '/' .. C.link, 'Link this character to your PHMC EMS account', { { name = 'code', help = 'the 8-character code from command staff' } })
end)
