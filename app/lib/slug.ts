// Thư viện slug dùng chung cho mọi nơi đặt tên: đường dẫn bài/trang/poster, danh mục, thẻ, tên tệp ảnh, neo #.
// Chạy được ở Worker, trình duyệt và Node (scripts/) — không phụ thuộc gói ngoài, không cú pháp TS cần biên dịch.
//
// Quy tắc (chặt chẽ, an toàn cho trình duyệt và máy tìm kiếm):
//  • Chuẩn hoá Unicode trước (NFC) để cùng một chữ gõ bằng Unikey/VNI/macOS (dựng sẵn hay tổ hợp) cho cùng kết quả.
//  • Bỏ dấu tiếng Việt (ă â ê ô ơ ư + 5 dấu thanh), đ/Đ → d, ký tự Latin đặc biệt (ß æ ø œ…) → ASCII.
//  • Xoá ký tự vô hình hay bị "chèn" khi dán (zero-width, BOM, soft hyphen, NBSP, ký tự điều khiển).
//  • Chỉ còn [a-z0-9] nối bằng MỘT dấu "-", không "-" ở đầu/cuối, không "--".
//  • Cắt ở ranh giới từ, không để nửa chữ; có giới hạn độ dài.

const MARKS = /[̀-ͯ᪰-᫿᷀-᷿⃐-⃿︠-︯]/g;
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f­͏؜ᅟᅠ឴឵᠋-᠏​-‏‪-‮⁠-⁯ㅤ︀-️﻿ﾠ]/g;
const SPECIAL: Record<string, string> = {
  đ: "d", Đ: "d", ð: "d", Ð: "d", ß: "ss", æ: "ae", Æ: "ae", œ: "oe", Œ: "oe", ø: "o", Ø: "o", ł: "l", Ł: "l", þ: "th", Þ: "th", ı: "i",
};

/** Bỏ dấu + chữ thường, giữ khoảng trắng và dấu câu (dùng cho tìm kiếm không dấu: "Đà Nẵng" ~ "da nang") */
export function fold(input: string): string {
  return String(input ?? "")
    .normalize("NFC")
    .replace(INVISIBLE, "")
    .replace(/[đĐðÐßæÆœŒøØłŁþÞı]/g, (c) => SPECIAL[c] ?? c)
    .normalize("NFD").replace(MARKS, "")
    .toLowerCase();
}

export type SlugOptions = { max?: number; fallback?: string; sep?: "-" | "_" };

/** "Mở quán cà phê nhỏ: cần bao nhiêu vốn?" → "mo-quan-ca-phe-nho-can-bao-nhieu-von" */
export function slugify(input: string, opts: SlugOptions = {}): string {
  const { max = 80, fallback = "", sep = "-" } = opts;
  let s = fold(input)
    .replace(/&/g, " va ")
    .replace(/['’`´]/g, "") // "don't" → "dont", không thành "don-t"
    .replace(/[^a-z0-9]+/g, sep)
    .replace(new RegExp(`^\\${sep}+|\\${sep}+$`, "g"), "");
  if (s.length > max) {
    const cut = s.slice(0, max + 1);
    const at = cut.lastIndexOf(sep);
    s = (at > max / 2 ? cut.slice(0, at) : s.slice(0, max)).replace(new RegExp(`\\${sep}+$`), "");
  }
  return s || fallback;
}

/** Slug hợp lệ: chỉ a-z 0-9 và "-" đơn, không ở đầu/cuối */
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const isSlug = (s: unknown, max = 100): s is string => typeof s === "string" && s.length <= max && SLUG_RE.test(s);

/** Đường dẫn hệ thống: trang con không được dùng để khỏi đè route */
export const RESERVED = new Set([
  "admin", "api", "media", "en", "vi", "blog", "chuyen-nganh", "khoa-hoc", "posters", "tag", "category", "search", "feed", "rss", "rss-xml",
  "sitemap", "sitemap-xml", "robots", "robots-txt", "llms", "llms-txt", "llms-full-txt", "indexnow-txt", "favicon", "assets",
  "login", "logout", "static", "cdn", "well-known",
]);

/** Slug cho trang con: tránh trùng đường dẫn hệ thống */
export const pageSlug = (input: string, fallback = "trang") => {
  const s = slugify(input, { fallback });
  return RESERVED.has(s) ? `${s}-trang` : s;
};

/** Thêm hậu tố -2, -3… cho tới khi chưa ai dùng */
export async function uniqueSlug(base: string, taken: (s: string) => boolean | Promise<boolean>, max = 80): Promise<string> {
  const b = slugify(base, { max: max - 4, fallback: "muc" });
  if (!(await taken(b))) return b;
  for (let n = 2; n < 1000; n++) if (!(await taken(`${b}-${n}`))) return `${b}-${n}`;
  return `${b}-${Date.now().toString(36)}`;
}

/** Tên tệp an toàn, thân thiện SEO: ("Ảnh quầy bar.JPEG") → "anh-quay-bar.jpg" */
export function fileName(input: string, ext?: string, max = 70): string {
  const m = /\.([a-z0-9]{2,5})$/i.exec(input);
  const e = (ext ?? m?.[1] ?? "").toLowerCase().replace(/^\./, "").replace(/^jpeg$/, "jpg");
  const base = slugify(m && !ext ? input.slice(0, -m[0].length) : input, { max, fallback: "tep" });
  return e ? `${base}.${e}` : base;
}

/** Neo # cho tiêu đề (bỏ markdown/HTML trước) */
export const anchorSlug = (heading: string) => slugify(heading.replace(/<[^>]+>|[*_`]/g, ""), { fallback: "muc" });
