"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Github,
  LayoutGrid,
  Link2,
  Orbit,
  Plus,
  Search,
  Sparkle,
  Waypoints,
  X,
} from "lucide-react";
import type { Card } from "@/lib/studio";

export function Brand() {
  return (
    <a className="brand" href="/">
      <svg viewBox="0 0 50 34" aria-hidden>
        <path fill="currentColor" d="M2 17 25 2 23 17 47 3 45 19 21 33 23 18 0 32Z" />
      </svg>
      CengSin
    </a>
  );
}
export function Dialog({
  close,
  children,
  label,
}: {
  close: () => void;
  children: React.ReactNode;
  label: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="inside">
        <button className="round close" onClick={close} aria-label="关闭">
          <X size={20} />
        </button>
        {children}
      </div>
    </dialog>
  );
}
export function Artwork({ title, cover }: { title: string; cover?: string }) {
  const seed = Array.from(title).reduce((n, x) => (n * 31 + x.charCodeAt(0)) >>> 0, 0);
  return cover ? (
    <img className="art" alt="" src={cover} loading="lazy" />
  ) : (
    <div className={"art mono m" + (seed % 5)} style={{ "--h": seed % 360 } as React.CSSProperties} aria-hidden>
      <span>{title[0]?.toUpperCase()}</span>
    </div>
  );
}
function related(card: Card, cards: Card[]) {
  return cards.filter((x) => card.links.includes(x.id) || x.links.includes(card.id));
}
function Out({ card }: { card: Card }) {
  return (
    <div className="out">
      {card.url && (
        <a href={card.url} title="GitHub" aria-label={card.title + " 源码"} target="_blank" rel="noreferrer">
          <Github />
        </a>
      )}
      {card.homepage && (
        <a
          href={card.homepage}
          title="打开项目"
          aria-label={card.title + " 网站"}
          target="_blank"
          rel="noreferrer"
        >
          <ArrowUpRight />
        </a>
      )}
    </div>
  );
}
type PickCard = (c: Card) => void;
function Tile({ card, cards, open, tone }: { card: Card; cards: Card[]; open: PickCard; tone: number }) {
  if (card.kind === "project")
    return (
      <article className="project tile">
        <button className="poster" onClick={() => open(card)} aria-label={"查看 " + card.title}>
          <Artwork {...card} />
        </button>
        <div className="caption">
          <button onClick={() => open(card)}>{card.title}</button>
          <Out card={card} />
        </div>
      </article>
    );
  const links = related(card, cards);
  const length = Array.from(card.title).length;
  return (
    <article className={"idea tile color" + (tone % 5) + (length > 16 ? " smaller" : "")}>
      {card.cover && <img className="idea-art" src={card.cover} alt="" />}
      <button className="note" onClick={() => open(card)}>
        <span className="category">
          <Sparkle size={18} /> 想法
        </span>
        <span className="words">{card.title}</span>
      </button>
      {links.length > 0 && (
        <div className="relation">
          <button onClick={() => open(links[0])}>
            <Link2 />
            <b>{links[0].title}</b>
            {links.length > 1 && " +" + (links.length - 1)}
          </button>
          {!tone && (
            <div className="swatches">
              {["#ff7891", "#ffb299", "#ffd964", "#afdf78", "#79b6ff", "#ad90fd"].map((x) => (
                <i key={x} style={{ background: x }} />
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
function Sky({ cards, open }: { cards: Card[]; open: PickCard }) {
  const [page, setPage] = useState(0);
  const [focus, setFocus] = useState("");
  const groups = [...cards].sort((a, b) => Number(b.kind === "idea") - Number(a.kind === "idea"));
  const center = groups.find((x) => x.id === focus) || groups[page % groups.length];
  const links = related(center, cards);
  const [part, setPart] = useState(0);
  const orbit = links.length ? links.slice(part * 6, part * 6 + 6) : cards.filter((x) => x !== center).slice(0, 6);
  const nodes = orbit.map((c, i) => {
    const angle = (i * 2 * Math.PI) / orbit.length + Math.PI / 6;
    return { c, x: 50 + 34 * Math.cos(angle), y: 50 + 35 * Math.sin(angle) };
  });
  function shift(n: number) {
    setFocus("");
    setPart(0);
    setPage((page + n + groups.length) % groups.length);
  }
  return (
    <div className="sky">
      <div className="sky-head">
        <span>
          <Orbit /> 想法星图
        </span>
        <small>{links.length ? links.length + " 个关联" : "附近的卡片 · 暂无关联"}</small>
      </div>
      <div className="cosmos">
        <svg width="100%" height="100%" aria-hidden>
          {!!links.length &&
            nodes.map(({ x, y, c }) => (
              <line key={c.id} x1="50%" y1="50%" x2={x + "%"} y2={y + "%"} stroke="#a2a3ff" strokeWidth="1" />
            ))}
        </svg>
        {[{ c: center, x: 50, y: 50 }, ...nodes].map(({ c, x, y }, i) => (
          <button
            key={c.id}
            className={"node " + (!i ? "focus" : "")}
            style={{ left: x + "%", top: y + "%" }}
            onClick={() => {
              if (!i) open(c);
              else {
                setFocus(c.id);
                setPart(0);
              }
            }}
          >
            {c.kind === "idea" ? <Sparkle fill="white" /> : <Artwork {...c} />}
            <span>{c.title}</span>
          </button>
        ))}
      </div>
      <div className="sky-controls">
        <button aria-label="上一个" onClick={() => shift(-1)}>
          <ChevronLeft />
        </button>
        <button onClick={() => open(center)}>
          查看详情 <ArrowUpRight size={17} />
        </button>
        {links.length > 6 && (
          <button onClick={() => setPart((part + 1) % Math.ceil(links.length / 6))}>更多关联</button>
        )}
        <button aria-label="下一个" onClick={() => shift(1)}>
          <ChevronRight />
        </button>
      </div>
    </div>
  );
}
export default function Gallery({ cards }: { cards: Card[] }) {
  const [view, setView] = useState("画廊");
  const [filter, setFilter] = useState("全部");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState(false);
  const [active, open] = useState<Card>();
  const results = cards.filter(
    (c) =>
      (filter === "全部" || (c.kind === "idea" ? "想法" : "项目") === filter) &&
      [c.title, c.text, c.url].join(" ").toLowerCase().includes(q.toLowerCase().trim()),
  );
  let counter = 0;
  function toggle(v: string) {
    setView(v);
    setFilter("全部");
    setSearch(false);
    setQ("");
  }
  return (
    <main className="shell">
      <header className="top">
        <Brand />
        <nav>
          {["画廊", "星图"].map((v, i) => (
            <button key={v} aria-pressed={v === view} onClick={() => toggle(v)}>
              {i ? <Waypoints /> : <LayoutGrid fill="currentColor" strokeWidth={1} />}
              {v}
            </button>
          ))}
          <button
            aria-label="搜索"
            aria-pressed={search}
            onClick={() => {
              setSearch(!search);
              setQ("");
            }}
          >
            {search ? <X /> : <Search />}
          </button>
          <a href="/admin" className="add" aria-label="管理和添加">
            <Plus />
          </a>
        </nav>
      </header>
      {view === "画廊" && (
        <>
          <section className="hero">
            <h1>
              Things I imagine<span>.</span>
              <br />
              Things I build<span>.</span>
            </h1>
            <img src="/art/star.webp" alt="" fetchPriority="high" />
          </section>
          <div className="filters">
            {["全部", "想法", "项目"].map((x) => (
              <button key={x} aria-pressed={filter === x} onClick={() => setFilter(x)}>
                {x}
              </button>
            ))}
          </div>
        </>
      )}
      {search && (
        <div className="search">
          <Search size={19} />
          <input
            autoFocus
            placeholder="搜索想法、项目和仓库"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      )}
      {!results.length ? (
        <div className="empty">
          {cards.length ? (
            <button onClick={() => toggle("画廊")}>没有找到，查看全部</button>
          ) : (
            <a href="/admin">＋ 添加第一张卡片</a>
          )}
        </div>
      ) : view === "星图" ? (
        <Sky key={q} cards={results} open={open} />
      ) : (
        <section className="gridwall">
          {results.map((c) => (
            <Tile key={c.id} card={c} cards={cards} open={open} tone={c.kind === "idea" ? counter++ : 0} />
          ))}
        </section>
      )}
      {active && (
        <Dialog label={active.title} close={() => open(undefined)}>
          {(active.cover || active.kind === "project") && <Artwork {...active} />}
          <div className="detail">
            <div className="category">
              {active.kind === "idea" ? (
                <>
                  <Sparkle />
                  {active.source ? "想法 · 摘自项目简介" : "想法"}
                </>
              ) : (
                <>
                  <Github />
                  项目
                </>
              )}
              <Out card={active} />
            </div>
            <h2>{active.title}</h2>
            {active.text && <p>{active.text}</p>}
            {related(active, cards).map((x) => (
              <button className="rowlink" key={x.id} onClick={() => open(x)}>
                <Link2 size={18} />
                {x.title}
                <ArrowUpRight size={18} />
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </main>
  );
}
