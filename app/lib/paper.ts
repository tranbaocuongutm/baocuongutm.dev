// Bài khoa học: Markdown + công thức LaTeX (KaTeX, mhchem), hình vẽ JSON, đánh số hình/bảng/phương trình,
// tham chiếu chéo, chú thích cuối trang, trích dẫn và danh mục tài liệu tham khảo.
// Dựng ở máy chủ → trang không cần JS để hiện công thức. Cú pháp đầy đủ: docs/khoa-hoc.md
import katex from "katex";
import "katex/contrib/mhchem";
import { Marked } from "marked";
import { baseRenderer } from "./markdown";
import { esc, FIGURES } from "./figures";
import type { Lang } from "./i18n";

export type Ref = {
  id: string; type?: string; authors?: string[]; year?: number | string; title: string; container?: string; publisher?: string;
  volume?: string | number; issue?: string | number; pages?: string; doi?: string; url?: string; accessed?: string;
};
export type Issue = { level: "error" | "warn"; text: string };
export type Paper = { html: string; refs: Ref[]; hasMath: boolean; hasMolecule: boolean; issues: Issue[] };

/** Lệnh tắt thêm vào KaTeX: đơn vị đo kiểu siunitx, đạo hàm kiểu physics, thống kê */
const MACROS = {
  "\\SI": "{#1}\\,\\mathrm{#2}", "\\qty": "{#1}\\,\\mathrm{#2}", "\\unit": "\\mathrm{#1}", "\\num": "{#1}",
  "\\ohm": "\\Omega", "\\micro": "\\mu ", "\\degC": "{}^{\\circ}\\mathrm{C}", "\\degree": "{}^{\\circ}",
  "\\dd": "\\mathrm{d}", "\\dv": "\\frac{\\mathrm{d}#1}{\\mathrm{d}#2}", "\\pdv": "\\frac{\\partial #1}{\\partial #2}",
  "\\abs": "\\left\\lvert #1\\right\\rvert", "\\norm": "\\left\\lVert #1\\right\\rVert", "\\avg": "\\left\\langle #1\\right\\rangle",
  "\\grad": "\\nabla ", "\\curl": "\\nabla\\times ", "\\divg": "\\nabla\\cdot ", "\\laplacian": "\\nabla^{2}",
  "\\E": "\\mathbb{E}", "\\Var": "\\operatorname{Var}", "\\Cov": "\\operatorname{Cov}", "\\sinc": "\\operatorname{sinc}",
};

