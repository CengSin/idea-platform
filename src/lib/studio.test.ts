import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  studioFor,
  publicCards,
  reconcile,
  edit,
  enqueue,
  batchVisibility,
  migrateStudio,
  categoryOf,
  displayed,
} from "./studio.ts";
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
test("no automatic ideas, new repos require review including on first sync", () => {
  const doc = legacy();
  reconcile(doc, [...doc.projects, repo("fresh", 3)]);
  const st = studioFor(doc);
  assert.deepEqual(
    publicCards(doc).map((c) => c.title),
    ["my-face"],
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
test("drafts stay private, stale revisions cannot publish", () => {
  const doc = legacy(),
    st = studioFor(doc);
  const a = st.items[0];
  st.items.push({ id: "unique", draft: { title: "new", text: "" }, revision: 0, history: [] });
  edit(doc, "save", a.id, { ...a.draft, title: "review" }, 0);
  assert.equal(publicCards(doc)[0].title, "my-face");
  assert.throws(() => edit(doc, "publish", a.id, a.draft, 0));
  edit(doc, "publish", a.id, a.draft, 1);
  assert.equal(publicCards(doc)[0].title, "review");
  assert(!JSON.stringify(publicCards(doc)).includes("unique"));
  edit(doc, "publish", "unique", st.items.at(-1)!.draft, 0);
  assert.equal(publicCards(doc).length, 2);
  edit(doc, "hide", "unique", {}, 1);
  assert.equal(publicCards(doc).length, 1);
});
test("rename keeps the item, private fields by numeric GitHub identity", () => {
  const doc = legacy();
  const projects = mergeRepos(doc.projects, [repo("changed", 1)], new Map());
  reconcile(doc, projects);
  assert.equal(publicCards(doc)[0].url, "https://github.com/CengSin/changed");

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
  const previousModel = process.env.OPENAI_TEXT_MODEL;
  delete process.env.OPENAI_TEXT_MODEL;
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
        assert.equal(data.model, "gpt-6.1-terra");
        assert.deepEqual(data.reasoning, { effort: "low" });
        assert(data.input.includes("Sample README"));
        assert(!JSON.stringify(data).includes("links"));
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

    assert.notEqual(it.draft.cover, first);
    assert.equal(it.live?.cover, first);
    edit(d, "publish", it.id, { ...it.draft, cover: first }, it.revision);
    assert.equal(it.draft.cover, first);
    assert.equal(it.history.length, 2);
  } finally {
    global.fetch = fetchOrig;
    if (previousModel !== undefined) process.env.OPENAI_TEXT_MODEL = previousModel;
    await fs.rm(dir, { recursive: true, force: true });
  }
});
test("legacy records retain independent ideas and never revive hidden excerpts", () => {
  const doc = legacy(),
    st = studioFor(doc);
  const source = st.items[0];
  const old = { title: "旧想法", text: "", links: [source.id] };
  st.items.push({
    id: "old",
    revision: 0,
    draft: { ...old },
    live: { ...old },
    history: [],
    excerptOf: source.id,
  } as typeof source);
  const hidden = structuredClone(doc);
  hidden.studio!.items[0].hidden = true;
  migrateStudio(hidden);
  assert.equal(publicCards(hidden).length, 0);
  migrateStudio(doc);
  edit(doc, "hide", source.id, {}, 0);
  assert.equal(publicCards(doc)[0].title, "旧想法");
  assert(!/links|excerptOf/.test(JSON.stringify(ownerView(doc))));
});
test("homepage drafts, URL validation, explicit removal, sync and reset", () => {
  const doc = legacy();
  doc.projects[0].homepage = "https://example.org";
  const it = studioFor(doc).items[0];
  assert.equal(publicCards(doc)[0].homepage, "https://example.org/");
  const website = "https://demo.test/play?q=yes";
  for (const bad of ["javascript:alert(1)", "//evil.example", "invalid", "https://usr:pw@ex.org", "https://"]) {
    assert.throws(() => edit(doc, "publish", it.id, { ...it.draft, homepage: bad }, it.revision), /在线地址/);
  }
  edit(doc, "save", it.id, { ...it.draft, homepage: website }, it.revision);
  assert.equal(publicCards(doc)[0].homepage, "https://example.org/");
  edit(doc, "publish", it.id, it.draft, it.revision);
  reconcile(doc, [{ ...doc.projects[0], homepage: "https://changed.example" }]);
  assert.equal(publicCards(doc)[0].homepage, website);
  edit(doc, "publish", it.id, { ...it.draft, homepage: "" }, it.revision);
  assert.equal(publicCards(doc)[0].homepage, undefined);
  edit(doc, "publish", it.id, { ...it.draft, homepage: undefined }, it.revision);
  assert.equal(publicCards(doc)[0].homepage, "https://changed.example/");
});
test("batch changes are atomic, private repositories are excluded and restore preserves pending edits", () => {
  const doc = legacy();
  doc.projects.push(repo("second", 3));
  const st = studioFor(doc);
  const [first, second] = st.items;
  edit(doc, "save", first.id, { ...first.draft, title: "pending" }, 0);
  const rows = () => [first, second].map(({ id, revision }) => ({ id, revision }));
  assert.throws(() => batchVisibility(doc, "hide", [rows()[0], { id: second.id, revision: 8 }]));
  assert.throws(() => batchVisibility(doc, "hide", [rows()[0], rows()[0]]));
  assert.throws(() => batchVisibility(doc, "hide", []));
  assert.throws(() => batchVisibility(doc, "hide", [rows()[0], { id: "missing" }]));
  assert.equal(publicCards(doc).length, 2);
  batchVisibility(doc, "hide", rows());
  assert(!displayed(first) && !displayed(second));
  assert.equal(publicCards(doc).length, 0);
  doc.projects[2].isPrivate = true;
  assert.throws(() => batchVisibility(doc, "show", rows()));
  assert(!displayed(first));
  doc.projects[2].isPrivate = false;
  batchVisibility(doc, "show", rows());
  assert.equal(publicCards(doc).length, 2);
  assert.equal(first.live?.title, "my-face");
  assert.equal(first.draft.title, "pending");
  reconcile(doc, [...doc.projects, repo("new", 4)]);
  const fresh = st.items.at(-1)!;
  batchVisibility(doc, "show", [{ id: fresh.id, revision: 0 }]);
  assert(displayed(fresh));
});
test("category defaults match repo tokens, explicit classification wins", () => {
  const doc = legacy();
  doc.projects.push(repo("test-mcp", 3), repo("skill", 4), repo("my-plugin", 5), repo("upskill", 6));
  const items = studioFor(doc).items;
  assert.deepEqual(items.map(categoryOf), ["project", "plugin", "plugin", "plugin", "project"]);
  const it = items[1];
  edit(doc, "save", it.id, { ...it.draft, category: "project" }, it.revision);
  assert.equal(categoryOf(it), "project");
  assert.equal(categoryOf({ ...it, repo: undefined }), "idea");
});
