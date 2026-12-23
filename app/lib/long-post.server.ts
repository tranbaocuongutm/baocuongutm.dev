// Viết bài dài (từ MIN_WORDS từ): lập dàn ý → viết song song từng mục → đếm từ, mục hụt thì viết lại cho đủ.
// Gọi mô hình một lần cho cả bài thì hầu như luôn hụt, dù lệnh ghi rõ số từ.
import type { RouterContextProvider } from "react-router";
import { runAi, streamAi, type AiOpts } from "./ai.server";
import { addFigures } from "./auto-figures.server";
import { DISCIPLINES } from "./fields";
import { wordCount } from "./markdown";
import type { PaperInfo } from "./paper";

type Ctx = Readonly<RouterContextProvider>;
export const MIN_WORDS = 2500;
const SECTION_WORDS = 340; // mỗi mục; đo thật thì Gemma viết dư khoảng 1,6 lần, mô hình viết hụt thì có vòng viết bù bên dưới

export type LongBrief = {
  topic: string; lang?: string;
  /** Yêu cầu thêm cho cả bài: đối tượng, từ khoá, link nội bộ… */
  rules?: string;
  /** Tài liệu nghiên cứu, đánh số [1], [2]… */
  research?: string;
  title?: string;
};
type Plan = { title: string; discipline: string | null; sections: { h: string; points: string[] }[] };

