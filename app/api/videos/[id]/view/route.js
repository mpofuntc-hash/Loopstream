import { ObjectId, getDb } from "@/lib/mongodb";

export async function POST(request, { params }) {
  const { id } = await params;
  const db = await getDb();

  if (!db) return Response.json({ ok: true, mode: "demo" });

  const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
  const result = await db.collection("videos").findOneAndUpdate(query, { $inc: { views: 1 } }, { returnDocument: "after" });

  return result
    ? Response.json({ ok: true, views: result.views })
    : Response.json({ error: "Video not found" }, { status: 404 });
}
