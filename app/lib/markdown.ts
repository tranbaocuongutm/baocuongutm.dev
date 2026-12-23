import { anchorSlug } from "./slug";
import { mediaSrc } from "./media-url";
import { Marked, type RendererObject } from "marked";

// Markdown → HTML an toàn: không cho HTML thô, chặn javascript: trong link/ảnh.
// Tiêu đề có id (neo #) để làm mục lục và để Google/AI trích dẫn đúng đoạn.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const safeUrl = (u: string) => (/^(https?:|mailto:|\/|#)/i.test(u.trim()) ? u : "#");
export const anchor = anchorSlug;

export const baseRenderer: RendererObject = {
  html: ({ text }) => esc(text),
  heading({ tokens, depth, text }) {
    const inner = this.parser.parseInline(tokens);
    if (depth === 1) depth = 2; // H1 duy nhất là tiêu đề bài
    const id = anchor(text);
    return `<h${depth} id="${id}"><a href="#${id}" class="hash" aria-hidden="true" tabindex="-1">#</a>${inner}</h${depth}>\n`;
  },
  link({ href, title, tokens }) {
    const inner = this.parser.parseInline(tokens);
    const ext = /^https?:/i.test(href) && !/^https?:\/\/(www\.)?baocuongutm\.dev/i.test(href) ? ' target="_blank" rel="noopener"' : "";
    return `<a href="${esc(safeUrl(href))}"${title ? ` title="${esc(title)}"` : ""}${ext}>${inner}</a>`;
  },
  image: ({ href, title, text }) =>
    `<figure><img src="${esc(safeUrl(mediaSrc(href)))}" alt="${esc(text)}" loading="lazy" decoding="async">${title ? `<figcaption>${esc(title)}</figcaption>` : ""}</figure>`,
};

const md = new Marked({ gfm: true, renderer: baseRenderer });

export const renderMarkdown = (src: string) => md.parse(src ?? "", { async: false }) as string;
/** Khối hình vẽ JSON (xem figures.ts): người đọc thấy hình chứ không đọc chữ trong đó */
export const FIG_FENCE = /^```(?:chart|circuit|wiring|pcb|timing|flow|sequence|molecule)[^\n]*\n[\s\S]*?\n```[ \t]*(?:\n|$)/gm;
/** Thân bài bỏ khối hình và lời nhắc [@fig:…] — để đếm từ, tóm tắt, đưa cho AI đọc */
export const prose = (src: string) => (src ?? "").replace(FIG_FENCE, "").replace(/ ?\(?\[@(?:fig|tbl|eq):[\w-]+\]\)?/g, "");
export const wordCount = (src: string) => (src ?? "").split(/\s+/).filter(Boolean).length;
export const readingMinutes = (src: string) => Math.max(1, Math.round(wordCount(prose(src)) / 220));
export const plainText = (src: string) => prose(src).replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[#*_`>|]/g, "").replace(/\s+/g, " ").trim();

/** Mục lục từ các tiêu đề ## */
export const toc = (src: string) =>
  [...(src ?? "").matchAll(/^##\s+(.+)$/gm)].map((m) => ({ text: m[1].replace(/[*_`]/g, "").trim(), id: anchor(m[1]) }));

// Chấp nhận cả "Các câu hỏi thường gặp", "Câu hỏi thường gặp (FAQ)", "Hỏi & đáp", dấu : ? ở cuối
const FAQ_HEAD = /^##\s+(?:các\s+)?(?:câu hỏi thường gặp|hỏi\s*(?:đáp|&\s*đáp|và\s*đáp)|faqs?|frequently asked questions)(?:\s*\((?:faq|faqs)\))?\s*[:?.]?\s*$/im;
/** Hỏi–đáp: mục "## Câu hỏi thường gặp" với các câu hỏi "### …" → FAQPage */
export function faqs(src: string) {
  const m = FAQ_HEAD.exec(src ?? "");
  if (!m) return [];
  const rest = src.slice(m.index + m[0].length).split(/^##\s+/m)[0];
  return [...rest.matchAll(/^###\s+(.+)\n([\s\S]*?)(?=^###\s+|$(?![\s\S]))/gm)]
    .map((x) => ({ q: x[1].trim(), a: plainText(x[2]).slice(0, 1000) })).filter((x) => x.q && x.a);
}
/** Ảnh trong bài (cho sitemap ảnh + JSON-LD) */
export const images = (src: string) => [...(src ?? "").matchAll(/!\[([^\]]*)\]\(([^)\s]+)/g)].map((m) => ({ alt: m[1], src: m[2] }));
