import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown, ArrowUp, ChevronRight, Copy, Eye, FileStack, FilePlus, Globe, Home, Image as ImageIcon, Menu, MoreHorizontal, Plus, Rocket, Search, Trash2, Undo2, X,
} from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { mediaUrl } from "~/lib/media-url";
import { BLOCKS, BLOCK_MAP, COMMON_FIELDS, defaultData, type Field as BField } from "~/blocks/defs";
import { Empty, ErrorState, Head, Primary, Sheet, Sk, SkRows, confirmTg, haptic, tg, useApp, useLoad, useMainButton } from "../kit";
import { Field, GuardCtx, MediaSheet, PickRow, PickSheet, PxStyle, useSheetGuard, type Opt } from "./posts";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi xảy ra, thử lại nhé.");
const LANGS = ["vi", "en"] as const;
type L10n = Record<string, string>;
type PBlock = { id: string; type: string; ref?: string; data?: Record<string, unknown> };
type Content = { title: L10n; seo: { title: L10n; description: L10n }; blocks: PBlock[] };
type PageRow = { id: string; parent_id: string | null; sort: number; status: string; show_in_nav: boolean; slug: string; title: L10n; path: string; updated_at: number; published_version: number | null; changed: boolean };
type PagesData = { home: string | null; pages: PageRow[] };
type LibItem = { id: string; name: string; type: string; version: number; data: Record<string, unknown> };
type PageData = {
  page: { id: string; parent_id: string | null; slug: string; status: string; show_in_nav: boolean; rev: number; published_version: number | null; updated_at: number; content: Partial<Content> };
  isHome: boolean; path: string; parents: { id: string; label: string }[]; enabled: string[];
  versions: { version: number; note: string | null; created_at: number; user: string | null }[]; canPublish: boolean;
  library: LibItem[]; collections: { value: string; label: string }[];
};

const pageName = (t: L10n | undefined, fallback = "(chưa đặt tên)") => t?.vi || t?.en || fallback;
const newId = () => `b${Math.random().toString(36).slice(2, 10)}`;
const openUrl = (u: string) => { const t = tg(); if (t?.openLink) t.openLink(u); else window.open(u, "_blank"); };

// ───────── Phân hệ "Trang tĩnh" ─────────
export function PagesSection({ close }: { close: () => void }) {
  const [edit, setEdit] = useState<string | null>(null);
  const [ver, setVer] = useState(0);
  return (
    <>
      <PxStyle />
      <div hidden={!!edit}><PageList close={close} active={!edit} ver={ver} open={setEdit} /></div>
      {edit && <PageEditor key={edit} id={edit} close={() => { setEdit(null); setVer((v) => v + 1); }} />}
    </>
  );
}

