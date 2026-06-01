# LoopStream

LoopStream is a Next.js streaming catalogue for anime metadata, external embed links, MongoDB Atlas catalogue data,
Node.js/Express API routes on Vercel, optional Firebase Auth user features, and Google AdSense placements.

LoopStream does not host video files. Add streams by uploading authorized media to external providers, then saving the
VidCloud, MixDrop, and DoodStream embed links in MongoDB.

## Local setup

```bash
npm install
npm run dev
```

For deployment automation, GitHub setup, Vercel environment variables, MongoDB Atlas bootstrap, custom domains, and
production verification, see [`docs/deployment.md`](docs/deployment.md).

Copy `.env.example` to `.env.local` and fill in:

- `MONGODB_URI`, `MONGODB_DB`, and `MONGODB_VIDEOS_COLLECTION` for MongoDB Atlas.
- `MONGODB_USERS_COLLECTION` for optional user profiles and preferences.
- `ANILIST_API_KEY` if your AniList usage requires an API key.
- `NEXT_PUBLIC_SITE_URL` for local or deployed verification.
- `ADSENSE_CLIENT_ID`, `NEXT_PUBLIC_ADSENSE_CLIENT`, or `NEXT_PUBLIC_ADSENSE_CLIENT_ID` for Google AdSense.
- `NEXT_PUBLIC_FIREBASE_*` values only if optional user favorites or notifications are enabled.

Without MongoDB configured, LoopStream uses sample catalogue entries so the UI can still be previewed.

## Hosting and backend

- Frontend: React/Next.js, ready for Vercel deployment.
- Backend: Node.js + Express serverless API in `api/index.js`, routed by `vercel.json`.
- Database: MongoDB Atlas `videos` collection.
- Video hosting: external VidCloud, MixDrop, and DoodStream embed/download links only.

## API endpoints

- `GET /api/videos` returns all catalogue entries.
- `GET /api/videos/:id` returns one catalogue entry.
- `POST /api/videos/:id/view` increments views.
- `GET /api/trending` returns entries sorted by views.
- `GET /api/new` returns latest uploads.

## MongoDB videos collection

```json
{
  "title": "Attack on Titan",
  "year": 2013,
  "genre": ["Action", "Drama"],
  "tags": ["Titans", "Survival"],
  "embedUrl": "Default VidCloud embed link",
  "mirrors": {
    "vidcloud": "VidCloud embed link",
    "mixdrop": "MixDrop embed link",
    "doodstream": "DoodStream embed link"
  },
  "downloadUrl": "External link",
  "bannerUrl": "AniList poster or banner",
  "posterUrl": "AniList poster or banner",
  "trailerUrl": "YouTube trailer",
  "views": 0,
  "uploadedAt": "2026-05-29T00:00:00.000Z",
  "featured": true,
  "classic": false
}
```

Optional user data can live in a `users` collection for favorites and notification preferences.

## Automated anime import

The importer fetches metadata from AniList and inserts a MongoDB catalogue document using the mirror links you provide.

```bash
npm run add-anime -- --title "Anime title" --vidcloud "https://vidcloud.example/embed/123" --mixdrop "https://mixdrop.example/e/123" --doodstream "https://dood.example/e/123" --download "https://provider.example/download/123"
```

To create the MongoDB Atlas collections and seed sample mirror entries:

```bash
npm run db:bootstrap
```

If values are omitted, the script prompts for them:

```bash
npm run add-anime
```

Useful options:

- `--featured` marks the entry for the homepage hero carousel.
- `--vidcloud`, `--mixdrop`, and `--doodstream` set the stream mirrors. VidCloud is treated as the default.
- `--embed` still works as an alias for the default VidCloud link.
- `--skip-backups` skips backup mirror prompts.
- `--collection videos` overrides the MongoDB collection name.
- `--dry-run` prints the document after AniList lookup without inserting it.
- `--verify` calls `${NEXT_PUBLIC_SITE_URL}/api/videos/:id` after insert to confirm the frontend API can see it.
- `--site-url https://your-site.vercel.app` overrides `NEXT_PUBLIC_SITE_URL` for verification.

The frontend reads catalogue data dynamically from MongoDB, so newly inserted entries appear in the catalogue after the
next page load. The stream page shows a mirror selector with VidCloud first, then MixDrop and DoodStream backups.

## Publishing workflow

1. Upload authorized anime media to VidCloud, MixDrop, and DoodStream.
2. Copy the provider embed links and optional download link.
3. Run `npm run add-anime` to fetch AniList metadata and insert into MongoDB.
4. Deploy to Vercel with the same environment variables.
5. Confirm AdSense slot IDs before production traffic.

Only add media that you own, license, or have permission to distribute.

## Legal pages

LoopStream includes Disclaimer, DMCA Takedown, Terms of Service, and Privacy Policy pages. Update their text and contact
handling before production use.
