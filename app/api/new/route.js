import { getVideos } from "@/lib/catalogue";

export async function GET() {
  const videos = await getVideos({ sort: "new" });
  return Response.json(videos.slice(0, 24));
}
