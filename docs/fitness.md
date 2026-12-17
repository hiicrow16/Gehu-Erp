# Hiicrow Fitness

A free activity tracker inside hiicrow.site, at `/fitness`. Student-built, not an official GEHU service.

## What works now (steps 2–5 of 8, and Phases B to H of the expansion plan)

- **Accounts of its own.** Sign up with a username, email and password (with the picture check), or
  "Continue with my GEHU portal account" on a browser already signed in to the portal.
  - A linked account's username comes from the person's name plus a number, never from the Campus ID.
  - Fitness sign-in passes and college passes don't work on each other's pages.
- **Sign-in rules.**
  - Sign in by username or email.
  - Eight wrong passwords lock the account for 15 minutes.
  - Changing or resetting a password signs out every other device.
  - Suspended or banned accounts are signed out.
- **Email** (needs Brevo, below): confirm your address; "Forgot password" sends a link that works for one hour.
  - Without Brevo, everything else still works and the pages say email isn't set up.
- **Profiles.**
  - Name, picture, bio, city and main sport.
  - Birth year, height and weight are visible only to the owner.
  - Pictures are shrunk in the browser to 512 px, checked by their first bytes (JPG, PNG or WebP only) and kept in MongoDB.
- **Social.**
  - Following a public account takes effect at once; a private account gets a request it can accept or decline.
  - You can remove a follower.
  - Search people by username or name; email is never searchable.
  - Blocking ends follows both ways and hides each person from the other: profile, search and picture.
  - Report someone; the college portal's admin reviews reports (see Admin below).
- **Notifications** for follows, requests and accepted requests, with an unread count in the top bar.
- **Settings** cover profile, fitness details, privacy, email, password, blocked people and account deletion.
  - Privacy defaults: new activities are visible to followers only, and the first and last 200 m of routes are hidden.
  - Deleting an account removes the account, its follows, blocks, notifications and picture.
- **Pages.**
  - Dark and light modes, and a bottom tab bar on phones.
  - Every address works: `/fitness`, `/fitness/dashboard`, `/record`, `/activities`, `/activity/:id`, `/explore`,
    `/routes`, `/challenges`, `/leaderboard`, `/notifications`, `/profile/:username`, `/settings` and `/admin`.
  - Parts not built yet show an honest "being built" page. Nothing shows made-up numbers.

## Step 4: GPS, maps and routes

- **Recording** at `/fitness/record`:
  - Live GPS in the browser on an OpenStreetMap map (Leaflet), with time, distance and pace (or speed for rides).
  - Pause, resume and finish. The screen is kept awake where the browser allows it.
  - The recording keeps going while you look at other pages; a "Recording" pill leads back.
  - It's saved on the phone every few seconds, so a closed tab or lost signal doesn't lose it. Saving again after a
    network failure doesn't create a second copy.
- **Honest GPS:**
  - Points less accurate than 50 m are left out.
  - Jumps faster than the sport allows are dropped.
  - Two minutes or more with no position counts as a gap: not counted in the distance, and the page says so. No points are invented.
- **The server works out every number itself** from the points: distance, moving time (standing still not counted),
  elapsed time, average and top speed (top speed over at least 10 seconds).
- **Climb** comes from Open-Meteo's free terrain heights. If that service is down, the phone's GPS heights are used and marked as rough.
- **Adding by hand** (`/fitness/record?manual=1`) is for swims, gym sessions or anything without GPS. Impossible speeds are refused.
- **Activity pages** (`/fitness/activity/:id`):
  - Map, stats, and a height chart.
  - The owner can edit, delete, and download a GPX file.
  - Others never get the time or height of each point.
  - With "hide start and finish" on (the default), others don't see the first and last 200 m; under 500 m, no map at all.
- **Who sees an activity:** Everyone, Followers, or Only me. A private account's activities are for followers only, and blocking hides them both ways.
- **My activities** list, with a sport filter.
- **Route planner** (`/fitness/routes`):
  - Tap the map to add points; Undo and Clear.
  - "Follow roads" is optional (it needs `FIT_ROUTER_URL`); without it the route is drawn with straight lines.
  - Save a route as private or public, find public routes near you, download GPX, and "Record with this route" shows it as a guide line.
