// Hiển thị khối trên trang công khai (và trong khung xem trước của trình dựng).
import { Link, useRouteLoaderData } from "react-router";
import { useState, type CSSProperties, type ReactNode } from "react";
import { pick, localePath, t, type Lang, type L10n } from "~/lib/i18n";
import { renderMarkdown } from "~/lib/markdown";
import { RoughBox, RoughMark } from "~/components/rough/rough";
import { PosterRail } from "~/components/site/Poster";
import { SocialIcon } from "~/components/site/Social";
import { ContactForm } from "~/components/site/ContactForm";
import type { ResolvedBlock } from "~/lib/pages.server";
import type { loader as rootLoader } from "~/root";

type P = { b: ResolvedBlock; lang: Lang };
const L = (v: unknown, lang: Lang) => pick(v as L10n, lang);
const isExternal = (u: string) => /^https?:/i.test(u);

function Href({ to, lang, className, children, style }: { to: string; lang: Lang; className?: string; children: ReactNode; style?: CSSProperties }) {
  if (!to) return <span className={className}>{children}</span>;
  if (isExternal(to) || to.startsWith("mailto:") || to.startsWith("tel:")) return <a href={to} className={className} style={style} target={isExternal(to) ? "_blank" : undefined} rel="noopener">{children}</a>;
  if (to.startsWith("#")) return <a href={to} className={className} style={style}>{children}</a>;
  return <Link to={localePath(lang, to)} className={className} style={style}>{children}</Link>;
}

