import { displayPitch, isPublicProject, publicSections } from "./projects.ts";
import type { Project, Showcase } from "./types.ts";

export interface Edition {
  projectIds?: string[];
  title: string;
  text: string;
  // Undefined follows GitHub, an empty string explicitly removes the website.
  homepage?: string;
  category?: "project" | "plugin";
  cover?: string;
  pinned?: boolean;
}
export interface Report {
  projects: { name: string; license: string; fit: string; gap: string }[];
  approach: string;
  features: string[];
  searchFailed: boolean;
}
export interface Item {
  // Private working notes, deliberately outside the publishable edition.
  concept?: {
    brief: string;
    keywords: string;
    report?: Report;
    copy?: { title: string; text: string };
    options: { label: string; prompt: string; src?: string }[];
  };
  id: string;
  repo?: string;
  suggestion?: "hide" | "restore";
  draft: Edition;
  live?: Edition;
  hidden?: boolean;
  revision: number;
  manual?: boolean;
  history: string[];
}
export interface Job {
  id: string;
  item?: string;
  task: "prepare" | "cover" | "command" | "research" | "preview" | "refresh" | "redraw";
  instruction: string;
  status: "queued" | "running" | "failed" | "done";
  started?: number;
  message?: string;
}
export interface Studio {
  items: Item[];
  jobs: Job[];
  preferences: string[];
  imageLimit: number;
  budget: number;
  usage: { month: string; images: number; cents: number };
  key?: string;
}
export interface Card extends Edition {
  id: string;
  kind: "idea" | "project";
  url?: string;
}
export const month = () => new Date().toISOString().slice(0, 7);
export const arts: Record<string, string> = {
  "my-face": "weather",
  "idea-platform": "code",
  "learning-coach": "book",
  oracle: "data",
  "baby-toy": "duck",
  "toubar-replace": "keys",
  "cengsin.github.io": "city",
  "develop-workflow": "plane",
  android_remote: "phone",
  "prompt-manager": "chat",
  contextawareresourcemanager: "chip",
  "coze-cli-skill": "shell",
  "crawl-online": "pointer",
  tickflow_realtime: "chart",
  "weread-reading-recommender": "books",
  "clawd-hands": "hands",
  "temporal-openclaw-research-agent": "lens",
  "docker-compose": "cubes",
  "fishaudio-mcp": "fish",
  "my-custom-mcp": "chain",
  algorithm: "knot",
  designpattern: "blocks",
  shiper: "boat",
  git_command_example: "fork",
  images: "landscapes",
  "my-blog": "pen",
  cengsin_github_io_bak: "folder",
  "graduation-project": "layers",
  check_password: "lock",
  sweepmine: "tile",
};
export function repoItem(p: Project, published = false): Item {
  const art = published ? arts[p.name.toLowerCase()] : undefined;
  const draft: Edition = {
    title: p.name,
    text: displayPitch(p),
    cover: typeof art === "string" ? "/art/" + art + ".webp" : undefined,
  };
  return {
    id: "repo:" + p.id,
    repo: p.id,
    draft,
    live: published ? structuredClone(draft) : undefined,
    history: draft.cover ? [draft.cover] : [],
    revision: 0,
    manual: !!p.tagline,
  };
}

export function categoryOf(it: Item) {
  if (!it.repo) return "idea";
  return (
    it.draft.category ??
    (/(?:^|[-_.])(skills?|plugins?|mcp)(?:$|[-_.])/i.test(it.repo.split("/").pop()!) ? "plugin" : "project")
  );
}

export function displayed(it: Item) {
  return !!it.live && !it.hidden;
}

function website(raw: string) {
  const value = raw.trim();
  if (!value) return "";
  if (value.length <= 2048 && /^https?:\/\/[^/\s]/i.test(value) && !/[\s\\]/.test(value)) {
    try {
      const url = new URL(value);
      if (!url.username && !url.password && url.hostname) return url.href;
    } catch {}
  }
  throw Error("在线地址需为有效的 http:// 或 https:// 地址");
}

export function repoWebsite(doc: Showcase, it: Item) {
  if (!it.repo) return undefined;
  const p = doc.projects.find((x) => x.id === it.repo);
  try {
    return p?.homepage ? website(p.homepage) : undefined;
  } catch {
    return undefined;
  }
}

