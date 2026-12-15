import { studioFor, available, month } from "./studio.ts";
import type { Showcase } from "./types.ts";

export function ownerView(doc: Showcase) {
  const st = studioFor(doc);
  return {
    items: st.items.filter((x) => available(doc, x)),
    jobs: st.jobs,
    preferences: st.preferences,
    imageLimit: st.imageLimit,
    budget: st.budget,
    usage: st.usage.month === month() ? st.usage : { month: month(), images: 0, cents: 0 },
    configured: Boolean(st.key || process.env.OPENAI_API_KEY?.trim()),
    envKey: !!process.env.OPENAI_API_KEY?.trim(),
    syncedAt: doc.syncedAt,
    privateCount: doc.projects.filter((p) => p.isPrivate).length,
  };
}
export type OwnerView = ReturnType<typeof ownerView>;
