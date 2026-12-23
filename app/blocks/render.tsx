import { fmtDateTime, isoVN } from "~/lib/time";
// Hiển thị khối trên trang công khai (và trong khung xem trước của trình dựng).
import { Link, useRouteLoaderData } from "react-router";
import { useState, type CSSProperties, type ReactNode } from "react";
import { pick, localePath, t, type Lang, type L10n } from "~/lib/i18n";
import { Illustration } from "~/components/rough/rough";
import { PosterRail } from "~/components/site/Poster";
import { SocialIcon } from "~/components/site/Social";
import { ContactForm } from "~/components/site/ContactForm";
import type { ResolvedBlock } from "~/lib/pages.server";
import type { loader as rootLoader } from "~/root";
import { ArrowRight, ChevronRight, Plus } from "lucide-react";
import { FieldIndex, ReportRow, SearchBox, type FieldCount } from "~/components/site/Report";
import type { Report } from "~/lib/reports.server";
import { BRAND } from "~/lib/brand";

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
  // Điện thoại: căn giữa. Từ sm: nằm ngang cho thấp, để nội dung kế tiếp hiện ngay màn hình đầu
  return (
    <header className="rounded-[28px] border border-line bg-paper px-5 py-6 text-center sm:flex sm:items-center sm:gap-7 sm:p-8 sm:text-left">
      <div className="relative mx-auto mb-3 size-18 shrink-0 animate-rise sm:mx-0 sm:mb-0 sm:size-24">
        <img src={BRAND.avatar} alt={site.name} width={96} height={96} className="size-full rounded-full" />
        <span className="absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full bg-paper ring-4 ring-paper"><span className="size-3 rounded-full bg-success" /></span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="sm:flex sm:flex-wrap sm:items-baseline sm:gap-x-3">
          <h1 className="text-[28px] font-semibold tracking-tight text-balance sm:text-4xl animate-rise">{site.name}</h1>
          <div className="mt-0.5 text-sm text-muted">@{site.handle}</div>
        </div>
        <p className="mx-auto mt-2.5 max-w-xl text-[15px] text-pretty text-muted sm:mx-0 sm:mt-2 sm:max-w-2xl sm:text-base">
          {bio.split("**").map((s, i) => (i % 2 ? <b key={i} className="font-semibold text-ink">{s}</b> : s))}
        </p>
        {b.data.showChips !== false && (
          <div className="mt-3.5 flex flex-wrap justify-center gap-1.5 sm:justify-start">
            {(site.chips[lang] ?? site.chips.vi ?? []).map((c) => <span key={c} className="rounded-full border border-line bg-bg/60 px-2.5 py-0.5 text-[13px] font-medium">{c}</span>)}
          </div>
        )}
      </div>
      {b.data.showSocials !== false && (
        <nav className="mt-4 flex shrink-0 justify-center gap-2 sm:mt-0" aria-label="Social">
          {site.socials.map((s) => (
            <a key={s.url} href={s.url} target="_blank" rel="noopener" aria-label={s.kind} title={s.kind}
              className="grid size-11 place-items-center rounded-2xl border border-line bg-paper text-ink/80 transition hover:-translate-y-0.5 hover:text-accent hover:shadow-md">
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
  const cls = { "1": "text-4xl sm:text-6xl font-semibold tracking-tight", "2": "text-3xl sm:text-4xl font-semibold tracking-tight", "3": "text-2xl font-semibold", eyebrow: "eyebrow" }[lvl] ?? "text-3xl";
  const inner = d.style === "gradient" ? <span className="bg-linear-to-r from-accent to-accent2 bg-clip-text text-transparent">{text}</span> : text;
  const Tag = (lvl === "1" ? "h1" : lvl === "3" ? "h3" : "h2") as "h2";
  return (
    <div style={{ textAlign: d.align === "center" ? "center" : "left" }}>
      <Tag className={`${cls} leading-tight text-balance`}>{inner}</Tag>
      {sub && <p className={`mt-3 text-lg text-muted text-pretty ${d.align === "center" ? "mx-auto" : ""} max-w-2xl`}>{sub}</p>}
    </div>
  );
}

function Img({ b, lang }: P) {
  const src = b.$?.src as string | null;
  if (!src) return null;
  const img = <img src={src} alt={L(b.data.alt, lang)} loading="lazy" className={`w-full ${b.data.rounded !== false ? "rounded-3xl border border-line" : ""}`} />;
  return (
    <figure>
      {b.data.link ? <Href to={String(b.data.link)} lang={lang}>{img}</Href> : img}
      {L(b.data.caption, lang) && <figcaption className="mt-3 text-center text-sm text-muted">{L(b.data.caption, lang)}</figcaption>}
    </figure>
  );
}

function Buttons({ b, lang }: P) {
  const items = (b.data.items as { label: L10n; url: string; style: string }[]) ?? [];
  return (
    <div className={`flex flex-wrap gap-3 ${b.data.align === "center" ? "justify-center" : ""}`}>
      {items.map((it, i) => (
        <Href key={i} to={it.url} lang={lang} className={it.style === "link" ? "inline-flex h-12 items-center font-medium text-accent hover:underline" : `btn btn-lg ${it.style === "primary" ? "btn-primary" : "btn-outline"}`}>{pick(it.label, lang)}</Href>
      ))}
    </div>
  );
}

function Cards({ b, lang }: P) {
  const items = (b.data.items as { title: L10n; text: L10n; alt?: L10n; url?: string; url_en?: string }[]) ?? [];
  const srcs = (b.$?.srcs as (string | null)[]) ?? [];
  const one = items.length === 1; // một thẻ → trải ngang, không để lẻ một góc lưới
  const cols = one ? "" : { "2": "sm:grid-cols-2", "3": "sm:grid-cols-2 lg:grid-cols-3", "4": "sm:grid-cols-2 lg:grid-cols-4" }[String(b.data.columns)] ?? "sm:grid-cols-3";
  return (
    <div className={`grid gap-3.5 sm:gap-5 ${cols}`}>
      {items.map((it, i) => {
        const to = (lang === "en" && it.url_en) || it.url;
        const card = (
          <div className={`card h-full overflow-hidden ${to ? "card-hover" : ""} ${one && srcs[i] ? "sm:grid sm:grid-cols-2 sm:items-center" : ""}`}>
            {srcs[i] && <img src={srcs[i]!} alt={pick(it.alt, lang)} className={`w-full object-cover ${one ? "aspect-[1200/630]" : "aspect-[16/10]"}`} loading="lazy" decoding="async" />}
            <div className={`p-5 sm:p-6 ${one ? "lg:p-10" : ""}`}>
              <h3 className={`font-semibold tracking-tight ${one ? "text-xl sm:text-2xl" : "text-lg"}`}>{pick(it.title, lang)}{to && <ArrowRight size={18} className="ml-1 inline text-accent" aria-hidden />}</h3>
              {pick(it.text, lang) && <p className="mt-2 text-muted text-pretty">{pick(it.text, lang)}</p>}
            </div>
          </div>
        );
        return to ? <Href key={i} to={to} lang={lang} className="block">{card}</Href> : <div key={i}>{card}</div>;
      })}
    </div>
  );
}

function Faq({ b, lang }: P) {
  const items = (b.data.items as { q: L10n; a: L10n }[]) ?? [];
  return (
    <div className="card divide-y divide-line">
      {items.map((it, i) => (
        <details key={i} className="group px-4 sm:px-6 py-3.5 sm:py-5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 sm:gap-4 text-[17px] font-medium [&::-webkit-details-marker]:hidden">
            {pick(it.q, lang)}
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-fill text-muted transition group-open:rotate-45"><Plus size={16} aria-hidden /></span>
          </summary>
          <div className="prose-cms mt-3 !text-base text-muted" dangerouslySetInnerHTML={{ __html: (b.$?.html as string[] | undefined)?.[i] ?? "" }} />
        </details>
      ))}
    </div>
  );
}

function ChildPages({ b, lang }: P) {
  const pages = (b.$?.pages as { path: string; title: string; desc: string }[]) ?? [];
  if (!pages.length) return null;
  if (b.data.style === "list") return <ul className="card divide-y divide-line">{pages.map((p) => <li key={p.path}><Link className="flex items-center justify-between gap-3 sm:gap-4 px-4 sm:px-6 py-3 sm:py-4 hover:bg-fill/50" to={localePath(lang, p.path)}><span><span className="font-medium">{p.title}</span>{p.desc && <span className="block text-sm text-muted">{p.desc}</span>}</span><ChevronRight size={18} className="shrink-0 text-muted" aria-hidden /></Link></li>)}</ul>;
  return (
    <div className="grid gap-3.5 sm:gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {pages.map((p) => (
        <Link key={p.path} to={localePath(lang, p.path)} className="card card-hover block p-4 sm:p-6">
          <h3 className="text-lg font-semibold tracking-tight">{p.title} <ArrowRight size={18} className="inline text-accent" aria-hidden /></h3>
          {p.desc && <p className="mt-2 text-muted">{p.desc}</p>}
        </Link>
      ))}
    </div>
  );
}

function Spacer({ b }: P) {
  return <div style={{ height: Number(b.data.size) || 40 }} className="grid items-center">{b.data.line ? <hr className="border-line" /> : null}</div>;
}

function PosterBlock({ b, lang }: P) {
  const c = b.$ as { collection: { title: L10n; link_url: string | null; link_label: L10n }; posters: never[] } | undefined;
  if (!c?.posters.length) return null;
  return (
    <PosterRail posters={c.posters} lang={lang} label={pick(c.collection.title, lang)}
      labels={{ prev: t(lang, "poster.prev"), next: t(lang, "poster.next"), swipe: t(lang, "home.swipe") }}>
      {b.data.showTitle !== false && (
        <h2 className="eyebrow px-4 sm:px-6">
          {t(lang, "home.doing")}: {pick(c.collection.title, lang)}
          {c.collection.link_url && <> · <a className="text-accent hover:underline" href={c.collection.link_url} target="_blank" rel="noopener">{pick(c.collection.link_label, lang) || t(lang, "home.try")}</a></>}
        </h2>
      )}
    </PosterRail>
  );
}

function FieldIndexBlock({ b, lang }: P) {
  const title = L(b.data.title, lang);
  return (
    <>
      {title && <h2 className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h2>}
      {b.data.search !== false && <div className="mt-4 mb-7 max-w-2xl sm:mb-9"><SearchBox lang={lang} /></div>}
      <FieldIndex counts={(b.$?.counts as FieldCount[]) ?? []} lang={lang} />
    </>
  );
}

function LatestReports({ b, lang }: P) {
  const reports = b.$!.reports as Report[];
  if (!reports.length) return null;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">{L(b.data.title, lang)}</h2>
        <Link className="py-1 text-sm font-medium text-accent hover:underline" to={localePath(lang, "/blog")}>{t(lang, "home.allPosts")}</Link>
      </div>
      {reports.map((r) => <ReportRow key={r.id} r={r} lang={lang} as="h3" />)}
    </>
  );
}

function LatestPosts({ b, lang }: P) {
  if (b.$?.reports) return <LatestReports b={b} lang={lang} />;
  const posts = (b.$?.posts as { id: string; slug: string; title: string; excerpt: string | null; published_at: number; cover: string | null }[]) ?? [];
  if (!posts.length) return null;
  const title = L(b.data.title, lang);
  return (
    <section>
      <div className="mb-4 sm:mb-6 flex items-end justify-between gap-3 sm:gap-4">
        {title ? <h2 className="text-2xl font-semibold tracking-tight">{title}</h2> : <span />}
        <Link className="text-sm font-medium text-accent hover:underline" to={localePath(lang, "/blog")}>{t(lang, "home.allPosts")} <ArrowRight size={15} className="inline" aria-hidden /></Link>
      </div>
      <div className={`grid gap-3.5 sm:gap-5 ${b.data.layout === "list" ? "" : "sm:grid-cols-2"}`}>
        {posts.map((p) => (
          <Link key={p.id} to={localePath(lang, `/blog/${p.slug}`)} className="card card-hover group block overflow-hidden">
            {p.cover && b.data.layout !== "list" && <img src={p.cover} alt="" className="aspect-[16/9] w-full object-cover" loading="lazy" />}
            <div className="p-4 sm:p-6">
              <time className="text-xs text-muted tabular-nums" dateTime={isoVN(p.published_at)}>{fmtDateTime(p.published_at)}</time>
              <h3 className="mt-1 text-lg font-semibold leading-snug tracking-tight group-hover:text-accent">{p.title}</h3>
              {p.excerpt && <p className="mt-2 line-clamp-2 text-muted">{p.excerpt}</p>}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Embed({ b, lang }: P) {
  const src = b.$?.src as string | null;
  if (!src) return null;
  return (
    <figure>
      <iframe src={src} title={L(b.data.caption, lang) || "embed"} loading="lazy" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
        className="w-full rounded-3xl border border-line bg-fill" style={{ aspectRatio: String(b.data.ratio ?? "16/9") }}
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" />
      {L(b.data.caption, lang) && <figcaption className="mt-3 text-center text-sm text-muted">{L(b.data.caption, lang)}</figcaption>}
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
            <img src={srcs[i]!} alt={pick(it.caption, lang)} loading="lazy" className="aspect-square w-full rounded-2xl object-cover transition hover:opacity-90" />
          </button>
        ))}
      </div>
      {open !== null && srcs[open] && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-3 sm:p-4 backdrop-blur-sm" onClick={() => setOpen(null)} role="dialog">
          <figure className="max-w-5xl">
            <img src={srcs[open]!} alt="" className="max-h-[85dvh] mx-auto rounded-xl" />
            <figcaption className="mt-3 text-center text-white/90">{pick(items[open].caption, lang)}</figcaption>
          </figure>
        </div>
      )}
    </>
  );
}

function IllustrationBlock({ b, lang }: P) {
  const d = b.data;
  const size = { sm: "max-w-[260px]", md: "max-w-[420px]", lg: "max-w-[640px]" }[String(d.size ?? "md")] ?? "max-w-[420px]";
  const title = L(d.title, lang), body = L(d.body, lang);
  const art = <Illustration preset={String(d.preset ?? "workspace")} className={`mx-auto w-full ${size}`} label={title || undefined} />;
  if (d.side === "none" || (!title && !body)) return art;
  return (
    <div className={`grid items-center gap-6 sm:gap-10 md:grid-cols-2 ${d.side === "left" ? "md:[&>*:first-child]:order-2" : ""}`}>
      {art}
      <div>
        {title && <h2 className="text-3xl font-semibold tracking-tight text-balance">{title}</h2>}
        {body && <div className="prose-cms mt-3 sm:mt-4 text-muted" dangerouslySetInnerHTML={{ __html: String(b.$?.html ?? "") }} />}
      </div>
    </div>
  );
}

const RENDER: Record<string, (p: P) => ReactNode> = {
  illustration: IllustrationBlock,
  profile: Profile, heading: Heading, text: ({ b }) => <div className="prose-cms" dangerouslySetInnerHTML={{ __html: String(b.$?.html ?? "") }} />,
  image: Img, buttons: Buttons, cards: Cards, faq: Faq, child_pages: ChildPages, spacer: Spacer,
  poster_rail: PosterBlock, latest_posts: LatestPosts, field_index: FieldIndexBlock, contact_form: ({ b, lang }) => <ContactForm lang={lang} title={L(b.data.title, lang)} />,
  embed: Embed, gallery: Gallery,
};

const WIDTH: Record<string, string> = { narrow: "max-w-[720px]", normal: "max-w-[1100px]", full: "max-w-none" };
const SPACE: Record<string, string> = { none: "", sm: "mt-3 sm:mt-6", md: "mt-7 sm:mt-16", lg: "mt-10 sm:mt-28" };
const BG: Record<string, string> = {
  none: "", paper: "bg-paper border-y border-line", subtle: "bg-fill/60",
  accent: "bg-accent text-white [--ink:#fff] [--muted:rgb(255_255_255/.8)] [--line:rgb(255_255_255/.2)] [--paper:rgb(255_255_255/.1)] [--fill:rgb(255_255_255/.12)]",
  ink: "bg-ink text-bg [--muted:color-mix(in_srgb,var(--bg)_65%,transparent)] [--line:color-mix(in_srgb,var(--bg)_15%,transparent)]",
};

export function BlockView({ b, lang }: P) {
  const R = RENDER[b.type];
  if (!R) return null;
  const d = b.data;
  const bg = String(d._bg ?? "none");
  const fullBleed = b.type === "poster_rail";
  return (
    <section id={d._anchor ? String(d._anchor).replace(/^#/, "") : undefined} data-block={b.type}
      className={`scroll-mt-24 ${SPACE[String(d._space ?? "md")] ?? "mt-16"} ${bg !== "none" ? `py-7 sm:py-20 ${BG[bg] ?? ""}` : ""}`}>
      <div className={`mx-auto w-full ${WIDTH[String(d._width ?? "normal")] ?? WIDTH.normal} ${fullBleed ? "" : "px-5 sm:px-6"}`}>
        <R b={b} lang={lang} />
      </div>
    </section>
  );
}

export function PageBlocks({ blocks, lang }: { blocks: ResolvedBlock[]; lang: Lang }) {
  return <div className="pb-12 sm:pb-20">{blocks.map((b) => <BlockView key={b.id} b={b} lang={lang} />)}</div>;
}