// Discard retired fields once when loading a legacy document. Previously hidden
// excerpts must stay hidden as they become independent ideas.
export function migrateStudio(doc: Showcase) {
  if (!doc.studio) return;
  const items = doc.studio.items;
  for (const job of doc.studio.jobs) {
    if (job.task === "prepare" && items.some((it) => it.id === job.item && !it.repo)) job.task = "refresh";
  }
  for (const it of items) {
    const old = it as Item & { excerptOf?: string };
    if (old.excerptOf) {
      const parent = items.find((x) => x.id === old.excerptOf);
      if (!parent || !displayed(parent) || !available(doc, parent)) it.hidden = true;
      delete old.excerptOf;
    }
    for (const edition of [it.live, it.draft]) {
      if (edition) delete (edition as Edition & { links?: unknown }).links;
    }
  }
}

export function studioFor(doc: Showcase): Studio {
  if (doc.studio) return doc.studio;
  const { featured, building, others } = publicSections(doc);
  const repos = [...featured, ...building, ...others];
  const priority = Object.keys(arts);
  const index = (p: Project) => {
    const i = priority.indexOf(p.name.toLowerCase());
    return i < 0 ? 100 : i;
  };
  repos.sort((a, b) => index(a) - index(b));
  const items = repos.map((p) => repoItem(p, true));
  for (const p of doc.projects) {
    if (p.hidden && isPublicProject({ ...p, hidden: false })) items.push({ ...repoItem(p), hidden: true });
  }
  return (doc.studio = {
    items,
    jobs: [],
    preferences: [],
    imageLimit: 12,
    budget: 5,
    usage: { month: month(), images: 0, cents: 0 },
  });
}
export function available(doc: Showcase, it: Item): boolean {
  if (!it.repo) return true;
  return doc.projects.some((p) => p.id === it.repo && isPublicProject({ ...p, hidden: false }));
}
export function publicCards(doc: Showcase): Card[] {
  const visible = studioFor(doc).items.filter((it) => displayed(it) && available(doc, it));
  const projects = new Set(
    visible
      .filter((it) => it.repo && categoryOf({ ...it, draft: it.live! }) === "project")
      .map((it) => it.id),
  );
  return visible
    .map((it): Card => {
      const repo = doc.projects.find((p) => p.id === it.repo);
      const { title, text, cover, pinned, homepage } = it.live!;
      return {
        id: it.id,
        projectIds: repo ? undefined : it.live!.projectIds?.filter((id) => projects.has(id)),
        kind: repo ? "project" : "idea",
        title,
        text,
        cover,
        pinned,
        url: repo?.url,
        homepage: repo ? (homepage ?? repoWebsite(doc, it)) || undefined : undefined,
      };
    })
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
}
export function pending(it: Item) {
  return !it.live || JSON.stringify(it.live) !== JSON.stringify(it.draft);
}
export function enqueue(st: Studio, task: Job["task"], item?: string, instruction = "") {
  if (
    st.jobs.some(
      (j) =>
        ["queued", "running"].includes(j.status) &&
        j.task === task &&
        j.item === item &&
        (task === "preview" || !item ? j.instruction === instruction : true),
    )
  )
    return;
  st.jobs.unshift({ id: crypto.randomUUID(), item, task, instruction, status: "queued" });
  st.jobs = st.jobs.filter((j, i) => i < 60 || ["queued", "running"].includes(j.status));
}
export function reconcile(doc: Showcase, next: Project[]) {
  const st = studioFor(doc);
  const old = new Map(doc.projects.map((p) => [p.id, p]));
  const byNumber = new Map(next.filter((p) => p.githubId && !p.removedAt).map((p) => [p.githubId, p]));
  for (const it of st.items) {
    if (!it.repo) continue;
    const previous = old.get(it.repo);
    const incoming = previous?.githubId
      ? byNumber.get(previous.githubId)
      : next.find((p) => p.id === it.repo);
    if (incoming && incoming.id !== it.repo) {
      it.repo = incoming.id;
      if (!it.manual) it.draft.title = incoming.name;
      it.revision++;
    }
    if (!incoming || !isPublicProject(incoming)) it.hidden = true;
    else if (
      previous &&
      !it.manual &&
      !it.hidden &&
      previous.description !== incoming.description &&
      (st.key || process.env.OPENAI_API_KEY)
    ) {
      enqueue(st, "prepare", it.id);
    }
  }
  doc.projects = next;
  for (const p of next) {
    if (!isPublicProject(p) || st.items.some((x) => x.repo === p.id)) continue;
    const it = repoItem(p);
    if (st.items.some((x) => x.id === it.id)) it.id = crypto.randomUUID();
    st.items.push(it);
    if ((st.key || process.env.OPENAI_API_KEY) && !old.has(p.id)) enqueue(st, "prepare", it.id);
  }
}

