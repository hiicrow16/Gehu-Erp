# Hiicrow Fitness: expansion plan (Phases A to H built and tested; not deployed)

This plan covers the "Advanced feature expansion" spec (15 modules). It maps each module to what already exists,
so that nothing is built twice, and splits the work into phases. Each phase is built and tested on the test
database, then shown to the owner. The next phase starts only after the owner approves. Nothing is deployed without
the owner's OK.

Rules for every phase:
- Real data only. Heart rate, power and cadence appear only when an imported file has them.
- No fake GPS and no made-up numbers.
- Free services only.
- Live location is shared only after the person agrees, and the sharing ends by itself.
- Fitness accounts never reach college routes.

## What exists now (reuse, don't duplicate)

| Already built | Reused for |
|---|---|
| `FitUser` (profile, privacy, status) | gear owner, emergency contact, export, Year in Sport |
| `FitActivity` (track, sport, distance, times, climb, visibility, hidden ends) | records, analytics, gear distance, import, merge/split, heatmap, recap |
| `FitRoute` (planned routes, GeoJSON start, 2dsphere index) | route discovery, GPX route import, club/event routes |
| `FitFollow`, `FitBlock` | feed, kudos/comment permissions, club invites |
| `FitReport` + admin dashboard (Hiicrow Fitness section) | reports on comments, photos, clubs, events |
| `FitNotification` | kudos, comments, club/event invites, live share |
| GridFS `fitmedia` (pictures) | activity photos, original imported files, export zip |
| `lib/fitness/geo.js` (clean, analyze, elevation, trim ends, GPX) | import, split/merge, records, heatmap privacy |
| `canView` in `activities.js` | the single privacy check for kudos, comments, photos, feed, heatmap |

## Phases

| Phase | Modules from the spec | New data | Notes |
|---|---|---|---|
| **A. Social and stats** (the old "step 5"), **done** | social (kudos, comments, photos, feed), personal records, weekly/monthly stats | `FitKudos`, `FitComment`; `photos` and `bests` fields on `FitActivity` | Best 1 km/5 km/10 km etc. are worked out from real GPS points when an activity is saved. Admin gets comment/photo removal. |
| **B. Import and activity tools**, **done** | GPX/TCX/FIT import, merge, split, duplicate detection, keep the original | `source: "import"` and `original` (file id) on `FitActivity` | FIT files need a free MIT-licensed parser (`fit-file-parser`), installed only with approval. Duplicates are found by start time and distance overlap. The original file is never changed. |
| **C. Analytics**, **done** | heart rate / power / cadence charts, zones, splits | `streams` on `FitActivity` (only when the file had them) | Builds on B, because a phone browser can't read a heart-rate strap. |
| **D. Gear, goals and plans**, **done** | gear, training goals, training plans | `FitGear`, `FitGoal`; plans as fixed templates | Gear distance is the sum of real activities. Plans are simple week templates, not "AI coaching". |
| **E. Safety and your data**, **done** | emergency contact, live location sharing (with consent), full data export | `FitLiveShare` (expires), `emergency` on `FitUser` | Live share is a private link that stops after a set time or when you finish. The export is a zip of JSON and GPX files. |
| **F. Clubs, events, group activities**, **done** | clubs, events, group activities with consented live location | `FitClub`, `FitClubMember`, `FitEvent` (RSVP) | Group live map reuses E. Clubs and events get report/remove in the admin dashboard. |
| **G. Route discovery**, **done** | heatmaps, popular routes, GPX route import | `FitHeatCell`, a pre-computed grid (rebuilt daily or from admin) | Only public activities, with hidden ends trimmed, from accounts that are not private. |
| **H. Year in Sport and final pass**, **done** | Year in Sport recap, quality rules, admin review of everything | `quality` on `FitActivity`; the recap is computed | Full re-run of every test suite and a deploy checklist for the owner. |

The original plan's step 6 (segments, leaderboards, challenges, badges) fits after G, because it needs the same
route and heat data. **Postponed by the owner on 17 Dec 2026**; everything else in this plan is done. Challenge admin goes into the existing Hiicrow Fitness admin section.

## Order and why

1. A first: everything else (records, recap, clubs) shows up in the feed, kudos and comments.
2. B before C: real heart-rate and power data only comes from imported files.
3. D and E are small and independent; E comes before F because group live location reuses it.
4. G needs enough public activities to be useful, so it comes late.
5. H last.
