# EMS Command: deploy checklist

Nothing here has been deployed. Pushing to `main` deploys **both** the site (Netlify) and the backend (Render), and with
them **every other change that is waiting in this folder** (fitness, Truth or Dare, college portal work, not only EMS).
Go through this list first, and push only when you have decided to ship all of it.

## 1. Before you push

- [ ] Look at what will go out: `git status` and `git diff --stat`. About 170+ files are changed or new.
- [ ] Run the app locally and click through it: `npm run dev`, then http://localhost:5500/ems (see "Trying it locally" below).
- [ ] The test runs in `docs/TEST-REPORT.md` are all green (they use a throwaway database, never the live one).
- [ ] `Backend/package.json` now needs **pdfkit** (report PDFs). Render installs it on deploy (`npm install`); nothing to do by hand.
- [ ] No secrets in the code: `.env`, `.env.local` and key files are not committed (`git status` must not list them).

## 2. Render (backend), Environment tab

| Variable | When | Value |
|---|---|---|
| `EMS_SETUP_CODE` | first deploy | any long private code (12+ characters). Used once at `https://hiicrow.site/ems/setup` to create the first Director. Remove it afterwards. |
| `DISCORD_BOT_TOKEN` | only if you want Discord | the bot token (Discord Developer Portal → your app → Bot → Reset Token) |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | only if you want Google Sheets / Drive | the whole contents of the service account's `.json` key file |

`MONGODB_URI`, `JWT_SECRET`, `CLIENT_URL` and `NODE_ENV=production` are already set. Type secrets into Render's
dashboard only: never into chat, the code or a commit. Saving a variable restarts the backend.

Without the Discord or Google variables, those pages say **Pending: credentials needed** with step-by-step setup,
and nothing is sent anywhere. That is the intended state until you add them.

## 3. Netlify (site)

Nothing to set. `netlify.toml` already passes `/ems/api/v1/*` to Render and serves `/ems` pages.

## 4. After the deploy

- [ ] Health: open `https://gehu-erp-backend.onrender.com/api/ems/v1/health` and `https://hiicrow.site/ems/api/v1/health`. Both should say `"status":"ok"` (the first visit may take ~60 s while Render wakes up).
- [ ] Open `https://hiicrow.site/ems/setup`, enter the setup code, create the Director. Then **remove `EMS_SETUP_CODE`** on Render.
- [ ] Sign in at `https://hiicrow.site/ems/login`. Check Settings (hospital name, colours, timezone, logos).
- [ ] Optional: import the roster (Roster → Import) and the SOP (SOP → Import .docx).
- [ ] The college portal still works: sign in as a college admin and a student; the college pages don't show EMS and the EMS pages don't accept a college sign-in.
- [ ] Download a first backup from `/ems/admin/backup` and keep it somewhere private.

## 5. Discord (when you want it)

1. discord.com/developers/applications → New Application → **Bot** → **Reset Token** → copy it.
2. Render → Environment → `DISCORD_BOT_TOKEN` = that token → save.
3. Developer Portal → **OAuth2 → URL Generator**: scope `bot`; permissions View Channels, Send Messages, Embed Links (+ Mention Everyone only if emergencies should ping, + Manage Roles for rank roles; the bot's role must sit above the rank roles). Open the link and add the bot to your server.
4. Discord → User Settings → Advanced → **Developer Mode**. Right-click server / channels / roles → **Copy ID**.
5. EMS → Administration → Discord: paste the IDs, **Check connection**, then **Turn on**.

## 5b. FiveM and the Discord bot (when you want them)

Details: [ems-fivem.md](ems-fivem.md) and `fivem/phmc_ems_bridge/README.md`. No new Render variables are needed.

1. **Permissions.** An existing EMS installation keeps its ranks' permissions. Only the Director has the new ones at
   first: on **Ranks**, give `fivem.monitor`, `fivem.link`, `sync.approve` and (for whoever manages servers)
   `int.fivem` to the ranks that should have them.
2. **Game server.** Administration → FiveM servers & rules → **Add a game server**. Copy the key shown once into the
   game server's `server.cfg` as `set phmc_ems_secret "…"` (never `setr`), set `Config.ServerId`, `ensure
   phmc_ems_bridge` after the framework, restart. Wait for **Reporting**.
3. **Test on the real server** (README → "Testing it on your server"), on each framework you use. Until then treat
   FiveM as pending.
4. **Only then**, if you want game-verified hours: tick **Require FiveM connection**. From that moment PHMC duty on
   the website or Discord alone earns no hours. Tell members first.
5. **Bot connection.** Developer Portal → Bot → turn on **Server Members Intent**. Re-invite the bot with scopes
   `bot` + `applications.commands` and permissions View Channels, Send Messages, Embed Links, Manage Roles, View
   Audit Log. Server Settings → Roles: drag the bot's role **above** the rank roles. Then on the Discord page tick
   **Bot connection on**; it shows **Online** within a few seconds. Slash commands appear in the server.
6. Rank roles: **Pick from Discord's roles**, or **Create missing rank roles**, then **Give every member their rank
   role**. Tick **Accept rank changes made in Discord** only if command staff will change ranks in Discord.
7. More servers and channels: **Discord servers → Add server** for each server (invite the bot there too, same
   permissions, and put its role above that server's rank roles). On each server press **Pick channels & roles from
   Discord**, add a channel per purpose, tick what goes there, optionally departments and **Bot sets who can see it**
   with the ranks, then **Save this server**. Check each private channel in Discord afterwards (a non-command account
   should not see it).

## 6. Google Sheets / Drive (when you want it)

1. console.cloud.google.com → new project → APIs & Services → Library → enable **Google Sheets API** and **Google Drive API**.
2. IAM & Admin → Service Accounts → Create (no roles) → Keys → Add key → **JSON** (a file downloads).
3. Render → Environment → `GOOGLE_SERVICE_ACCOUNT_JSON` = the whole file's contents → save.
4. EMS → Administration → Google Sheets & Drive shows the service account email. Share your spreadsheet and your Drive folder with it as **Editor**.
5. Paste the spreadsheet link and folder link, **Check**, then **Turn on**.

## 7. If something goes wrong

- **Roll back:** Render → the service → Events → pick the previous deploy → "Rollback". Netlify → Deploys → previous deploy → "Publish deploy". EMS data is only in `ems…` collections and `emsFiles`; rolling back the code doesn't remove it.
- **Restore EMS data** from a backup file: `docs/ems.md` → Backup and restore (`node scripts/ems-restore.js`).
- **Sign-in trouble for everyone:** check `NODE_ENV=production` and that the site is opened as `https://hiicrow.site` (the cookie belongs to that site).

## Trying it locally (no deploy)

1. In `Backend/.env.local` (local only, never committed) add a line: `EMS_SETUP_CODE=my-local-code-123` and point `MONGODB_URI` at a local database (see `.env.local.example`).
2. `npm run dev` in the project folder, open http://localhost:5500/ems/setup, enter `my-local-code-123`, create a Director.
3. Optional local Discord/Google tests need real credentials in `.env.local`; without them those pages show "Pending", which is correct.
