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
  for (const bad of [
    "javascript:alert(1)",
    "//evil.example",
    "invalid",
    "https://usr:pw@ex.org",
    "https://",
  ]) {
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

test("Agent researches only verified public projects and offers three private, independently retryable thumbnails", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "concepts-"));
  const original = global.fetch;
  process.env.SHOWCASE_DATA_DIR = dir;
  process.env.OPENAI_API_KEY = "sk-test";
  delete process.env.DATA_BACKEND;
  const asset = await fs.readFile("public/art/code.webp");
  let images = 0,
    searches = 0;
  const tool = (name: string, content: unknown) =>
    Response.json({ output: [{ type: "function_call", name, arguments: JSON.stringify(content) }] });
  try {
    await mutateShowcase((d) => {
      enqueue(studioFor(d), "command", undefined, "private brief");
      return d;
    });
    global.fetch = async (url, init) => {
      if (String(url).endsWith("/repos/org/real/readme")) return new Response("open source calendar");
      if (String(url).startsWith("https://api.github.com/search/repositories?")) {
        searches++;
        assert(!new Headers(init?.headers).has("authorization"));
        assert(!String(url).includes("private"));
        if (searches <= 2) return new Response("", { status: 403 });
        return Response.json({
          items: [
            { full_name: "org/real", license: { spdx_id: "MIT" } },
            { full_name: "org/closed", private: true, license: { spdx_id: "MIT" } },
            { full_name: "org/unlicensed" },
          ],
        });
      }
      const body = JSON.parse(String(init?.body));
      if (String(url).endsWith("responses")) {
        if (body.tool_choice.name === "stage")
          return tool("stage", {
            changes: [
              {
                action: "create",
                title: "日历",
                keywords: "calendar|habit tracker",
                text: "日历简介",
                target: "",
                art: "",
              },
            ],
          });
        if (body.tool_choice.name === "keywords") return tool("keywords", { keywords: "calendar|tracker" });
        if (body.tool_choice.name === "directions")
          return tool("directions", {
            options: ["海洋", "树叶", "花草"].map((label) => ({ label, prompt: label })),
          });
        assert(!body.input.includes("org/closed"));
        return tool("proposal", {
          title: "日历",
          text: "每日打卡",
          projects: ["org/real", "org/fake", "org/unlicensed"].map((name) => ({
            name,
            fit: "日历",
            gap: "需核对同步",
          })),
          approach: "local-first",
          features: ["签到", "回顾", "提醒"],
          options: ["月历", "钟表", "花园"].map((label) => ({ label, prompt: label })),
        });
      }
      assert.equal(body.quality, "low");
      assert.equal(body.size, "1024x1024");
      if (++images === 2) return new Response("", { status: 429 });
      return Response.json({ data: [{ b64_json: asset.toString("base64") }] });
    };
    for (let n = 0; n < 5; n++) assert(await runNext());
    assert.equal(await runNext(), false);
    const doc = await readShowcase(),
      st = studioFor(doc),
      item = st.items[0];
    assert.equal(st.items.length, 1);
    assert(item.concept?.report?.searchFailed);
    assert.equal(item.concept.options.filter((o) => o.src).length, 2);
    assert(!item.draft.cover);
    assert.equal(publicCards(doc).length, 0);
    assert.equal(st.usage.images, 3);
    await mutateShowcase((d) => {
      const s = studioFor(d);
      for (const j of s.jobs.filter((j) => j.status === "failed")) enqueue(s, j.task, j.item, j.instruction);
      return d;
    });
    assert(await runNext());
    assert(await runNext());
    assert.equal(await runNext(), false);
    const updated = await readShowcase(),
      it = studioFor(updated).items[0];
    assert.equal(images, 4);
    assert.deepEqual(
      it.concept?.report?.projects.map((p) => p.name),
      ["org/real"],
    );
    const choices = it.concept!.options.map((o) => o.src!);
    assert.equal(new Set(choices).size, 3);
    const sharp = (await import("sharp")).default;
    for (const src of choices)
      assert.equal((await sharp((await getImage(src.slice(7)))!).metadata()).width, 512);
    edit(updated, "publish", it.id, { ...it.draft, cover: choices[1] }, it.revision);
    const cards = publicCards(updated);
    assert.equal(cards[0].cover, choices[1]);
    for (const hidden of ["private brief", "local-first", "org/real", choices[0], choices[2]])
      assert(!JSON.stringify(cards).includes(hidden));

    await mutateShowcase((d) => {
      const s = studioFor(d);
      s.items.unshift({
        id: "old",
        manual: true,
        hidden: true,
        history: [],
        revision: 1,
        draft: { title: "手写标题", text: "手写简介" },
      });
      enqueue(s, "refresh", "old");
      return d;
    });
    for (let i = 0; i < 5; i++) assert(await runNext());
    const old = studioFor(await readShowcase()).items[0];
    assert.equal(old.concept?.copy?.text, "每日打卡");
    assert.equal(old.draft.text, "手写简介");
    assert.equal(old.concept?.brief, "手写标题\n手写简介");
    assert.equal(old.concept.options.filter((o) => o.src).length, 3);
    assert(old.hidden);
    await mutateShowcase((d) => {
      const s = studioFor(d);
      edit(d, "publish", it.id, { ...it.draft, cover: choices[1] }, s.items.find(x=>x.id===it.id)!.revision);
      enqueue(s, "refresh", it.id);
      return d;
    });
    for (let i = 0; i < 2; i++) assert(await runNext());
    assert.equal(await runNext(), false);
    assert.equal(images, 7);
    await mutateShowcase((d) => {
      enqueue(studioFor(d), "redraw", it.id);
      return d;
    });
    for (let i = 0; i < 4; i++) assert(await runNext());
    const redrawn = await readShowcase();
    const after = studioFor(redrawn).items.find((x) => x.id === it.id)!;
    assert.deepEqual(after.history, choices);
    assert.equal(after.concept?.options[0].label, "海洋");
    assert.equal(after.concept?.report?.approach, "local-first");
    assert.equal(publicCards(redrawn)[0].cover, choices[1]);
    assert.equal(images, 10);
  } finally {
    global.fetch = original;
    delete process.env.OPENAI_API_KEY;
    delete process.env.SHOWCASE_DATA_DIR;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("ideas bind multiple projects by stable ID and public links follow published visibility", () => {
  const d = legacy();
  d.projects.push(repo("two", 3), repo("test-mcp", 4));
  const s = studioFor(d);
  const [a, b, plugin] = s.items;
  const draft = { title: "想法", text: "", projectIds: [a.id, b.id, a.id] };
  s.items.push({ id: "idea", draft: { title: "想法", text: "" }, history: [], revision: 0 });
  const links = () => publicCards(d).find((x) => x.id === "idea")?.projectIds;
  for (const id of ["idea", "unknown", plugin.id])
    assert.throws(() => edit(d, "save", "idea", { ...draft, projectIds: [id] }, 0));
  edit(d, "save", "idea", draft, 0);
  assert.equal(links(), undefined);
  edit(d, "publish", "idea", draft, 1);
  assert.deepEqual(links(), [a.id, b.id]);
  edit(d, "hide", a.id, {}, a.revision);
  assert.deepEqual(links(), [b.id]);
  edit(d, "publish", a.id, a.draft, a.revision);
  d.projects.find((p) => p.id === b.repo)!.isPrivate = true;
  assert.deepEqual(links(), [a.id]);
  edit(d, "save", "idea", { ...draft, projectIds: [] }, 2);
  assert.deepEqual(links(), [a.id]);
  edit(d, "publish", "idea", { ...draft, projectIds: [] }, 3);
  assert.equal(links(), undefined);
});
