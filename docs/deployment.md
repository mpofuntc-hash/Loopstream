# LoopStream Deployment Automation

This repository is ready for Vercel import as a Next.js frontend with Node.js serverless API routes.

## 1. GitHub repository

Initialize and push the repository:

```bash
git init
git add .
git commit -m "Prepare LoopStream for Vercel deployment"
git branch -M main
git remote add origin https://github.com/YOUR_ORG/loopstream.git
git push -u origin main
```

The repository includes:

- `package.json` with development, lint, build, database bootstrap, and deployment-check scripts.
- `.gitignore` for local build output, dependencies, logs, and environment files.
- `vercel.json` for the Express serverless API rewrite.
- `.env.example` with all required production placeholders.
- `.github/workflows/ci.yml` to lint and build on pushes and pull requests to `main`.

## 2. Vercel deployment

1. In Vercel, choose **Add New Project** and import the GitHub repository.
2. Framework preset: **Next.js**.
3. Build command: `npm run build`.
4. Install command: `npm ci`.
5. Output directory: leave blank for Next.js.
6. Production branch: `main`.

After the GitHub project is linked, Vercel auto-deploys every push to `main`. Pull requests receive preview deployments automatically.

## 3. Environment variables

Add these variables in Vercel Project Settings > Environment Variables for Production, Preview, and Development as needed:

```text
MONGODB_URI=mongodb+srv://USER:PASSWORD@cluster.mongodb.net/loopstream
MONGODB_DB=loopstream
MONGODB_VIDEOS_COLLECTION=videos
MONGODB_USERS_COLLECTION=users
ANILIST_API_KEY=your-anilist-api-key-if-used
ADSENSE_CLIENT_ID=ca-pub-your-google-adsense-client-id
NEXT_PUBLIC_SITE_URL=https://loopstream.net
NEXT_PUBLIC_ADSENSE_CLIENT=ca-pub-your-google-adsense-client-id
NEXT_PUBLIC_ADSENSE_CLIENT_ID=ca-pub-your-google-adsense-client-id
NEXT_PUBLIC_ANILIST_API_KEY=your-public-anilist-key-if-your-plan-requires-one
```

`MONGODB_URI` must stay backend-only. The frontend reads catalogue data through `/api/videos`, `/api/trending`, and `/api/new`, so the database connection string is never exposed to browsers.

`ADSENSE_CLIENT_ID` is supported for backend/build-time configuration. `NEXT_PUBLIC_ADSENSE_CLIENT` or `NEXT_PUBLIC_ADSENSE_CLIENT_ID` exposes the same AdSense publisher ID to the browser, which is expected for ad tags.

## 4. MongoDB Atlas bootstrap

1. Create a MongoDB Atlas cluster.
2. Add the Vercel outbound IP policy you need, or allow access from deployment environments according to your security policy.
3. Create a database user with read/write access to the `loopstream` database.
4. Put the connection string in `MONGODB_URI`.
5. Locally, copy `.env.example` to `.env.local` and fill in real values.
6. Run:

```bash
npm run db:bootstrap
```

The bootstrap script creates or verifies:

- `videos` collection.
- `users` collection.
- Indexes for title, newest uploads, trending views, and user email.
- Two sample anime catalogue entries with MixDrop and DoodStream mirror links.

To insert real authorized titles with AniList metadata:

```bash
npm run add-anime -- --title "Anime title" --mixdrop "https://mixdrop.example/e/123" --doodstream "https://dood.example/e/123" --download "https://provider.example/download/123" --verify
```

## 5. Domain and mirror domains

In Vercel Project Settings > Domains, add:

- `loopstream.net`
- `www.loopstream.net`
- `loopstream.xyz`
- `loopstream.io`

For an apex domain such as `loopstream.net`, set the DNS `A` record to Vercel's apex address:

```text
Type: A
Name: @
Value: 76.76.21.21
```

For `www` and mirror subdomains, use a CNAME:

```text
Type: CNAME
Name: www
Value: cname.vercel-dns.com
```

For separate mirror apex domains such as `loopstream.xyz` and `loopstream.io`, add each domain in Vercel and set each apex `A` record to `76.76.21.21`. Set `NEXT_PUBLIC_SITE_URL` to the canonical production domain, usually `https://loopstream.net`.

## 6. Production verification

After deployment, check:

```bash
npm run deploy:check
```

Then verify in the browser:

- `/catalogue` renders MongoDB videos instead of sample fallback entries.
- `/watch/:id` displays title, banner/poster, trailer link, tags, year, and view count.
- Mirror buttons switch between MixDrop and DoodStream iframe embeds.
- `/disclaimer`, `/dmca`, `/terms`, and `/privacy` are reachable.
- AdSense tags are visible in production page source and no more than 3-4 ad slots render per page.

## 7. AdSense production checklist

1. Add `loopstream.net` in Google AdSense.
2. Wait for domain approval.
3. Set `ADSENSE_CLIENT_ID`, `NEXT_PUBLIC_ADSENSE_CLIENT`, and `NEXT_PUBLIC_ADSENSE_CLIENT_ID` in Vercel.
4. Replace placeholder ad slot IDs in the app with your real AdSense slot IDs.
5. Redeploy production.

Only publish video links you own, license, or have permission to distribute.