- **Dark mode** darkens the map too.

## Step 5: feed, kudos, comments, photos, stats and records

- **Feed** (the dashboard): your activities and those of people you follow, newest first, with the map outline
  (others never see your hidden start and finish), the first photo, kudos and the number of comments.
- **Other people's activities** on their profile, as far as you may see them (same rules as a single activity).
- **Kudos**: one per person, not on your own; "see who" lists them. Taking kudos back removes the notification.
- **Comments** (up to 500 characters): the writer and the activity's owner can delete them; anyone else can report
  them. Comments from people you blocked (or who blocked you) are hidden from you.
- **Photos**: up to 6 per activity, added by its owner. The browser shrinks them to JPEG first and the server
  also removes hidden details such as the GPS position where a photo was taken (EXIF). They're shown only to
  people who can see the activity.
- **Personal bests**: the fastest stretch of 400 m, 1 km, 1 mile, 5 km, 10 km, half and full marathon (runs; other
  distances for rides, walks, hikes and swims), worked out from GPS points inside one recording, never across a
  pause or GPS gap. Beating your earlier best gives a notification. Hand-entered activities don't count, because
  they can't be checked.
- **Stats** (profile → Stats, and "This week" on the dashboard): this week, the last 12 weeks and 12 months,
  this year by sport and all time, filtered by sport. Weeks start on Monday, India time. Others see stats only
  from activities they may see, and not at all if you turn off "Show my stats".
- **Reports** on activities and comments go to the admin, who can remove them (and photos) with a reason.
- Deleting an activity or an account also removes its photos, kudos, comments and notifications.

## Phase B: import files, duplicates, merge and split

- **Import** at `/fitness/import` (linked from Record and My activities): pick or drop several GPX, TCX or FIT
  files (also `.gz`, up to 25 MB each). The server reads the points and times and works out distance, time, pace,
  climb and best efforts itself, with the same checks as a phone recording (GPS jumps and impossible speeds are
  dropped). A TCX file with no positions (a treadmill) is saved from its lap totals, with no map. Files with only a
  planned route, no times, times in the future or before 2000, or a broken FIT checksum are refused with the reason.
  FIT files are read with `fit-file-parser` (MIT, free).
- **The original is kept** byte for byte, and only its owner can download it again from the activity page
  ("Download original"). Others never see the file's name. It is deleted with the last activity that uses it.
- **Duplicates.** The exact same file twice is refused. A file that covers the same time as an activity you
  already have (at least half of the shorter one) asks first and offers "Import anyway". My activities shows a
  "Possible duplicates" card for pairs that overlap.
- **Records from imports count in date order**: an old file is only a personal best against what came before
  it, and files older than 7 days don't send a "personal best" notification.
- **Merge** (My activities, "Merge…"): pick 2 to 10 GPS activities that don't overlap and span at most 72 hours;
  they're joined in time order and every figure is worked out again. The result is shown to the smallest group any
  of them was shown to.
- **Split** (activity page): a slider over the track with a two-colour map and both parts' distance and time;
  each part needs at least 30 seconds.
- **Undo.** Merge and split keep what they came from, hidden (`archived`), with its kudos and comments. Only the
  owner can open a hidden one (it says what happened, with a link). "Undo merge"/"Undo split" brings them back and
  deletes what was made (and its kudos, comments and photos). Hidden activities aren't in the feed, lists, stats,
  records, counts or the admin's numbers, and can't be edited. Deleting a merged activity deletes its hidden parts.

## Phase C: heart rate, power, cadence, splits and zones

- **From files only.** Heart rate, power and cadence are read from imported GPX (Garmin `hr`/`cad`/`power`
  extensions), TCX (`HeartRateBpm`, `Cadence`, `Watts`, `RunCadence`) and FIT records. A phone browser can't read a
  heart-rate strap, so phone recordings have none. Values a body or bike can't do (heart rate outside 25–250,
  power over 2500 W, cadence over 250) are dropped, and a channel with fewer than 10 values (or only zeros) is left
  out. Watches store running cadence per foot; for runs and walks it's shown as steps per minute (both feet).
  Files imported before Phase C are read again from the kept original the first time their analysis is opened.
