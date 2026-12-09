import { fmtClock } from "~/lib/time";
import { pageSlug } from "~/lib/slug";
import { Link, useFetcher, useLoaderData, data, useBeforeUnload, type ShouldRevalidateFunctionArgs } from "react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import type { Route } from "./+types/page-edit";
import { requirePerm } from "~/lib/auth.server";
import { all, audit, db, json, now, one, run, uid } from "~/lib/db.server";
import { can } from "~/lib/perms";
import { allPages, buildPaths, homePageId, EMPTY_CONTENT, type PageContent } from "~/lib/pages.server";
import { LANGS, localePath } from "~/lib/i18n";
import { enabledExtensions } from "~/lib/site.server";
import { BLOCKS, BLOCK_MAP, COMMON_FIELDS, defaultData, validateBlocks, type Block } from "~/blocks/defs";
import { EXT_MAP } from "~/extensions/registry";
import { FieldRow } from "~/components/admin/Fields";
import { Icon } from "~/components/admin/icons";
import { fmtDate } from "~/components/admin/ui";
import { actions, pe, useAppDispatch, useAppSelector } from "~/store";
import type { EditorDoc } from "~/store/pageEditor";
import { Select, Sheet } from "~/components/ui";
import { Ellipsis } from "lucide-react";
import { pingLater } from "~/lib/indexnow.server";

// ───────── Máy chủ ─────────
export async function loader({ params, context }: Route.LoaderArgs) {
  const u = requirePerm(context, "pages.write");
  const d = db(context);
  const page = await one<{ id: string; parent_id: string | null; slug: string; status: string; show_in_nav: number; rev: number; draft: string; published_version: number | null; updated_at: number }>(d, "SELECT * FROM pages WHERE id = ?", params.id);
  if (!page) throw new Response("Không thấy trang", { status: 404 });
  const [pages, home, enabled, versions, lib, cols] = await Promise.all([
    allPages(context), homePageId(context), enabledExtensions(context),
    all<{ version: number; note: string | null; created_at: number; user: string | null }>(d, "SELECT v.version, v.note, v.created_at, u.name user FROM page_versions v LEFT JOIN users u ON u.id = v.created_by WHERE page_id = ? ORDER BY version DESC LIMIT 50", page.id),
    all<{ id: string; name: string; type: string; version: number; data: string }>(d, "SELECT id, name, type, version, data FROM library_blocks ORDER BY name"),
    all<{ slug: string; title: string }>(d, "SELECT slug, title FROM poster_collections ORDER BY created_at DESC"),
  ]);
  const paths = buildPaths(pages, home);
  // không cho chọn chính nó / con cháu làm cha
  const desc = new Set([page.id]);
  let grew = true;
  while (grew) { grew = false; for (const p of pages) if (p.parent_id && desc.has(p.parent_id) && !desc.has(p.id)) { desc.add(p.id); grew = true; } }
  return {
    page: { ...page, show_in_nav: !!page.show_in_nav, content: json<PageContent>(page.draft, EMPTY_CONTENT) },
    isHome: page.id === home, path: paths.get(page.id)!,
    parents: pages.filter((p) => !desc.has(p.id)).map((p) => ({ id: p.id, label: `${paths.get(p.id)} — ${json<PageContent>(p.draft, EMPTY_CONTENT).title.vi ?? ""}` })),
    enabled: [...enabled], versions, canPublish: can(u.role, "pages.publish"),
    library: lib.map((l) => ({ ...l, data: json<Record<string, unknown>>(l.data, {}) })),
    collections: cols.map((c) => ({ value: c.slug, label: json<Record<string, string>>(c.title, {}).vi ?? c.slug })),
  };
}

const SaveInput = z.object({
  intent: z.literal("save"), rev: z.number().int(),
  doc: z.object({ title: z.record(z.string(), z.string().max(200)), seo: z.object({ title: z.record(z.string(), z.string().max(120)), description: z.record(z.string(), z.string().max(300)) }), blocks: z.array(z.unknown()) }),
  meta: z.object({ slug: z.string().max(100), parent_id: z.string().nullable(), show_in_nav: z.boolean() }),
});

