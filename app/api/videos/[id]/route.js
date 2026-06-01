import { getVideoById } from "@/lib/catalogue";

export async function GET(request, { params }) {
  const { id } = await params;
  const video = await getVideoById(id);
  return video ? Response.json(video) : Response.json({ error: "Video not found" }, { status: 404 });
}
