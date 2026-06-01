import CatalogueClient from "@/components/CatalogueClient";
import { getVideos } from "@/lib/catalogue";

export const dynamic = "force-dynamic";

export default async function CataloguePage() {
  const videos = await getVideos();
  return <CatalogueClient initialVideos={videos} />;
}
