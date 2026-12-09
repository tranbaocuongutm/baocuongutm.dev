import { fmtDateTime, fmtDay, isoVN } from "~/lib/time";
import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/post";
import { localePath, pick, resolveLang, t, type Lang } from "~/lib/i18n";
import { getPublishedBySlug, listPublished } from "~/lib/posts.server";
import { requireModule } from "~/lib/site.server";
import { faqs, images, plainText, readingMinutes, renderMarkdown, toc, wordCount } from "~/lib/markdown";
import { mediaUrl } from "~/lib/media.server";
import { mediaSrcAbs } from "~/lib/media-url";
import { json } from "~/lib/db.server";
import { abs, breadcrumbLd, personLd, seo, SITE, websiteLd } from "~/lib/seo";
import type { loader as rootLoader } from "~/root";
import { ArrowLeft, ArrowRight, ListTree } from "lucide-react";
import { BRAND } from "~/lib/brand";
import { renderNote } from "~/lib/note";
import { Subscribe } from "~/components/site/Subscribe";

export async function loader({ params, context }: Route.LoaderArgs) {
  const lang = resolveLang(params.lang);
  await requireModule(context, "blog");
  const found = await getPublishedBySlug(context, lang, params.slug);
  if (!found) throw new Response("Not found", { status: 404 });
  const { post, alternates, tags } = found;
  const latest = await listPublished(context, lang, 8);
  const category = post.category ? pick(json(post.category, {}), lang) : null;
  const related = latest.filter((p) => p.post_id !== post.post_id)
    .sort((a, b) => Number(b.category === post.category) - Number(a.category === post.category)).slice(0, 3)
    .map((p) => ({ slug: p.slug, title: p.title, excerpt: p.excerpt, cover: mediaUrl(p.cover_key) }));
  return {
    lang, tags, related,
    post: {
      ...post, html: renderMarkdown(post.body), minutes: readingMinutes(post.body), words: wordCount(post.body),
      cover: mediaUrl(post.cover_key), category, toc: toc(post.body), faqs: faqs(post.body),
      images: images(post.body).map((i) => mediaSrcAbs(i.src)), summary: plainText(post.body).slice(0, 300),
    },
    alternates: Object.fromEntries(alternates.map((a) => [a.lang, localePath(a.lang as Lang, `/blog/${a.slug}`)])) as Partial<Record<Lang, string>>,
  };
}

export const meta: Route.MetaFunction = ({ loaderData: d, matches }) => {
  if (!d) return [];
  const { post, lang } = d;
  const root = matches.find((m) => m?.id === "root")?.loaderData as Awaited<ReturnType<typeof rootLoader>> | undefined;
  const name = post.author ?? root?.site.name ?? "Trần Bảo Cường";
  const url = SITE + localePath(lang, `/blog/${post.slug}`);
  const desc = post.seo_desc || post.excerpt || post.summary.slice(0, 158);
  const imgs = [post.cover, ...post.images].filter(Boolean).map((i) => abs(i!));
  return seo({
    title: post.seo_title || post.title, description: desc, lang, path: `/blog/${post.slug}`,
    image: post.cover ?? undefined, imageAlt: post.title, type: "article", alternates: d.alternates,
    article: { published: post.published_at, modified: post.updated_at, author: name, section: post.category, tags: d.tags.map((g) => g.name) },
    jsonLd: [
      {
        "@type": "BlogPosting", "@id": `${url}#article`, mainEntityOfPage: url, url,
        headline: post.title.slice(0, 110), alternativeHeadline: post.seo_title || undefined, description: desc,
        image: imgs.length ? imgs : undefined, inLanguage: lang,
        datePublished: isoVN(post.published_at), dateModified: isoVN(post.updated_at),
        author: { "@id": `${SITE}/#person`, name }, publisher: { "@id": `${SITE}/#person` }, isPartOf: { "@id": `${SITE}/#website` },
        articleSection: post.category ?? undefined, keywords: d.tags.map((g) => g.name).join(", ") || undefined,
        wordCount: post.words, timeRequired: `PT${post.minutes}M`, abstract: post.excerpt || undefined,
        hasPart: post.toc.map((h) => ({ "@type": "WebPageElement", name: h.text, url: `${url}#${h.id}` })),
        speakable: { "@type": "SpeakableSpecification", cssSelector: ["h1", ".post-lead"] },
      },
      breadcrumbLd([{ name: lang === "vi" ? "Trang chủ" : "Home", path: localePath(lang, "/") }, { name: "Blog", path: localePath(lang, "/blog") }, { name: post.title, path: localePath(lang, `/blog/${post.slug}`) }]),
      ...(post.faqs.length ? [{ "@type": "FAQPage", "@id": `${url}#faq`, mainEntity: post.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }] : []),
      personLd(name, (root?.site.socials ?? []).map((s) => s.url)),
      websiteLd(lang),
    ],
  });
};

