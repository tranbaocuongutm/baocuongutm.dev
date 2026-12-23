import { useState } from "react";
import { data, Form, Link, redirect, useLoaderData } from "react-router";
import type { Route } from "./+types/series-edit";
import { requirePerm } from "~/lib/auth.server";
import { all, audit, db, run } from "~/lib/db.server";
import { listSeries, saveSeries, SeriesInput } from "~/lib/science.server";
import { DISCIPLINES } from "~/lib/fields";
import { localePath, pick } from "~/lib/i18n";
import { pingLater } from "~/lib/indexnow.server";
import { PageHead, Status, useActionToast } from "~/components/admin/ui";
import { MediaPicker } from "~/components/admin/MediaPicker";
import { Icon } from "~/components/admin/icons";
import { Select } from "~/components/ui";

export async function loader({ params, context }: Route.LoaderArgs) {
  requirePerm(context, "posts.publish");
  if (params.id === "new") return { s: null, posts: [] };
  const s = (await listSeries(context, { drafts: true })).find((x) => x.id === params.id);
  if (!s) throw new Response("Not found", { status: 404 });
  return { s, posts: await all<{ id: string; title: string; status: string; series_no: number | null }>(db(context),
    "SELECT p.id, p.status, p.series_no, (SELECT title FROM post_translations t WHERE t.post_id = p.id ORDER BY lang = 'vi' DESC LIMIT 1) title FROM posts p WHERE p.series_id = ? ORDER BY COALESCE(p.series_no, 999), p.created_at", s.id) };
}
export async function action({ params, request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "posts.publish"), f = await request.formData(), g = (k: string) => String(f.get(k) ?? "").trim(), id = params.id === "new" ? undefined : params.id;
  if (g("intent") === "delete" && id) {
    await run(db(context), "DELETE FROM series WHERE id = ?", id); // bài vẫn còn, chỉ bỏ gắn đặc san
    await audit(context, request, u.id, "series.delete", "series", id);
    throw redirect("/admin/series");
  }
  const v = SeriesInput.safeParse({ slug: g("slug") || undefined, issue: Number(g("issue")) || undefined, title: { vi: g("vi.title"), en: g("en.title") }, summary: { vi: g("vi.summary"), en: g("en.summary") }, questions: { vi: g("vi.questions"), en: g("en.questions") }, discipline: g("discipline"), cover_media: g("cover_media") || null, status: g("status") });
  if (!v.success) return data({ error: v.error.issues[0].message }, { status: 400 });
  let sid: string;
  try { sid = await saveSeries(context, v.data, id); } catch (e) { if (e instanceof Response) return data({ error: ((await e.json()) as { error: string }).error }, { status: e.status }); throw e; }
  await audit(context, request, u.id, id ? "series.update" : "series.create", "series", sid);
  if (v.data.status === "published") pingLater(context, ["/khoa-hoc", localePath("en", "/khoa-hoc")]);
  if (!id) throw redirect(`/admin/series/${sid}`);
  return { ok: true, message: "Đã lưu đặc san" };
}
export const meta = () => [{ title: "Sửa đặc san — CMS" }];

export default function SeriesEdit() {
  const { s, posts } = useLoaderData<typeof loader>();
  useActionToast();
  const [cover, setCover] = useState(s?.cover_media ? { id: s.cover_media, url: s.cover } : null), [picking, setPicking] = useState(false);
  return (
    <Form method="post" className="mx-auto grid max-w-3xl gap-3 sm:gap-4" key={s?.id ?? "new"}>
      <PageHead title={s ? pick(s.title, "vi") : "Đặc san mới"}>
        {s?.status === "published" && <a className="btn min-h-11" href={`/khoa-hoc/${s.slug}`} target="_blank" rel="noreferrer"><Icon name="external" size={15} /> Xem</a>}
        <button className="btn btn-primary min-h-11" name="intent" value="save">Lưu</button>
      </PageHead>
      {(["vi", "en"] as const).map((l) => (
        <div key={l} className="card grid gap-3 p-3 sm:p-4">
          <b>{l === "vi" ? "Tiếng Việt" : "English"}</b>
          <label className="field">Tên đặc san<input className="input" name={`${l}.title`} maxLength={200} required={l === "vi"} defaultValue={s?.title[l] ?? ""} /></label>
          <label className="field">Giới thiệu đề tài<textarea className="input" name={`${l}.summary`} maxLength={2000} defaultValue={s?.summary[l] ?? ""} /></label>
          <label className="field">Câu hỏi nghiên cứu (mỗi dòng một câu)<textarea className="input" name={`${l}.questions`} maxLength={3000} defaultValue={s?.questions[l] ?? ""} /></label>
        </div>
      ))}
      <div className="card grid gap-3 p-3 sm:grid-cols-2 sm:p-4">
        <div className="field">Chuyên ngành<Select label="Chuyên ngành" name="discipline" defaultValue={s?.discipline ?? DISCIPLINES[0].slug} options={DISCIPLINES.map((d) => ({ value: d.slug, label: pick(d.name, "vi") }))} /></div>
        <div className="field">Trạng thái<Select label="Trạng thái" name="status" defaultValue={s?.status ?? "draft"} options={[{ value: "draft", label: "Bản nháp" }, { value: "published", label: "Đăng" }]} /></div>
        <label className="field">Số đặc san<input className="input" name="issue" type="number" min={1} max={9999} placeholder="Tự đánh số" defaultValue={s?.issue ?? ""} /></label>
        <label className="field">Đường dẫn<input className="input" name="slug" maxLength={100} placeholder="Tự tạo từ tên" defaultValue={s?.slug ?? ""} /></label>
        <div className="field sm:col-span-2">Ảnh bìa (dọc 3:4, không bắt buộc)
          <input type="hidden" name="cover_media" value={cover?.id ?? ""} />
          <div className="flex items-center gap-3">
            {cover?.url && <img src={cover.url} alt="Ảnh bìa" className="aspect-[3/4] w-20 rounded-lg object-cover" />}
            <button type="button" className="btn min-h-11" onClick={() => setPicking(true)}>{cover ? "Đổi ảnh" : "Chọn ảnh"}</button>
            {cover && <button type="button" className="btn btn-ghost min-h-11" onClick={() => setCover(null)}>Bỏ ảnh</button>}
          </div>
        </div>
      </div>
      {s && <div className="card overflow-hidden">
        {posts.map((p) => <Link key={p.id} to={`/admin/posts/${p.id}`} className="flex min-h-12 items-center gap-3 border-t border-line px-3 py-2.5 first:border-t-0 hover:bg-fill/50 sm:px-4"><span className="w-6 text-muted tabular-nums">{p.series_no ?? "–"}</span><span className="min-w-0 flex-1 truncate">{p.title}</span><Status s={p.status} /></Link>)}
        {!posts.length && <p className="p-5 text-center text-muted">Chưa có bài. Mở một bài viết và chọn đặc san này ở mục Đặc san.</p>}
      </div>}
      {s && <button className="btn btn-danger min-h-11 justify-self-start" name="intent" value="delete" onClick={(e) => { if (!confirm("Xoá đặc san này? Các bài vẫn còn, chỉ không thuộc đặc san nữa.")) e.preventDefault(); }}>Xoá đặc san</button>}
      <Link to="/admin/series" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted"><Icon name="back" size={15} /> Về danh sách</Link>
      {picking && <MediaPicker onClose={() => setPicking(false)} onPick={(m) => { setCover({ id: m.id, url: m.url }); setPicking(false); }} />}
    </Form>
  );
}
