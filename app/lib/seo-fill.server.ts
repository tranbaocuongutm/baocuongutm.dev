// Tự điền những chỗ SEO còn trống — chạy dần trong cron 5 phút, mỗi lượt vài việc để nhẹ tải.
// Chỉ ĐIỀN chỗ trống, không bao giờ ghi đè nội dung người viết đã nhập.
//  1. Bài viết: tiêu đề Google, mô tả Google, đoạn tóm tắt (từng ngôn ngữ)
//  2. Ảnh: mô tả ảnh (AI nhìn ảnh)
//  3. Trang: tiêu đề và mô tả Google (bản nháp + bản đang hiện)
//  4. Bài chưa có ảnh bìa: AI vẽ ảnh bìa, lưu vào thư viện ảnh kèm mô tả
import type { RouterContextProvider } from "react-router";
import { all, db, env, now, one, run, uid } from "./db.server";
import { describeImage, runAi, stripEmoji } from "./ai.server";
import { mediaKey } from "./media.server";
import { slugify } from "./slug";

type Ctx = Readonly<RouterContextProvider>;
type Lang = "vi" | "en";
const cut = (s: unknown, max: number) => {
  const t = stripEmoji(String(s ?? "")).replace(/\s+/g, " ").replace(/^["'“]+|["'”]+$/g, "").trim();
  if (t.length <= max) return t;
  const c = t.slice(0, max + 1);
  return c.slice(0, Math.max(c.lastIndexOf(" "), max * 0.6)).replace(/[\s,;:–-]+$/, "").trim();
};
const plain = (md: string) => md.replace(/```[\s\S]*?```/g, " ").replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[#>*_`|-]+/g, " ").replace(/\s+/g, " ").trim();
const empty = (s: unknown) => !String(s ?? "").trim();

async function seoFor(c: Ctx, lang: Lang, text: string) {
  const r = await runAi(c, "seo", { lang, text: text.slice(0, 6000) }).catch(() => null);
  const d = (r?.data ?? null) as { title?: string; description?: string } | null;
  // Tiêu đề quá dài: cắt ở dấu ngăn (–, |, :) gần nhất thay vì giữa cụm từ
  let title = String(d?.title ?? "").replace(/\s+/g, " ").trim();
  if (title.length > 60) { const m = title.slice(0, 61).match(/^(.*\S)\s*[–|:—-]\s/); title = m && m[1].length >= 25 ? m[1] : title; }
  return { title: cut(title, 60), description: cut(d?.description, 155) };
}

/** 1. Bài viết thiếu tiêu đề/mô tả Google hoặc đoạn tóm tắt */
async function fillPosts(c: Ctx, limit: number) {
  const rows = await all<{ post_id: string; lang: Lang; title: string; body: string; excerpt: string | null; seo_title: string | null; seo_desc: string | null }>(db(c),
    `SELECT t.post_id, t.lang, t.title, t.body, t.excerpt, t.seo_title, t.seo_desc FROM post_translations t JOIN posts p ON p.id = t.post_id
     WHERE length(t.body) > 200 AND (COALESCE(t.seo_title,'') = '' OR COALESCE(t.seo_desc,'') = '' OR COALESCE(t.excerpt,'') = '')
     ORDER BY p.status = 'published' DESC, p.updated_at DESC LIMIT ?`, limit);
  const done: string[] = [];
  for (const r of rows) {
    const text = `${r.title}\n\n${plain(r.body)}`;
    let st = r.seo_title ?? "", sd = r.seo_desc ?? "", ex = r.excerpt ?? "";
    if (empty(st) || empty(sd)) {
      const s = await seoFor(c, r.lang, text);
      if (empty(st)) st = s.title || cut(r.title, 60);
      if (empty(sd)) sd = s.description;
    }
    if (empty(ex)) ex = cut((await runAi(c, "excerpt", { lang: r.lang, text: text.slice(0, 6000) }).catch(() => null))?.text, 200) || cut(plain(r.body), 200);
    if (empty(sd)) sd = cut(ex, 155);
    await run(db(c), "UPDATE post_translations SET seo_title = COALESCE(NULLIF(seo_title,''), ?), seo_desc = COALESCE(NULLIF(seo_desc,''), ?), excerpt = COALESCE(NULLIF(excerpt,''), ?) WHERE post_id = ? AND lang = ?", st || null, sd || null, ex || null, r.post_id, r.lang);
    done.push(`post:${r.post_id}:${r.lang}`);
  }
  return done;
}

/** 2. Ảnh chưa có mô tả */
async function fillAlts(c: Ctx, limit: number) {
  const rows = await all<{ id: string; key: string; mime: string; filename: string }>(db(c),
    "SELECT id, key, mime, filename FROM media WHERE COALESCE(alt,'') = '' AND mime LIKE 'image/%' ORDER BY created_at DESC LIMIT ?", limit);
  const done: string[] = [];
  for (const r of rows) {
    const obj = await env(c).MEDIA.get(r.key);
    if (!obj) continue;
    const d = await describeImage(c, new Uint8Array(await obj.arrayBuffer()), r.mime);
    const alt = d?.alt || r.filename.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
    if (!alt) continue;
    await run(db(c), "UPDATE media SET alt = ? WHERE id = ? AND COALESCE(alt,'') = ''", alt, r.id);
    done.push(`media:${r.id}`);
  }
  return done;
}

type PageDoc = { title?: Record<string, string>; seo?: { title?: Record<string, string>; description?: Record<string, string> }; blocks?: unknown[] };
const blockText = (v: unknown): string => typeof v === "string" ? (/^(https?:|\/|#|[a-z]+_[a-z0-9]+$)/.test(v) ? "" : v) : Array.isArray(v) ? v.map(blockText).join(" ") : v && typeof v === "object" ? Object.entries(v).filter(([k]) => !k.startsWith("_") && k !== "id" && k !== "type").map(([, x]) => blockText(x)).join(" ") : "";

/** 3. Trang thiếu tiêu đề/mô tả Google */
async function fillPages(c: Ctx, limit: number) {
  const pages = await all<{ id: string; slug: string; draft: string; published_version: number | null }>(db(c), "SELECT id, slug, draft, published_version FROM pages ORDER BY status = 'published' DESC LIMIT 50");
  const site = JSON.parse((await one<{ value: string }>(db(c), "SELECT value FROM settings WHERE key = 'site'"))?.value ?? "{}") as { name?: string; bio?: Record<string, string>; chips?: Record<string, string[]> };
  const done: string[] = [];
  for (const p of pages) {
    if (done.length >= limit) break;
    const doc = JSON.parse(p.draft) as PageDoc;
    const langs: Lang[] = ["vi", "en"];
    const need = langs.filter((l) => empty(doc.seo?.title?.[l]) || empty(doc.seo?.description?.[l]));
    if (!need.length) continue;
    const isHome = p.slug === "trang-chu" || p.id === "pg_home";
    const fill: Record<Lang, { title: string; description: string }> = { vi: { title: "", description: "" }, en: { title: "", description: "" } };
    for (const l of need) {
      const name = site.name ?? "Trần Bảo Cường";
      const text = isHome
        ? `Trang chủ cá nhân của ${name} (baocuongutm). ${plain(site.bio?.[l] ?? site.bio?.vi ?? "")} Chủ đề: ${(site.chips?.[l] ?? site.chips?.vi ?? []).join(", ")}. ${blockText(doc.blocks).slice(0, 1500)}`
        : `${doc.title?.[l] ?? doc.title?.vi ?? p.slug}\n\n${blockText(doc.blocks).slice(0, 5000)}`;
      const s = await seoFor(c, l, text);
      const fallbackTitle = isHome ? `${name} — baocuongutm` : `${doc.title?.[l] || doc.title?.vi || p.slug} — ${name}`;
      fill[l] = { title: s.title || cut(fallbackTitle, 60), description: s.description || cut(plain(site.bio?.[l] ?? ""), 155) };
    }
    const apply = (d: PageDoc): PageDoc => {
      const seo = { title: { ...(d.seo?.title ?? {}) }, description: { ...(d.seo?.description ?? {}) } };
      for (const l of need) {
        if (empty(seo.title[l])) seo.title[l] = fill[l].title;
        if (empty(seo.description[l])) seo.description[l] = fill[l].description;
      }
      return { ...d, seo };
    };
    // Bản nháp và bản đang hiện cùng được điền — không đăng kèm các sửa đổi khác của bản nháp
    await run(db(c), "UPDATE pages SET draft = ? WHERE id = ?", JSON.stringify(apply(doc)), p.id);
    if (p.published_version) {
      const v = await one<{ content: string }>(db(c), "SELECT content FROM page_versions WHERE page_id = ? AND version = ?", p.id, p.published_version);
      if (v) await run(db(c), "UPDATE page_versions SET content = ? WHERE page_id = ? AND version = ?", JSON.stringify(apply(JSON.parse(v.content) as PageDoc)), p.id, p.published_version);
    }
    done.push(`page:${p.id}`);
  }
  return done;
}

const COVER_MODEL = "@cf/black-forest-labs/flux-1-schnell";
const b64ToBytes = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

/** 4. Bài chưa có ảnh bìa → AI vẽ ảnh bìa minh hoạ (không chữ), lưu thư viện ảnh */
async function fillCovers(c: Ctx, limit: number) {
  const rows = await all<{ id: string; title: string; excerpt: string | null; author_id: string | null }>(db(c),
    `SELECT p.id, t.title, t.excerpt, p.author_id FROM posts p JOIN post_translations t ON t.post_id = p.id AND t.lang = 'vi'
     WHERE p.type = 'post' AND p.cover_media IS NULL AND p.status != 'archived' ORDER BY p.updated_at DESC LIMIT ?`, limit);
  const done: string[] = [];
  for (const r of rows) {
    const ask = `Describe in English, in one sentence of at most 40 words, a concrete visual scene (objects, people, place, lighting) that would illustrate a blog post titled "${r.title}"${r.excerpt ? ` (${r.excerpt})` : ""}. Do not include anything that carries writing: no whiteboards, posters, signs, books with titles, screens, labels, logos or quotes. Prefer simple objects and people. Reply with the sentence only.`;
    const scene = cut((await runAi(c, "chat", { text: ask }).catch(() => null))?.text, 300).replace(/["“”]/g, "") || "a cozy desk with a laptop, a notebook and a cup of coffee";
    const prompt = `${scene}. Flat modern editorial illustration, soft warm colors, clean composition, simple shapes, minimal background, wordless image with absolutely no text, no letters, no writing, no numbers, no signs, no watermark.`;
    const res = (await env(c).AI.run(COVER_MODEL as never, { prompt, steps: 6 } as never).catch(() => null)) as { image?: string } | null;
    if (!res?.image) continue;
    const bytes = b64ToBytes(res.image);
    const key = mediaKey("cover.jpg", `${slugify(r.title, { max: 50, fallback: "anh-bia" })}-anh-bia`).replace(/\.jpg$/, `-${Date.now().toString(36)}.jpg`);
    await env(c).MEDIA.put(key, bytes, { httpMetadata: { contentType: "image/jpeg", cacheControl: "public, max-age=31536000, immutable" } });
    const alt = (await describeImage(c, bytes, "image/jpeg", r.title))?.alt || cut(`Ảnh minh hoạ: ${r.title}`, 120);
    const id = uid("m_");
    await run(db(c), "INSERT INTO media (id, key, filename, mime, size, alt, uploaded_by) VALUES (?,?,?,?,?,?,?)", id, key, key.split("/").pop()!, "image/jpeg", bytes.length, alt, r.author_id);
    await run(db(c), "UPDATE posts SET cover_media = ?, updated_at = ? WHERE id = ? AND cover_media IS NULL", id, now(), r.id);
    done.push(`cover:${r.id}`);
  }
  return done;
}

/** Một lượt điền: mặc định nhẹ (cron 5 phút). Trả về danh sách việc đã làm. */
export async function fillSeoGaps(c: Ctx, o: { posts?: number; alts?: number; pages?: number; covers?: number } = {}) {
  const done: string[] = [];
  const step = async (f: () => Promise<string[]>) => { try { done.push(...(await f())); } catch (e) { console.error("seo-fill", e); } };
  await step(() => fillPosts(c, o.posts ?? 2));
  await step(() => fillAlts(c, o.alts ?? 3));
  await step(() => fillPages(c, o.pages ?? 1));
  await step(() => fillCovers(c, o.covers ?? 1));
  // Làm mới bộ nhớ đệm trang công khai để Google thấy ngay nội dung vừa điền
  if (done.length) await run(db(c), "UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'").catch(() => null);
  return done;
}

/** Đếm chỗ còn trống — hiển thị trong Cài đặt */
export async function seoGaps(c: Ctx) {
  const d = db(c);
  const [p, m, cv] = await Promise.all([
    one<{ n: number }>(d, "SELECT COUNT(*) n FROM post_translations WHERE length(body) > 200 AND (COALESCE(seo_title,'') = '' OR COALESCE(seo_desc,'') = '' OR COALESCE(excerpt,'') = '')"),
    one<{ n: number }>(d, "SELECT COUNT(*) n FROM media WHERE COALESCE(alt,'') = '' AND mime LIKE 'image/%'"),
    one<{ n: number }>(d, "SELECT COUNT(*) n FROM posts WHERE type = 'post' AND cover_media IS NULL AND status != 'archived'"),
  ]);
  const pages = (await all<{ draft: string }>(d, "SELECT draft FROM pages")).filter((r) => {
    const s = (JSON.parse(r.draft) as PageDoc).seo;
    return (["vi", "en"] as const).some((l) => empty(s?.title?.[l]) || empty(s?.description?.[l]));
  }).length;
  return { posts: p?.n ?? 0, images: m?.n ?? 0, covers: cv?.n ?? 0, pages };
}