export default function Post() {
  const { lang, post, alternates, tags, related } = useLoaderData<typeof loader>();
  const other = (Object.keys(alternates) as Lang[]).find((l) => l !== lang);
  const updated = post.updated_at - post.published_at > 86400;
  return (
    <article className="mx-auto max-w-[720px] px-4 py-5 sm:px-5 sm:py-20">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm text-muted">
        <Link to={localePath(lang, "/blog")} className="inline-flex items-center gap-1 font-medium hover:text-ink"><ArrowLeft size={15} aria-hidden />{t(lang, "blog.back")}</Link>
        {post.category && <><span aria-hidden>/</span><span className="truncate">{post.category}</span></>}
      </nav>
      <header className="mt-4 mb-6 sm:mt-8 sm:mb-10">
        <h1 className="text-[28px] font-semibold leading-[1.15] tracking-tight text-balance sm:text-5xl">{post.title}</h1>
        {post.excerpt && <p className="post-lead mt-3 text-lg text-muted text-pretty sm:mt-5 sm:text-xl">{post.excerpt}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted sm:mt-5">
          <span className="font-medium text-ink">{post.author ?? "Trần Bảo Cường"}</span><span aria-hidden>·</span>
          <time className="tabular-nums" dateTime={isoVN(post.published_at)}>{fmtDateTime(post.published_at)}</time>
          {updated && <><span aria-hidden>·</span><span>{t(lang, "blog.updated")} <time className="tabular-nums" dateTime={isoVN(post.updated_at)}>{fmtDateTime(post.updated_at)}</time></span></>}
          <span aria-hidden>·</span><span>{post.minutes} {t(lang, "blog.minutes")}</span>
        </div>
        {other && <Link to={alternates[other]!} hrefLang={other} className="mt-2 inline-block text-sm font-medium text-accent hover:underline">{t(lang, "blog.otherLang")}</Link>}
      </header>
      {post.cover && <img src={post.cover} alt={post.title} width={1200} height={630} className="mb-6 aspect-[1200/630] w-full rounded-2xl border border-line object-cover sm:mb-12 sm:rounded-3xl" decoding="async" fetchPriority="high" />}
      {post.toc.length >= 3 && (
        <details className="card mb-6 p-3 sm:mb-10 sm:p-5" open>
          <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold [&::-webkit-details-marker]:hidden"><ListTree size={18} className="text-accent" aria-hidden />{t(lang, "blog.toc")}</summary>
          <ol className="mt-2 grid gap-1 pl-6 text-[15px] list-decimal marker:text-muted">
            {post.toc.map((h) => <li key={h.id}><a href={`#${h.id}`} className="text-ink/85 hover:text-accent">{h.text}</a></li>)}
          </ol>
        </details>
      )}
      {post.translated_by === "ai" && <p className="mb-4 rounded-xl bg-fill px-3 py-2 text-xs text-muted sm:mb-6">{t(lang, "blog.machine")}{other && alternates[other] ? <> · <a href={alternates[other]} hrefLang={other} className="text-accent underline-offset-2 hover:underline">{t(lang, "blog.otherLang")}</a></> : null}</p>}
      <div className="prose-cms" dangerouslySetInnerHTML={{ __html: post.html }} />
      {post.author_note && (
        <section className="mt-6 rounded-2xl border border-accent/20 bg-accent/5 p-4 sm:mt-10 sm:p-6" aria-labelledby="loi-binh">
          <div className="mb-3 flex items-center gap-3">
            <img src={BRAND.avatar} alt="" width={40} height={40} className="size-10 shrink-0 rounded-full" loading="lazy" />
            <div className="min-w-0">
              <h2 id="loi-binh" className="text-base font-semibold tracking-tight sm:text-lg">{t(lang, "blog.note")}</h2>
              <div className="text-xs text-muted">{post.author ?? "Trần Bảo Cường"}{post.author_note_at ? <> · <time dateTime={isoVN(post.author_note_at)}>{fmtDay(post.author_note_at)}</time></> : null}</div>
            </div>
          </div>
          <blockquote className="note-quote relative grid gap-3 border-l-4 border-accent pl-4 text-[15px] italic leading-relaxed text-ink/90 sm:pl-5 sm:text-base [&_a]:font-medium [&_a]:not-italic [&_a]:text-accent [&_a]:underline [&_a]:decoration-accent/40 [&_a]:underline-offset-4 hover:[&_a]:decoration-accent [&_strong]:font-semibold [&_strong]:not-italic [&_strong]:text-ink"
            dangerouslySetInnerHTML={{ __html: renderNote(post.author_note) }} />
        </section>
      )}
      {tags.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-4 sm:mt-12 sm:pt-6">{tags.map((g) => <span key={g.slug} className="badge">#{g.name}</span>)}</div>
      )}
      <aside className="card mt-6 flex items-start gap-3 p-4 sm:mt-10 sm:p-5" aria-label={t(lang, "blog.author")}>
        <img src={BRAND.avatar} alt="" width={44} height={44} className="size-11 shrink-0 rounded-full" loading="lazy" />
        <div>
          <div className="text-xs text-muted">{t(lang, "blog.author")}</div>
          <div className="font-semibold">{post.author ?? "Trần Bảo Cường"}</div>
          <p className="mt-1 text-sm text-muted">{t(lang, "blog.authorBio")}</p>
        </div>
      </aside>
      <Subscribe source={"post:" + post.slug} lang={lang === "en" ? "en" : "vi"} defaultSegments={post.campaign === "owner" || post.campaign === "gamer" ? [post.campaign] : undefined} />
      {related.length > 0 && (
        <section className="mt-8 sm:mt-14">
          <h2 className="mb-3 text-xl font-semibold tracking-tight sm:mb-5">{t(lang, "blog.related")}</h2>
          <ul className="grid gap-3 sm:grid-cols-3 sm:gap-4">
            {related.map((r) => (
              <li key={r.slug}><Link to={localePath(lang, `/blog/${r.slug}`)} className="card card-hover block h-full overflow-hidden">
                {r.cover && <img src={r.cover} alt="" loading="lazy" decoding="async" className="aspect-[1200/630] w-full object-cover" />}
                <div className="p-3 sm:p-4"><div className="font-semibold leading-snug">{r.title}</div><span className="mt-1 inline-flex items-center gap-1 text-sm text-accent">{t(lang, "blog.read")}<ArrowRight size={14} aria-hidden /></span></div>
              </Link></li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
