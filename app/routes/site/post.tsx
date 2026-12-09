import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/post";
import { localePath, pick, resolveLang, t, type Lang } from "~/lib/i18n";
import { getPublishedBySlug } from "~/lib/posts.server";
import { requireModule } from "~/lib/site.server";
import { renderMarkdown, readingMinutes } from "~/lib/markdown";
import { mediaUrl } from "~/lib/media.server";
import { json } from "~/lib/db.server";
import { seo } from "~/lib/seo";
import { ArrowLeft } from "lucide-react";

export async function loader({ params, context }: Route.LoaderArgs) {
  const lang = resolveLang(params.lang);
  await requireModule(context, "blog");
  const found = await getPublishedBySlug(context, lang, params.slug);
  if (!found) throw new Response("Not found", { status: 404 });
  const { post, alternates, tags } = found;
  return {
    lang, tags,
    post: { ...post, html: renderMarkdown(post.body), minutes: readingMinutes(post.body), cover: mediaUrl(post.cover_key), category: post.category ? pick(json(post.category, {}), lang) : null },
    alternates: Object.fromEntries(alternates.map((a) => [a.lang, localePath(a.lang as Lang, `/blog/${a.slug}`)])) as Partial<Record<Lang, string>>,
  };
}

export const meta: Route.MetaFunction = ({ loaderData: d }) => {
  if (!d) return [];
  const { post, lang } = d;
  return seo({
    title: post.seo_title || post.title, description: post.seo_desc || post.excerpt || undefined, lang, path: `/blog/${post.slug}`,
    image: post.cover ?? undefined, type: "article", alternates: d.alternates,
    jsonLd: { "@context": "https://schema.org", "@type": "BlogPosting", headline: post.title, datePublished: new Date(post.published_at * 1000).toISOString(), dateModified: new Date(post.updated_at * 1000).toISOString(), author: { "@type": "Person", name: post.author ?? "Trần Bảo Cường" }, inLanguage: lang, image: post.cover ? `https://baocuongutm.dev${post.cover}` : undefined },
  });
};

export default function Post() {
  const { lang, post, alternates, tags } = useLoaderData<typeof loader>();
  const other = (Object.keys(alternates) as Lang[]).find((l) => l !== lang);
  const fmt = new Intl.DateTimeFormat(lang === "vi" ? "vi-VN" : "en-US", { dateStyle: "long", timeZone: "Asia/Ho_Chi_Minh" });
  return (
    <article className="mx-auto max-w-[720px] px-4 py-5 sm:px-5 sm:py-20">
      <Link to={localePath(lang, "/blog")} className="inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-ink"><ArrowLeft size={15} aria-hidden />{t(lang, "blog.back")}</Link>
      <header className="mt-5 mb-8 sm:mt-8 sm:mb-10">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <time>{fmt.format(post.published_at * 1000)}</time><span>·</span><span>{post.minutes} {t(lang, "blog.minutes")}</span>
          {post.category && <span className="badge">{post.category}</span>}
        </div>
        <h1 className="mt-3 text-[30px] font-semibold leading-[1.15] tracking-tight text-balance sm:text-5xl">{post.title}</h1>
        {post.excerpt && <p className="mt-4 text-lg text-muted text-pretty sm:mt-5 sm:text-xl">{post.excerpt}</p>}
        {other && <Link to={alternates[other]!} hrefLang={other} className="mt-3 sm:mt-4 inline-block text-sm font-medium text-accent hover:underline">{t(lang, "blog.otherLang")}</Link>}
      </header>
      {post.cover && <img src={post.cover} alt="" className="mb-8 w-full rounded-2xl border border-line sm:mb-12 sm:rounded-3xl" decoding="async" fetchPriority="high" />}
      <div className="prose-cms" dangerouslySetInnerHTML={{ __html: post.html }} />
      {tags.length > 0 && (
        <div className="mt-7 sm:mt-12 flex flex-wrap gap-2 border-t border-line pt-4 sm:pt-6">{tags.map((g) => <span key={g.slug} className="badge">#{g.name}</span>)}</div>
      )}
    </article>
  );
}