function PageList({ close, active, ver, open }: { close: () => void; active: boolean; ver: number; open: (id: string) => void }) {
  const { adm, say } = useApp();
  const fn = useCallback(async () => (await adm<PagesData>("pages")).data, [adm]);
  const list = useLoad(fn);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } list.reload(); }, [ver]); // eslint-disable-line react-hooks/exhaustive-deps
  const [menu, setMenu] = useState<PageRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [guards, setGuards] = useState(0);
  const guard = useCallback((d: number) => setGuards((n) => n + d), []);
  useEffect(() => { if (guards > 0) { try { tg()?.BackButton.show(); } catch { /* bản cũ */ } } }, [guards]);

  const d = list.data;
  const tree = useMemo(() => {
    const out: { p: PageRow; depth: number; first: boolean; last: boolean }[] = [];
    if (!d) return out;
    const walk = (parent: string | null, depth: number) => {
      const kids = d.pages.filter((p) => p.parent_id === parent).sort((a, b) => (a.id === d.home ? -1 : b.id === d.home ? 1 : a.sort - b.sort));
      kids.forEach((p, i) => { out.push({ p, depth, first: i === 0, last: i === kids.length - 1 }); walk(p.id, depth + 1); });
    };
    walk(null, 0);
    return out;
  }, [d]);

  const act = async (p: PageRow, intent: string, extra: Record<string, string | number> = {}, ok = "Xong") => {
    try {
      const r = await adm<{ message?: string }>("pages", { form: { intent, id: p.id, ...extra } });
      haptic("ok");
      if (r.redirect) { const id = r.redirect.split("/").filter(Boolean).pop(); say(ok); list.reload(); if (id) open(id); return; }
      say(r.data?.message ?? ok); list.reload();
    } catch (e) { say(errMsg(e), "error", () => void act(p, intent, extra, ok)); }
  };

  return (
    <GuardCtx.Provider value={guard}>
      <Head title="Trang tĩnh" back={guards || menu || !active ? undefined : close}
        right={<button className="icon" aria-label="Tạo trang mới" onClick={() => { haptic("tap"); setCreating(true); }}><Plus size={20} /></button>} />
      <p className="hint small pad0">Mọi trang dựng bằng khối giao diện. Trang có biểu tượng nhà là trang chủ.</p>
      {list.loading && !d ? <SkRows n={6} /> : list.error && !d ? <ErrorState text={list.error} retry={list.reload} /> : !tree.length ? (
        <Empty icon={FileStack} text="Chưa có trang nào." action="Tạo trang đầu tiên" onAction={() => setCreating(true)} />
      ) : (
        <div className={`list ${list.loading ? "dim" : ""}`}>
          {tree.map(({ p, depth }) => (
            <div key={p.id} className="row" style={{ paddingLeft: 10 + depth * 18, paddingRight: 6 }}>
              <button className="grow" style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }} onClick={() => { haptic("tap"); open(p.id); }}>
                {p.id === d?.home ? <Home size={18} className="accent" /> : <FileStack size={18} className="hint" />}
                <span className="grow">
                  <b className="clamp">{pageName(p.title)}</b>
                  <small className="hint">{p.path}</small>
                  <span className="badges">
                    <em style={{ color: p.status === "published" ? "#18a957" : undefined }}>{p.status === "published" ? `Đã xuất bản v${p.published_version}` : "Nháp"}</em>
                    {p.changed && <em style={{ color: "#e6a700" }}>Có thay đổi</em>}
                    {p.show_in_nav && <em>Menu</em>}
                  </span>
                </span>
              </button>
              <button className="px-ib" aria-label={`Tác vụ của trang ${pageName(p.title)}`} onClick={() => { haptic("tap"); setMenu(p); }}><MoreHorizontal size={18} /></button>
            </div>
          ))}
        </div>
      )}
      {menu && d && (() => {
        const t = tree.find((x) => x.p.id === menu.id);
        const isHome = menu.id === d.home;
        const run = (intent: string, extra?: Record<string, string | number>, ok?: string) => { setMenu(null); void act(menu, intent, extra, ok); };
        return (
          <Sheet close={() => setMenu(null)}>
            <h3>{pageName(menu.title)}</h3>
            <div className="list">
              <MenuRow icon={<FileStack size={18} />} text="Mở trình sửa" onClick={() => { setMenu(null); open(menu.id); }} />
              <MenuRow icon={<Menu size={18} />} text={menu.show_in_nav ? "Ẩn khỏi menu" : "Hiện trên menu"} onClick={() => run("nav", undefined, menu.show_in_nav ? "Đã ẩn khỏi menu" : "Đã hiện trên menu")} />
              {t && !t.first && <MenuRow icon={<ArrowUp size={18} />} text="Đưa lên" onClick={() => run("move", { dir: -1 }, "Đã dời lên")} />}
              {t && !t.last && <MenuRow icon={<ArrowDown size={18} />} text="Đưa xuống" onClick={() => run("move", { dir: 1 }, "Đã dời xuống")} />}
              {!isHome && menu.status === "published" && <MenuRow icon={<Home size={18} />} text="Đặt làm trang chủ" onClick={() => run("set-home")} />}
              <MenuRow icon={<Copy size={18} />} text="Nhân bản" onClick={() => run("duplicate", undefined, "Đã nhân bản trang")} />
              {!isHome && <MenuRow danger icon={<Trash2 size={18} />} text="Xoá trang" onClick={async () => { if (await confirmTg("Xoá trang này cùng toàn bộ phiên bản? Không thể khôi phục.")) run("delete", undefined, "Đã xoá trang"); }} />}
            </div>
          </Sheet>
        );
      })()}
      {creating && d && <CreateSheet pages={tree} close={() => setCreating(false)} onCreated={(id) => { setCreating(false); list.reload(); open(id); }} />}
    </GuardCtx.Provider>
  );
}

function MenuRow({ icon, text, onClick, danger }: { icon: ReactNode; text: string; onClick: () => void; danger?: boolean }) {
  return <button className="row" style={danger ? { color: "var(--red)" } : undefined} onClick={onClick}>{icon}<b className="grow">{text}</b></button>;
}