function Profile({ b, lang }: P) {
  const root = useRouteLoaderData<typeof rootLoader>("root");
  if (!root) return null;
  const { site } = root;
  const bio = L(b.data.bio, lang) || pick(site.bio, lang);
  return (
    <header className="text-center">
      <div className="mx-auto mb-4 grid place-items-center w-[104px] h-[104px] rounded-[30px] relative text-white text-[40px] font-extrabold border-[3px] border-ink"
        style={{ background: "conic-gradient(from 210deg,#ff6a3d,#7b5cff,#18c3a4,#ff6a3d)", boxShadow: "5px 5px 0 var(--ink)" }}>
        {site.name.split(" ").slice(-2).map((w) => w[0]).join("")}
        <span className="absolute -right-2 -bottom-2 w-7 h-7 rounded-full bg-bg border-[3px] border-ink grid place-items-center"><span className="w-[11px] h-[11px] rounded-full bg-green-500" /></span>
      </div>
      <h1 className="text-[32px] font-extrabold tracking-tight leading-tight"><RoughMark seed="name">{site.name}</RoughMark></h1>
      <div className="text-sm text-muted font-semibold">@{site.handle}</div>
      <p className="text-muted text-[17px] font-semibold mx-auto mt-3 max-w-[460px] text-pretty">
        {bio.split("**").map((s, i) => (i % 2 ? <b key={i} className="text-ink font-extrabold">{s}</b> : s))}
      </p>
      {b.data.showChips !== false && (
        <div className="flex flex-wrap gap-2 justify-center mt-4">
          {(site.chips[lang] ?? site.chips.vi ?? []).map((c) => <span key={c} className="text-sm font-bold px-3 pt-1 pb-0.5 rounded-full border-2 border-ink bg-paper">{c}</span>)}
        </div>
      )}
      {b.data.showSocials !== false && (
        <nav className="flex gap-2.5 justify-center mt-5" aria-label="Social">
          {site.socials.map((s) => (
            <a key={s.url} href={s.url} target="_blank" rel="noopener" aria-label={s.kind}
              className="w-11 h-11 rounded-[14px] grid place-items-center bg-paper border-2 border-ink transition hover:-translate-x-0.5 hover:-translate-y-0.5" style={{ boxShadow: "3px 3px 0 var(--ink)" }}>
              <SocialIcon kind={s.kind} />
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}

function Heading({ b, lang }: P) {
  const d = b.data;
  const text = L(d.text, lang);
  const sub = L(d.sub, lang);
  const lvl = String(d.level ?? "2");
  const cls = { "1": "text-4xl sm:text-5xl", "2": "text-3xl sm:text-4xl", "3": "text-2xl", eyebrow: "text-[13px] tracking-[.14em] uppercase text-muted" }[lvl] ?? "text-3xl";
  const inner = d.mark && d.mark !== "none" ? <RoughMark kind={d.mark as "underline"} seed={b.id}>{text}</RoughMark> : text;
  const Tag = (lvl === "1" ? "h1" : lvl === "3" ? "h3" : "h2") as "h2";
  return (
    <div style={{ textAlign: d.align === "center" ? "center" : "left" }}>
      <Tag className={`${cls} font-extrabold leading-tight`}>{inner}</Tag>
      {sub && <p className="text-lg text-muted font-semibold mt-2">{sub}</p>}
    </div>
  );
}

function Img({ b, lang }: P) {
  const src = b.$?.src as string | null;
  if (!src) return null;
  const img = <img src={src} alt={L(b.data.alt, lang)} loading="lazy" className={`w-full ${b.data.rounded !== false ? "rounded-[var(--radius)]" : ""}`} />;
  return (
    <figure>
      {b.data.link ? <Href to={String(b.data.link)} lang={lang}>{img}</Href> : img}
      {L(b.data.caption, lang) && <figcaption className="text-sm text-muted font-semibold mt-2 text-center">{L(b.data.caption, lang)}</figcaption>}
    </figure>
  );
}

function Buttons({ b, lang }: P) {
  const items = (b.data.items as { label: L10n; url: string; style: string }[]) ?? [];
  return (
    <div className={`flex flex-wrap gap-3 ${b.data.align === "center" ? "justify-center" : ""}`}>
      {items.map((it, i) => (
        <Href key={i} to={it.url} lang={lang} className={it.style === "link" ? "font-bold underline" : `btn ${it.style === "primary" ? "btn-primary" : ""}`}>{pick(it.label, lang)}</Href>
      ))}
    </div>
  );
}

function Cards({ b, lang }: P) {
  const items = (b.data.items as { title: L10n; text: L10n; url?: string }[]) ?? [];
  const srcs = (b.$?.srcs as (string | null)[]) ?? [];
  const cols = { "2": "sm:grid-cols-2", "3": "sm:grid-cols-2 lg:grid-cols-3", "4": "sm:grid-cols-2 lg:grid-cols-4" }[String(b.data.columns)] ?? "sm:grid-cols-3";
  return (
    <div className={`grid gap-5 ${cols}`}>
      {items.map((it, i) => {
        const card = (
          <RoughBox seed={`${b.id}-${i}`} className="p-5 h-full" fill="var(--paper)" opts={{ fillStyle: "solid" }}>
            {srcs[i] && <img src={srcs[i]!} alt="" className="w-full aspect-[16/10] object-cover rounded-xl mb-3" loading="lazy" />}
            <h3 className="text-xl font-extrabold leading-snug">{pick(it.title, lang)}</h3>
            {pick(it.text, lang) && <p className="text-muted font-medium mt-1">{pick(it.text, lang)}</p>}
          </RoughBox>
        );
        return it.url ? <Href key={i} to={it.url} lang={lang} className="block hover:-translate-y-0.5 transition">{card}</Href> : <div key={i}>{card}</div>;
      })}
    </div>
  );
}

function Faq({ b, lang }: P) {
  const items = (b.data.items as { q: L10n; a: L10n }[]) ?? [];
  return (
    <div className="grid gap-3">
      {items.map((it, i) => (
        <details key={i} className="group border-b-2 border-dashed border-muted/40 pb-3">
          <summary className="cursor-pointer text-lg font-extrabold list-none flex justify-between gap-4">{pick(it.q, lang)}<span className="transition group-open:rotate-45">+</span></summary>
          <div className="prose-cms mt-2" dangerouslySetInnerHTML={{ __html: renderMarkdown(pick(it.a, lang)) }} />
        </details>
      ))}
    </div>
  );
}

function ChildPages({ b, lang }: P) {
  const pages = (b.$?.pages as { path: string; title: string; desc: string }[]) ?? [];
  if (!pages.length) return null;
  if (b.data.style === "list") return <ul className="grid gap-2">{pages.map((p) => <li key={p.path}><Link className="text-lg font-bold underline" to={localePath(lang, p.path)}>{p.title}</Link>{p.desc && <span className="text-muted"> — {p.desc}</span>}</li>)}</ul>;
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {pages.map((p) => (
        <Link key={p.path} to={localePath(lang, p.path)} className="block">
          <RoughBox seed={p.path} className="p-5 h-full" fill="var(--paper)" opts={{ fillStyle: "solid" }}>
            <h3 className="text-xl font-extrabold">{p.title} →</h3>
            {p.desc && <p className="text-muted font-medium mt-1">{p.desc}</p>}
          </RoughBox>
        </Link>
      ))}
    </div>
  );
}

function Spacer({ b }: P) {
  return <div style={{ height: Number(b.data.size) || 40 }} className="grid items-center">{b.data.line ? <RoughBox seed={b.id} className="h-0" padding={0} /> : null}</div>;
}

function PosterBlock({ b, lang }: P) {
  const c = b.$ as { collection: { title: L10n; link_url: string | null; link_label: L10n }; posters: never[] } | undefined;
  if (!c?.posters.length) return null;
  return (
    <PosterRail posters={c.posters} lang={lang} label={pick(c.collection.title, lang)}
      labels={{ prev: t(lang, "poster.prev"), next: t(lang, "poster.next"), swipe: t(lang, "home.swipe") }}>
      {b.data.showTitle !== false && (
        <h2 className="px-6 text-[13px] font-extrabold tracking-[.14em] uppercase text-muted">
          {t(lang, "home.doing")}: {pick(c.collection.title, lang)}
          {c.collection.link_url && <> · <a className="underline" href={c.collection.link_url} target="_blank" rel="noopener">{pick(c.collection.link_label, lang) || t(lang, "home.try")}</a></>}
        </h2>
      )}
    </PosterRail>
  );
}

function LatestPosts({ b, lang }: P) {
  const posts = (b.$?.posts as { id: string; slug: string; title: string; excerpt: string | null; published_at: number; cover: string | null }[]) ?? [];
  if (!posts.length) return null;
  const fmt = new Intl.DateTimeFormat(lang === "vi" ? "vi-VN" : "en-US", { dateStyle: "medium" });
  const title = L(b.data.title, lang);
  return (
    <section>
      {title && <h2 className="text-[13px] font-extrabold tracking-[.14em] uppercase text-muted mb-4">{title}</h2>}
      <div className={`grid gap-5 ${b.data.layout === "list" ? "" : "sm:grid-cols-2"}`}>
        {posts.map((p) => (
          <Link key={p.id} to={localePath(lang, `/blog/${p.slug}`)} className="block group">
            <RoughBox seed={p.id} className="p-5 h-full" fill="var(--paper)" opts={{ fillStyle: "solid" }}>
              {p.cover && b.data.layout !== "list" && <img src={p.cover} alt="" className="w-full aspect-[16/9] object-cover rounded-xl mb-3" loading="lazy" />}
              <div className="text-xs font-bold text-muted">{fmt.format(p.published_at * 1000)}</div>
              <h3 className="text-xl font-extrabold leading-snug group-hover:underline">{p.title}</h3>
              {p.excerpt && <p className="text-muted font-medium mt-1 line-clamp-2">{p.excerpt}</p>}
            </RoughBox>
          </Link>
        ))}
      </div>
      <p className="mt-5"><Link className="font-bold underline" to={localePath(lang, "/blog")}>{t(lang, "home.allPosts")} →</Link></p>
    </section>
  );
}

function Embed({ b, lang }: P) {
  const src = b.$?.src as string | null;
  if (!src) return null;
  return (
    <figure>
      <iframe src={src} title={L(b.data.caption, lang) || "embed"} loading="lazy" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
        className="w-full rounded-[var(--radius)] border-2 border-ink" style={{ aspectRatio: String(b.data.ratio ?? "16/9") }}
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" />
      {L(b.data.caption, lang) && <figcaption className="text-sm text-muted font-semibold mt-2 text-center">{L(b.data.caption, lang)}</figcaption>}
    </figure>
  );
}

function Gallery({ b, lang }: P) {
  const items = (b.data.items as { caption: L10n }[]) ?? [];
  const srcs = (b.$?.srcs as (string | null)[]) ?? [];
  const [open, setOpen] = useState<number | null>(null);
  const cols = { "2": "grid-cols-2", "3": "grid-cols-2 sm:grid-cols-3", "4": "grid-cols-2 sm:grid-cols-4" }[String(b.data.columns)] ?? "grid-cols-3";
  return (
    <>
      <div className={`grid gap-3 ${cols}`}>
        {items.map((it, i) => srcs[i] && (
          <button key={i} onClick={() => setOpen(i)} className="block">
            <img src={srcs[i]!} alt={pick(it.caption, lang)} loading="lazy" className="w-full aspect-square object-cover rounded-xl hover:opacity-90" />
          </button>
        ))}
      </div>
      {open !== null && srcs[open] && (
        <div className="fixed inset-0 z-50 bg-black/85 grid place-items-center p-4" onClick={() => setOpen(null)} role="dialog">
          <figure className="max-w-5xl">
            <img src={srcs[open]!} alt="" className="max-h-[85dvh] mx-auto rounded-xl" />
            <figcaption className="text-white text-center mt-3 font-semibold">{pick(items[open].caption, lang)}</figcaption>
          </figure>
        </div>
      )}
    </>
  );
}

const RENDER: Record<string, (p: P) => ReactNode> = {
  profile: Profile, heading: Heading, text: ({ b, lang }) => <div className="prose-cms" dangerouslySetInnerHTML={{ __html: renderMarkdown(L(b.data.body, lang)) }} />,
  image: Img, buttons: Buttons, cards: Cards, faq: Faq, child_pages: ChildPages, spacer: Spacer,
  poster_rail: PosterBlock, latest_posts: LatestPosts, contact_form: ({ b, lang }) => <ContactForm lang={lang} title={L(b.data.title, lang)} />,
  embed: Embed, gallery: Gallery,
};

const WIDTH: Record<string, string> = { narrow: "max-w-[720px]", normal: "max-w-[1100px]", full: "max-w-none" };
const SPACE: Record<string, string> = { none: "", sm: "mt-4", md: "mt-10", lg: "mt-16" };
const BG: Record<string, CSSProperties> = {
  none: {}, paper: { background: "var(--paper)" }, accent: { background: "var(--accent)", color: "#fff" }, ink: { background: "var(--ink)", color: "var(--bg)" },
};

export function BlockView({ b, lang }: P) {
  const R = RENDER[b.type];
  if (!R) return null;
  const d = b.data;
  const bg = String(d._bg ?? "none");
  const fullBleed = b.type === "poster_rail";
  const inner = <R b={b} lang={lang} />;
  return (
    <section id={d._anchor ? String(d._anchor).replace(/^#/, "") : undefined} data-block={b.type}
      className={`${SPACE[String(d._space ?? "md")] ?? "mt-10"} ${bg !== "none" ? "py-10" : ""}`} style={BG[bg]}>
      <div className={`mx-auto w-full ${WIDTH[String(d._width ?? "normal")] ?? WIDTH.normal} ${fullBleed ? "" : "px-5 sm:px-6"}`}>
        {d._sketch && !fullBleed ? <RoughBox seed={`sk-${b.id}`} className="p-6 sm:p-8" fill="var(--paper)" opts={{ fillStyle: "solid" }}>{inner}</RoughBox> : inner}
      </div>
    </section>
  );
}

export function PageBlocks({ blocks, lang }: { blocks: ResolvedBlock[]; lang: Lang }) {
  return <div className="pb-6">{blocks.map((b) => <BlockView key={b.id} b={b} lang={lang} />)}</div>;
}