export function edit(doc: Showcase, op: string, id: string, input: Partial<Edition>, revision: number) {
  const st = studioFor(doc);
  const it = st.items.find((x) => x.id === id);
  if (!it) throw Error("卡片不存在");
  if (it.revision !== revision) throw Error("卡片已更新，请重新打开");
  if (op === "hide") {
    it.hidden = true;
    delete it.suggestion;
    it.revision++;
    return;
  }
  if (!available(doc, it)) throw Error("来源仓库不可展示");
  if (op === "discard" && it.live) {
    it.draft = structuredClone(it.live);
    delete it.suggestion;
    it.revision++;
    return;
  }
  if (op !== "save" && op !== "publish") throw Error("未知操作");
  const title = String(input.title || "")
    .trim()
    .slice(0, 160);
  if (!title) throw Error("请写一句话");
  const cover =
    input.cover &&
    (it.history.includes(input.cover) || it.concept?.options.some((o) => o.src === input.cover))
      ? input.cover
      : undefined;
  const projectIds = !it.repo ? (input.projectIds ?? it.draft.projectIds) : undefined;
  if (
    projectIds &&
    (!Array.isArray(projectIds) ||
      projectIds.some(
        (id) =>
          !st.items.some(
            (p) =>
              p.id === id &&
              p.repo &&
              ((categoryOf(p) === "project" && available(doc, p)) || it.draft.projectIds?.includes(id)),
          ),
      ))
  )
    throw Error("目标项目不可用");
  it.draft = {
    projectIds: projectIds?.length ? [...new Set(projectIds)] : undefined,
    title,
    text: String(input.text || "")
      .trim()
      .slice(0, 500),
    homepage: it.repo && input.homepage !== undefined ? website(String(input.homepage)) : undefined,
    category:
      it.repo && (input.category === "plugin" || input.category === "project") ? input.category : undefined,
    cover,
    pinned: !!input.pinned,
  };
  it.revision++;
  if (it.concept?.copy && it.concept.copy.title === title && it.concept.copy.text === it.draft.text)
    delete it.concept.copy;
  it.manual = true;
  if (op === "publish") {
    it.live = structuredClone(it.draft);
    it.hidden = false;
    delete it.suggestion;
    const p = doc.projects.find((p) => p.id === it.repo);
    if (p) p.hidden = false;
  }
}

// Validate the entire selection before changing a card. Restore the last
// published edition when one exists, keeping unreviewed edits in draft.
export function batchVisibility(doc: Showcase, action: unknown, selected: unknown) {
  const items = studioFor(doc).items;
  if (
    (action !== "show" && action !== "hide") ||
    !Array.isArray(selected) ||
    !selected.length ||
    selected.length > items.length
  )
    throw Error("请选择有效的项目");
  const seen = new Set<string>();
  const targets = selected.map((entry) => {
    const it = items.find((x) => x.id === entry?.id);
    if (!it?.repo || seen.has(it.id) || !available(doc, it)) throw Error("请选择可管理的项目");
    if (it.revision !== entry.revision) throw Error("卡片已更新，请刷新后重新选择");
    seen.add(it.id);
    return it;
  });
  for (const it of targets) {
    if (action === "show") {
      it.live ??= structuredClone(it.draft);
      it.hidden = false;
      const p = doc.projects.find((p) => p.id === it.repo)!;
      p.hidden = false;
    } else it.hidden = true;
    delete it.suggestion;
    it.revision++;
  }
}