function CreateSheet({ pages, close, onCreated }: { pages: { p: PageRow; depth: number }[]; close: () => void; onCreated: (id: string) => void }) {
  const { adm, say } = useApp();
  useSheetGuard();
  const [title, setTitle] = useState("");
  const [parent, setParent] = useState("");
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const opts: Opt[] = [{ value: "", label: "Cấp gốc" }, ...pages.map(({ p, depth }) => ({ value: p.id, label: `${"— ".repeat(depth)}${pageName(p.title, p.slug)}`, hint: p.path }))];
  const create = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      const r = await adm("pages", { form: { intent: "create", title: title.trim(), parent_id: parent } });
      const id = r.redirect?.split("/").filter(Boolean).pop();
      haptic("ok"); say("Đã tạo trang");
      if (id) onCreated(id); else close();
    } catch (e) { say(errMsg(e), "error"); setBusy(false); }
  };
  const native = useMainButton({ text: "Tạo và mở trình sửa", enabled: !!title.trim() && !busy, loading: busy, onClick: () => void create(), visible: !pick });
  if (pick) return <PickSheet title="Trang cha" options={opts} value={parent} onPick={setParent} close={() => setPick(false)} />;
  return (
    <Sheet close={close}>
      <h3>Trang mới</h3>
      <Field label="Tên trang"><input autoFocus value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void create()} placeholder="vd: Giới thiệu" /></Field>
      <PickRow label="Trang cha" value={opts.find((o) => o.value === parent)?.label.replace(/^(— )+/, "") ?? "Cấp gốc"} onClick={() => setPick(true)} />
      <Primary native={native} text="Tạo và mở trình sửa" icon={<FilePlus size={16} />} disabled={!title.trim()} loading={busy} onClick={() => void create()} />
    </Sheet>
  );
}

// ───────── Trình sửa trang ─────────
function PageEditor({ id, close }: { id: string; close: () => void }) {
  const { adm } = useApp();
  const fn = useCallback(async () => (await adm<PageData>("page", { params: { id } })).data, [adm, id]);
  const load = useLoad(fn);
  if (!load.data) {
    return (
      <>
        <Head title="Sửa trang" back={close} />
        {load.loading ? <><Sk h={44} /><div style={{ height: 10 }} /><Sk h={200} r={14} /></> : <ErrorState text={load.error ?? "Không tải được trang."} retry={load.reload} />}
      </>
    );
  }
  return <PageForm id={id} data={load.data} reload={load.reload} close={close} />;
}

const normContent = (c: Partial<Content>): Content => ({
  title: { vi: "", en: "", ...c.title },
  seo: { title: { vi: "", en: "", ...c.seo?.title }, description: { vi: "", en: "", ...c.seo?.description } },
  blocks: c.blocks ?? [],
});

