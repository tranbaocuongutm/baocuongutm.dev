// Danh sách báo cáo (bài đã đăng) kèm chuyên ngành — thân bài chỉ dùng ở máy chủ để tính số phút đọc.
import type { RouterContextProvider } from "react-router";
import { all, db } from "./db.server";
import { classify, SPECIALTIES } from "./fields";
import type { Lang } from "./i18n";
import { readingMinutes } from "./markdown";
import { fold } from "./slug";

export type Report = {
  id: string; slug: string; title: string; excerpt: string | null; published_at: number; updated_at: number;
  author: string | null; minutes: number; tags: string[]; field: string;
  series_id: string | null; series_no: number | null;
};

export async function listReports(context: Readonly<RouterContextProvider>, lang: Lang): Promise<Report[]> {
  const rows = await all<Omit<Report, "tags" | "field" | "minutes"> & { body: string; tags: string | null; vi_slug: string | null; category_id: string | null; campaign: string | null; discipline: string | null }>(db(context),
    `SELECT p.id, t.slug, t.title, t.excerpt, p.published_at, t.updated_at, u.name author, p.category_id, p.campaign, p.series_id, p.series_no,
       COALESCE(s.discipline, CASE WHEN p.series_id IS NULL AND json_valid(p.paper) THEN json_extract(p.paper, '$.discipline') END) discipline,
       t.body,
       (SELECT v.slug FROM post_translations v WHERE v.post_id = p.id AND v.lang = 'vi') vi_slug,
       (SELECT group_concat(g.name, '|') FROM post_tags x JOIN tags g ON g.id = x.tag_id WHERE x.post_id = p.id) tags
     FROM posts p JOIN post_translations t ON t.post_id = p.id AND t.lang = ? LEFT JOIN users u ON u.id = p.author_id
     LEFT JOIN series s ON s.id = p.series_id AND s.status = 'published'
     WHERE p.type = 'post' AND p.status = 'published' AND p.published_at <= unixepoch() ORDER BY p.published_at DESC`, lang);
  return rows.map(({ body, vi_slug, category_id, campaign, discipline, tags, ...r }) => {
    const list = tags ? tags.split("|") : [];
    return { ...r, tags: list, minutes: readingMinutes(body), field: classify({ slug: vi_slug ?? r.slug, tags: list, category: category_id, campaign, discipline }) };
  });
}

/** Số báo cáo theo chuyên ngành; chuyên ngành chưa có bài thì không hiện */
export function fieldCounts(reports: Report[]) {
  return SPECIALTIES.map((s) => ({ slug: s.slug, count: reports.filter((r) => r.field === s.slug).length })).filter((s) => s.count > 0);
}

/** Tìm không cần dấu; mọi từ đều phải có */
export function searchReports(reports: Report[], q: string) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  return reports.filter((r) => { const hay = fold([r.title, r.excerpt, ...r.tags].join(" ")); return words.every((w) => hay.includes(w)); });
}
