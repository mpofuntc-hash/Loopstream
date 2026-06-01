import StreamClient from "@/components/StreamClient";
import { getRelatedVideos, getVideoById } from "@/lib/catalogue";

export const dynamic = "force-dynamic";

export default async function WatchPage({ params }) {
  const { id } = await params;
  const video = await getVideoById(id);
  const related = video ? await getRelatedVideos(video) : [];
  return <StreamClient video={video} related={related} />;
}