export async function action({ params, request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "pages.write");
  const d = db(context);
  const body = (await request.json().catch(() => null)) as { intent?: string } | null;
  const page = await one<{ id: string; rev: number; draft: string; status: string; parent_id: string | null }>(d, "SELECT id, rev, draft, status, parent_id FROM pages WHERE id = ?", params.id);
  if (!page || !body) return data({ ok: false, error: "Yêu cầu không hợp lệ", skip: true }, { status: 400 });

  switch (body.intent) {
    case "save": {
      const p = SaveInput.safeParse(body);
      if (!p.success) return data({ ok: false, error: "Dữ liệu không hợp lệ", skip: true }, { status: 400 });
      const { rev, doc, meta } = p.data;
      if (rev !== page.rev) return data({ ok: false, conflict: true, error: "Trang vừa được sửa ở nơi khác. Tải lại để lấy bản mới nhất.", rev: page.rev, skip: true }, { status: 409 });
      const v = validateBlocks(doc.blocks, await enabledExtensions(context));
      if (!v.ok) return data({ ok: false, error: v.error, skip: true }, { status: 400 });
      const slug = pageSlug(meta.slug || doc.title.vi || "trang");
      const home = await homePageId(context);
      if (meta.parent_id) {
        // chặn vòng lặp cha-con
        let cur: string | null = meta.parent_id;
        for (let i = 0; cur && i < 50; i++) {
          if (cur === page.id) return data({ ok: false, error: "Không thể chọn trang con làm trang cha", skip: true }, { status: 400 });
          cur = (await one<{ parent_id: string | null }>(d, "SELECT parent_id FROM pages WHERE id = ?", cur))?.parent_id ?? null;
        }
      }
      if (await one(d, "SELECT 1 FROM pages WHERE slug = ? AND parent_id IS ? AND id != ?", slug, meta.parent_id, page.id))
        return data({ ok: false, error: `Đường dẫn "${slug}" đã có trang khác cùng cấp`, skip: true }, { status: 400 });
      if (((["admin", "api", "media", "en", "vi", "contact", "set-mode", "rss.xml", "sitemap.xml", "llms.txt"].includes(slug) && !meta.parent_id) || ["blog", "posters", "p"].includes(slug)) && page.id !== home)
        return data({ ok: false, error: `"${slug}" là đường dẫn hệ thống, hãy đặt tên khác`, skip: true }, { status: 400 });
      const content: PageContent = { title: doc.title, seo: doc.seo, blocks: v.blocks };
      const res = await d.prepare("UPDATE pages SET draft = ?, slug = ?, parent_id = ?, show_in_nav = ?, rev = rev + 1, updated_at = ?, updated_by = ? WHERE id = ? AND rev = ?")
        .bind(JSON.stringify(content), slug, meta.parent_id, meta.show_in_nav ? 1 : 0, now(), u.id, page.id, rev).run();
      if (!res.meta.changes) return data({ ok: false, conflict: true, error: "Xung đột phiên bản, tải lại trang.", skip: true }, { status: 409 });
      return { ok: true, rev: rev + 1, at: now(), slug, skip: true };
    }
    case "publish": {
      if (!can(u.role, "pages.publish")) return data({ ok: false, error: "Bạn không có quyền xuất bản" }, { status: 403 });
      const { rev, note } = body as { rev?: number; note?: string };
      if (rev !== page.rev) return data({ ok: false, error: "Hãy đợi lưu xong rồi xuất bản" }, { status: 409 });
      const v = validateBlocks(json<PageContent>(page.draft, EMPTY_CONTENT).blocks, await enabledExtensions(context));
      if (!v.ok) return data({ ok: false, error: `Không xuất bản được: ${v.error}` }, { status: 400 });
      const max = await one<{ m: number }>(d, "SELECT COALESCE(MAX(version),0) m FROM page_versions WHERE page_id = ?", page.id);
      const version = (max?.m ?? 0) + 1;
      await d.batch([
        d.prepare("INSERT INTO page_versions (page_id, version, content, note, created_by) VALUES (?,?,?,?,?)").bind(page.id, version, page.draft, String(note ?? "").slice(0, 200) || null, u.id),
        d.prepare("UPDATE pages SET status = 'published', published_version = ?, published_at = ? WHERE id = ?").bind(version, now(), page.id),
      ]);
      await audit(context, request, u.id, "page.publish", "page", page.id, { version });
      { const [ps, home] = await Promise.all([allPages(context), homePageId(context)]); const p = buildPaths(ps, home).get(page.id) ?? "/"; pingLater(context, LANGS.map((l) => localePath(l, p))); }
      return { ok: true, message: `Đã xuất bản phiên bản ${version}`, version };
    }
    case "unpublish": {
      if (page.id === (await homePageId(context))) return data({ ok: false, error: "Không gỡ được trang chủ" }, { status: 400 });
      await run(d, "UPDATE pages SET status = 'draft' WHERE id = ?", page.id);
      await audit(context, request, u.id, "page.unpublish", "page", page.id);
      return { ok: true, message: "Đã gỡ khỏi trang công khai" };
    }
    case "rollback": {
      // Đưa trang công khai về một phiên bản cũ (không đụng bản nháp)
      if (!can(u.role, "pages.publish")) return data({ ok: false, error: "Bạn không có quyền xuất bản" }, { status: 403 });
      const version = Number((body as { version?: number }).version);
      if (!(await one(d, "SELECT 1 FROM page_versions WHERE page_id = ? AND version = ?", page.id, version))) return data({ ok: false, error: "Không có phiên bản này" }, { status: 404 });
      await run(d, "UPDATE pages SET status = 'published', published_version = ?, published_at = ? WHERE id = ?", version, now(), page.id);
      await audit(context, request, u.id, "page.rollback", "page", page.id, { version });
      return { ok: true, message: `Trang công khai đang dùng phiên bản ${version}` };
    }
    case "get-version": {
      const v = await one<{ content: string }>(d, "SELECT content FROM page_versions WHERE page_id = ? AND version = ?", page.id, Number((body as { version?: number }).version));
      return v ? { ok: true, content: json<PageContent>(v.content, EMPTY_CONTENT), skip: true } : data({ ok: false, error: "Không thấy", skip: true }, { status: 404 });
    }
    case "to-library": {
      const { name, block } = body as { name?: string; block?: Block };
      if (!block || block.type === "library") return data({ ok: false, error: "Khối không hợp lệ" }, { status: 400 });
      const v = validateBlocks([block], await enabledExtensions(context));
      if (!v.ok) return data({ ok: false, error: v.error }, { status: 400 });
      const id = uid("lb_");
      const saved = v.blocks[0];
      await d.batch([
        d.prepare("INSERT INTO library_blocks (id, name, type, data, updated_by) VALUES (?,?,?,?,?)").bind(id, String(name || BLOCK_MAP[saved.type]?.name).slice(0, 80), saved.type, JSON.stringify(saved.data), u.id),
        d.prepare("INSERT INTO library_block_versions (block_id, version, data, created_by) VALUES (?,1,?,?)").bind(id, JSON.stringify(saved.data), u.id),
      ]);
      await audit(context, request, u.id, "library.create", "library_block", id);
      return { ok: true, message: "Đã lưu vào thư viện khối", libraryId: id };
    }
  }
  return data({ ok: false, error: "Không rõ thao tác" }, { status: 400 });
}

