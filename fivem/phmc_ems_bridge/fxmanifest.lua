fx_version 'cerulean'
game 'gta5'
lua54 'yes'

name 'phmc_ems_bridge'
author 'HIICROW'
description 'PHMC EMS Command bridge: reports verified EMS duty presence to EMS Command (QBCore and Qbox)'
version '1.1.0'

-- Everything that talks to EMS Command runs on the server. The client file only adds chat suggestions.
shared_scripts {
    'config.lua',
    'shared/config.lua',
}

server_scripts {
    'shared/framework.lua',
    'server/crypto.lua',
    'frameworks/qbcore.lua',
    'frameworks/qbox.lua',
    'server/framework_loader.lua',
    'server/identity.lua',
    'server/api.lua',
    'server/player.lua',
    'server/duty.lua',
    'server/dispatch.lua',
    'server/heartbeat.lua',
    'server/commands.lua',
    'server/recovery.lua',
    'server/main.lua',
}

client_scripts {
    'client/main.lua',
}

dependencies {
    '/server:6116', -- PerformHttpRequest with custom headers and string.pack (Lua 5.4)
}
