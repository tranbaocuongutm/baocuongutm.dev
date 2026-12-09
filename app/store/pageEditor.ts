// Trạng thái toàn cục của trình dựng trang/khối: một nguồn sự thật, có hoàn tác/làm lại và cờ lưu.
import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { Block } from "~/blocks/defs";
import type { L10n } from "~/lib/i18n";

export type EditorDoc = { title: L10n; seo: { title: L10n; description: L10n }; blocks: Block[] };
type Meta = { slug: string; parent_id: string | null; show_in_nav: boolean };

type State = {
  pageId: string | null;
  rev: number;                      // phiên bản nháp trên server (khoá lạc quan)
  doc: EditorDoc;
  meta: Meta;
  selectedId: string | null;
  past: EditorDoc[];
  future: EditorDoc[];
  dirty: boolean;
  saving: boolean;
  savedAt: number | null;
  error: string | null;
  conflict: boolean;
};

const EMPTY: EditorDoc = { title: { vi: "", en: "" }, seo: { title: { vi: "", en: "" }, description: { vi: "", en: "" } }, blocks: [] };
const initialState: State = {
  pageId: null, rev: 0, doc: EMPTY, meta: { slug: "", parent_id: null, show_in_nav: false },
  selectedId: null, past: [], future: [], dirty: false, saving: false, savedAt: null, error: null, conflict: false,
};
const HISTORY = 60;

/** Ghi lại lịch sử trước khi đổi tài liệu */
function snapshot(s: State) {
  s.past.push(JSON.parse(JSON.stringify(s.doc)));
  if (s.past.length > HISTORY) s.past.shift();
  s.future = [];
  s.dirty = true;
}

const newId = () => "b" + Math.random().toString(36).slice(2, 10);

const slice = createSlice({
  name: "pageEditor",
  initialState,
  reducers: {
    load(_s, a: PayloadAction<{ pageId: string; rev: number; doc: EditorDoc; meta: Meta }>) {
      return { ...initialState, ...a.payload, selectedId: a.payload.doc.blocks[0]?.id ?? null };
    },
    setTitle(s, a: PayloadAction<{ lang: string; value: string }>) { snapshot(s); s.doc.title[a.payload.lang as "vi"] = a.payload.value; },
    setSeo(s, a: PayloadAction<{ field: "title" | "description"; lang: string; value: string }>) { snapshot(s); s.doc.seo[a.payload.field][a.payload.lang as "vi"] = a.payload.value; },
    setMeta(s, a: PayloadAction<Partial<Meta>>) { s.meta = { ...s.meta, ...a.payload }; s.dirty = true; },
    addBlock(s, a: PayloadAction<{ block: Omit<Block, "id">; at?: number }>) {
      snapshot(s);
      const b = { ...a.payload.block, id: newId() } as Block;
      const at = a.payload.at ?? (s.selectedId ? s.doc.blocks.findIndex((x) => x.id === s.selectedId) + 1 : s.doc.blocks.length);
      s.doc.blocks.splice(Math.max(0, at), 0, b);
      s.selectedId = b.id;
    },
    updateBlock(s, a: PayloadAction<{ id: string; key: string; value: unknown }>) {
      const b = s.doc.blocks.find((x) => x.id === a.payload.id);
      if (!b) return;
      snapshot(s);
      b.data = { ...(b.data ?? {}), [a.payload.key]: a.payload.value };
    },
    moveBlock(s, a: PayloadAction<{ id: string; dir: -1 | 1 }>) {
      const i = s.doc.blocks.findIndex((x) => x.id === a.payload.id);
      const j = i + a.payload.dir;
      if (i < 0 || j < 0 || j >= s.doc.blocks.length) return;
      snapshot(s);
      [s.doc.blocks[i], s.doc.blocks[j]] = [s.doc.blocks[j], s.doc.blocks[i]];
    },
    reorder(s, a: PayloadAction<{ from: number; to: number }>) {
      if (a.payload.from === a.payload.to) return;
      snapshot(s);
      const [b] = s.doc.blocks.splice(a.payload.from, 1);
      s.doc.blocks.splice(a.payload.to, 0, b);
    },
    duplicateBlock(s, a: PayloadAction<string>) {
      const i = s.doc.blocks.findIndex((x) => x.id === a.payload);
      if (i < 0) return;
      snapshot(s);
      const copy = { ...JSON.parse(JSON.stringify(s.doc.blocks[i])), id: newId() };
      s.doc.blocks.splice(i + 1, 0, copy);
      s.selectedId = copy.id;
    },
    removeBlock(s, a: PayloadAction<string>) {
      const i = s.doc.blocks.findIndex((x) => x.id === a.payload);
      if (i < 0) return;
      snapshot(s);
      s.doc.blocks.splice(i, 1);
      s.selectedId = s.doc.blocks[Math.min(i, s.doc.blocks.length - 1)]?.id ?? null;
    },
    detachLibrary(s, a: PayloadAction<{ id: string; type: string; data: Record<string, unknown> }>) {
      const i = s.doc.blocks.findIndex((x) => x.id === a.payload.id);
      if (i < 0) return;
      snapshot(s);
      s.doc.blocks[i] = { id: a.payload.id, type: a.payload.type, data: { ...a.payload.data, ...(s.doc.blocks[i].data ?? {}) } };
    },
    select(s, a: PayloadAction<string | null>) { s.selectedId = a.payload; },
    undo(s) {
      const prev = s.past.pop();
      if (!prev) return;
      s.future.push(s.doc);
      s.doc = prev;
      s.dirty = true;
    },
    redo(s) {
      const next = s.future.pop();
      if (!next) return;
      s.past.push(s.doc);
      s.doc = next;
      s.dirty = true;
    },
    restore(s, a: PayloadAction<EditorDoc>) { snapshot(s); s.doc = a.payload; },
    saving(s) { s.saving = true; s.error = null; },
    saved(s, a: PayloadAction<{ rev: number; at: number; doc?: EditorDoc }>) {
      s.saving = false; s.rev = a.payload.rev; s.savedAt = a.payload.at; s.conflict = false;
      // chỉ hạ cờ "chưa lưu" nếu không sửa thêm trong lúc đang lưu
      if (!a.payload.doc || JSON.stringify(a.payload.doc) === JSON.stringify(s.doc)) s.dirty = false;
    },
    saveFailed(s, a: PayloadAction<{ error: string; conflict?: boolean }>) { s.saving = false; s.error = a.payload.error; s.conflict = !!a.payload.conflict; },
  },
});

export const pageEditorActions = slice.actions;
export default slice.reducer;
