import type { Route } from "./+types/rss";
import { listPublished } from "~/lib/posts.server";
import { isLang } from "~/lib/i18n";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function loader({ request, context }: Route.LoaderArgs) {
  const q = new URL(request.url).searchParams.get("lang");
  const lang = isLang(q) ? q : "vi";
  const posts = await listPublished(context, lang, 30);
  const base = "https://baocuongutm.dev" + (lang === "vi" ? "" : `/${lang}`);
  const items = posts.map((p) => `<item><title>${esc(p.title)}</title><link>${base}/blog/${p.slug}</link><guid>${base}/blog/${p.slug}</guid><pubDate>${new Date(p.published_at * 1000).toUTCString()}</pubDate>${p.excerpt ? `<description>${esc(p.excerpt)}</description>` : ""}</item>`).join("");
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Trần Bảo Cường — Blog</title><link>${base}/blog</link><description>baocuongutm.dev</description><language>${lang}</language>${items}</channel></rss>`, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=1800" },
  });
}
