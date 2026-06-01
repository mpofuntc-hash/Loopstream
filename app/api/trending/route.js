import { getVideos } from "@/lib/catalogue";

export async function GET() {
  const videos = await getVideos({ sort: "popular" });
  return Response.json(videos.slice(0, 24));
}
