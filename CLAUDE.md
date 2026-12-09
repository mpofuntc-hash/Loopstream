# Loopstream

Guidance for Claude Code in this repository. GitHub Copilot follows the same rules in `.github/copilot-instructions.md`.

## What it is
Loopstream: an anime streaming website with a MongoDB catalogue, Firebase auth, AdSense and an upload watcher. Identical code to loop-stream13.

## Stack
Next.js 15, React 18, Express (watcher), Firebase, MongoDB, ESLint 9. Deploy: Vercel.

## Runtime and package manager
- Runtime: Node.js >= 18 (`engines`), Node 26 installed
- Package manager: npm (package-lock.json)

## Commands (run from the repo root unless stated)
```powershell
# Install
npm ci

# Dev
npm run dev

# Build
npm run build

# Lint
npm run lint

# Check before deploy
npm run deploy:check

# Add anime
npm run add-anime

# Watcher
npm run watch:anime

# Bootstrap DB
npm run db:bootstrap
```

## Key folders
- `app/`: Next.js App Router (JSX): catalogue, watch, legal pages; `app/api/`: route handlers
- `components/`: UI (players, grids, auth panel, ad slots)
- `lib/`: catalogue, Firebase and MongoDB clients
- `scripts/`: catalogue and database scripts
- `watcher.js`, `uploaders.js`: upload folder watcher and host uploaders

## Conventions
- Keep one of Loopstream / loop-stream13; they are identical today.
- Never print, commit or guess secrets. `.env` files stay out of git; add new variable names to `.env.example` with empty values.
- Ask the owner before deleting files, changing behaviour users rely on, or pushing.

## Environment variables (names only; values live in `.env`, never in git)
Template: `.env.example` (copy it to `.env` and fill in the values).

- `ADSENSE_CLIENT_ID`
- `ANILIST_API_KEY`
- `ANIME_WATCH_DIR`
- `DOODSTREAM_UPLOAD_SERVER_URL`
- `MIXDROP_EMAIL`
- `MIXDROP_UPLOAD_URL`
- `MONGODB_DB`
- `MONGODB_URI`
- `MONGODB_USERS_COLLECTION`
- `MONGODB_VIDEOS_COLLECTION`
- `NEXT_PUBLIC_ADSENSE_CLIENT`
- `NEXT_PUBLIC_ADSENSE_CLIENT_ID`
- `NEXT_PUBLIC_ANILIST_API_KEY`
- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_SITE_URL`
- `WATCH_STABILITY_MS`

## Last worked on
- 2026-06-01: Add files via upload
