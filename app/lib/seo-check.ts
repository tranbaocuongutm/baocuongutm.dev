// Bảng kiểm SEO / AI-SEO cho bài viết — chấm ngay khi gõ, không gọi máy chủ.
import { faqs, wordCount, images, plainText, prose } from "./markdown";

export type SeoInput = { title: string; slug: string; excerpt?: string | null; body: string; seo_title?: string | null; seo_desc?: string | null };
export type SeoItem = { ok: boolean; label: string };

// Chữ tiếng Việt có thể ở dạng dấu dựng sẵn (NFC) hoặc dấu tách rời (NFD, hay gặp khi dán từ Mac/AI):
// nhìn giống hệt nhưng so chuỗi và đếm ký tự khác nhau → luôn chuẩn hoá NFC trước khi chấm.
const nfc = (s: string | null | undefined) => (s ?? "").normalize("NFC");
const OWN = /^https?:\/\/(www\.)?baocuongutm\.dev(?=[/?#:]|$)/i;
const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Bỏ khối code (``` … ``` và ~~~ … ~~~) để tiêu đề/link trong code không bị tính. */
const stripCode = (src: string) => src.replace(/^(```|~~~)[^\n]*\n[\s\S]*?(^\1[^\n]*$|(?![\s\S]))/gm, "");

/** Mọi URL tuyệt đối trong bài: link markdown (không tính ảnh), <autolink>, URL để trần, link tham chiếu [1]: … */
function absLinks(src: string) {
  const out: string[] = [];
  const noImg = src.replace(/!\[[^\]]*\]\([^)]*\)/g, " ");
  for (const m of noImg.matchAll(/\]\(\s*<?(https?:\/\/[^\s)>]+)/gi)) out.push(m[1]);
  for (const m of noImg.matchAll(/<(https?:\/\/[^\s>]+)>/gi)) out.push(m[1]);
  for (const m of noImg.matchAll(/^\s{0,3}\[[^\]]+\]:\s*<?(https?:\/\/\S+?)>?(\s|$)/gim)) out.push(m[1]);
  // URL để trần (GFM tự biến thành link) — bỏ những URL đã nằm trong cú pháp link ở trên
  const bare = noImg.replace(/\]\([^)]*\)/g, " ").replace(/<https?:\/\/[^\s>]+>/gi, " ").replace(/^\s{0,3}\[[^\]]+\]:.*$/gm, " ");
  for (const m of bare.matchAll(/https?:\/\/[^\s<>()[\]]+/gi)) out.push(m[0]);
  return out;
}
/** Link nội bộ dạng đường dẫn tương đối: [x](/blog/…), [x][1] với [1]: /…  — không tính /media (ảnh, tệp). */
const relLinks = (src: string) => {
  const noImg = src.replace(/!\[[^\]]*\]\([^)]*\)/g, " ");
  return [
    ...[...noImg.matchAll(/\]\(\s*<?(\/[^\s)>]*)/g)].map((m) => m[1]),
    ...[...noImg.matchAll(/^\s{0,3}\[[^\]]+\]:\s*<?(\/\S*?)>?(\s|$)/gm)].map((m) => m[1]),
  ].filter((u) => !u.startsWith("//") && !/^\/media(\/|$)/.test(u));
};

/** Đoạn văn đầu tiên: bỏ qua tiêu đề, ảnh, trích dẫn, danh sách, bảng, đường kẻ, HTML. */
function firstParagraph(body: string) {
  const blocks = stripCode(body).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const p = blocks.find((b) => !/^(#|!\[|>|[-*+]\s|\d+[.)]\s|\||<|([-*_]\s*){3,}$)/.test(b)) ?? "";
  return plainText(p);
}

export function seoChecks(raw: SeoInput, hasCover: boolean): SeoItem[] {
  const t = { title: nfc(raw.title), slug: nfc(raw.slug).trim(), body: nfc(raw.body), seo_title: nfc(raw.seo_title), seo_desc: nfc(raw.seo_desc), excerpt: nfc(raw.excerpt) };
  const title = (t.seo_title || t.title).trim(), desc = (t.seo_desc || t.excerpt).trim();
  const tl = [...title].length, dl = [...desc].length;
  const body = stripCode(t.body);
  const nWords = wordCount(prose(t.body)), heads = (body.match(/^#{1,2}\s+\S/gm) ?? []).length, faq = faqs(t.body).length;

  // Đoạn đầu: chứa đủ 3 từ chính đầu tiên của tiêu đề (không cần đúng thứ tự, bỏ qua **, link…).
  const introWords = new Set(words(firstParagraph(t.body)));
  const keyOf = (s: string) => words(s.split(/[:—–|?]/)[0] ?? "").slice(0, 3);
  const keys = [keyOf(t.title), keyOf(t.seo_title)].filter((k) => k.length > 0);
  const introOk = introWords.size > 0 && keys.some((k) => k.every((w) => introWords.has(w)));

  const imgs = images(t.body), badAlt = imgs.filter((i) => [...i.alt.trim()].length < 8).length;
  const abs = absLinks(body);
  const internal = relLinks(body).length > 0 || abs.some((u) => OWN.test(u));
  const external = abs.some((u) => !OWN.test(u));

  const slugWhy = !t.slug ? "Chưa có đường dẫn bài" : !/^[a-z0-9-]+$/.test(t.slug) ? "Đường dẫn chỉ nên có chữ thường không dấu, số và dấu -" : t.slug.length > 75 ? `Đường dẫn hơi dài (${t.slug.length} ký tự), nên dưới 75` : "";

  return [
    { ok: tl >= 30 && tl <= 65, label: tl === 0 ? "Chưa có tiêu đề trên Google" : tl < 30 ? `Tiêu đề hơi ngắn (${tl} ký tự), nên viết rõ hơn` : tl > 65 ? `Tiêu đề hơi dài (${tl} ký tự), Google sẽ cắt bớt` : "Tiêu đề trên Google độ dài tốt" },
    { ok: dl >= 70 && dl <= 160, label: dl === 0 ? "Chưa có mô tả trên Google" : dl < 70 ? `Mô tả hơi ngắn (${dl} ký tự), nên viết thêm` : dl > 160 ? `Mô tả hơi dài (${dl} ký tự), Google sẽ cắt bớt` : "Mô tả trên Google độ dài tốt" },
    { ok: !slugWhy, label: slugWhy || "Đường dẫn ngắn, không dấu" },
    { ok: nWords >= 800, label: nWords >= 800 ? "Bài đủ dài" : `Bài hơi ngắn (${nWords} từ), nên viết trên 800 từ` },
    { ok: heads >= 3, label: heads >= 3 ? "Bài có chia mục rõ ràng" : `Nên chia bài thành ít nhất 3 mục (đang có ${heads})` },
    { ok: introOk, label: introOk ? "Đoạn đầu nói ngay chủ đề chính" : "Đoạn đầu nên nhắc ngay chủ đề chính (các từ đầu của tiêu đề)" },
    { ok: faq >= 3, label: faq >= 3 ? "Có phần “Câu hỏi thường gặp”" : `Nên có phần “Câu hỏi thường gặp” từ 3 câu (đang có ${faq})` },
    { ok: hasCover, label: hasCover ? "Đã có ảnh bìa" : "Chưa có ảnh bìa" },
    { ok: badAlt === 0, label: imgs.length === 0 ? "Bài chưa có ảnh trong nội dung (không bắt buộc)" : badAlt === 0 ? "Mỗi ảnh trong bài đều có mô tả" : `${badAlt}/${imgs.length} ảnh thiếu mô tả (nên từ 8 ký tự)` },
    { ok: internal, label: internal ? "Có link tới bài khác của site" : "Nên có link tới bài khác của site" },
    { ok: external, label: external ? "Có link tới nguồn bên ngoài" : "Nên có link tới nguồn bên ngoài đáng tin" },
  ];
}

export const seoScore = (list: SeoItem[]) => (list.length ? Math.round((list.filter((c) => c.ok).length / list.length) * 100) : 0);
