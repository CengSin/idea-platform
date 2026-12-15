"use client";

import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  LogOut,
  RefreshCw,
  Settings2,
  Sparkles,
  Plus,
  Link2,
  Search,
  ImagePlus,
} from "lucide-react";
import { logoutAction } from "../actions";
import type { OwnerView } from "@/lib/owner";
import { pending, type Item } from "@/lib/studio";
import { Artwork, Brand, Dialog } from "../Gallery";

const labels = ["全部", "待确认", "想法", "项目", "已展示", "已隐藏"];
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
  items,
  run,
  close,
  configured,
  busy,
}: {
  it: Item;
  items: Item[];
  run: Execute;
  close: () => void;
  configured: boolean;
  busy: boolean;
}) {
  const [draft, set] = useState(it.draft);
  const [q, query] = useState("");
  const [art, setArt] = useState("");
  const [linking, showLinks] = useState(false);
  const others = items.filter((x) => x.id !== it.id);
  const link = (id: string) =>
    set({
      ...draft,
      links: draft.links.includes(id) ? draft.links.filter((x) => x !== id) : [...draft.links, id],
    });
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
      <div className="bar chips">
        {others
          .filter((x) => draft.links.includes(x.id))
          .map((x) => (
            <button key={x.id} onClick={() => link(x.id)}>
              {x.draft.title} ×
            </button>
          ))}
        <button onClick={() => showLinks(!linking)}>
          <Link2 size={16} />
          关联
        </button>
      </div>
      {linking && (
        <div className="selector">
          <input value={q} onChange={(e) => query(e.target.value)} placeholder="搜索想法或仓库" autoFocus />
          {others
            .filter((x) => [x.repo, x.draft.title].join(" ").toLowerCase().includes(q.toLowerCase()) && !x.hidden)
            .map((x) => (
              <button key={x.id} onClick={() => link(x.id)}>
                {draft.links.includes(x.id) && <Check size={18} />}
                {x.draft.title}
                {!x.live && " · 待展示"}
              </button>
            ))}
        </div>
      )}
      {others
        .filter((x) => x.draft.links.includes(it.id))
        .map((x) => (
          <small key={x.id}>由「{x.draft.title}」关联，请在来源卡片解除</small>
        ))}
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
              整理与关联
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
  const [filter, select] = useState(0);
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
  const visible = state.items.filter(
    (i) =>
      [true, !!i.suggestion || (!i.hidden && pending(i)), !i.repo, !!i.repo, !!i.live && !i.hidden, !!i.hidden][
        filter
      ] && [i.repo, i.draft.title, i.draft.text].join(" ").toLowerCase().includes(q.toLowerCase().trim()),
  );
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
            select(1);
            search("");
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
      <div className="bar tabs">
        {labels.map((x, i) => (
          <button key={x} aria-pressed={i === filter} onClick={() => select(i)}>
            {x}
          </button>
        ))}
      </div>
      <div className="search">
        <Search size={16} />
        <input
          type="search"
          value={q}
          onChange={(e) => search(e.target.value)}
          placeholder="搜索想法、项目和仓库"
        />
      </div>
      {!visible.length && <p className="empty">暂无匹配的卡片</p>}
      {visible.map((i) => (
        <button
          className="entry"
          key={i.id}
          onClick={() => {
            say("");
            show(i);
          }}
        >
          <Artwork {...i.draft} />
          <div>
            <b>{i.draft.title}</b>
            <small>
              {i.repo || "想法"} {i.draft.links.length > 0 && " · " + i.draft.links.length + " 个关联"}
            </small>
          </div>
          <em>
            {i.suggestion
              ? i.suggestion === "hide"
                ? "建议隐藏"
                : "建议恢复"
              : i.hidden
                ? "已隐藏"
                : pending(i)
                  ? "待确认"
                  : "已展示"}
          </em>
        </button>
      ))}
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
              <small>配置后新公开仓库将自动整理并生成封面，想法默认只整理文字和关联。私有仓库不交给模型。</small>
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
              items={state.items}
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
