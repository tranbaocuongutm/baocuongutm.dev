import { renderMarkdown } from "./markdown";
// Trang dựng bằng khối: cây trang, đường dẫn, trang chủ, phiên bản, và nạp dữ liệu cho khối động.
import type { RouterContextProvider } from "react-router";
import { all, db, json, one } from "./db.server";
import { pick, type Lang, type L10n } from "./i18n";
import { BLOCK_MAP, type Block } from "~/blocks/defs";
import { getCollection } from "./posters.server";
import { listPublished } from "./posts.server";
import { fieldCounts, listReports } from "./reports.server";
import { mediaUrl } from "./media.server";
import { enabledExtensions } from "./site.server";

export type PageContent = { title: L10n; seo?: { title?: L10n; description?: L10n }; blocks: Block[] };
export type PageRow = {
  id: string; parent_id: string | null; slug: string; sort: number; status: string; show_in_nav: number;
  rev: number; draft: string; published_version: number | null; published_at: number | null; updated_at: number;
};

export const EMPTY_CONTENT: PageContent = { title: { vi: "", en: "" }, seo: { title: { vi: "", en: "" }, description: { vi: "", en: "" } }, blocks: [] };

export async function homePageId(context: Readonly<RouterContextProvider>) {
  const r = await one<{ value: string }>(db(context), "SELECT value FROM settings WHERE key = 'home_page_id'");
  return json<string | null>(r?.value, null);
}

/** Toàn bộ trang (ít, nên nạp hết rồi tính đường dẫn trong bộ nhớ) */
export async function allPages(context: Readonly<RouterContextProvider>) {
  return all<PageRow>(db(context), "SELECT * FROM pages ORDER BY sort, created_at");
}

/** Đường dẫn đầy đủ theo chuỗi slug cha → con, ví dụ /gioi-thieu/doi-ngu; trang chủ là / */
export function buildPaths(pages: Pick<PageRow, "id" | "parent_id" | "slug">[], homeId: string | null) {
  const byId = new Map(pages.map((p) => [p.id, p]));
  const paths = new Map<string, string>();
  const walk = (id: string, seen = new Set<string>()): string => {
    if (paths.has(id)) return paths.get(id)!;
    if (id === homeId) return "/";
    const p = byId.get(id);
    if (!p || seen.has(id)) return "/";
    seen.add(id);
    const parent = p.parent_id && p.parent_id !== homeId ? walk(p.parent_id, seen) : "";
    const path = `${parent === "/" ? "" : parent}/${p.slug}`;
    paths.set(id, path);
    return path;
  };
  pages.forEach((p) => paths.set(p.id, walk(p.id)));
  if (homeId) paths.set(homeId, "/");
  return paths;
}

/** Nội dung công khai của trang (bản đã xuất bản) */
export async function publishedContent(context: Readonly<RouterContextProvider>, page: PageRow) {
  if (page.status !== "published" || !page.published_version) return null;
  const v = await one<{ content: string }>(db(context), "SELECT content FROM page_versions WHERE page_id = ? AND version = ?", page.id, page.published_version);
  return v ? json<PageContent>(v.content, EMPTY_CONTENT) : null;
}

/** Tiêu đề/mô tả theo bản ĐÃ XUẤT BẢN (không lộ nháp ra ngoài) */
export async function publishedMeta(context: Readonly<RouterContextProvider>) {
  const rows = await all<{ id: string; content: string }>(db(context),
    "SELECT p.id, v.content FROM pages p JOIN page_versions v ON v.page_id = p.id AND v.version = p.published_version WHERE p.status = 'published'");
  return new Map(rows.map((r) => { const c = json<PageContent>(r.content, EMPTY_CONTENT); return [r.id, { title: c.title, desc: c.seo?.description }]; }));
}

/** Menu điều hướng công khai */
export async function navPages(context: Readonly<RouterContextProvider>, lang: Lang) {
  const [pages, home, meta] = await Promise.all([allPages(context), homePageId(context), publishedMeta(context)]);
  const paths = buildPaths(pages, home);
  return pages
    .filter((p) => meta.has(p.id) && p.show_in_nav && p.id !== home && (!p.parent_id || p.parent_id === home))
    .map((p) => ({ id: p.id, path: paths.get(p.id)!, title: pick(meta.get(p.id)!.title, lang) }));
}

