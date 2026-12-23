import { DISCIPLINES } from "~/lib/fields";
import { fmtDay, parseVN } from "~/lib/time";
import { cfContext } from "~/lib/context";
import { fillAuthorNotes } from "~/lib/ai.server";
import { DateTimeInput } from "~/components/ui";
import { slugify as slugText } from "~/lib/slug";
import { Form, Link, redirect, useLoaderData, useNavigation, data, useBeforeUnload } from "react-router";
import { useState } from "react";
import { z } from "zod";
import type { Route } from "./+types/post-edit";
import { requirePerm, requireUser } from "~/lib/auth.server";
import { all, audit, db, json, now, one, run, slugify, uid } from "~/lib/db.server";
import { can } from "~/lib/perms";
import { LANGS, LANG_NAMES, localePath, type Lang } from "~/lib/i18n";
import { checkAll, listSeries } from "~/lib/science.server";
import type { PaperInfo } from "~/lib/paper";
import { PaperPreview } from "~/components/admin/PaperPreview";
import { mediaUrl } from "~/lib/media.server";
import { PageHead, Status, fmtDate, useActionToast } from "~/components/admin/ui";
import { AiPanel, useAi } from "~/components/admin/AiPanel";
import { MediaPicker } from "~/components/admin/MediaPicker";
import { actions, useAppDispatch, useAppSelector } from "~/store";
import type { PostRow, PostTr } from "~/lib/posts.server";
import { Select } from "~/components/ui";
import { Icon } from "~/components/admin/icons";
import { pingLater } from "~/lib/indexnow.server";
import { SeoCheck } from "~/components/admin/SeoCheck";

type Tr = Pick<PostTr, "title" | "slug" | "excerpt" | "body" | "seo_title" | "seo_desc" | "author_note" | "author_note_by">;
const EMPTY: Tr = { title: "", slug: "", excerpt: "", body: "", seo_title: "", seo_desc: "", author_note: "", author_note_by: null };

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const u = requirePerm(context, "posts.read");
  const d = db(context);
  const categories = await all<{ id: string; name: string }>(d, "SELECT id, name FROM categories ORDER BY slug");
  const cats = categories.map((c) => ({ id: c.id, name: json<Record<string, string>>(c.name, {}).vi ?? c.id }));
  const series = (await listSeries(context, { drafts: true })).map((s) => ({ value: s.id, label: `Số ${s.issue}: ${s.title.vi ?? s.title.en}` }));
  if (params.id === "new") {
    if (!can(u.role, "posts.write") && !can(u.role, "posts.write_own")) throw new Response("Forbidden", { status: 403 });
    const type = new URL(request.url).searchParams.get("type") === "page" ? "page" : "post";
    return { post: null, series, paper: {} as PaperInfo, issues: [] as { level: string; text: string; lang: Lang }[], type, trs: {} as Record<string, Tr>, tags: "", cats, cover: null as { id: string; url: string | null } | null, revisions: [] as { id: number; lang: string; title: string; at: number; user: string | null }[], canPublish: can(u.role, "posts.publish") };
  }
  const post = await one<PostRow>(d, "SELECT * FROM posts WHERE id = ?", params.id);
  if (!post) throw new Response("Not found", { status: 404 });
  const trs = Object.fromEntries((await all<PostTr>(d, "SELECT * FROM post_translations WHERE post_id = ?", post.id)).map((t) => [t.lang, t]));
  const tags = (await all<{ name: string }>(d, "SELECT g.name FROM post_tags pt JOIN tags g ON g.id = pt.tag_id WHERE pt.post_id = ?", post.id)).map((t) => t.name).join(", ");
  const coverRow = post.cover_media ? await one<{ id: string; key: string }>(d, "SELECT id, key FROM media WHERE id = ?", post.cover_media) : null;
  const revisions = await all<{ id: number; lang: string; title: string; at: number; user: string | null }>(d,
    "SELECT r.id, r.lang, r.title, r.at, u.name user FROM post_revisions r LEFT JOIN users u ON u.id = r.user_id WHERE post_id = ? ORDER BY r.at DESC LIMIT 15", post.id);
  const paper = json<PaperInfo>(post.paper ?? null, {});
  const issues = post.series_id ? checkAll(Object.values(trs).map((t) => ({ lang: t.lang as Lang, title: t.title, excerpt: t.excerpt, body: t.body })), paper) : [];
  return { post, series, paper, issues, type: post.type, trs, tags, cats, cover: coverRow ? { id: coverRow.id, url: mediaUrl(coverRow.key) } : null, revisions, canPublish: can(u.role, "posts.publish") };
}

