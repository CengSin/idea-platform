"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Github, Plus, Search, Sparkle, X } from "lucide-react";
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
    <div
      className={"art mono m" + (seed % 5)}
      style={{ "--h": seed % 360 } as React.CSSProperties}
      aria-hidden
    >
      <span>{title[0]?.toUpperCase()}</span>
    </div>
  );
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
function Tile({ card, open, tone }: { card: Card; open: PickCard; tone: number }) {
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
      {!tone && (
        <div className="swatches" aria-hidden>
          {["#ff7891", "#ffb299", "#ffd964", "#afdf78", "#79b6ff", "#ad90fd"].map((x) => (
            <i key={x} style={{ background: x }} />
          ))}
        </div>
      )}
    </article>
  );
}
export default function Gallery({ cards }: { cards: Card[] }) {
  const [filter, setFilter] = useState("全部");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState(false);
  const [active, open] = useState<Card>();
  const results = cards.filter(
    (c) =>
      (filter === "全部" || (c.kind === "idea" ? "想法" : "项目") === filter) &&
      [c.title, c.text, c.url, c.homepage].join(" ").toLowerCase().includes(q.toLowerCase().trim()),
  );
  const implemented =
    active?.projectIds?.flatMap((id) => cards.filter((p) => p.id === id && p.kind === "project")) || [];
  let counter = 0;
  function reset() {
    setFilter("全部");
    setSearch(false);
    setQ("");
  }
  return (
    <main className="shell">
      <header className="top">
        <Brand />
        <nav>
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
            <button onClick={reset}>没有找到，查看全部</button>
          ) : (
            <a href="/admin">＋ 添加第一张卡片</a>
          )}
        </div>
      ) : (
        <section className="gridwall">
          {results.map((c) => (
            <Tile key={c.id} card={c} open={open} tone={c.kind === "idea" ? counter++ : 0} />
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
                  想法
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
            {implemented.length > 0 && (
              <section className="implemented">
                <h3>已实现项目</h3>
                {implemented.map((p) => (
                  <a key={p.id} href={p.homepage || p.url} target="_blank" rel="noreferrer">
                    <Artwork {...p} />
                    <span>{p.title}</span>
                    <ArrowUpRight size={17} />
                  </a>
                ))}
              </section>
            )}
          </div>
        </Dialog>
      )}
    </main>
  );
}
