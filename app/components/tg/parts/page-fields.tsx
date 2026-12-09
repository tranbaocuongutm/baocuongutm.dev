// Ô nhập sinh từ định nghĩa khối (trình sửa trang Telegram) — Tailwind, không CSS riêng.
import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronRight, Image as ImageIcon, Plus, Trash2, X } from "lucide-react";
import { defaultData, type Field } from "~/blocks/defs";
import { mediaUrl } from "~/lib/media-url";
import { confirmTg, haptic } from "~/components/tg/core";
import { MediaPick } from "~/components/tg/MediaPick";
import { Btn, Select, Switch } from "~/components/tg/ui";

export type Opt = { value: string; label: string; hint?: string };
type L10n = Record<string, string>;
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
const EN_HINT = "Tiếng Anh (không bắt buộc)";

/** Nhãn thân thiện hơn cho vài trường kỹ thuật */
const labelOf = (f: Field) => (f.key === "_anchor" ? "Điểm nhảy tới" : f.label);
const helpOf = (f: Field) => (f.key === "_anchor" ? "Để liên kết tới phần này, ví dụ #lien-he" : f.help);

/** Hai ô vi / en */
export function LangInputs({ value, onChange, long, mono, max, label }: { value: unknown; onChange: (v: L10n) => void; long?: boolean; mono?: boolean; max?: number; label: string }) {
  const v = (value && typeof value === "object" ? value : {}) as L10n;
  return (
    <div className="grid gap-2">
      {(["vi", "en"] as const).map((l) => (
        <div key={l} className="flex items-start gap-2">
          <span className="lang-tag mt-3 shrink-0">{l}</span>
          {long
            ? <textarea className={cx("input min-w-0 flex-1", mono && "font-mono text-[13px]")} rows={mono ? 8 : 3} maxLength={max} value={v[l] ?? ""} placeholder={l === "en" ? EN_HINT : ""} aria-label={`${label} (${l})`} onChange={(e) => onChange({ ...v, [l]: e.target.value })} />
            : <input className="input min-w-0 flex-1" maxLength={max} value={v[l] ?? ""} placeholder={l === "en" ? EN_HINT : ""} aria-label={`${label} (${l})`} onChange={(e) => onChange({ ...v, [l]: e.target.value })} />}
        </div>
      ))}
    </div>
  );
}

export function MediaField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const src = value ? mediaUrl(value) : null;
  return (
    <div className="flex items-center gap-3">
      {src
        ? <img src={src} alt="" className="size-16 shrink-0 rounded-[10px] bg-fill object-cover" />
        : <div className="grid size-16 shrink-0 place-items-center rounded-[10px] bg-fill text-muted"><ImageIcon size={22} /></div>}
      <Btn onClick={() => setOpen(true)}>{value ? "Đổi ảnh" : "Chọn ảnh"}</Btn>
      {value && <button type="button" aria-label="Bỏ ảnh" className="grid size-11 place-items-center rounded-xl text-danger active:bg-fill" onClick={() => { haptic("tap"); onChange(""); }}><X size={18} /></button>}
      <MediaPick open={open} onClose={() => setOpen(false)} current={value} onPick={(m) => onChange(m.key)} />
    </div>
  );
}

function Pick({ f, value, options, onChange }: { f: Field; value: string; options: Opt[]; onChange: (v: string) => void }) {
  const opts = f.required || f.type === "select" ? options : [{ value: "", label: "Không chọn" }, ...options];
  return <Select label={labelOf(f)} value={value} options={opts} onChange={onChange} placeholder="Chưa chọn" />;
}

