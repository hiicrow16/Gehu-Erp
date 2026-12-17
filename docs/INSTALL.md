# Running the portal on your computer

## What you need

- Node.js 20 or newer
- MongoDB: a local server (`mongodb://127.0.0.1:27017/...`) or a MongoDB Atlas connection string. **Use a separate database for testing, never the live one.**

## First time

```powershell
cd Backend
npm install
copy .env.local.example .env.local
```

Edit `Backend/.env.local` and set at least:

- `MONGODB_URI` pointing at a **test** database, for example `mongodb://127.0.0.1:27017/gehu_local`
- `JWT_SECRET`: a long random string (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`)
- `ADMIN_SEED_USERNAME` and `ADMIN_SEED_PASSWORD` for your first admin login

Everything else is optional; blank values use safe defaults (see the table in `README.md`).

Create the admin login once:

```powershell
npm run seed:admin
```

## Every day

From the project folder (not `Backend`):

```powershell
npm run dev
```

- Website: http://localhost:5500 (the pages show a green "LOCAL BACKEND" tag)
- API: http://localhost:5000 (restarts by itself when you edit backend files)
- Ctrl+C stops both.

Sign in as admin, then set up in this order so every module has what it needs: departments → courses → subjects (with semester) → teachers (assign subjects) → students (one by one, or **Import Students** with a CSV).

## Before putting changes live

1. Run the site locally and try the screens you changed.
2. Review the changes (`git diff`).
3. Only then commit and push: Netlify (website) and Render (API) deploy from `main` automatically.

New `.env` settings must also be added in Render's dashboard; anything left out uses its default.