const clean = (s: string) => s.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^\s*```(?:markdown|md)?\s*\n([\s\S]*?)\n```\s*$/, "$1").trim();
const heading = (s: string) => String(s ?? "").replace(/^#+\s*|\*\*/g, "").replace(/^(mục|phần)\s*\d+\s*[:.–-]\s*|^\d+\s*[.)]\s*/i, "").trim();

async function makePlan(c: Ctx, b: LongBrief, opts: AiOpts): Promise<Plan | null> {
  const text = `Lập dàn ý cho một bài blog dài từ ${MIN_WORDS} từ bằng ${b.lang === "en" ? "English" : "tiếng Việt"} theo ý tưởng dưới đây.
Trả về DUY NHẤT JSON: {"title":"tiêu đề hấp dẫn, đúng nội dung, ≤ 65 ký tự","field":"mã chuyên ngành khoa học hoặc none","sections":[{"h":"tên mục","points":["3–5 ý cụ thể sẽ viết"]}]}
- Đúng 6 mục nội dung. Mỗi mục nói một khía cạnh riêng, không trùng ý nhau, xếp theo thứ tự người đọc cần: hiểu vấn đề → cách làm từng bước → ví dụ → lỗi hay gặp → việc nên làm tiếp.
- Không đưa mở bài, câu hỏi thường gặp, kết bài, nguồn tham khảo vào danh sách (đã có phần riêng).
- "field": bài giải thích khoa học, kỹ thuật (cơ chế, nguyên lý, thí nghiệm, đo đạc, tính toán) thì chọn đúng một mã dưới đây. Bài kinh doanh, marketing, mở quán, làm game, dùng phần mềm, chuyện đời thường thì ghi "none". Bài về hạt cà phê, lên men, rang, pha luôn là khoa-hoc-ca-phe.
${DISCIPLINES.map((d) => `  ${d.slug}: ${d.desc.vi}`).join("\n")}
- Bám sát ý tưởng, không lạc sang chuyện chung chung.${b.title ? `\n- Tiêu đề đã chốt: ${b.title}` : ""}
${b.rules ? `\n${b.rules}\n` : ""}
Ý TƯỞNG:
${b.topic}${b.research ? `\n\nTÀI LIỆU NGHIÊN CỨU:\n${b.research}` : ""}`;
  for (let i = 0; i < 2; i++) {
    const out = clean((await runAi(c, "long", { text }, { ...opts, maxTokens: 2500 })).text).match(/\{[\s\S]*\}/)?.[0];
    try {
      const p = JSON.parse(out ?? "") as Plan & { field?: string };
      const sections = (p.sections ?? []).map((s) => ({ h: heading(s.h), points: (s.points ?? []).map(String) })).filter((s) => s.h).slice(0, 7);
      const title = heading(b.title || p.title).slice(0, 120);
      if (title && sections.length >= 4) return { title, sections, discipline: DISCIPLINES.find((d) => d.slug === p.field)?.slug ?? null };
    } catch { /* sai định dạng → thử lại một lần */ }
  }
  return null;
}

/**
 * Trả về bài đủ dài, hoặc null nếu AI không viết được / người dùng dừng.
 * onText nhận toàn văn đang có (dòng đầu là tiêu đề), theo đúng thứ tự mục; trả true để dừng.
 */
export async function writeLongPost(c: Ctx, b: LongBrief, o: AiOpts & { onText?: (text: string) => Promise<boolean | void> } = {}): Promise<{ title: string; body: string; words: number; discipline: string | null; figures: number } | null> {
  const { onText, ...opts } = o, vi = b.lang !== "en";
  const plan = await makePlan(c, b, opts);
  if (!plan) return null;
  const outline = plan.sections.map((s, i) => `${i + 1}. ${s.h}: ${s.points.join("; ")}`).join("\n");
  const faqName = vi ? "Câu hỏi thường gặp" : "Frequently asked questions", endName = vi ? "Kết luận" : "Conclusion";

  // Bài khoa học không kèm tài liệu: một mục có bảng số ví dụ để vẽ được biểu đồ
  const example = plan.sections.findIndex((s) => /ví dụ|thực tế|minh ho|tình huống|kịch bản|example|case/i.test(s.h));
  const tableAt = !plan.discipline || b.research ? -1 : example < 0 ? Math.min(2, plan.sections.length - 1) : example;
  type Part = { h: string; ask: string; min: number; text: string; done: boolean };
  const part = (h: string, ask: string, min: number): Part => ({ h, ask, min, text: "", done: false });
  const parts: Part[] = [
    part("", "Viết MỞ BÀI, 2–3 đoạn, 120–180 từ. Câu đầu nhắc ngay chủ đề chính, nêu vấn đề của người đọc và cho biết đọc xong họ làm được gì.", 100),
    ...plan.sections.map((s, i) => part(s.h, `Viết mục "${s.h}", ${SECTION_WORDS - 40}–${SECTION_WORDS + 80} từ. Các ý cần triển khai: ${s.points.join("; ")}.
Giải thích vì sao, làm thế nào, kèm ví dụ hoặc tình huống cụ thể. Dùng tối đa 3 tiêu đề con ###, danh sách hoặc bảng khi giúp dễ đọc.${i === tableAt ? `
Mục này PHẢI có một bảng Markdown từ 5 dòng, cột đầu là mốc (thời gian, nhiệt độ, tỉ lệ…), các cột sau là đại lượng đo được kèm đơn vị, mỗi ô đúng một con số. Ngay trước bảng viết rõ đây là số ví dụ để minh hoạ, không phải kết quả đo. Sau bảng giải thích số thay đổi thế nào và vì sao.` : ""}`, 250)),
    part(faqName, `Viết phần hỏi đáp: đúng 4 câu, mỗi câu là một dòng "### Câu hỏi?" rồi trả lời 60–80 từ. Chọn câu người đọc hay tìm trên Google mà các mục khác chưa trả lời thẳng.`, 200),
    ...(plan.discipline ? [part(vi ? "Giới hạn của bài" : "Limitations", `Viết 80–130 từ nói thẳng bài này chưa chứng minh được gì: ${b.research ? "phạm vi của các nguồn đã dùng" : "bài tổng hợp kiến thức chung, chưa dẫn nghiên cứu cụ thể"}, con số nào chỉ là ví dụ, điều kiện nào làm kết quả khác đi, và người đọc nên tự đo hoặc tra thêm điều gì.`, 50)] : []),
    part(endName, "Viết kết bài 100–150 từ: nhắc lại điều quan trọng nhất và một việc người đọc làm được ngay hôm nay.", 80),
  ];
  const promptFor = (p: Part, short?: string) => `Bạn đang viết một phần của bài blog "${plan.title}" bằng ${vi ? "tiếng Việt" : "English"}.
Ý tưởng gốc: ${b.topic}

DÀN Ý CẢ BÀI (mỗi mục do một lượt viết riêng, đừng lấn sang ý của mục khác):
${outline}
${b.rules ? `\n${b.rules}\n` : ""}
NHIỆM VỤ: ${p.ask}
- Chỉ trả về nội dung phần này. Không lặp lại tên mục, không dùng tiêu đề # hoặc ##, không viết "Trong phần này".
- Dài nhờ chi tiết hữu ích, không nhờ lặp ý hay câu sáo rỗng.
- ${b.research ? "Số liệu, sự kiện chỉ lấy từ tài liệu nghiên cứu bên dưới, ghi [1], [2] ngay sau câu dùng nguồn." : "Không có tài liệu kèm theo: không nêu số liệu thống kê, giá, tên nghiên cứu hay trích dẫn. Con số minh hoạ phải nói rõ là ví dụ."} Không bịa trải nghiệm của tác giả.
${short ? `\nBản trước quá ngắn. Viết lại đầy đủ hơn, giữ ý đúng, thêm bước làm, ví dụ và lưu ý cụ thể:\n"""${short}"""\n` : ""}${b.research ? `\nTÀI LIỆU NGHIÊN CỨU:\n${b.research}` : ""}`;

  const block = (p: Part) => (p.h ? `## ${p.h}\n\n` : "") + p.text.trim();
  const body = () => parts.filter((p) => p.text.trim()).map(block).join("\n\n");
  // Bản xem trước: các phần đã xong liền nhau từ đầu + phần đang viết dở kế tiếp
  const shown = () => { const i = parts.findIndex((p) => !p.done); return `${plan.title}\n\n${parts.slice(0, i < 0 ? undefined : i + 1).filter((p) => p.text).map(block).join("\n\n")}`; };
  // Mô hình đôi khi vẫn chép lại tên mục hoặc dùng # / ## → bỏ hoặc hạ cấp để mục lục không loạn
  const tidy = (p: Part, s: string) => {
    let t = clean(s);
    const m = t.match(/^(?:#{1,6}\s*|\*\*)(.+?)\**\s*\n+/);
    if (m && (!p.h || heading(m[1]).toLowerCase() === p.h.toLowerCase())) t = t.slice(m[0].length);
    return t.replace(/^#{1,2}(?=\s)/gm, "###").trim();
  };

  if (onText && (await onText(`${plan.title}\n\n${plan.sections.map((s) => `- ${s.h}`).join("\n")}`))) return null; // hiện dàn ý trong lúc chờ

  let stopped = false;
  const write = async (p: Part, short?: string) => {
    let text = "";
    try {
      const input = { text: promptFor(p, short), lang: b.lang ?? "vi" };
      if (onText && !short) {
        for await (const d of streamAi(c, "long", input, { ...opts, maxTokens: 2500 })) {
          if (stopped) return;
          text += d; p.text = text;
          if (await onText(shown())) { stopped = true; return; }
        }
      } else text = (await runAi(c, "long", input, { ...opts, maxTokens: 2500 })).text;
    } catch (e) { console.error("long part", p.h, e); }
    const t = tidy(p, text);
    // Bản viết lại chỉ nhận khi thật sự dài hơn
    p.text = short && wordCount(t) <= wordCount(short) ? short : t;
    p.done = true;
  };
  await Promise.all(parts.map((p) => write(p)));
  for (let round = 0; round < 2 && !stopped; round++) {
    const lack = MIN_WORDS - wordCount(body());
    const weak = parts.filter((p) => wordCount(p.text) < p.min);
    // Đủ từng mục mà cả bài vẫn hụt → nới các mục nội dung ngắn nhất
    const more = weak.length || lack <= 0 ? weak : parts.slice(1, 1 + plan.sections.length).sort((x, y) => wordCount(x.text) - wordCount(y.text)).slice(0, Math.ceil(lack / 100) + 1);
    if (!more.length) break;
    if (onText && (await onText(shown()))) { stopped = true; break; }
    await Promise.all(more.map((p) => write(p, p.text || "(chưa có)")));
  }
  if (stopped) return null;
  const out = body(), words = wordCount(out);
  // Thiếu hẳn một mục hoặc vẫn quá ngắn → coi như hỏng, không lưu bài dở dang
  if (parts.some((p) => !p.text.trim() || p.text === "(chưa có)") || words < MIN_WORDS) { console.error("long post hụt", words, plan.title); return null; }
  // Vẽ hình sau khi chữ đã chốt; lỗi ở bước này không làm mất bài
  if (onText) await onText(`${plan.title}\n\n${out}\n\n${vi ? "Đang vẽ hình cho bài…" : "Drawing figures…"}`);
  const drawn = await addFigures(c, { title: plan.title, body: out, lang: b.lang }, opts).catch((e) => { console.error("figures", e); return { body: out, count: 0 }; });
  return { title: plan.title, body: drawn.body, words, discipline: plan.discipline, figures: drawn.count };
}

/** Cột posts.paper cho bài AI viết: chuyên ngành khoa học và lời khai dùng AI. Bài thường thì để trống. */
export const paperOf = (discipline: string | null) => (discipline
  ? JSON.stringify({ discipline, ai: "AI viết bài và vẽ hình theo ý tưởng của tác giả. Số trong ví dụ là số minh hoạ, bài chưa qua bình duyệt." } satisfies PaperInfo) : null);
