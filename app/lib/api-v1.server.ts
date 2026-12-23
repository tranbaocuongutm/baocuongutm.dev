import type { RouterContextProvider } from "react-router";
import { z } from "zod";
import { checkAll, PaperSchema } from "./science.server";
import { requireModule } from "./site.server";
import { all, db, json, now, one, slugify, uid } from "./db.server";

export const guardApi = (context: Readonly<RouterContextProvider>) => requireModule(context, "api").catch(() => { throw Response.json({ error: "API disabled" }, { status: 404 }); });

export const TrInput = z.object({
  lang: z.enum(["vi", "en"]), title: z.string().min(1).max(200), slug: z.string().max(100).optional(),
  excerpt: z.string().max(500).optional(), body: z.string().max(200_000).default(""),
  seo_title: z.string().max(120).optional(), seo_desc: z.string().max(300).optional(),
});
export const PostInput = z.object({
  type: z.enum(["post", "page"]).default("post"),
  status: z.enum(["draft", "review", "scheduled", "published", "archived"]).default("draft"),
  published_at: z.number().int().optional(), category_id: z.string().optional(),
  cover_media: z.string().max(60).optional(), tags: z.array(z.string().trim().min(1).max(60)).max(12).optional(),
  series: z.string().max(100).optional(), series_no: z.number().int().min(1).max(999).optional(), paper: PaperSchema.optional(),
  translations: z.array(TrInput).min(1).max(2),
});

export async function getPostJson(context: Readonly<RouterContextProvider>, id: string, onlyPublic: boolean) {
  const p = await one<{ id: string; type: string; status: string; published_at: number | null; updated_at: number; author_id: string | null; series_id: string | null; series_no: number | null; paper: string | null }>(db(context),
    `SELECT id, type, status, published_at, updated_at, author_id, series_id, series_no, paper FROM posts WHERE id = ? ${onlyPublic ? "AND status = 'published' AND published_at <= unixepoch()" : ""}`, id);
  if (!p) return null;
  const translations = await all(db(context), "SELECT lang, slug, title, excerpt, body, seo_title, seo_desc, updated_at FROM post_translations WHERE post_id = ?", id);
  return { ...p, paper: json(p.paper, null), translations };
}

export async function upsertPost(context: Readonly<RouterContextProvider>, userId: string, input: z.infer<typeof PostInput>, id?: string, canPublish = false) {
  const d = db(context);
  let status = input.status;
  if (!canPublish && !["draft", "review"].includes(status)) status = "review";
  const pid = id ?? uid("p_");
  const old = id ? await one<{ series_id: string | null; paper: string | null }>(d, "SELECT series_id, paper FROM posts WHERE id = ?", id) : null;
  const series = input.series ? await one<{ id: string }>(d, "SELECT id FROM series WHERE slug = ?", input.series) : null;
  if (input.series && !series) throw Response.json({ error: `Không có đặc san "${input.series}"` }, { status: 400 });
  // Bài trong đặc san phải qua bộ kiểm chuẩn mới được đăng hoặc hẹn giờ
  if ((series || old?.series_id) && (status === "published" || status === "scheduled")) {
    const issues = checkAll(input.translations, input.paper ?? json(old?.paper, {}));
    if (issues.some((i) => i.level === "error")) throw Response.json({ error: "Bài chưa đạt chuẩn để đăng", issues }, { status: 422 });
  }
  const pub = status === "published" ? input.published_at ?? now() : input.published_at ?? null;
  const stmts = [id
    ? d.prepare("UPDATE posts SET status=?, published_at=COALESCE(?, published_at), category_id=COALESCE(?, category_id), updated_at=? WHERE id=?").bind(status, pub, input.category_id ?? null, now(), pid)
    : d.prepare("INSERT INTO posts (id, type, status, author_id, published_at, category_id) VALUES (?,?,?,?,?,?)").bind(pid, input.type, status, userId, pub, input.category_id ?? null)];
  stmts.push(d.prepare("UPDATE posts SET cover_media=COALESCE(?, cover_media), series_id=COALESCE(?, series_id), series_no=COALESCE(?, series_no), paper=COALESCE(?, paper) WHERE id=?")
    .bind(input.cover_media ?? null, series?.id ?? null, input.series_no ?? null, input.paper ? JSON.stringify(input.paper) : null, pid));
  if (input.tags) {
    stmts.push(d.prepare("DELETE FROM post_tags WHERE post_id = ?").bind(pid));
    for (const name of input.tags) {
      stmts.push(d.prepare("INSERT OR IGNORE INTO tags (id, slug, name) VALUES (?,?,?)").bind(uid("tg_"), slugify(name), name.toLowerCase()));
      stmts.push(d.prepare("INSERT OR IGNORE INTO post_tags (post_id, tag_id) SELECT ?, id FROM tags WHERE slug = ?").bind(pid, slugify(name)));
    }
  }
  for (const t of input.translations) {
    const slug = slugify(t.slug || t.title);
    const clash = await one(d, "SELECT 1 FROM post_translations WHERE lang = ? AND slug = ? AND post_id != ?", t.lang, slug, pid);
    if (clash) throw Response.json({ error: `slug taken: ${t.lang}/${slug}` }, { status: 409 });
    stmts.push(d.prepare(`INSERT INTO post_translations (post_id, lang, slug, title, excerpt, body, seo_title, seo_desc, updated_at) VALUES (?,?,?,?,?,?,?,?,?)
      ON CONFLICT(post_id, lang) DO UPDATE SET slug=excluded.slug, title=excluded.title, excerpt=excluded.excerpt, body=excluded.body, seo_title=excluded.seo_title, seo_desc=excluded.seo_desc, updated_at=excluded.updated_at`)
      .bind(pid, t.lang, slug, t.title, t.excerpt ?? null, t.body, t.seo_title ?? null, t.seo_desc ?? null, now()));
  }
  await d.batch(stmts);
  return pid;
}