const TrSchema = z.object({
  title: z.string().trim().max(200), slug: z.string().trim().max(100), excerpt: z.string().trim().max(500),
  body: z.string().max(200_000), seo_title: z.string().trim().max(120), seo_desc: z.string().trim().max(300),
  author_note: z.string().trim().max(2000), author_note_by: z.enum(["author", "ai", ""]),
});

export async function action({ params, request, context }: Route.ActionArgs) {
  const u = requireUser(context);
  const d = db(context);
  const f = await request.formData();
  const intent = String(f.get("intent"));
  const existing = params.id === "new" ? null : await one<PostRow>(d, "SELECT * FROM posts WHERE id = ?", params.id);
  if (params.id !== "new" && !existing) throw new Response("Not found", { status: 404 });

  const mayEdit = can(u.role, "posts.write") || (can(u.role, "posts.write_own") && (!existing || existing.author_id === u.id));
  if (!mayEdit) return data({ error: "Bạn không có quyền sửa bài này." }, { status: 403 });

  if (intent === "delete") {
    if (!can(u.role, "posts.delete") || !existing) return data({ error: "Không có quyền xoá." }, { status: 403 });
    await run(d, "DELETE FROM posts WHERE id = ?", existing.id);
    await audit(context, request, u.id, "post.delete", "post", existing.id);
    throw redirect("/admin/posts");
  }

  // Trạng thái: tác giả không có quyền đăng chỉ được nháp/chờ duyệt
  let status = String(f.get("status") ?? "draft");
  if (!["draft", "review", "scheduled", "published", "archived"].includes(status)) status = "draft";
  if (!can(u.role, "posts.publish") && !["draft", "review"].includes(status)) status = existing && ["draft", "review"].includes(existing.status) ? "review" : existing?.status ?? "draft";
  const when = String(f.get("published_at") ?? "");
  const parsedWhen = parseVN(when);
  if (when && parsedWhen === null) return data({ error: "Thời điểm đăng phải theo dạng dd/mm/yyyy hh:mm." }, { status: 400 });
  let publishedAt = parsedWhen ?? existing?.published_at ?? null;
  if (status === "published" && (!publishedAt || publishedAt > now())) publishedAt = publishedAt && publishedAt > now() ? publishedAt : now();
  if (status === "scheduled" && (!publishedAt || publishedAt <= now())) return data({ error: "Hẹn giờ cần thời điểm trong tương lai." }, { status: 400 });
  if (status === "published" && publishedAt! > now()) status = "scheduled";

  const id = existing?.id ?? uid("p_");
  const type = existing?.type ?? (String(f.get("type")) === "page" ? "page" : "post");
  const cover = String(f.get("cover_media") ?? "") || null;
  const category = String(f.get("category_id") ?? "") || null;
  const cg = String(f.get("campaign") ?? "");
  const campaign = cg === "owner" || cg === "gamer" ? cg : null;

  const trs: { lang: Lang; tr: z.infer<typeof TrSchema> }[] = [];
  for (const lang of LANGS) {
    const parsed = TrSchema.safeParse(Object.fromEntries(["title", "slug", "excerpt", "body", "seo_title", "seo_desc", "author_note", "author_note_by"].map((k) => [k, String(f.get(`${lang}.${k}`) ?? "")])));
    if (!parsed.success) return data({ error: `Dữ liệu ${lang} không hợp lệ.` }, { status: 400 });
    if (parsed.data.title) trs.push({ lang, tr: { ...parsed.data, slug: slugify(parsed.data.slug || parsed.data.title) } });
  }
  if (!trs.length) return data({ error: "Cần ít nhất một tiêu đề." }, { status: 400 });
  for (const { lang, tr } of trs) {
    const clash = await one(d, "SELECT 1 FROM post_translations WHERE lang = ? AND slug = ? AND post_id != ?", lang, tr.slug, id);
    if (clash) return data({ error: `Slug "${tr.slug}" (${lang}) đã được dùng.` }, { status: 400 });
  }

  // Đặc san: chỉ đổi khi biểu mẫu có gửi trường này (app Telegram không gửi → giữ nguyên)
  const hasSci = f.has("series_id");
  const seriesId = hasSci ? String(f.get("series_id")) || null : existing?.series_id ?? null;
  const seriesNo = hasSci ? Number(f.get("series_no")) || null : existing?.series_no ?? null;
  const info: PaperInfo = hasSci ? Object.fromEntries(["discipline", "kind", "ai", "data_url", "code_url", "funding", "conflicts"].map((k) => [k, String(f.get(`paper.${k}`) ?? "").trim()]).filter(([, v]) => v)) : json(existing?.paper ?? null, {});
  if (seriesId && (status === "published" || status === "scheduled")) {
    const bad = checkAll(trs.map(({ lang, tr }) => ({ lang, ...tr })), info).filter((i) => i.level === "error");
    if (bad.length) return data({ error: `Chưa đạt chuẩn đặc san (${bad.length} lỗi): ${bad.slice(0, 3).map((b) => b.text).join("; ")}. Lưu nháp để xem đủ danh sách.` }, { status: 400 });
  }

  const old = Object.fromEntries((await all<PostTr>(d, "SELECT * FROM post_translations WHERE post_id = ?", id)).map((t) => [t.lang, t]));
  const stmts: D1PreparedStatement[] = [];
  stmts.push(existing
    ? d.prepare("UPDATE posts SET status=?, cover_media=?, category_id=?, campaign=?, published_at=?, updated_at=? WHERE id=?").bind(status, cover, category, campaign, publishedAt, now(), id)
    : d.prepare("INSERT INTO posts (id, type, status, author_id, cover_media, category_id, campaign, published_at) VALUES (?,?,?,?,?,?,?,?)").bind(id, type, status, u.id, cover, category, campaign, publishedAt));
  if (hasSci) stmts.push(d.prepare("UPDATE posts SET series_id=?, series_no=?, paper=? WHERE id=?").bind(seriesId, seriesNo, Object.keys(info).length ? JSON.stringify(info) : null, id));
  const keep = trs.map((t) => t.lang);
  stmts.push(d.prepare(`DELETE FROM post_translations WHERE post_id = ? AND lang NOT IN (${keep.map(() => "?").join(",")})`).bind(id, ...keep));
  for (const { lang, tr } of trs) {
    const note = tr.author_note || null;
    const noteBy = note ? (tr.author_note_by === "ai" ? "ai" : "author") : null;
    const noteAt = note && note !== old[lang]?.author_note ? now() : old[lang]?.author_note_at ?? null;
    stmts.push(d.prepare(`INSERT INTO post_translations (post_id, lang, slug, title, excerpt, body, seo_title, seo_desc, author_note, author_note_by, author_note_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(post_id, lang) DO UPDATE SET slug=excluded.slug, title=excluded.title, excerpt=excluded.excerpt, body=excluded.body, seo_title=excluded.seo_title, seo_desc=excluded.seo_desc,
        author_note=excluded.author_note, author_note_by=excluded.author_note_by, author_note_at=excluded.author_note_at, updated_at=excluded.updated_at,
        translated_by = CASE WHEN post_translations.body = excluded.body AND post_translations.title = excluded.title THEN post_translations.translated_by ELSE NULL END`)
      .bind(id, lang, tr.slug, tr.title, tr.excerpt || null, tr.body, tr.seo_title || null, tr.seo_desc || null, note, noteBy, noteAt, now()));
    if (old[lang] && (old[lang].body !== tr.body || old[lang].title !== tr.title))
      stmts.push(d.prepare("INSERT INTO post_revisions (post_id, lang, title, body, user_id) VALUES (?,?,?,?,?)").bind(id, lang, old[lang].title, old[lang].body, u.id));
  }
  // tag
  const tagNames = [...new Set(String(f.get("tags") ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))].slice(0, 12);
  stmts.push(d.prepare("DELETE FROM post_tags WHERE post_id = ?").bind(id));
  for (const name of tagNames) {
    const slug = slugify(name);
    stmts.push(d.prepare("INSERT OR IGNORE INTO tags (id, slug, name) VALUES (?,?,?)").bind(uid("tg_"), slug, name));
    stmts.push(d.prepare("INSERT OR IGNORE INTO post_tags (post_id, tag_id) SELECT ?, id FROM tags WHERE slug = ?").bind(id, slug));
  }
  await d.batch(stmts);
  await audit(context, request, u.id, existing ? "post.update" : "post.create", "post", id, { status });
  // báo công cụ tìm kiếm (IndexNow) ngay khi bài công khai thay đổi
  // Bài đã đăng mà tác giả chưa viết lời bình → AI soạn ngầm (không chặn việc lưu)
  if (status === "published" && type === "post") context.get(cfContext).ctx.waitUntil(fillAuthorNotes(context, id, fmtDay(now())).catch(() => undefined));
  if (status === "published") pingLater(context, trs.map(({ lang, tr }) => localePath(lang, `/${type === "page" ? "p" : "blog"}/${tr.slug}`)));
  if (!existing) throw redirect(`/admin/posts/${id}`);
  return { ok: true, message: status === "published" ? "Đã lưu & đăng" : status === "scheduled" ? "Đã hẹn giờ đăng" : "Đã lưu" };
}