function PageForm({ id, data, reload, close }: { id: string; data: PageData; reload: () => void; close: () => void }) {
  const { adm, say, boot } = useApp();
  const [doc, setDoc] = useState(() => normContent(data.page.content));
  const [meta, setMeta] = useState({ slug: data.page.slug, parent_id: data.page.parent_id, show_in_nav: data.page.show_in_nav });
  const [rev, setRev] = useState(data.page.rev);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"blocks" | "page" | "versions">("blocks");
  const [selId, setSelId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"palette" | "parent" | null>(null);
  const [guards, setGuards] = useState(0);
  const guard = useCallback((d: number) => setGuards((n) => n + d), []);
  const blocked = guards > 0 || !!sheet;
  useEffect(() => { if (guards > 0) { try { tg()?.BackButton.show(); } catch { /* bản cũ */ } } }, [guards]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setDoc(normContent(data.page.content)); setMeta({ slug: data.page.slug, parent_id: data.page.parent_id, show_in_nav: data.page.show_in_nav }); setRev(data.page.rev); setDirty(false);
  }, [data]);

  const origin = boot.site.replace(/\/$/, "");
  const published = data.page.status === "published";
  const touch = () => setDirty(true);
  const patchDoc = (f: (d: Content) => Content) => { setDoc(f); touch(); };
  const setBlock = (bid: string, f: (b: PBlock) => PBlock) => patchDoc((d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === bid ? f(b) : b)) }));
  const moveBlock = (bid: string, dir: -1 | 1) => patchDoc((d) => {
    const i = d.blocks.findIndex((b) => b.id === bid), j = i + dir;
    if (i < 0 || j < 0 || j >= d.blocks.length) return d;
    const a = [...d.blocks];
    [a[i], a[j]] = [a[j], a[i]];
    return { ...d, blocks: a };
  });

  const save = async (): Promise<boolean> => {
    if (saving) return false;
    setSaving(true);
    try {
      const r = await adm<{ rev?: number; slug?: string }>("page", { params: { id }, json: { intent: "save", rev, doc, meta } });
      haptic("ok");
      if (r.data?.rev) setRev(r.data.rev);
      if (r.data?.slug) setMeta((m) => ({ ...m, slug: r.data.slug ?? m.slug }));
      setDirty(false); say("Đã lưu bản nháp");
      return true;
    } catch (e) {
      const st = (e as { status?: number }).status;
      say(errMsg(e), "error", st === 409 ? () => reload() : () => void save());
      return false;
    } finally { setSaving(false); }
  };

  const call = async (body: Record<string, unknown>, ok: string): Promise<{ message?: string; content?: Content } | null> => {
    setBusy(true);
    try {
      const r = await adm<{ message?: string; content?: Content }>("page", { params: { id }, json: body });
      haptic("ok");
      return { ...r.data, message: r.data?.message ?? ok };
    } catch (e) { say(errMsg(e), "error"); return null; } finally { setBusy(false); }
  };
  const publish = async () => {
    if (!(await confirmTg(published ? "Xuất bản phiên bản mới của trang?" : "Xuất bản trang này lên site?"))) return;
    let r = rev;
    if (dirty) {
      const res = await adm<{ rev?: number }>("page", { params: { id }, json: { intent: "save", rev, doc, meta } }).catch((e: unknown) => { say(errMsg(e), "error"); return null; });
      if (!res) return;
      r = res.data?.rev ?? rev + 1; setRev(r); setDirty(false);
    }
    const out = await call({ intent: "publish", rev: r, note: "" }, "Đã xuất bản");
    if (out) { say(out.message ?? "Đã xuất bản"); reload(); }
  };
  const unpublish = async () => {
    if (!(await confirmTg("Gỡ trang khỏi site? Khách sẽ không xem được nữa."))) return;
    const out = await call({ intent: "unpublish" }, "Đã gỡ khỏi trang công khai");
    if (out) { say(out.message ?? "Đã gỡ"); reload(); }
  };
  const loadVersion = async (v: number) => {
    const out = await call({ intent: "get-version", version: v }, "");
    if (out?.content) { setDoc(normContent(out.content)); touch(); say(`Đã nạp phiên bản ${v} vào bản nháp. Lưu rồi xuất bản để áp dụng.`); setTab("blocks"); }
  };
  const rollback = async (v: number) => {
    if (!(await confirmTg(`Đưa trang công khai về phiên bản ${v}?`))) return;
    const out = await call({ intent: "rollback", version: v }, `Trang công khai đang dùng phiên bản ${v}`);
    if (out) { say(out.message ?? "Xong"); reload(); }
  };
  const tryClose = async () => { if (!dirty || (await confirmTg("Bỏ các thay đổi chưa lưu?"))) close(); };

  const native = useMainButton({ text: saving ? "Đang lưu…" : "Lưu bản nháp", enabled: dirty && !saving, loading: saving, onClick: () => void save(), visible: !blocked && dirty });

  const sel = selId ? doc.blocks.find((b) => b.id === selId) : undefined;
  const libOf = (b: PBlock) => (b.type === "library" ? data.library.find((l) => l.id === b.ref) : undefined);

  // ── Màn sửa một khối ──
  if (sel) {
    const lib = libOf(sel);
    const def = BLOCK_MAP[lib?.type ?? sel.type];
    const idx = doc.blocks.findIndex((b) => b.id === sel.id);
    const setField = (k: string, v: unknown) => setBlock(sel.id, (b) => ({ ...b, data: { ...b.data, [k]: v } }));
    return (
      <GuardCtx.Provider value={guard}>
        <Head title={lib ? lib.name : def?.name ?? sel.type} back={blocked ? undefined : () => setSelId(null)} />
        <div className="actions" style={{ marginBottom: 12 }}>
          <button className="ghost" disabled={idx === 0} onClick={() => moveBlock(sel.id, -1)}><ArrowUp size={16} /> Lên</button>
          <button className="ghost" disabled={idx === doc.blocks.length - 1} onClick={() => moveBlock(sel.id, 1)}><ArrowDown size={16} /> Xuống</button>
          <button className="ghost" onClick={() => { const c = { ...JSON.parse(JSON.stringify(sel)) as PBlock, id: newId() }; patchDoc((d) => { const a = [...d.blocks]; a.splice(idx + 1, 0, c); return { ...d, blocks: a }; }); setSelId(c.id); say("Đã nhân bản khối"); }}><Copy size={16} /> Nhân bản</button>
          <button className="ghost danger" onClick={async () => { if (await confirmTg("Xoá khối này?")) { patchDoc((d) => ({ ...d, blocks: d.blocks.filter((b) => b.id !== sel.id) })); setSelId(null); } }}><Trash2 size={16} /> Xoá</button>
        </div>
        {lib ? (
          <div className="card">
            <p className="small">Khối dùng chung từ thư viện (phiên bản {lib.version}). Nội dung chỉnh ở Kho nội dung sẽ cập nhật trên mọi trang dùng nó.</p>
            <button className="ghost" onClick={() => setBlock(sel.id, (b) => ({ id: b.id, type: lib.type, data: { ...lib.data, ...(b.data ?? {}) } }))}>Tách thành bản riêng để sửa tại đây</button>
          </div>
        ) : def ? (
          <div className="card">{def.fields.map((f) => <FieldEditor key={f.key} f={f} value={sel.data?.[f.key]} onChange={(v) => setField(f.key, v)} collections={data.collections} />)}</div>
        ) : <p className="late small">Loại khối này không còn tồn tại (mô-đun đã gỡ?). Hãy xoá khối.</p>}
        <Collapse title="Bố cục khối">
          {COMMON_FIELDS.map((f) => <FieldEditor key={f.key} f={f} value={sel.data?.[f.key]} onChange={(v) => setField(f.key, v)} collections={data.collections} />)}
        </Collapse>
        <Primary native={native} text="Lưu bản nháp" disabled={!dirty} loading={saving} onClick={() => void save()} />
      </GuardCtx.Provider>
    );
  }

  const parentOpts: Opt[] = [{ value: "", label: "Cấp gốc" }, ...data.parents.map((p) => ({ value: p.id, label: p.label }))];
  return (
    <GuardCtx.Provider value={guard}>
      <Head title={pageName(doc.title, "Trang chưa đặt tên")} back={blocked ? undefined : () => void tryClose()}
        right={<>
          {published && <button className="icon" aria-label="Mở trang đã xuất bản" onClick={() => openUrl(origin + data.path)}><Globe size={18} /></button>}
        </>} />
      <div className="badges" style={{ marginBottom: 10 }}>
        {data.isHome && <em style={{ color: "var(--acc)" }}>Trang chủ</em>}
        <em style={{ color: published ? "#18a957" : undefined }}>{published ? `Đang hiển thị v${data.page.published_version}` : "Chưa xuất bản"}</em>
        <em>{data.path}</em>
        {dirty && <em>Có thay đổi chưa lưu</em>}
      </div>
      <div className="seg">
        {([["blocks", `Khối (${doc.blocks.length})`], ["page", "Trang"], ["versions", `Phiên bản (${data.versions.length})`]] as const).map(([k, l]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => { haptic("tap"); setTab(k); }}>{l}</button>
        ))}
      </div>

      {tab === "blocks" && (
        <>
          {!doc.blocks.length ? <Empty icon={FileStack} text="Trang chưa có khối nào. Thêm khối đầu tiên nhé." /> : (
            <div className="list">
              {doc.blocks.map((b, i) => {
                const lib = libOf(b);
                const def = BLOCK_MAP[lib?.type ?? b.type];
                const sum = def?.summary?.((lib?.data ?? b.data ?? {}) as Record<string, unknown>);
                return (
                  <div key={b.id} className="row" style={{ paddingRight: 6, gap: 6 }}>
                    <button className="grow" style={{ minHeight: 44, justifyContent: "center" }} onClick={() => { haptic("tap"); setSelId(b.id); }}>
                      <b className="clamp">{lib ? `${lib.name} (thư viện)` : def?.name ?? b.type}</b>
                      {sum && <small className="hint" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sum}</small>}
                    </button>
                    <button className="px-ib" disabled={i === 0} aria-label="Đưa lên" onClick={() => moveBlock(b.id, -1)}><ArrowUp size={16} /></button>
                    <button className="px-ib" disabled={i === doc.blocks.length - 1} aria-label="Đưa xuống" onClick={() => moveBlock(b.id, 1)}><ArrowDown size={16} /></button>
                    <ChevronRight size={16} className="hint" />
                  </div>
                );
              })}
            </div>
          )}
          <div style={{ height: 12 }} />
          <button className="ghost" style={{ width: "100%" }} onClick={() => { haptic("tap"); setSheet("palette"); }}><Plus size={16} /> Thêm khối</button>
          <div style={{ height: 12 }} />
          {data.canPublish && (
            <div className="card">
              <span className="px-fl">Xuất bản</span>
              <div className="actions">
                <button className="ghost" disabled={busy || saving} onClick={() => void publish()}><Rocket size={16} /> {published ? "Xuất bản bản mới" : "Xuất bản"}</button>
                {published && !data.isHome && <button className="ghost danger" disabled={busy} onClick={() => void unpublish()}><Undo2 size={16} /> Gỡ khỏi site</button>}
              </div>
              <small className="hint">Xuất bản sẽ tự lưu bản nháp trước.</small>
            </div>
          )}
        </>
      )}

      {tab === "page" && (
        <>
          <div className="card">
            <span className="px-fl">Tên trang</span>
            {LANGS.map((l) => <LangInput key={l} lang={l} value={doc.title[l] ?? ""} max={200} onChange={(v) => patchDoc((d) => ({ ...d, title: { ...d.title, [l]: v } }))} />)}
          </div>
          {!data.isHome && (
            <div className="card">
              <Field label="Đường dẫn (slug)" hint={`Đường dẫn hiện tại: ${data.path}`}><input value={meta.slug} maxLength={100} autoCapitalize="none" autoCorrect="off" onChange={(e) => { setMeta((m) => ({ ...m, slug: e.target.value })); touch(); }} /></Field>
              <PickRow label="Trang cha" value={parentOpts.find((o) => o.value === (meta.parent_id ?? ""))?.label ?? "Cấp gốc"} onClick={() => setSheet("parent")} />
              <Toggle label="Hiện trên menu" value={meta.show_in_nav} onChange={(v) => { setMeta((m) => ({ ...m, show_in_nav: v })); touch(); }} />
            </div>
          )}
          <div className="card">
            <span className="px-fl">Tiêu đề SEO</span>
            {LANGS.map((l) => <LangInput key={l} lang={l} value={doc.seo.title[l] ?? ""} max={120} onChange={(v) => patchDoc((d) => ({ ...d, seo: { ...d.seo, title: { ...d.seo.title, [l]: v } } }))} />)}
            <span className="px-fl">Mô tả SEO</span>
            {LANGS.map((l) => <LangInput key={l} lang={l} long value={doc.seo.description[l] ?? ""} max={300} onChange={(v) => patchDoc((d) => ({ ...d, seo: { ...d.seo, description: { ...d.seo.description, [l]: v } } }))} />)}
          </div>
        </>
      )}

      {tab === "versions" && (
        !data.versions.length ? <Empty icon={FileStack} text="Chưa có phiên bản nào. Bấm Xuất bản để tạo phiên bản 1." /> : (
          <div className="list">
            {data.versions.map((v) => (
              <div key={v.version} className="row block">
                <div className="inrow between">
                  <b>v{v.version}{v.version === data.page.published_version ? " · đang hiển thị" : ""}</b>
                  <small className="hint">{fmtDateTime(v.created_at)} · {v.user ?? "hệ thống"}</small>
                </div>
                {v.note && <small className="hint">{v.note}</small>}
                <div className="actions">
                  <button className="ghost" disabled={busy} onClick={() => void loadVersion(v.version)}>Nạp vào nháp</button>
                  {data.canPublish && v.version !== data.page.published_version && <button className="ghost" disabled={busy} onClick={() => void rollback(v.version)}>Khôi phục công khai</button>}
                </div>
              </div>
            ))}
          </div>
        )
      )}

      <Primary native={native} text="Lưu bản nháp" loading={saving} disabled={!dirty} onClick={() => void save()} />

      {sheet === "palette" && <Palette enabled={data.enabled} library={data.library} close={() => setSheet(null)}
        onAdd={(b) => { patchDoc((d) => ({ ...d, blocks: [...d.blocks, b] })); setSheet(null); setSelId(b.id); }} />}
      {sheet === "parent" && <PickSheet title="Trang cha" options={parentOpts} value={meta.parent_id ?? ""} onPick={(v) => { setMeta((m) => ({ ...m, parent_id: v || null })); touch(); }} close={() => setSheet(null)} />}
    </GuardCtx.Provider>
  );
}

