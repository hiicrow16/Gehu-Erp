# Project audit: Haldwani Drive

Audited 13 December 2026, before the campus explorer work. A copy from just before it is in
`backups/haldwani-drive-before-phase1.zip`.

## What it is

Plain JavaScript with no build step, and three.js (in `Frontend/vendor/three`) for the 3D view. `npm run dev` serves it at
http://localhost:5500/game.html.

| File in `Frontend/game/` | Job |
| --- | --- |
| `haldwani-map.json` | Real roads, rail, river and place names (OpenStreetMap, ODbL) |
| `campus.js` | Campus data: walls, floors, doors, furniture, room names, people's places |
| `guide.js` (new) | List of places and walking routes, indoors and out |
| `game.js` | Physics, walking, collisions, missions, HUD, map, input. Also the flat 2D view |
| `game3d.js` | Sky, light, weather, city, people, cameras, picture quality |
| `campus3d.js`, `tower3d.js` | Models of the campus and of the nine-floor block |
| `life3d.js` (new) | Moving doors, fans, staff and student groups, rain |
| `ambience.js` (new) | Footsteps, birds, wind, traffic, voices, doors, rain |
| `vehicles3d.js`, `car3d.js` (new) | Vehicle models, wheels, number plates |
| `real.js` (new) | Textures, skies, trees, contact shadows |
| `people3d.js` (new) | Realistic animated people |
| `entrance3d.js`, `interior3d.js` (new) | Main gate and porch; furniture, floors and light indoors |
| `assets/` (new) | Pictures and models, about 14 MB; sources and licences in `assets/CREDITS.md` |
| `net.js` | Playing with other people |

World units are metres: x is east, y is south, z is height. The campus has its own frame, turned 5 degrees, with (0, 0) at the
north-east corner of the main building. `HDcampus.L(x, y)` turns campus positions into world positions.

## What was already there and has been kept

Road map, 11 vehicles and their handling, all five vehicle cameras, Campus Run, City Rides, Free Roam, city GPS, online play,
touch controls, the walk-in main building and the nine-floor block with stairs and lifts.

## What was missing

| Gap | Now |
| --- | --- |
| No first-person view, no looking up or down | Done |
| Doorways had no doors | 75 doors that open, close and block |
| No fans or projectors, and lecturers' desks had no chairs | Done |
| Three times of day, no weather | Four times of day, three kinds of weather |
| Sound was engine and horn only | Campus sounds added |
| City map did not show the campus | Campus map, floor plans, search, walking routes |
| People only walked along straight lines | People also go in and out of rooms; staff and groups added |
| Picture quality could not be chosen | Auto, Low, Medium, High |
