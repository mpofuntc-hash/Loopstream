import { ObjectId, getDb } from "./mongodb";
import { sampleVideos } from "./sampleData";

function normalizeVideo(video) {
  const mirrors = normalizeMirrors(video);

  return {
    ...video,
    _id: String(video._id),
    genre: Array.isArray(video.genre) ? video.genre : [video.genre].filter(Boolean),
    tags: Array.isArray(video.tags) ? video.tags : [video.tags].filter(Boolean),
    mirrors,
    embedUrl: mirrors.vidcloud || mirrors.mixdrop || mirrors.doodstream || video.embedUrl || "",
    uploadedAt: video.uploadedAt || video.createdAt || new Date().toISOString()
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

function sortByViews(a, b) {
  return Number(b.views || 0) - Number(a.views || 0);
}

function sortByNewest(a, b) {
  return new Date(b.uploadedAt || 0) - new Date(a.uploadedAt || 0);
}

function videosCollection(db) {
  return db.collection(process.env.MONGODB_VIDEOS_COLLECTION || "videos");
}

export async function getVideos(filters = {}) {
  try {
    const db = await getDb();
    if (!db) return filterVideos(sampleVideos, filters);

    const query = {};
    if (filters.genre) query.genre = filters.genre;
    if (filters.year) query.year = Number(filters.year);
    if (filters.tag) query.tags = filters.tag;
    if (filters.search) {
      const regex = new RegExp(String(filters.search).trim(), "i");
      query.$or = [{ title: regex }, { genre: regex }, { tags: regex }];
    }

    const sort =
      filters.sort === "new" ? { uploadedAt: -1, _id: -1 } :
      filters.sort === "popular" ? { views: -1, _id: -1 } :
      { title: 1 };

    const videos = await videosCollection(db).find(query).sort(sort).toArray();
    return videos.map(normalizeVideo);
  } catch {
    return filterVideos(sampleVideos, filters);
  }
}

export async function getVideoById(id) {
  const fallback = sampleVideos.find(video => video._id === id);

  try {
    const db = await getDb();
    if (!db) return fallback ? normalizeVideo(fallback) : null;

    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    const video = await videosCollection(db).findOne(query);
    return video ? normalizeVideo(video) : fallback ? normalizeVideo(fallback) : null;
  } catch {
    return fallback ? normalizeVideo(fallback) : null;
  }
}

export async function getCatalogueSnapshot() {
  const videos = await getVideos();
  return {
    videos,
    featured: videos.filter(video => video.featured).slice(0, 5),
    trending: [...videos].sort(sortByViews).slice(0, 8),
    newest: [...videos].sort(sortByNewest).slice(0, 8),
    classics: videos.filter(video => video.classic || Number(video.year) < 2010).slice(0, 8)
  };
}

export async function getRelatedVideos(video) {
  if (!video) return [];
  const videos = await getVideos();
  const tags = new Set(video.tags || []);
  return videos
    .filter(candidate => candidate._id !== video._id)
    .map(candidate => ({
      ...candidate,
      score: candidate.tags?.filter(tag => tags.has(tag)).length || 0
    }))
    .filter(candidate => candidate.score > 0)
    .sort((a, b) => b.score - a.score || Number(b.views || 0) - Number(a.views || 0))
    .slice(0, 4);
}

export function filterVideos(videos, filters = {}) {
  const search = String(filters.search || "").toLowerCase();
  return videos
    .map(normalizeVideo)
    .filter(video => !filters.genre || video.genre.includes(filters.genre))
    .filter(video => !filters.year || Number(video.year) === Number(filters.year))
    .filter(video => !filters.tag || video.tags.includes(filters.tag))
    .filter(video => {
      if (!search) return true;
      return [video.title, ...video.genre, ...video.tags].join(" ").toLowerCase().includes(search);
    })
    .sort(filters.sort === "new" ? sortByNewest : filters.sort === "popular" ? sortByViews : undefined);
}
