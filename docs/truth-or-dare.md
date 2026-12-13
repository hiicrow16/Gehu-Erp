# HIICROW Truth or Dare

A live Truth or Dare game for 2 to 6 adults, each on their own phone or computer.

| Address | What it is |
| --- | --- |
| `/truth-or-dare` | Homepage: create, join, how to play, my card packs |
| `/truth-or-dare/room/ABC123` | Invitation link |
| `/truth-or-dare/pack/ABCD2345` | A card pack shared by a player |
| `/admin/truth-or-dare` | Admin page. Uses the portal's normal admin sign-in; also linked from the admin dashboard |

No portal page links to the game except the admin dashboard, because the portal may have visitors under 18.

## Try it on this computer

Run `npm run dev`, then open `http://localhost:5500/truth-or-dare`. Each player needs their own browser, profile or
private window. To use a phone on the same Wi-Fi, open `http://<this computer's address>:5500/truth-or-dare`.

## Files

| File | Job |
| --- | --- |
| `Backend/lib/truthOrDare.js` | The live game: rooms, turns, hearts, cards. All rules are decided here |
| `Backend/routes/truthOrDare.js` | Admin API (`/api/tod/admin/*`) |
| `Backend/models/TruthDare.js` | Database collections (`tod...`) |
| `Backend/data/truthOrDare.js` | 165 starter cards for any number of players |
| `Backend/data/truthOrDareDuo.js`, `truthOrDareDuoMore.js` | 195 more that only come up with exactly two players |
| `Backend/data/truthOrDareExtreme.js` | 85 cards for the Extreme level, plus 21 two-player cards for the other levels |
| `Backend/data/truthOrDareMore.js` | 107 more: confessions and dating disasters for everyone, couple memories for two |
| `Backend/data/truthOrDareSecrets.js` | 90 more: true-or-false confessions and preferences, for everyone and for two |
| `Backend/data/truthOrDareVibes.js` | 281 cards for the vibes (Chill, Unhinged, Outdoor, Pre-Game, Cyber, Taboo, For Couples, NSFW) |
| `Backend/data/truthOrDareVibesMore.js` | 301 more for the same vibes |
| `Frontend/truth-or-dare.{html,css,js}`, `truth-or-dare-art.js` | The game, its avatars and sounds |
| `Frontend/truth-or-dare-vibes.js` | Names, drawings, descriptions and sample cards of the vibes on the front page, and the maker that drafts cards for a group |
| `Frontend/admin-truth-or-dare.html` | The admin page |
| `Frontend/vendor/socket.io.min.js` | Socket.IO for the browser. Keep the same version as `Backend/package.json` |

## Database

Nothing to set up. On the first start the collections are made and the 1,245 cards go in once. Cards deleted later stay
deleted. Rooms and players are removed after 7 days, age confirmations after a year. What people say is never sent to
the server.

## Settings

No new environment variables. It uses the ones the backend already has: `MONGODB_URI`, `JWT_SECRET`, `NODE_ENV`, and
`CLIENT_URL`, which must list `https://hiicrow.site` (and `https://www.hiicrow.site` if used) or the live site can't connect. Everything
else (skips, room size, expiry, kinds of cards, public rooms, custom cards) is on the admin page under Settings.

## Hosting

The game needs one Node process that stays running, accepts WebSockets over HTTPS, and can reach MongoDB.

- **Pages: Netlify.** `netlify.toml` has the two address rules the game needs.
- **Game server: Render.** It supports WebSockets. The browser connects straight to it, because Netlify can't pass
  WebSockets on. On the free plan it sleeps when unused, so the first visitor can wait up to a minute (the game says so).
- **Namecheap** only provides the domain name. Its shared hosting is not used.
- Run **one** instance only. Live rooms are in that process's memory (and copied to MongoDB after every change, so a
  restart or new deploy carries on where it was). Several instances would need a shared store such as Redis.

## Vibes

A room plays one vibe. Which cards each vibe deals is set in `VIBES` in `Backend/models/TruthDare.js`; names and drawings are
in `Frontend/truth-or-dare-vibes.js`. A new vibe needs an entry in both.

- Easy, Medium, Hard, Extreme, Chill, Unhinged, Outdoor, Pre-Game and Cyber only use their own cards.
- For Couples mixes in the flirty and romantic two-player cards from Easy and Medium. Taboo mixes in Hard. NSFW mixes in the
  two-player Hard cards. Mixed vibes deal about two of their own cards for every one of the others.
- Spicy has no cards of its own: two turns per player on Easy, two on Medium, then Hard.
- Your Own only uses cards written by the players. "Draft cards for my group" fills their words into ready-made sentences in the
  browser; it isn't AI, and nothing is sent until the pack is saved.
- For Couples, Extreme and NSFW need exactly two players. Extreme and NSFW also need both to agree, and skipping is free.

## Rules worth knowing

- Each person ticks the 18+ box every time they join a room. The server refuses a join without it and stores the time and
  room. It is a confirmation, not proof of age.
- The player whose turn it is can only skip. Any one of the other players presses Done to confirm they did it.
- **Extreme** is only for two players in the same room. Both must agree before it starts (also somebody who joins halfway),
  either of them can skip any card, and skips are free. Its dares may involve touch; the other vibes never ask for it. NSFW works the same way, but for two people on a call: words only.
- On the other vibes a skip costs a heart and must be confirmed. Losing connection never costs one, and refreshing, or leaving and
  rejoining, never gives one back.
- If the player whose turn it is is gone for 30 seconds, the game moves on. If the host is gone for 20 seconds in a game
  (3 minutes in the lobby), someone else becomes host.
- Each kind of card is dealt once before any repeats, also over several games in one room. Each browser remembers the last
  400 cards it had, so a new room starts with ones those players haven't seen.
- With two players, cards about "the group" stay out and the two-player cards come up more often. The admin page can set this
  per card ("Used with").
- Custom cards pass a word filter, then the host. The filter can't catch everything, so anyone can report a card.
