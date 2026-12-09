import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/post";
import { localePath, pick, resolveLang, t, type Lang } from "~/lib/i18n";
import { getPublishedBySlug } from "~/lib/posts.server";
import { requireModule } from "~/lib/site.server";
import { renderMarkdown, readingMinutes } from "~/lib/markdown";
import { mediaUrl } from "~/lib/media.server";
import { json } from "~/lib/db.server";
import { RoughMark } from "~/components/rough/rough";
import { seo } from "~/lib/seo";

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
  const fmt = new Intl.DateTimeFormat(lang === "vi" ? "vi-VN" : "en-US", { dateStyle: "long" });
  return (
    <article className="mx-auto max-w-[720px] px-5 py-10">
      <Link to={localePath(lang, "/blog")} className="font-bold text-muted">{t(lang, "blog.back")}</Link>
      <header className="mt-6 mb-8">
        <div className="text-sm font-bold text-muted">
          {fmt.format(post.published_at * 1000)} · {post.minutes} {t(lang, "blog.minutes")}{post.category && <> · {post.category}</>}
        </div>
        <h1 className="text-4xl sm:text-5xl font-extrabold leading-[1.1] mt-2"><RoughMark kind="underline" seed={post.slug}>{post.title}</RoughMark></h1>
        {post.excerpt && <p className="text-xl text-muted font-semibold mt-4">{post.excerpt}</p>}
        {other && <Link to={alternates[other]!} hrefLang={other} className="inline-block mt-3 font-bold underline">{t(lang, "blog.otherLang")}</Link>}
      </header>
      {post.cover && <img src={post.cover} alt="" className="w-full rounded-[var(--radius)] border-2 border-ink mb-8" />}
      <div className="prose-cms" dangerouslySetInnerHTML={{ __html: post.html }} />
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-10">{tags.map((g) => <span key={g.slug} className="badge text-muted">#{g.name}</span>)}</div>
      )}
    </article>
  );
}
