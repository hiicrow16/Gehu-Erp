# System status page and offline use

## Status page

`Frontend/status.html` (linked from the home page footer) shows the live health of the portal.

- **Server:** `GET /api/status` (`Backend/routes/status.js`), public, cached for 10 seconds, limited to 60 requests a minute per address. It returns uptime, database and file-storage response times, and totals (students, teachers, courses, books). Only counts, never anyone's details.
- **Page:** checks every 30 seconds while the tab is visible, plus a **Check now** button. Shows the API round trip from the visitor's browser, a services list, and the response times during the visit. If the server takes more than 4 seconds it says it is waking up (Render's free plan sleeps).
- Christmas lights and snow appear from 1 December to 6 January only; the ❄ button turns them off, and they stay still for people who prefer reduced motion. There is a light/dark switch.
- Not built: history beyond the current visit ("uptime over 30 days"). That needs an outside checker such as UptimeRobot, because the free server sleeps.

## Install and offline

- The student dashboard links the web-app manifest (`Frontend/manifest.webmanifest`, with shortcuts to the dashboard and digital ID) and registers the service worker (`sw.js`, cache version `gehu-v20`), so it can be added to a phone's home screen.
- After each successful load the dashboard keeps a copy of the student's profile, timetable, exams, results, attendance, subjects and notices on that device. Without a connection it shows that copy with a "You're offline" notice and a Try again button. Signing out deletes the copy.
- The digital ID's QR code is **not** available offline, by design: each code is signed by the server and expires within a minute, so a saved one would be useless (and copying one is what the design prevents).
