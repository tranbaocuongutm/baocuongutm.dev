import { useState } from "react";
import { maskDateTime, parseVN, toInput } from "~/lib/time";

// Ô nhập ngày giờ chuẩn của hệ thống: "dd/mm/yyyy hh:mm" theo giờ Việt Nam.
// Không dùng datetime-local gốc vì mỗi trình duyệt hiện một kiểu (mm/dd, AM/PM…).
// Bàn phím số trên điện thoại, tự chèn dấu "/", " ", ":"; gửi lên đúng chuỗi đang thấy, máy chủ đọc bằng parseVN().
export function DateTimeInput({ name, defaultValue, className = "", required, title }: { name: string; defaultValue?: number | null; className?: string; required?: boolean; title?: string }) {
  const [v, setV] = useState(toInput(defaultValue));
  const bad = v.length > 0 && (v.length < 16 || parseVN(v) === null);
  return (
    <input
      className={`input font-mono tabular-nums ${bad ? "!border-danger" : ""} ${className}`}
      name={name} value={v} required={required} title={title ?? "dd/mm/yyyy hh:mm (giờ Việt Nam)"}
      placeholder="dd/mm/yyyy hh:mm" inputMode="numeric" autoComplete="off" maxLength={16}
      aria-invalid={bad || undefined}
      onChange={(e) => setV(maskDateTime(e.target.value))}
    />
  );
}
