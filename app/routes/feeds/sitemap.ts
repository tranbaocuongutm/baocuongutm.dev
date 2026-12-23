import { isoVN } from "~/lib/time";
import { mediaAbs, mediaSrcAbs } from "~/lib/media-url";
import type { Route } from "./+types/sitemap";
import { all, db } from "~/lib/db.server";
import { LANGS, localePath, type Lang } from "~/lib/i18n";
import { allPages, buildPaths, homePageId } from "~/lib/pages.server";
import { images } from "~/lib/markdown";
import { SPECIALTIES } from "~/lib/fields";
import { fieldCounts, listReports } from "~/lib/reports.server";
import { listSeries } from "~/lib/science.server";
import { POLICIES, POLICY_LIST } from "~/content/policies";

const SITE = "https://baocuongutm.dev";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export async function loader({ context }: Route.LoaderArgs) {
  const posts = await all<{ post_id: string; lang: Lang; slug: string; type: string; updated_at: number; title: string; body: string; cover: string | null }>(db(context),
    `SELECT t.post_id, t.lang, t.slug, p.type, t.updated_at, t.title, t.body, m.key cover FROM post_translations t JOIN posts p ON p.id = t.post_id LEFT JOIN media m ON m.id = p.cover_media
     WHERE p.status = 'published' AND (p.published_at IS NULL OR p.published_at <= unixepoch())`);
  const cols = await all<{ slug: string }>(db(context), "SELECT slug FROM poster_collections WHERE status='published'");
  const urls: string[] = [];
  const group = (paths: Partial<Record<Lang, string>>, lastmod?: number, imgs: Partial<Record<Lang, { loc: string; title: string }[]>> = {}) => {
    for (const [l, p] of Object.entries(paths)) {
      urls.push(`<url><loc>${esc(SITE + p)}</loc>${lastmod ? `<lastmod>${isoVN(lastmod)}</lastmod>` : ""}${
        Object.entries(paths).map(([al, ap]) => `<xhtml:link rel="alternate" hreflang="${al}" href="${esc(SITE + ap)}"/>`).join("")}${
        paths.vi ? `<xhtml:link rel="alternate" hreflang="x-default" href="${esc(SITE + paths.vi)}"/>` : ""}${
        (imgs[l as Lang] ?? []).map((im) => `<image:image><image:loc>${esc(im.loc)}</image:loc><image:title>${esc(im.title)}</image:title></image:image>`).join("")}</url>`);
      void l;
    }
  };
  group(Object.fromEntries(LANGS.map((l) => [l, localePath(l, "/")])));
  group(Object.fromEntries(LANGS.map((l) => [l, localePath(l, "/blog")])));
  if (posts.some((p) => p.type === "post")) {
    group(Object.fromEntries(LANGS.map((l) => [l, localePath(l, "/chuyen-nganh")])));
    const has = await Promise.all(LANGS.map(async (l) => [l, new Set(fieldCounts(await listReports(context, l)).map((f) => f.slug))] as const));
    SPECIALTIES.forEach((s) => group(Object.fromEntries(has.filter(([, set]) => set.has(s.slug)).map(([l]) => [l, localePath(l, `/chuyen-nganh/${s.slug}`)]))));
  }
  group(Object.fromEntries(LANGS.map((l) => [l, localePath(l, "/khoa-hoc")])));
  const inLang = await Promise.all(LANGS.map(async (l) => [l, await listSeries(context, { lang: l })] as const));
  for (const s of inLang[0][1]) { const ls = inLang.filter(([, list]) => list.find((x) => x.id === s.id)?.n).map(([l]) => l); if (ls.length) group(Object.fromEntries(ls.map((l) => [l, localePath(l, `/khoa-hoc/${s.slug}`)])), s.updated_at); }
  cols.forEach((c) => group(Object.fromEntries(LANGS.map((l) => [l, localePath(l, `/posters/${c.slug}`)]))));
  const byPost = new Map<string, { paths: Partial<Record<Lang, string>>; at: number; imgs: Partial<Record<Lang, { loc: string; title: string }[]>> }>();
  for (const p of posts) {
    const e = byPost.get(p.post_id) ?? { paths: {}, at: 0, imgs: {} };
    e.imgs[p.lang] = [...(p.cover ? [{ loc: mediaAbs(p.cover), title: p.title }] : []), ...images(p.body).map((im) => ({ loc: mediaSrcAbs(im.src), title: im.alt || p.title }))];
    e.paths[p.lang] = localePath(p.lang, `/${p.type === "page" ? "p" : "blog"}/${p.slug}`);
    e.at = Math.max(e.at, p.updated_at);
    byPost.set(p.post_id, e);
  }
  byPost.forEach((e) => group(e.paths, e.at, e.imgs));
  const [pages, home] = await Promise.all([allPages(context), homePageId(context)]);
  const ppaths = buildPaths(pages, home);
  pages.filter((p) => p.status === "published" && p.id !== home)
    .forEach((p) => group(Object.fromEntries(LANGS.map((l) => [l, localePath(l, ppaths.get(p.id)!)])), p.published_at ?? p.updated_at));
  POLICY_LIST.forEach((p) => group(Object.fromEntries(LANGS.map((l) => [l, localePath(l, `/chinh-sach/${p.slug}`)])), Date.parse(POLICIES[p.slug].updated) / 1000));
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${urls.join("")}</urlset>`, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
