import { getVideos } from "@/lib/catalogue";

export async function GET() {
  const videos = await getVideos();
  return Response.json(videos);
}