function ListInput({ f, value, onChange, collections }: { f: Field; value: Record<string, unknown>[]; onChange: (v: unknown) => void; collections: Opt[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const sub = f.item ?? [];
  const max = f.maxItems ?? 50;
  const name = (it: Record<string, unknown>, i: number) => {
    for (const s of sub) {
      if (s.type === "media") continue;
      const v = it[s.key];
      const t = typeof v === "string" ? v : v && typeof v === "object" ? (v as L10n).vi || (v as L10n).en || "" : "";
      if (t) return t.slice(0, 50);
    }
    return `Mục ${i + 1}`;
  };
  const setItem = (i: number, k: string, v: unknown) => onChange(value.map((it, j) => (j === i ? { ...it, [k]: v } : it)));
  const move = (i: number, d: -1 | 1) => { const a = [...value]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; onChange(a); setOpen(j); };
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      {value.map((it, i) => (
        <div key={i} className="border-b border-line last:border-b-0">
          <button type="button" className="flex min-h-11 w-full items-center gap-2 px-3 text-left" aria-expanded={open === i} onClick={() => { haptic("tap"); setOpen(open === i ? null : i); }}>
            <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{name(it, i)}</span>
            <ChevronRight size={16} className={cx("shrink-0 text-muted transition-transform", open === i && "rotate-90")} />
          </button>
          {open === i && (
            <div className="grid gap-3 px-3 pb-3">
              {sub.map((s) => <FieldRow key={s.key} f={s} value={it[s.key]} onChange={(v) => setItem(i, s.key, v)} collections={collections} />)}
              <div className="flex flex-wrap gap-2">
                <Btn icon={ArrowUp} disabled={i === 0} onClick={() => move(i, -1)}>Lên</Btn>
                <Btn icon={ArrowDown} disabled={i === value.length - 1} onClick={() => move(i, 1)}>Xuống</Btn>
                <Btn kind="danger" icon={Trash2} onClick={async () => { if (await confirmTg("Xoá mục này?")) { onChange(value.filter((_, j) => j !== i)); setOpen(null); } }}>Xoá</Btn>
              </div>
            </div>
          )}
        </div>
      ))}
      <button type="button" disabled={value.length >= max} className="flex min-h-11 w-full items-center justify-center gap-2 text-[15px] font-semibold text-[var(--link)] disabled:opacity-40"
        onClick={() => { haptic("tap"); onChange([...value, defaultData(sub)]); setOpen(value.length); }}>
        <Plus size={16} /> Thêm mục ({value.length}/{max})
      </button>
    </div>
  );
}

export function FieldInput({ f, value, onChange, collections = [] }: { f: Field; value: unknown; onChange: (v: unknown) => void; collections?: Opt[] }) {
  switch (f.type) {
    case "text": return <input className="input" value={String(value ?? "")} maxLength={500} onChange={(e) => onChange(e.target.value)} aria-label={labelOf(f)} />;
    case "url": return <input className="input" value={String(value ?? "")} inputMode="url" autoCapitalize="none" autoCorrect="off" placeholder="Ví dụ: /lien-he" onChange={(e) => onChange(e.target.value)} aria-label={labelOf(f)} />;
    case "l10n": return <LangInputs label={f.label} value={value} onChange={onChange} />;
    case "l10n_long": return <LangInputs label={f.label} value={value} onChange={onChange} long />;
    case "markdown": return <LangInputs label={f.label} value={value} onChange={onChange} long mono />;
    case "media": return <MediaField value={String(value ?? "")} onChange={onChange} />;
    case "number": return <input className="input" type="number" inputMode="decimal" min={f.min} max={f.max} value={Number(value ?? f.default ?? 0)} onChange={(e) => onChange(Number(e.target.value))} aria-label={f.label} />;
    case "toggle": return null;
    case "color": return <input className="input !p-1" type="color" value={String(value || "#000000")} onChange={(e) => onChange(e.target.value)} aria-label={f.label} />;
    case "select": {
      const options = f.options ?? [];
      const cur = String(value ?? f.default ?? "");
      if (options.length <= 4) {
        return (
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={labelOf(f)}>
            {options.map((o) => (
              <button key={o.value} type="button" role="radio" aria-checked={cur === o.value} onClick={() => { haptic("tap"); onChange(o.value); }}
                className={cx("min-h-11 rounded-xl px-3.5 text-[14px] font-medium", cur === o.value ? "bg-accent text-[var(--accent-ink)]" : "bg-fill text-ink")}>{o.label}</button>
            ))}
          </div>
        );
      }
      return <Pick f={f} value={cur} options={options} onChange={onChange} />;
    }
    case "collection": return <Pick f={f} value={String(value ?? "")} options={collections} onChange={onChange} />;
    case "list": return <ListInput f={f} value={(Array.isArray(value) ? value : []) as Record<string, unknown>[]} onChange={onChange} collections={collections} />;
  }
}

/** Một trường có nhãn + giải thích */
export function FieldRow({ f, value, onChange, collections }: { f: Field; value: unknown; onChange: (v: unknown) => void; collections?: Opt[] }) {
  if (f.type === "toggle") {
    return <div className="-mx-3.5"><Switch on={!!value} onChange={onChange} label={labelOf(f)} sub={helpOf(f)} /></div>;
  }
  return (
    <div className="grid gap-1.5">
      <span className="px-0.5 text-[13px] font-semibold text-muted">{labelOf(f)}{f.required && <span className="text-danger"> *</span>}</span>
      <FieldInput f={f} value={value} onChange={onChange} collections={collections} />
      {helpOf(f) && <span className="px-0.5 text-[12px] text-muted">{helpOf(f)}</span>}
    </div>
  );
}

/** Nhóm gập (Nâng cao) */
export function Collapse({ title, children }: { title: ReactNode; children: ReactNode }) {
  const [on, setOn] = useState(false);
  return (
    <div className="mb-4 rounded-[14px] bg-paper px-3.5">
      <button type="button" aria-expanded={on} className="flex min-h-12 w-full items-center justify-between gap-2 text-left" onClick={() => { haptic("tap"); setOn((v) => !v); }}>
        <b className="text-[15px] font-semibold">{title}</b>
        <ChevronRight size={16} className={cx("text-muted transition-transform", on && "rotate-90")} />
      </button>
      {on && <div className="grid gap-3.5 pb-3.5">{children}</div>}
    </div>
  );
}