/** Tự lưu không cần tải lại dữ liệu trang (trạng thái nằm trong Redux) */
export function shouldRevalidate({ actionResult, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  if (actionResult && (actionResult as { skip?: boolean }).skip) return false;
  return defaultShouldRevalidate;
}

export const meta = () => [{ title: "Sửa trang — CMS" }];

// ───────── Giao diện ─────────
type LoaderData = Awaited<ReturnType<typeof loader>>;
type Lib = LoaderData["library"][number];

function useAutosave(pageId: string) {
  const dispatch = useAppDispatch();
  const st = useAppSelector((s) => s.pageEditor);
  const f = useFetcher<{ ok: boolean; rev?: number; at?: number; error?: string; conflict?: boolean }>();
  const sentDoc = useRef<EditorDoc | null>(null);
  const save = () => {
    if (st.saving || st.conflict || st.pageId !== pageId) return;
    sentDoc.current = st.doc;
    dispatch(pe.saving());
    f.submit({ intent: "save", rev: st.rev, doc: st.doc, meta: st.meta } as never, { method: "post", encType: "application/json" });
  };
  // gửi sau 1,2 giây không gõ
  useEffect(() => {
    if (!st.dirty || st.saving || st.conflict) return;
    const t = setTimeout(save, 1200);
    return () => clearTimeout(t);
  });
  useEffect(() => {
    if (f.state !== "idle" || !f.data) return;
    if (f.data.ok && f.data.rev) dispatch(pe.saved({ rev: f.data.rev, at: f.data.at!, doc: sentDoc.current ?? undefined }));
    else if (!f.data.ok) dispatch(pe.saveFailed({ error: f.data.error ?? "Lỗi lưu", conflict: f.data.conflict }));
  }, [f.state, f.data, dispatch]);
  return save;
}

function SaveState() {
  const { dirty, saving, savedAt, error } = useAppSelector((s) => s.pageEditor);
  if (error) return <span className="text-xs sm:text-[13px] text-danger max-w-[120px] sm:max-w-[340px] truncate" title={error}><Icon name="alert" size={14} className="inline -mt-0.5 mr-1" />{error}</span>;
  if (saving) return <span className="text-xs sm:text-[13px] text-muted">Đang lưu…</span>;
  if (dirty) return <span className="text-xs sm:text-[13px] text-warning">Chưa lưu</span>;
  return <span className="text-xs sm:text-[13px] text-muted max-sm:hidden">{savedAt ? `Đã lưu ${fmtClock(savedAt, true)}` : "Đã lưu"}</span>;
}

function Palette({ enabled, library, onClose }: { enabled: string[]; library: Lib[]; onClose: () => void }) {
  const dispatch = useAppDispatch();
  const [q, setQ] = useState("");
  const avail = BLOCKS.filter((b) => b.extension === "core" || enabled.includes(b.extension));
  const match = (s: string) => s.toLowerCase().includes(q.toLowerCase());
  const groups = [
    { name: "Cơ bản", items: avail.filter((b) => b.extension === "core") },
    { name: "Khối thêm", items: avail.filter((b) => b.extension !== "core") },
  ];
  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-end justify-center sm:items-center sm:p-4" onClick={onClose}>
      <div className="card w-full max-w-2xl max-h-[85dvh] overflow-hidden flex flex-col !shadow-2xl max-sm:!rounded-b-none max-sm:animate-[sheet_.28s_cubic-bezier(.2,.8,.2,1)]" style={{ paddingBottom: "env(safe-area-inset-bottom)" }} onClick={(e) => e.stopPropagation()}>
        <div className="p-3 sm:p-4 border-b border-line"><div className="mb-2 text-center text-[15px] font-semibold sm:text-left">Thêm khối</div><input className="input" type="search" placeholder="Tìm khối, ví dụ: Ảnh" aria-label="Tìm khối" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="overflow-y-auto p-3 sm:p-4 grid gap-3.5 sm:gap-5">
          {groups.map((g) => g.items.filter((b) => match(b.name + b.description)).length > 0 && (
            <div key={g.name}>
              <div className="text-xs font-semibold text-muted mb-2">{g.name}</div>
              <div className="grid sm:grid-cols-2 gap-2">
                {g.items.filter((b) => match(b.name + b.description)).map((b) => (
                  <button key={b.type} className="flex gap-3 text-left p-3 rounded-xl hover:bg-fill"
                    onClick={() => { dispatch(pe.addBlock({ block: { type: b.type, data: { ...defaultData(b.fields), ...defaultData(COMMON_FIELDS) } } as never })); onClose(); }}>
                    <span className="w-9 h-9 rounded-lg grid place-items-center bg-fill text-accent"><Icon name={b.icon} /></span>
                    <span className="min-w-0 self-center"><span className="font-medium block">{b.name}</span>{b.extension !== "core" && <span className="text-xs text-muted">{EXT_MAP[b.extension]?.name}</span>}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {library.filter((l) => match(l.name)).length > 0 && (
            <div>
              <div className="text-xs font-semibold text-muted mb-2">Kho khối (dùng chung nhiều trang)</div>
              <div className="grid sm:grid-cols-2 gap-2">
                {library.filter((l) => match(l.name)).map((l) => (
                  <button key={l.id} className="flex gap-3 text-left p-3 rounded-xl hover:bg-fill"
                    onClick={() => { dispatch(pe.addBlock({ block: { type: "library", ref: l.id, data: defaultData(COMMON_FIELDS) } as never })); onClose(); }}>
                    <span className="w-9 h-9 rounded-lg grid place-items-center bg-fill text-warning"><Icon name="library" /></span>
                    <span><span className="font-medium block">{l.name}</span><span className="text-xs text-muted">{BLOCK_MAP[l.type]?.name}</span></span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Outline({ library, onAdd, onPick }: { library: Lib[]; onAdd: () => void; onPick?: () => void }) {
  const dispatch = useAppDispatch();
  const { doc, selectedId } = useAppSelector((s) => s.pageEditor);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  return (
    <div className="grid gap-1 content-start">
      <div className="flex items-center justify-between px-1 mb-1"><span className="text-xs font-semibold text-muted">Các khối trong trang ({doc.blocks.length})</span></div>
      {doc.blocks.map((b, i) => {
        const lib = b.type === "library" ? library.find((l) => l.id === (b as { ref: string }).ref) : null;
        const def = BLOCK_MAP[lib?.type ?? b.type];
        const sum = def?.summary?.((lib?.data ?? b.data) as Record<string, unknown>);
        return (
          <div key={b.id} draggable onDragStart={() => setDrag(i)} onDragOver={(e) => { e.preventDefault(); setOver(i); }} onDragEnd={() => { setDrag(null); setOver(null); }}
            onDrop={() => { if (drag !== null) dispatch(pe.reorder({ from: drag, to: i })); setDrag(null); setOver(null); }}
            onClick={() => { dispatch(pe.select(b.id)); onPick?.(); }}
            className={`flex items-center gap-2.5 px-2.5 py-2 min-h-12 rounded-lg cursor-pointer select-none ${selectedId === b.id ? "bg-accent text-white" : "hover:bg-fill"} ${over === i && drag !== i ? "ring-2 ring-accent" : ""}`}>
            <Icon name={lib ? "library" : def?.icon ?? "pages"} size={16} />
            <span className="flex-1 min-w-0">
              <span className="block text-[13px] font-medium truncate">{lib ? lib.name : def?.name ?? b.type}</span>
              {sum && <span className={`block text-[11px] truncate ${selectedId === b.id ? "opacity-80" : "text-muted"}`}>{sum}</span>}
            </span>
          </div>
        );
      })}
      <button className="btn mt-2 min-h-11" onClick={onAdd}><Icon name="plus" size={15} /> Thêm khối</button>
    </div>
  );
}

function BlockForm({ library, collections }: { library: Lib[]; collections: { value: string; label: string }[] }) {
  const dispatch = useAppDispatch();
  const { doc, selectedId } = useAppSelector((s) => s.pageEditor);
  const lf = useFetcher<{ ok: boolean; message?: string; error?: string }>();
  const [more, setMore] = useState(false);
  const sheetItem = "flex w-full items-center gap-3 px-4 min-h-12 text-left text-[15px] hover:bg-fill";
  const idx =doc.blocks.findIndex((b) => b.id === selectedId);
  const b = doc.blocks[idx];
  useEffect(() => { if (lf.data?.message) dispatch(actions.toast("ok", lf.data.message)); if (lf.data?.error) dispatch(actions.toast("error", lf.data.error)); }, [lf.data, dispatch]);
  if (!b) return <div className="text-center text-muted py-12 sm:py-20">Chưa chọn khối nào. Mở tab “Khối” để chọn hoặc thêm khối.</div>;
  const lib = b.type === "library" ? library.find((l) => l.id === (b as { ref: string }).ref) : null;
  const def = BLOCK_MAP[lib?.type ?? b.type];
  const set = (key: string, value: unknown) => dispatch(pe.updateBlock({ id: b.id, key, value }));
  return (
    <div className="grid gap-3.5 sm:gap-5">
      <div className="flex items-center gap-1">
        <span className="w-9 h-9 shrink-0 rounded-lg grid place-items-center bg-fill text-accent"><Icon name={lib ? "library" : def?.icon ?? "pages"} /></span>
        <div className="flex-1 min-w-0 pl-1 font-semibold truncate">{lib ? lib.name : def?.name}</div>
        <button className="icon-btn !w-11 !h-11" title="Đưa lên trên" aria-label="Đưa khối lên trên" onClick={() => dispatch(pe.moveBlock({ id: b.id, dir: -1 }))} disabled={idx === 0}><Icon name="up" size={18} /></button>
        <button className="icon-btn !w-11 !h-11" title="Đưa xuống dưới" aria-label="Đưa khối xuống dưới" onClick={() => dispatch(pe.moveBlock({ id: b.id, dir: 1 }))} disabled={idx === doc.blocks.length - 1}><Icon name="down" size={18} /></button>
        <button className="icon-btn !w-11 !h-11" title="Thêm tuỳ chọn" aria-label="Thêm tuỳ chọn cho khối" onClick={() => setMore(true)}><Ellipsis size={20} /></button>
      </div>
      <Sheet open={more} onClose={() => setMore(false)} title={lib ? lib.name : def?.name}>
        <div className="pb-2">
          <button className={sheetItem} onClick={() => { setMore(false); dispatch(pe.duplicateBlock(b.id)); }}><Icon name="copy" size={18} /> Nhân bản khối</button>
          {!lib && def && <button className={sheetItem} onClick={() => {
            setMore(false);
            const name = prompt("Đặt tên cho khối trong kho:", def.name);
            if (name) lf.submit({ intent: "to-library", name, block: b } as never, { method: "post", encType: "application/json" });
          }}><Icon name="library" size={18} /> Lưu vào kho khối</button>}
          <button className={`${sheetItem} text-danger`} onClick={() => { setMore(false); dispatch(pe.removeBlock(b.id)); }}><Icon name="trash" size={18} /> Xoá khối</button>
        </div>
      </Sheet>
      {lib ? (
        <div className="rounded-xl bg-fill p-3 sm:p-4 text-sm grid gap-2">
          <p>Khối dùng chung. Sửa ở kho khối, mọi trang đổi theo.</p>
          <div className="flex flex-wrap gap-2">
            <Link className="btn btn-sm min-h-11" to={`/admin/library/${lib.id}`}>Sửa trong kho khối</Link>
            <button className="btn btn-sm btn-plain min-h-11" onClick={() => dispatch(pe.detachLibrary({ id: b.id, type: lib.type, data: lib.data }))}>Tách thành bản riêng</button>
          </div>
        </div>
      ) : def ? (
        <div className="grid gap-3 sm:gap-4">{def.fields.map((f) => <FieldRow key={f.key} f={f} value={b.data?.[f.key]} onChange={(v) => set(f.key, v)} opts={{ collections }} />)}</div>
      ) : <p className="text-danger">Loại khối này không còn dùng được. Hãy xoá khối này.</p>}
      <details className="rounded-xl border border-line">
        <summary className="px-3 sm:px-4 min-h-12 flex items-center cursor-pointer text-sm font-semibold">Nâng cao: cách khối hiển thị</summary>
        <div className="grid gap-3 sm:gap-4 px-3 sm:px-4 pb-3 sm:pb-4">{COMMON_FIELDS.map((f) => <FieldRow key={f.key} f={f} value={b.data?.[f.key]} onChange={(v) => set(f.key, v)} />)}</div>
      </details>
    </div>
  );
}

function PageSettings({ parents, isHome, path }: { parents: LoaderData["parents"]; isHome: boolean; path: string }) {
  const dispatch = useAppDispatch();
  const { doc, meta } = useAppSelector((s) => s.pageEditor);
  return (
    <div className="grid gap-3.5 sm:gap-5">
      <div className="grid gap-1.5">
        <div className="text-[13px] font-semibold">Tên trang</div>
        {(["vi", "en"] as const).map((l) => (
          <div key={l} className="flex items-center gap-2"><span className="lang-tag">{l}</span><input className="input" value={doc.title[l] ?? ""} onChange={(e) => dispatch(pe.setTitle({ lang: l, value: e.target.value }))} /></div>
        ))}
      </div>
      {!isHome && (
        <>
          <label className="grid gap-1.5"><span className="text-[13px] font-semibold">Đường dẫn</span>
            <input className="input min-w-0 text-sm" autoCapitalize="none" autoCorrect="off" placeholder="Ví dụ: gioi-thieu" value={meta.slug} onChange={(e) => dispatch(pe.setMeta({ slug: e.target.value }))} />
            <span className="text-xs text-muted break-all">Địa chỉ trang: {path}</span>
          </label>
          <label className="grid gap-1.5"><span className="text-[13px] font-semibold">Nằm trong trang (không bắt buộc)</span>
            <Select label="Nằm trong trang" value={meta.parent_id ?? ""} onChange={(v) => dispatch(pe.setMeta({ parent_id: v || null }))}
              options={[{ value: "", label: "— Không, là trang chính —" }, ...parents.map((p) => ({ value: p.id, label: p.label }))]} />
          </label>
          <div className="flex items-center justify-between gap-3 min-h-11"><span className="text-[13px] font-semibold">Hiện trên menu</span>
            <button type="button" role="switch" aria-checked={meta.show_in_nav} aria-label="Hiện trên menu" className={`switch ${meta.show_in_nav ? "on" : ""}`} onClick={() => dispatch(pe.setMeta({ show_in_nav: !meta.show_in_nav }))}><span /></button>
          </div>
        </>
      )}
      <div className="grid gap-3.5 rounded-xl border border-line p-3 sm:p-4">
        <div className="font-semibold">Hiện trên Google</div>
        <div className="grid gap-1.5">
          <div className="flex items-baseline justify-between text-[13px] font-semibold"><span>Tiêu đề trên Google</span><span className="text-xs font-normal text-muted">{(doc.seo.title.vi ?? "").length}/60</span></div>
          {(["vi", "en"] as const).map((l) => <div key={l} className="flex items-center gap-2"><span className="lang-tag">{l}</span><input className="input min-w-0" maxLength={120} placeholder={l === "vi" ? "Ví dụ: Giới thiệu | Tên của bạn" : "Không bắt buộc"} value={doc.seo.title[l] ?? ""} onChange={(e) => dispatch(pe.setSeo({ field: "title", lang: l, value: e.target.value }))} /></div>)}
        </div>
        <div className="grid gap-1.5">
          <div className="flex items-baseline justify-between text-[13px] font-semibold"><span>Mô tả trên Google</span><span className="text-xs font-normal text-muted">{(doc.seo.description.vi ?? "").length}/160</span></div>
          {(["vi", "en"] as const).map((l) => <div key={l} className="flex items-start gap-2"><span className="lang-tag mt-2">{l}</span><textarea className="input min-w-0" rows={2} maxLength={300} placeholder={l === "vi" ? "Một hai câu nói trang này có gì" : "Không bắt buộc"} value={doc.seo.description[l] ?? ""} onChange={(e) => dispatch(pe.setSeo({ field: "description", lang: l, value: e.target.value }))} /></div>)}
        </div>
      </div>
    </div>
  );
}

function Versions({ versions, published, canPublish }: { versions: LoaderData["versions"]; published: number | null; canPublish: boolean }) {
  const dispatch = useAppDispatch();
  const f = useFetcher<{ ok: boolean; content?: PageContent; message?: string; error?: string }>();
  const [loading, setLoading] = useState<number | null>(null);
  useEffect(() => {
    if (f.state !== "idle" || !f.data) return;
    if (f.data.content) {
      const c = f.data.content;
      dispatch(pe.restore({ title: { vi: "", en: "", ...c.title }, seo: { title: { ...c.seo?.title }, description: { ...c.seo?.description } }, blocks: c.blocks }));
      dispatch(actions.toast("info", `Đã lấy bản ${loading} về để sửa. Bấm “Đăng” để áp dụng`));
      setLoading(null);
    } else if (f.data.message) dispatch(actions.toast("ok", f.data.message));
    else if (f.data.error) dispatch(actions.toast("error", f.data.error));
  }, [f.state, f.data, dispatch, loading]);
  if (!versions.length) return <p className="text-muted text-sm">Chưa có lịch sử. Bấm “Đăng” để lưu bản đầu tiên.</p>;
  return (
    <ol className="grid gap-1">
      {versions.map((v) => (
        <li key={v.version} className="grid gap-2 p-2.5 rounded-lg hover:bg-fill">
          <div className="flex items-center gap-3 min-w-0">
            <span className={`shrink-0 px-2 text-center text-xs font-semibold rounded-md py-1 ${v.version === published ? "bg-success text-white" : "bg-fill"}`}>Bản {v.version}</span>
            <span className="flex-1 min-w-0"><span className="block text-sm truncate">{v.note || (v.version === published ? "Đang hiện" : "—")}</span><span className="block text-xs text-muted truncate">{fmtDate(v.created_at)} · {v.user ?? "hệ thống"}</span></span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-sm min-h-11" disabled={f.state !== "idle"} onClick={() => { setLoading(v.version); f.submit({ intent: "get-version", version: v.version } as never, { method: "post", encType: "application/json" }); }}>Lấy về để sửa</button>
            {canPublish && v.version !== published && <button className="btn btn-sm btn-plain min-h-11" onClick={() => confirm(`Đăng lại bản ${v.version} cho mọi người xem?`) && f.submit({ intent: "rollback", version: v.version } as never, { method: "post", encType: "application/json" })}>Đăng lại bản này</button>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function PageEdit() {
  const d = useLoaderData<typeof loader>();
  const dispatch = useAppDispatch();
  const st = useAppSelector((s) => s.pageEditor);
  const [tab, setTab] = useState<"blocks" | "page" | "versions">("blocks");
  const [palette, setPalette] = useState(false);
  const [lang, setLang] = useState<"vi" | "en">("vi");
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [pane, setPane] = useState<"outline" | "edit" | "preview">("edit"); // chỉ dùng trên màn hình nhỏ
  const pub = useFetcher<{ ok: boolean; message?: string; error?: string }>();
  const save = useAutosave(d.page.id);

  // nạp trang vào Redux khi mở (hoặc đổi trang)
  useEffect(() => {
    const c = d.page.content;
    dispatch(pe.load({
      pageId: d.page.id, rev: d.page.rev,
      doc: { title: { vi: "", en: "", ...c.title }, seo: { title: { vi: "", en: "", ...c.seo?.title }, description: { vi: "", en: "", ...c.seo?.description } }, blocks: c.blocks },
      meta: { slug: d.page.slug, parent_id: d.page.parent_id, show_in_nav: d.page.show_in_nav },
    }));
  }, [d.page.id, dispatch]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (pub.state !== "idle" || !pub.data) return;
    dispatch(actions.toast(pub.data.ok ? "ok" : "error", pub.data.message ?? pub.data.error ?? ""));
  }, [pub.state, pub.data, dispatch]);

  // phím tắt: ⌘S lưu, ⌘Z / ⇧⌘Z hoàn tác ngoài ô nhập
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      if (e.key === "s") { e.preventDefault(); save(); }
      const typing = (e.target as HTMLElement)?.closest("input,textarea,select,[contenteditable]");
      if (e.key === "z" && !typing) { e.preventDefault(); dispatch(e.shiftKey ? pe.redo() : pe.undo()); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });
  useBeforeUnload((e) => { if (st.dirty) e.preventDefault(); });

  const previewSrc = useMemo(() => `/admin/preview/${d.page.id}?lang=${lang}&r=${st.rev}`, [d.page.id, lang, st.rev]);
  const ready = st.pageId === d.page.id;
  const publishedHere = d.page.status === "published";

  return (
    <div className="-mx-3 -my-3 sm:-mx-6 sm:-my-5 lg:-mx-10 lg:-my-8 flex flex-col h-[calc(100dvh-3rem)] lg:h-dvh">
      {/* thanh trên */}
      <header className="glass sticky top-0 z-10 flex items-center gap-1.5 sm:gap-3 px-2 sm:px-5 py-2 sm:py-3 border-b border-line">
        <Link to="/admin/pages" className="icon-btn" title="Về danh sách trang" aria-label="Về danh sách trang"><Icon name="chevron" className="rotate-180" /></Link>
        <div className="min-w-0 flex-1">
          <div className="font-semibold truncate text-sm sm:text-base">{st.doc.title.vi || "Trang chưa đặt tên"}{d.isHome && <span className="ml-2 badge !text-accent">Trang chủ</span>}</div>
          <div className="text-xs text-muted truncate">{publishedHere ? "Đang hiện" : "Bản nháp"} · {d.path}</div>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <SaveState />
          {st.conflict && <button className="btn btn-sm" onClick={() => location.reload()}>Tải lại</button>}
          <button className="icon-btn" title="Hoàn tác" aria-label="Hoàn tác" disabled={!st.past.length} onClick={() => dispatch(pe.undo())}><Icon name="undo" /></button>
          <button className="icon-btn max-sm:!hidden" title="Làm lại" aria-label="Làm lại" disabled={!st.future.length} onClick={() => dispatch(pe.redo())}><Icon name="redo" /></button>
          {publishedHere && <a className="btn btn-plain max-sm:!hidden" href={d.path} target="_blank" rel="noopener"><Icon name="external" size={15} /> Xem</a>}
          {publishedHere && !d.isHome && d.canPublish && <button className="btn btn-plain max-sm:!hidden" onClick={() => confirm("Ngừng hiện trang này với mọi người?") && pub.submit({ intent: "unpublish" } as never, { method: "post", encType: "application/json" })}>Ngừng hiện</button>}
          {d.canPublish && (
            <button className="btn btn-primary" disabled={st.dirty || st.saving || pub.state !== "idle" || !ready}
              title={st.dirty ? "Đang chờ lưu…" : ""}
              onClick={() => { const note = prompt("Ghi chú cho lần đăng này (không bắt buộc):", ""); if (note !== null) pub.submit({ intent: "publish", rev: st.rev, note } as never, { method: "post", encType: "application/json" }); }}>
              {pub.state !== "idle" ? "Đang đăng…" : "Đăng"}
            </button>
          )}
        </div>
      </header>

      {ready && (
        <div className="flex-1 min-h-0 grid lg:grid-cols-[230px_minmax(360px,440px)_1fr]">
          <aside className={`${pane === "outline" ? "block" : "hidden"} lg:block border-r border-line p-3 overflow-y-auto bg-paper`}>
            <Outline library={d.library} onAdd={() => setPalette(true)} onPick={() => setPane("edit")} />
          </aside>
          <section className={`${pane === "edit" ? "block" : "hidden"} lg:block border-r border-line overflow-y-auto bg-paper`}>
            <div className="sticky top-0 z-[1] bg-paper px-4 sm:px-5 pt-3 sm:pt-4 pb-3 border-b border-line">
              <div className="seg w-full grid grid-cols-3">
                {([["blocks", "Khối"], ["page", "Thông tin"], ["versions", `Lịch sử (${d.versions.length})`]] as const).map(([k, l]) => (
                  <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>
                ))}
              </div>
            </div>
            <div className="p-4 sm:p-5">
              {tab === "blocks" && <BlockForm library={d.library} collections={d.collections} />}
              {tab === "page" && <PageSettings parents={d.parents} isHome={d.isHome} path={d.path} />}
              {tab === "versions" && <Versions versions={d.versions} published={d.page.published_version} canPublish={d.canPublish} />}
            </div>
          </section>
          <section className={`${pane === "preview" ? "flex" : "hidden"} lg:flex flex-col min-w-0 min-h-0 bg-bg`}>
            <div className="flex items-center gap-2 px-3 sm:px-4 py-2 sm:py-2.5 border-b border-line">
              <Icon name="eye" size={16} className="text-muted max-sm:hidden" /><span className="text-[13px] text-muted max-sm:hidden">Xem trước</span>
              <div className="ml-auto flex gap-2">
                <div className="seg">{(["vi", "en"] as const).map((l) => <button key={l} className={lang === l ? "on" : ""} onClick={() => setLang(l)}>{l.toUpperCase()}</button>)}</div>
                <div className="seg max-lg:!hidden">{(["desktop", "mobile"] as const).map((v) => <button key={v} className={device === v ? "on" : ""} onClick={() => setDevice(v)}>{v === "desktop" ? "Máy tính" : "Điện thoại"}</button>)}</div>
              </div>
            </div>
            <div className="flex-1 min-h-0 p-0 lg:p-4 grid place-items-center">
              <iframe key={previewSrc} src={previewSrc} title="Xem trước" className="bg-white lg:rounded-xl lg:border border-line lg:shadow-sm h-full w-full"
                style={{ maxWidth: device === "mobile" ? 390 : undefined }} />
            </div>
          </section>
        </div>
      )}
      {/* thanh chuyển khung trên điện thoại / máy tính bảng */}
      {ready && (
        <nav className="lg:hidden shrink-0 grid grid-cols-3 border-t border-line bg-paper" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
          {([["outline", "tree", `Khối (${st.doc.blocks.length})`], ["edit", "text", "Chỉnh sửa"], ["preview", "eye", "Xem trước"]] as const).map(([k, ic, l]) => (
            <button key={k} onClick={() => setPane(k)} className={`flex h-12 flex-col items-center justify-center gap-0 text-[10px] font-medium ${pane === k ? "text-accent" : "text-muted"}`}>
              <Icon name={ic} size={20} />{l}
            </button>
          ))}
        </nav>
      )}
      {palette && <Palette enabled={d.enabled} library={d.library} onClose={() => setPalette(false)} />}
    </div>
  );
}
