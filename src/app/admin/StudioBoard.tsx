"use client";

import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Eye,
  EyeOff,
  LogOut,
  RefreshCw,
  Settings2,
  Sparkles,
  Search,
  ImagePlus,
} from "lucide-react";
import { logoutAction } from "../actions";
import type { OwnerView } from "@/lib/owner";
import { categoryOf, displayed, pending, type Item } from "@/lib/studio";
import { Artwork, Brand, Dialog } from "../Gallery";

const categories = { idea: "想法", project: "项目", plugin: "Skill / Plugin" } as const;
type Category = keyof typeof categories;
const statuses = ["全部", "展示", "隐藏"] as const;
type Visibility = (typeof statuses)[number];
const status = { queued: "排队中", running: "处理中", failed: "失败", done: "已完成" };
async function request(data?: object): Promise<OwnerView> {
  const res = await fetch(
    "/api/owner/studio",
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-studio": "1" },
          body: JSON.stringify(data),
        }
      : { cache: "no-store" },
  );
  if (res.status === 401) location.assign("/login");
  const value = await res.json();
  if (!res.ok) throw Error(value.error || "操作失败");
  return value;
}
type Execute = (payload: Record<string, unknown>, message?: string) => Promise<boolean>;
const tasks = {
  command: "指令",
  prepare: "项目同步",
  refresh: "重新调研",
  redraw: "重新生图",
  cover: "封面",
  research: "开源调研",
  preview: "概念图",
};
function Concept({
  concept,
  selected,
  choose,
  jobs,
  run,
  busy,
}: {
  concept: NonNullable<Item["concept"]>;
  selected?: string;
  choose: (src?: string) => void;
  jobs: OwnerView["jobs"];
  run: Execute;
  busy: boolean;
}) {
  const { report, options } = concept;
  function progress(slot?: number) {
    const job = jobs.find((j) =>
      slot === undefined ? j.task === "research" : j.task === "preview" && j.instruction === String(slot),
    );
    if (!job) return <small>暂无任务</small>;
    return job.status === "failed" ? (
      <div>
        <small>{job.message}</small>
        <button
          type="button"
          disabled={busy}
          onClick={() => run({ op: "retry", id: job.id }, "已重新加入队列")}
        >
          重试
        </button>
      </div>
    ) : (
      <small>{status[job.status]}</small>
    );
  }
  return (
    <section className="concept">
      <details>
        <summary>原始需求</summary>
        <p>{concept.brief}</p>
      </details>
      {(!options.length || report || jobs.some((j) => j.task === "research")) && (
        <>
          <h3>开源项目对比</h3>
          {(!report || report.searchFailed || jobs.find((j) => j.task === "research")?.status === "failed") &&
            progress()}
          {report && (
            <>
              {!report.searchFailed && !report.projects.length && (
                <small>没有找到匹配且许可证明确的公开项目。</small>
              )}
              {report.projects.map((p) => (
                <article key={p.name}>
                  <a href={"https://github.com/" + p.name} target="_blank" rel="noreferrer">
                    {p.name} ↗
                  </a>{" "}
                  <small>{p.license}</small>
                  <p>{p.fit}</p>
                  <small>还需考虑 · {p.gap}</small>
                </article>
              ))}
              <h3>推荐实现</h3>
              <p>{report.approach}</p>
              <h3>核心功能</h3>
              <ol>
                {report.features.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ol>
            </>
          )}
        </>
      )}
      {options.length > 0 && (
        <>
          <h3>选择概念图</h3>
          <small>点击预览并设为草稿封面，确认展示后才会公开。</small>
          <div className="directions">
            {options.map((o, i) => (
              <div key={i}>
                {o.src ? (
                  <button aria-pressed={selected === o.src} onClick={() => choose(o.src)}>
                    <img src={o.src} alt={o.label} />
                    {selected === o.src ? "✓ " : ""}
                    {o.label}
                  </button>
                ) : (
                  <div>
                    <b>{o.label}</b>
                    {progress(i)}
                  </div>
                )}
              </div>
            ))}
          </div>
          {selected && options.some((o) => o.src === selected) && (
            <>
              <img className="concept-focus" src={selected} alt="已选概念图" />
              <button onClick={() => choose()}>取消选择</button>
            </>
          )}
        </>
      )}
    </section>
  );
}
function ProjectPicker({
  items,
  selected,
  change,
}: {
  items: Item[];
  selected: string[];
  change: (ids: string[]) => void;
}) {
  const [query, search] = useState("");
  const matches = items.filter(
    (p) =>
      p.repo &&
      (categoryOf(p) === "project" || selected.includes(p.id)) &&
      [p.draft.title, p.repo].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <details className="project-picker" open={!!selected.length || !!query}>
      <summary>绑定项目 · {selected.length}</summary>
      <input
        type="search"
        placeholder="搜索项目名或仓库"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <div>
        {matches.map((p) => (
          <label key={p.id}>
            <input
              type="checkbox"
              checked={selected.includes(p.id)}
              onChange={(e) =>
                change(e.target.checked ? [...selected, p.id] : selected.filter((id) => id !== p.id))
              }
            />
            <span>
              {p.draft.title}
              <small>{p.repo}</small>
            </span>
            {!displayed(p) && <small>未展示</small>}
          </label>
        ))}
        {!matches.length && <small>没有匹配的项目</small>}
        {selected
          .filter((id) => !items.some((p) => p.id === id))
          .map((id) => (
            <button key={id} onClick={() => change(selected.filter((x) => x !== id))}>
              移除不可用项目
            </button>
          ))}
      </div>
      <small>仅已展示的项目会出现在想法详情中。</small>
    </details>
  );
}
function Editor({
  items,
  jobs,
  it,
  website,
  run,
  close,
  configured,
  busy,
}: {
  items: Item[];
  jobs: OwnerView["jobs"];
  it: Item;
  website?: string;
  run: Execute;
  close: () => void;
  configured: boolean;
  busy: boolean;
}) {
  const [draft, set] = useState(it.draft);
  const [art, setArt] = useState("");
  async function save(op: string) {
    if (
      await run(
        { op, id: it.id, revision: it.revision, draft },
        op === "publish" ? "已展示" : op === "hide" ? "已隐藏" : "草稿已更新",
      )
    )
      close();
  }
  async function ai(op: string) {
    const changed = JSON.stringify(draft) !== JSON.stringify(it.draft);
    if (it.repo && changed && !(await run({ op: "save", id: it.id, revision: it.revision, draft }))) return;
    if (
      await run(
        { op, id: it.id, text: art, revision: it.revision, draft: !it.repo && changed ? draft : undefined },
        "已加入队列，完成后请预览并确认",
      )
    )
      close();
  }
  return (
    <div className="editor">
      <h2>{it.repo ? "编辑项目" : "编辑想法"}</h2>
      {it.repo && (
        <a href={"https://github.com/" + it.repo} target="_blank" rel="noreferrer" className="hint">
          {it.repo} ↗
        </a>
      )}
      {configured && !it.repo && (
        <div className="idea-actions">
          <div className="bar">
            <button
              className="primary"
              disabled={busy || jobs.some((j) => ["queued", "running"].includes(j.status))}
              onClick={() => ai("refresh")}
            >
              <Sparkles size={16} />
              重新调研
            </button>
            <button
              disabled={busy || jobs.some((j) => ["queued", "running"].includes(j.status))}
              onClick={() => ai("redraw")}
            >
              <ImagePlus size={16} />
              重新生图
            </button>
          </div>
          <small>
            {it.concept?.options.length
              ? "调研更新方案并建议文案，保留现有图片。"
              : "首次调研会同时生成 3 张概念图。"}
            重新生图会保留旧图。
          </small>
          <details>
            <summary>生图要求（可选）</summary>
            <input value={art} onChange={(e) => setArt(e.target.value)} placeholder="例如，换成夜晚的场景" />
          </details>
        </div>
      )}
      {!it.repo && (
        <ProjectPicker
          items={items}
          selected={draft.projectIds || []}
          change={(projectIds) => set({ ...draft, projectIds })}
        />
      )}
      {it.concept?.copy && (
        <section className="copy-review">
          <small>当前草稿</small>
          <strong>{draft.title}</strong>
          <p>{draft.text}</p>
          <small>调研建议</small>
          <strong>{it.concept.copy.title}</strong>
          <p>{it.concept.copy.text}</p>
          <button
            disabled={draft.title === it.concept.copy.title && draft.text === it.concept.copy.text}
            onClick={() => set({ ...draft, ...it.concept!.copy })}
          >
            {draft.title === it.concept.copy.title && draft.text === it.concept.copy.text
              ? "与草稿一致"
              : "采用建议"}
          </button>
        </section>
      )}
      {it.concept && (
        <Concept
          concept={it.concept}
          jobs={jobs}
          selected={draft.cover}
          choose={(cover) => set({ ...draft, cover })}
          busy={busy}
          run={run}
        />
      )}
      {it.suggestion && <p className="hint">Agent 建议{it.suggestion === "hide" ? "隐藏" : "恢复"}此卡片</p>}
      <label>
        {it.repo ? "项目名称" : "一句话想法"}
        <textarea
          value={draft.title}
          maxLength={160}
          rows={2}
          onChange={(e) => set({ ...draft, title: e.target.value })}
        />
      </label>
      <details open={!!draft.text}>
        <summary>简介（可选）</summary>
        <textarea
          value={draft.text}
          rows={2}
          maxLength={500}
          onChange={(e) => set({ ...draft, text: e.target.value })}
        />
      </details>
      {it.repo && (
        <>
          <label>
            在线地址
            <input
              aria-label="在线地址"
              inputMode="url"
              type="url"
              maxLength={2048}
              placeholder="https://example.com"
              value={draft.homepage ?? website ?? ""}
              onChange={(e) => set({ ...draft, homepage: e.target.value })}
            />
          </label>
          {website && (
            <div className="hint">
              {draft.homepage === undefined ? (
                "使用 GitHub 地址"
              ) : (
                <button className="reset-site" onClick={() => set({ ...draft, homepage: undefined })}>
                  恢复 GitHub 地址
                </button>
              )}
            </div>
          )}
          <label className="classify">
            管理分类
            <select
              value={categoryOf({ ...it, draft })}
              onChange={(e) =>
                set({ ...draft, category: e.target.value === "plugin" ? "plugin" : "project" })
              }
            >
              <option value="project">项目</option>
              <option value="plugin">Skill / Plugin</option>
            </select>
          </label>
        </>
      )}
      <label className="pin">
        <input
          type="checkbox"
          checked={!!draft.pinned}
          onChange={(e) => set({ ...draft, pinned: e.target.checked })}
        />{" "}
        置顶
      </label>
      {draft.cover && !it.concept?.options.some((o) => o.src === draft.cover) && (
        <img className="preview" src={draft.cover} alt="封面预览" />
      )}
      {it.history.length > 0 && (
        <div className="bar versions">
          {it.history.map((src, i) => (
            <button
              key={src}
              aria-pressed={draft.cover === src}
              onClick={() => set({ ...draft, cover: src })}
            >
              <img alt={"版本 " + (it.history.length - i)} src={src} />
            </button>
          ))}
          <button onClick={() => set({ ...draft, cover: undefined })}>移除封面</button>
        </div>
      )}
      {configured && it.repo && !it.hidden && (
        <>
          <input value={art} onChange={(e) => setArt(e.target.value)} placeholder="封面要求（可选）" />
          <div className="bar">
            <button disabled={busy} onClick={() => ai("cover")}>
              <ImagePlus size={16} />
              {draft.cover ? "重绘封面" : "生成封面"}
            </button>
          </div>
        </>
      )}
      <div className="bar commit">
        {!it.hidden && (
          <button disabled={busy} onClick={() => save("hide")}>
            隐藏
          </button>
        )}
        {it.live && (pending(it) || it.suggestion) && (
          <button disabled={busy} onClick={() => save("discard")}>
            撤销更改
          </button>
        )}
        <button disabled={busy} onClick={() => save("save")}>
          保存草稿
        </button>
        <button className="primary" disabled={busy} onClick={() => save("publish")}>
          确认展示
        </button>
      </div>
    </div>
  );
}

export default function StudioBoard({ initial }: { initial: OwnerView }) {
  const [state, update] = useState(initial);
  const [panel, show] = useState<Item | "settings" | null>(null);
  const [category, setCategory] = useState<Category>("idea");
  const [filter, select] = useState<Visibility>("全部");
  const [selected, setSelected] = useState<Map<string, number>>(new Map());
  const [batch, setBatch] = useState<"show" | "hide" | null>(null);
  function clearSelection() {
    setSelected(new Map());
    setBatch(null);
  }
  function changeType(type: Category) {
    setCategory(type);
    select("全部");
    search("");
    clearSelection();
  }
  const [q, search] = useState("");
  const [text, write] = useState("");
  const [busy, lock] = useState(false);
  const [message, say] = useState("");
  const [failed, warn] = useState(false);
  const working = state.jobs.some((j) => ["running", "queued"].includes(j.status));
  useEffect(() => {
    if (!working || busy) return;
    let active = true;
    const running = state.jobs.find((j) => j.status === "running");
    const wait = running && Date.now() - (running.started || 0) < 260000;
    const timer = setTimeout(
      () =>
        request(wait ? undefined : { op: "pump" })
          .then((data) => {
            if (active) update(data);
          })
          .catch(() => {
            if (active) {
              say("任务状态读取失败，正在重试");
              update((prev) => ({ ...prev }));
            }
          }),
      4000,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [working, state, busy]);
  async function run(payload: Record<string, unknown>, message = "已保存") {
    lock(true);
    say("");
    warn(false);
    try {
      update(await request(payload));
      clearSelection();
      say(message);
      return true;
    } catch (e) {
      say(e instanceof Error ? e.message : "操作失败");
      warn(true);
      return false;
    } finally {
      lock(false);
    }
  }
  const stale =
    panel &&
    panel !== "settings" &&
    panel.revision !== state.items.find((it) => it.id === panel.id)?.revision;
  const close = () => {
    show(null);
    say("");
  };
  const list = state.items.filter(
    (it) =>
      categoryOf(it) === category &&
      [it.repo, it.draft.title, it.draft.text, it.draft.homepage ?? state.websites[it.id]]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase().trim()),
  );
  const matches = (it: Item, f: Visibility) => f === "全部" || displayed(it) === (f === "展示");
  const visible = list.filter((it) => matches(it, filter));
  const chosen = visible.filter((it) => selected.has(it.id));
  const all = visible.length > 0 && chosen.length === visible.length;
  const toShow = chosen.filter((it) => !displayed(it));
  const toHide = chosen.filter(displayed);
  const targets = batch === "show" ? toShow : toHide;
  async function applyBatch() {
    const action = batch;
    const selectedRows = targets.map((it) => ({ id: it.id, revision: selected.get(it.id) }));
    if (
      !(await run(
        { op: "batch", action, selected: selectedRows },
        "已" + (action === "show" ? "展示" : "隐藏") + " " + targets.length + " 项",
      ))
    ) {
      clearSelection();
      try {
        update(await request());
      } catch {}
    }
  }
  const toast = message && (
    <p role="status" className={failed ? "bad" : "msg"}>
      {message}
    </p>
  );
  return (
    <main className="studio">
      <header className="top">
        <Brand />
        <div className="bar">
          <a href="/">
            画廊 <ArrowUpRight size={16} />
          </a>
          <button
            aria-label="同步 GitHub"
            disabled={busy}
            onClick={() => run({ op: "sync" }, "同步完成，新项目等待确认")}
          >
            <RefreshCw size={19} />
          </button>
          <button aria-label="设置" onClick={() => show("settings")}>
            <Settings2 size={20} />
          </button>
          <form action={logoutAction}>
            <button aria-label="退出">
              <LogOut size={19} />
            </button>
          </form>
        </div>
      </header>
      <h1>
        想法与项目<span>.</span>
      </h1>
      <form
        className="composer"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!state.configured) {
            show("settings");
            return;
          }
          if (
            text.trim() &&
            (await run({ op: "command", text }, "已交给 Agent，打开想法查看调研和选图进度"))
          ) {
            write("");
            changeType("idea");
          }
        }}
      >
        <textarea
          rows={2}
          maxLength={900}
          required
          placeholder="描述你想解决的问题，或告诉 Agent 要调整哪张卡片…"
          value={text}
          onChange={(e) => write(e.target.value)}
        />
        <div className="bar">
          <small>新想法将调研开源项目、梳理实现与核心功能，并生成 3 张概念图。</small>
          {state.configured ? (
            <button type="submit" className="primary" disabled={busy || !text.trim()}>
              <Sparkles size={17} />
              交给 Agent
            </button>
          ) : (
            <button type="button" onClick={() => show("settings")}>
              <Sparkles size={17} />
              配置 OpenAI Key
            </button>
          )}
        </div>
      </form>
      {!panel && toast}
      {state.jobs.length > 0 && (
        <details className="jobs" open={working || state.jobs[0].status === "failed"}>
          <summary>
            Agent · {working ? "处理中" : status[state.jobs[0].status]}　{state.jobs[0].message}
          </summary>
          {state.jobs.map((j, index) => (
            <div key={j.id} className="bar">
              <small>
                {status[j.status]} · {tasks[j.task]}
                {j.task === "preview" ? " " + (Number(j.instruction) + 1) : ""}
              </small>
              {state.items.find((i) => i.id === j.item)?.draft.title || j.instruction}　{j.message}
              {j.status === "failed" &&
                !state.jobs
                  .slice(0, index)
                  .some((k) => k.item === j.item && k.task === j.task && k.instruction === j.instruction) && (
                  <button disabled={busy} onClick={() => run({ op: "retry", id: j.id }, "已重新加入队列")}>
                    重试
                  </button>
                )}
            </div>
          ))}
        </details>
      )}
      <section className="library">
        <div className="types" role="group" aria-label="内容类型">
          {(Object.keys(categories) as Category[]).map((type) => (
            <button key={type} aria-pressed={category === type} onClick={() => changeType(type)}>
              {categories[type]}
              <span>{state.items.filter((it) => categoryOf(it) === type).length}</span>
            </button>
          ))}
        </div>
        <div className="controls">
          <div role="group" className="visibility" aria-label="展示状态">
            {statuses.map((x) => (
              <button
                key={x}
                aria-pressed={filter === x}
                onClick={() => {
                  select(x);
                  clearSelection();
                }}
              >
                {x} <span>{list.filter((it) => matches(it, x)).length}</span>
              </button>
            ))}
          </div>
          <div className="search">
            <Search size={16} />
            <input
              aria-label="搜索当前分类"
              type="search"
              value={q}
              placeholder={"搜索" + categories[category]}
              onChange={(e) => {
                search(e.target.value);
                clearSelection();
              }}
            />
          </div>
        </div>
        {category !== "idea" && visible.length > 0 && (
          <div className="bulk">
            <label>
              <input
                type="checkbox"
                aria-label="全选当前结果"
                checked={all}
                ref={(el) => {
                  if (el) el.indeterminate = !all && chosen.length > 0;
                }}
                onChange={() =>
                  setSelected(all ? new Map() : new Map(visible.map((it) => [it.id, it.revision])))
                }
              />
              {chosen.length ? "已选 " + chosen.length : "全选"}
            </label>
            <button disabled={busy || !toShow.length} onClick={() => setBatch("show")}>
              <Eye size={16} />
              批量展示
            </button>
            <button disabled={busy || !toHide.length} onClick={() => setBatch("hide")}>
              <EyeOff size={16} />
              批量隐藏
            </button>
          </div>
        )}
        {!visible.length && <p className="empty">暂无匹配的卡片</p>}
        {visible.map((i) => (
          <div key={i.id} className={"library-row" + (selected.has(i.id) ? " selected" : "")}>
            {category !== "idea" && (
              <label>
                <input
                  type="checkbox"
                  aria-label={"选择 " + i.draft.title}
                  checked={selected.has(i.id)}
                  onChange={(e) => {
                    const next = new Map(selected);
                    if (e.target.checked) next.set(i.id, i.revision);
                    else next.delete(i.id);
                    setSelected(next);
                  }}
                />
              </label>
            )}
            <button
              className="entry"
              onClick={() => {
                say("");
                show(i);
              }}
            >
              <Artwork {...i.draft} />
              <div>
                <b>{i.draft.title}</b>
                <small>
                  {i.repo ||
                    (i.concept
                      ? i.concept.report
                        ? "查看方案 · 概念图 " + i.concept.options.filter((o) => o.src).length + "/3"
                        : "查看调研进度"
                      : "想法")}
                </small>
              </div>
              <div className="badges">
                <em className={displayed(i) ? "shown" : ""}>{displayed(i) ? "展示" : "隐藏"}</em>
                {i.suggestion ? (
                  <small>{i.suggestion === "hide" ? "建议隐藏" : "建议恢复"}</small>
                ) : (
                  pending(i) && !i.hidden && <small>待确认</small>
                )}
              </div>
            </button>
          </div>
        ))}
      </section>
      {batch && (
        <Dialog label="批量操作" close={() => setBatch(null)}>
          <div className="editor">
            <h2>
              确认{batch === "show" ? "展示" : "隐藏"} {targets.length} 项？
            </h2>
            {batch === "show" && <small>已发布的项目恢复上次展示版本。首次展示将发布当前草稿。</small>}
            <div className="review">
              {targets.map((it) => {
                const version = it.live ?? it.draft;
                return (
                  <div key={it.id}>
                    <Artwork {...version} />
                    <div>
                      <b>{version.title}</b>
                      {!it.live && <small>首次展示 · {version.text}</small>}
                      {(version.homepage ?? state.websites[it.id]) && (
                        <small>{version.homepage ?? state.websites[it.id]}</small>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="bar commit">
              <button disabled={busy} onClick={() => setBatch(null)}>
                取消
              </button>
              <button className="primary" disabled={busy || !targets.length} onClick={applyBatch}>
                {batch === "show" ? "确认展示" : "确认隐藏"}
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {panel && (
        <Dialog label={panel === "settings" ? "设置" : "卡片详情"} close={close}>
          {panel === "settings" ? (
            <form
              className="editor"
              onSubmit={async (e) => {
                e.preventDefault();
                const v = new FormData(e.currentTarget);
                if (
                  await run({
                    op: "settings",
                    key: v.get("key"),
                    remove: !!v.get("remove"),
                    budget: Number(v.get("budget")),
                    limit: Number(v.get("limit")),
                    text: v.get("text"),
                  })
                )
                  show(null);
              }}
            >
              <h2>设置</h2>
              <p>OpenAI · {state.envKey ? "由服务器配置" : state.configured ? "已保存" : "未配置"}</p>
              {!state.envKey && (
                <>
                  <input
                    type="password"
                    name="key"
                    placeholder={state.configured ? "留空保留现有 Key" : "sk-…"}
                    autoComplete="off"
                  />
                  {state.configured && (
                    <label>
                      <input type="checkbox" name="remove" /> 删除已保存的 Key
                    </label>
                  )}
                </>
              )}
              <small>
                配置后新公开仓库将自动整理并生成封面，每个新想法含两次文本处理和三张低清概念图，消耗当月额度。私有仓库不交给模型。
              </small>
              <label>
                每月生图上限（张）
                <input
                  type="number"
                  name="limit"
                  min="0"
                  max="1000"
                  required
                  defaultValue={state.imageLimit}
                />
              </label>
              <label>
                每月预估预算（美元）
                <input
                  type="number"
                  name="budget"
                  min="0"
                  step=".01"
                  max="1000"
                  required
                  defaultValue={state.budget}
                />
              </label>
              <small>
                本月已预留 {state.usage.images} 张 · ${(state.usage.cents / 100).toFixed(2)} 美元。每次文字按
                0.03、图片按 0.30 预留，含失败请求，实际以 OpenAI 账单为准。
              </small>
              <textarea name="text" placeholder="记录你的偏好（暂不参与生成）" />
              {state.preferences.map((p, i) => (
                <small key={i}>{p}</small>
              ))}
              <small>
                上次同步 {state.syncedAt ? new Date(state.syncedAt).toLocaleString("zh-CN") : "暂无"} · 排除{" "}
                {state.privateCount} 个私有仓库
              </small>
              <button className="primary" disabled={busy}>
                保存设置
              </button>
            </form>
          ) : stale ? (
            <div className="editor">
              <h2>卡片有新版本</h2>
              <p>Agent 或其他窗口刚刚更新了这张卡片，请查看新版后再确认。</p>
              <button
                className="primary"
                onClick={() => show(state.items.find((x) => x.id === panel.id) || null)}
              >
                查看新版
              </button>
            </div>
          ) : (
            <Editor
              items={state.items}
              it={state.items.find((x) => x.id === panel.id) ?? panel}
              jobs={state.jobs.filter((j) => j.item === panel.id)}
              website={state.websites[panel.id]}
              run={run}
              close={() => show(null)}
              configured={state.configured}
              busy={busy}
            />
          )}
          {toast}
        </Dialog>
      )}
    </main>
  );
}
