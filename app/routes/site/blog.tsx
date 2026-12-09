import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/blog";
import { localePath, pick, resolveLang, t } from "~/lib/i18n";
import { listPublished, publishDue } from "~/lib/posts.server";
import { requireModule, moduleSettings } from "~/lib/site.server";
import { mediaUrl } from "~/lib/media.server";
import { json } from "~/lib/db.server";
import { RoughBox, RoughMark } from "~/components/rough/rough";
import { seo } from "~/lib/seo";

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const lang = resolveLang(params.lang);
  await requireModule(context, "blog");
  await publishDue(context);
  const { perPage } = await moduleSettings(context, "blog", { perPage: 10 });
  const page = Math.max(1, Number(new URL(request.url).searchParams.get("page")) || 1);
  const rows = await listPublished(context, lang, perPage + 1, (page - 1) * perPage);
  return {
    lang, page, hasNext: rows.length > perPage,
    posts: rows.slice(0, perPage).map((p) => ({ ...p, cover: mediaUrl(p.cover_key), category: p.category ? pick(json(p.category, {}), lang) : null })),
  };
}

export const meta: Route.MetaFunction = ({ loaderData }) =>
  loaderData ? seo({ title: `${t(loaderData.lang, "blog.title")} — Trần Bảo Cường`, lang: loaderData.lang, path: "/blog", description: loaderData.lang === "vi" ? "Ghi chép về lập trình, game và True Cafe." : "Notes on software, games and True Cafe." }) : [];

export default function Blog() {
  const { lang, posts, page, hasNext } = useLoaderData<typeof loader>();
  const fmt = new Intl.DateTimeFormat(lang === "vi" ? "vi-VN" : "en-US", { dateStyle: "long" });
  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <h1 className="text-4xl font-extrabold mb-8"><RoughMark kind="highlight" seed="blog">{t(lang, "blog.title")}</RoughMark></h1>
      {posts.length === 0 && <p className="text-muted font-bold">{t(lang, "blog.empty")}</p>}
      <div className="grid gap-6">
        {posts.map((p) => (
          <Link key={p.post_id} to={localePath(lang, `/blog/${p.slug}`)} className="group block">
            <RoughBox seed={p.slug} className="p-6" fill="var(--paper)" opts={{ fillStyle: "solid" }}>
              <div className="flex gap-5 items-start">
                <div className="flex-1">
                  <div className="text-xs font-bold text-muted">{fmt.format(p.published_at * 1000)}{p.category && <> · {p.category}</>}</div>
                  <h2 className="text-2xl font-extrabold leading-tight group-hover:underline mt-1">{p.title}</h2>
                  {p.excerpt && <p className="text-muted font-medium mt-2">{p.excerpt}</p>}
                </div>
                {p.cover && <img src={p.cover} alt="" className="hidden sm:block w-36 aspect-square object-cover rounded-xl" loading="lazy" />}
              </div>
            </RoughBox>
          </Link>
        ))}
      </div>
      <nav className="flex justify-between mt-8 font-bold">
        {page > 1 ? <Link to={`?page=${page - 1}`}>← {page - 1}</Link> : <span />}
        {hasNext && <Link to={`?page=${page + 1}`}>{page + 1} →</Link>}
      </nav>
    </main>
  );
}
