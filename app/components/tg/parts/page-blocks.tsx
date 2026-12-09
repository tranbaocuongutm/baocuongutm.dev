// Khối của trang: danh sách khối, bảng thêm khối, màn sửa một khối
import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight, Copy, Library, Plus, Trash2 } from "lucide-react";
import { BLOCKS, BLOCK_MAP, COMMON_FIELDS, defaultData } from "~/blocks/defs";
import { EXT_MAP } from "~/extensions/registry";
import { confirmTg, haptic, useAdmAction } from "~/components/tg/core";
import { Btn, Card, Empty, Group, List, Note, Row, SearchBox, Sheet } from "~/components/tg/ui";
import { Collapse, FieldRow, type Opt } from "./page-fields";
import type { L10n } from "./page-list";

export type PBlock = { id: string; type: string; ref?: string; data?: Record<string, unknown> };
export type Content = { title: L10n; seo: { title: L10n; description: L10n }; blocks: PBlock[] };
export type LibItem = { id: string; name: string; type: string; version: number; data: Record<string, unknown> };
export type PageData = {
  page: { id: string; parent_id: string | null; slug: string; status: string; show_in_nav: boolean; rev: number; published_version: number | null; updated_at: number; content: Partial<Content> };
  isHome: boolean; path: string; parents: { id: string; label: string }[]; enabled: string[];
  versions: { version: number; note: string | null; created_at: number; user: string | null }[]; canPublish: boolean;
  library: LibItem[]; collections: Opt[];
};

export const newId = () => `b${Math.random().toString(36).slice(2, 10)}`;
export const normContent = (c: Partial<Content>): Content => ({
  title: { vi: "", en: "", ...c.title },
  seo: { title: { vi: "", en: "", ...c.seo?.title }, description: { vi: "", en: "", ...c.seo?.description } },
  blocks: c.blocks ?? [],
});

const libOf = (b: PBlock, lib: LibItem[]) => (b.type === "library" ? lib.find((l) => l.id === b.ref) : undefined);
export const blockTitle = (b: PBlock, lib: LibItem[]) => {
  const l = libOf(b, lib);
  return l ? `${l.name} (dùng chung)` : BLOCK_MAP[b.type]?.name ?? "Phần không còn dùng được";
};

// ───────── Danh sách khối ─────────
export function BlockList({ blocks, library, onOpen, onMove, onAdd }: {
  blocks: PBlock[]; library: LibItem[]; onOpen: (id: string) => void; onMove: (id: string, dir: -1 | 1) => void; onAdd: () => void;
}) {
  return (
    <>
      {!blocks.length ? (
        <Empty icon={Plus} text="Trang chưa có nội dung. Hãy thêm phần đầu tiên." />
      ) : (
        <List className="mb-3">
          {blocks.map((b, i) => {
            const l = libOf(b, library);
            const def = BLOCK_MAP[l?.type ?? b.type];
            const sum = def?.summary?.((l?.data ?? b.data ?? {}) as Record<string, unknown>);
            return (
              <div key={b.id} className="flex items-center">
                <button type="button" onClick={() => { haptic("tap"); onOpen(b.id); }} className="flex min-h-[56px] min-w-0 flex-1 items-center gap-2 py-2 pl-3.5 text-left active:bg-fill">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">{blockTitle(b, library)}</span>
                    {sum && <span className="mt-0.5 block truncate text-[13px] text-muted">{sum}</span>}
                  </span>
                </button>
                <button type="button" aria-label="Đưa lên" disabled={i === 0} onClick={() => onMove(b.id, -1)} className="grid size-11 shrink-0 place-items-center text-muted disabled:opacity-25 active:bg-fill"><ArrowUp size={18} /></button>
                <button type="button" aria-label="Đưa xuống" disabled={i === blocks.length - 1} onClick={() => onMove(b.id, 1)} className="grid size-11 shrink-0 place-items-center text-muted disabled:opacity-25 active:bg-fill"><ArrowDown size={18} /></button>
                <ChevronRight size={17} className="mr-2.5 shrink-0 text-muted/70" />
              </div>
            );
          })}
        </List>
      )}
      <Btn full icon={Plus} onClick={onAdd}>Thêm phần</Btn>
    </>
  );
}