function Palette({ enabled, library, onAdd, close }: { enabled: string[]; library: LibItem[]; onAdd: (b: PBlock) => void; close: () => void }) {
  useSheetGuard();
  const [q, setQ] = useState("");
  const m = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
  const avail = BLOCKS.filter((b) => (b.extension === "core" || enabled.includes(b.extension)) && m(`${b.name} ${b.description}`));
  const libs = library.filter((l) => m(l.name));
  return (
    <Sheet close={close}>
      <h3>Thêm khối</h3>
      <div className="search"><Search size={16} className="hint" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm khối…" aria-label="Tìm khối" /></div>
      <div className="list">
        {avail.map((b) => (
          <button key={b.type} className="row" onClick={() => { haptic("tap"); onAdd({ id: newId(), type: b.type, data: { ...defaultData(b.fields), ...defaultData(COMMON_FIELDS) } }); }}>
            <span className="grow"><b>{b.name}</b><small className="hint" style={{ display: "block" }}>{b.description}</small></span>
          </button>
        ))}
      </div>
      {libs.length > 0 && <>
        <h2>Thư viện khối (dùng chung)</h2>
        <div className="list">
          {libs.map((l) => (
            <button key={l.id} className="row" onClick={() => { haptic("tap"); onAdd({ id: newId(), type: "library", ref: l.id, data: defaultData(COMMON_FIELDS) }); }}>
              <span className="grow"><b>{l.name}</b><small className="hint" style={{ display: "block" }}>{BLOCK_MAP[l.type]?.name ?? l.type} · v{l.version}</small></span>
            </button>
          ))}
        </div>
      </>}
      {!avail.length && !libs.length && <p className="hint small pad">Không có khối nào khớp.</p>}
    </Sheet>
  );
}

