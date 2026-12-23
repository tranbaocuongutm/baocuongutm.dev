// Đặc san (cụm đề tài) của chuyên trang Khoa học & Công nghệ Ứng dụng
import type { RouterContextProvider } from "react-router";
import { z } from "zod";
import { all, db, json, now, one, slugify, uid } from "./db.server";
import { DISCIPLINES } from "./fields";
import type { L10n, Lang } from "./i18n";
import { mediaUrl } from "./media.server";
import { checkPaper, type Issue, type PaperInfo } from "./paper";

type Ctx = Readonly<RouterContextProvider>;
type Row = { id: string; slug: string; issue: number; title: string; summary: string; questions: string; discipline: string; status: string; cover_media: string | null; cover_key: string | null; n: number; updated_at: number };
export type SeriesItem = { id: string; slug: string; issue: number; title: L10n; summary: L10n; questions: L10n; discipline: string; status: string; cover_media: string | null; cover: string | null; n: number; updated_at: number };

/** lang: chỉ đếm bài đã đăng ở ngôn ngữ đó. drafts: gồm đặc san nháp (khu quản trị). */
export async function listSeries(context: Ctx, o: { lang?: Lang; drafts?: boolean } = {}): Promise<SeriesItem[]> {
  const count = o.drafts ? "SELECT count(*) FROM posts p WHERE p.series_id = s.id"
    : "SELECT count(*) FROM posts p JOIN post_translations t ON t.post_id = p.id AND t.lang = ? WHERE p.series_id = s.id AND p.type = 'post' AND p.status = 'published' AND p.published_at <= unixepoch()";
  const rows = await all<Row>(db(context), `SELECT s.*, m.key cover_key, (${count}) n FROM series s LEFT JOIN media m ON m.id = s.cover_media ${o.drafts ? "" : "WHERE s.status = 'published'"} ORDER BY s.issue DESC, s.created_at DESC`, ...(o.drafts ? [] : [o.lang ?? "vi"]));
  return rows.map(({ cover_key, title, summary, questions, ...r }) => ({ ...r, title: json<L10n>(title, {}), summary: json<L10n>(summary, {}), questions: json<L10n>(questions, {}), cover: mediaUrl(cover_key) }));
}

const L = (max: number) => z.object({ vi: z.string().trim().max(max).optional(), en: z.string().trim().max(max).optional() });
export const SeriesInput = z.object({
  slug: z.string().max(100).optional(), issue: z.number().int().min(1).max(9999).optional(), title: L(200).refine((t) => !!(t.vi || t.en), "Cần tên đặc san"),
  summary: L(2000).default({}), questions: L(3000).default({}),
  discipline: z.string().refine((s) => DISCIPLINES.some((d) => d.slug === s), `discipline phải là một trong: ${DISCIPLINES.map((d) => d.slug).join(", ")}`),
  cover_media: z.string().nullish(), status: z.enum(["draft", "published"]).default("draft"),
});

/** Tạo mới, hoặc sửa nếu có id. Đường dẫn trùng → lỗi 409. */
export async function saveSeries(context: Ctx, v: z.infer<typeof SeriesInput>, id?: string) {
  const d = db(context), slug = slugify(v.slug || v.title.vi || v.title.en || "");
  if (await one(d, "SELECT 1 FROM series WHERE slug = ? AND id != ?", slug, id ?? "")) throw Response.json({ error: `Đường dẫn "${slug}" đã có đặc san khác dùng.` }, { status: 409 });
  const issue = v.issue ?? (id ? null : ((await one<{ n: number }>(d, "SELECT COALESCE(MAX(issue), 0) + 1 n FROM series"))?.n ?? 1)), sid = id ?? uid("sr_");
  const cols = [slug, JSON.stringify(v.title), JSON.stringify(v.summary), JSON.stringify(v.questions), v.discipline, v.cover_media || null, v.status] as const;
  await (id ? d.prepare("UPDATE series SET slug=?, title=?, summary=?, questions=?, discipline=?, cover_media=?, status=?, issue=COALESCE(?, issue), updated_at=? WHERE id=?").bind(...cols, issue, now(), id)
    : d.prepare("INSERT INTO series (slug, title, summary, questions, discipline, cover_media, status, issue, id) VALUES (?,?,?,?,?,?,?,?,?)").bind(...cols, issue, sid)).run();
  return sid;
}

export const PaperSchema = z.object({
  discipline: z.string().refine((s) => DISCIPLINES.some((d) => d.slug === s), "discipline không có trong danh sách chuyên ngành").optional(),
  kind: z.enum(["research", "review", "note", "tutorial"]).optional(), ai: z.string().trim().max(500).optional(),
  data_url: z.string().trim().max(500).optional(), code_url: z.string().trim().max(500).optional(), funding: z.string().trim().max(500).optional(), conflicts: z.string().trim().max(500).optional(),
});

/** Kiểm chuẩn mọi bản ngôn ngữ của một bài */
export const checkAll = (trs: { lang: Lang; title: string; excerpt?: string | null; body: string }[], info: PaperInfo): (Issue & { lang: Lang })[] =>
  trs.flatMap((t) => checkPaper(t, info, t.lang).map((i) => ({ ...i, lang: t.lang })));

/** Trước khi đăng/hẹn giờ ở mọi lối (hàng loạt, bot, app Telegram): bài đặc san nào còn lỗi thì trả câu báo, ổn thì null */
export async function notReady(context: Ctx, ids: string[]): Promise<string | null> {
  if (!ids.length) return null;
  const rows = await all<{ post_id: string; lang: Lang; title: string; excerpt: string | null; body: string; paper: string | null }>(db(context),
    `SELECT t.post_id, t.lang, t.title, t.excerpt, t.body, p.paper FROM posts p JOIN post_translations t ON t.post_id = p.id WHERE p.series_id IS NOT NULL AND p.id IN (${ids.map(() => "?").join(",")})`, ...ids);
  for (const r of rows) {
    const bad = checkAll([r], json<PaperInfo>(r.paper, {})).filter((i) => i.level === "error");
    if (bad.length) return `“${r.title}” chưa đạt chuẩn đặc san (${bad.length} lỗi): ${bad.slice(0, 2).map((b) => b.text).join("; ")}`;
  }
  return null;
}
