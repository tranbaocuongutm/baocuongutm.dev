// Bảng kiểm SEO / AI-SEO cho bài viết — chấm ngay khi gõ, không gọi máy chủ.
import { CircleCheck, CircleAlert } from "lucide-react";
import { faqs, toc, wordCount, images } from "~/lib/markdown";

type T = { title: string; slug: string; excerpt?: string | null; body: string; seo_title?: string | null; seo_desc?: string | null };

export function seoChecks(t: T, hasCover: boolean) {
  const title = t.seo_title || t.title, desc = t.seo_desc || t.excerpt || "";
  const words = wordCount(t.body), heads = toc(t.body), imgs = images(t.body);
  const first = t.body.split(/\n\s*\n/).find((p) => p.trim() && !p.startsWith("#") && !p.startsWith("!")) ?? "";
  const kw = (t.title.split(/[:—–|?]/)[0] ?? "").toLowerCase().trim().split(/\s+/).slice(0, 3).join(" ");
  return [
    { ok: title.length >= 30 && title.length <= 65, label: `Tiêu đề SEO 30–65 ký tự (${title.length})` },
    { ok: desc.length >= 70 && desc.length <= 160, label: `Mô tả 70–160 ký tự (${desc.length})` },
    { ok: !!t.slug && t.slug.length <= 75 && /^[a-z0-9-]+$/.test(t.slug), label: "Slug ngắn, không dấu" },
    { ok: words >= 800, label: `Độ dài ≥ 800 từ (${words})` },
    { ok: heads.length >= 3, label: `Có ≥ 3 mục ## (${heads.length})` },
    { ok: !!kw && first.toLowerCase().includes(kw), label: "Đoạn mở đầu trả lời ngay & có từ khoá" },
    { ok: faqs(t.body).length >= 3, label: "Mục “Câu hỏi thường gặp” ≥ 3 câu ###" },
    { ok: hasCover, label: "Có ảnh bìa (1200×630)" },
    { ok: imgs.length > 0 && imgs.every((i) => i.alt.length >= 8), label: "Ảnh trong bài có alt mô tả" },
    { ok: /\]\(\/(?!media)/.test(t.body) || /\]\(https:\/\/baocuongutm\.dev/.test(t.body), label: "Có liên kết nội bộ" },
    { ok: /\]\(https?:\/\/(?!baocuongutm)/.test(t.body), label: "Có nguồn tham khảo bên ngoài" },
  ];
}

export function SeoCheck({ tr, hasCover }: { tr: T; hasCover: boolean }) {
  const list = seoChecks(tr, hasCover);
  const score = Math.round((list.filter((c) => c.ok).length / list.length) * 100);
  return (
    <details className="card p-3 sm:p-4" open>
      <summary className="flex cursor-pointer items-center justify-between text-sm font-bold">
        SEO & AI <span className={`badge ${score >= 80 ? "!text-success" : score >= 50 ? "!text-warning" : "!text-danger"}`}>{score}/100</span>
      </summary>
      <ul className="mt-2 grid gap-1 text-[13px]">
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
