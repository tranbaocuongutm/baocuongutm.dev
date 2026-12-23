import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/blog";
import { localePath, resolveLang, t } from "~/lib/i18n";
import { publishDue } from "~/lib/posts.server";
import { requireModule, moduleSettings } from "~/lib/site.server";
import { fieldCounts, listReports, searchReports } from "~/lib/reports.server";
import { FieldNav, ReportRow, SearchBox } from "~/components/site/Report";
import { seo } from "~/lib/seo";
import { ArrowLeft, ArrowRight } from "lucide-react";

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const lang = resolveLang(params.lang);
  await requireModule(context, "blog");
  await publishDue(context);
  const { perPage } = await moduleSettings(context, "blog", { perPage: 10 });
  // Trang 1 chỉ có một địa chỉ là /blog; ?page=1, ?page=abc… → chuyển về đó
  const sp = new URL(request.url).searchParams;
  const raw = sp.get("page"), q = (sp.get("q") ?? "").trim().slice(0, 100);
  const page = raw && /^[1-9]\d{0,5}$/.test(raw) ? Number(raw) : 1;
  if (raw !== null && page === 1 && !q) throw new Response(null, { status: 301, headers: { Location: localePath(lang, "/blog") } });
  const all = await listReports(context, lang);
  const found = q ? searchReports(all, q) : all;
  const posts = found.slice((page - 1) * perPage, page * perPage);
  if (page > 1 && !posts.length) throw new Response("Not found", { status: 404 });
  return { lang, page, q, total: found.length, hasNext: found.length > page * perPage, posts, counts: fieldCounts(all) };
}

export const meta: Route.MetaFunction = ({ loaderData }) =>
  loaderData ? seo({
    title: (loaderData.page > 1 ? `${loaderData.lang === "vi" ? "Trang" : "Page"} ${loaderData.page} · ` : "") + (loaderData.lang === "vi" ? "Báo cáo làm game, đồ hoạ và kinh doanh cà phê — Trần Bảo Cường" : "Reports on game dev, graphics and running a café — Trần Bảo Cường"),
    // Trang 2 trở đi tự là bản chính của nó (Google khuyên vậy); số trang vi/en có thể lệch nên không khai hreflang
    lang: loaderData.lang, path: loaderData.page > 1 ? `/blog?page=${loaderData.page}` : "/blog", alternates: loaderData.page > 1 ? {} : undefined, noindex: !!loaderData.q,
    description: (loaderData.page > 1 ? `${loaderData.lang === "vi" ? "Trang" : "Page"} ${loaderData.page}. ` : "") + (loaderData.lang === "vi" ? "Báo cáo và hướng dẫn thực hành về làm game, đồ hoạ, pixel art và mở – vận hành quán cà phê, viết từ kinh nghiệm tự làm." : "Hands-on guides to game development, graphics, pixel art and opening and running a coffee shop."),
    jsonLd: [{ "@type": "CollectionPage", "@id": `https://baocuongutm.dev${localePath(loaderData.lang, "/blog")}${loaderData.page > 1 ? `?page=${loaderData.page}` : ""}#page`, url: `https://baocuongutm.dev${localePath(loaderData.lang, "/blog")}${loaderData.page > 1 ? `?page=${loaderData.page}` : ""}`, inLanguage: loaderData.lang,
      mainEntity: { "@type": "ItemList", itemListElement: loaderData.posts.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `https://baocuongutm.dev${loaderData.lang === "vi" ? "" : "/en"}/blog/${p.slug}`, name: p.title })) } }],
  }) : [];

export default function Blog() {
  const { lang, posts, page, hasNext, q, total, counts } = useLoaderData<typeof loader>();
  const vi = lang === "vi";
  const href = (n: number) => {
    const p = new URLSearchParams({ ...(q ? { q } : {}), ...(n > 1 ? { page: String(n) } : {}) }).toString();
    return localePath(lang, "/blog") + (p ? `?${p}` : "");
  };
  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-6 sm:px-6 sm:py-12">
      <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">{t(lang, "blog.title")}</h1>
      <div className="mt-5 max-w-2xl"><SearchBox lang={lang} q={q} /></div>
      <div className="mt-5 grid gap-3 sm:mt-10 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-14">
        <aside className="min-w-0"><FieldNav counts={counts} lang={lang} searching={!!q} /></aside>
        <div className="min-w-0">
          {q && <p className="pb-4 text-[15px] text-muted" role="status">
            {total ? (vi ? `${total} báo cáo khớp với “${q}”.` : `${total} ${total === 1 ? "report matches" : "reports match"} “${q}”.`) : (vi ? `Không có báo cáo nào khớp với “${q}”. Thử từ ngắn hơn hoặc chọn một chuyên ngành.` : `No reports match “${q}”. Try a shorter term or pick a field.`)}
            {" "}<Link to={localePath(lang, "/blog")} className="font-medium text-accent hover:underline">{vi ? "Xoá tìm kiếm" : "Clear search"}</Link>
          </p>}
          {!q && total === 0 && <p className="text-muted">{t(lang, "blog.empty")}</p>}
          {posts.map((r) => <ReportRow key={r.id} r={r} lang={lang} />)}
          {(page > 1 || hasNext) && (
            <nav className="flex justify-between border-t border-line pt-5" aria-label={vi ? "Phân trang" : "Pagination"}>
              {page > 1 ? <Link className="btn btn-outline" to={href(page - 1)}><ArrowLeft size={16} aria-hidden />{vi ? "Trang" : "Page"} {page - 1}</Link> : <span />}
              {hasNext && <Link className="btn btn-outline" to={href(page + 1)}>{vi ? "Trang" : "Page"} {page + 1}<ArrowRight size={16} aria-hidden /></Link>}
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
