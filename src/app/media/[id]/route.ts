import { isOwner } from "@/lib/auth";
import { getImage, readShowcase } from "@/lib/store";
import { publicCards } from "@/lib/studio";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await isOwner()) && !publicCards(await readShowcase()).some((c) => c.cover === "/media/" + id))
    return new Response(null, { status: 404 });
  const image = await getImage(id);
  return image
    ? new Response(new Uint8Array(image), {
        headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store" },
      })
    : new Response(null, { status: 404 });
}
