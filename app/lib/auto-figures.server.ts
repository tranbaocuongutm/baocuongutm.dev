// AI tự vẽ hình cho bài: mỗi mục ## hỏi mô hình một lần, dựng thử bằng chính bộ vẽ của trang, sai thì cho sửa một lần rồi bỏ.
// Không để mô hình tự nghĩ số hay cấu trúc phân tử: số trong biểu đồ phải có sẵn trong mục, phân tử lấy từ danh sách đã kiểm.
import type { RouterContextProvider } from "react-router";
import { runAi, type AiOpts } from "./ai.server";
import { FIGURES } from "./figures";
import { FIG_FENCE } from "./markdown";
import { renderPaper } from "./paper";

type Ctx = Readonly<RouterContextProvider>;
type Spec = Record<string, unknown> & { id?: string; caption?: string };
type Fig = { kind: string; spec: Spec };
const MAX = 5, MAX_FLOW = 3;

/** Phân tử hay gặp trong bài cà phê, thực phẩm, sinh hoá. Chất quá nhỏ (ethanol, acid acetic) bị bộ vẽ gộp thành một dòng chữ khó đọc nên không đưa vào */
const MOLECULES: Record<string, string> = {
  "caffeine": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C", "acid lactic": "CC(O)C(=O)O",
  "acid citric": "OC(=O)CC(O)(CC(=O)O)C(=O)O", "acid malic": "OC(=O)CC(O)C(=O)O", "glucose": "OCC1OC(O)C(O)C(O)C1O",
  "ethyl acetate": "CCOC(C)=O", "isoamyl acetate": "CC(C)CCOC(C)=O", "trigonelline": "C[n+]1cccc(c1)C(=O)[O-]",
  "acid chlorogenic": "O=C(O)C1(O)CC(O)C(O)C(C1)OC(=O)C=Cc1ccc(O)c(O)c1", "vanillin": "COc1cc(C=O)ccc1O", "2-furfurylthiol": "SCc1ccco1",
};

/** Mọi con số đọc được trong đoạn chữ, gồm dấu phẩy thập phân, dấu chấm ngăn nghìn và luỹ thừa kiểu 10⁴ */
function numbersIn(text: string) {
  const out = new Set<number>(), sup = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  for (const m of text.matchAll(/(?:(\d+(?:[.,]\d+)?)\s*[×x*]\s*)?10(?:\^\{?(\d+)\}?|([⁰¹²³⁴⁵⁶⁷⁸⁹]+))/g)) {
    const e = Number(m[2] ?? [...m[3]].map((c) => sup.indexOf(c)).join(""));
    out.add(e); out.add(Number((m[1] ?? "1").replace(",", ".")) * 10 ** e);
  }
  for (const [s] of text.matchAll(/\d+(?:[.,]\d+)*/g)) { out.add(Number(s.replace(",", "."))); out.add(Number(s.replace(/[.,](?=\d{3}(?!\d))/g, "").replace(",", "."))); }
  return out;
}