// ───────── Bảng thêm khối ─────────
export function Palette({ open, onClose, enabled, library, onAdd }: { open: boolean; onClose: () => void; enabled: string[]; library: LibItem[]; onAdd: (b: PBlock) => void }) {
  const [q, setQ] = useState("");
  const m = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
  const avail = BLOCKS.filter((b) => (b.extension === "core" || enabled.includes(b.extension)) && m(`${b.name} ${b.description}`));
  const libs = library.filter((l) => m(l.name));
  const core = avail.filter((b) => b.extension === "core");
  const extra = avail.filter((b) => b.extension !== "core");
  return (
    <Sheet open={open} onClose={onClose} title="Thêm phần" tall>
      <div className="px-3.5 pb-4 pt-2">
        <SearchBox value={q} onChange={setQ} placeholder="Tìm phần, ví dụ: Ảnh" />
        {core.length > 0 && (
          <Group title="Cơ bản"><List>{core.map((b) => (
            <Row key={b.type} title={b.name} sub={b.description} onClick={() => onAdd({ id: newId(), type: b.type, data: { ...defaultData(b.fields), ...defaultData(COMMON_FIELDS) } })} />
          ))}</List></Group>
        )}
        {extra.length > 0 && (
          <Group title="Phần thêm"><List>{extra.map((b) => (
            <Row key={b.type} title={b.name} sub={`${EXT_MAP[b.extension]?.name ?? ""} · ${b.description}`} onClick={() => onAdd({ id: newId(), type: b.type, data: { ...defaultData(b.fields), ...defaultData(COMMON_FIELDS) } })} />
          ))}</List></Group>
        )}
        {libs.length > 0 && (
          <Group title="Phần dùng chung nhiều trang"><List>{libs.map((l) => (
            <Row key={l.id} icon={Library} title={l.name} sub={BLOCK_MAP[l.type]?.name ?? l.type} onClick={() => onAdd({ id: newId(), type: "library", ref: l.id, data: defaultData(COMMON_FIELDS) })} />
          ))}</List></Group>
        )}
        {!core.length && !extra.length && !libs.length && <p className="py-8 text-center text-[14px] text-muted">Không tìm thấy.</p>}
      </div>
    </Sheet>
  );
}

// ───────── Màn sửa một khối ─────────
export function BlockEditor({ pageId, block, index, total, library, collections, onChange, onMove, onDuplicate, onRemove }: {
  pageId: string; block: PBlock; index: number; total: number; library: LibItem[]; collections: Opt[];
  onChange: (f: (b: PBlock) => PBlock) => void; onMove: (dir: -1 | 1) => void; onDuplicate: () => void; onRemove: () => void;
}) {
  const lib = libOf(block, library);
  const def = BLOCK_MAP[lib?.type ?? block.type];
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const save = useAdmAction("page", { refresh: ["page", "library"], ok: "Đã lưu vào Kho nội dung" });
  const set = (k: string, v: unknown) => onChange((b) => ({ ...b, data: { ...b.data, [k]: v } }));
  return (
    <>
      <div className="mb-3 grid grid-cols-4 gap-1.5">
        <Btn className="!px-2" icon={ArrowUp} disabled={index === 0} onClick={() => onMove(-1)}>Lên</Btn>
        <Btn className="!px-2" icon={ArrowDown} disabled={index === total - 1} onClick={() => onMove(1)}>Xuống</Btn>
        <Btn className="!px-2" icon={Copy} onClick={onDuplicate}>Nhân</Btn>
        <Btn className="!px-2" kind="danger" icon={Trash2} onClick={async () => { if (await confirmTg("Xoá phần này khỏi trang?")) onRemove(); }}>Xoá</Btn>
      </div>

      {lib ? (
        <Card className="mb-4">
          <p className="mb-3 text-[14px]">Phần dùng chung. Sửa trong Kho nội dung thì mọi trang đổi theo.</p>
          <Btn full onClick={() => onChange((b) => ({ id: b.id, type: lib.type, data: { ...lib.data, ...(b.data ?? {}) } }))}>Tách riêng để sửa tại đây</Btn>
        </Card>
      ) : def ? (
        <Card className="mb-4 grid gap-3.5">
          {def.fields.map((f) => <FieldRow key={f.key} f={f} value={block.data?.[f.key]} onChange={(v) => set(f.key, v)} collections={collections} />)}
        </Card>
      ) : <Note tone="danger">Phần này không còn dùng được. Hãy xoá nó.</Note>}

      <Collapse title="Nâng cao: cách hiển thị">
        {COMMON_FIELDS.map((f) => <FieldRow key={f.key} f={f} value={block.data?.[f.key]} onChange={(v) => set(f.key, v)} />)}
      </Collapse>

      {!lib && def && (
        <Btn full icon={Library} onClick={() => { setName(def.name); setNaming(true); }}>Lưu vào Kho nội dung để dùng lại</Btn>
      )}
      <Sheet open={naming} onClose={() => setNaming(false)} title="Lưu vào Kho nội dung"
        footer={<Btn kind="primary" full loading={save.isPending} disabled={!name.trim()} onClick={() => save.mutate({ params: { id: pageId }, json: { intent: "to-library", name: name.trim(), block } }, { onSuccess: () => setNaming(false) })}>Lưu</Btn>}>
        <div className="grid gap-1.5 px-3.5 pb-3 pt-2">
          <span className="px-0.5 text-[13px] font-semibold text-muted">Tên để nhận ra</span>
          <input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          <span className="px-0.5 text-[12px] text-muted">Phần trong trang này giữ nguyên. Bạn có thể chèn bản dùng chung vào trang khác.</span>
        </div>
      </Sheet>
    </>
  );
}