// ───────── Ô nhập theo định nghĩa khối ─────────
function Collapse({ title, children }: { title: string; children: ReactNode }) {
  const [on, setOn] = useState(false);
  return (
    <div className="card">
      <button className="inrow between" style={{ minHeight: 44 }} onClick={() => { haptic("tap"); setOn((v) => !v); }}><b>{title}</b><ChevronRight size={16} className="hint" style={{ transform: on ? "rotate(90deg)" : undefined }} /></button>
      {on && children}
    </div>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button className="row swrow" style={{ padding: "6px 0", border: 0, minHeight: 44 }} role="switch" aria-checked={value} onClick={() => { haptic("tap"); onChange(!value); }}>
      <span className="grow"><b>{label}</b></span><span className={`sw ${value ? "on" : ""}`} />
    </button>
  );
}

function LangInput({ lang, value, onChange, long, max }: { lang: string; value: string; onChange: (v: string) => void; long?: boolean; max?: number }) {
  return (
    <div className="px-lang">
      <em>{lang}</em>
      {long
        ? <textarea rows={3} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} placeholder={lang === "en" ? "English (để trống = dùng tiếng Việt)" : ""} aria-label={`Nội dung ${lang}`} />
        : <input value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} placeholder={lang === "en" ? "English (để trống = dùng tiếng Việt)" : ""} aria-label={`Nội dung ${lang}`} />}
    </div>
  );
}

