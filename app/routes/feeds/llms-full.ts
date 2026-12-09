import { fmtDateTime } from "~/lib/time";
import { mediaSrcAbs } from "~/lib/media-url";
// llms-full.txt — toàn văn mọi bài đã đăng (Markdown) để trợ lý AI đọc & trích dẫn chính xác.
import type { Route } from "./+types/llms-full";
import { all, db } from "~/lib/db.server";
import { localePath, type Lang } from "~/lib/i18n";

export async function loader({ context }: Route.LoaderArgs) {
  const rows = await all<{ lang: Lang; slug: string; title: string; excerpt: string | null; body: string; published_at: number; updated_at: number }>(db(context),
    `SELECT t.lang, t.slug, t.title, t.excerpt, t.body, p.published_at, t.updated_at FROM post_translations t JOIN posts p ON p.id = t.post_id
     WHERE p.type = 'post' AND p.status = 'published' AND p.published_at <= unixepoch() ORDER BY p.published_at DESC LIMIT 200`);
  const out = ["# baocuongutm.dev — toàn văn bài viết", "", "> Tác giả: Trần Bảo Cường — phát triển game, đồ hoạ, ứng dụng web; vận hành quán True Cafe.", ""];
  for (const r of rows) {
    out.push("---", "", `# ${r.title}`, "",
      `URL: https://baocuongutm.dev${localePath(r.lang, `/blog/${r.slug}`)}`,
      `Ngôn ngữ: ${r.lang} · Đăng: ${fmtDateTime(r.published_at)} · Cập nhật: ${fmtDateTime(r.updated_at)} (giờ Việt Nam, UTC+07:00)`, "");
    if (r.excerpt) out.push(`> ${r.excerpt}`, "");
    out.push(r.body.replace(/\]\((\/media\/[^)\s]+)/g, (_, s: string) => "](" + mediaSrcAbs(s)), "");
  }
  return new Response(out.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
