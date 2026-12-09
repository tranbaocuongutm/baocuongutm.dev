// /admin/tg/pages/:id — Sửa trang: khối nội dung, thông tin, lịch sử, đăng/gỡ
// Tab và khối đang mở nằm trên URL (?tab=, ?b=) nên nút Back của Telegram đóng khối rồi mới thoát trang.
import { useEffect, useRef, useState } from "react";
import { useBlocker, useParams, useSearchParams } from "react-router";
import { Redo2, Undo2 } from "lucide-react";
import {
  ApiError, confirmTg, haptic, tg, useAdmAction, useAdmQuery, useRefresh, useTg,
} from "~/components/tg/core";
import { Badge, ErrorState, MainAction, Note, Screen, Seg, SkForm, StatusBadge, Btn } from "~/components/tg/ui";
import { BlockEditor, BlockList, Palette, blockTitle, newId, normContent, type Content, type PBlock, type PageData } from "~/components/tg/parts/page-blocks";
import { InfoPanel, PublishCard, VersionsPanel, type Meta } from "~/components/tg/parts/page-panels";
import { pageName } from "~/components/tg/parts/page-list";

type Tab = "blocks" | "info" | "history";
type Hist = { past: Content[]; future: Content[] };

export default function PageScreen() {
  const { id = "" } = useParams();
  const q = useAdmQuery<PageData>("page", { params: { id } });
  if (!q.data || q.data.page.id !== id) {
    return (
      <Screen title="Sửa trang" back>
        {q.isError ? <ErrorState error={q.error} retry={() => void q.refetch()} /> : <SkForm n={4} />}
      </Screen>
    );
  }
  return <PageForm key={id} id={id} data={q.data} />;
}

