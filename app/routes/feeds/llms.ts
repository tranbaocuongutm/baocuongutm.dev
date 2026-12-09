// llms.txt — mô tả trang cho mô hình AI / agent (https://llmstxt.org)
import type { Route } from "./+types/llms";
import { listPublished } from "~/lib/posts.server";
import { getSite } from "~/lib/site.server";
import { pick } from "~/lib/i18n";

export async function loader({ context }: Route.LoaderArgs) {
  const { site, modules } = await getSite(context);
  const [vi, en] = await Promise.all([listPublished(context, "vi", 50), listPublished(context, "en", 50)]);
  const lines = [
    `# ${site.name} (baocuongutm.dev)`, "",
    `> ${pick(site.bio, "en").replace(/\*\*/g, "")}`, "",
    "Site is bilingual: Vietnamese at `/`, English at `/en`.", "",
    "## Blog (Tiếng Việt)", ...vi.map((p) => `- [${p.title}](https://baocuongutm.dev/blog/${p.slug})${p.excerpt ? `: ${p.excerpt}` : ""}`), "",
    "## Blog (English)", ...en.map((p) => `- [${p.title}](https://baocuongutm.dev/en/blog/${p.slug})${p.excerpt ? `: ${p.excerpt}` : ""}`), "",
    "## Machine-readable",
    "- [RSS](https://baocuongutm.dev/rss.xml)", "- [Sitemap](https://baocuongutm.dev/sitemap.xml)",
    ...(modules.api?.enabled ? ["- [Content API (JSON, read is public; write needs Bearer token)](https://baocuongutm.dev/api/v1)"] : []),
  ];
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
