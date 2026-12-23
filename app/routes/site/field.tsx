// /chuyen-nganh/<slug> — báo cáo của một chuyên ngành
import { useLoaderData } from "react-router";
import type { Route } from "./+types/field";
import { FieldNav, ReportRow } from "~/components/site/Report";
import { specialtyBySlug } from "~/lib/fields";
import { localePath, pick, resolveLang } from "~/lib/i18n";
import { fieldCounts, listReports } from "~/lib/reports.server";
import { breadcrumbLd, seo, SITE } from "~/lib/seo";
import { requireModule } from "~/lib/site.server";

export async function loader({ params, context }: Route.LoaderArgs) {
  const lang = resolveLang(params.lang);
  await requireModule(context, "blog");
  const s = specialtyBySlug(params.slug);
  const all = await listReports(context, lang);
  const reports = all.filter((r) => r.field === params.slug);
  if (!s || !reports.length) throw new Response("Not found", { status: 404 });
  return { lang, slug: s.slug, name: pick(s.name, lang), desc: pick(s.desc, lang), area: pick(s.area.name, lang), reports, counts: fieldCounts(all) };
}
export const meta: Route.MetaFunction = ({ loaderData: d }) => {
  if (!d) return [];
  const path = `/chuyen-nganh/${d.slug}`, vi = d.lang === "vi";
  return seo({
    title: `${d.name}: ${vi ? "báo cáo và hướng dẫn thực hành" : "practical reports and guides"} — Trần Bảo Cường`, description: `${d.desc} ${d.reports.length} ${vi ? "báo cáo thực hành" : d.reports.length === 1 ? "practical report" : "practical reports"}: ${d.reports[0].title}`.slice(0, 158), lang: d.lang, path,
    jsonLd: [
      { "@type": "CollectionPage", url: SITE + localePath(d.lang, path), name: d.name, description: d.desc, inLanguage: d.lang,
        mainEntity: { "@type": "ItemList", itemListElement: d.reports.map((r, i) => ({ "@type": "ListItem", position: i + 1, url: SITE + localePath(d.lang, `/blog/${r.slug}`), name: r.title })) } },
      breadcrumbLd([{ name: vi ? "Trang chủ" : "Home", path: localePath(d.lang, "/") }, { name: vi ? "Chuyên ngành" : "Fields", path: localePath(d.lang, "/chuyen-nganh") }, { name: d.name, path: localePath(d.lang, path) }]),
    ],
  });
};
export default function Field() {
  const d = useLoaderData<typeof loader>();
  return (
    <div className="mx-auto grid w-full max-w-[1100px] gap-5 px-4 py-6 sm:px-6 sm:py-12 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-14">
      <aside className="min-w-0"><FieldNav counts={d.counts} lang={d.lang} current={d.slug} /></aside>
      <div className="min-w-0">
        <p className="text-sm text-muted">{d.area}</p>
        <h1 className="mt-1 font-serif text-3xl font-semibold tracking-tight sm:text-4xl">{d.name}</h1>
        <p className="mt-3 mb-6 max-w-[65ch] text-muted text-pretty sm:mb-8">{d.desc}</p>
        {d.reports.map((r) => <ReportRow key={r.id} r={r} lang={d.lang} showField={false} />)}
      </div>
    </div>
  );
}
