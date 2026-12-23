// Thành phần của cổng báo cáo: dòng báo cáo, ô tìm, thanh chuyên ngành.
import { useEffect, useRef } from "react";
import { Form, Link } from "react-router";
import { Search } from "lucide-react";
import { AREAS, specialtyBySlug } from "~/lib/fields";
import { localePath, pick, type Lang } from "~/lib/i18n";
import { fmtDay, isoVN } from "~/lib/time";
import type { Report } from "~/lib/reports.server";

export type FieldCount = { slug: string; count: number };

export function SearchBox({ lang, q = "" }: { lang: Lang; q?: string }) {
  const vi = lang === "vi";
  return (
    <Form action={localePath(lang, "/blog")} role="search" className="flex gap-2">
      <label className="relative min-w-0 flex-1">
        <span className="sr-only">{vi ? "Tìm báo cáo" : "Search reports"}</span>
        <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
        <input key={q} type="search" name="q" defaultValue={q} required enterKeyHint="search" className="input h-11 pl-10!" placeholder={vi ? "Tìm theo tên, tóm tắt, từ khoá" : "Search title, abstract, keywords"} />
      </label>
      <button className="btn btn-primary h-11! rounded-xl px-5">{vi ? "Tìm" : "Search"}</button>
    </Form>
  );
}

export function ReportRow({ r, lang, showField = true, as: H = "h2" }: { r: Report; lang: Lang; showField?: boolean; as?: "h2" | "h3" }) {
  const f = specialtyBySlug(r.field);
  return (
    <article className="border-t border-line py-5 sm:py-6">
      <H className="font-serif text-lg font-semibold leading-snug text-pretty sm:text-xl">
        <Link to={localePath(lang, `/blog/${r.slug}`)} className="hover:text-accent hover:underline underline-offset-4">{r.title}</Link>
      </H>
      <p className="mt-1.5 text-sm text-muted">
        {r.author ?? "Trần Bảo Cường"}, <time dateTime={isoVN(r.published_at)} className="tabular-nums">{fmtDay(r.published_at)}</time>, {r.minutes} {lang === "vi" ? "phút đọc" : "min read"}
      </p>
      {r.excerpt && <p className="mt-2 max-w-[70ch] text-[15px] text-ink/85 text-pretty">{r.excerpt}</p>}
      {showField && f && <Link to={localePath(lang, `/chuyen-nganh/${f.slug}`)} className="mt-2 inline-block py-1 text-sm font-medium text-accent hover:underline">{pick(f.name, lang)}</Link>}
    </article>
  );
}

/** Máy tính: cột bên theo lĩnh vực. Điện thoại: hàng cuộn ngang. */
export function FieldNav({ counts, lang, current, searching }: { counts: FieldCount[]; lang: Lang; current?: string; searching?: boolean }) {
  const strip = useRef<HTMLDivElement>(null);
  // Điện thoại: kéo chuyên ngành đang xem vào giữa hàng
  useEffect(() => {
    const el = strip.current, on = el?.querySelector<HTMLElement>("[aria-current]");
    if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [current]);
  const n = new Map(counts.map((c) => [c.slug, c.count]));
  const all = { to: localePath(lang, "/blog"), label: lang === "vi" ? "Tất cả báo cáo" : "All reports", on: !current && !searching };
  const areas = AREAS.map((a) => ({ ...a, specialties: a.specialties.filter((s) => n.has(s.slug)) })).filter((a) => a.specialties.length);
  const total = counts.reduce((s, c) => s + c.count, 0);
  const chip = (on: boolean) => `shrink-0 whitespace-nowrap rounded-lg border px-3 py-2 text-sm ${on ? "border-accent font-semibold text-accent" : "border-line text-ink/80"}`;
  const row = (on: boolean) => `flex items-baseline justify-between gap-3 border-l-2 py-1.5 pl-3 text-sm ${on ? "border-accent font-semibold text-accent" : "border-line text-ink/80 hover:border-ink/40 hover:text-ink"}`;
  return (
    <nav aria-label={lang === "vi" ? "Chuyên ngành" : "Fields"}>
      <div ref={strip} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:hidden">
        <Link to={all.to} aria-current={all.on ? "page" : undefined} className={chip(all.on)}>{all.label}</Link>
        {areas.flatMap((a) => a.specialties).map((s) => (
          <Link key={s.slug} to={localePath(lang, `/chuyen-nganh/${s.slug}`)} aria-current={current === s.slug ? "page" : undefined} className={chip(current === s.slug)}>{pick(s.name, lang)} ({n.get(s.slug)})</Link>
        ))}
      </div>
      <div className="hidden lg:block">
        <Link to={all.to} aria-current={all.on ? "page" : undefined} className={row(all.on)}><span>{all.label}</span><span className="tabular-nums text-muted">{total}</span></Link>
        {areas.map((a) => (
          <div key={a.id} className="mt-5">
            <h2 className="mb-1.5 text-sm font-semibold">{pick(a.name, lang)}</h2>
            {a.specialties.map((s) => (
              <Link key={s.slug} to={localePath(lang, `/chuyen-nganh/${s.slug}`)} aria-current={current === s.slug ? "page" : undefined} className={row(current === s.slug)}>
                <span>{pick(s.name, lang)}</span><span className="tabular-nums text-muted">{n.get(s.slug)}</span>
              </Link>
            ))}
          </div>
        ))}
      </div>
    </nav>
  );
}

/** Bảng chuyên ngành theo lĩnh vực (trang chủ và /chuyen-nganh) */
export function FieldIndex({ counts, lang, desc = false }: { counts: FieldCount[]; lang: Lang; desc?: boolean }) {
  const n = new Map(counts.map((c) => [c.slug, c.count]));
  return (
    <div className="grid gap-8 md:grid-cols-2 md:gap-12">
      {AREAS.map((a) => ({ a, list: a.specialties.filter((s) => n.has(s.slug)) })).filter((x) => x.list.length).map(({ a, list }) => (
        <section key={a.id}>
          <h3 className="border-b-2 border-ink pb-2 font-serif text-lg font-semibold sm:text-xl">{pick(a.name, lang)}</h3>
          <ul>
            {list.map((s) => (
              <li key={s.slug} className="border-b border-line">
                <Link to={localePath(lang, `/chuyen-nganh/${s.slug}`)} className="group flex items-baseline justify-between gap-4 py-3">
                  <span><span className="font-medium group-hover:text-accent group-hover:underline underline-offset-4">{pick(s.name, lang)}</span>
                    {desc && <span className="mt-0.5 block text-sm text-muted text-pretty">{pick(s.desc, lang)}</span>}</span>
                  <span className="shrink-0 text-sm tabular-nums text-muted">{n.get(s.slug)} {lang === "vi" ? "báo cáo" : n.get(s.slug) === 1 ? "report" : "reports"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
