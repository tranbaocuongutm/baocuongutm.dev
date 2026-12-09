// Thời gian dùng chung toàn hệ thống — một chuẩn duy nhất:
//   • Lưu trữ: số giây Unix (UTC) trong D1.
//   • Hiển thị: "dd/mm/yyyy hh:mm" (24 giờ), luôn theo giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+07:00).
//   • Máy đọc (datetime=, JSON-LD, sitemap, Open Graph): ISO 8601 có múi giờ "+07:00".
// Việt Nam không đổi giờ mùa hè nên cộng cố định 7 giờ: kết quả giống hệt nhau ở máy chủ, trình duyệt
// (bất kể máy người xem đặt múi giờ nào) và Node — không lệch khi hydrate, không phụ thuộc phiên bản ICU.

export const TIME_ZONE = "Asia/Ho_Chi_Minh";
export const TZ_OFFSET = "+07:00";
const OFFSET_S = 7 * 3600;
const p2 = (n: number) => String(n).padStart(2, "0");

type TS = number | null | undefined;

/** Giây Unix hiện tại */
export const nowTs = () => Math.floor(Date.now() / 1000);

/** Tách các thành phần ngày giờ theo giờ Việt Nam */
export function vnParts(ts: number) {
  const d = new Date((ts + OFFSET_S) * 1000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(), wd: d.getUTCDay() };
}

/** 08/12/2026 14:30 */
export function fmtDateTime(ts: TS, empty = "—") {
  if (!ts) return empty;
  const t = vnParts(ts);
  return `${p2(t.d)}/${p2(t.m)}/${t.y} ${p2(t.h)}:${p2(t.mi)}`;
}
/** 08/12/2026 */
export function fmtDay(ts: TS, empty = "—") {
  if (!ts) return empty;
  const t = vnParts(ts);
  return `${p2(t.d)}/${p2(t.m)}/${t.y}`;
}
/** 14:30 hoặc 14:30:05 */
export function fmtClock(ts: TS, seconds = false, empty = "—") {
  if (!ts) return empty;
  const t = vnParts(ts);
  return `${p2(t.h)}:${p2(t.mi)}${seconds ? `:${p2(t.s)}` : ""}`;
}

/** 2026-12-08T14:30:00+07:00 — cho <time dateTime>, JSON-LD, sitemap, article:published_time */
export function isoVN(ts: number) {
  const t = vnParts(ts);
  return `${t.y}-${p2(t.m)}-${p2(t.d)}T${p2(t.h)}:${p2(t.mi)}:${p2(t.s)}${TZ_OFFSET}`;
}

/** RSS (RFC 822): Tue, 08 Dec 2026 14:30:00 +0700 */
export function rfc822VN(ts: number) {
  const t = vnParts(ts);
  const W = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${W[t.wd]}, ${p2(t.d)} ${M[t.m - 1]} ${t.y} ${p2(t.h)}:${p2(t.mi)}:${p2(t.s)} +0700`;
}

const RE = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?\s*$/;

/** "08/12/2026 14:30" (giờ VN) → giây Unix; null nếu sai định dạng hoặc ngày không tồn tại (31/02…) */
export function parseVN(input: string | null | undefined): number | null {
  if (!input) return null;
  let m = RE.exec(input);
  // Chấp nhận thêm "2026-12-08T14:30" (ô datetime-local, API) — vẫn hiểu là giờ VN
  if (!m) { const i = /^\s*(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?\s*$/.exec(input); if (i) m = [i[0], i[3], i[2], i[1], i[4], i[5], i[6]] as unknown as RegExpExecArray; }
  if (!m) return null;
  const [d, mo, y, h = "0", mi = "0", s = "0"] = m.slice(1).map((x) => x ?? undefined) as string[];
  const D = +d, MO = +mo, Y = +y, H = +h, MI = +mi, S = +s;
  if (MO < 1 || MO > 12 || D < 1 || H > 23 || MI > 59 || S > 59) return null;
  const ms = Date.UTC(Y, MO - 1, D, H, MI, S);
  if (new Date(ms).getUTCDate() !== D) return null; // 31/02 → không hợp lệ
  return Math.floor(ms / 1000) - OFFSET_S;
}

/** Giá trị cho ô nhập "dd/mm/yyyy hh:mm" */
export const toInput = (ts: TS) => (ts ? fmtDateTime(ts) : "");

/** Ô nhập đang gõ dở → tự chèn "/", " ", ":" đúng vị trí: "081220261430" → "08/12/2026 14:30" */
export function maskDateTime(raw: string) {
  const d = raw.replace(/\D/g, "").slice(0, 12);
  const parts = [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8), d.slice(8, 10), d.slice(10, 12)];
  let out = parts[0];
  if (d.length > 2) out += "/" + parts[1];
  if (d.length > 4) out += "/" + parts[2];
  if (d.length > 8) out += " " + parts[3];
  if (d.length > 10) out += ":" + parts[4];
  return out;
}
