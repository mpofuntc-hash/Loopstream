"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import videojs from "video.js";
import "video.js/dist/video-js.css";
import AdSlot from "./AdSlot";
import SiteShell from "./SiteShell";
import VideoCard from "./VideoCard";

export default function StreamClient({ video, related }) {
  const videoRef = useRef(null);
  const playerRef = useRef(null);
  const mirrors = useMemo(() => getAvailableMirrors(video), [video]);
  const [activeMirror, setActiveMirror] = useState("vidcloud");
  const selectedMirror = mirrors.find(mirror => mirror.key === activeMirror) || mirrors[0];
  const activeEmbedUrl = selectedMirror?.url || video?.embedUrl || "";
  const useIframe = activeEmbedUrl && !isDirectVideoUrl(activeEmbedUrl);

  useEffect(() => {
    setActiveMirror(mirrors[0]?.key || "vidcloud");
  }, [mirrors]);

  useEffect(() => {
    if (!video) return;
    fetch(`/api/videos/${video._id}/view`, { method: "POST" }).catch(() => {});
  }, [video]);

  useEffect(() => {
    if (playerRef.current) {
      playerRef.current.dispose();
      playerRef.current = null;
    }
    if (!video || !videoRef.current || useIframe) return;

    playerRef.current = videojs(videoRef.current, {
      controls: true,
      responsive: true,
      fluid: true,
      preload: "metadata",
      sources: [{ src: activeEmbedUrl, type: activeEmbedUrl?.includes(".mpd") ? "application/dash+xml" : "application/x-mpegURL" }]
    });

    return () => {
      if (playerRef.current) {
        playerRef.current.dispose();
        playerRef.current = null;
      }
    };
  }, [video, useIframe, activeEmbedUrl]);

  if (!video) {
    return (
      <SiteShell>
        <section className="not-found">
          <h1>Title not found</h1>
          <Link href="/catalogue">Return to catalogue</Link>
        </section>
      </SiteShell>
    );
  }

  return (
    <SiteShell showSidebar>
      <section className="stream-page">
        <div className="player-frame">
          {useIframe ? (
            <iframe
              title={`${video.title} stream`}
              src={activeEmbedUrl}
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <video ref={videoRef} className="video-js vjs-big-play-centered" playsInline poster={video.bannerUrl} />
          )}
        </div>
        <aside className="metadata-panel">
          <p>Streaming now</p>
          <h1>{video.title}</h1>
          {mirrors.length > 0 && (
            <div className="mirror-selector" aria-label="Stream mirrors">
              {mirrors.map(mirror => (
                <button
                  key={mirror.key}
                  type="button"
                  className={selectedMirror?.key === mirror.key ? "active" : ""}
                  onClick={() => setActiveMirror(mirror.key)}
                >
                  {mirror.label}
                </button>
              ))}
            </div>
          )}
          <dl>
            <div><dt>Year</dt><dd>{video.year}</dd></div>
            <div><dt>Genre</dt><dd>{video.genre.join(", ")}</dd></div>
            <div><dt>Views</dt><dd>{Number(video.views || 0).toLocaleString()}</dd></div>
          </dl>
          <div className="tag-row">
            {video.tags.map(tag => <span key={tag}>{tag}</span>)}
          </div>
          {video.trailerUrl && (
            <a className="trailer-button" href={video.trailerUrl} target="_blank" rel="noreferrer">
              Watch trailer
            </a>
          )}
          {video.downloadUrl && (
            <a className="download-button" href={video.downloadUrl} target="_blank" rel="noreferrer">
              Download
            </a>
          )}
        </aside>
      </section>

      <AdSlot slot="1000000005" className="inline-ad" />

      <section className="content-section">
        <div className="section-heading">
          <h2>Related Titles</h2>
          <Link href="/catalogue">Browse more</Link>
        </div>
        <div className="video-grid compact-grid">
          {related.map(item => <VideoCard key={item._id} video={item} />)}
        </div>
      </section>
    </SiteShell>
  );
}

function isDirectVideoUrl(url) {
  return /\.(m3u8|mpd|mp4|webm|mov)(\?|#|$)/i.test(url);
}

function getAvailableMirrors(video) {
  if (!video) return [];

  const mirrors = video.mirrors || {};
  return [
    ["vidcloud", "VidCloud", mirrors.vidcloud || video.vidcloudUrl || video.embedUrl],
    ["mixdrop", "MixDrop", mirrors.mixdrop || video.mixdropUrl],
    ["doodstream", "DoodStream", mirrors.doodstream || video.doodstreamUrl]
  ]
    .filter(([, , url]) => Boolean(url))
    .map(([key, label, url]) => ({ key, label, url }));
}
