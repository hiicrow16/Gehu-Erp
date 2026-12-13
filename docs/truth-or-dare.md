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
| `Backend/data/truthOrDare.js` | The 165 starter cards |
| `Frontend/truth-or-dare.{html,css,js}`, `truth-or-dare-art.js` | The game, its avatars and sounds |
| `Frontend/admin-truth-or-dare.html` | The admin page |
| `Frontend/vendor/socket.io.min.js` | Socket.IO for the browser. Keep the same version as `Backend/package.json` |

## Database

Nothing to set up. On the first start the collections are made and the 165 cards go in once. Cards deleted later stay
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

## Rules worth knowing

- Each person ticks the 18+ box every time they join a room. The server refuses a join without it and stores the time and
  room. It is a confirmation, not proof of age.
- A skip costs a heart and must be confirmed. Losing connection never costs one, and refreshing, or leaving and
  rejoining, never gives one back.
- If the player whose turn it is is gone for 30 seconds, the game moves on. If the host is gone for 20 seconds in a game
  (3 minutes in the lobby), someone else becomes host.
- Each kind of card is dealt once before any repeats.
- Custom cards pass a word filter, then the host. The filter can't catch everything, so anyone can report a card.
