"use client";

import { useMemo, useState } from "react";
import SiteShell from "./SiteShell";
import VideoGrid from "./VideoGrid";

export default function CatalogueClient({ initialVideos }) {
  const [filters, setFilters] = useState({ search: "", genre: "", year: "", tag: "", sort: "popular" });
  const genres = [...new Set(initialVideos.flatMap(video => video.genre))].sort();
  const years = [...new Set(initialVideos.map(video => video.year))].sort((a, b) => b - a);
  const tags = [...new Set(initialVideos.flatMap(video => video.tags))].sort();

  const videos = useMemo(() => {
    const search = filters.search.toLowerCase();
    return initialVideos
      .filter(video => !filters.genre || video.genre.includes(filters.genre))
      .filter(video => !filters.year || Number(video.year) === Number(filters.year))
      .filter(video => !filters.tag || video.tags.includes(filters.tag))
      .filter(video => !search || [video.title, ...video.genre, ...video.tags].join(" ").toLowerCase().includes(search))
      .sort((a, b) => {
        if (filters.sort === "new") return new Date(b.uploadedAt) - new Date(a.uploadedAt);
        if (filters.sort === "title") return a.title.localeCompare(b.title);
        return Number(b.views || 0) - Number(a.views || 0);
      });
  }, [filters, initialVideos]);

  function update(event) {
    setFilters(current => ({ ...current, [event.target.name]: event.target.value }));
  }

  return (
    <SiteShell showSidebar>
      <section className="catalogue-header">
        <h1>Catalogue</h1>
        <p>Instant search across MongoDB-powered anime metadata.</p>
      </section>
      <form className="filter-bar">
        <input name="search" value={filters.search} onChange={update} placeholder="Search title, genre, or tag" />
        <select name="genre" value={filters.genre} onChange={update}>
          <option value="">All genres</option>
          {genres.map(genre => <option key={genre}>{genre}</option>)}
        </select>
        <select name="year" value={filters.year} onChange={update}>
          <option value="">Any year</option>
          {years.map(year => <option key={year}>{year}</option>)}
        </select>
        <select name="tag" value={filters.tag} onChange={update}>
          <option value="">All tags</option>
          {tags.map(tag => <option key={tag}>{tag}</option>)}
        </select>
        <select name="sort" value={filters.sort} onChange={update}>
          <option value="popular">Popularity</option>
          <option value="new">New uploads</option>
          <option value="title">Title</option>
        </select>
      </form>
      <VideoGrid videos={videos} ads />
    </SiteShell>
  );
}
