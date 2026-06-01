const chokidar = require("chokidar");
const path = require("node:path");
const fs = require("node:fs/promises");
require("dotenv").config({ path: ".env.local" });
require("dotenv").config();
const { uploadToDoodStream, uploadToMixDrop } = require("./uploaders");
const { fetchAniListMetadata } = require("./anilist");
const { insertVideo } = require("./mongodb");

const watchDir = path.resolve(process.env.ANIME_WATCH_DIR || "/external/anime");
const processing = new Set();

console.log(`LoopStream watcher starting.`);
console.log(`Watching folder: ${watchDir}`);

const watcher = chokidar.watch(watchDir, {
  ignored: /(^|[/\\])\../,
  ignoreInitial: true,
  persistent: true,
  awaitWriteFinish: {
    stabilityThreshold: Number(process.env.WATCH_STABILITY_MS || 5000),
    pollInterval: 1000
  }
});

watcher.on("add", filePath => {
  processNewFile(filePath).catch(error => {
    console.error(`Workflow failed for ${filePath}: ${error.message}`);
  });
});

watcher.on("error", error => {
  console.error(`Watcher error: ${error.message}`);
});

async function processNewFile(filePath) {
  if (processing.has(filePath)) return;
  processing.add(filePath);

  try {
    console.log(`File detected: ${filePath}`);
    await ensureFileIsReadable(filePath);

    console.log("Uploading to MixDrop and DoodStream...");
    const [mixdropEmbed, doodstreamEmbed] = await Promise.all([
      uploadToMixDrop(filePath),
      uploadToDoodStream(filePath)
    ]);
    console.log(`MixDrop link received: ${mixdropEmbed}`);
    console.log(`DoodStream link received: ${doodstreamEmbed}`);

    const animeTitle = titleFromFileName(filePath);
    console.log(`Fetching AniList metadata for: ${animeTitle}`);
    const metadata = await fetchAniListMetadata(animeTitle);
    console.log(`Metadata fetched: ${metadata.title}`);

    const document = {
      title: metadata.title,
      genre: metadata.genre,
      trailer: metadata.trailerUrl,
      embeds: {
        mixdrop: mixdropEmbed,
        doodstream: doodstreamEmbed
      },
      metadata: {
        anilist_id: metadata.anilistId,
        release_year: metadata.year,
        episodes: metadata.episodes,
        added_at: new Date().toISOString()
      }
    };

    const insertedId = await insertVideo(document);
    console.log(`DB insert complete: ${insertedId}`);
  } finally {
    processing.delete(filePath);
  }
}

async function ensureFileIsReadable(filePath) {
  const stats = await fs.stat(filePath);
  if (!stats.isFile()) throw new Error("Detected path is not a file.");
  if (stats.size === 0) throw new Error("Detected file is empty.");
}

function titleFromFileName(filePath) {
  const baseName = path.basename(filePath, path.extname(filePath));
  return baseName
    .replace(/\[[^\]]*]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[._-]+/g, " ")
    .replace(/\b(1080p|720p|480p|2160p|x264|x265|hevc|aac|web|bluray|episode|ep|s\d+e\d+)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}