- **Activity page:** averages and tops in the numbers, then an **Analysis** card: charts of speed (from GPS,
  smoothed over a few seconds), heart rate, power and cadence over time, with one cursor across all of them (mouse,
  touch, or arrow keys; Home/End). **Splits** per km for every GPS activity (moving time, pace or speed, climb from
  the height profile, and heart rate/power/cadence when there are any), with the fastest full km highlighted.
- **Zones** (owner only): time in 5 heart-rate zones (60/70/80/90% of max heart rate) and 7 power zones
  (55/75/90/105/120/150% of FTP). Max heart rate and FTP are set in Settings → Fitness; without a max heart rate
  it's estimated as 220 − age from the birth year, and the page says so. **Best power** for 5 s, 1, 5, 20 and 60
  minutes (a window can't run across a pause in the data).
- **Private by default:** only the owner sees heart rate, power and cadence. Settings → Privacy → "Share my heart
  rate and power" shows them (not the zones) to people who can see the activity. Others still get the speed chart
  and splits, which come from the GPS they can already see.
- Merge joins the parts' sensor data at their real times; split gives each part its own.

## Phase D: gear, goals and training plans

Reached from the menu (Training plan, Goals, Gear) and the dashboard. All of it is private to its owner.

- **Gear** (`/fitness/gear`): shoes, bikes or other kit, up to 30. The distance shown is what was already on it
  when added plus the live activities that use it, added up each time (never stored, so deleting, merging or
  moving an activity changes it). Set it as the default for sports and new recordings, imports and hand-entered
  activities of those sports get it; a sport has one default. Change an activity's gear in its Edit dialog, and the
  owner sees "Gear: … km in total" on the activity. A reminder distance (e.g. 700 km for shoes) sends one
  notification when passed, and shows the item as Due. Retired gear isn't put on new activities. Deleting gear
  keeps its activities.
- **Goals** (`/fitness/goals`): up to 20 targets per week (from Monday), month or year, India time: distance,
  moving time, number of activities or climb, for one sport or all. Progress comes from activities in the current
  period; dots show the last 6 periods. Reaching a goal sends one notification per period (none for activities
  dated in an earlier period, and none if it was already reached when set); raising the target above what's done
  sends it again when reached.
- **Training plans** (`/fitness/training`): six fixed templates written in the code (`lib/fitness/training.js`), not
  AI coaching: Start running (8 weeks, run/walk to 30 minutes), Faster 5 km (6), 10 km (8), Half marathon (12),
  Walk more (4), Ride 50 km (6). Each lists who it's for, and every page carries the note that these are general
  plans, not medical advice. Start this week or next Monday; one plan at a time. A session is ticked off by
  itself when an activity of that sport (a hike counts as a walk) on that day reaches 80% of its time or distance,
  or you tick it yourself (today or earlier). A plan whose last week is over is finished by itself; stopped and
  finished plans stay in the history. The dashboard shows today's or the next session, and your goals.
- Deleting the account deletes its gear, goals and plans.

## Phase E: safety and your data

- **Emergency contact** (Settings → Safety): name, phone, relation and an optional email. Only the owner ever sees
  it (it isn't on the profile, feed, live page or anywhere else). On the Record page a Safety card has buttons to
  call them and 112 (plain `tel:` links: the phone makes the call, the site doesn't).
- **Live location** (Record page → Share live location): nothing is shared until you start it. The dialog says
  plainly that anyone with the link can see where you are. You pick 1, 2, 4, 8 or 12 hours. It makes a private
  link (`/fitness/live/<32 random characters>`) you can copy, share, send on WhatsApp, or email to your
  emergency contact (through Brevo, if the site has it set up). While recording, the page sends your real GPS
  position every 15 seconds; fixes rougher than 200 m, closer than 4 s apart or faster than 100 m/s are not
  kept, so the map never shows a made-up place. It stops when the time is up, when you press Stop sharing, when
  you save or discard the recording, when you start a new link, or if the account is suspended. When it stops,
  the positions are wiped at once and the rest is deleted a day later. The page someone with the link sees shows
  the name, the last position with its accuracy, the trail, how long ago it updated (with a note after 5 minutes
  without one), and when the link ends. It needs no sign-in, isn't cached and asks search engines not to index it.
  Limit: a web page can only send while it's open (see the recording note below).
- **Your data** (Settings → Your data): one zip with a README, your profile and settings (never the password),
  every activity as JSON (GPS points, heart rate, power, cadence) and as a GPX file, the GPX/TCX/FIT files you
  imported exactly as uploaded, your photos, planned routes (JSON and GPX), who you follow, who follows you
  and who you blocked (usernames only), your own comments, kudos you gave, reports you made, gear, goals,
  training plans and notifications. Nothing private of anyone else is in it. Photos and imported files over
  200 MB in all are listed in the README instead. Five downloads an hour. The zip is written with Node's own
  zlib (`lib/fitness/zip.js`), no extra package.
- Deleting the account deletes its live links.

## Phase F: clubs, events and group live map

- **Clubs** (`/fitness/clubs`, menu → Clubs): anyone signed in can make one (name, about, sport or "Any",
  city, open or "ask to join"); at most 10 owned and 5 made a day. My clubs / Find clubs (search by name, sport).
  Open clubs: join at once. "Ask to join" clubs: club admins get a notification and approve or decline. The owner
  can make members admins, remove them, or hand the club over; the owner can't just leave. Someone you blocked (or
  who blocked you) doesn't see your club and you don't see theirs.
- **Events** (club page → New event, club admins only): title, about, sport, date and time, length (15 min to
  12 h), a meeting point picked on the map, an optional route, and an optional limit on places. Members are
  notified. Going / Maybe / Not going; when the places are full, Going says so. Cancelling an event tells everyone
  who answered.
- **Group live map** (event page): from 1 hour before to 1 hour after the event, people going can start a live
  link "for this event" (the live dialog offers it). Only people going and club admins see the group map, and it
  shows only the people who chose to share for this event, never anyone they blocked. It refreshes every 15 s.
  Leaving "Going" stops your sharing to the group.
- **Activities from the event**: saving a recording (or editing one later) can link it to an event you were going
  to, within 3 hours of it. The event page lists the linked activities each viewer is allowed to see.
- Clubs and events can be reported. Deleting an account hands each club it owned to an admin or the longest
  member (or deletes it if nobody is left), and removes its memberships and answers.

## Phase G: heatmap, popular routes and route files

- **Heatmap** (`/fitness/heatmap`, menu → Heatmap, also from the Routes page): where people go, by sport (All,
  Runs, Rides, Walks and hikes). It is built only from activities set to Everyone, from accounts that aren't
  private, not removed, not flagged by the quality rules (Phase H), and with the hidden start and finish
  (200 m) left out when the person hides them. Followers-only and private activities never are. The map is a grid
  of about 56 m squares; each knows how many activities and how many different people passed. It is rebuilt once a
  day (on the server's own timer, or from admin → Review); an account deletion triggers a rebuild a minute later.
  Zoomed out too far, the page asks you to zoom in. Works signed out.
- **Popular routes** (Routes → Popular): public routes, by how many different people did a public activity while
  following them, with the distance from you. Private routes, routes of private accounts and people you blocked
  are left out.
- **Route files** (Routes → My routes → Import a route file): a GPX (track, route or waypoints), TCX or FIT file
  (or `.gz`), up to 10 MB, becomes a planned route: points closer than 2 m and single wild jumps are dropped, the
  line is simplified to within 3 m, heights are looked up like any planned route. The name and sport come from the
  file when it has them. Imported routes start private.

## Phase H: Year in Sport, quality rules, admin review

- **Year in Sport** (`/fitness/year`, menu → Year in Sport): your own year, from your own activities in India
  time: totals, active days, month by month, each sport, longest, longest time, biggest climb, best streak of days
  in a row, biggest week, the time of day you go out most, personal bests set, kudos and comments received, club
  events and training plans finished, most used gear. Tabs for each year you have activities in; a year with none
  says so. Only you can see it, and nothing is compared with anyone else.
- **Quality rules** (`Backend/lib/fitness/quality.js`): an activity whose own measured speed doesn't fit its sport
  (for example a "run" averaging over 23.4 km/h or with a top speed over 43.2 km/h) is flagged when it is saved or
  its sport changes. A flagged activity still counts in its owner's totals, but sets no personal bests and is left
  out of the heatmap and popular routes. Only the owner is told, on the activity, why, and that changing the sport
  fixes it. A site admin can mark it as fine.
- **Admin → Review**: one table of everything that may need a look, from real counts: open reports, flagged
  activities, activities not yet checked by the rules (with a button to run them over every activity, needed once
  after deploying), suspended and banned accounts, clubs and events, live links running now (never positions),
  public and imported routes, and when the heatmap was built (with a Rebuild button). Admin → Activities has a
  Flagged filter with "Looks fine" / "Flag again".

## Admin (in the main admin dashboard)

Hiicrow Fitness is run from the college portal's admin dashboard (`admin-dashboard.html#fitness`, menu item
"Hiicrow Fitness"), with the portal's admin account. Fitness accounts, students and teachers can't use it, and
`/fitness/admin` only links there. The menu badge counts open reports. Tabs:

- **Overview**: people (new this week, suspended, banned), activities, distance and moving time, routes, open
  reports, clubs and upcoming events, activities by sport and per day for 30 days. All real counts from the database.
- **Review** (Phase H): everything that may need a look, with buttons to run the quality rules and rebuild the heatmap.
- **Reports**: open, resolved or dismissed, with who reported whom and why, and how many reports that person has.
  Resolve or dismiss with a note; suspend the reported person from the same row.
- **People**: search by username, name or email; filter by status. Suspend or ban with a reason (they are signed
  out at once, everything of theirs is hidden, and they see the reason when they try to sign in), or reactivate.
- **Activities**: "To check" lists activities whose average speed is over 70% of the sport's limit or whose top
  speed is near it, for a person to judge; or the newest, or one person's. Remove with a reason; the owner is told why.
- **Routes**: public or all; remove with a reason.
- **Clubs and events** (Phase F): every club and event; remove with a reason (the owner is told) or restore.
- **Photos**: the newest 60 activity photos; remove with a reason. Reported comments and activities can be removed
  from the Reports tab, which also resolves the report.
- **Announcement**: a notification to every active account.

Every action is written to the portal's Audit Log. The front page (`index.html`) has a "Fitness" menu link and a
Hiicrow Fitness section.

## Still to come

| Step | What |
|---|---|
| 4 | Done (above) |
| 5 | Done (above) |
| 6 | **Postponed** by the owner (17 Dec 2026): segments, leaderboards, challenges, badges. The Challenges menu item shows a "coming" page until then. |
| 7 | **Postponed** with step 6: more notifications; challenge admin (the admin page itself is done, above) |
| 8 | Done with Phase H: every suite re-run (see `docs/TEST-REPORT.md`) and `docs/fitness-deploy-checklist.md`. Nothing is deployed without the owner's OK. |

Map tiles come from openstreetmap.org (free, with the credit shown on every map; fine for a small site). The free services used are
Open-Meteo for heights (non-commercial, under 10,000 calls a day) and, if you set it, FOSSGIS/OSRM for roads.
A browser page can't record with the screen fully off on every phone; that's a limit of web pages, and the page says so.

## Settings (Backend `.env`)

| Name | Needed? | What |
|---|---|---|
| `FITNESS_JWT_SECRET` | optional | Key for fitness sign-in passes. If empty, one is derived from `JWT_SECRET`. |
| `BREVO_API_KEY` | for email | From a free Brevo account (about 300 emails a day). |
| `MAIL_FROM` | for email | A sender address you verified in Brevo. |
| `MAIL_FROM_NAME` | optional | The sender name; default "Hiicrow Fitness". |
| `FITNESS_SITE_URL` | optional | The site address used in email links; default is the first `CLIENT_URL`. |
| `FIT_ROUTER_URL` | optional | Road snapping for the route planner ("Follow roads", ticked by default). Empty = the free FOSSGIS server `https://routing.openstreetmap.de/routed-{profile}/route/v1/driving/` (light use: at most one request a second from the whole site, which the server keeps to). Another OSRM address with `{profile}` (foot or bike), or `off` for straight lines only. |
| `FIT_ELEVATION` | optional | `off` skips Open-Meteo and uses the phone's GPS heights only. |
| `FIT_ELEVATION_URL` | optional | Another Open-Meteo-style elevation address (tests use a fake one). |
| `FIT_HEAT_AUTO` | optional | `off` stops the server rebuilding the heatmap by itself once a day (admin → Review can still rebuild it). |

## Files

| Part | Where |
|---|---|
| API (mounted at `/api/fitness`) | `Backend/routes/fitness/` (`auth.js`, `social.js`, `shape.js`, `index.js`) |
| Sign-in passes | `Backend/lib/fitness/auth.js` |
| Email | `Backend/lib/fitness/mail.js` |
| Pictures | `Backend/lib/fitness/media.js` |
| Data | `Backend/models/fitness/` (`FitUser`, `FitFollow`, `FitBlock`, `FitReport`, `FitNotification`, `FitToken`) |
| Year in Sport, quality rules, review (Phase H) | `Backend/routes/fitness/year.js`; rules: `Backend/lib/fitness/quality.js` (run on save by `FitActivity`); review: `GET /admin/review` in `admin.js`; page: `Frontend/fit/year.js` |
| Heatmap, popular routes, route files (Phase G) | `Backend/routes/fitness/discover.js`; grid: `Backend/lib/fitness/heat.js`, data `FitHeatCell` (and `fitheatmeta`); popular and import: `plans.js` with `readRoute` in `importers.js`; page: `Frontend/fit/discover.js` |
| Clubs, events, group map (Phase F) | `Backend/routes/fitness/clubs.js`; data: `FitClub`, `FitClubMember`, `FitEvent`, `FitRsvp`; `event` on `FitActivity` and `FitLiveShare`; page: `Frontend/fit/clubs.js` |
| Safety and your data (Phase E) | live links: `Backend/routes/fitness/live.js`, data `FitLiveShare`; export: `Backend/routes/fitness/export.js` with `Backend/lib/fitness/zip.js`; emergency contact on `FitUser`; pages: `Frontend/fit/safety.js` and the Safety and Your data tabs in `Frontend/fit/app.js` |
| Gear, goals, training plans (Phase D) | `Backend/routes/fitness/training.js`; sums: `Backend/lib/fitness/progress.js`; plan templates: `Backend/lib/fitness/training.js`; data: `FitGear`, `FitGoal`, `FitTraining`; page: `Frontend/fit/training.js` |
| Charts, splits, zones (Phase C) | `Backend/routes/fitness/analysis.js`; maths: `Backend/lib/fitness/streams.js`; page: `Frontend/fit/analysis.js` |
| Import, duplicates, merge, split, undo (Phase B) | `Backend/routes/fitness/tools.js`; file readers: `Backend/lib/fitness/importers.js`; page: `Frontend/fit/tools.js` |
| Feed, kudos, comments, photos, stats, records | `Backend/routes/fitness/feed.js`; `FitKudos`, `FitComment`; clean-up: `Backend/lib/fitness/purge.js`; page: `Frontend/fit/feed.js` |
| Admin API (`/api/fitness/admin`, college admin only) | `Backend/routes/fitness/admin.js`; screen: `Frontend/fitness-admin.js` in `admin-dashboard.html` |
| Activities and routes API | `Backend/routes/fitness/activities.js`, `plans.js`; GPS maths: `Backend/lib/fitness/geo.js` |
| Page | `Frontend/fitness.html`, `Frontend/fit/app.js`, `Frontend/fit/maps.js` (record, activity, routes), `Frontend/fit/fit.css` |
| Map library | `Frontend/vendor/leaflet/` (Leaflet 1.9.4, BSD-2 licence; loaded only on pages with a map) |
| Addresses | `netlify.toml`; locally, `scripts/dev.js` |

## API in short

All paths start with `/api/fitness`. "Signed in" means a fitness pass sent as `Authorization: Bearer …`.

- **auth**
  - `GET auth/config`
  - `POST auth/register`, `auth/login`, `auth/portal`
  - `POST auth/verify/send` (signed in), `auth/verify`, `auth/forgot`, `auth/reset`
- **me** (signed in)
  - `GET/PUT/DELETE me`
  - `POST/DELETE me/avatar`
  - `PUT me/password`
  - `GET me/requests`, `POST me/requests/:id/accept|decline`
  - `GET me/blocks`
- **people**
  - `GET users/search?q=`, `users/:username`, `users/:username/followers|following`
  - `POST/DELETE users/:username/follow|block`, `DELETE users/:username/follower`
- **activities**
  - `POST activities` (GPS `segments` or `manual`), `GET activities/mine`
  - `GET/PUT/DELETE activities/:id`, `GET activities/:id/gpx` (owner)
  - `GET/POST/DELETE activities/:id/kudos`
  - `GET/POST activities/:id/comments`, `DELETE activities/:id/comments/:cid`
  - `POST activities/:id/photos` (owner, field `photo`), `GET/DELETE activities/:id/photos/:pid`
  - `POST activities/import` (field `file`, optional `sport`, `visibility`, `title`, `force=1`); 409 with
    `duplicate` (and `same` for the same file)
  - `GET activities/:id/original` (owner), `GET activities/duplicates`
  - `GET activities/:id/analysis` (as the activity): `series`, `splits`, `sensors`, `powerBests`, `zones` (owner), `hidden`
  - `POST/PUT activities` take `gear` (an id of mine, or null)
  - `POST activities/merge {ids, title?, sport?}`, `POST activities/:id/split {at}` (seconds), `POST activities/:id/undo`
- **gear, goals, plans** (signed in, own only)
  - `GET/POST gear`, `PUT/DELETE gear/:id` (`kind`, `name`, `brand`, `model`, `startKm`, `alertKm`, `defaultFor`, `retired`, `notes`)
  - `GET goals?history=0-12`, `POST goals {period, metric, sport?, target}` (metres, seconds, count or metres), `PUT/DELETE goals/:id`
  - `GET training/plans`, `GET training/plans/:id` (anyone); `GET training`, `POST training {plan, start: this|next, replace?}`,
    `POST training/tick {key, done}`, `POST training/stop`
- **safety and data** (signed in unless noted)
  - `PUT me {emergency: {name, phone, relation?, email?} | null}`
  - `POST live {hours: 1|2|4|8|12, sport}`, `GET live` (my active link), `POST live/:id/ping {lat, lng, acc}`,
    `POST live/:id/end`, `POST live/:id/send` (email to my contact)
  - `GET live/view/:token` (anyone with the link; 410 once it has ended)
  - `GET me/export` (a zip; also has clubs.json and events.json)
- **clubs and events** (signed in unless noted)
  - `GET clubs?q=&sport=` (anyone), `GET clubs/mine`, `POST clubs`, `GET/PUT/DELETE clubs/:id` (id or slug)
  - `POST clubs/:id/join`, `POST clubs/:id/leave`, `GET clubs/:id/members?pending=1`,
    `POST clubs/:id/members/:mid/approve|decline|remove|admin|member|owner`
  - `POST clubs/:id/events`, `GET events/now`, `GET events/near?at=`, `GET/PUT events/:id`, `POST events/:id/cancel`,
    `POST events/:id/rsvp {answer: going|maybe|no}`, `GET events/:id/people`, `GET events/:id/activities`,
    `GET events/:id/live` (people going and club admins)
  - `POST live` takes `event`; `POST/PUT activities` take `event` (an event I was going to, or null)
- **discover** (anyone)
  - `GET heat?s=Run|Ride|Walk&bbox=south,west,north,east` (cells `[lat, lng, activities, people]`; `tooBig` over 1 square degree), `GET heat/info`
  - `GET routes/popular?lat=&lng=&km=&sport=`
  - `POST routes/import` (signed in; field `file`, optional `name`, `sport`, `visibility`)
- **year**: `GET me/year?y=` (signed in, own only)
- **feed and stats**
  - `GET feed?before=` (signed in), `GET users/:username/activities?before=&sport=`
  - `GET users/:username/stats?sport=`, `GET users/:username/records`
- **routes**
  - `GET routes/config`, `POST routes/snap`
  - `POST routes`, `GET routes/mine`, `GET routes/explore?lat=&lng=&km=`
  - `GET/PUT/DELETE routes/:id`, `GET routes/:id/gpx`
- **other**
  - `POST reports` (`type`: user, activity, comment, club or event)
  - `GET notifications`, `POST notifications/read`
  - `GET media/:id`