const EMBED_HOSTS = /^https:\/\/(www\.)?(youtube\.com|youtu\.be|google\.com\/maps|maps\.google\.com|tiktok\.com)\//i;
function embedSrc(url: string) {
  if (!EMBED_HOSTS.test(url)) return null;
  const yt = url.match(/(?:youtu\.be\/|v=|shorts\/|embed\/)([\w-]{11})/);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  const tt = url.match(/tiktok\.com\/@[\w.]+\/video\/(\d+)/);
  if (tt) return `https://www.tiktok.com/embed/v2/${tt[1]}`;
  if (/google\.com\/maps|maps\.google\.com/.test(url)) return url.includes("/embed") ? url : `https://maps.google.com/maps?q=${encodeURIComponent(url)}&output=embed`;
  return null;
}

export type ResolvedBlock = { id: string; type: string; data: Record<string, unknown>; $?: Record<string, unknown> };

/**
 * Mở khối thư viện, bỏ khối của extension đang tắt, và nạp dữ liệu máy chủ cho khối động.
 * Chạy trong loader để trang render đầy đủ phía server (SEO, không nháy).
 */
export async function resolveBlocks(context: Readonly<RouterContextProvider>, blocks: Block[], lang: Lang, pageId: string): Promise<ResolvedBlock[]> {
  const enabled = await enabledExtensions(context);
  const libIds = blocks.filter((b) => b.type === "library").map((b) => (b as { ref: string }).ref);
  const lib = libIds.length
    ? new Map((await all<{ id: string; type: string; data: string }>(db(context), `SELECT id, type, data FROM library_blocks WHERE id IN (${libIds.map(() => "?").join(",")})`, ...libIds)).map((r) => [r.id, r]))
    : new Map();
  const flat: ResolvedBlock[] = [];
  for (const b of blocks) {
    if (b.type === "library") {
      const l = lib.get((b as { ref: string }).ref);
      if (l) flat.push({ id: b.id, type: l.type, data: { ...json<Record<string, unknown>>(l.data, {}), ...(b.data ?? {}) } });
      continue;
    }
    flat.push(b as ResolvedBlock);
  }
  const visible = flat.filter((b) => { const d = BLOCK_MAP[b.type]; return d && (d.extension === "core" || enabled.has(d.extension)); });

  return Promise.all(visible.map(async (b) => {
    const d = b.data;
    switch (b.type) {
      case "poster_rail": {
        const c = await getCollection(context, { slug: String(d.collection) });
        return { ...b, $: c ? { collection: c.collection, posters: c.posters } : undefined };
      }
      case "field_index":
        return { ...b, $: { counts: fieldCounts(await listReports(context, lang)) } };
      case "latest_posts": {
        if (d.layout === "report") return { ...b, $: { reports: (await listReports(context, lang)).slice(0, Number(d.count) || 4) } };
        const posts = await listPublished(context, lang, Number(d.count) || 4);
        return { ...b, $: { posts: posts.map((p) => ({ id: p.post_id, slug: p.slug, title: p.title, excerpt: p.excerpt, published_at: p.published_at, cover: mediaUrl(p.cover_key) })) } };
      }
      case "child_pages": {
        const [pages, home, meta] = await Promise.all([allPages(context), homePageId(context), publishedMeta(context)]);
        const paths = buildPaths(pages, home);
        const kids = pages.filter((p) => p.parent_id === pageId && meta.has(p.id));
        return { ...b, $: { pages: kids.map((p) => ({ path: paths.get(p.id)!, title: pick(meta.get(p.id)!.title, lang), desc: pick(meta.get(p.id)!.desc, lang) })) } };
      }
      case "text":
        return { ...b, $: { html: renderMarkdown(pick(d.body as L10n, lang)) } };
      case "illustration":
        return { ...b, $: { html: d.body ? renderMarkdown(pick(d.body as L10n, lang)) : "" } };
      case "faq":
        return { ...b, $: { html: ((d.items as { a: L10n }[]) ?? []).map((it) => renderMarkdown(pick(it.a, lang))) } };
      case "image":
        return { ...b, $: { src: mediaUrl(String(d.media)) } };
      case "cards":
      case "gallery":
        return { ...b, $: { srcs: ((d.items as { media?: string }[]) ?? []).map((i) => (i.media ? mediaUrl(i.media) : null)) } };
      case "embed":
        return { ...b, $: { src: embedSrc(String(d.url)) } };
      default:
        return b;
    }
  }));
}