function PageForm({ id, data }: { id: string; data: PageData }) {
  const { say, boot } = useTg();
  const refresh = useRefresh();
  const [sp, setSp] = useSearchParams();
  const tab: Tab = sp.get("tab") === "info" ? "info" : sp.get("tab") === "history" ? "history" : "blocks";
  const selId = sp.get("b");
  const setParam = (k: string, v: string | null, replace: boolean) => setSp((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace });

  const [doc, setDoc] = useState(() => normContent(data.page.content));
  const [meta, setMeta] = useState<Meta>({ slug: data.page.slug, parent_id: data.page.parent_id, show_in_nav: data.page.show_in_nav });
  const [rev, setRev] = useState(data.page.rev);
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [palette, setPalette] = useState(false);
  const [hist, setHistState] = useState<Hist>({ past: [], future: [] });
  const histRef = useRef(hist);
  const setHist = (h: Hist) => { histRef.current = h; setHistState(h); };
  const docRef = useRef(doc);
  const metaRef = useRef(meta);
  const edits = useRef(0);
  const lastEdit = useRef(0);

  const saveM = useAdmAction<{ rev?: number; slug?: string }>("page", { refresh: [] });
  const verM = useAdmAction<{ content?: Content }>("page", { refresh: [] });
  const act = useAdmAction<{ message?: string }>("page", { refresh: ["pages", "page", "dashboard", "api:boot"], ok: (r) => r.data?.message ?? "Xong" });

  // Máy chủ có bản mới hơn (sửa ở nơi khác) và mình chưa sửa gì → lấy bản mới
  useEffect(() => {
    if (dirty || data.page.rev <= rev) return;
    const c = normContent(data.page.content);
    docRef.current = c; setDoc(c);
    const m = { slug: data.page.slug, parent_id: data.page.parent_id, show_in_nav: data.page.show_in_nav };
    metaRef.current = m; setMeta(m);
    setRev(data.page.rev); setConflict(false); setHist({ past: [], future: [] });
  }, [data, dirty, rev]);

  // Rời trang khi còn thay đổi chưa lưu → hỏi lại (đổi tab/khối trên cùng trang thì không hỏi)
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    void confirmTg("Bỏ các thay đổi chưa lưu?").then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker]);

  const touch = () => { edits.current++; setDirty(true); };
  const patchDoc = (f: (d: Content) => Content, structural = false) => {
    const cur = docRef.current;
    const next = f(cur);
    if (next === cur) return;
    const now = Date.now();
    if (structural || now - lastEdit.current > 800) setHist({ past: [...histRef.current.past.slice(-29), cur], future: [] });
    lastEdit.current = now;
    docRef.current = next; setDoc(next); touch();
  };
  const patchMeta = (p: Partial<Meta>) => { const m = { ...metaRef.current, ...p }; metaRef.current = m; setMeta(m); touch(); };
  const undo = () => {
    const h = histRef.current, prev = h.past[h.past.length - 1];
    if (!prev) return;
    const cur = docRef.current; docRef.current = prev; setDoc(prev); touch();
    setHist({ past: h.past.slice(0, -1), future: [cur, ...h.future] });
  };
  const redo = () => {
    const h = histRef.current, nx = h.future[0];
    if (!nx) return;
    const cur = docRef.current; docRef.current = nx; setDoc(nx); touch();
    setHist({ past: [...h.past, cur], future: h.future.slice(1) });
  };

  const setBlock = (bid: string, f: (b: PBlock) => PBlock) => patchDoc((d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === bid ? f(b) : b)) }));
  const moveBlock = (bid: string, dir: -1 | 1) => patchDoc((d) => {
    const i = d.blocks.findIndex((b) => b.id === bid), j = i + dir;
    if (i < 0 || j < 0 || j >= d.blocks.length) return d;
    const a = [...d.blocks];
    [a[i], a[j]] = [a[j], a[i]];
    return { ...d, blocks: a };
  }, true);

  /** Lưu bản nháp. Trả về số phiên bản mới, hoặc null nếu lỗi. */
  const save = async (): Promise<number | null> => {
    if (saveM.isPending) return null;
    const sent = edits.current;
    try {
      const r = await saveM.mutateAsync({ params: { id }, json: { intent: "save", rev, doc: docRef.current, meta: metaRef.current } });
      const nr = r.data?.rev ?? rev + 1;
      setRev(nr);
      if (r.data?.slug && r.data.slug !== metaRef.current.slug) { const m = { ...metaRef.current, slug: r.data.slug }; metaRef.current = m; setMeta(m); }
      if (edits.current === sent) setDirty(false);
      haptic("ok"); say("Đã lưu", "ok");
      void refresh("pages", "page");
      return nr;
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setConflict(true);
      return null;
    }
  };

  const publish = async (note: string) => {
    let r = rev;
    if (dirty) { const nr = await save(); if (nr === null) return; r = nr; }
    try { await act.mutateAsync({ params: { id }, json: { intent: "publish", rev: r, note } }); haptic("ok"); } catch { /* đã báo lỗi */ }
  };
  const unpublish = async () => {
    if (!(await confirmTg("Gỡ trang khỏi website? Khách sẽ không xem được nữa."))) return;
    try { await act.mutateAsync({ params: { id }, json: { intent: "unpublish" } }); } catch { /* đã báo lỗi */ }
  };
  const rollback = async (v: number) => {
    if (!(await confirmTg(`Cho website dùng lại bản ${v}?`))) return;
    try { await act.mutateAsync({ params: { id }, json: { intent: "rollback", version: v } }); } catch { /* đã báo lỗi */ }
  };
  const openVersion = async (v: number) => {
    if (dirty && !(await confirmTg("Bản này sẽ thay nội dung đang sửa. Tiếp tục?"))) return;
    try {
      const r = await verM.mutateAsync({ params: { id }, json: { intent: "get-version", version: v } });
      if (r.data?.content) {
        patchDoc(() => normContent(r.data.content as Content), true);
        say(`Đã mở bản ${v}. Lưu rồi đăng để dùng.`, "info");
        setParam("tab", null, true);
      }
    } catch { /* đã báo lỗi */ }
  };
  const reload = () => { setDirty(false); setConflict(false); void refresh("page"); };
  const viewSite = () => { const u = boot.site.replace(/\/$/, "") + data.path; const t = tg(); if (t?.openLink) t.openLink(u); else window.open(u, "_blank"); };

  const published = data.page.status === "published";
  const sel = selId ? doc.blocks.find((b) => b.id === selId) : undefined;
  const title = sel ? blockTitle(sel, data.library) : pageName(doc.title, "Trang chưa đặt tên");

  const right = (
    <>
      <button type="button" aria-label="Hoàn tác" disabled={!hist.past.length} onClick={() => { haptic("tap"); undo(); }} className="grid size-11 place-items-center rounded-full text-[var(--link)] disabled:opacity-30 active:bg-fill"><Undo2 size={20} /></button>
      <button type="button" aria-label="Làm lại" disabled={!hist.future.length} onClick={() => { haptic("tap"); redo(); }} className="grid size-11 place-items-center rounded-full text-[var(--link)] disabled:opacity-30 active:bg-fill"><Redo2 size={20} /></button>
    </>
  );
  const main = <MainAction text="Lưu" visible={dirty} enabled={dirty && !saveM.isPending} loading={saveM.isPending} onClick={() => void save()} />;
  const conflictNote = conflict && (
    <Note tone="warn">
      <p className="mb-2">Trang vừa được sửa ở nơi khác nên chưa lưu được.</p>
      <Btn onClick={reload}>Tải bản mới (bỏ thay đổi của tôi)</Btn>
    </Note>
  );

  // ── Sửa một khối ──
  if (sel) {
    return (
      <Screen title={title} back right={right}>
        {conflictNote}
        <BlockEditor pageId={id} block={sel} index={doc.blocks.findIndex((b) => b.id === sel.id)} total={doc.blocks.length} library={data.library} collections={data.collections}
          onChange={(f) => setBlock(sel.id, f)} onMove={(d) => moveBlock(sel.id, d)}
          onDuplicate={() => {
            const i = doc.blocks.findIndex((b) => b.id === sel.id);
            const c: PBlock = { ...(JSON.parse(JSON.stringify(sel)) as PBlock), id: newId() };
            patchDoc((d) => { const a = [...d.blocks]; a.splice(i + 1, 0, c); return { ...d, blocks: a }; }, true);
            setParam("b", c.id, true); say("Đã tạo bản sao", "ok");
          }}
          onRemove={() => { patchDoc((d) => ({ ...d, blocks: d.blocks.filter((b) => b.id !== sel.id) }), true); setParam("b", null, true); }} />
        {main}
      </Screen>
    );
  }

  return (
    <Screen title={title} back right={right}>
      <div className="mb-3 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
        <StatusBadge s={published ? "published" : "draft"} />
        {data.isHome && <Badge tone="accent">Trang chủ</Badge>}
        {dirty && <Badge tone="danger">Chưa lưu</Badge>}
        <span className="min-w-0 truncate text-[12px] text-muted">{data.path}</span>
      </div>
      {conflictNote}
      <Seg<Tab> value={tab} onChange={(v) => setParam("tab", v === "blocks" ? null : v, true)} options={[
        { value: "blocks", label: "Nội dung", count: doc.blocks.length },
        { value: "info", label: "Thông tin" },
        { value: "history", label: "Lịch sử", count: data.versions.length },
      ]} />

      {tab === "blocks" && (
        <>
          <BlockList blocks={doc.blocks} library={data.library} onOpen={(b) => setParam("b", b, false)} onMove={moveBlock} onAdd={() => setPalette(true)} />
          <PublishCard data={data} dirty={dirty} busy={act.isPending || saveM.isPending} onPublish={(n) => void publish(n)} onUnpublish={() => void unpublish()} onView={viewSite} />
        </>
      )}
      {tab === "info" && <InfoPanel data={data} doc={doc} meta={meta} onDoc={(f) => patchDoc(f)} onMeta={patchMeta} />}
      {tab === "history" && <VersionsPanel data={data} busy={act.isPending || verM.isPending} onOpen={(v) => void openVersion(v)} onUse={(v) => void rollback(v)} />}

      <Palette open={palette} onClose={() => setPalette(false)} enabled={data.enabled} library={data.library}
        onAdd={(b) => { patchDoc((d) => ({ ...d, blocks: [...d.blocks, b] }), true); setPalette(false); setParam("b", b.id, false); }} />
      {main}
    </Screen>
  );
}
