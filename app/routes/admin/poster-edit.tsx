import { Form, Link, redirect, useLoaderData, data, useFetcher } from "react-router";
import { useMemo, useState } from "react";
import type { Route } from "./+types/poster-edit";
import { requirePerm } from "~/lib/auth.server";
import { audit, db, now, one, run, slugify, uid } from "~/lib/db.server";
import { getCollection } from "~/lib/posters.server";
import { LayersSchema, assetUrl, type PosterData } from "~/lib/poster";
import { Poster } from "~/components/site/Poster";
import { PageHead, Status, useActionToast } from "~/components/admin/ui";
import { MediaPicker } from "~/components/admin/MediaPicker";
import { LANGS, LANG_NAMES, type Lang } from "~/lib/i18n";
import { Select } from "~/components/ui";
import { Icon } from "~/components/admin/icons";

export async function loader({ params, context }: Route.LoaderArgs) {
  requirePerm(context, "posters.write");
  const c = await getCollection(context, { id: params.id }, true);
  if (!c) throw new Response("Not found", { status: 404 });
  return { collection: c.collection, posters: c.raw };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "posters.write");
  const d = db(context);
  const f = await request.formData();
  const intent = String(f.get("intent") ?? "poster");
  const cid = params.id;
  switch (intent) {
    case "collection": {
      const featured = f.get("is_featured") === "on";
      const slug = slugify(String(f.get("slug") || f.get("title.vi") || "poster"));
      if (await one(d, "SELECT 1 FROM poster_collections WHERE slug = ? AND id != ?", slug, cid)) return data({ error: "Slug đã tồn tại" }, { status: 400 });
      const l = (k: string) => JSON.stringify(Object.fromEntries(LANGS.map((g) => [g, String(f.get(`${k}.${g}`) ?? "").trim()])));
      const stmts = [];
      if (featured) stmts.push(d.prepare("UPDATE poster_collections SET is_featured = 0"));
      stmts.push(d.prepare("UPDATE poster_collections SET slug=?, title=?, link_url=?, link_label=?, status=?, is_featured=? WHERE id=?")
        .bind(slug, l("title"), String(f.get("link_url") ?? "").trim() || null, l("link_label"), f.get("status") === "published" ? "published" : "draft", featured ? 1 : 0, cid));
      await d.batch(stmts);
      break;
    }
    case "poster": {
      const id = String(f.get("id"));
      let layers: unknown;
      try { layers = JSON.parse(String(f.get("layers") ?? "[]")); } catch { return data({ error: "JSON lớp không hợp lệ" }, { status: 400 }); }
      const parsed = LayersSchema.safeParse(layers);
      if (!parsed.success) return data({ error: `Lớp sai cấu trúc: ${parsed.error.issues[0]?.path.join(".")} — ${parsed.error.issues[0]?.message}` }, { status: 400 });
      await run(d, "UPDATE posters SET bg_color=?, bg_media=?, href=?, layers=?, status=?, updated_at=? WHERE id=? AND collection_id=?",
        String(f.get("bg_color") ?? "") || null, String(f.get("bg_media") ?? "") || null, String(f.get("href") ?? "").trim() || null,
        JSON.stringify(parsed.data), f.get("status") === "draft" ? "draft" : "published", now(), id, cid);
      break;
    }
    case "add": {
      const max = await one<{ m: number }>(d, "SELECT COALESCE(MAX(sort), 0) m FROM posters WHERE collection_id = ?", cid);
      await run(d, "INSERT INTO posters (id, collection_id, sort, bg_color, layers) VALUES (?,?,?,?,?)", uid("ps_"), cid, (max?.m ?? 0) + 10, "#f6c445",
        JSON.stringify([{ type: "burst" }, { type: "bubble", size: "big", tail: "bl", text: { vi: "Chữ mới", en: "New text" }, style: { left: "6cqw", top: "8cqw" } }, { type: "num" }]));
      break;
    }
    case "move": {
      const id = String(f.get("id")); const dir = Number(f.get("dir"));
      const rows = (await d.prepare("SELECT id FROM posters WHERE collection_id = ? ORDER BY sort, id").bind(cid).all<{ id: string }>()).results;
      const i = rows.findIndex((r) => r.id === id); const j = i + dir;
      if (i < 0 || j < 0 || j >= rows.length) break;
      [rows[i], rows[j]] = [rows[j], rows[i]];
      await d.batch(rows.map((r, k) => d.prepare("UPDATE posters SET sort = ? WHERE id = ?").bind((k + 1) * 10, r.id)));
      break;
    }
    case "delete-poster":
      await run(d, "DELETE FROM posters WHERE id = ? AND collection_id = ?", String(f.get("id")), cid);
      break;
    case "delete":
      await run(d, "DELETE FROM poster_collections WHERE id = ?", cid);
      await audit(context, request, u.id, "posters.delete", "poster_collection", cid);
      throw redirect("/admin/posters");
  }
  await audit(context, request, u.id, `posters.${intent}`, "poster_collection", cid);
  return { ok: true };
}

