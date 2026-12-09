// Thành phần dùng chung cho các phân hệ hệ thống của Mini App.
import { useState, type ReactNode } from "react";
import { Check, ChevronDown, ChevronRight, Copy, Plus, Search, Trash2 } from "lucide-react";
import { defaultData, type Field } from "~/blocks/defs";
import { mediaUrl } from "~/lib/media-url";
import { Sheet, haptic, useApp } from "../../kit";

export const CSS = `
.px-sw{display:flex;align-items:center;justify-content:center;min-width:48px;min-height:44px;flex:none}
.px-lbl{display:flex;flex-direction:column;gap:6px}.px-lbl>span{font-size:13px;font-weight:600}.px-lbl>small{color:var(--hint);font-size:12px;display:block}
.px-pick{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px;padding:10px 12px;border-radius:12px;background:var(--bg2);border:1px solid var(--sep);width:100%}
.px-pick span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.px-opt{display:flex;align-items:center;gap:10px;min-height:48px;padding:10px 14px;width:100%;border-bottom:1px solid var(--sep)}.px-opt:last-child{border:0}.px-opt .grow{flex:1;min-width:0}
.px-btn{min-height:44px}
.px-secret{font-family:ui-monospace,Menlo,monospace;font-size:14px;word-break:break-all;background:var(--bg2);border:1px dashed var(--acc);border-radius:12px;padding:12px;user-select:all}
.px-av{width:40px;height:40px;border-radius:50%;background:var(--bg2);color:var(--acc);display:grid;place-items:center;font-weight:700;flex:none}
.px-tl{position:relative;margin-left:8px;padding-left:18px;border-left:2px solid var(--sep);display:flex;flex-direction:column;gap:14px}
.px-tl>div{position:relative}.px-tl>div:before{content:"";position:absolute;left:-25px;top:5px;width:10px;height:10px;border-radius:50%;background:var(--acc);border:2px solid var(--bg2)}
.px-mono{font-family:ui-monospace,Menlo,monospace;font-size:12px;word-break:break-all}
.px-sec{display:flex;align-items:center;gap:12px;width:100%;min-height:56px;padding:12px 14px;border-bottom:1px solid var(--sep)}.px-sec:last-child{border:0}.px-sec svg.lead{color:var(--acc);flex:none}
.px-colors{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.px-color{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;color:var(--hint)}
.px-color input[type=color]{width:100%;height:44px;padding:2px;border-radius:12px;cursor:pointer}
.px-prev{border-radius:14px;padding:12px;border:1px solid rgba(127,127,127,.25)}
.px-range{display:flex;align-items:center;gap:10px}.px-range input{padding:0;height:32px;background:none;border:0}
.px-dots{display:flex;gap:4px}.px-dots i{width:14px;height:14px;border-radius:50%;border:1px solid rgba(127,127,127,.3);display:block}
.px-sub{padding:0 14px 12px;display:flex;flex-direction:column;gap:12px}
.px-thumb{width:48px;height:48px;border-radius:10px;object-fit:cover;background:var(--bg2);flex:none}
.px-tag{display:inline-flex;align-items:center;gap:4px;font-size:11px;padding:2px 8px;border-radius:999px;background:var(--bg2);color:var(--hint);font-style:normal;white-space:nowrap}
.px-tag.ok{color:#18a957}.px-tag.bad{color:var(--red)}.px-tag.warn{color:#e6a700}
`;
export const Css = () => <style>{CSS}</style>;

export const errText = (e: unknown) => (e instanceof Error ? e.message : "Có lỗi xảy ra, thử lại nhé.");

/** Chạy thao tác: báo lỗi có nút Thử lại, báo thành công. Trả về undefined nếu lỗi. */
export function useRun() {
  const { say } = useApp();
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> => {
    setBusy(true);
    try { const r = await fn(); haptic("ok"); if (ok) say(ok); return r; }
    catch (e) { haptic("err"); say(errText(e), "error", () => void run(fn, ok)); return undefined; }
    finally { setBusy(false); }
  };
  return { busy, run };
}

export async function copyText(t: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* thử cách cũ */ }
  try {
    const a = document.createElement("textarea");
    a.value = t; a.style.position = "fixed"; a.style.opacity = "0";
    document.body.appendChild(a); a.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(a);
    return ok;
  } catch { return false; }
}

