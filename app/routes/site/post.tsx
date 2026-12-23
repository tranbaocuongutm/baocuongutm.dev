import { fmtDay, isoVN } from "~/lib/time";
import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/post";
import { localePath, pick, resolveLang, t, type Lang } from "~/lib/i18n";
import { getPublishedBySlug } from "~/lib/posts.server";
import { requireModule } from "~/lib/site.server";
import { faqs, images, plainText, readingMinutes, renderMarkdown, toc, wordCount } from "~/lib/markdown";
import { mediaUrl } from "~/lib/media.server";
import { mediaSrcAbs } from "~/lib/media-url";
import { json } from "~/lib/db.server";
import { abs, breadcrumbLd, personLd, seo, SITE, websiteLd } from "~/lib/seo";
import type { loader as rootLoader } from "~/root";
import { BRAND } from "~/lib/brand";
import { renderNote } from "~/lib/note";
import { Cite } from "~/components/site/Cite";
import { ReportRow } from "~/components/site/Report";
import { specialtyBySlug } from "~/lib/fields";
import { listReports, type Report } from "~/lib/reports.server";
import { Subscribe } from "~/components/site/Subscribe";

export async function loader({ params, context }: Route.LoaderArgs) {
  const lang = resolveLang(params.lang);
  await requireModule(context, "blog");
  const found = await getPublishedBySlug(context, lang, params.slug);
  if (!found) throw new Response("Not found", { status: 404 });
  const { post, alternates, tags } = found;
  const all = await listReports(context, lang);
  const field = specialtyBySlug(all.find((r) => r.id === post.post_id)?.field ?? "");
  const category = post.category ? pick(json(post.category, {}), lang) : null;
  const area = (slug: string) => specialtyBySlug(slug)?.area.id;
  const near = (r: Report) => (r.field === field?.slug ? 2 : area(r.field) === field?.area.id ? 1 : 0);
  const related = all.filter((r) => r.id !== post.post_id).sort((a, b) => near(b) - near(a)).slice(0, 3);
  return {
    lang, tags, related, field: field ? { slug: field.slug, name: pick(field.name, lang) } : null,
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
      breadcrumbLd([{ name: lang === "vi" ? "Trang chủ" : "Home", path: localePath(lang, "/") }, ...(d.field ? [{ name: d.field.name, path: localePath(lang, `/chuyen-nganh/${d.field.slug}`) }] : [{ name: t(lang, "nav.blog"), path: localePath(lang, "/blog") }]), { name: post.title, path: localePath(lang, `/blog/${post.slug}`) }]),
      ...(post.faqs.length ? [{ "@type": "FAQPage", "@id": `${url}#faq`, mainEntity: post.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }] : []),
      personLd(name, (root?.site.socials ?? []).map((s) => s.url)),
      websiteLd(lang),
    ],
  });
};

