// Bảng kiểm SEO cho bài viết (giao diện web) — logic chấm ở ~/lib/seo-check.
import { CircleCheck, CircleAlert } from "lucide-react";
import { seoChecks, seoScore, type SeoInput } from "~/lib/seo-check";

export function SeoCheck({ tr, hasCover }: { tr: SeoInput; hasCover: boolean }) {
  const list = seoChecks(tr, hasCover);
  const score = seoScore(list);
  return (
    <details className="card p-3 sm:p-4">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-bold">
        <span className="min-w-0">Bài này lên Google tốt chưa?
          <span className="block text-xs font-normal text-muted">{score >= 80 ? "Rất tốt" : score >= 50 ? "Tạm ổn, còn vài chỗ nên sửa" : "Cần sửa thêm"}</span>
        </span>
        <span className={`badge shrink-0 ${score >= 80 ? "!text-success" : score >= 50 ? "!text-warning" : "!text-danger"}`}>{score}/100 điểm</span>
      </summary>
      <ul className="mt-2 grid gap-2 text-[13px]">
        {list.map((c) => (
          <li key={c.label} className="flex items-start gap-1.5">
            {c.ok ? <CircleCheck size={15} className="mt-0.5 shrink-0 text-success" aria-hidden /> : <CircleAlert size={15} className="mt-0.5 shrink-0 text-warning" aria-hidden />}
            <span className={c.ok ? "text-muted" : ""}>{c.label}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
