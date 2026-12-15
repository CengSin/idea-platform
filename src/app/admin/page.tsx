import { requireOwner } from "@/lib/auth";
import { ownerView } from "@/lib/owner";
import { readShowcase } from "@/lib/store";
import StudioBoard from "./StudioBoard";
import "./studio.css";

export const metadata = { title: "管理", robots: { index: false } };
export default async function Admin() {
  await requireOwner();
  return <StudioBoard initial={ownerView(await readShowcase())} />;
}
