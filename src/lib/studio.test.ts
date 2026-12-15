import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { studioFor, publicCards, reconcile, edit, enqueue } from "./studio.ts";
import { reserve, runNext, seal } from "./agent.ts";
import { ownerView } from "./owner.ts";
import { getImage, readShowcase, mutateShowcase } from "./store.ts";
import { mergeRepos } from "./projects.ts";
import type { Project, Showcase } from "./types.ts";

const repo = (name: string, githubId: number): Project => ({
  name,
  githubId,
  id: "cengsin/" + name,
  fullName: "CengSin/" + name,
  url: "https://github.com/CengSin/" + name,
  description: "示例",
  topics: [],
  stars: 1,
  createdAt: "2026-01-01",
  pushedAt: "2026-01-01",
  isPrivate: false,
  isArchived: false,
  isFork: false,
  tagline: "",
  note: "confidential note",
  pinned: false,
  hidden: false,
});
const legacy = (): Showcase => ({
  version: 1,
  projects: [repo("my-face", 1), { ...repo("private", 2), isPrivate: true }],
});
test("existing excerpts follow visibility, new repos require review including on first sync", () => {
  const doc = legacy();
  reconcile(doc, [...doc.projects, repo("fresh", 3)]);
  const st = studioFor(doc);
  assert.deepEqual(
    publicCards(doc).map((c) => c.title),
    ["my-face", "示例"],
  );
  assert(!JSON.stringify(publicCards(doc)).includes("confidential"));
  assert(!st.items.some((i) => i.repo === "cengsin/private"));
  assert(st.items.some((i) => i.repo === "cengsin/fresh" && !i.live));
  reconcile(doc, [{ ...doc.projects[0], isPrivate: true }, ...doc.projects.slice(1)]);
  assert.deepEqual(publicCards(doc), []);
  const empty: Showcase = { version: 1, projects: [] };
  reconcile(empty, [repo("first", 4)]);
  assert.deepEqual(publicCards(empty), []);
});
test("approval is atomic, references to drafts disappear, stale revisions cannot publish", () => {
  const doc = legacy(),
    st = studioFor(doc);
  const a = st.items[0];
  st.items.push({ id: "unique", draft: { title: "new", text: "", links: [] }, revision: 0, history: [] });
  edit(doc, "save", a.id, { ...a.draft, title: "review", links: ["unique"] }, 0);
  assert.equal(publicCards(doc)[0].title, "my-face");
  assert.throws(() => edit(doc, "publish", a.id, a.draft, 0));
  edit(doc, "publish", a.id, a.draft, 1);
  assert.equal(publicCards(doc)[0].title, "review");
  assert(!JSON.stringify(publicCards(doc)).includes("unique"));
  edit(doc, "publish", "unique", st.items.at(-1)!.draft, 0);
  assert.deepEqual(publicCards(doc)[0].links, ["unique"]);
  edit(doc, "hide", "unique", {}, 1);
  assert.deepEqual(publicCards(doc)[0].links, []);
});
test("rename keeps the item, approved links and private fields by numeric GitHub identity", () => {
  const doc = legacy();
  const projects = mergeRepos(doc.projects, [repo("changed", 1)], new Map());
  reconcile(doc, projects);
  assert.equal(publicCards(doc)[0].url, "https://github.com/CengSin/changed");
  assert.equal(publicCards(doc)[1].links[0], publicCards(doc)[0].id);
  assert.equal(studioFor(doc).items[0].draft.title, "changed");
  assert.equal(projects[0].note, "confidential note");
});
test("budget and image count enforced before requests, UTC rollover", () => {
  const st = studioFor(legacy());
  st.budget = 0.3;
  st.imageLimit = 1;
  reserve(st, true);
  assert.throws(() => reserve(st, false));
  st.budget = 10;
  assert.throws(() => reserve(st, true));
  st.usage.month = "2000-01";
  reserve(st, false);
  assert.equal(st.usage.images, 0);
});
test("simulated Responses + image calls: encrypted key, owner-only draft, serial claims, redraw and restore", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "studio-"));
  process.env.SHOWCASE_DATA_DIR = dir;
  process.env.ADMIN_PASSWORD = crypto.randomUUID();
  delete process.env.OPENAI_API_KEY;
  delete process.env.DATA_BACKEND;
  const key = "sk-" + crypto.randomUUID();
  const fetchOrig = global.fetch;
  const endpoints: string[] = [];
  const asset = await fs.readFile("public/art/code.webp");
  try {
    const doc = legacy(),
      st = studioFor(doc);
    st.key = seal(key);
    st.preferences.push("not sent preference");
    reconcile(doc, [...doc.projects, repo("fresh", 3)]);
    const item = st.items.at(-1)!;
    enqueue(st, "prepare", item.id);
    assert.equal(st.jobs.length, 1);
    assert(!JSON.stringify(ownerView(doc)).includes(st.key));
    assert(!JSON.stringify(doc).includes(key));
    await mutateShowcase(() => doc);
    global.fetch = async (url, init) => {
      if (String(url).startsWith("https://api.github.com/")) return new Response("Sample README");
      assert.equal(new Headers(init?.headers).get("authorization"), "Bearer " + key);
      endpoints.push(String(url).split("/v1/")[1]);
      if (String(url).endsWith("responses")) {
        const data = JSON.parse(String(init?.body));
        assert(data.input.includes("Sample README"));
        assert(!/private|confidential|not sent preference/.test(data.input));
        return Response.json({
          output: [
            {
              type: "function_call",
              name: "stage",
              arguments: JSON.stringify({
                changes: [
                  {
                    action: "update",
                    target: item.id,
                    text: "unpublished",
                    links: [st.items[0].id, "absent"],
                    title: "",
                    art: "red",
                  },
                ],
              }),
            },
          ],
        });
      }
      if (String(url).endsWith("edits")) assert(init?.body instanceof FormData);
      return Response.json({ data: [{ b64_json: asset.toString("base64") }] });
    };
    await Promise.all([runNext(), runNext()]);
    await runNext();
    let d = await readShowcase();
    let it = studioFor(d).items.at(-1)!;
    assert.equal(it.history.length, 1);
    const first = it.draft.cover!;
    assert.deepEqual(await getImage(first.slice(7)), asset);
    assert(!JSON.stringify(publicCards(d)).includes("unpublished"));
    await mutateShowcase((d) => {
      const st = studioFor(d);
      const a = st.items.at(-1)!;
      edit(d, "publish", a.id, a.draft, a.revision);
      enqueue(st, "cover", a.id, "blue");
      return d;
    });
    await runNext();
    d = await readShowcase();
    it = studioFor(d).items.at(-1)!;
    assert.deepEqual(endpoints, ["responses", "images/generations", "images/edits"]);
    assert.deepEqual(it.draft.links, [st.items[0].id]);
    assert.notEqual(it.draft.cover, first);
    assert.equal(it.live?.cover, first);
    edit(d, "publish", it.id, { ...it.draft, cover: first }, it.revision);
    assert.equal(it.draft.cover, first);
    assert.equal(it.history.length, 2);
  } finally {
    global.fetch = fetchOrig;
    await fs.rm(dir, { recursive: true, force: true });
  }
});
