const express = require("express");
const { MongoClient, ObjectId } = require("mongodb");

const app = express();
app.use(express.json());

let cachedClient;
let cachedDb;

const sampleVideos = [
  {
    _id: "sample-aot",
    title: "Attack on Titan",
    year: 2013,
    genre: ["Action", "Drama"],
    tags: ["Titans", "Survival"],
    embedUrl: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
    mirrors: {
      vidcloud: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
      mixdrop: "",
      doodstream: ""
    },
    downloadUrl: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
    bannerUrl: "https://images.unsplash.com/photo-1618336753974-aae8e04506aa?auto=format&fit=crop&w=1600&q=80",
    posterUrl: "https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?auto=format&fit=crop&w=800&q=80",
    views: 904321,
    uploadedAt: "2026-05-20T10:00:00.000Z",
    featured: true
  }
];

async function getCollection() {
  if (!process.env.MONGODB_URI) return null;
  cachedClient = cachedClient || new MongoClient(process.env.MONGODB_URI);
  await cachedClient.connect();
  cachedDb = cachedDb || cachedClient.db(process.env.MONGODB_DB || "loopstream");
  return cachedDb.collection(process.env.MONGODB_VIDEOS_COLLECTION || "videos");
}

function normalize(video) {
  const mirrors = normalizeMirrors(video);

  return {
    ...video,
    _id: String(video._id),
    genre: Array.isArray(video.genre) ? video.genre : [video.genre].filter(Boolean),
    tags: Array.isArray(video.tags) ? video.tags : [video.tags].filter(Boolean),
    mirrors,
    embedUrl: mirrors.vidcloud || mirrors.mixdrop || mirrors.doodstream || video.embedUrl || ""
  };
}

function normalizeMirrors(video) {
  const mirrors = video.mirrors || {};
  return {
    vidcloud: mirrors.vidcloud || video.vidcloudUrl || video.embedUrl || "",
    mixdrop: mirrors.mixdrop || video.mixdropUrl || "",
    doodstream: mirrors.doodstream || video.doodstreamUrl || ""
  };
}

function fallbackVideos() {
  return sampleVideos.map(normalize);
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true, service: "loopstream-api" });
});

app.get("/api/videos", async (req, res) => {
  try {
    const collection = await getCollection();
    if (!collection) return res.json(fallbackVideos());

    const videos = await collection.find({}).sort({ title: 1 }).toArray();
    return res.json(videos.map(normalize));
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

app.get("/api/videos/:id", async (req, res) => {
  try {
    const collection = await getCollection();
    if (!collection) {
      const video = fallbackVideos().find(item => item._id === req.params.id);
      return video ? res.json(video) : res.status(404).json({ error: "Video not found" });
    }

    const query = ObjectId.isValid(req.params.id) ? { _id: new ObjectId(req.params.id) } : { _id: req.params.id };
    const video = await collection.findOne(query);
    return video ? res.json(normalize(video)) : res.status(404).json({ error: "Video not found" });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

app.post("/api/videos/:id/view", async (req, res) => {
  try {
    const collection = await getCollection();
    if (!collection) return res.json({ ok: true, mode: "demo" });

    const query = ObjectId.isValid(req.params.id) ? { _id: new ObjectId(req.params.id) } : { _id: req.params.id };
    const result = await collection.findOneAndUpdate(query, { $inc: { views: 1 } }, { returnDocument: "after" });
    return result ? res.json({ ok: true, views: result.views }) : res.status(404).json({ error: "Video not found" });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

app.get("/api/trending", async (req, res) => {
  try {
    const collection = await getCollection();
    if (!collection) return res.json(fallbackVideos().sort((a, b) => b.views - a.views));

    const videos = await collection.find({}).sort({ views: -1 }).limit(24).toArray();
    return res.json(videos.map(normalize));
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

app.get("/api/new", async (req, res) => {
  try {
    const collection = await getCollection();
    if (!collection) return res.json(fallbackVideos().sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt)));

    const videos = await collection.find({}).sort({ uploadedAt: -1, _id: -1 }).limit(24).toArray();
    return res.json(videos.map(normalize));
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

module.exports = app;
