import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { MongoClient } from "mongodb";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

loadEnvFile(".env.local");
loadEnvFile(".env");

const args = parseArgs(process.argv.slice(2));
const rl = createInterface({ input, output });

try {
  const title = args.title || await ask("Anime title");
  const mirrors = await collectMirrorLinks();
  const embedUrl = mirrors.vidcloud || mirrors.mixdrop || mirrors.doodstream;
  const downloadUrl = args.download || args["download-url"] || await ask("External download link", embedUrl);
  const metadata = await fetchAniListMetadata(title);
  const document = buildVideoDocument(metadata, { embedUrl, downloadUrl, mirrors });

  if (args["dry-run"]) {
    console.log(JSON.stringify(document, null, 2));
  } else {
    const insertedId = await insertIntoMongo(document);
    console.log(`Added "${document.title}" to LoopStream.`);
    console.log(`MongoDB _id: ${insertedId}`);
    console.log(`Default mirror: ${document.embedUrl}`);
    if (document.trailerUrl) console.log(`Trailer URL: ${document.trailerUrl}`);
    if (args.verify) await verifyFrontendEntry(insertedId, document.title);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  rl.close();
}

function loadEnvFile(fileName) {
  const filePath = resolve(process.cwd(), fileName);
  if (!existsSync(filePath)) return;

  const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const index = trimmed.indexOf("=");
    const key = trimmed.slice(0, index).trim();
    const rawValue = trimmed.slice(index + 1).trim();
    if (!process.env[key]) process.env[key] = stripQuotes(rawValue);
  }
}

function stripQuotes(value) {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}

function parseArgs(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith("--")) {
      result[key] = true;
    } else {
      result[key] = next;
      index += 1;
    }
  }
  return result;
}

async function ask(label, fallback = "") {
  const suffix = fallback ? ` (${fallback})` : "";
  const answer = await rl.question(`${label}${suffix}: `);
  return answer.trim() || fallback;
}

async function collectMirrorLinks() {
  const mirrors = {
    vidcloud: args.vidcloud || args["vidcloud-url"] || args.embed || args["embed-url"] || "",
    mixdrop: args.mixdrop || args["mixdrop-url"] || "",
    doodstream: args.doodstream || args["doodstream-url"] || ""
  };
  const hasAnyProvidedMirror = Boolean(mirrors.vidcloud || mirrors.mixdrop || mirrors.doodstream);
  const skipBackups = Boolean(args["skip-backups"] || args.skipBackups);

  if (!mirrors.vidcloud && !hasAnyProvidedMirror) mirrors.vidcloud = await ask("VidCloud embed link");
  if (!mirrors.mixdrop && !skipBackups) mirrors.mixdrop = await ask("MixDrop embed link", "");
  if (!mirrors.doodstream && !skipBackups) mirrors.doodstream = await ask("DoodStream embed link", "");

  if (!mirrors.vidcloud && !mirrors.mixdrop && !mirrors.doodstream) {
    throw new Error("At least one mirror link is required.");
  }

  return mirrors;
}

async function fetchAniListMetadata(title) {
  const query = `
    query ($search: String) {
      Media(search: $search, type: ANIME) {
        title { romaji english native }
        description(asHtml: false)
        startDate { year }
        genres
        tags { name rank isGeneralSpoiler isMediaSpoiler }
        bannerImage
        coverImage { extraLarge large }
        trailer { id site }
      }
    }
  `;

  const response = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: buildAniListHeaders(),
    body: JSON.stringify({ query, variables: { search: title } })
  });

  if (!response.ok) throw new Error(`AniList request failed: ${response.status} ${response.statusText}`);

  const payload = await response.json();
  if (payload.errors?.length) throw new Error(`AniList error: ${payload.errors[0].message}`);

  const media = payload.data?.Media;
  if (!media) throw new Error(`No AniList result found for "${title}"`);

  return {
    title: media.title.english || media.title.romaji || media.title.native || title,
    synopsis: media.description || "",
    year: media.startDate?.year || null,
    genre: media.genres || [],
    tags: (media.tags || [])
      .filter(tag => !tag.isGeneralSpoiler && !tag.isMediaSpoiler)
      .sort((a, b) => Number(b.rank || 0) - Number(a.rank || 0))
      .slice(0, 8)
      .map(tag => tag.name),
    bannerUrl: media.bannerImage || media.coverImage?.extraLarge || media.coverImage?.large || "",
    trailerUrl: buildTrailerUrl(media.trailer)
  };
}

function buildAniListHeaders() {
  const headers = { "content-type": "application/json", accept: "application/json" };
  if (process.env.ANILIST_API_KEY) headers.authorization = `Bearer ${process.env.ANILIST_API_KEY}`;
  return headers;
}

function buildTrailerUrl(trailer) {
  if (!trailer?.id) return "";
  if (String(trailer.site).toLowerCase() === "youtube") {
    return `https://www.youtube.com/watch?v=${trailer.id}`;
  }
  return "";
}

function buildVideoDocument(metadata, links) {
  return {
    title: metadata.title,
    synopsis: metadata.synopsis,
    year: metadata.year,
    genre: metadata.genre,
    tags: metadata.tags,
    embedUrl: links.embedUrl,
    mirrors: links.mirrors,
    downloadUrl: links.downloadUrl,
    bannerUrl: metadata.bannerUrl,
    posterUrl: metadata.bannerUrl,
    trailerUrl: metadata.trailerUrl,
    views: 0,
    uploadedAt: new Date().toISOString(),
    featured: Boolean(args.featured),
    classic: Number(metadata.year || 0) > 0 && Number(metadata.year) < 2010
  };
}

async function insertIntoMongo(document) {
  if (!process.env.MONGODB_URI) throw new Error("Missing MONGODB_URI.");

  const client = new MongoClient(process.env.MONGODB_URI);
  try {
    await client.connect();
    const db = client.db(process.env.MONGODB_DB || "loopstream");
    const collection = db.collection(args.collection || process.env.MONGODB_VIDEOS_COLLECTION || "videos");
    const result = await collection.insertOne(document);
    return result.insertedId;
  } finally {
    await client.close();
  }
}

async function verifyFrontendEntry(insertedId, expectedTitle) {
  const siteUrl = args["site-url"] || process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) {
    console.log("Skipped frontend verification: NEXT_PUBLIC_SITE_URL is not set.");
    return;
  }

  const url = new URL(`/api/videos/${insertedId}`, siteUrl);
  const response = await fetch(url);
  if (!response.ok) {
    console.log(`Frontend verification failed: ${response.status} ${response.statusText} at ${url}`);
    return;
  }

  const video = await response.json();
  if (video.title === expectedTitle) {
    console.log(`Frontend verification passed: ${video.title} is visible at ${url}`);
  } else {
    console.log(`Frontend verification warning: API returned "${video.title || "unknown"}" at ${url}`);
  }
}
