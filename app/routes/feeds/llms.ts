// llms.txt — mô tả trang cho mô hình AI / agent (https://llmstxt.org)
import type { Route } from "./+types/llms";
import { listPublished } from "~/lib/posts.server";
import { listSeries } from "~/lib/science.server";
import { getSite } from "~/lib/site.server";
import { pick } from "~/lib/i18n";

export async function loader({ context }: Route.LoaderArgs) {
  const { site, modules } = await getSite(context);
  const [series, vi, en] = await Promise.all([listSeries(context, { lang: "vi" }), listPublished(context, "vi", 50), listPublished(context, "en", 50)]);
  const lines = [
    `# ${site.name} (baocuongutm.dev)`, "",
    `> ${pick(site.bio, "en").replace(/\*\*/g, "")}`, "",
    "Site is bilingual: Vietnamese at `/`, English at `/en`.", "",
    "## Blog (Tiếng Việt)", ...vi.map((p) => `- [${p.title}](https://baocuongutm.dev/blog/${p.slug})${p.excerpt ? `: ${p.excerpt}` : ""}`), "",
    "## Blog (English)", ...en.map((p) => `- [${p.title}](https://baocuongutm.dev/en/blog/${p.slug})${p.excerpt ? `: ${p.excerpt}` : ""}`), "",
    "## Khoa học & Công nghệ Ứng dụng / Applied Science & Technology", "- [Chuyên trang](https://baocuongutm.dev/khoa-hoc)",
    ...series.filter((s) => s.n).map((s) => `- [${pick(s.title, "vi")}](https://baocuongutm.dev/khoa-hoc/${s.slug}): ${pick(s.summary, "vi")}`), "",
    "## Chủ đề chính / Topics",
    "- Phát triển game, đồ hoạ máy tính, pixel art, shader, tối ưu đồ hoạ cho game indie",
    "- Kinh doanh & vận hành quán cà phê, cà phê mang đi, menu, giá vốn, marketing địa phương",
    "- Ứng dụng web, phần mềm đa nền tảng",
    "",
    "## Machine-readable",
    "- [Toàn văn mọi bài (Markdown)](https://baocuongutm.dev/llms-full.txt)",
    "- [RSS](https://baocuongutm.dev/rss.xml)", "- [Sitemap](https://baocuongutm.dev/sitemap.xml)",
    ...(modules.api?.enabled ? ["- [Content API (JSON, read is public; write needs Bearer token)](https://baocuongutm.dev/api/v1)"] : []),
  ];
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