export const meta = () => [{ title: "Sửa poster — CMS" }];

type Raw = { id: string; bg_color: string | null; bg_media: string | null; href: string | null; layers: string; status: string };

function PosterEditor({ p, index, total }: { p: Raw; index: number; total: number }) {
  const f = useFetcher<{ ok?: boolean; error?: string }>();
  const [layers, setLayers] = useState(() => JSON.stringify(JSON.parse(p.layers), null, 2));
  const [bg, setBg] = useState({ color: p.bg_color ?? "", media: p.bg_media ?? "" });
  const [href, setHref] = useState(p.href ?? "");
  const [lang, setLang] = useState<Lang>("vi");
  const [pick, setPick] = useState(false);
  const preview: PosterData | null = useMemo(() => {
    try {
      const parsed = LayersSchema.safeParse(JSON.parse(layers));
      return parsed.success ? { id: p.id, bg_color: bg.color || null, bg_url: bg.media ? assetUrl(bg.media) : null, href: null, layers: parsed.data } : null;
    } catch { return null; }
  }, [layers, bg, p.id]);
  return (
    <div className="card p-3 sm:p-4 grid gap-3 sm:gap-4 lg:grid-cols-[auto_1fr]">
      <div className="grid gap-2 justify-items-center">
        {preview ? <Poster poster={preview} lang={lang} index={index} total={total} mini /> : <div className="poster mini grid place-items-center !bg-red-100 text-danger font-bold p-3 sm:p-4 text-center">Nội dung chi tiết đang sai, chưa xem trước được</div>}
        <div className="flex gap-1">{LANGS.map((l) => <button key={l} type="button" onClick={() => setLang(l)} className={`btn min-h-11 ${l === lang ? "!bg-ink !text-bg" : ""}`}>{LANG_NAMES[l]}</button>)}</div>
      </div>
      <f.Form method="post" className="grid min-w-0 gap-3 content-start">
        <input type="hidden" name="id" value={p.id} />
        <div className="flex items-center gap-2"><span className="mr-auto text-lg font-semibold">Poster số {index + 1}</span><Status s={p.status === "draft" ? "draft" : "published"} label={p.status === "draft" ? "Đang ẩn" : "Đang hiện"} /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="field">Màu nền<input className="input" name="bg_color" value={bg.color} onChange={(e) => setBg({ ...bg, color: e.target.value })} placeholder="Ví dụ: #f6c445" /></label>
          <div className="field">Hiện hay ẩn<Select label="Hiện hay ẩn" name="status" defaultValue={p.status} options={[{ value: "published", label: "Hiện" }, { value: "draft", label: "Ẩn" }]} /></div>
          <label className="field sm:col-span-2">Bấm vào poster thì mở <span className="font-normal text-muted">(không bắt buộc)</span><input className="input" name="href" value={href} onChange={(e) => setHref(e.target.value)} placeholder="Ví dụ: https://zalo.me/..." inputMode="url" /></label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn min-h-11" onClick={() => setPick(true)}>{bg.media ? "Đổi ảnh nền" : "Chọn ảnh nền"}</button>
          {bg.media && <button type="button" className="btn btn-ghost min-h-11" onClick={() => setBg({ ...bg, media: "" })}>Bỏ ảnh nền</button>}
          <input type="hidden" name="bg_media" value={bg.media} />
        </div>
        <details className="rounded-xl border border-line p-3">
          <summary className="min-h-11 cursor-pointer text-sm font-bold leading-[2.75rem]">Nâng cao: sửa chi tiết chữ và hình trên poster</summary>
          <label className="field mt-1">Nội dung chi tiết <span className="font-normal text-muted">(chỉ sửa khi bạn đã quen)</span>
            <textarea className="input font-mono text-xs !min-h-72" name="layers" value={layers} onChange={(e) => setLayers(e.target.value)} spellCheck={false} />
          </label>
        </details>
        {f.data?.error && <p className="text-danger font-bold text-sm">{f.data.error}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary min-h-11" name="intent" value="poster" disabled={!preview || f.state !== "idle"}>{f.state !== "idle" ? "Đang lưu…" : f.data?.ok ? <><Icon name="check" size={15} /> Đã lưu</> : "Lưu poster"}</button>
          <input type="hidden" name="dir" defaultValue="0" />
          <details className="relative">
            <summary className="btn min-h-11 cursor-pointer list-none" aria-label="Thêm thao tác" title="Thêm thao tác">Thêm…</summary>
            <div className="absolute left-0 z-10 mt-1 grid min-w-48 gap-1 rounded-xl border border-line bg-paper p-1 shadow-xl">
              <button className="btn btn-ghost min-h-11 justify-start" name="intent" value="move" disabled={index === 0} onClick={(e) => { (e.currentTarget.form!.elements.namedItem("dir") as HTMLInputElement).value = "-1"; }}><Icon name="up" size={15} /> Đưa lên trước</button>
              <button className="btn btn-ghost min-h-11 justify-start" name="intent" value="move" disabled={index === total - 1} onClick={(e) => { (e.currentTarget.form!.elements.namedItem("dir") as HTMLInputElement).value = "1"; }}><Icon name="down" size={15} /> Đưa xuống sau</button>
              <button className="btn btn-ghost btn-danger min-h-11 justify-start" name="intent" value="delete-poster" onClick={(e) => { if (!confirm("Xoá poster này?")) e.preventDefault(); }}><Icon name="trash" size={15} /> Xoá poster</button>
            </div>
          </details>
        </div>
      </f.Form>
      {pick && <MediaPicker onClose={() => setPick(false)} onPick={(m) => { setBg({ ...bg, media: m.key }); setPick(false); }} />}
    </div>
  );
}

export default function PosterEdit() {
  const { collection: c, posters } = useLoaderData<typeof loader>();
  useActionToast();
  return (
    <>
      <PageHead title={c.title.vi || c.slug}>
        {c.status === "published" && <a className="btn btn-ghost min-h-11" href={`/posters/${c.slug}`} target="_blank" rel="noreferrer"><Icon name="external" size={15} /> Xem trên web</a>}
        <Form method="post"><button className="btn btn-danger min-h-11" name="intent" value="delete" onClick={(e) => { if (!confirm("Xoá cả bộ poster?")) e.preventDefault(); }}>Xoá bộ</button></Form>
      </PageHead>
      <Form method="post" className="card p-3 sm:p-4 grid gap-3 sm:grid-cols-2 mb-4 sm:mb-6">
        <input type="hidden" name="intent" value="collection" />
        {LANGS.map((l) => <label key={l} className="field">Tên bộ ({LANG_NAMES[l]})<input className="input" name={`title.${l}`} defaultValue={c.title[l] ?? ""} /></label>)}
        <div className="field">Trạng thái
          <Select label="Trạng thái" name="status" defaultValue={c.status} options={[{ value: "published", label: "Công khai" }, { value: "draft", label: "Bản nháp" }]} />
        </div>
        <label className="flex min-h-11 items-center gap-3 font-bold"><input type="checkbox" className="size-5" name="is_featured" defaultChecked={!!c.is_featured} /> Hiện ở trang chủ</label>
        <details className="sm:col-span-2">
          <summary className="min-h-11 cursor-pointer text-sm font-bold leading-[2.75rem]">Nâng cao</summary>
          <div className="mt-1 grid gap-3 sm:grid-cols-2">
            <label className="field">Đường dẫn bộ<input className="input" name="slug" defaultValue={c.slug} /></label>
            <label className="field">Nút bấm mở đường dẫn <span className="font-normal text-muted">(không bắt buộc)</span><input className="input" name="link_url" defaultValue={c.link_url ?? ""} placeholder="Ví dụ: /bang-gia" inputMode="url" /></label>
            {LANGS.map((l) => <label key={l} className="field">Chữ trên nút ({LANG_NAMES[l]})<input className="input" name={`link_label.${l}`} defaultValue={c.link_label[l] ?? ""} placeholder="Ví dụ: Xem ngay" /></label>)}
          </div>
        </details>
        <button className="btn btn-primary min-h-11 sm:col-span-2 sm:justify-self-end">Lưu thông tin bộ</button>
      </Form>
      <div className="grid gap-3.5 sm:gap-5">
        {posters.map((p, i) => <PosterEditor key={p.id + p.layers + p.status} p={p} index={i} total={posters.length} />)}
      </div>
      <Form method="post" className="mt-3.5 sm:mt-5 flex flex-wrap gap-3"><button className="btn min-h-11" name="intent" value="add"><Icon name="plus" size={16} /> Thêm poster</button><Link to="/admin/posters" className="btn btn-ghost min-h-11"><Icon name="back" size={15} /> Về danh sách bộ</Link></Form>
    </>
  );
}
