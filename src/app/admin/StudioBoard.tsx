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
  Plus,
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
function Editor({
  it,
  website,
  run,
  close,
  configured,
  busy,
}: {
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
    if (
      JSON.stringify(draft) !== JSON.stringify(it.draft) &&
      !(await run({ op: "save", id: it.id, revision: it.revision, draft }))
    )
      return;
    if (await run({ op, id: it.id, text: art }, "已加入队列，完成后请预览并确认")) close();
  }
  return (
    <div className="editor">
      <h2>{it.repo ? "编辑项目" : "编辑想法"}</h2>
      {it.repo && (
        <a href={"https://github.com/" + it.repo} target="_blank" rel="noreferrer" className="hint">
          {it.repo} ↗
        </a>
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
              onChange={(e) => set({ ...draft, category: e.target.value === "plugin" ? "plugin" : "project" })}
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
      {draft.cover && <img className="preview" src={draft.cover} alt="封面预览" />}
      {it.history.length > 0 && (
        <div className="bar versions">
          {it.history.map((src, i) => (
            <button key={src} aria-pressed={draft.cover === src} onClick={() => set({ ...draft, cover: src })}>
              <img alt={"版本 " + (it.history.length - i)} src={src} />
            </button>
          ))}
          <button onClick={() => set({ ...draft, cover: undefined })}>移除封面</button>
        </div>
      )}
      {configured && !it.hidden && (
        <>
          <input
            value={art}
            onChange={(e) => setArt(e.target.value)}
            placeholder="封面要求（可选），如把天空换成日落"
          />
          <div className="bar">
            <button disabled={busy} onClick={() => ai("cover")}>
              <ImagePlus size={16} />
              {draft.cover ? "重绘封面" : "生成封面"}
            </button>
            <button disabled={busy} onClick={() => ai("prepare")}>
              <Sparkles size={16} />
              整理文案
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
            if (active) say("任务状态读取失败，请刷新");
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
    panel && panel !== "settings" && panel.revision !== state.items.find((it) => it.id === panel.id)?.revision;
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
          const op = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") || "add";
          if (await run({ op, text }, op === "add" ? "已保存，点击卡片确认展示" : "已交给 Agent 处理")) {
            write("");
            if (op === "add") changeType("idea");
            else {
              select("全部");
              search("");
            }
          }
        }}
      >
        <textarea
          rows={2}
          maxLength={900}
          required
          placeholder="写一句想法，或告诉 Agent 你想调整什么…"
          value={text}
          onChange={(e) => write(e.target.value)}
        />
        <div className="bar">
          {state.configured ? (
            <button value="command" disabled={busy}>
              <Sparkles size={17} />
              交给 Agent
            </button>
          ) : (
            <button type="button" onClick={() => show("settings")}>
              <Sparkles size={17} />
              配置 OpenAI Key
            </button>
          )}
          <button value="add" className="primary" disabled={busy || text.length > 160}>
            <Plus size={17} />
            存为想法
          </button>
        </div>
        {text.length > 160 && <small>想法最多 160 字</small>}
      </form>
      {!panel && toast}
      {state.jobs.length > 0 && (
        <details className="jobs" open={working || state.jobs[0].status === "failed"}>
          <summary>
            Agent · {working ? "处理中" : status[state.jobs[0].status]}　{state.jobs[0].message}
          </summary>
          {state.jobs.map((j) => (
            <div key={j.id} className="bar">
              <small>
                {status[j.status]} · {j.task === "cover" ? "封面" : j.task === "prepare" ? "整理" : "指令"}
              </small>
              {state.items.find((i) => i.id === j.item)?.draft.title || j.instruction}　{j.message}
              {j.status === "failed" && (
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
                onChange={() => setSelected(all ? new Map() : new Map(visible.map((it) => [it.id, it.revision])))}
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
                <small>{i.repo || "想法"}</small>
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
              <small>配置后新公开仓库将自动整理并生成封面，想法默认只整理文字。私有仓库不交给模型。</small>
              <label>
                每月生图上限（张）
                <input type="number" name="limit" min="0" max="1000" required defaultValue={state.imageLimit} />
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
              <button className="primary" onClick={() => show(state.items.find((x) => x.id === panel.id) || null)}>
                查看新版
              </button>
            </div>
          ) : (
            <Editor
              it={panel}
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
