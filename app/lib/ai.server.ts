// Trợ lý AI chạy trên Workers AI — viết nháp, dịch, tóm tắt, SEO, gợi ý tag, CRM.
import type { RouterContextProvider } from "react-router";
import { env } from "./db.server";
import { moduleSettings } from "./site.server";

export type AiTask = "draft" | "rewrite" | "translate" | "excerpt" | "seo" | "tags" | "outline" | "crm_summary" | "crm_reply" | "chat";

const SYSTEM = `Bạn là trợ lý biên tập cho CMS của Trần Bảo Cường (baocuongutm.dev) — lập trình viên web, phần mềm đa nền tảng, game, và chủ quán True Cafe.
Giọng văn: thân thiện, ngắn gọn, hài hước nhẹ, rõ ràng. Viết Markdown sạch. Không bịa số liệu, không bịa trích dẫn.
Chỉ trả về nội dung được yêu cầu, không thêm lời dẫn kiểu "Đây là…".`;

function prompt(task: AiTask, input: Record<string, string>) {
  const lang = input.lang === "en" ? "English" : "tiếng Việt";
  switch (task) {
    case "draft": return `Viết một bài blog bằng ${lang} về chủ đề sau, có tiêu đề cấp 2 (##), mở bài cuốn hút, 600–900 chữ.\nChủ đề/ghi chú:\n${input.topic}`;
    case "outline": return `Lập dàn ý chi tiết (Markdown, gạch đầu dòng) bằng ${lang} cho bài viết về:\n${input.topic}`;
    case "rewrite": return `Viết lại đoạn sau bằng ${lang} cho ${input.style || "mạch lạc, cuốn hút hơn"}, giữ nguyên ý và định dạng Markdown:\n\n${input.text}`;
    case "translate": return `Dịch bài Markdown sau sang ${input.to === "en" ? "English" : "tiếng Việt"} tự nhiên, giữ nguyên cấu trúc Markdown, link và code. Dòng đầu là tiêu đề đã dịch, dòng thứ hai để trống, sau đó là nội dung.\n\nTIÊU ĐỀ: ${input.title}\n\n${input.text}`;
    case "excerpt": return `Viết đoạn tóm tắt 1–2 câu (tối đa 200 ký tự) bằng ${lang} cho bài sau:\n\n${input.text}`;
    case "seo": return `Trả về JSON {"title": "...", "description": "..."} cho SEO bằng ${lang}: title ≤ 60 ký tự, description ≤ 155 ký tự. Chỉ JSON.\n\nBài viết:\n${input.text}`;
    case "tags": return `Gợi ý 3–6 tag ngắn (chữ thường) cho bài viết sau. Trả về JSON mảng chuỗi, chỉ JSON.\n\n${input.text}`;
    case "crm_summary": return `Tóm tắt khách hàng này cho nhân viên bán hàng (bằng tiếng Việt, 3–5 gạch đầu dòng: họ là ai, họ cần gì, mức độ tiềm năng, bước tiếp theo nên làm):\n\n${input.text}`;
    case "crm_reply": return `Soạn tin nhắn trả lời khách bằng ${lang}, lịch sự, ngắn gọn, đề xuất bước tiếp theo cụ thể. Thông tin khách và lịch sử:\n\n${input.text}`;
    case "chat": return input.text;
  }
}

export async function runAi(context: Readonly<RouterContextProvider>, task: AiTask, input: Record<string, string>) {
  const cfg = await moduleSettings(context, "ai", { model: "@cf/google/gemma-4-26b-a4b-it", maxTokens: 1800 });
  const res = (await env(context).AI.run(cfg.model as keyof AiModels, {
    messages: [{ role: "system", content: SYSTEM }, { role: "user", content: prompt(task, input) }],
    max_tokens: cfg.maxTokens,
  } as never)) as { response?: string; choices?: { message?: { content?: string } }[] };
  const text = (res.response ?? res.choices?.[0]?.message?.content ?? "").trim();
  if (task === "seo" || task === "tags") {
    const m = text.match(/[\[{][\s\S]*[\]}]/);
    try { return { text, data: m ? JSON.parse(m[0]) : null }; } catch { return { text, data: null }; }
  }
  return { text, data: null };
}
