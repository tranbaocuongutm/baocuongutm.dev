// Hiểu thời gian viết kiểu nói chuyện (giờ VN): "20h", "mai 8h30", "15/12 9:00", "+2h", "30 phút nữa", "mỗi ngày 8h"…
// Trả về thời điểm (giây Unix), kiểu lặp và phần chữ còn lại (dùng làm tên việc).
export type Repeat = "daily" | "weekly" | "monthly" | null;
export type When = { at: number; repeat: Repeat; rest: string };

const OFF = 7 * 3600; // UTC+7, không có giờ mùa hè

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

/** Giờ VN → giây Unix */
const vn = (y: number, mo: number, d: number, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h, mi) / 1000 - OFF;

export function parseWhen(input: string, now = Math.floor(Date.now() / 1000)): When | null {
  // Tìm trên bản bỏ dấu nhưng cắt chữ trên bản gốc (cùng độ dài sau khi bỏ dấu tổ hợp → dùng chỉ số trên bản đã chuẩn hoá NFC)
  const src = input.normalize("NFC");
  const f = fold(src);
  if (f.length !== src.length) return parseFolded(f, f, now); // hiếm: ký tự lạ làm lệch độ dài → trả chữ bỏ dấu
  return parseFolded(f, src, now);
}

function parseFolded(f: string, src: string, now: number): When | null {
  const cut: [number, number][] = [];
  const take = (m: RegExpExecArray | null) => { if (m) cut.push([m.index, m.index + m[0].length]); return m; };
  const local = new Date((now + OFF) * 1000);
  let Y = local.getUTCFullYear(), M = local.getUTCMonth() + 1, D = local.getUTCDate();
  let H: number | null = null, MI = 0, dayGiven = false;
  let repeat: Repeat = null;

  // Tương đối: +30p, +2h, +1d, "30 phut nua", "2 tieng nua", "3 ngay nua"
  const rel = take(/(?:^|\s)\+\s*(\d+)\s*(p|m|phut|h|g|gio|tieng|d|ngay)\b|(?:^|\s)(?:sau\s+)?(\d+)\s*(phut|tieng|gio|ngay)\s*nua\b/.exec(f));
  if (rel) {
    const n = +(rel[1] ?? rel[3]); const u = rel[2] ?? rel[4];
    const sec = /^(p|m|phut)$/.test(u) ? 60 : /^(h|g|gio|tieng)$/.test(u) ? 3600 : 86400;
    return { at: now + n * sec, repeat: null, rest: rest(src, cut) };
  }

  // Lặp lại
  if (take(/(?:^|\s)(?:moi|hang)\s+ngay\b|(?:^|\s)daily\b/.exec(f))) repeat = "daily";
  else if (take(/(?:^|\s)(?:moi|hang)\s+tuan\b|(?:^|\s)weekly\b/.exec(f))) repeat = "weekly";
  else if (take(/(?:^|\s)(?:moi|hang)\s+thang\b|(?:^|\s)monthly\b/.exec(f))) repeat = "monthly";

  // Ngày: dd/mm(/yyyy)
  const dm = take(/(?:^|\s)(?:ngay\s+)?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/.exec(f));
  if (dm) {
    D = +dm[1]; M = +dm[2]; if (dm[3]) Y = dm[3].length === 2 ? 2000 + +dm[3] : +dm[3]; dayGiven = true;
    if (D < 1 || D > 31 || M < 1 || M > 12) return null;
  } else {
    const rd = take(/(?:^|\s)(ngay\s+mai|sang\s+mai|chieu\s+mai|toi\s+mai|(?<!(?:chi|anh|em|co|ban|ong|ba|chu|bac|di|cau|thay)\s)mai|ngay\s+mot|ngay\s+kia|hom\s+nay|toi\s+nay)\b/.exec(f));
    if (rd) {
      const w = rd[1];
      const add = /mot|kia/.test(w) ? 2 : /mai/.test(w) ? 1 : 0;
      const t = new Date(Date.UTC(Y, M - 1, D + add)); Y = t.getUTCFullYear(); M = t.getUTCMonth() + 1; D = t.getUTCDate(); dayGiven = true;
      if (/sang/.test(w)) H = 8; if (/chieu/.test(w)) H = 14; if (/toi/.test(w)) H = 20;
    } else {
      // Thứ trong tuần: "thu 2".."thu 7", "chu nhat", "cn"
      const wd = take(/(?:^|\s)(?:thu\s*([2-7])|(chu\s*nhat|cn))\b/.exec(f));
      if (wd) {
        const target = wd[2] ? 0 : +wd[1] - 1; // JS: 0 = CN, 1 = T2
        const cur = local.getUTCDay();
        let add = (target - cur + 7) % 7; if (add === 0) add = 7;
        const t = new Date(Date.UTC(Y, M - 1, D + add)); Y = t.getUTCFullYear(); M = t.getUTCMonth() + 1; D = t.getUTCDate(); dayGiven = true;
      }
    }
  }

  // Giờ: 20:30, 20h, 20h30, 8 gio, 8g15, "8h sang", "8h toi"
  const hm = take(/(?:^|\s)(?:luc\s+)?(\d{1,2})(?::(\d{2})|\s*(?:h|g|gio)\s*(\d{2})?)(?:\s*(sang|trua|chieu|toi|dem))?(?=\s|$|[,.!?])/.exec(f));
  if (hm) {
    H = +hm[1]; MI = +(hm[2] ?? hm[3] ?? 0);
    const part = hm[4];
    if (part && /chieu|toi/.test(part) && H < 12) H += 12;
    if (part === "trua" && H < 5) H += 12; // 1h trưa = 13h, 11h trưa giữ nguyên
    if (part === "dem") { if (H === 12) H = 0; else if (H >= 7) H += 12; } // 11h đêm = 23h, 2h đêm giữ nguyên
    if (H > 23 || MI > 59) return null;
  }

  if (H === null && !dayGiven && !repeat) return null; // không có thông tin thời gian
  if (H === null) H = 8; // chỉ có ngày → 8 giờ sáng
  let at = vn(Y, M, D, H, MI);
  if (new Date((at + OFF) * 1000).getUTCDate() !== D) return null; // 31/02…
  if (at <= now) {
    if (dm && !dm[3]) at = vn(Y + 1, M, D, H, MI); // ngày đã qua trong năm → năm sau
    else if (!dayGiven || repeat) at += repeat === "weekly" ? 7 * 86400 : 86400; // giờ đã qua hôm nay → ngày mai
    else return null;
  }
  return { at, repeat, rest: rest(src, cut) };
}

function rest(src: string, cut: [number, number][]) {
  const merged: [number, number][] = [];
  for (const [a, b] of [...cut].sort((x, y) => x[0] - y[0])) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else merged.push([a, b]);
  }
  let s = src;
  for (const [a, b] of merged.reverse()) s = s.slice(0, a) + " " + s.slice(b);
  return s.replace(/\s+/g, " ").replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, "").trim();
}

/** Thời điểm lặp kế tiếp sau `at` */
export function nextRepeat(at: number, repeat: Repeat, now = Math.floor(Date.now() / 1000)) {
  if (!repeat) return null;
  let t = at;
  while (t <= now) {
    if (repeat === "daily") t += 86400;
    else if (repeat === "weekly") t += 7 * 86400;
    else {
      // Cộng 1 tháng, giữ ngày (31/1 → 28/2, không trôi sang 3/3)
      const d = new Date((t + OFF) * 1000), day = d.getUTCDate();
      d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1);
      d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
      t = d.getTime() / 1000 - OFF;
    }
  }
  return t;
}
