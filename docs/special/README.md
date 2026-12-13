# Private experiences

## Before this was added
- `Frontend/`: plain HTML, CSS and JS, no framework, served by Netlify at hiicrow.site (`netlify.toml`).
- `Backend/`: Express + MongoDB on Render (free plan, so it sleeps and takes up to a minute to wake).
- Admin accounts with bcrypt passwords. Reused here; nothing new is hardcoded.
- The GitHub repository is public, so names, letters and photos are kept in the database only.

## How it fits in
| Address | What answers |
| --- | --- |
| `/special/<experience>?token=…` | `Frontend/special.html`, an empty shell that names no experience |
| `/special/manage` | `Frontend/special-manage.html`, a sign-in form and nothing else |
| `/special/api/*` | passed on by Netlify to the backend's `/api/special/*`, so cookies belong to hiicrow.site |

The games, styles and words live in `Backend/special/` and are sent only after the server has accepted a link, and only for that link's experience.

## Links
- Token: 32 random bytes. The database has its SHA-256 for checking, and an AES-256-GCM copy so the admin can copy the link again later.
- Opening a link is one atomic database update that checks revoked, expiry and visits together. A single-use link cannot be won twice.
- A visit gives the browser an HttpOnly cookie. Refreshing uses the cookie and is not a new visit. A lost reply can be retried without using another visit.
- Every later request checks the link again, so revoking works at once. An open page also checks every 30 seconds.

## Admin
- Signs in at `/special/manage` with the portal's admin account; separate HttpOnly, SameSite=Strict cookie, kept on the server, 4 hours.
- `SPECIAL_ADMINS` (optional, on the backend) limits it to named admin accounts.
- Every change is written to a private log.

## Using it
1. Open `/special/manage` and sign in with the admin account. Locally: `npm run dev`, then http://localhost:5500/special/manage.
2. **Settings**: fill in both names. A link can't be made while a message still needs a missing name.
3. Edit an experience, upload photos, switch activities on or off, then **Save and preview**.
4. **Links**: choose the experience, how long it works and how many visits, then **Make link**. It is copied for you.

Good to know
- A link opened inside WhatsApp and again in Chrome is two visits, because those are two browsers. For one person, 2 or 3 visits is safer than 1.
- Link previews made by WhatsApp never use up a visit.
- A saved change also shows in links that were already sent.
- Links are copied from the address you are using. Make the real ones on hiicrow.site, not on localhost.
- Photos are made smaller in the browser before upload, which also removes the place and date stored in the file.

## Adding or changing things
- `Backend/special/schema.js`: everything that can be edited, with the starter words. The editor and the checks both come from it.
- `Backend/special/engine.js` and `.css`: scenes, progress, sound, effects, quiz, puzzle, letters.
- `Backend/special/<experience>.js` and `.css`: one experience each.
- `Backend/routes/special.js`, `Backend/models/Special.js`: links, sessions, admin, storage.

## Going live
Deploy the backend (Render) first, then the website (Netlify). No new packages. `JWT_SECRET` must stay the same: if it changes, old links still work but can't be copied again. Optional: set `SPECIAL_ADMINS`.

## Limits
- Anyone who was let in can photograph or save what they see. Expiry stops opening, not memory.
- The sign-in limit counts tries per address and username, and resets when the server restarts.