/** Kiểm và chuẩn hoá một hình AI đề xuất; ném Error với câu nói rõ chỗ sai để mô hình sửa */
function checked(raw: unknown, text: string, vi: boolean): Fig | null {
  const { kind, ...d } = (raw ?? {}) as Spec & { kind?: string };
  if (!kind || kind === "none") return null;
  d.caption = String(d.caption ?? "").replace(/^(hình|figure)\s*\d*\s*[:.]\s*/i, "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (d.caption.length < 10) throw new Error("thiếu caption mô tả hình");
  if (kind === "molecule") {
    const smiles = MOLECULES[String(d.name ?? "").toLowerCase().trim()]; if (!smiles) throw new Error("name không có trong danh sách phân tử");
    return { kind, spec: { caption: d.caption, smiles } };
  }
  if (kind === "flow") {
    const nodes = d.nodes as { id?: string; text?: string; shape?: string }[] | undefined, edges = d.edges as string[][] | undefined;
    if (!Array.isArray(nodes) || nodes.length < 3 || nodes.length > 8 || !Array.isArray(edges) || edges.length < 2) throw new Error("flow cần 3–8 nút và ít nhất 2 mũi tên");
    // Ngắt dòng chữ trong nút để hình không quá rộng; trên 3 nút thì xếp dọc cho vừa điện thoại
    for (const n of nodes) {
      const lines: string[] = [""]; for (const w of String(n.text ?? "").split(/\s+/)) { const last = lines[lines.length - 1]; if (last && last.length + w.length > 21) lines.push(w); else lines[lines.length - 1] = last ? `${last} ${w}` : w; }
      if (!lines[0] || lines.length > 4) throw new Error("chữ trong mỗi nút phải có và không quá 12 từ"); n.text = lines.join("\n");
      // Hình thoi chỉ cho chỗ rẽ nhánh, bo tròn cho đầu và cuối; mô hình hay đặt mọi nút giống nhau
      const outs = edges.filter((e) => e?.[0] === n.id).length, ins = edges.filter((e) => e?.[1] === n.id).length;
      if (n.shape === "diamond" && outs > 1) continue;
      if (!outs || !ins) n.shape = "round"; else delete n.shape;
    }
    d.dir = nodes.length > 3 ? "TB" : "LR";
  } else if (kind === "chart") {
    const have = numbersIn(text), series = d.series as { data?: unknown[] }[] | undefined;
    const vals = (Array.isArray(series) ? series : []).flatMap((s) => (Array.isArray(s.data) ? s.data.flat() : []));
    if (vals.length < 3) throw new Error("biểu đồ cần ít nhất 3 giá trị");
    // Hai đại lượng khác nhau (pH với mật độ) chung một trục thì đường nhỏ hơn bị ép dẹt, đọc sai
    const units = new Set(series!.map((s) => /\(([^)]+)\)\s*$/.exec(String((s as { name?: string }).name ?? ""))?.[1] ?? "").filter(Boolean));
    const peak = series!.map((s) => Math.max(...(s.data ?? []).map((p) => Math.abs(Number(Array.isArray(p) ? p[p.length > 1 && d.type !== "bar" ? 1 : 0] : p))))).filter((v) => v > 0);
    if (units.size > 1 || Math.max(...peak) / Math.min(...peak) > 1000 || series!.some((s) => /\bpH\b/.test(String((s as { name?: string }).name))) && series!.length > 1 && !/pH/.test(JSON.stringify(d.y ?? ""))) throw new Error("một biểu đồ chỉ vẽ một đại lượng cùng đơn vị; tách mỗi đại lượng thành một biểu đồ riêng");
    const odd = vals.filter((v) => typeof v !== "number" || ![...have].some((h) => Math.abs(h - v) <= Math.abs(v) * 1e-9)).slice(0, 4);
    if (odd.length) throw new Error(`các số ${odd.join(", ")} không có trong nội dung mục; chỉ được dùng số đã viết trong mục, không có đủ thì chọn sơ đồ`);
    d.source = /\[\d{1,2}\]/.test(text) ? (vi ? "số liệu nêu trong mục này, nguồn ghi tại chỗ" : "figures quoted in this section, sources cited there") : (vi ? "số ví dụ nêu trong bài, không phải kết quả đo" : "example values from this article, not measurements");
  } else if (kind !== "wiring" && kind !== "timing") throw new Error(`không nhận kind "${kind}"`);
  FIGURES[kind](d, vi ? "vi" : "en"); // sai dữ liệu thì ném lỗi
  return { kind, spec: d };
}

const ask = (title: string, h: string, text: string, vi: boolean, err?: string) => `Bạn là hoạ sĩ kỹ thuật. Chọn hình giúp người đọc hiểu nhanh mục dưới đây của bài "${title}". Trả về DUY NHẤT một mảng JSON gồm MỘT hình, hoặc HAI khi mục có số liệu của hai đại lượng khác nhau. Không giải thích. Chữ trong hình bằng ${vi ? "tiếng Việt" : "English"}.

Chọn loại hợp nhất:
1. Mục có bảng hoặc dãy từ 3 con số so sánh được → biểu đồ. Chỉ dùng số đã viết trong mục, không thêm, không đổi đơn vị, không ước lượng. Mỗi biểu đồ một đại lượng cùng đơn vị (pH và mật độ tế bào phải là hai biểu đồ). Số chênh nhau nhiều bậc thì thêm "log": true cho y.
{"kind":"chart","type":"line","caption":"…","x":{"label":"Thời gian (giờ)"},"y":{"label":"pH"},"series":[{"name":"Mẻ A","data":[[0,5.6],[24,5.0]]}]}
{"kind":"chart","type":"bar","caption":"…","categories":["A","B","C"],"y":{"label":"Giá trị (đơn vị)"},"series":[{"data":[4,5,3]}]}
2. Mục nói về quy trình, cơ chế, nguyên nhân → kết quả, cách ra quyết định → sơ đồ 4–8 nút, chữ mỗi nút tối đa 8 từ, "diamond" cho câu hỏi rẽ nhánh, nhãn mũi tên ngắn hoặc bỏ trống.
{"kind":"flow","caption":"…","nodes":[{"id":"a","text":"…","shape":"round"},{"id":"b","text":"…"},{"id":"c","text":"…?","shape":"diamond"}],"edges":[["a","b"],["b","c","khi đủ oxy"]]}
3. Mục nói về nối chân mô-đun điện tử → {"kind":"wiring","caption":"…","modules":[{"id":"esp","name":"ESP32","col":0,"right":["3V3","GND","GPIO4"]},{"id":"s","name":"DS18B20","col":1,"left":["VDD","GND","DQ"]}],"links":[["esp.3V3","s.VDD"],["esp.GND","s.GND"],["esp.GPIO4","s.DQ"]]} (chỉ dùng chân đã nêu trong mục)
4. Mục xoay quanh một chất trong danh sách [${Object.keys(MOLECULES).join(", ")}] → {"kind":"molecule","caption":"…","name":"tên đúng như danh sách"}
5. Hình không giúp gì thêm cho chữ → [{"kind":"none"}]

caption: một câu nói hình cho thấy điều gì, không ghi "Hình 1". Nội dung hình phải đúng với chữ trong mục, không thêm ý mới.
${err ? `\nLần trước bị lỗi: ${err}. Sửa lại.\n` : ""}
MỤC: ${h}
${text}`;

