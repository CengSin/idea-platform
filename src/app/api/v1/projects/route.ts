import { NextResponse } from "next/server";
import { publicCards, studioFor } from "@/lib/studio";
import { lastActivityAt, projectStatus } from "@/lib/projects";
import { readShowcase } from "@/lib/store";

export const dynamic = "force-dynamic";
export async function GET() {
  const doc = await readShowcase();
  const cards = publicCards(doc);
  const repos = new Map(studioFor(doc).items.map((i) => [i.id, i.repo]));
  const projects = cards
    .filter((c) => c.kind === "project")
    .map((c) => {
      const p = doc.projects.find((x) => x.id === repos.get(c.id))!;
      return {
        name: c.title,
        repo: p.fullName,
        url: c.url,
        homepage: c.homepage ?? null,
        pitch: c.text,
        cover: c.cover,
        language: p.language ?? null,
        stars: p.stars,
        status: projectStatus(p),
        last_activity_at: lastActivityAt(p),
        commits_30d: p.activity?.commits30d ?? 0,
        weekly_commits: p.activity?.weekly ?? [],
        imagination: null,
      };
    });
  const { owner } = doc;
  return NextResponse.json(
    {
      owner: owner ? { login: owner.login, name: owner.name, url: owner.url } : null,
      synced_at: doc.syncedAt ?? null,
      featured: projects.slice(0, 6),
      building: projects.slice(6).filter((p) => p.status === "active"),
      others: projects.slice(6).filter((p) => p.status !== "active"),
      items: cards,
    },
    { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" } },
  );
}