const http = (u: string) => (/^https?:\/\//i.test(u) ? u : "");
export const doiUrl = (d: string) => `https://doi.org/${d.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}`;
const WORDS = {
  vi: { fig: "Hình", tbl: "Bảng", eq: "phương trình", refs: "Tài liệu tham khảo", notes: "Chú thích", at: "Truy cập", vol: "tập", no: "số", pp: "tr.", back: "Về chỗ trích dẫn", src: "Nguồn" },
  en: { fig: "Figure", tbl: "Table", eq: "Eq.", refs: "References", notes: "Notes", at: "Accessed", vol: "vol.", no: "no.", pp: "pp.", back: "Back to citation", src: "Source" },
};
/** Một mục tài liệu theo kiểu IEEE: tác giả, tên, nơi đăng, tập/số/trang, năm, DOI hoặc đường dẫn */
export function formatRef(x: Ref, lang: Lang) {
  const w = WORDS[lang], who = (x.authors ?? []).length > 6 ? `${x.authors![0]} et al.` : (x.authors ?? []).join(", ");
  const bits = [who && esc(who), x.container ? `“${esc(x.title)}”` : `<cite>${esc(x.title)}</cite>`, x.container && `<cite>${esc(x.container)}</cite>`, x.publisher && esc(x.publisher),
    x.volume && `${w.vol} ${esc(x.volume)}`, x.issue && `${w.no} ${esc(x.issue)}`, x.pages && `${w.pp} ${esc(x.pages)}`, x.year && esc(x.year)].filter(Boolean).join(", ");
  const link = x.doi ? doiUrl(x.doi) : http(x.url ?? "");
  return `${bits}.${link ? ` <a href="${esc(link)}" target="_blank" rel="noopener">${esc(x.doi ? `doi:${x.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}` : link)}</a>.` : ""}${!x.doi && x.accessed ? ` ${w.at} ${esc(x.accessed)}.` : ""}`;
}

/** Tách khối ```refs (danh mục) và định nghĩa [^chú-thích] ra khỏi thân bài, không đụng vào khối mã khác */
function split(src: string, issues: Issue[]) {
  const refs: Ref[] = [], notes = new Map<string, string>(), out: string[] = []; let fence = "", buf: string[] | null = null;
  for (const line of (src ?? "").split("\n")) {
    const f = /^(`{3,}|~{3,})\s*([\w-]*)/.exec(line);
    if (fence) {
      if (line.trim().startsWith(fence) && !line.trim().slice(fence.length).trim()) {
        fence = "";
        if (buf) {
          try { const v = JSON.parse(buf.join("\n")) as Ref[]; if (!Array.isArray(v)) throw new Error("phải là danh sách [ … ]"); refs.push(...v.filter((x) => x && typeof x.id === "string" && typeof x.title === "string")); if (v.some((x) => !x?.id || !x?.title)) issues.push({ level: "error", text: "Tài liệu tham khảo: có mục thiếu id hoặc title" }); }
          catch (e) { issues.push({ level: "error", text: `Khối refs không đọc được: ${(e as Error).message}` }); }
          buf = null; continue;
        }
      } else if (buf) { buf.push(line); continue; }
      out.push(line); continue;
    }
    if (f) { fence = f[1]; if (f[2] === "refs") { buf = []; continue; } out.push(line); continue; }
    const n = /^\[\^([\w-]+)\]:\s*(.+)$/.exec(line);
    if (n) { notes.set(n[1], n[2]); continue; }
    out.push(line);
  }
  if (buf) issues.push({ level: "error", text: "Khối refs chưa đóng ```" });
  return { body: out.join("\n"), refs, notes };
}

export function renderPaper(src: string, lang: Lang = "vi", o: { feed?: boolean } = {}): Paper {
  const w = WORDS[lang], issues: Issue[] = []; const { body, refs: raw, notes } = split(src, issues);
  const byId = new Map<string, Ref>(); for (const x of raw) { if (byId.has(x.id)) issues.push({ level: "error", text: `Trùng mã tài liệu "${x.id}"` }); byId.set(x.id, x); }
  const cited: string[] = [], noted: string[] = [], labels = new Map<string, string>(), uses = new Map<string, number>();
  let fig = 0, tbl = 0, eq = 0, hasMath = false, hasMolecule = false;
  const label = (id: string | undefined, name: string) => { if (!id) return ""; if (labels.has(id)) issues.push({ level: "error", text: `Trùng nhãn "${id}"` }); labels.set(id, name); return ` id="${esc(id.replace(":", "-"))}"`; };
  const math = (tex: string, displayMode: boolean) => {
    hasMath = true;
    try { return katex.renderToString(tex, { displayMode, throwOnError: true, strict: "ignore", trust: false, macros: { ...MACROS }, output: o.feed ? "mathml" : "htmlAndMathml" }); }
    catch (e) { issues.push({ level: "error", text: `Công thức lỗi: ${tex.trim().slice(0, 60)} — ${(e as Error).message.replace(/^KaTeX parse error:\s*/, "")}` }); return `<code class="bad">${esc(tex)}</code>`; }
  };
  const errorBox = (kind: string, e: unknown) => { const t = `${kind}: ${(e as Error).message}`; issues.push({ level: "error", text: t }); return `<p class="fig-bad">${esc(t)}</p>`; };
  const md = new Marked({ gfm: true, renderer: baseRenderer });
  const cap = (n: string, s: string, source?: string) => `<b>${n}.</b> ${md.parseInline(s)}${source ? ` <span class="fig-src">${w.src}: ${md.parseInline(source)}</span>` : ""}`;

  md.use({
    renderer: {
      code({ text, lang: info }) {
        const kind = (info ?? "").trim().split(/\s+/)[0], draw = FIGURES[kind]; if (!draw) return false;
        try {
          const d = JSON.parse(text) as Record<string, unknown>, inner = draw(d, lang), name = `${w.fig} ${++fig}`;
          if (kind === "molecule") hasMolecule = true;
          if (!d.caption) issues.push({ level: "warn", text: `${name} (${kind}) chưa có caption` });
          if (kind === "chart" && !d.source) issues.push({ level: "error", text: `${name}: biểu đồ phải ghi "source" (tài liệu, hoặc "đo thực nghiệm", "tính theo phương trình …")` });
          return `<figure class="sci"${label(d.id as string | undefined, name)}>${inner}<figcaption>${cap(name, String(d.caption ?? ""), d.source as string | undefined)}</figcaption></figure>\n`;
        } catch (e) { return errorBox(kind, e); }
      },
      image(t) {
        // Ảnh có nhãn: ![mô tả](đường-dẫn "Chú thích {#fig:ten}") → được đánh số chung với hình vẽ
        const m = /^(.*?)\s*\{#(fig:[\w-]+)\}\s*$/.exec(t.title ?? ""); if (!m) return false;
        const name = `${w.fig} ${++fig}`, html = (baseRenderer.image as (x: typeof t) => string).call(this, { ...t, title: null });
        return html.replace("<figure>", `<figure class="sci"${label(m[2], name)}>`).replace("</figure>", `<figcaption>${cap(name, m[1])}</figcaption></figure>`);
      },
    },
    extensions: [
      { name: "mathBlock", level: "block", start: (s) => s.match(/^\$\$/m)?.index,
        tokenizer(s) { const m = /^\$\$([\s\S]+?)\$\$[ \t]*(?:\{#(eq:[\w-]+)\})?[ \t]*(?:\n+|$)/.exec(s); return m ? { type: "mathBlock", raw: m[0], tex: m[1], id: m[2] } : undefined; },
        renderer(t) { const n = t.id ? ++eq : 0; return `<div class="eq"${label(t.id, `(${n})`)}><div class="fig-scroll">${math(t.tex, true)}</div>${n ? `<span class="eq-n">(${n})</span>` : ""}</div>\n`; } },
      { name: "tableCaption", level: "block", start: (s) => s.match(/^(?:Bảng|Table):/m)?.index,
        tokenizer(s) { const m = /^(?:Bảng|Table):[ \t]*(.+?)[ \t]*(?:\{#(tbl:[\w-]+)\})?[ \t]*\n\s*(?=\|)/.exec(s); return m ? { type: "tableCaption", raw: m[0], text: m[1], id: m[2] } : undefined; },
        renderer(t) { const name = `${w.tbl} ${++tbl}`; return `<p class="tbl-cap"${label(t.id, name)}>${cap(name, t.text)}</p>\n`; } },
      { name: "mathInline", level: "inline", start: (s) => { const i = s.indexOf("$"); return i < 0 ? undefined : i; },
        // Không nhầm với tiền tệ: "$5 và $6" có dấu cách trước $ đóng nên không phải công thức
        tokenizer(s) { const m = /^\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/.exec(s); return m ? { type: "mathInline", raw: m[0], tex: m[1] } : undefined; },
        renderer: (t) => math(t.tex, false) },
      { name: "note", level: "inline", start: (s) => { const i = s.indexOf("[^"); return i < 0 ? undefined : i; },
        tokenizer(s) { const m = /^\[\^([\w-]+)\]/.exec(s); return m ? { type: "note", raw: m[0], id: m[1] } : undefined; },
        renderer(t) {
          if (!notes.has(t.id)) { issues.push({ level: "error", text: `Chú thích [^${t.id}] chưa có nội dung` }); return `<span class="bad">[^${esc(t.id)}]</span>`; }
          let n = noted.indexOf(t.id) + 1; const first = !n; if (!n) n = noted.push(t.id);
          return `<sup class="note"${first ? ` id="fnref-${n}"` : ""}><a href="#fn-${n}" aria-label="${w.notes} ${n}">${n}</a></sup>`;
        } },
      { name: "cite", level: "inline", start: (s) => { const i = s.indexOf("[@"); return i < 0 ? undefined : i; },
        tokenizer(s) { const m = /^\[(@[^\]\n]+)\]/.exec(s); return m ? { type: "cite", raw: m[0], items: m[1] } : undefined; },
        renderer(t) {
          return (t.items as string).split(";").map((part) => {
            const m = /^\s*@([\w:.-]+)\s*(?:,\s*(.+))?$/.exec(part); if (!m) return `<span class="bad">[${esc(part)}]</span>`;
            if (/^(fig|tbl|eq):/.test(m[1])) return `\u0001${m[1]}\u0002`;
            if (!byId.has(m[1])) { issues.push({ level: "error", text: `Trích dẫn [@${m[1]}] không có trong danh mục refs` }); return `<span class="bad">[@${esc(m[1])}]</span>`; }
            let n = cited.indexOf(m[1]) + 1; if (!n) n = cited.push(m[1]); const u = (uses.get(m[1]) ?? 0) + 1; uses.set(m[1], u);
            return `<a class="cite" id="cite-${n}-${u}" href="#ref-${n}">[${n}${m[2] ? `, ${esc(m[2].trim())}` : ""}]</a>`;
          }).join(" ");
        } },
    ],
  });

  let html = md.parse(body, { async: false }) as string;
  // Dựng chú thích trước danh mục vì trong chú thích cũng có thể có trích dẫn
  let fn = ""; for (let i = 0; i < noted.length; i++) fn += `<li id="fn-${i + 1}">${md.parseInline(notes.get(noted[i])!)} <a href="#fnref-${i + 1}" aria-label="${w.back}">↩</a></li>`;
  if (fn) html += `<section class="notes" aria-label="${w.notes}"><h2 id="chu-thich">${w.notes}</h2><ol>${fn}</ol></section>`;
  for (const x of raw) if (!cited.includes(x.id)) issues.push({ level: "warn", text: `Tài liệu "${x.id}" có trong danh mục nhưng chưa được trích dẫn` });
  const refs = cited.map((c) => byId.get(c)!);
  if (refs.length) html += `<section class="refs"><h2 id="tai-lieu-tham-khao">${w.refs}</h2><ol>${refs.map((x, i) => `<li id="ref-${i + 1}">${formatRef(x, lang)} <a href="#cite-${i + 1}-1" aria-label="${w.back}">↩</a></li>`).join("")}</ol></section>`;
  html = html.replace(/\u0001([^\u0002]+)\u0002/g, (_, id: string) => {
    const n = labels.get(id); if (!n) { issues.push({ level: "error", text: `Tham chiếu [@${id}] không trỏ tới đâu` }); return `<span class="bad">[@${esc(id)}]</span>`; }
    return `<a href="#${esc(id.replace(":", "-"))}">${id.startsWith("eq:") ? `${w.eq} ` : ""}${n}</a>`;
  });
  return { html, refs, hasMath, hasMolecule, issues };
}

export const KINDS = {
  research: { vi: "Nghiên cứu", en: "Research article" }, review: { vi: "Tổng quan tài liệu", en: "Literature review" },
  note: { vi: "Ghi chú kỹ thuật", en: "Technical note" }, tutorial: { vi: "Hướng dẫn thực nghiệm", en: "Experimental guide" },
} as const;
export type Kind = keyof typeof KINDS;
/** Thông tin công bố đi kèm bài (cột posts.paper) */
export type PaperInfo = { /** chuyên ngành khoa học của bài không thuộc đặc san (slug trong fields.ts) */ discipline?: string; kind?: Kind; ai?: string; data_url?: string; code_url?: string; funding?: string; conflicts?: string };

/** Kiểm chuẩn trước khi đăng một bài trong đặc san. error = chặn đăng, warn = nên sửa. */
/** Số từ người đọc thật sự đọc: bỏ khối hình/refs/mã và công thức riêng dòng */
export const PAPER_MIN_WORDS = 2500;
export const paperWords = (body: string) => body.replace(/```[\s\S]*?```/g, " ").replace(/\$\$[\s\S]*?\$\$/g, " ").split(/\s+/).filter(Boolean).length;

export function checkPaper(t: { title: string; excerpt?: string | null; body: string }, info: PaperInfo, lang: Lang): Issue[] {
  const p = renderPaper(t.body, lang), out = [...p.issues], add = (level: Issue["level"], text: string) => out.push({ level, text });
  const heads = [...t.body.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1].toLowerCase()), has = (re: RegExp) => heads.some((h) => re.test(h));
  const kind = info.kind ?? "note";
  if (!info.kind) add("error", "Chưa chọn loại bài (kind)");
  if (!info.ai) add("error", 'Chưa khai báo việc dùng AI (ai), ví dụ: "AI tìm tài liệu và viết nháp, tác giả kiểm lại"');
  if ((t.excerpt ?? "").trim().length < 120) add("error", "Tóm tắt (excerpt) cần ít nhất 120 ký tự");
  const n = paperWords(t.body);
  if (n < PAPER_MIN_WORDS) add("warn", `Bài mới có ${n} từ (không tính hình, công thức, tài liệu tham khảo), nên có từ ${PAPER_MIN_WORDS}`);
  const min = { research: 8, review: 15, note: 3, tutorial: 3 }[kind];
  if (p.refs.length < min) add(kind === "note" || kind === "tutorial" ? "error" : "warn", `Mới trích dẫn ${p.refs.length} tài liệu, loại bài này nên có từ ${min}`);
  if (!p.refs.length) add("error", "Chưa trích dẫn tài liệu nào");
  for (const x of p.refs) {
    if (!x.doi && !http(x.url ?? "")) add("error", `Tài liệu "${x.id}" cần DOI hoặc đường dẫn để người đọc kiểm được`);
    if (!x.doi && x.url && !x.accessed) add("error", `Tài liệu "${x.id}" là trang web, cần ngày truy cập (accessed)`);
    if (!x.year) add("warn", `Tài liệu "${x.id}" chưa có năm`);
    if (!x.authors?.length && !x.publisher) add("error", `Tài liệu "${x.id}" chưa có tác giả hoặc cơ quan phát hành`);
  }
  if (kind === "research" || kind === "tutorial") { if (!has(/phương pháp|vật liệu|thực nghiệm|method|material|procedure|cách làm|quy trình/)) add("error", "Thiếu mục Phương pháp"); }
  if (kind === "research" && !has(/kết quả|result/)) add("error", "Thiếu mục Kết quả");
  if (!has(/hạn chế|giới hạn|limitation/)) add("error", "Thiếu mục Hạn chế: nói rõ điều bài chưa chứng minh được");
  if (!has(/kết luận|conclusion/)) add("warn", "Nên có mục Kết luận");
  if (/lorem ipsum|TODO|\[cần nguồn\]|\[citation needed\]|example\.com/i.test(t.body)) add("error", "Còn chữ giữ chỗ (TODO, cần nguồn…) trong bài");
  return out;
}