async function drawFor(c: Ctx, title: string, h: string, text: string, vi: boolean, opts: AiOpts): Promise<Fig[]> {
  let err: string | undefined, kept: Fig[] = [];
  for (let i = 0; i < 2; i++) {
    try {
      const out = (await runAi(c, "long", { text: ask(title, h, text.slice(0, 7000), vi, err) }, { ...opts, maxTokens: 1800 })).text.replace(/<think>[\s\S]*?<\/think>/g, "");
      const j = JSON.parse(out.match(/[[{][\s\S]*[\]}]/)?.[0] ?? "không có JSON") as unknown, ok: Fig[] = []; let bad: Error | null = null;
      for (const x of (Array.isArray(j) ? j : [j]).slice(0, 2)) try { const f = checked(x, text, vi); if (f) ok.push(f); } catch (e) { bad = e as Error; }
      if (bad && (!ok.length || i === 0)) { if (i === 0) kept = ok; throw bad; }
      return ok.length >= kept.length ? ok : kept;
    } catch (e) { err = (e as Error).message.slice(0, 300); }
  }
  console.error("auto figure", h, err);
  return kept;
}

/** Đặt hình sau đoạn văn đầu của mục (biểu đồ: sau bảng), và nhắc tới hình ở đoạn văn đó */
function place(text: string, f: Fig) {
  const blocks = text.split(/\n{2,}/), plain = blocks.findIndex((b) => b.trim() && !/^\s*(#|[-*+]\s|\d+[.)]\s|\||>|!\[|`|\$\$)/.test(b));
  const table = f.kind === "chart" ? blocks.findIndex((b) => /^\s*\|/m.test(b)) : -1;
  let at = table >= 0 ? table : plain;
  while (at >= 0 && blocks[at + 1]?.startsWith("```")) at++; // mục có hai hình thì xếp theo thứ tự
  if (plain >= 0) blocks[plain] = blocks[plain].trimEnd().replace(/([.!?:…]?)$/, ` ([@${f.spec.id}])$1`);
  blocks.splice(at < 0 ? blocks.length : at + 1, 0, "```" + f.kind + "\n" + JSON.stringify(f.spec) + "\n```");
  return blocks.join("\n\n");
}

const SKIP = /^(câu hỏi thường gặp|hỏi đáp|kết luận|nguồn tham khảo|tài liệu tham khảo|giới hạn của bài|hạn chế|frequently asked|conclusion|references|limitations)/i;
export const figureCount = (body: string) => body.match(FIG_FENCE)?.length ?? 0;

/** Trả về thân bài đã có hình. Bài có hình sẵn, hoặc không vẽ được hình nào đạt, thì giữ nguyên. */
export async function addFigures(c: Ctx, p: { title: string; body: string; lang?: string }, opts: AiOpts = {}): Promise<{ body: string; count: number }> {
  if (figureCount(p.body)) return { body: p.body, count: 0 };
  const vi = p.lang !== "en", parts = p.body.split(/^(?=## )/m);
  const secs = parts.map((s, i) => ({ i, h: /^## (.+)\n/.exec(s)?.[1].trim() ?? "", text: s.replace(/^## .+\n+/, "") })).filter((s) => s.h && !SKIP.test(s.h) && s.text.length > 300 && !s.text.includes("```")).slice(0, 8);
  const got = (await Promise.all(secs.map(async (s) => (await drawFor(c, p.title, s.h, s.text, vi, opts)).map((fig) => ({ ...s, fig }))))).flat();
  // Ưu tiên biểu đồ, phân tử, nối dây; sơ đồ khối chỉ lấy vài hình để bài không đơn điệu
  let flows = 0; const seen = new Set<unknown>(), drawn: Set<string>[] = [];
  // Hai mục gần ý nhau hay cho ra hai sơ đồ như nhau → giữ một
  const fresh = (f: Fig) => {
    const w = new Set((f.spec.nodes as { text: string }[]).flatMap((n) => n.text.toLowerCase().match(/\p{L}{2,}/gu) ?? []));
    if (drawn.some((o) => [...w].filter((x) => o.has(x)).length / Math.min(o.size, w.size) > 0.5)) return false;
    drawn.push(w); return true;
  };
  const keep = [...got].sort((a, b) => Number(a.fig.kind === "flow") - Number(b.fig.kind === "flow"))
    .filter(({ fig }) => (fig.kind !== "flow" || (flows < MAX_FLOW && fresh(fig) && !!++flows)) && (fig.kind !== "molecule" || (!seen.has(fig.spec.smiles) && !!seen.add(fig.spec.smiles)))).slice(0, MAX).sort((a, b) => a.i - b.i);
  keep.forEach((s, k) => { s.fig.spec = { ...s.fig.spec, id: `fig:hinh-${k + 1}` }; const cur = parts[s.i].replace(/^## .+\n+/, ""); parts[s.i] = `## ${s.h}\n\n${place(cur.trimEnd(), s.fig)}\n\n`; });
  const body = parts.join("").trim();
  if (!keep.length || renderPaper(body, vi ? "vi" : "en").issues.some((x) => x.level === "error")) return { body: p.body, count: 0 };
  return { body, count: keep.length };
}

// ───────── Dịch bài có hình: chữ và hình dịch riêng để JSON không hỏng ─────────
/** Rút các khối hình ra thành dòng giữ chỗ; back() trả hình đã dịch về đúng chỗ, hình nào hỏng thì bỏ kèm lời nhắc */
export function liftFigures(body: string) {
  const figs: Fig[] = [];
  const text = body.replace(FIG_FENCE, (m) => {
    const x = /^```(\w+)[^\n]*\n([\s\S]*?)\n```/.exec(m.trim());
    try { figs.push({ kind: x![1], spec: JSON.parse(x![2]) as Spec }); return `HINHVE${figs.length}X\n`; } catch { return ""; }
  });
  const back = async (c: Ctx, out: string, to: string) => {
    const done = await Promise.all(figs.map(async (f) => {
      try {
        const r = (await runAi(c, "long", { text: `Translate every human-readable text value in this JSON into ${to === "en" ? "English" : "Vietnamese"}. Keep all keys, ids, numbers, "kind", "type", "shape", "smiles", wave strings, pin names and the structure exactly the same. Keep "\\n" line breaks inside labels. Return only the JSON.\n\n${JSON.stringify(f.spec)}` }, { maxTokens: 2500 })).text;
        const spec = JSON.parse(r.match(/\{[\s\S]*\}/)?.[0] ?? "") as Spec, nums = (s: unknown) => (JSON.stringify(s).match(/(?<=[[,:])-?\d+(?:\.\d+)?(?=[\],}])/g) ?? []).join();
        if (spec.id !== f.spec.id || spec.smiles !== f.spec.smiles || nums(spec) !== nums(f.spec)) throw new Error("đổi mã hoặc số");
        FIGURES[f.kind](spec, to); return "```" + f.kind + "\n" + JSON.stringify(spec) + "\n```";
      } catch (e) { console.error("dịch hình", f.spec.id, e); return null; }
    }));
    let s = out;
    figs.forEach((f, i) => {
      const key = new RegExp(`HINHVE${i + 1}X`), ok = done[i] && key.test(s);
      s = s.replace(key, () => (ok ? done[i]! : ""));
      if (!ok && f.spec.id) s = s.replaceAll(new RegExp(` ?\\(?\\[@${f.spec.id}\\]\\)?`, "g"), "");
    });
    return s.replace(/HINHVE\d+X/g, "").replace(/\n{3,}/g, "\n\n").trim();
  };
  return { text, back };
}
