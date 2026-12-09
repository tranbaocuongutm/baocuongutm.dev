// IndexNow: báo ngay cho Bing, Yandex, Naver, Seznam, Yep (và Cốc Cốc/DuckDuckGo dùng chỉ mục Bing)
// mỗi khi bài được đăng/sửa. Khoá lưu trong settings 'seo', tệp khoá phục vụ ở /indexnow.txt
import type { RouterContextProvider } from "react-router";
import { db, json, one, run } from "./db.server";
import { cfContext } from "./context";
import { SITE } from "./seo";

export type SeoSettings = {
  indexnowKey?: string;
  verify?: Partial<Record<"google" | "bing" | "yandex" | "baidu" | "naver" | "pinterest" | "facebook" | "coccoc", string>>;
  lastPing?: { at: number; count: number; status: number };
};

export async function seoSettings(context: Readonly<RouterContextProvider>) {
  return json<SeoSettings>((await one<{ value: string }>(db(context), "SELECT value FROM settings WHERE key='seo'"))?.value, {});
}
export async function saveSeo(context: Readonly<RouterContextProvider>, patch: Partial<SeoSettings>) {
  const cur = await seoSettings(context);
  const next = { ...cur, ...patch };
  await run(db(context), "INSERT INTO settings (key, value) VALUES ('seo', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(next));
  return next;
}
export async function indexNowKey(context: Readonly<RouterContextProvider>) {
  const s = await seoSettings(context);
  if (s.indexnowKey) return s.indexnowKey;
  const key = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await saveSeo(context, { indexnowKey: key });
  return key;
}

/** Gửi danh sách URL (đường dẫn tương đối hoặc tuyệt đối). Trả về mã HTTP của IndexNow. */
export async function pingIndexNow(context: Readonly<RouterContextProvider>, urls: string[]) {
  const list = [...new Set(urls.map((u) => (u.startsWith("http") ? u : SITE + u)))].slice(0, 10000);
  if (!list.length) return 0;
  const key = await indexNowKey(context);
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: new URL(SITE).host, key, keyLocation: `${SITE}/indexnow.txt`, urlList: list }),
  }).catch(() => null);
  const status = res?.status ?? 0;
  await saveSeo(context, { lastPing: { at: Math.floor(Date.now() / 1000), count: list.length, status } });
  return status;
}

/** Gửi nền (không chặn phản hồi) các đường dẫn ở mọi ngôn ngữ + trang blog/sitemap */
export function pingLater(context: Readonly<RouterContextProvider>, paths: string[]) {
  const { ctx } = context.get(cfContext);
  ctx.waitUntil(pingIndexNow(context, [...paths, "/", "/en", "/blog", "/en/blog"]).catch(() => 0));
}

/** Mọi đường dẫn công khai (bài, trang, blog, poster) — để gửi một lần cho công cụ tìm kiếm */
export async function allPublicPaths(context: Readonly<RouterContextProvider>) {
  const { all } = await import("./db.server");
  const { localePath, LANGS } = await import("./i18n");
  const { allPages, buildPaths, homePageId } = await import("./pages.server");
  const d = db(context);
  const posts = await all<{ lang: "vi" | "en"; slug: string; type: string }>(d,
    "SELECT t.lang, t.slug, p.type FROM post_translations t JOIN posts p ON p.id = t.post_id WHERE p.status = 'published' AND p.published_at <= unixepoch()");
  const cols = await all<{ slug: string }>(d, "SELECT slug FROM poster_collections WHERE status = 'published'");
  const [pages, home] = await Promise.all([allPages(context), homePageId(context)]);
  const pp = buildPaths(pages, home);
  return [
    ...LANGS.flatMap((l) => [localePath(l, "/"), localePath(l, "/blog"), ...cols.map((c) => localePath(l, `/posters/${c.slug}`))]),
    ...posts.map((p) => localePath(p.lang, `/${p.type === "page" ? "p" : "blog"}/${p.slug}`)),
    ...pages.filter((p) => p.status === "published" && p.id !== home).flatMap((p) => LANGS.map((l) => localePath(l, pp.get(p.id)!))),
  ];
}
export const VERIFY_META: Record<string, string> = {
  google: "google-site-verification", bing: "msvalidate.01", yandex: "yandex-verification", baidu: "baidu-site-verification",
  naver: "naver-site-verification", pinterest: "p:domain_verify", facebook: "facebook-domain-verification", coccoc: "coccoc-site-verification",
};