function MediaField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const src = value ? mediaUrl(value) : null;
  return (
    <div className="inrow nowrap">
      {src ? <img src={src} alt="" style={{ width: 64, height: 64, borderRadius: 10, objectFit: "cover", flex: "none" }} /> : <div className="px-ib" style={{ width: 64, height: 64 }}><ImageIcon size={22} className="hint" /></div>}
      <button className="ghost fit" onClick={() => setOpen(true)}>{value ? "Đổi ảnh" : "Chọn ảnh"}</button>
      {value && <button className="ghost fit danger" aria-label="Bỏ ảnh" onClick={() => onChange("")}><X size={16} /></button>}
      {open && <MediaSheet onPick={(m) => onChange(m.key)} close={() => setOpen(false)} />}
    </div>
  );
}

function SelectField({ f, value, onChange, options }: { f: BField; value: string; onChange: (v: string) => void; options: Opt[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PickRow label={f.label} value={options.find((o) => o.value === value)?.label ?? (value || "Chưa chọn")} onClick={() => setOpen(true)} />
      {open && <PickSheet title={f.label} options={options} value={value} onPick={onChange} close={() => setOpen(false)} />}
    </>
  );
}

function FieldEditor({ f, value, onChange, collections }: { f: BField; value: unknown; onChange: (v: unknown) => void; collections: { value: string; label: string }[] }) {
  const l10n = (long: boolean, mono: boolean) => {
    const v = (value && typeof value === "object" ? value : {}) as L10n;
    return (
      <Field label={f.label} hint={f.help}>
        {LANGS.map((l) => (
          <div key={l} className="px-lang">
            <em>{l}</em>
            {long
              ? <textarea rows={mono ? 8 : 3} style={mono ? { fontFamily: "ui-monospace,Menlo,monospace", fontSize: 14 } : undefined} value={v[l] ?? ""} onChange={(e) => onChange({ ...v, [l]: e.target.value })} placeholder={l === "en" ? "English (để trống = dùng tiếng Việt)" : ""} aria-label={`${f.label} (${l})`} />
              : <input value={v[l] ?? ""} onChange={(e) => onChange({ ...v, [l]: e.target.value })} placeholder={l === "en" ? "English (để trống = dùng tiếng Việt)" : ""} aria-label={`${f.label} (${l})`} />}
          </div>
        ))}
      </Field>
    );
  };
  switch (f.type) {
    case "text": return <Field label={f.label} hint={f.help}><input value={String(value ?? "")} maxLength={500} onChange={(e) => onChange(e.target.value)} /></Field>;
    case "url": return <Field label={f.label} hint={f.help}><input value={String(value ?? "")} inputMode="url" autoCapitalize="none" autoCorrect="off" placeholder="https://… hoặc /duong-dan" onChange={(e) => onChange(e.target.value)} /></Field>;
    case "l10n": return l10n(false, false);
    case "l10n_long": return l10n(true, false);
    case "markdown": return l10n(true, true);
    case "media": return <Field label={f.label} hint={f.help}><MediaField value={String(value ?? "")} onChange={onChange} /></Field>;
    case "number": return <Field label={f.label} hint={f.help}><input type="number" inputMode="numeric" min={f.min} max={f.max} value={Number(value ?? f.default ?? 0)} onChange={(e) => onChange(Number(e.target.value))} /></Field>;
    case "toggle": return <Toggle label={f.label} value={!!value} onChange={onChange} />;
    case "color": return <Field label={f.label}><input type="color" value={String(value || "#000000")} onChange={(e) => onChange(e.target.value)} style={{ height: 44, padding: 4 }} /></Field>;
    case "select": return <SelectField f={f} value={String(value ?? f.default ?? "")} onChange={onChange} options={f.options ?? []} />;
    case "collection": return <SelectField f={f} value={String(value ?? "")} onChange={onChange} options={collections} />;
    case "list": return <ListField f={f} value={(Array.isArray(value) ? value : []) as Record<string, unknown>[]} onChange={onChange} collections={collections} />;
  }
}

function ListField({ f, value, onChange, collections }: { f: BField; value: Record<string, unknown>[]; onChange: (v: unknown) => void; collections: { value: string; label: string }[] }) {
  const [open, setOpen] = useState<number | null>(value.length ? 0 : null);
  const sub = f.item ?? [];
  const label = (it: Record<string, unknown>, i: number) => {
    for (const s of sub) {
      const v = it[s.key];
      const t = typeof v === "string" ? v : v && typeof v === "object" ? (v as L10n).vi || (v as L10n).en || "" : "";
      if (t && s.type !== "media") return t.slice(0, 50);
    }
    return `Mục ${i + 1}`;
  };
  const setItem = (i: number, k: string, v: unknown) => onChange(value.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const move = (i: number, d: -1 | 1) => { const a = [...value]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; onChange(a); setOpen(j); };
  const max = f.maxItems ?? 50;
  return (
    <div className="px-f">
      <span className="px-fl">{f.label} ({value.length}/{max})</span>
      {value.map((it, i) => (
        <div key={i} className="px-bl">
          <div className="px-bl-h">
            <button className="grow" style={{ minHeight: 40, justifyContent: "center" }} onClick={() => { haptic("tap"); setOpen(open === i ? null : i); }}><b className="clamp">{label(it, i)}</b></button>
            <button className="px-ib" disabled={i === 0} aria-label="Lên" onClick={() => move(i, -1)}><ArrowUp size={16} /></button>
            <button className="px-ib" disabled={i === value.length - 1} aria-label="Xuống" onClick={() => move(i, 1)}><ArrowDown size={16} /></button>
            <button className="px-ib" aria-label="Xoá mục" style={{ color: "var(--red)" }} onClick={async () => { if (await confirmTg("Xoá mục này?")) { onChange(value.filter((_, j) => j !== i)); setOpen(null); } }}><Trash2 size={16} /></button>
          </div>
          {open === i && sub.map((s) => <FieldEditor key={s.key} f={s} value={it[s.key]} onChange={(v) => setItem(i, s.key, v)} collections={collections} />)}
        </div>
      ))}
      <button className="ghost" disabled={value.length >= max} onClick={() => { haptic("tap"); onChange([...value, defaultData(sub)]); setOpen(value.length); }}><Plus size={16} /> Thêm mục</button>
    </div>
  );
}