/** Khung hiển thị bí mật một lần (mật khẩu tạm, mã API) kèm nút sao chép */
export function SecretBox({ title, secret, note, close }: { title: string; secret: string; note: string; close: () => void }) {
  const { say } = useApp();
  const [done, setDone] = useState(false);
  return (
    <Sheet close={close}>
      <h3>{title}</h3>
      <div className="px-secret">{secret}</div>
      <p className="hint small" style={{ margin: 0 }}>{note}</p>
      <button className="btn px-btn" onClick={async () => { const ok = await copyText(secret); setDone(ok); say(ok ? "Đã sao chép" : "Không sao chép được, hãy giữ và chọn văn bản", ok ? "success" : "error"); }}>
        {done ? <Check size={16} /> : <Copy size={16} />} {done ? "Đã sao chép" : "Sao chép"}
      </button>
      <button className="ghost px-btn" onClick={close}>Tôi đã lưu lại, đóng</button>
    </Sheet>
  );
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className="px-sw" onClick={() => { haptic("tap"); onChange(!on); }}>
      <span className={`sw ${on ? "on" : ""}`} />
    </button>
  );
}

export type Opt = { value: string; label: string; hint?: string };
/** Ô chọn → bottom sheet; > 5 lựa chọn có ô tìm */
export function Pick({ value, options, onChange, title, placeholder = "Chọn…", disabled }: { value: string; options: Opt[]; onChange: (v: string) => void; title: string; placeholder?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const cur = options.find((o) => o.value === value);
  const list = q.trim() ? options.filter((o) => (o.label + " " + (o.hint ?? "")).toLowerCase().includes(q.trim().toLowerCase())) : options;
  return (
    <>
      <button type="button" className="px-pick" disabled={disabled} onClick={() => { setQ(""); setOpen(true); }} aria-label={title}>
        <span className={cur ? "" : "hint"}>{cur?.label ?? placeholder}</span><ChevronDown size={16} className="hint" />
      </button>
      {open && (
        <Sheet close={() => setOpen(false)}>
          <h3>{title}</h3>
          {options.length > 5 && <label className="search"><Search size={16} className="hint" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm…" aria-label="Tìm" /></label>}
          <div className="list">
            {list.map((o) => (
              <button key={o.value} className="px-opt" onClick={() => { haptic("tap"); onChange(o.value); setOpen(false); }}>
                <span className="grow"><span style={{ display: "block" }}>{o.label}</span>{o.hint && <small className="hint">{o.hint}</small>}</span>
                {o.value === value && <Check size={18} className="accent" />}
              </button>
            ))}
            {!list.length && <p className="hint pad">Không có kết quả.</p>}
          </div>
        </Sheet>
      )}
    </>
  );
}

export function Lbl({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return <label className="px-lbl"><span>{label}</span>{children}{help && <small>{help}</small>}</label>;
}

// ───────── Form sinh từ định nghĩa trường (khối thư viện, cài đặt tiện ích) ─────────
type L10n = { vi?: string; en?: string };
export type FieldOpts = { collections?: Opt[] };

function L10nIn({ value, onChange, long, mono }: { value: unknown; onChange: (v: L10n) => void; long?: boolean; mono?: boolean }) {
  const v = (value && typeof value === "object" ? value : {}) as L10n;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {(["vi", "en"] as const).map((l) => (
        <div key={l} className="inrow nowrap" style={{ alignItems: "flex-start" }}>
          <span className="px-tag" style={{ marginTop: 12 }}>{l}</span>
          {long
            ? <textarea rows={mono ? 7 : 3} value={v[l] ?? ""} onChange={(e) => onChange({ ...v, [l]: e.target.value })} placeholder={l === "en" ? "English (trống = dùng tiếng Việt)" : ""} style={mono ? { fontFamily: "ui-monospace,Menlo,monospace", fontSize: 13 } : undefined} />
            : <input value={v[l] ?? ""} onChange={(e) => onChange({ ...v, [l]: e.target.value })} placeholder={l === "en" ? "English (trống = dùng tiếng Việt)" : ""} />}
        </div>
      ))}
    </div>
  );
}

function ListIn({ f, value, onChange, opts }: { f: Field; value: unknown; onChange: (v: unknown) => void; opts: FieldOpts }) {
  const items = (Array.isArray(value) ? value : []) as Record<string, unknown>[];
  const [open, setOpen] = useState<number | null>(null);
  const label = (it: Record<string, unknown>, i: number) => {
    const first = f.item?.[0];
    const v = first ? it[first.key] : null;
    const s = typeof v === "string" ? v : v && typeof v === "object" ? (v as L10n).vi || (v as L10n).en : "";
    return s || `Mục ${i + 1}`;
  };
  return (
    <div className="list">
      {items.map((it, i) => (
        <div key={i} style={{ borderBottom: "1px solid var(--sep)" }}>
          <div className="inrow nowrap" style={{ padding: "0 8px 0 14px", minHeight: 48 }}>
            <button type="button" className="grow" style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 }} onClick={() => setOpen(open === i ? null : i)}>
              {open === i ? <ChevronDown size={16} /> : <ChevronRight size={16} />}<span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label(it, i)}</span>
            </button>
            <button type="button" className="del" aria-label="Xoá mục" onClick={() => { onChange(items.filter((_, j) => j !== i)); setOpen(null); }}><Trash2 size={17} /></button>
          </div>
          {open === i && <div className="px-sub">{f.item?.map((sf) => <FieldRow key={sf.key} f={sf} value={it[sf.key]} opts={opts} onChange={(v) => onChange(items.map((x, j) => (j === i ? { ...x, [sf.key]: v } : x)))} />)}</div>}
        </div>
      ))}
      {(!f.maxItems || items.length < f.maxItems) && (
        <button type="button" className="px-opt" style={{ color: "var(--link)", fontWeight: 600 }} onClick={() => { onChange([...items, defaultData(f.item ?? [])]); setOpen(items.length); }}><Plus size={16} /> Thêm mục</button>
      )}
    </div>
  );
}

