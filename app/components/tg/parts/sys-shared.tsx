// Phần dùng chung cho các màn hệ thống (Người dùng, Tính năng, Giao diện) của app Telegram.
import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import type { Field } from "~/blocks/defs";
import { useTg } from "../core";
import { Btn, Select, Sheet, Switch } from "../ui";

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

/** Mật khẩu ngẫu nhiên đủ mạnh (≥ 10 ký tự, có chữ và số) */
export function genPassword(n = 14) {
  const L = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ", D = "23456789", ALL = L + D;
  const buf = new Uint32Array(n);
  crypto.getRandomValues(buf);
  const out = Array.from(buf, (x, i) => { const s = i === 0 ? D : i === 1 ? L : ALL; return s[x % s.length]; });
  for (let i = out.length - 1; i > 0; i--) { const j = buf[i] % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join("");
}

/** Bảng hiện một lần (mật khẩu tạm) kèm nút sao chép */
export function SecretSheet({ open, title, secret, note, onClose }: { open: boolean; title: string; secret: string; note: string; onClose: () => void }) {
  const { say } = useTg();
  const [done, setDone] = useState(false);
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="grid gap-3 p-4">
        <div className="select-all break-all rounded-xl border border-dashed border-accent bg-fill p-3 font-mono text-[14px]">{secret}</div>
        <p className="text-[13px] text-muted">{note}</p>
        <Btn full icon={done ? Check : Copy} onClick={async () => { const ok = await copyText(secret); setDone(ok); say(ok ? "Đã sao chép" : "Không sao chép được", ok ? "ok" : "error"); }}>{done ? "Đã sao chép" : "Sao chép"}</Btn>
        <Btn full kind="primary" onClick={onClose}>Tôi đã lưu lại, đóng</Btn>
      </div>
    </Sheet>
  );
}

/** Một trường cài đặt sinh từ định nghĩa (tiện ích). Hỗ trợ các kiểu đơn giản mà máy chủ nhận. */
export function SettingRow({ f, value, onChange }: { f: Field; value: unknown; onChange: (v: unknown) => void }) {
  if (f.type === "toggle") return <Switch on={!!value} onChange={onChange} label={f.label} sub={f.help} />;
  let input: ReactNode;
  switch (f.type) {
    case "number":
      input = <input className="input" type="number" inputMode="decimal" min={f.min} max={f.max} value={String(value ?? f.default ?? 0)} onChange={(e) => onChange(Number(e.target.value))} />;
      break;
    case "color":
      input = <input type="color" className="h-11 w-full cursor-pointer rounded-xl border border-line bg-transparent p-0.5" value={String(value || "#000000")} onChange={(e) => onChange(e.target.value)} />;
      break;
    case "select":
      input = <Select label={f.label} value={String(value ?? f.default ?? "")} onChange={onChange} options={f.options ?? []} />;
      break;
    default: {
      const isStr = value === undefined || value === null || typeof value === "string";
      const email = /(Address|To)$/.test(f.key);
      input = <input className="input" value={isStr ? String(value ?? "") : ""} inputMode={f.type === "url" ? "url" : email ? "email" : undefined} autoCapitalize="off"
        onChange={(e) => onChange(e.target.value)} placeholder={f.type === "url" ? "Ví dụ: /lien-he" : ""} />;
    }
  }
  return (
    <label className="grid gap-1.5 px-3.5 py-2.5">
      <span className="text-[13px] font-semibold text-muted">{f.label}{f.required && " *"}</span>
      {input}
      {f.help && <span className="text-[12px] text-muted">{f.help}</span>}
    </label>
  );
}
