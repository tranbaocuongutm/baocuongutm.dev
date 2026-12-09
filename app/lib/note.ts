// Lời bình của tác giả: Markdown rút gọn (chỉ **đậm** và [link](url) nội bộ) → HTML an toàn
const SITE_RE = /^https:\/\/baocuongutm\.dev(\/|$)/;
export const noteLinkOk = (u: string) => u.startsWith("/") && !u.startsWith("//") || u.startsWith("#") || SITE_RE.test(u);

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function inline(p: string) {
  let h = esc(p.replace(/\]\(\s+/g, "](").replace(/\s+\)/g, ")"));
  h = h.replace(/\[([^\]\n]{1,80})\]\(([^)\s]{1,300})\)/g, (_, text: string, url: string) =>
    noteLinkOk(url.replace(/&amp;/g, "&")) ? `<a href="${url}">${text}</a>` : text);
  h = h.replace(/\*\*([^*\n]{1,120})\*\*/g, "<strong>$1</strong>");
  return h.replace(/\*\*/g, "");
}

export const renderNote = (md: string) => md.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${inline(p)}</p>`).join("");

/** Bỏ link ngoài danh sách cho phép (AI có thể bịa) — giữ chữ */
export const keepLinks = (md: string, allowed: Set<string>) =>
  md.replace(/\[([^\]\n]{1,80})\]\(([^)\s]{1,300})\)/g, (all, text: string, url: string) => (allowed.has(url) ? all : text));
