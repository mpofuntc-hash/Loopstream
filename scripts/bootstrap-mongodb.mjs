import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MongoClient } from "mongodb";

loadEnvFile(".env.local");
loadEnvFile(".env");

const dbName = process.env.MONGODB_DB || "loopstream";
const videosCollectionName = process.env.MONGODB_VIDEOS_COLLECTION || "videos";
const usersCollectionName = process.env.MONGODB_USERS_COLLECTION || "users";

const sampleVideos = [
  {
    title: "LoopStream Sample: Neon Dawn",
    synopsis: "A deployment test entry with external mirror embeds and catalogue metadata.",
    year: 2026,
    genre: ["Action", "Sci-Fi"],
    tags: ["Sample", "Mirror Test", "Anime"],
    embedUrl: "https://mixdrop.example/e/sample-neon-dawn",
    mirrors: {
      vidcloud: "",
      mixdrop: "https://mixdrop.example/e/sample-neon-dawn",
      doodstream: "https://doodstream.example/e/sample-neon-dawn"
    },
    downloadUrl: "https://provider.example/download/sample-neon-dawn",
    bannerUrl: "https://images.unsplash.com/photo-1519608487953-e999c86e7455?auto=format&fit=crop&w=1600&q=80",
    posterUrl: "https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&w=800&q=80",
    trailerUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    views: 0,
    uploadedAt: new Date().toISOString(),
    featured: true,
    classic: false
  },
  {
    title: "LoopStream Sample: Spirit Signal",
    synopsis: "A second seed entry for testing catalogue grids and newest/trending API responses.",
    year: 2025,
    genre: ["Adventure", "Fantasy"],
    tags: ["Sample", "Fantasy", "Catalogue"],
    embedUrl: "https://doodstream.example/e/sample-spirit-signal",
    mirrors: {
      vidcloud: "",
      mixdrop: "https://mixdrop.example/e/sample-spirit-signal",
      doodstream: "https://doodstream.example/e/sample-spirit-signal"
    },
    downloadUrl: "https://provider.example/download/sample-spirit-signal",
    bannerUrl: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1600&q=80",
    posterUrl: "https://images.unsplash.com/photo-1518709268805-4e9042af2176?auto=format&fit=crop&w=800&q=80",
    trailerUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    views: 0,
    uploadedAt: new Date().toISOString(),
    featured: false,
    classic: false
  }
];

try {
  if (!process.env.MONGODB_URI) throw new Error("Missing MONGODB_URI.");

  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();

  const db = client.db(dbName);
  const existingCollections = await db.listCollections({}, { nameOnly: true }).toArray();
  const existingNames = new Set(existingCollections.map(collection => collection.name));

  if (!existingNames.has(videosCollectionName)) await db.createCollection(videosCollectionName);
  if (!existingNames.has(usersCollectionName)) await db.createCollection(usersCollectionName);

  const videos = db.collection(videosCollectionName);
  const users = db.collection(usersCollectionName);

  await videos.createIndex({ title: 1 });
  await videos.createIndex({ uploadedAt: -1 });
  await videos.createIndex({ views: -1 });
  await users.createIndex({ email: 1 }, { unique: true, sparse: true });

  for (const video of sampleVideos) {
    await videos.updateOne({ title: video.title }, { $setOnInsert: video }, { upsert: true });
  }

  console.log(`MongoDB bootstrap complete for database "${dbName}".`);
  console.log(`Collections ready: ${videosCollectionName}, ${usersCollectionName}.`);
  console.log(`Sample anime entries upserted: ${sampleVideos.length}.`);

  await client.close();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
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
    const value = stripQuotes(trimmed.slice(index + 1).trim());
    if (!process.env[key]) process.env[key] = value;
  }
}

function stripQuotes(value) {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}
