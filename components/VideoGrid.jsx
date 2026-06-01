import AdSlot from "./AdSlot";
import VideoCard from "./VideoCard";

export default function VideoGrid({ videos, ads = false }) {
  if (!videos.length) return <p className="empty-state">No anime matches the current filters.</p>;

  const firstRow = videos.slice(0, 8);
  const remaining = videos.slice(8);

  return (
    <>
      <div className="video-grid">
        {firstRow.map(video => <VideoCard key={video._id} video={video} />)}
      </div>
      {ads && <AdSlot slot="1000000002" className="inline-ad" />}
      {remaining.length > 0 && (
        <div className="video-grid">
          {remaining.map(video => <VideoCard key={video._id} video={video} />)}
        </div>
      )}
    </>
  );
}
