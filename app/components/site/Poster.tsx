import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Layer, PosterData } from "~/lib/poster";
import { assetUrl } from "~/lib/poster-asset";
import { pick, type Lang } from "~/lib/i18n";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** *nhấn* → <em>, ~nhỏ~ → <small>, xuống dòng → <br>. Không dùng innerHTML. */
export function RichLine({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {line.split(/(\*[^*]+\*|~[^~]+~)/g).map((part, j) =>
            part.startsWith("*") && part.endsWith("*") && part.length > 2 ? <em key={j}>{part.slice(1, -1)}</em>
              : part.startsWith("~") && part.endsWith("~") && part.length > 2 ? <small key={j} style={{ fontSize: ".75em", opacity: 0.7 }}>{part.slice(1, -1)}</small>
                : <Fragment key={j}>{part}</Fragment>)}
        </Fragment>
      ))}
    </>
  );
}

function LayerView({ layer, lang, index, total }: { layer: Layer; lang: Lang; index: number; total: number }) {
  const st = ("style" in layer ? layer.style : {}) as CSSProperties;
  switch (layer.type) {
    case "bubble":
      return <div className={`b ${layer.size} t-${layer.tail}${layer.think ? " think" : ""}`} style={st}><RichLine text={pick(layer.text, lang)} /></div>;
    case "image":
      return <img className={`critter${layer.wobble ? " wobble" : ""}`} src={assetUrl(layer.src)} alt={pick(layer.alt, lang)} style={st} loading="lazy" />;
    case "sticker":
      return <span className="sticker" style={st}>{pick(layer.text, lang)}</span>;
    case "cta":
      return <span className="cta" style={st}>{pick(layer.text, lang)}</span>;
    case "num":
      return <span className={`num${layer.light ? " light" : ""}`}>{index + 1}/{total}</span>;
    case "burst":
      return <div className="burst" />;
    case "ground":
      return <div className="ground" style={layer.color ? { background: layer.color } : undefined} />;
  }
}

export function Poster({ poster, lang, index, total, mini }: { poster: PosterData; lang: Lang; index: number; total: number; mini?: boolean }) {
  const style: CSSProperties = poster.bg_url
    ? { backgroundImage: `url(${poster.bg_url})` }
    : { background: poster.bg_color ?? "#ddd" };
  const inner = poster.layers.map((l, i) => <LayerView key={i} layer={l} lang={lang} index={index} total={total} />);
  const cls = `poster${mini ? " mini" : ""}`;
  return poster.href
    ? <a className={cls} style={style} href={poster.href} target="_blank" rel="noopener">{inner}</a>
    : <section className={cls} style={style}>{inner}</section>;
}

/** Dải poster cuộn ngang có chấm, mũi tên, phím ←/→ */
export function PosterRail({ posters, lang, label, labels, children }: {
  posters: PosterData[]; lang: Lang; label: string; labels: { prev: string; next: string; swipe: string }; children?: ReactNode;
}) {
  const rail = useRef<HTMLElement>(null);
  const [cur, setCur] = useState(0);
  const go = (i: number) => {
    const el = rail.current?.children[Math.max(0, Math.min(posters.length - 1, i))] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  };
  useEffect(() => {
    const r = rail.current;
    if (!r) return;
    const mark = () => {
      const mid = r.scrollLeft + r.clientWidth / 2;
      let best = 0, d = Infinity;
      [...r.children].forEach((c, i) => {
        const el = c as HTMLElement;
        const x = Math.abs(el.offsetLeft + el.offsetWidth / 2 - mid);
        if (x < d) { d = x; best = i; }
      });
      setCur(best);
    };
    const onScroll = () => requestAnimationFrame(mark);
    r.addEventListener("scroll", onScroll, { passive: true });
    mark();
    return () => r.removeEventListener("scroll", onScroll);
  }, [posters.length]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,select")) return;
      if (e.key === "ArrowRight") go(cur + 1);
      if (e.key === "ArrowLeft") go(cur - 1);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });
  return (
    <>
      {children}
      <main className="rail" ref={rail} aria-label={label}>
        {posters.map((p, i) => <Poster key={p.id} poster={p} lang={lang} index={i} total={posters.length} />)}
      </main>
      <nav className="flex items-center justify-between gap-3 px-4 sm:px-6 -mt-4">
        <span className="text-sm text-muted">{labels.swipe}</span>
        <div className="flex flex-wrap gap-1.5">
          {posters.map((p, i) => (
            <button key={p.id} aria-label={`Poster ${i + 1}`} onClick={() => go(i)}
              className="h-2 rounded-full transition-all" style={{ width: i === cur ? 22 : 8, background: i === cur ? "var(--ink)" : "var(--muted)", opacity: i === cur ? 1 : 0.35 }} />
          ))}
        </div>
        <div className="hidden gap-2 [@media(hover:hover)]:flex">
          <button className="btn size-10 !px-0 text-xl" aria-label={labels.prev} onClick={() => go(cur - 1)}><ChevronLeft size={20} aria-hidden /></button>
          <button className="btn size-10 !px-0 text-xl" aria-label={labels.next} onClick={() => go(cur + 1)}><ChevronRight size={20} aria-hidden /></button>
        </div>
      </nav>
    </>
  );
}
