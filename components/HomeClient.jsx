"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import SiteShell from "./SiteShell";
import VideoGrid from "./VideoGrid";

export default function HomeClient({ initialData }) {
  const heroItems = initialData.featured.length ? initialData.featured : initialData.videos.slice(0, 3);
  const [active, setActive] = useState(0);
  const hero = heroItems[active] || initialData.videos[0];

  const sections = useMemo(() => [
    ["Trending", initialData.trending],
    ["New Releases", initialData.newest],
    ["Classics", initialData.classics]
  ], [initialData]);

  return (
    <SiteShell showSidebar>
      {hero && (
        <section className="hero" style={{ backgroundImage: `linear-gradient(90deg, rgba(0,0,0,.82), rgba(0,0,0,.32)), url(${hero.bannerUrl})` }}>
          <div className="hero-copy">
            <p>Featured anime</p>
            <h1>{hero.title}</h1>
            <p>{hero.year} / {hero.genre.join(", ")} / {Number(hero.views || 0).toLocaleString()} views</p>
            <div className="hero-actions">
              <Link className="primary-action" href={`/watch/${hero._id}`}>Watch now</Link>
              {hero.trailerUrl && <a className="secondary-action" href={hero.trailerUrl} target="_blank" rel="noreferrer">Trailer</a>}
              <Link className="secondary-action" href="/catalogue">Browse catalogue</Link>
            </div>
          </div>
          <div className="carousel-dots" aria-label="Hero carousel">
            {heroItems.map((item, index) => (
              <button
                key={item._id}
                className={index === active ? "active" : ""}
                type="button"
                aria-label={`Show ${item.title}`}
                onClick={() => setActive(index)}
              />
            ))}
          </div>
        </section>
      )}

      {sections.map(([title, videos]) => (
        <section className="content-section" key={title}>
          <div className="section-heading">
            <h2>{title}</h2>
            <Link href="/catalogue">View all</Link>
          </div>
          <VideoGrid videos={videos} />
        </section>
      ))}

      <section className="content-section">
        <div className="section-heading">
          <h2>Full Catalogue</h2>
          <Link href="/catalogue">Filters</Link>
        </div>
        <VideoGrid videos={initialData.videos} ads />
      </section>
    </SiteShell>
  );
}
