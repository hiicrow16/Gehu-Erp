# Development status

Last updated 13 December 2026, after Phase 4 (health, food, people, fighting, security). On this computer only: not committed, not pushed, not on the live site.
Copies from before: `backups/haldwani-drive-before-realism.zip` and `backups/haldwani-drive-before-phase1.zip`.

| Feature | State | How it was tested |
| --- | --- | --- |
| Chrome engine (the app's browser pane) | Works, no page errors | Everything below |
| Microsoft Edge 159 | Works, no page errors | Started, walked with real key presses, joined an online room |
| Walking to places, doors, stairs, lifts | Works | Automatic walk to 28 of the 84 places. One failed (parked cars in the way); fixed, and that route walks past them now |
| Avenue from the gate to the campus | Works both ways | Walked in stretches. The guide line used to flip back and forth there; fixed |
| All nine floors, every room | Reachable | Separate height-aware check, nothing missing |
| Camera stays out of walls | Works | 150 random spots and angles, indoors and out |
| 11 vehicles: in, drive, out | Work | Each one tested; helicopter takes off, hovers and lands |
| Campus Run, City Rides, Free Roam | Work | Played by script. City Rides paid the same fare many times over; fixed |
| On-screen buttons | Work | Sound, time, camera, 2D view, pause, settings, vehicles, people pressed by script |
| Morning, day, sunset, night; clear, cloudy, rain, fog | Work | Looked at each |
| Online play | Connects | Edge and the pane saw each other. Walking up to each other in the new look was not checked |
| Phone layout | Fits | 390 px wide window, Low picture quality |
| A real phone | **Not tested** | |
| Sounds | Run, **not listened to** | Unchanged in this upgrade |
| Mouse look after clicking the game | **Try it yourself** | The test browser does not let a page capture the mouse |

## Phase 3: campus grounds

Pictures from the running game: `docs/game/screenshots/`. Copy from before: `backups/haldwani-drive-before-phase3.zip`.

| Checked | Result |
| --- | --- |
| Walking to all 84 places by script (Chrome) | 82 arrived within the script's 30 seconds. The main gate and Admission Office are further away: that route was walked in two stretches, both fine |
| 8 footpaths, veranda steps, ramp, front walk, north entrance | Walked, no snags |
| Both campus roads, both directions | Driven, no hits; speed breakers are felt |
| Camera against walls, 120 random spots | None inside a wall |
| All 11 vehicles | Get in, drive, get out; helicopter also took off and landed |
| All four modes | Start without errors |
| Night, rain, Low quality, minimap, campus map | Looked at |
| Chrome 159 and Edge 159 | No page errors |
| Stairs and lifts, online play, real phone, sounds | **Not tested again in this phase**; their code was not changed |

## Phase 4: health, food, people, fighting, security

Copy from before: `backups/haldwani-drive-before-phase4.zip`. Tested by script in Edge and Chrome with the game really running; pictures in `screenshots/p4-*`.

| Feature | State | What was tested |
| --- | --- | --- |
| Health | Works | Falls (7 m takes about 38, 24 m is fatal), blows, traffic (34 at walking pace), hunger at zero, recovery after a rest |
| Passing out and waking up | Works | Fall animation, screen, button and Enter key, back at the main entrance with full health |
| Hunger and stamina | Work | 26 minutes from full to empty; low hunger warning; sprint runs out in about 12 s and then you slow down; rest brings it back |
| Food counters | Work | All eight open: canteen (3), kitchen, cafe, Nescafe, tuck shop, bakery. Pay, get served, eat, hunger goes up. Money back if you leave early |
| People's day | Works | Two minutes watched: they walked, bought food, sat down, ate, stood up, swept, used the phone and went on |
| Talking | Works | Students and guards; a question can put a place on your map |
| Sitting | Works | Canteen chairs and benches, sit and stand up |
| Fighting | Works | Punch at 0.7 to 2.2 m, kick, block, dodge, knock down, getting up; switch in Settings |
| Security | Works | Warning, chase, giving up (fine of 100 and back to the gate), escape (4 of 5 tries when you keep running), being knocked out |
| First person arms | Work | Punch, block, eat |
| Phone layout | Fits | 390 x 844 and 844 x 390 in a phone-sized window with touch on |
| Clock | Works | 4 pm to night; sunset and night arrive by themselves; switch in Settings |
| Sounds | Run without errors, **not listened to** | All 19 new ones started |
| Two players online | **Not tested again** | Fighting does not touch other players: they are not in the list of people it can hit |
| A real phone | **Not tested** | |

Frame time, old game and new game one after the other on the same laptop (Edge, two runs each):

| Place | Medium before | Medium now | High before | High now |
| --- | --- | --- | --- | --- |
| Drive | 30 ms | 30 to 31 | 46 to 47 | 46 to 48 |
| Plaza | 26 to 27 | 27 | 41 to 42 | 41 to 42 |
| Admission Office | 26 | 27 | 37 to 38 | 39 to 40 |
| Canteen | 27 | 28 to 32 | 38 to 41 | 44 to 45 |

Left running for 25 s on Medium: a typical frame took 17 ms in Edge and 20 ms in Chrome; the worst single one 100 ms and 79 ms.

## Speed

Time to draw one frame in Edge on this laptop's built-in Intel graphics, 1280 x 800. It swings with how warm the laptop is.
"Before" is Phase 3 with everything added but not yet made faster.

| Place | Low | Medium | High | Ultra |
| --- | --- | --- | --- | --- |
| On the drive | 16 ms (before 22) | 26 (32) | 42 (51) | 79 (84) |
| Plaza | 16 (22) | 26 (26) | 38 (45) | 71 (74) |
| Admission Office | 14 (16) | 22 (28) | 34 (39) | 60 (63) |
| Avenue | 17 (25) | 29 (30) | 42 (47) | 75 (77) |
| In front of the porch | 17 (22) | 30 (38) | 48 (51) | 87 (89) |

The porch before Phase 3 was 18, 28, 52 and 75 ms. So Low to High are about the same as then with far more to draw, and Ultra is slower.
What helped: the campus is drawn in squares, so what is behind you is skipped; vehicles more than 30 m away use a simpler shape; furniture
further than 46 m is not drawn.

High and Ultra are meant for the laptop's NVIDIA graphics: Windows Settings, System, Display, Graphics, add Chrome or Edge, choose
High performance, restart the browser. That has not been measured. Auto picks a level by itself.

## Known weak spots

- Fight, eating and falling movements are made in code, not recorded from people, so they look simpler than the walking.
- Security only works on campus. There are no police in the city.
- Guards and students cannot fight each other, and other online players cannot be hit.
- People doing errands stay on the ground floor; guards do follow you upstairs.
- The sellers in the kiosks stay behind the counter whatever happens.
- City houses outside the campus are still generated blocks with textures.
- Truck, bus, jeep, tractor and e-rickshaw have detailed fronts and wheels, but simpler bodies than the car.
- The people are 11 library figures with different tints and sizes, so you will see the same faces again.
