import { fmtDateTime, isoVN } from "~/lib/time";
import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/blog";
import { localePath, pick, resolveLang, t } from "~/lib/i18n";
import { listPublished, publishDue } from "~/lib/posts.server";
import { requireModule, moduleSettings } from "~/lib/site.server";
import { mediaUrl } from "~/lib/media.server";
import { json } from "~/lib/db.server";
import { Illustration } from "~/components/rough/rough";
import { seo } from "~/lib/seo";
import { ArrowLeft, ArrowRight } from "lucide-react";

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const lang = resolveLang(params.lang);
  await requireModule(context, "blog");
  await publishDue(context);
  const { perPage } = await moduleSettings(context, "blog", { perPage: 10 });
  // Trang 1 chỉ có một địa chỉ là /blog; ?page=1, ?page=abc… → chuyển về đó
  const raw = new URL(request.url).searchParams.get("page");
  const page = raw && /^[1-9]\d{0,5}$/.test(raw) ? Number(raw) : 1;
  if (raw !== null && page === 1) throw new Response(null, { status: 301, headers: { Location: localePath(lang, "/blog") } });
  const rows = await listPublished(context, lang, perPage + 1, (page - 1) * perPage);
  if (page > 1 && rows.length === 0) throw new Response("Not found", { status: 404 });
  return {
    lang, page, hasNext: rows.length > perPage,
    posts: rows.slice(0, perPage).map((p) => ({ ...p, cover: mediaUrl(p.cover_key), category: p.category ? pick(json(p.category, {}), lang) : null })),
  };
}

export const meta: Route.MetaFunction = ({ loaderData }) =>
  loaderData ? seo({
    title: (loaderData.page > 1 ? `${loaderData.lang === "vi" ? "Trang" : "Page"} ${loaderData.page} · ` : "") + (loaderData.lang === "vi" ? "Blog làm game, đồ hoạ & kinh doanh cà phê — Trần Bảo Cường" : "Blog on game dev, graphics & running a coffee shop — Trần Bảo Cường"),
    // Trang 2 trở đi tự là bản chính của nó (Google khuyên vậy); số trang vi/en có thể lệch nên không khai hreflang
    lang: loaderData.lang, path: loaderData.page > 1 ? `/blog?page=${loaderData.page}` : "/blog", alternates: loaderData.page > 1 ? {} : undefined,
    description: (loaderData.page > 1 ? `${loaderData.lang === "vi" ? "Trang" : "Page"} ${loaderData.page}. ` : "") + (loaderData.lang === "vi" ? "Hướng dẫn thực chiến về làm game, đồ hoạ, pixel art và mở – vận hành quán cà phê, viết từ kinh nghiệm tự làm." : "Hands-on guides to game development, graphics, pixel art and opening and running a coffee shop."),
    jsonLd: [{ "@type": "CollectionPage", "@id": `https://baocuongutm.dev${localePath(loaderData.lang, "/blog")}${loaderData.page > 1 ? `?page=${loaderData.page}` : ""}#page`, url: `https://baocuongutm.dev${localePath(loaderData.lang, "/blog")}${loaderData.page > 1 ? `?page=${loaderData.page}` : ""}`, inLanguage: loaderData.lang,
      mainEntity: { "@type": "ItemList", itemListElement: loaderData.posts.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `https://baocuongutm.dev${loaderData.lang === "vi" ? "" : "/en"}/blog/${p.slug}`, name: p.title })) } }],
  }) : [];

export default function Blog() {
  const { lang, posts, page, hasNext } = useLoaderData<typeof loader>();
  return (
    <div className="mx-auto max-w-[1100px] px-4 py-5 sm:px-6 sm:py-20">
      <header className="mb-6 max-w-2xl sm:mb-12">
        <p className="eyebrow">Blog</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:mt-2 sm:text-5xl">{t(lang, "blog.title")}</h1>
      </header>
      {posts.length === 0 && (
        <div className="card grid place-items-center gap-3 sm:gap-4 p-7 sm:p-12 text-center">
          <Illustration preset="workspace" className="w-64" />
          <p className="text-muted">{t(lang, "blog.empty")}</p>
        </div>
      )}
      <div className="grid gap-4 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {posts.map((p, i) => (
          <Link key={p.post_id} to={localePath(lang, `/blog/${p.slug}`)}
            className={`card card-hover group flex flex-col overflow-hidden ${i === 0 && page === 1 ? "sm:col-span-2 lg:col-span-3 lg:flex-row" : ""}`}>
            {p.cover ? <img src={p.cover} alt="" loading="lazy" className={`aspect-[16/9] w-full object-cover ${i === 0 && page === 1 ? "lg:aspect-auto lg:w-3/5" : ""}`} />
              : <div className={`aspect-[16/9] w-full bg-linear-to-br from-accent/15 to-accent2/15 ${i === 0 && page === 1 ? "lg:aspect-auto lg:w-3/5" : ""}`} />}
            <div className="flex flex-1 flex-col p-4 sm:p-6">
              <div className="flex items-center gap-2 text-xs text-muted">
                <time className="tabular-nums" dateTime={isoVN(p.published_at)}>{fmtDateTime(p.published_at)}</time>{p.category && <span className="badge">{p.category}</span>}
              </div>
              <h2 className={`mt-2 font-semibold leading-snug tracking-tight group-hover:text-accent ${i === 0 && page === 1 ? "text-2xl sm:text-3xl" : "text-lg"}`}>{p.title}</h2>
              {p.excerpt && <p className="mt-2 line-clamp-3 text-muted">{p.excerpt}</p>}
            </div>
          </Link>
        ))}
      </div>
      <nav className="mt-7 sm:mt-12 flex justify-between">
        {page > 1 ? <Link className="btn btn-outline" to={localePath(lang, "/blog") + (page > 2 ? `?page=${page - 1}` : "")} aria-label={lang === "vi" ? `Trang ${page - 1}` : `Page ${page - 1}`}><ArrowLeft size={16} aria-hidden />{page - 1}</Link> : <span />}
        {hasNext && <Link className="btn btn-outline" to={`${localePath(lang, "/blog")}?page=${page + 1}`} aria-label={lang === "vi" ? `Trang ${page + 1}` : `Page ${page + 1}`}>{page + 1}<ArrowRight size={16} aria-hidden /></Link>}
      </nav>
    </div>
  );
}
