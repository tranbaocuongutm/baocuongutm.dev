import type { Route } from "./+types/sitemap";
import { all, db } from "~/lib/db.server";
import { LANGS, localePath, type Lang } from "~/lib/i18n";
import { allPages, buildPaths, homePageId } from "~/lib/pages.server";

const SITE = "https://baocuongutm.dev";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export async function loader({ context }: Route.LoaderArgs) {
  const posts = await all<{ post_id: string; lang: Lang; slug: string; type: string; updated_at: number }>(db(context),
    `SELECT t.post_id, t.lang, t.slug, p.type, t.updated_at FROM post_translations t JOIN posts p ON p.id = t.post_id
     WHERE p.status = 'published' AND (p.published_at IS NULL OR p.published_at <= unixepoch())`);
  const cols = await all<{ slug: string }>(db(context), "SELECT slug FROM poster_collections WHERE status='published'");
  const urls: string[] = [];
  const group = (paths: Partial<Record<Lang, string>>, lastmod?: number) => {
    for (const [l, p] of Object.entries(paths)) {
      urls.push(`<url><loc>${esc(SITE + p)}</loc>${lastmod ? `<lastmod>${new Date(lastmod * 1000).toISOString()}</lastmod>` : ""}${
        Object.entries(paths).map(([al, ap]) => `<xhtml:link rel="alternate" hreflang="${al}" href="${esc(SITE + ap)}"/>`).join("")}</url>`);
      void l;
    }
  };
  group(Object.fromEntries(LANGS.map((l) => [l, localePath(l, "/")])));
  group(Object.fromEntries(LANGS.map((l) => [l, localePath(l, "/blog")])));
  cols.forEach((c) => group(Object.fromEntries(LANGS.map((l) => [l, localePath(l, `/posters/${c.slug}`)]))));
  const byPost = new Map<string, { paths: Partial<Record<Lang, string>>; at: number }>();
  for (const p of posts) {
    const e = byPost.get(p.post_id) ?? { paths: {}, at: 0 };
    e.paths[p.lang] = localePath(p.lang, `/${p.type === "page" ? "p" : "blog"}/${p.slug}`);
    e.at = Math.max(e.at, p.updated_at);
    byPost.set(p.post_id, e);
  }
  byPost.forEach((e) => group(e.paths, e.at));
  const [pages, home] = await Promise.all([allPages(context), homePageId(context)]);
  const ppaths = buildPaths(pages, home);
  pages.filter((p) => p.status === "published" && p.id !== home)
    .forEach((p) => group(Object.fromEntries(LANGS.map((l) => [l, localePath(l, ppaths.get(p.id)!)])), p.published_at ?? p.updated_at));
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.join("")}</urlset>`, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
