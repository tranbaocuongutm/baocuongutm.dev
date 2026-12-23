// Bìa và thẻ đặc san; chưa có ảnh bìa thì dựng bìa chữ
import { Link } from "react-router";
import { DISCIPLINES } from "~/lib/fields";
import { localePath, pick, type Lang } from "~/lib/i18n";
import type { SeriesItem } from "~/lib/science.server";

export type IssueData = Pick<SeriesItem, "slug" | "issue" | "title" | "summary" | "discipline" | "cover" | "n">;
export function IssueCover({ s, lang, small }: { s: IssueData; lang: Lang; small?: boolean }) {
  if (s.cover) return <img src={s.cover} alt="" loading="lazy" decoding="async" className="aspect-[3/4] w-full rounded-lg border border-line object-cover" />;
  return (
    <div className={`flex aspect-[3/4] w-full flex-col justify-between rounded-lg bg-ink text-bg ${small ? "p-2.5 sm:p-3.5" : "p-4"}`} aria-hidden>
      <span className={small ? "text-xs" : "text-sm"}>{lang === "vi" ? "Đặc san số" : "Issue"} {s.issue}</span>
      <span className={`font-serif font-semibold leading-tight ${small ? "text-sm sm:text-lg" : "text-xl"}`}>{pick(s.title, lang)}</span>
      <span className={`text-xs ${small ? "hidden" : ""}`}>{pick(DISCIPLINES.find((d) => d.slug === s.discipline)?.name, lang)}</span>
    </div>
  );
}
export function IssueRow({ s, lang }: { s: IssueData; lang: Lang }) {
  const vi = lang === "vi";
  return (
    <Link to={localePath(lang, `/khoa-hoc/${s.slug}`)} className="group grid grid-cols-[96px_minmax(0,1fr)] gap-4 border-t border-line py-5 sm:grid-cols-[132px_minmax(0,1fr)] sm:gap-6">
      <IssueCover s={s} lang={lang} small />
      <span className="min-w-0">
        <span className="block text-sm text-muted">{vi ? "Đặc san số" : "Issue"} {s.issue}, {pick(DISCIPLINES.find((d) => d.slug === s.discipline)?.name, lang).toLowerCase()}</span>
        <span className="mt-1 block font-serif text-lg font-semibold leading-snug text-pretty group-hover:text-accent group-hover:underline underline-offset-4 sm:text-2xl">{pick(s.title, lang)}</span>
        {pick(s.summary, lang) && <span className="mt-1.5 line-clamp-3 block text-[15px] text-ink/85">{pick(s.summary, lang)}</span>}
        <span className="mt-2 block text-sm tabular-nums text-muted">{s.n ? `${s.n} ${vi ? "bài" : s.n === 1 ? "paper" : "papers"}` : vi ? "Đang chuẩn bị bài đầu tiên" : "First paper in preparation"}</span>
      </span>
    </Link>
  );
}
