import { readShowcase } from "@/lib/store";
import { publicCards } from "@/lib/studio";
import Gallery from "./Gallery";

export const dynamic = "force-dynamic";
export default async function Home() {
  return <Gallery cards={publicCards(await readShowcase())} />;
}
