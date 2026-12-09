import { Marked } from "marked";

// Markdown → HTML an toàn: không cho HTML thô, chặn javascript: trong link/ảnh.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const safeUrl = (u: string) => (/^(https?:|mailto:|\/|#)/i.test(u.trim()) ? u : "#");

const md = new Marked({
  gfm: true,
  renderer: {
    html: ({ text }) => esc(text),
    link({ href, title, tokens }) {
      const inner = this.parser.parseInline(tokens);
      const ext = /^https?:/i.test(href) ? ' target="_blank" rel="noopener nofollow"' : "";
      return `<a href="${esc(safeUrl(href))}"${title ? ` title="${esc(title)}"` : ""}${ext}>${inner}</a>`;
    },
    image: ({ href, title, text }) =>
      `<img src="${esc(safeUrl(href))}" alt="${esc(text)}"${title ? ` title="${esc(title)}"` : ""} loading="lazy">`,
  },
});

export const renderMarkdown = (src: string) => md.parse(src ?? "", { async: false }) as string;
export const readingMinutes = (src: string) => Math.max(1, Math.round((src ?? "").split(/\s+/).length / 220));
export const plainText = (src: string) => (src ?? "").replace(/[#*_`>\[\]()!-]/g, "").replace(/\s+/g, " ").trim();
