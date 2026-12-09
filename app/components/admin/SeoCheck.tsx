// Bảng kiểm SEO / AI-SEO cho bài viết — chấm ngay khi gõ, không gọi máy chủ.
import { CircleCheck, CircleAlert } from "lucide-react";
import { faqs, toc, wordCount, images } from "~/lib/markdown";

type T = { title: string; slug: string; excerpt?: string | null; body: string; seo_title?: string | null; seo_desc?: string | null };

export function seoChecks(t: T, hasCover: boolean) {
  const title = t.seo_title || t.title, desc = t.seo_desc || t.excerpt || "";
  const words = wordCount(t.body), heads = toc(t.body), imgs = images(t.body);
  const first = t.body.split(/\n\s*\n/).find((p) => p.trim() && !p.startsWith("#") && !p.startsWith("!")) ?? "";
  const kw = (t.title.split(/[:—–|?]/)[0] ?? "").toLowerCase().trim().split(/\s+/).slice(0, 3).join(" ");
  const tl = title.length, dl = desc.length;
  return [
    { ok: tl >= 30 && tl <= 65, label: tl === 0 ? "Chưa có tiêu đề trên Google" : tl < 30 ? "Tiêu đề hơi ngắn, nên viết rõ hơn" : tl > 65 ? "Tiêu đề hơi dài, Google sẽ cắt bớt" : "Tiêu đề trên Google độ dài tốt" },
    { ok: dl >= 70 && dl <= 160, label: dl === 0 ? "Chưa có mô tả trên Google" : dl < 70 ? "Mô tả hơi ngắn, nên viết thêm" : dl > 160 ? "Mô tả hơi dài, Google sẽ cắt bớt" : "Mô tả trên Google độ dài tốt" },
    { ok: !!t.slug && t.slug.length <= 75 && /^[a-z0-9-]+$/.test(t.slug), label: "Đường dẫn ngắn, không dấu" },
    { ok: words >= 800, label: words >= 800 ? "Bài đủ dài" : `Bài hơi ngắn (${words} từ), nên viết trên 800 từ` },
    { ok: heads.length >= 3, label: heads.length >= 3 ? "Bài có chia mục rõ ràng" : "Nên chia bài thành ít nhất 3 mục" },
    { ok: !!kw && first.toLowerCase().includes(kw), label: "Đoạn đầu nói ngay chủ đề chính" },
    { ok: faqs(t.body).length >= 3, label: "Nên có phần “Câu hỏi thường gặp” từ 3 câu" },
    { ok: hasCover, label: hasCover ? "Đã có ảnh bìa" : "Chưa có ảnh bìa" },
    { ok: imgs.length > 0 && imgs.every((i) => i.alt.length >= 8), label: "Mỗi ảnh trong bài đều có mô tả" },
    { ok: /\]\(\/(?!media)/.test(t.body) || /\]\(https:\/\/baocuongutm\.dev/.test(t.body), label: "Có link tới bài khác của site" },
    { ok: /\]\(https?:\/\/(?!baocuongutm)/.test(t.body), label: "Có link tới nguồn bên ngoài" },
  ];
}

export function SeoCheck({ tr, hasCover }: { tr: T; hasCover: boolean }) {
  const list = seoChecks(tr, hasCover);
  const score = Math.round((list.filter((c) => c.ok).length / list.length) * 100);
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