export const meta = () => [{ title: "Soạn bài — CMS" }];


export default function PostEdit() {
  const { post, series, paper, issues, type, trs: initial, tags, cats, cover: initialCover, revisions, canPublish } = useLoaderData<typeof loader>();
  useActionToast();
  const nav = useNavigation();
  const dispatch = useAppDispatch();
  const activeLang = useAppSelector((s) => s.editor.activeLang) as Lang;
  const aiOpen = useAppSelector((s) => s.editor.aiOpen);
  const preview = useAppSelector((s) => s.editor.preview);
  const dirty = useAppSelector((s) => s.editor.dirty);
  const [trs, setTrs] = useState<Record<string, Tr>>(() => Object.fromEntries(LANGS.map((l) => [l, { ...EMPTY, ...(initial[l] ?? {}) }])));
  const [cover, setCover] = useState(initialCover);
  const [picking, setPicking] = useState(false);
  const [seriesId, setSeriesId] = useState(post?.series_id ?? "");
  const cur = trs[activeLang];
  const [tagText, setTagText] = useState(tags);
  const set = (lang: Lang, patch: Partial<Tr>) => { setTrs((s) => ({ ...s, [lang]: { ...s[lang], ...patch } })); dispatch(actions.setDirty(true)); };
  useBeforeUnload((e) => { if (dirty) e.preventDefault(); });

  const live = post && post.status === "published" && cur.slug ? localePath(activeLang, `/${type === "page" ? "p" : "blog"}/${cur.slug}`) : null;

  return (
    <Form method="post" onSubmit={() => dispatch(actions.setDirty(false))}>
      <input type="hidden" name="type" value={type} />
      <PageHead title={post ? (cur.title || "Sửa bài") : type === "page" ? "Trang mới" : "Bài viết mới"}>
        <button type="button" className="btn min-h-11" onClick={() => dispatch(actions.togglePreview())}>{preview ? "Quay lại soạn" : "Xem trước"}</button>
        <button type="button" className="btn min-h-11" onClick={() => dispatch(actions.toggleAi())}><Icon name="ai" size={15} /> Nhờ AI</button>
        <button className="btn btn-primary min-h-11" name="intent" value="save" disabled={nav.state !== "idle"}>{nav.state !== "idle" ? "Đang lưu…" : "Lưu"}</button>
      </PageHead>

      <div className="mx-auto grid max-w-3xl gap-3 sm:gap-4 min-w-0">
          <div className="flex flex-wrap gap-1">
            {LANGS.map((l) => (
              <button key={l} type="button" onClick={() => dispatch(actions.setActiveLang(l))}
                className={`btn min-h-11 ${activeLang === l ? "!bg-ink !text-bg" : ""}`}>{LANG_NAMES[l]}{trs[l].title ? "" : " (chưa viết)"}</button>
            ))}
          </div>
          {LANGS.map((l) => (
            <div key={l} className={l === activeLang ? "grid gap-4" : "hidden"}>
              <input className="input !text-2xl !font-semibold" name={`${l}.title`} aria-label="Tiêu đề bài" placeholder="Tiêu đề bài viết" value={trs[l].title} onChange={(e) => set(l, { title: e.target.value })} />
              <div className={preview && l === activeLang ? "hidden" : "field"}>
                <span>Nội dung bài</span>
                <textarea className="input text-[16px] !min-h-[55dvh]" name={`${l}.body`} value={trs[l].body} onChange={(e) => set(l, { body: e.target.value })} />
              </div>
              {preview && l === activeLang && <PaperPreview body={cur.body} lang={l} className="card p-4 sm:p-6" />}
            </div>
          ))}

          <div className="card p-3 sm:p-4 grid gap-2">
            <span className="font-bold text-sm">Ảnh bìa</span>
            <input type="hidden" name="cover_media" value={cover?.id ?? ""} />
            {cover?.url ? <img src={cover.url} alt="Ảnh bìa" className="rounded-xl aspect-video object-cover" /> : <div className="rounded-xl aspect-video bg-bg grid place-items-center text-muted text-sm font-bold">Chưa có ảnh</div>}
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn min-h-11" onClick={() => setPicking(true)}>{cover ? "Đổi ảnh" : "Chọn ảnh"}</button>
              {cover && <button type="button" className="btn btn-ghost min-h-11" onClick={() => { setCover(null); dispatch(actions.setDirty(true)); }}>Bỏ ảnh</button>}
            </div>
          </div>

          <div className="card p-3 sm:p-4 grid gap-3">
            {type === "post" && (
              <>
                <div className="field">Chuyên mục
                  <Select label="Chuyên mục" name="category_id" defaultValue={post?.category_id ?? ""} options={[{ value: "", label: "— Không chọn —" }, ...cats.map((c) => ({ value: c.id, label: c.name }))]} />
                </div>
                <div className="field">Chiến dịch
                  <Select label="Chiến dịch" name="campaign" defaultValue={post?.campaign ?? ""} options={[{ value: "", label: "— Chưa gắn —" }, { value: "owner", label: "Chủ quán" }, { value: "gamer", label: "Cộng đồng game" }]} />
                </div>
              </>
            )}
            {type === "post" && (
              <>
                <div className="field">Đặc san khoa học
                  <Select label="Đặc san khoa học" name="series_id" value={seriesId} onChange={setSeriesId} options={[{ value: "", label: "— Không thuộc đặc san —" }, ...series]} />
                </div>
                {seriesId ? (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="field">Loại bài<Select label="Loại bài" name="paper.kind" defaultValue={paper.kind ?? "note"} options={[{ value: "note", label: "Ghi chú kỹ thuật" }, { value: "research", label: "Nghiên cứu" }, { value: "review", label: "Tổng quan tài liệu" }, { value: "tutorial", label: "Hướng dẫn thực nghiệm" }]} /></div>
                      <label className="field">Bài số<input className="input" type="number" min={1} max={999} name="series_no" defaultValue={post?.series_no ?? ""} /></label>
                    </div>
                    <label className="field">Khai báo dùng AI<input className="input" name="paper.ai" placeholder="Ví dụ: Không dùng AI, hoặc AI viết nháp, tác giả kiểm lại" defaultValue={paper.ai ?? ""} /></label>
                    <label className="field">Link số liệu <span className="font-normal text-muted">(không bắt buộc)</span><input className="input" type="url" name="paper.data_url" defaultValue={paper.data_url ?? ""} /></label>
                    <label className="field">Link mã nguồn <span className="font-normal text-muted">(không bắt buộc)</span><input className="input" type="url" name="paper.code_url" defaultValue={paper.code_url ?? ""} /></label>
                    <input type="hidden" name="paper.funding" value={paper.funding ?? ""} /><input type="hidden" name="paper.conflicts" value={paper.conflicts ?? ""} />
                    {issues.length > 0 && <div className="rounded-xl bg-fill p-3 text-sm"><b>Kiểm chuẩn bài khoa học (theo bản đã lưu)</b><ul className="mt-1.5 grid list-disc gap-1 pl-5">{issues.map((x, i) => <li key={i} className={x.level === "error" ? "text-danger" : "text-muted"}>{x.lang.toUpperCase()}: {x.text}</li>)}</ul></div>}
                  </>
                ) : (
                  <>
                    <div className="field">Chuyên ngành khoa học
                      <Select label="Chuyên ngành khoa học" name="paper.discipline" defaultValue={paper.discipline ?? ""} options={[{ value: "", label: "— Không phải bài khoa học —" }, ...DISCIPLINES.map((x) => ({ value: x.slug, label: x.name.vi ?? x.slug }))]} />
                    </div>
                    {["kind", "ai", "data_url", "code_url", "funding", "conflicts"].map((k) => <input key={k} type="hidden" name={`paper.${k}`} value={paper[k as keyof PaperInfo] ?? ""} />)}
                  </>
                )}
              </>
            )}
            <div className="field">Trạng thái bài
              <Select label="Trạng thái bài" name="status" defaultValue={post?.status ?? "draft"} options={[
                { value: "draft", label: "Bản nháp" }, { value: "review", label: "Chờ duyệt" },
                ...(canPublish ? [{ value: "scheduled", label: "Hẹn giờ đăng" }, { value: "published", label: "Đăng" }, { value: "archived", label: "Cất đi" }] : []),
              ]} />
            </div>
            {canPublish && <label className="field">Giờ đăng (giờ Việt Nam) <span className="font-normal text-muted">(không bắt buộc)</span><DateTimeInput name="published_at" defaultValue={post?.published_at} /></label>}
            {post && <div className="flex flex-wrap items-center gap-2 text-sm"><Status s={post.status} />{live && <a className="btn btn-ghost min-h-11" href={live} target="_blank" rel="noreferrer"><Icon name="external" size={15} /> Xem bài trên web</a>}</div>}
          </div>

          {LANGS.map((l) => (
            <details key={l} open className={`card p-3 sm:p-4 ${l === activeLang ? "" : "hidden"}`}>
              <summary className="min-h-11 cursor-pointer font-bold leading-[2.75rem]">Hiển thị trên Google</summary>
              <div className="grid gap-3 mt-1">
                <label className="field">Tiêu đề trên Google <span className="font-normal text-muted">(không bắt buộc)</span>
                  <input className="input" name={`${l}.seo_title`} maxLength={120} placeholder="Ví dụ: Bảng giá thuê máy lạnh 2026" value={trs[l].seo_title ?? ""} onChange={(e) => set(l, { seo_title: e.target.value })} />
                </label>
                <label className="field">Mô tả trên Google <span className="font-normal text-muted">(không bắt buộc)</span>
                  <textarea className="input !min-h-16" name={`${l}.seo_desc`} maxLength={300} placeholder="Một hai câu nói bài này có gì" value={trs[l].seo_desc ?? ""} onChange={(e) => set(l, { seo_desc: e.target.value })} />
                </label>
                <label className="field">Đường dẫn bài
                  <input className="input text-sm" name={`${l}.slug`} placeholder={trs[l].title ? `Tự tạo: ${slugText(trs[l].title)}` : "Tự tạo từ tiêu đề"} value={trs[l].slug ?? ""} onChange={(e) => set(l, { slug: e.target.value })} />
                </label>
                <label className="field">Đoạn tóm tắt <span className="font-normal text-muted">(không bắt buộc)</span>
                  <textarea className="input !min-h-16" name={`${l}.excerpt`} placeholder="Một hai câu hiện dưới tiêu đề bài" value={trs[l].excerpt ?? ""} onChange={(e) => set(l, { excerpt: e.target.value })} />
                </label>
              </div>
            </details>
          ))}
          {type === "post" && <SeoCheck tr={cur} hasCover={!!cover} />}

          <details className="card p-3 sm:p-4">
            <summary className="min-h-11 cursor-pointer font-bold leading-[2.75rem]">Nâng cao</summary>
            <div className="grid gap-3 mt-1">
              {type === "post" && <label className="field">Thẻ gắn bài <span className="font-normal text-muted">(cách nhau bằng dấu phẩy)</span><input className="input" name="tags" placeholder="Ví dụ: máy lạnh, mẹo hay" value={tagText} onChange={(e) => { setTagText(e.target.value); dispatch(actions.setDirty(true)); }} /></label>}
              {type === "post" && LANGS.map((l) => <div key={l} className={l === activeLang ? "" : "hidden"}><AuthorNoteField lang={l} tr={trs[l]} onChange={(p) => set(l, p)} /></div>)}
              {!!revisions.length && (
                <details>
                  <summary className="min-h-11 cursor-pointer text-sm font-bold leading-[2.75rem]">Lịch sử sửa ({revisions.length})</summary>
                  <ul className="text-sm mt-1 grid gap-1">
                    {revisions.map((r) => <li key={r.id}><span className="uppercase font-bold">{r.lang}</span> · {fmtDate(r.at)} · {r.user ?? "?"}</li>)}
                  </ul>
                </details>
              )}
              {post && (
                <button className="btn btn-danger min-h-11 justify-self-start" name="intent" value="delete" onClick={(e) => { if (!confirm("Xoá hẳn bài này?")) e.preventDefault(); }}>Xoá bài</button>
              )}
            </div>
          </details>
          <Link to="/admin/posts" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted"><Icon name="back" size={15} /> Về danh sách</Link>

        <div className="order-first grid gap-3 sm:gap-4 content-start empty:hidden">
          {aiOpen && (
            <AiPanel ctx={{ lang: activeLang, title: cur.title, body: cur.body, postId: post?.id, slug: cur.slug ?? "", seoTitle: cur.seo_title ?? "", seoDesc: cur.seo_desc ?? "", excerpt: cur.excerpt ?? "", tags: tagText }} onApply={(a) => {
              if (a.seoFull) {
                const s = a.seoFull;
                let body = cur.body;
                // Thay alt của đúng ảnh AI đã xem, giữ nguyên đường dẫn và chú thích
                for (const x of s.alts) body = body.replace(new RegExp(`!\\[[^\\]]*\\]\\(${x.src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "g"), `![${x.alt}](${x.src}`);
                set(activeLang, { slug: s.slug, seo_title: s.seo_title, seo_desc: s.seo_desc, excerpt: s.excerpt || cur.excerpt, body, ...(cur.title ? {} : { title: s.title }) });
                if (s.tags.length && type === "post") setTagText(s.tags.join(", "));
                dispatch(actions.toast("ok", "Đã dùng gợi ý. Hãy đọc lại rồi bấm Lưu."));
              }
              if (a.body !== undefined) set(activeLang, { body: a.body });
              if (a.append) set(activeLang, { body: `${cur.body}\n\n${a.append}`.trim() });
              if (a.excerpt) set(activeLang, { excerpt: a.excerpt });
              if (a.seoTitle || a.seoDesc) set(activeLang, { seo_title: a.seoTitle ?? cur.seo_title, seo_desc: a.seoDesc ?? cur.seo_desc });
              if (a.translate) { const o = activeLang === "vi" ? "en" : "vi"; set(o, { title: a.translate.title, body: a.translate.body, slug: "" }); dispatch(actions.setActiveLang(o)); }
            }} />
          )}
        </div>
      </div>
      {picking && <MediaPicker onClose={() => setPicking(false)} onPick={(m) => { setCover({ id: m.id, url: m.url }); setPicking(false); dispatch(actions.setDirty(true)); }} />}
    </Form>
  );
}

/** Lời bình của tác giả: tự viết, hoặc để trống → AI soạn khi đăng; có thể nhờ AI viết nháp rồi sửa */
function AuthorNoteField({ lang, tr, onChange }: { lang: Lang; tr: Tr; onChange: (p: Partial<Tr>) => void }) {
  const ai = useAi();
  const write = async () => {
    const r = await ai.mutateAsync({ task: "author_note", input: { lang, title: tr.title, text: tr.body, existing: tr.author_note ?? "", today: fmtDay(Math.floor(Date.now() / 1000)) } });
    onChange({ author_note: r.text.trim(), author_note_by: "ai" });
  };
  return (
    <div className="card grid gap-2 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Cảm nhận của tác giả <span className="font-normal text-muted">(không bắt buộc)</span></span>
        {tr.author_note && <span className={`badge ${tr.author_note_by === "ai" ? "text-accent" : "text-success"}`}>{tr.author_note_by === "ai" ? "AI viết" : "Bạn viết"}</span>}
        <button type="button" className="btn min-h-11 sm:ml-auto" disabled={ai.isPending || tr.body.trim().length < 200} onClick={write}>
          <Icon name="ai" size={14} /> {ai.isPending ? "AI đang viết…" : tr.author_note ? "AI viết lại" : "AI viết giúp"}
        </button>
      </div>
      <textarea className="input !min-h-28" name={`${lang}.author_note`} maxLength={2000} value={tr.author_note ?? ""}
        placeholder="Vài dòng cảm nhận của bạn. Để trống thì AI viết khi đăng bài."
        onChange={(e) => onChange({ author_note: e.target.value, author_note_by: "author" })} />
      <input type="hidden" name={`${lang}.author_note_by`} value={tr.author_note ? tr.author_note_by ?? "author" : ""} />
      {ai.error && <p className="text-sm text-danger">{ai.error.message}</p>}
      <p className="text-xs text-muted">Phần do AI viết sẽ được ghi rõ trên bài.</p>
    </div>
  );
}
