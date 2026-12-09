// Form sinh từ định nghĩa trường của khối (dùng cho màn sửa khối trong kho). Chỉ Tailwind.
import { useState } from "react";
import { ChevronDown, ChevronRight, ImageIcon, Plus, Trash2 } from "lucide-react";
import { defaultData, type Field } from "~/blocks/defs";
import { mediaUrl } from "~/lib/media-url";
import { MediaPick } from "~/components/tg/MediaPick";
import { Btn, Select, Switch } from "~/components/tg/ui";
import { haptic } from "~/components/tg/core";

export type Opt = { value: string; label: string };
export type FieldOpts = { collections?: Opt[] };
type L10n = { vi?: string; en?: string };

function L10nIn({ value, onChange, long, mono }: { value: unknown; onChange: (v: L10n) => void; long?: boolean; mono?: boolean }) {
  const v = (value && typeof value === "object" ? value : {}) as L10n;
  return (
    <div className="grid gap-2">
      {(["vi", "en"] as const).map((l) => (
        <div key={l} className="flex items-start gap-2">
          <span className="mt-3 w-6 shrink-0 text-center text-[11px] font-semibold uppercase text-muted">{l}</span>
          {long
            ? <textarea className={`input min-w-0 flex-1 ${mono ? "font-mono text-[13px]" : ""}`} rows={mono ? 7 : 3} value={v[l] ?? ""} onChange={(e) => onChange({ ...v, [l]: e.target.value })} placeholder={l === "en" ? "Tiếng Anh (có thể bỏ trống)" : ""} />
            : <input className="input min-w-0 flex-1" value={v[l] ?? ""} onChange={(e) => onChange({ ...v, [l]: e.target.value })} placeholder={l === "en" ? "Tiếng Anh (có thể bỏ trống)" : ""} />}
        </div>
      ))}
    </div>
  );
}

function MediaIn({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const src = mediaUrl(value);
  return (
    <div className="flex items-center gap-3">
      {src ? <img src={src} alt="" className="size-16 shrink-0 rounded-xl border border-line bg-fill object-cover" /> : <div className="grid size-16 shrink-0 place-items-center rounded-xl bg-fill text-muted"><ImageIcon size={22} /></div>}
      <div className="flex min-w-0 flex-wrap gap-2">
        <Btn onClick={() => setOpen(true)}>{value ? "Đổi ảnh" : "Chọn ảnh"}</Btn>
        {value && <Btn kind="danger" onClick={() => onChange("")}>Bỏ ảnh</Btn>}
      </div>
      <MediaPick open={open} onClose={() => setOpen(false)} current={value} onPick={(m) => onChange(m.key)} />
    </div>
  );
}

function ListIn({ f, value, onChange, opts }: { f: Field; value: unknown; onChange: (v: unknown) => void; opts: FieldOpts }) {
  const items = (Array.isArray(value) ? value : []) as Record<string, unknown>[];
  const [open, setOpen] = useState<number | null>(null);
  const name = (it: Record<string, unknown>, i: number) => {
    const first = f.item?.[0];
    const v = first ? it[first.key] : null;
    const s = typeof v === "string" ? v : v && typeof v === "object" ? (v as L10n).vi || (v as L10n).en : "";
    return s || "Mục " + (i + 1);
  };
  return (
    <div className="grid gap-2">
      {items.map((it, i) => (
        <div key={i} className="overflow-hidden rounded-xl border border-line">
          <div className="flex min-h-12 items-center">
            <button type="button" className="flex min-h-12 min-w-0 flex-1 items-center gap-2 px-3 text-left text-[15px] font-medium" onClick={() => { haptic("tap"); setOpen(open === i ? null : i); }}>
              {open === i ? <ChevronDown size={16} className="shrink-0" /> : <ChevronRight size={16} className="shrink-0" />}
              <span className="min-w-0 truncate">{name(it, i)}</span>
            </button>
            <button type="button" aria-label="Xoá mục" className="grid size-12 shrink-0 place-items-center text-danger" onClick={() => { haptic("tap"); onChange(items.filter((_, j) => j !== i)); setOpen(null); }}><Trash2 size={17} /></button>
          </div>
          {open === i && (
            <div className="grid gap-3 border-t border-line p-3">
              {f.item?.map((sf) => <FieldRow key={sf.key} f={sf} value={it[sf.key]} opts={opts} onChange={(v) => onChange(items.map((x, j) => (j === i ? { ...x, [sf.key]: v } : x)))} />)}
            </div>
          )}
        </div>
      ))}
      {(!f.maxItems || items.length < f.maxItems) && (
        <Btn icon={Plus} full onClick={() => { onChange([...items, defaultData(f.item ?? [])]); setOpen(items.length); }}>Thêm mục</Btn>
      )}
    </div>
  );
}

function FieldInput({ f, value, onChange, opts }: { f: Field; value: unknown; onChange: (v: unknown) => void; opts: FieldOpts }) {
  switch (f.type) {
    case "text": case "url":
      return <input className="input w-full" value={String(value ?? "")} inputMode={f.type === "url" ? "url" : undefined} onChange={(e) => onChange(e.target.value)} placeholder={f.type === "url" ? "Ví dụ: /lien-he" : ""} />;
    case "l10n": return <L10nIn value={value} onChange={onChange} />;
    case "l10n_long": return <L10nIn value={value} onChange={onChange} long />;
    case "markdown": return <L10nIn value={value} onChange={onChange} long mono />;
    case "number": return <input className="input w-full" type="number" inputMode="decimal" min={f.min} max={f.max} value={String(value ?? f.default ?? 0)} onChange={(e) => onChange(Number(e.target.value))} />;
    case "color": return <input className="input w-full !p-1" type="color" value={String(value || "#000000")} onChange={(e) => onChange(e.target.value)} />;
    case "select": case "collection": {
      const options = f.type === "collection" ? opts.collections ?? [] : f.options ?? [];
      const cur = String(value ?? (f.type === "select" ? f.default ?? "" : ""));
      if (f.type === "select" && options.length <= 4)
        return (
          <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
            {options.map((o) => (
              <button type="button" key={o.value} onClick={() => { haptic("tap"); onChange(o.value); }}
                className={"min-h-11 shrink-0 rounded-xl px-3.5 text-[14px] font-medium " + (cur === o.value ? "bg-accent text-[var(--accent-ink)]" : "bg-fill text-ink")}>{o.label}</button>
            ))}
          </div>
        );
      return <Select label={f.label} value={cur} onChange={onChange} options={f.required ? options : [{ value: "", label: "Không chọn" }, ...options]} />;
    }
    case "media": return <MediaIn value={String(value ?? "")} onChange={onChange} />;
    case "list": return <ListIn f={f} value={value} onChange={onChange} opts={opts} />;
    default: return null;
  }
}

export function FieldRow({ f, value, onChange, opts = {} }: { f: Field; value: unknown; onChange: (v: unknown) => void; opts?: FieldOpts }) {
  if (f.type === "toggle")
    return <div className="-mx-3.5"><Switch on={!!value} onChange={onChange} label={f.label} sub={f.help} /></div>;
  return (
    <div className="grid min-w-0 gap-1.5">
      <span className="px-1 text-[13px] font-semibold text-muted">{f.label}{f.required && <span className="text-danger"> *</span>}</span>
      <FieldInput f={f} value={value} onChange={onChange} opts={opts} />
      {f.help && <span className="px-1 text-[12px] text-muted">{f.help}</span>}
    </div>
  );
}
