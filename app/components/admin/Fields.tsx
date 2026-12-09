// Form nhập liệu sinh từ định nghĩa trường — dùng cho khối, thư viện và cài đặt extension.
import { useState } from "react";
import type { Field } from "~/blocks/defs";
import { defaultData } from "~/blocks/defs";
import { MediaPicker } from "./MediaPicker";
import { Icon } from "./icons";
import { mediaUrl } from "~/lib/media-url";
import { Select } from "~/components/ui";

type L10n = { vi?: string; en?: string };
type Opts = { collections?: { value: string; label: string }[] };

function L10nInput({ value, onChange, long, mono }: { value: L10n; onChange: (v: L10n) => void; long?: boolean; mono?: boolean }) {
  const v = value ?? {};
  return (
    <div className="grid gap-1.5">
      {(["vi", "en"] as const).map((l) => (
        <div key={l} className="flex items-start gap-2">
          <span className="lang-tag mt-2">{l}</span>
          {long
            ? <textarea className={`input ${mono ? "font-mono text-[13px]" : ""}`} rows={mono ? 8 : 3} value={v[l] ?? ""} onChange={(e) => onChange({ ...v, [l]: e.target.value })} placeholder={l === "en" ? "English (để trống = dùng tiếng Việt)" : ""} />
            : <input className="input" value={v[l] ?? ""} onChange={(e) => onChange({ ...v, [l]: e.target.value })} placeholder={l === "en" ? "English (để trống = dùng tiếng Việt)" : ""} />}
        </div>
      ))}
    </div>
  );
}

function MediaInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3">
      {value ? <img src={mediaUrl(value)!} alt="" className="w-16 h-16 object-cover rounded-lg border border-line" /> : <div className="w-16 h-16 rounded-lg bg-fill grid place-items-center text-muted"><Icon name="image" /></div>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn min-h-11" onClick={() => setOpen(true)}>{value ? "Đổi ảnh" : "Chọn ảnh"}</button>
        {value && <button type="button" className="btn btn-plain min-h-11" onClick={() => onChange("")}>Bỏ ảnh</button>}
      </div>
      {open && <MediaPicker onClose={() => setOpen(false)} onPick={(m) => { onChange(m.key); setOpen(false); }} />}
    </div>
  );
}

function ListInput({ f, value, onChange, opts }: { f: Field; value: Record<string, unknown>[]; onChange: (v: Record<string, unknown>[]) => void; opts: Opts }) {
  const items = value ?? [];
  const [open, setOpen] = useState<number | null>(items.length ? 0 : null);
  const set = (i: number, k: string, v: unknown) => onChange(items.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const label = (it: Record<string, unknown>, i: number) => {
    const first = f.item?.[0];
    const v = first ? it[first.key] : null;
    const s = typeof v === "string" ? v : v && typeof v === "object" ? (v as L10n).vi || (v as L10n).en : "";
    return s || `Mục ${i + 1}`;
  };
  return (
    <div className="grid gap-2">
      {items.map((it, i) => (
        <div key={i} className="rounded-xl border border-line bg-bg">
          <div className="flex items-center gap-1 px-3 py-2">
            <button type="button" className="min-h-11 min-w-0 flex-1 text-left font-medium truncate" onClick={() => setOpen(open === i ? null : i)}>
              <Icon name="chevron" size={14} className={`inline mr-1 transition ${open === i ? "rotate-90" : ""}`} />{label(it, i)}
            </button>
            <button type="button" className="icon-btn" title="Đưa lên" aria-label="Đưa lên" disabled={i === 0} onClick={() => { const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; onChange(n); setOpen(i - 1); }}><Icon name="up" size={15} /></button>
            <button type="button" className="icon-btn" title="Đưa xuống" aria-label="Đưa xuống" disabled={i === items.length - 1} onClick={() => { const n = [...items]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; onChange(n); setOpen(i + 1); }}><Icon name="down" size={15} /></button>
            <button type="button" className="icon-btn text-danger" title="Xoá mục này" aria-label="Xoá mục này" onClick={() => onChange(items.filter((_, j) => j !== i))}><Icon name="trash" size={15} /></button>
          </div>
          {open === i && <div className="grid gap-3 sm:gap-4 px-3 pb-3">{f.item?.map((sf) => <FieldRow key={sf.key} f={sf} value={it[sf.key]} onChange={(v) => set(i, sf.key, v)} opts={opts} />)}</div>}
        </div>
      ))}
      {(!f.maxItems || items.length < f.maxItems) && (
        <button type="button" className="btn min-h-11 justify-self-start" onClick={() => { onChange([...items, defaultData(f.item ?? [])]); setOpen(items.length); }}>
          <Icon name="plus" size={15} /> Thêm
        </button>
      )}
    </div>
  );
}

export function FieldInput({ f, value, onChange, opts = {} }: { f: Field; value: unknown; onChange: (v: unknown) => void; opts?: Opts }) {
  switch (f.type) {
    case "text": case "url":
      return <input className="input" type={f.type === "url" ? "text" : "text"} inputMode={f.type === "url" ? "url" : undefined} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} placeholder={f.type === "url" ? "Ví dụ: /bang-gia hoặc https://zalo.me/..." : ""} />;
    case "l10n": return <L10nInput value={value as L10n} onChange={onChange} />;
    case "l10n_long": return <L10nInput value={value as L10n} onChange={onChange} long />;
    case "markdown": return <L10nInput value={value as L10n} onChange={onChange} long mono />;
    case "number": return <input className="input !w-32" type="number" min={f.min} max={f.max} value={Number(value ?? f.default ?? 0)} onChange={(e) => onChange(Number(e.target.value))} />;
    case "toggle":
      return (
        <button type="button" role="switch" aria-checked={!!value} onClick={() => onChange(!value)} className={`switch ${value ? "on" : ""}`}><span /></button>
      );
    case "color": return <input type="color" value={String(value || "#000000")} onChange={(e) => onChange(e.target.value)} className="w-10 h-10 rounded-lg" />;
    case "select": case "collection": {
      const options = f.type === "collection" ? opts.collections ?? [] : f.options ?? [];
      if (f.type === "select" && options.length <= 4)
        return (
          <div className="seg">{options.map((o) => <button type="button" key={o.value} className={String(value ?? f.default) === o.value ? "on" : ""} onClick={() => onChange(o.value)}>{o.label}</button>)}</div>
        );
      return <Select label={f.label} value={String(value ?? "")} onChange={onChange} options={f.required ? options : [{ value: "", label: "— Không chọn —" }, ...options]} />;
    }
    case "media": return <MediaInput value={String(value ?? "")} onChange={onChange} />;
    case "list": return <ListInput f={f} value={value as Record<string, unknown>[]} onChange={onChange} opts={opts} />;
  }
}

export function FieldRow({ f, value, onChange, opts }: { f: Field; value: unknown; onChange: (v: unknown) => void; opts?: Opts }) {
  const inline = f.type === "toggle";
  return (
    <div className={inline ? "flex items-center justify-between gap-4" : "grid gap-1.5"}>
      <div className="min-w-0">
        <div className="text-[13px] font-semibold">{f.label}{f.required && <span className="text-danger"> *</span>}</div>
        {f.help && <div className="text-xs text-muted">{f.help}</div>}
      </div>
      <FieldInput f={f} value={value} onChange={onChange} opts={opts} />
    </div>
  );
}