export function FieldInput({ f, value, onChange, opts = {} }: { f: Field; value: unknown; onChange: (v: unknown) => void; opts?: FieldOpts }) {
  switch (f.type) {
    case "text": case "url":
      return <input value={String(value ?? "")} inputMode={f.type === "url" ? "url" : undefined} onChange={(e) => onChange(e.target.value)} placeholder={f.type === "url" ? "https://… hoặc /duong-dan" : ""} />;
    case "l10n": return <L10nIn value={value} onChange={onChange} />;
    case "l10n_long": return <L10nIn value={value} onChange={onChange} long />;
    case "markdown": return <L10nIn value={value} onChange={onChange} long mono />;
    case "number": return <input type="number" inputMode="decimal" min={f.min} max={f.max} value={String(value ?? f.default ?? 0)} onChange={(e) => onChange(Number(e.target.value))} />;
    case "toggle": return <Switch on={!!value} onChange={onChange} label={f.label} />;
    case "color": return <input type="color" value={String(value || "#000000")} onChange={(e) => onChange(e.target.value)} style={{ height: 44, padding: 2 }} />;
    case "select": case "collection": {
      const options = f.type === "collection" ? opts.collections ?? [] : f.options ?? [];
      if (f.type === "select" && options.length <= 4)
        return <div className="seg" style={{ marginBottom: 0 }}>{options.map((o) => <button type="button" key={o.value} className={String(value ?? f.default) === o.value ? "on" : ""} onClick={() => onChange(o.value)}>{o.label}</button>)}</div>;
      return <Pick title={f.label} value={String(value ?? "")} options={f.required ? options : [{ value: "", label: "— Không chọn —" }, ...options]} onChange={onChange} />;
    }
    case "media":
      return (
        <div className="inrow nowrap">
          {value ? <img className="px-thumb" src={mediaUrl(String(value)) ?? ""} alt="" /> : null}
          <input value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} placeholder="Khoá ảnh (xem ở Thư viện ảnh)" />
        </div>
      );
    case "list": return <ListIn f={f} value={value} onChange={onChange} opts={opts} />;
  }
}

export function FieldRow({ f, value, onChange, opts }: { f: Field; value: unknown; onChange: (v: unknown) => void; opts?: FieldOpts }) {
  if (f.type === "toggle")
    return <div className="inrow between"><div className="grow"><b style={{ fontSize: 14 }}>{f.label}</b>{f.help && <small className="hint">{f.help}</small>}</div><FieldInput f={f} value={value} onChange={onChange} opts={opts} /></div>;
  return <div className="px-lbl"><span>{f.label}{f.required && <span className="late"> *</span>}</span><FieldInput f={f} value={value} onChange={onChange} opts={opts} />{f.help && <small>{f.help}</small>}</div>;
}

/** Tạo mật khẩu ngẫu nhiên đủ mạnh (≥ 10 ký tự, có chữ và số) */
export function genPassword(n = 14) {
  const L = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ", D = "23456789", ALL = L + D;
  const buf = new Uint32Array(n);
  crypto.getRandomValues(buf);
  const out = Array.from(buf, (x, i) => (i === 0 ? D : i === 1 ? L : ALL)[x % (i === 0 ? D.length : i === 1 ? L.length : ALL.length)]);
  for (let i = out.length - 1; i > 0; i--) { const j = buf[i] % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join("");
}
