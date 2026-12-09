// Thư viện khối ← app/routes/admin/library.tsx + library-edit.tsx (route "library", "libraryItem")
import { useCallback, useState } from "react";
import { ChevronRight, History, LayoutGrid, RotateCcw, Search, Trash2 } from "lucide-react";
import { BLOCK_MAP } from "~/blocks/defs";
import { fmtDateTime } from "~/lib/time";
import { Empty, ErrorState, Head, Primary, Sheet, SkRows, confirmTg, haptic, useApp, useLoad, useMainButton } from "../../kit";
import { Css, FieldRow, Lbl, useRun, type Opt } from "./shared";

type Block = { id: string; name: string; type: string; version: number; updated_at: number; uses: number };
type Item = {
  b: { id: string; name: string; type: string; data: Record<string, unknown>; version: number };
  versions: { version: number; created_at: number; user: string | null }[];
  collections: Opt[];
};

export function LibrarySection({ close }: { close: () => void }) {
  const { adm } = useApp();
  const [id, setId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const fn = useCallback(async () => (await adm<{ blocks: Block[] }>("library")).data, [adm]);
  const l = useLoad(fn);
  if (id) return <Editor id={id} back={() => setId(null)} changed={l.reload} />;
  const s = q.trim().toLowerCase();
  const blocks = (l.data?.blocks ?? []).filter((b) => !s || (b.name + " " + (BLOCK_MAP[b.type]?.name ?? b.type)).toLowerCase().includes(s));
  return (
    <>
      <Css />
      <Head title="Thư viện khối" back={close} />
      <p className="hint small pad0">Khối dùng chung giữa nhiều trang (chân trang, kêu gọi hành động, bảng giá…). Sửa ở đây thì mọi trang dùng khối đều cập nhật; mỗi lần lưu tạo một phiên bản. Khối mới được tạo bằng nút “Lưu vào thư viện khối” trong trình dựng trang.</p>
      {l.loading && !l.data ? <SkRows n={5} /> : l.error && !l.data ? <ErrorState text={l.error} retry={l.reload} /> : l.data && (
        <>
          {l.data.blocks.length > 5 && <label className="search" style={{ marginBottom: 12 }}><Search size={16} className="hint" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm khối" aria-label="Tìm khối" /></label>}
          {!blocks.length ? <Empty icon={LayoutGrid} text={q ? "Không có khối nào khớp." : "Chưa có khối nào trong thư viện."} /> : (
            <div className="list">
              {blocks.map((b) => (
                <button key={b.id} className="row" style={{ minHeight: 64 }} onClick={() => { haptic("tap"); setId(b.id); }}>
                  <span className="px-av" style={{ borderRadius: 10 }}><LayoutGrid size={18} /></span>
                  <span className="grow"><b>{b.name}</b><small className="hint">{BLOCK_MAP[b.type]?.name ?? b.type} · {b.uses} trang dùng · {fmtDateTime(b.updated_at)}</small></span>
                  <em className="px-tag">v{b.version}</em><ChevronRight size={18} className="hint" />
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

function Editor({ id, back, changed }: { id: string; back: () => void; changed: () => void }) {
  const { adm } = useApp();
  const fn = useCallback(async () => (await adm<Item>("libraryItem", { params: { id } })).data, [adm, id]);
  const l = useLoad(fn);
  if (l.loading && !l.data) return <><Css /><Head title="Khối thư viện" back={back} /><SkRows n={4} /></>;
  if (!l.data) return <><Css /><Head title="Khối thư viện" back={back} /><ErrorState text={l.error ?? "Không tải được khối."} retry={l.reload} /></>;
  return <Form key={l.data.b.version} item={l.data} back={back} reload={() => { l.reload(); changed(); }} />;
}

function Form({ item, back, reload }: { item: Item; back: () => void; reload: () => void }) {
  const { adm } = useApp();
  const { busy, run } = useRun();
  const { b, versions, collections } = item;
  const def = BLOCK_MAP[b.type];
  const [name, setName] = useState(b.name);
  const [val, setVal] = useState(b.data);
  const [hist, setHist] = useState(false);
  const dirty = name.trim() !== b.name || JSON.stringify(val) !== JSON.stringify(b.data);
  const call = (body: Record<string, unknown>) => adm<{ message?: string }>("libraryItem", { params: { id: b.id }, json: body });
  const save = async () => { if (dirty && !busy && name.trim() && await run(() => call({ intent: "save", name: name.trim(), data: val, version: b.version }), `Đã lưu phiên bản ${b.version + 1}`)) reload(); };
  const native = useMainButton({ text: "Lưu phiên bản mới", enabled: dirty && !!name.trim(), loading: busy, onClick: () => void save(), visible: dirty && !hist });
  const del = async () => {
    if (!(await confirmTg(`Xoá khối “${b.name}” khỏi thư viện? Không thể hoàn tác.`))) return;
    if (await run(() => call({ intent: "delete" }), "Đã xoá khối")) { reload(); back(); }
  };
  const restore = async (v: number) => {
    if (!(await confirmTg(`Khôi phục nội dung phiên bản v${v}? Hệ thống sẽ tạo một phiên bản mới.`))) return;
    if (await run(() => call({ intent: "restore", version: v }), `Đã khôi phục v${v}`)) { setHist(false); reload(); }
  };
  const leave = () => { if (!dirty) back(); else void confirmTg("Thoát và bỏ các thay đổi chưa lưu?").then((ok) => ok && back()); };
  return (
    <>
      <Css />
      <Head title={b.name} back={leave} right={<button className="icon" aria-label="Lịch sử phiên bản" onClick={() => setHist(true)}><History size={18} /></button>} />
      <div className="inrow" style={{ marginBottom: 10, gap: 6 }}><em className="px-tag ok">v{b.version}</em><em className="px-tag">{def?.name ?? b.type}</em></div>
      <div className="card">
        <Lbl label="Tên trong thư viện"><input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Lbl>
        {def?.fields.map((fd) => <FieldRow key={fd.key} f={fd} value={val[fd.key]} opts={{ collections }} onChange={(v) => setVal({ ...val, [fd.key]: v })} />)}
        {!def && <p className="hint small" style={{ margin: 0 }}>Loại khối “{b.type}” không còn được hỗ trợ nên không có trường để sửa.</p>}
      </div>
      <Primary native={native} text="Lưu phiên bản mới" disabled={!dirty || !name.trim()} loading={busy} onClick={() => void save()} />
      <div style={{ marginTop: 12 }}><button className="ghost danger px-btn" style={{ width: "100%" }} disabled={busy} onClick={() => void del()}><Trash2 size={16} /> Xoá khối</button></div>
      <p className="hint small pad0">Xem trước trực quan chỉ có trên bản web.</p>
      {hist && (
        <Sheet close={() => setHist(false)}>
          <h3>Lịch sử phiên bản</h3>
          <div className="list">
            {versions.map((v) => (
              <div key={v.version} className="row" style={{ minHeight: 56 }}>
                <em className={`px-tag ${v.version === b.version ? "ok" : ""}`}>v{v.version}</em>
                <span className="grow"><small className="hint" style={{ display: "block" }}>{fmtDateTime(v.created_at)}</small><small className="hint">{v.user ?? "—"}</small></span>
                {v.version !== b.version && <button className="ghost fit px-btn" disabled={busy || dirty} onClick={() => void restore(v.version)}><RotateCcw size={15} /> Khôi phục</button>}
              </div>
            ))}
          </div>
          {dirty && <p className="hint small" style={{ margin: 0 }}>Hãy lưu hoặc bỏ thay đổi hiện tại trước khi khôi phục.</p>}
        </Sheet>
      )}
    </>
  );
}