export default function Post() {
  const { lang, post, alternates, tags, related, field } = useLoaderData<typeof loader>();
  const vi = lang === "vi";
  const other = (Object.keys(alternates) as Lang[]).find((l) => l !== lang);
  const updated = post.updated_at - post.published_at > 86400;
  const author = post.author ?? "Trần Bảo Cường";
  const contents = (
    <ol className="grid list-decimal gap-1.5 pl-5 text-sm marker:text-muted">
      {post.toc.map((h) => <li key={h.id}><a href={`#${h.id}`} className="text-ink/80 hover:text-accent hover:underline">{h.text}</a></li>)}
    </ol>
  );
  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-5 sm:px-6 sm:py-12">
      <article className="grid lg:grid-cols-[minmax(0,1fr)_260px] lg:gap-x-14">
        <header className="min-w-0 border-b border-line pb-6 sm:pb-8 lg:col-span-2">
          <nav aria-label="Breadcrumb" className="flex flex-wrap gap-x-2 text-sm text-muted">
            <Link to={localePath(lang, "/chuyen-nganh")} className="py-1 hover:text-ink hover:underline">{t(lang, "nav.fields")}</Link>
            {field && <><span aria-hidden className="py-1">/</span><Link to={localePath(lang, `/chuyen-nganh/${field.slug}`)} className="py-1 font-medium text-accent hover:underline">{field.name}</Link></>}
          </nav>
          <h1 className="mt-2 max-w-[24ch] font-serif text-[28px] font-semibold leading-[1.2] tracking-tight text-pretty sm:max-w-[30ch] sm:text-[42px]">{post.title}</h1>
          <p className="mt-4 font-medium">{author}</p>
          <p className="mt-1 text-sm text-muted">
            {vi ? "Đăng" : "Published"} <time className="tabular-nums" dateTime={isoVN(post.published_at)}>{fmtDay(post.published_at)}</time>
            {updated && <>, {vi ? "cập nhật" : "updated"} <time className="tabular-nums" dateTime={isoVN(post.updated_at)}>{fmtDay(post.updated_at)}</time></>}
            , {post.minutes} {t(lang, "blog.minutes")}
          </p>
          {other && <Link to={alternates[other]!} hrefLang={other} className="mt-1 inline-block py-1 text-sm font-medium text-accent hover:underline">{t(lang, "blog.otherLang")}</Link>}
        </header>

        <div className="min-w-0 pt-6 sm:pt-8">
          <div className="max-w-[720px]">
            {post.excerpt && (
              <section aria-labelledby="tom-tat" className="rounded-xl bg-fill p-4 sm:p-6">
                <h2 id="tom-tat" className="font-serif text-lg font-semibold">{vi ? "Tóm tắt" : "Abstract"}</h2>
                <p className="post-lead mt-1.5 text-pretty">{post.excerpt}</p>
                {tags.length > 0 && <p className="mt-3 text-sm text-muted"><span className="font-semibold text-ink">{vi ? "Từ khoá" : "Keywords"}:</span> {tags.map((g) => g.name).join(", ")}</p>}
              </section>
            )}
            {post.toc.length >= 3 && (
              <details className="mt-4 border-y border-line py-2 lg:hidden">
                <summary className="cursor-pointer py-2 font-semibold">{t(lang, "blog.toc")}</summary>
                <div className="pt-1 pb-3">{contents}</div>
              </details>
            )}
            {post.cover && <img src={post.cover} alt={post.title} width={1200} height={630} className="mt-6 aspect-[1200/630] w-full rounded-xl border border-line object-cover sm:mt-8" decoding="async" fetchPriority="high" />}
            {post.translated_by === "ai" && <p className="mt-4 text-sm text-muted">{t(lang, "blog.machine")}</p>}
            <div className="prose-cms prose-report mt-6 sm:mt-8" dangerouslySetInnerHTML={{ __html: post.html }} />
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
            <Cite lang={lang} author={author} title={post.title} url={SITE + localePath(lang, `/blog/${post.slug}`)} date={fmtDay(post.published_at)} year={isoVN(post.published_at).slice(0, 4)} slug={post.slug} />
          </div>
        </div>

        {post.toc.length >= 3 && (
          <aside className="hidden pt-8 lg:block">
            <nav aria-label={t(lang, "blog.toc")} className="sticky top-24 max-h-[calc(100dvh-8rem)] overflow-y-auto">
              <h2 className="mb-3 font-semibold">{t(lang, "blog.toc")}</h2>{contents}
            </nav>
          </aside>
        )}
      </article>
      <div className="max-w-[720px]">
        {related.length > 0 && (
          <section className="mt-10 sm:mt-14">
            <h2 className="mb-4 font-serif text-2xl font-semibold tracking-tight">{t(lang, "blog.related")}</h2>
            {related.map((r) => <ReportRow key={r.id} r={r} lang={lang} as="h3" />)}
          </section>
        )}
        <Subscribe source={"post:" + post.slug} lang={vi ? "vi" : "en"} defaultSegments={post.campaign === "owner" || post.campaign === "gamer" ? [post.campaign] : undefined} />
      </div>
    </div>
  );
}
