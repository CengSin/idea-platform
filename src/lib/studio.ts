import { displayPitch, isPublicProject, publicSections } from "./projects.ts";
import type { Project, Showcase } from "./types.ts";

export interface Edition {
  title: string;
  text: string;
  links: string[];
  cover?: string;
  pinned?: boolean;
}
export interface Item {
  id: string;
  repo?: string;
  excerptOf?: string;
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
  task: "prepare" | "cover" | "command";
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
  homepage?: string;
  source?: string;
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
    links: [],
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

// Imported excerpts are existing public copy. They cease to be public with the original.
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
  for (const [i, name] of ["my-face", "baby-toy", "toubar-replace"].entries()) {
    const source = items.find((it) => it.repo === "cengsin/" + name);
    if (!source?.draft.text) continue;
    const draft = { title: source.draft.text, text: "", links: [source.id] };
    items.splice([1, 3, 5][i], 0, {
      id: "excerpt:" + name,
      excerptOf: source.id,
      draft,
      live: structuredClone(draft),
      revision: 0,
      history: [],
    });
  }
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
  const id = it.excerptOf || it.id;
  const repo = it.excerptOf ? studioFor(doc).items.find((x) => x.id === id)?.repo : it.repo;
  if (!repo) return !it.excerptOf;
  return doc.projects.some((p) => p.id === repo && isPublicProject({ ...p, hidden: false }));
}
export function publicCards(doc: Showcase): Card[] {
  const items = studioFor(doc).items;
  const shown = items.filter(
    (it) =>
      it.live &&
      !it.hidden &&
      available(doc, it) &&
      (!it.excerptOf || items.some((x) => x.id === it.excerptOf && x.live && !x.hidden)),
  );
  const ids = new Set(shown.map((x) => x.id));
  return shown
    .map((it): Card => {
      const repo = doc.projects.find((p) => p.id === it.repo);
      const { title, text, cover, pinned, links } = it.live!;
      return {
        id: it.id,
        kind: repo ? "project" : "idea",
        title,
        text,
        cover,
        pinned,
        links: links.filter((id) => ids.has(id)),
        url: repo?.url,
        homepage: repo?.homepage,
        source: it.excerptOf,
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
      (j) => ["queued", "running"].includes(j.status) && (item ? j.item === item : j.instruction === instruction),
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
    const incoming = previous?.githubId ? byNumber.get(previous.githubId) : next.find((p) => p.id === it.repo);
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
  const links = [...new Set(Array.isArray(input.links) ? input.links : [])].filter(
    (key) => key !== it.id && st.items.some((x) => x.id === key && available(doc, x)),
  );
  const cover = input.cover && it.history.includes(input.cover) ? input.cover : undefined;
  it.draft = {
    title,
    text: String(input.text || "")
      .trim()
      .slice(0, 500),
    links,
    cover,
    pinned: !!input.pinned,
  };
  it.revision++;
  it.manual = true;
  if (op === "publish") {
    it.live = structuredClone(it.draft);
    it.hidden = false;
    delete it.suggestion;
    const p = doc.projects.find((p) => p.id === it.repo);
    if (p) p.hidden = false;
    if (it.excerptOf && !it.draft.links.includes(it.excerptOf)) it.excerptOf = undefined;
  }
}
