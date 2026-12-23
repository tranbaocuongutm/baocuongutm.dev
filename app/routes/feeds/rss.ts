import { rfc822VN } from "~/lib/time";
import { mediaAbs } from "~/lib/media-url";
// RSS 2.0 toàn văn (content:encoded) — trình đọc tin & AI lấy đủ nội dung, có ảnh bìa.
import type { Route } from "./+types/rss";
import { all, db } from "~/lib/db.server";
import { isLang } from "~/lib/i18n";
import { renderPaper } from "~/lib/paper";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const cdata = (s: string) => `<![CDATA[${s.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;

export async function loader({ request, context }: Route.LoaderArgs) {
  const q = new URL(request.url).searchParams.get("lang");
  const lang = isLang(q) ? q : "vi";
  const site = "https://baocuongutm.dev";
  const base = site + (lang === "vi" ? "" : `/${lang}`);
  const posts = await all<{ slug: string; title: string; excerpt: string | null; body: string; published_at: number; cover: string | null; category: string | null }>(db(context),
    `SELECT t.slug, t.title, t.excerpt, t.body, p.published_at, m.key cover, c.name category FROM post_translations t JOIN posts p ON p.id = t.post_id
     LEFT JOIN media m ON m.id = p.cover_media LEFT JOIN categories c ON c.id = p.category_id
     WHERE t.lang = ? AND p.type = 'post' AND p.status = 'published' AND p.published_at <= unixepoch() ORDER BY p.published_at DESC LIMIT 30`, lang);
  const items = posts.map((p) => {
    const html = renderPaper(p.body, lang, { feed: true }).html.replace(/(src|href)="\//g, `$1="${site}/`);
    const cat = p.category ? (JSON.parse(p.category)[lang] ?? "") : "";
    return `<item><title>${esc(p.title)}</title><link>${base}/blog/${p.slug}</link><guid isPermaLink="true">${base}/blog/${p.slug}</guid><pubDate>${rfc822VN(p.published_at)}</pubDate><dc:creator>Trần Bảo Cường</dc:creator>${cat ? `<category>${esc(cat)}</category>` : ""}${p.excerpt ? `<description>${esc(p.excerpt)}</description>` : ""}${p.cover ? `<enclosure url="${mediaAbs(p.cover)}" type="image/${p.cover.endsWith(".png") ? "png" : p.cover.endsWith(".webp") ? "webp" : "jpeg"}" length="0"/>` : ""}<content:encoded>${cdata(html)}</content:encoded></item>`;
  }).join("");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Trần Bảo Cường — Blog</title><link>${base}/blog</link><atom:link href="${site}/rss.xml${lang === "vi" ? "" : `?lang=${lang}`}" rel="self" type="application/rss+xml"/><description>Game, đồ hoạ và kinh doanh cà phê — baocuongutm.dev</description><language>${lang}</language>${items}</channel></rss>`, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=1800" },
  });
}
