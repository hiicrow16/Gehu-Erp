# Hiicrow Fitness: deploy checklist

For the owner, before Hiicrow Fitness (steps 2–5 and Phases A to H) goes to hiicrow.site. **Nothing here has been
deployed.** Both sites deploy by themselves when `main` is pushed to GitHub (Netlify for `Frontend/`, Render for
`Backend/`), so pushing *is* deploying. Do each step yourself, in order.

## 1. Before you push

- [ ] Look over the changes (`git status`, `git diff`). The work is not committed yet. Many files changed
      across the portal and fitness.
- [ ] Check that no secret is in a file that will be committed: `Backend/.env` must stay untracked (it is in
      `.gitignore`). Only `Backend/.env.example` (no values) is committed.
- [ ] Optional: run the test stack locally once more (`npm run dev`, see `docs/INSTALL.md`). All suites passed on
      the throwaway test database; see `docs/TEST-REPORT.md`.
- [ ] Take a MongoDB Atlas backup or snapshot of the live database, so you can go back if something goes wrong.

## 2. Render (Backend)

- [ ] New packages: `fit-file-parser` (MIT, reads FIT files) and `@anthropic-ai/sdk` (only used if you set
      `ANTHROPIC_API_KEY`). Render runs `npm install` from `package.json` by itself.
- [ ] Environment variables (Render → the service → Environment). All optional; nothing new is required:

  | Name | Set it? |
  |---|---|
  | `FITNESS_JWT_SECRET` | Recommended: a long random value, so fitness passes have their own key. If empty, one is derived from `JWT_SECRET`. |
  | `BREVO_API_KEY`, `MAIL_FROM` | Needed for email checks, password resets and "email my live link". Without them those buttons say email isn't set up. |
  | `MAIL_FROM_NAME`, `FITNESS_SITE_URL` | Optional. |
  | `FIT_ROUTER_URL` | Leave empty: "Follow roads" then uses the free FOSSGIS road finder. `off` for straight lines only. |
  | `FIT_ELEVATION` | Leave empty (uses free Open-Meteo heights). `off` only if Open-Meteo refuses. |
  | `FIT_HEAT_AUTO` | Leave empty (daily heatmap rebuild). `off` if you'd rather rebuild only by hand. |

- [ ] Database indexes are made by Mongoose when the server starts (the default). On the free plan the first
      start after the deploy may take a little longer while the new `fit*` collections get their indexes.
- [ ] After the deploy, open `https://gehu-erp-backend.onrender.com/api/fitness/auth/config`. It should answer
      with JSON.

## 3. Netlify (Frontend)

- [ ] `netlify.toml` already sends `/fitness` and `/fitness/*` to `fitness.html`. Nothing to set.
- [ ] After the deploy, open `https://hiicrow.site/fitness` and a deep link such as
      `https://hiicrow.site/fitness/heatmap`. Both should show the fitness page, not a 404.
- [ ] The service worker caches pages. Reload once (or close the tab) to get the new files.

## 4. Once, right after the first deploy (admin dashboard → Hiicrow Fitness)

- [ ] **Review** tab → **Run quality rules**, so activities saved before the rules existed are checked. It
      reports how many were flagged. Look at those on Activities → Flagged, and mark real ones as fine.
- [ ] **Review** tab → **Rebuild heatmap**. Otherwise it builds itself within an hour.
- [ ] Look at the Review table. Every row should show real counts.

## 5. Quick checks on the live site (5 minutes)

- [ ] Sign up a fitness account, record or add a short activity, open it, give kudos from a second account.
- [ ] Settings → Your data downloads a zip.
- [ ] Clubs → make a club, add an event, answer Going.
- [ ] Routes → Popular and Heatmap open. Import a small GPX file as a route.
- [ ] Menu → Year in Sport shows your year.
- [ ] A fitness account can't open any college page or API (the portal's admin dashboard rejects it).

## 6. If something goes wrong

- Render → the service → Events → **Rollback** to the deploy before. Netlify → Deploys → pick the previous one →
  **Publish deploy**.
- The fitness collections all start with `fit` and are separate from the college data. Rolling the code back
  leaves them in place, harmlessly.

## What is not done yet

Step 6 of the original plan (segments, leaderboards, challenges and badges) and step 7 (challenge admin, more
notifications) are postponed by the owner (17 Dec 2026). The Challenges menu item says they're coming. Deploying
without them is fine.
