// /khoa-hoc/<slug> — một đặc san: đề tài, câu hỏi nghiên cứu, mục lục bài
import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/series";
import { IssueCover } from "~/components/site/Issue";
import { DISCIPLINES } from "~/lib/fields";
import { localePath, pick, resolveLang } from "~/lib/i18n";
import { listReports } from "~/lib/reports.server";
import { listSeries } from "~/lib/science.server";
import { breadcrumbLd, seo, SITE } from "~/lib/seo";
import { requireModule } from "~/lib/site.server";
import { fmtDay, isoVN } from "~/lib/time";

export async function loader({ params, context }: Route.LoaderArgs) {
  const lang = resolveLang(params.lang);
  await requireModule(context, "blog");
  const s = (await listSeries(context, { lang })).find((x) => x.slug === params.slug);
  if (!s) throw new Response("Not found", { status: 404 });
  const papers = (await listReports(context, lang)).filter((r) => r.series_id === s.id).sort((a, b) => (a.series_no ?? 999) - (b.series_no ?? 999) || a.published_at - b.published_at);
  return { lang, s, papers };
}
const HOME = { vi: "Khoa học & Công nghệ Ứng dụng", en: "Applied Science & Technology" };
export const meta: Route.MetaFunction = ({ loaderData: d }) => {
  if (!d) return [];
  const { s, lang } = d, path = `/khoa-hoc/${s.slug}`, title = pick(s.title, lang), vi = lang === "vi";
  return seo({
    title: `${title} — ${vi ? "đặc san số" : "issue"} ${s.issue}`, description: (pick(s.summary, lang) || title).slice(0, 158), lang, path, image: s.cover ?? undefined, noindex: !d.papers.length,
    jsonLd: [
      { "@type": "PublicationIssue", issueNumber: s.issue, name: title, description: pick(s.summary, lang), url: SITE + localePath(lang, path), inLanguage: lang, isPartOf: { "@type": "Periodical", name: HOME[lang], url: SITE + localePath(lang, "/khoa-hoc") }, hasPart: d.papers.map((p, i) => ({ "@type": "TechArticle", position: i + 1, headline: p.title, url: SITE + localePath(lang, `/blog/${p.slug}`) })) },
      breadcrumbLd([{ name: vi ? "Trang chủ" : "Home", path: localePath(lang, "/") }, { name: HOME[lang], path: localePath(lang, "/khoa-hoc") }, { name: title, path: localePath(lang, path) }]),
    ],
  });
};

export default function Series() {
  const { lang, s, papers } = useLoaderData<typeof loader>(), vi = lang === "vi";
  const f = DISCIPLINES.find((d) => d.slug === s.discipline), qs = pick(s.questions, lang).split("\n").map((q) => q.trim()).filter(Boolean);
  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 py-6 sm:px-6 sm:py-12">
      <Link to={localePath(lang, "/khoa-hoc")} className="py-1 text-sm font-medium text-accent hover:underline">{HOME[lang]}</Link>
      <header className="mt-4 grid gap-6 border-b-2 border-ink pb-8 sm:grid-cols-[220px_minmax(0,1fr)] sm:gap-10">
        <div className="w-36 sm:w-auto"><IssueCover s={s} lang={lang} /></div>
        <div className="min-w-0">
          <p className="text-sm text-muted">{vi ? "Đặc san số" : "Issue"} {s.issue}{f && `, ${pick(f.name, lang).toLowerCase()}`}</p>
          <h1 className="mt-2 font-serif text-3xl font-semibold leading-[1.15] tracking-tight text-pretty sm:text-5xl">{pick(s.title, lang)}</h1>
          <p className="mt-4 max-w-[62ch] whitespace-pre-line text-ink/85 text-pretty sm:text-lg">{pick(s.summary, lang)}</p>
        </div>
      </header>
      <div className="grid gap-10 pt-8 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-14">
        <section className="order-2 min-w-0 lg:order-1">
          <h2 className="mb-4 font-serif text-2xl font-semibold tracking-tight sm:text-3xl">{vi ? "Mục lục đặc san" : "In this issue"}</h2>
          <ol>
            {papers.map((p, i) => (
              <li key={p.id} className="grid grid-cols-[32px_minmax(0,1fr)] border-t border-line py-5 sm:grid-cols-[52px_minmax(0,1fr)]">
                <span className="font-serif text-xl tabular-nums text-muted">{p.series_no ?? i + 1}</span>
                <div>
                  <h3 className="font-serif text-lg font-semibold leading-snug text-pretty sm:text-xl"><Link to={localePath(lang, `/blog/${p.slug}`)} className="hover:text-accent hover:underline underline-offset-4">{p.title}</Link></h3>
                  <p className="mt-1 text-sm text-muted">{p.author ?? "Trần Bảo Cường"}, <time dateTime={isoVN(p.published_at)}>{fmtDay(p.published_at)}</time>, {p.minutes} {vi ? "phút đọc" : "min read"}</p>
                  {p.excerpt && <p className="mt-2 text-[15px] text-ink/85 text-pretty">{p.excerpt}</p>}
                </div>
              </li>
            ))}
          </ol>
          {!papers.length && <p className="border-t border-line py-5 text-muted">{vi ? "Bài đầu tiên của đặc san này đang được soạn." : "The first paper of this issue is in preparation."}</p>}
        </section>
        {qs.length > 0 && <section className="order-1 lg:order-2">
          <h2 className="border-b-2 border-ink pb-2 font-serif text-lg font-semibold">{vi ? "Câu hỏi nghiên cứu" : "Research questions"}</h2>
          <ol className="mt-3 grid list-decimal gap-2.5 pl-5 text-[15px] text-ink/85 marker:text-muted">{qs.map((q) => <li key={q}>{q}</li>)}</ol>
        </section>}
      </div>
    </div>
  );
}
