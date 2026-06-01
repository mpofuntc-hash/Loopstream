import Link from "next/link";

export default function VideoCard({ video }) {
  return (
    <article className="video-card">
      <Link href={`/watch/${video._id}`} aria-label={`Watch ${video.title}`}>
        <img src={video.posterUrl || video.bannerUrl} alt="" loading="lazy" />
        <div className="card-body">
          <h3>{video.title}</h3>
          <p>{video.year} / {video.genre.join(", ")}</p>
          <div className="tag-row">
            {video.tags.slice(0, 3).map(tag => <span key={tag}>{tag}</span>)}
          </div>
        </div>
      </Link>
      {video.trailerUrl && (
        <a className="trailer-link" href={video.trailerUrl} target="_blank" rel="noreferrer">
          Watch trailer
        </a>
      )}
    </article>
  );
}
