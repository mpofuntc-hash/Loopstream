import HomeClient from "@/components/HomeClient";
import { getCatalogueSnapshot } from "@/lib/catalogue";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const snapshot = await getCatalogueSnapshot();
  return <HomeClient initialData={snapshot} />;
}
