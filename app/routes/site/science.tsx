// /khoa-hoc — chuyên trang Khoa học & Công nghệ Ứng dụng: đặc san, bài mới, chuyên ngành, chuẩn trình bày
import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/science";
import { IssueRow } from "~/components/site/Issue";
import { ReportRow } from "~/components/site/Report";
import { DISCIPLINES } from "~/lib/fields";
import { localePath, pick, resolveLang } from "~/lib/i18n";
import { fieldCounts, listReports } from "~/lib/reports.server";
import { listSeries } from "~/lib/science.server";
import { breadcrumbLd, seo, SITE } from "~/lib/seo";
import { requireModule } from "~/lib/site.server";

export async function loader({ params, context }: Route.LoaderArgs) {
  const lang = resolveLang(params.lang);
  await requireModule(context, "blog");
  const [series, all] = await Promise.all([listSeries(context, { lang }), listReports(context, lang)]);
  const ids = new Set(series.map((s) => s.id)), inScience = all.filter((r) => DISCIPLINES.some((d) => d.slug === r.field)), papers = inScience.filter((r) => r.series_id && ids.has(r.series_id)), notes = inScience.filter((r) => !r.series_id);
  return { lang, series, papers: papers.slice(0, 6), notes: notes.slice(0, 12), counts: Object.fromEntries(fieldCounts(inScience).map((c) => [c.slug, c.count])) as Record<string, number> };
}
const NAME = { vi: "Khoa học & Công nghệ Ứng dụng", en: "Applied Science & Technology" };
const LEAD = { vi: "Các cụm đề tài về điện tử, cơ điện tử, toán, vật lý, hoá học, sinh học và cà phê. Mỗi đặc san đi theo một câu hỏi, kèm công thức, sơ đồ, số liệu và nguồn để bạn tự kiểm lại.", en: "Topic series on electronics, mechatronics, mathematics, physics, chemistry, biology and coffee. Each issue follows one question, with equations, schematics, data and sources you can check." };
export const meta: Route.MetaFunction = ({ loaderData: d }) => d ? seo({
  title: `${NAME[d.lang]} — Trần Bảo Cường`, description: LEAD[d.lang].slice(0, 158), lang: d.lang, path: "/khoa-hoc",
  jsonLd: [
    { "@type": "CollectionPage", url: SITE + localePath(d.lang, "/khoa-hoc"), name: NAME[d.lang], description: LEAD[d.lang], inLanguage: d.lang, hasPart: d.series.map((s) => ({ "@type": "PublicationIssue", issueNumber: s.issue, name: pick(s.title, d.lang), url: SITE + localePath(d.lang, `/khoa-hoc/${s.slug}`) })) },
    breadcrumbLd([{ name: d.lang === "vi" ? "Trang chủ" : "Home", path: localePath(d.lang, "/") }, { name: NAME[d.lang], path: localePath(d.lang, "/khoa-hoc") }]),
  ],
}) : [];

export default function Science() {
  const { lang, series, papers, notes, counts } = useLoaderData<typeof loader>(), vi = lang === "vi";
  const h2 = "font-serif text-2xl font-semibold tracking-tight sm:text-3xl";
  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-6 sm:px-6 sm:py-12">
      <header className="border-b-2 border-ink pb-6 sm:pb-9">
        <h1 className="max-w-[18ch] font-serif text-[34px] font-semibold leading-[1.1] tracking-tight text-balance sm:text-6xl">{NAME[lang]}</h1>
        <p className="mt-4 max-w-[62ch] text-ink/85 text-pretty sm:text-lg">{LEAD[lang]}</p>
      </header>
      <div className="grid gap-10 pt-8 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-14">
        <div className="min-w-0">
          <section>
            <h2 className={`${h2} mb-4`}>{vi ? "Đặc san" : "Issues"}</h2>
            {series.map((s) => <IssueRow key={s.id} s={s} lang={lang} />)}
            {!series.length && <p className="border-t border-line py-5 text-muted">{vi ? "Đặc san đầu tiên đang được soạn. Trong lúc chờ, bạn có thể đọc " : "The first issue is in preparation. Meanwhile, browse "}<Link to={localePath(lang, "/blog")} className="font-medium text-accent hover:underline">{vi ? "thư viện báo cáo" : "the report library"}</Link>.</p>}
          </section>
          {papers.length > 0 && <section className="mt-10 sm:mt-14"><h2 className={`${h2} mb-4`}>{vi ? "Bài mới" : "Latest papers"}</h2>{papers.map((r) => <ReportRow key={r.id} r={r} lang={lang} as="h3" />)}</section>}
          {notes.length > 0 && <section className="mt-10 sm:mt-14">
            <h2 className={h2}>{vi ? "Bài giải thích" : "Explainers"}</h2>
            <p className="mt-2 mb-4 max-w-[62ch] text-[15px] text-muted">{vi ? "Kiến thức nền viết cùng AI, có hình minh hoạ. Các bài này đứng riêng, không theo chuẩn trích dẫn của đặc san." : "Background reading written with AI, with figures. These stand alone and do not follow the citation standard used for issues."}</p>
            {notes.map((r) => <ReportRow key={r.id} r={r} lang={lang} as="h3" />)}
          </section>}
        </div>
        <aside className="grid content-start gap-8">
          <section>
            <h2 className="border-b-2 border-ink pb-2 font-serif text-lg font-semibold">{vi ? "Chuyên ngành" : "Fields"}</h2>
            <ul>{DISCIPLINES.map((d) => <li key={d.slug} className="border-b border-line text-[15px]">{counts[d.slug]
              ? <Link to={localePath(lang, `/chuyen-nganh/${d.slug}`)} className="flex justify-between gap-3 py-2.5 font-medium hover:text-accent hover:underline"><span>{pick(d.name, lang)}</span><span className="tabular-nums text-muted">{counts[d.slug]}</span></Link>
              : <span className="block py-2.5 text-muted">{pick(d.name, lang)}</span>}</li>)}</ul>
          </section>
          <section className="text-[15px]">
            <h2 className="border-b-2 border-ink pb-2 font-serif text-lg font-semibold">{vi ? "Chuẩn bài đặc san" : "Standards for issues"}</h2>
            <ul className="mt-3 grid list-disc gap-2 pl-5 text-ink/85 marker:text-muted">
              {(vi ? ["Mọi nhận định lấy từ nơi khác đều dẫn nguồn, có DOI hoặc đường dẫn.", "Biểu đồ ghi rõ số liệu lấy từ đâu và cho xem bảng số.", "Bài nào cũng có mục Hạn chế.", "Phần có AI hỗ trợ được khai báo trong bài.", "Bài do tác giả tự xuất bản, chưa qua bình duyệt."]
                : ["Every borrowed claim is cited, with a DOI or link.", "Charts state where the data came from and show the numbers.", "Every paper has a Limitations section.", "AI assistance is declared in the paper.", "Papers are self-published and not peer reviewed."]).map((x) => <li key={x}>{x}</li>)}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
