import type { RouterContextProvider } from "react-router";
import { all, db, now, one } from "./db.server";
import type { Lang } from "./i18n";

export type PostRow = {
  id: string; type: string; status: string; author_id: string | null; cover_media: string | null;
  category_id: string | null; campaign?: string | null; series_id?: string | null; series_no?: number | null; paper?: string | null; published_at: number | null; created_at: number; updated_at: number;
};
export type PostTr = {
  post_id: string; lang: string; slug: string; title: string; excerpt: string | null; body: string;
  seo_title: string | null; seo_desc: string | null; updated_at: number;
  author_note: string | null; author_note_by: "author" | "ai" | null; author_note_at: number | null;
  translated_by: "ai" | null;
};

/** Tự đăng bài hẹn giờ đã tới giờ (gọi nhẹ trong loader công khai) */
export async function publishDue(context: Readonly<RouterContextProvider>) {
  await db(context).prepare("UPDATE posts SET status='published' WHERE status='scheduled' AND published_at <= ?").bind(now()).run();
}

const PUBLIC = "p.status = 'published' AND p.published_at <= unixepoch() AND p.type = 'post'";

export async function listPublished(context: Readonly<RouterContextProvider>, lang: Lang, limit = 10, offset = 0) {
  return all<PostTr & { published_at: number; cover_key: string | null; category: string | null }>(db(context),
    `SELECT t.*, p.published_at, m.key cover_key, c.name category FROM posts p
     JOIN post_translations t ON t.post_id = p.id AND t.lang = ?
     LEFT JOIN media m ON m.id = p.cover_media LEFT JOIN categories c ON c.id = p.category_id
     WHERE ${PUBLIC} ORDER BY p.published_at DESC LIMIT ? OFFSET ?`, lang, limit, offset);
}

export async function getPublishedBySlug(context: Readonly<RouterContextProvider>, lang: Lang, slug: string) {
  const post = await one<PostTr & { published_at: number; cover_key: string | null; author: string | null; category: string | null; campaign: string | null; series_id: string | null; series_no: number | null; paper: string | null }>(db(context),
    `SELECT t.*, p.published_at, p.campaign, p.series_id, p.series_no, p.paper, m.key cover_key, u.name author, c.name category FROM post_translations t
     JOIN posts p ON p.id = t.post_id LEFT JOIN media m ON m.id = p.cover_media
     LEFT JOIN users u ON u.id = p.author_id LEFT JOIN categories c ON c.id = p.category_id
     WHERE t.lang = ? AND t.slug = ? AND (${PUBLIC} OR p.type = 'page' AND p.status = 'published')`, lang, slug);
  if (!post) return null;
  const alternates = await all<{ lang: string; slug: string }>(db(context),
    "SELECT lang, slug FROM post_translations WHERE post_id = ?", post.post_id);
  const tags = await all<{ slug: string; name: string }>(db(context),
    "SELECT g.slug, g.name FROM post_tags pt JOIN tags g ON g.id = pt.tag_id WHERE pt.post_id = ?", post.post_id);
  return { post, alternates, tags };
}
