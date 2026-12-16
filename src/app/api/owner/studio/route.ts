import { after, NextResponse } from "next/server";
import { isOwner } from "@/lib/auth";
import { ownerView } from "@/lib/owner";
import { batchVisibility, edit, enqueue, studioFor, available } from "@/lib/studio";
import { readShowcase, mutateShowcase } from "@/lib/store";
import { syncFromGitHub } from "@/lib/sync";
import { runNext, seal } from "@/lib/agent";

export const maxDuration = 300;
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
export async function GET() {
  if (!(await isOwner())) return json({ error: "请登录" }, 401);
  return json(ownerView(await readShowcase()));
}
export async function POST(req: Request) {
  if (!(await isOwner()) || req.headers.get("x-studio") !== "1") return json({ error: "请重新登录" }, 401);
  try {
    const body = await req.json();
    const op = String(body.op),
      id = String(body.id || "");
    const text = String(body.text || "")
      .trim()
      .slice(0, 900);
    if (op === "sync") await syncFromGitHub();
    const doc =
      op === "sync" || op === "pump"
        ? await readShowcase()
        : await mutateShowcase((d) => {
            const st = studioFor(d);
            const configured = !!(process.env.OPENAI_API_KEY || st.key);
            if (op === "batch") {
              batchVisibility(d, body.action, body.selected);
            } else if (op === "settings") {
              if (body.remove) delete st.key;
              if (body.key) {
                const key = String(body.key).trim();
                if (!/^sk-[\w-]{12,500}$/.test(key)) throw Error("Key 格式不正确");
                st.key = seal(key);
              }
              if (
                !Number.isInteger(body.limit) ||
                body.limit < 0 ||
                body.limit > 1000 ||
                !Number.isFinite(body.budget) ||
                body.budget < 0 ||
                body.budget > 1000
              )
                throw Error("额度无效");
              st.imageLimit = body.limit;
              st.budget = body.budget;
              if (text) st.preferences.unshift(text);
            } else if (op === "retry") {
              const job = st.jobs.find((j) => j.id === id && j.status === "failed");
              if (job) {
                const item = st.items.find((x) => x.id === job.item);
                if (job.task === "preview" && item?.concept?.options[Number(job.instruction)]?.src)
                  throw Error("卡片已有这张图");
                if (
                  job.task === "research" &&
                  !job.instruction &&
                  item?.concept?.report &&
                  !item.concept.report.searchFailed
                )
                  throw Error("卡片已完成调研");
                enqueue(st, job.task, job.item, job.instruction);
              }
            } else if (op === "refresh" || op === "redraw") {
              if (!configured) throw Error("请先配置 OpenAI Key");
              const item = st.items.find((x) => x.id === id && !x.repo);
              if (!item) throw Error("目标想法不可用");
              if (st.jobs.some((j) => j.item === id && ["queued", "running"].includes(j.status)))
                throw Error("请等待当前任务完成");
              if (body.draft) edit(d, "save", id, body.draft, body.revision);
              else if (item.revision !== body.revision) throw Error("卡片已更新，请重新打开");
              enqueue(st, op, id, op === "redraw" ? text : "");
            } else if (op === "command" || op === "cover") {
              if (!configured) throw Error("请先配置 OpenAI Key");
              if (op === "command" && !text) throw Error("输入一条指令");
              if (op !== "command" && !st.items.some((x) => x.id === id && available(d, x) && !x.hidden))
                throw Error("目标不可用");
              enqueue(st, op, op === "command" ? undefined : id, text);
            } else if (["save", "hide", "publish", "discard"].includes(op))
              edit(d, op, id, body.draft || {}, body.revision);
            else throw Error("请求无效");
            return d;
          });
    if (
      doc.studio?.jobs.some(
        (j) => j.status === "queued" || (j.status === "running" && Date.now() - (j.started || 0) > 260000),
      )
    ) {
      after(async () => {
        const start = Date.now();
        while (Date.now() - start < 60000 && (await runNext())) {}
      });
    }
    return json(ownerView(doc));
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    return json(
      {
        error: /^(在线地址|卡片|请|目标|输入|写下|来源|额度|Key |GitHub \d+)/.test(msg)
          ? msg
          : "操作失败，请检查配置或稍后重试",
      },
      400,
    );
  }
}
