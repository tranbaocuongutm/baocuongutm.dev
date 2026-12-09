import { mediaSrc } from "./media-url";
import { Marked } from "marked";

// Markdown → HTML an toàn: không cho HTML thô, chặn javascript: trong link/ảnh.
// Tiêu đề có id (neo #) để làm mục lục và để Google/AI trích dẫn đúng đoạn.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const safeUrl = (u: string) => (/^(https?:|mailto:|\/|#)/i.test(u.trim()) ? u : "#");
export const anchor = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase()
    .replace(/<[^>]+>|[*_`]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);

const md = new Marked({
  gfm: true,
  renderer: {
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
  },
});

export const renderMarkdown = (src: string) => md.parse(src ?? "", { async: false }) as string;
export const wordCount = (src: string) => (src ?? "").split(/\s+/).filter(Boolean).length;
export const readingMinutes = (src: string) => Math.max(1, Math.round(wordCount(src) / 220));
export const plainText = (src: string) => (src ?? "").replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[#*_`>|]/g, "").replace(/\s+/g, " ").trim();

/** Mục lục từ các tiêu đề ## */
export const toc = (src: string) =>
  [...(src ?? "").matchAll(/^##\s+(.+)$/gm)].map((m) => ({ text: m[1].replace(/[*_`]/g, "").trim(), id: anchor(m[1]) }));

const FAQ_HEAD = /^##\s+(câu hỏi thường gặp|hỏi đáp|faq|frequently asked questions)\s*$/im;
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
