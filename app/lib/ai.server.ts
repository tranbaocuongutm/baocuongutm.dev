// Trợ lý AI chạy trên Workers AI — viết nháp, dịch, tóm tắt, SEO, gợi ý tag, CRM.
import type { RouterContextProvider } from "react-router";
import { env } from "./db.server";
import { moduleSettings } from "./site.server";
import { anchorSlug, slugify, uniqueSlug } from "./slug";
import { ASR_MODELS, DEFAULT_ASR, DEFAULT_MODEL, DEFAULT_VISION, LONG_MODEL, modelInfo, VISION_MODELS } from "./ai-models";
import { keepLinks } from "./note";
import { localePath, type Lang } from "./i18n";

export type AiTask = "draft" | "rewrite" | "translate" | "excerpt" | "seo" | "seo_full" | "author_note" | "translate_short" | "tags" | "outline" | "crm_summary" | "crm_reply" | "chat" | "post_idea" | "tg_agent" | "tg_answer";

const SYSTEM = `Bạn là trợ lý biên tập cho CMS của Trần Bảo Cường (baocuongutm.dev) — lập trình viên web, phần mềm đa nền tảng, game, và chủ quán True Cafe.
Giọng văn: thân thiện, ngắn gọn, hài hước nhẹ, rõ ràng. Viết Markdown sạch. Không bịa số liệu, không bịa trích dẫn.
Chỉ trả về nội dung được yêu cầu, không thêm lời dẫn kiểu "Đây là…".
Không dùng emoji hay biểu tượng cảm xúc. Mặc định luôn viết bằng tiếng Việt, trừ khi yêu cầu nói rõ ngôn ngữ khác (vd. dịch sang English).`;

function prompt(task: AiTask, input: Record<string, string>) {
  const lang = input.lang === "en" ? "English" : "tiếng Việt";
  switch (task) {
    case "draft": return `Viết một bài blog bằng ${lang} về chủ đề sau, có tiêu đề cấp 2 (##), mở bài cuốn hút, 600–900 chữ.\nChủ đề/ghi chú:\n${input.topic}`;
    case "outline": return `Lập dàn ý chi tiết (Markdown, gạch đầu dòng) bằng ${lang} cho bài viết về:\n${input.topic}`;
    case "rewrite": return `Viết lại đoạn sau bằng ${lang} cho ${input.style || "mạch lạc, cuốn hút hơn"}, giữ nguyên ý và định dạng Markdown:\n\n${input.text}`;
    case "translate": return `Dịch bài Markdown sau sang ${input.to === "en" ? "English" : "tiếng Việt"} tự nhiên, giữ nguyên cấu trúc Markdown, link và code. Dòng đầu là tiêu đề đã dịch, dòng thứ hai để trống, sau đó là nội dung.\n\nTIÊU ĐỀ: ${input.title}\n\n${input.text}`;
    case "translate_short": return `Translate the following ${input.from === "en" ? "English" : "Vietnamese"} text into natural ${input.to === "en" ? "English" : "Vietnamese"}. Keep the tone, the first person voice and the paragraph breaks. Return only the translation.\n\n${input.text}`;
    case "excerpt": return `Viết đoạn tóm tắt 1–2 câu (tối đa 200 ký tự) bằng ${lang} cho bài sau:\n\n${input.text}`;
    case "seo": return `Trả về JSON {"title": "...", "description": "..."} cho SEO bằng ${lang}: title ≤ 60 ký tự, description ≤ 155 ký tự. Chỉ JSON.\n\nBài viết:\n${input.text}`;
    case "seo_full": return `Bạn là chuyên gia SEO tiếng Việt. Phân tích bài viết dưới đây (ngôn ngữ: ${lang}) và trả về DUY NHẤT một JSON:
{
  "keyword": "từ khoá chính — cụm người dùng thật sự gõ trên Google, 2–5 từ",
  "intent": "informational | commercial | transactional | navigational",
  "slug": "duong-dan-khong-dau, 3–7 từ, chứa từ khoá chính, bỏ từ thừa (của, và, là, những, các, một, thì, mà), không năm tháng",
  "title": "tiêu đề bài (H1) hấp dẫn, có từ khoá, ≤ 70 ký tự",
  "seo_title": "thẻ title: từ khoá đứng đầu, 45–60 ký tự, gợi lợi ích hoặc con số",
  "seo_desc": "meta description 120–155 ký tự: trả lời ngay ý định tìm kiếm, có từ khoá, kết bằng lời mời đọc",
  "excerpt": "tóm tắt 1–2 câu ≤ 200 ký tự",
  "tags": ["3–6 tag chữ thường, cụm người dùng hay tìm"],
  "alts": [{"src": "đường dẫn ảnh y nguyên trong bài", "alt": "mô tả ảnh cụ thể ≤ 125 ký tự, tự nhiên, có ngữ cảnh bài"}],
  "issues": ["tối đa 5 góp ý ngắn để bài dễ lên top hơn"]
}
Không bịa số liệu. Không nhồi từ khoá. Giữ đúng ngôn ngữ của bài.
${input.current ? `
Thông tin hiện có (cải thiện nếu chưa tốt):
${input.current}
` : ""}
TIÊU ĐỀ: ${input.title}

${input.text}`;
    case "author_note": return `Viết phần "Lời bình của tác giả" đặt cuối bài viết dưới đây, bằng ${lang}, ở ngôi thứ nhất ("mình"${input.lang === "en" ? ' → dùng "I"' : ""}) như chính Trần Bảo Cường đang trò chuyện với người đọc.
Hôm nay là ${input.today || "cuối năm 2026"} (giờ Việt Nam).
Yêu cầu:
- 100–140 chữ (tuyệt đối không quá 160), 2 đoạn ngắn, không tiêu đề, không gạch đầu dòng, không lặp lại tóm tắt bài.
- Đoạn 1: ngẫm nghĩ, cảm xúc thật khi làm/viết về chủ đề này — một khoảnh khắc, một nỗi lo hay niềm vui cụ thể mà người đọc nhóm này hay gặp.
- Đoạn 2: góc nhìn chuyên môn + một lời khuyên hành động được ngay; gắn với bối cảnh hiện tại (mùa, cuối năm, xu hướng chung của ngành) một cách gần gũi.
- Không bịa sự kiện, con số, tên người hay trích dẫn cụ thể. Không sáo rỗng ("trong thời đại 4.0", "hy vọng bài viết hữu ích"). Không nhắc mình là AI.
- Nhấn nhá: in đậm bằng **…** đúng 2–3 cụm ý đắt giá nhất (mỗi cụm 2–6 chữ), không in đậm cả câu.
${input.links ? `- BẮT BUỘC gắn 2–3 link Markdown dạng [cụm từ](đường dẫn) lên các từ khoá quan trọng, chữ hiển thị là cụm 2–5 chữ vốn nằm trong câu của bạn (KHÔNG chép nguyên tiêu đề mục/bài làm chữ link), đặt tự nhiên ngay trong câu (ví dụ: "…hãy bắt đầu với [bảng màu giới hạn](#bang-mau) trước khi…"). Ưu tiên 1 link tới một mục trong chính bài (#…) và 1 link tới bài liên quan. CHỈ dùng đúng các đường dẫn trong danh sách dưới đây, chép nguyên văn, không tự tạo đường dẫn khác:\n${input.links}` : "- Không chèn link."}
${input.existing ? `\nGhi chú/ý của tác giả để triển khai:\n${input.existing}\n` : ""}
TIÊU ĐỀ: ${input.title}

${input.text}`;
    case "tags": return `Gợi ý 3–6 tag ngắn (chữ thường) cho bài viết sau. Trả về JSON mảng chuỗi, chỉ JSON.\n\n${input.text}`;
    case "crm_summary": return `Tóm tắt khách hàng này cho nhân viên bán hàng (bằng tiếng Việt, 3–5 gạch đầu dòng: họ là ai, họ cần gì, mức độ tiềm năng, bước tiếp theo nên làm):\n\n${input.text}`;
    case "crm_reply": return `Soạn tin nhắn trả lời khách bằng ${lang}, lịch sự, ngắn gọn, đề xuất bước tiếp theo cụ thể. Thông tin khách và lịch sử:\n\n${input.text}`;
    case "chat": return input.text;
    case "tg_agent": return `Bạn là trợ lý quản trị website baocuongutm.dev, trò chuyện với chủ site qua Telegram (giờ Việt Nam, hôm nay ${input.today}).
Bối cảnh site hiện tại:
${input.context}

Tin nhắn của chủ site:
"""${input.text}"""

Hãy chọn MỘT hành động và trả về DUY NHẤT một JSON (ngắn, không giải thích):
{"action": "task" | "post" | "answer", "text": "...", "reply": "..."}
- "task": tin nhắn là việc cần làm/nhắc lịch → "text" là câu việc giữ nguyên mốc thời gian người dùng viết (vd "mai 9h gọi anh Vinh").
- "post": người dùng muốn viết/đăng một bài blog → "text" là ý tưởng bài đã làm rõ.
- "answer": câu hỏi, xin ý tưởng, nhờ tư vấn, trò chuyện → "text" và "reply" để trống (câu trả lời sẽ được viết riêng).
Với "task"/"post", "reply" là một câu xác nhận ngắn.`;
    case "tg_answer": return `Bạn là trợ lý quản trị website baocuongutm.dev, trò chuyện với chủ site (Trần Bảo Cường) qua Telegram. Hôm nay ${input.today} (giờ VN).
Bối cảnh site:
${input.context}
${input.doc ? `\nTài liệu người dùng đã gửi ("${input.docName}"), dùng để trả lời nếu câu hỏi liên quan:\n<<<\n${input.doc}\n>>>\n` : ""}
Trả lời tin nhắn sau bằng tiếng Việt, thân thiện, thực tế, tối đa 180 chữ (nếu hỏi về tài liệu: tối đa 350 chữ, trích đúng nội dung); được dùng **in đậm** và gạch đầu dòng "- " khi cần; không tiêu đề #, không bịa số liệu ngoài bối cảnh:
"""${input.text}"""`;
    case "post_idea": return `Viết một bài blog bằng ${lang} cho baocuongutm.dev từ ý tưởng/ghi chú dưới đây.
Yêu cầu: dòng ĐẦU TIÊN là tiêu đề bài (hấp dẫn, ≤ 70 ký tự, không có dấu #), dòng thứ hai để trống, sau đó là nội dung Markdown 500–800 chữ: mở bài cuốn hút, 3–5 mục có tiêu đề cấp 2 (##), kết bài gợi mở. Giữ giọng thân thiện, thực tế; không bịa số liệu hay trích dẫn.${input.image ? `\nBài có ảnh bìa: ${input.image}` : ""}
Ý tưởng/ghi chú:
${input.topic}`;
  }
}

const NO_THINK = ["seo", "tags", "excerpt", "crm_summary", "author_note", "translate", "translate_short", "post_idea", "tg_agent", "tg_answer"];

export type AiOpts = { model?: string; maxTokens?: number };

async function aiParams(context: Readonly<RouterContextProvider>, task: AiTask, input: Record<string, string>, opts: AiOpts = {}) {
  const cfg = await moduleSettings(context, "ai", { model: DEFAULT_MODEL, maxTokens: 1800 });
  if (opts.maxTokens) cfg.maxTokens = opts.maxTokens;
  return {
    model: (opts.model || modelInfo(cfg.model)?.id || DEFAULT_MODEL) as keyof AiModels,
    params: {
      messages: [{ role: "system", content: SYSTEM }, { role: "user", content: prompt(task, input) }],
      // Tác vụ ngắn không cần "suy nghĩ" (nhanh gấp nhiều lần); SEO toàn diện được nghĩ và có nhiều token hơn
      max_tokens: task === "seo_full" ? Math.max(4096, Number(cfg.maxTokens)) : task === "translate" ? Math.max(6144, Number(cfg.maxTokens)) : task === "post_idea" ? Math.max(4096, Number(cfg.maxTokens)) : cfg.maxTokens,
      ...(NO_THINK.includes(task) ? { chat_template_kwargs: { enable_thinking: false } } : {}),
    },
  };
}

/** Bỏ emoji khỏi chữ AI viết (site không dùng emoji); giữ dấu câu, mũi tên, ký hiệu thường */
const EMOJI = /(?:[\u{1F000}-\u{1FAFF}\u{2600}-\u{2712}\u{2714}-\u{2716}\u{2718}-\u{27BF}\u{2B50}\u{2B55}\u{23E9}-\u{23FA}\u{231A}\u{231B}]|[\u{1F1E6}-\u{1F1FF}]{2})[\u{FE0F}\u{200D}]? ?|\u{FE0F}/gu;
export const stripEmoji = (s: string) => s.replace(EMOJI, "");

export async function runAi(context: Readonly<RouterContextProvider>, task: AiTask, input: Record<string, string>, opts?: AiOpts) {
  const { model, params } = await aiParams(context, task, input, opts);
  const res = (await env(context).AI.run(model, params as never)) as { response?: string; choices?: { message?: { content?: string } }[] };
  const text = stripEmoji(res.response ?? res.choices?.[0]?.message?.content ?? "").trim();
  if (task === "seo" || task === "tags" || task === "seo_full" || task === "tg_agent") {
    const m = text.match(/[\[{][\s\S]*[\]}]/);
    try { return { text, data: m ? JSON.parse(m[0]) : null }; } catch { return { text, data: null }; }
  }
  return { text, data: null };
}

/** Chạy AI dạng luồng: trả từng mẩu chữ ngay khi mô hình viết ra (SSE của Workers AI, cả kiểu cũ lẫn kiểu OpenAI) */
export async function* streamAi(context: Readonly<RouterContextProvider>, task: AiTask, input: Record<string, string>, opts?: AiOpts): AsyncGenerator<string> {
  const { model, params } = await aiParams(context, task, input, opts);
  const stream = (await env(context).AI.run(model, { ...params, stream: true } as never)) as unknown as ReadableStream<Uint8Array>;
  const reader = stream.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>).getReader();
  let buf = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") return;
        try {
          const j = JSON.parse(data) as { response?: string; choices?: { delta?: { content?: string } }[] };
          const d = j.response ?? j.choices?.[0]?.delta?.content;
          const x = d && stripEmoji(d);
          if (x) yield x;
        } catch { /* dòng lỗi → bỏ */ }
      }
    }
  } finally { reader.releaseLock(); }
}

// ───────── Hậu kiểm kết quả SEO của AI: không tin AI 100%, chuẩn hoá theo luật của hệ thống ─────────
export type SeoSuggestion = {
  keyword: string; intent: string; slug: string; title: string; seo_title: string; seo_desc: string; excerpt: string;
  tags: string[]; alts: { src: string; alt: string }[]; issues: string[];
};

const cutWords = (s: unknown, max: number) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const c = t.slice(0, max + 1);
  return c.slice(0, Math.max(c.lastIndexOf(" "), max * 0.6)).replace(/[\s,;:–-]+$/, "").trim();
};

export function normalizeSeo(raw: unknown, body: string, title: string): SeoSuggestion | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const imgs = new Set([...body.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)].map((m) => m[1]));
  const kw = cutWords(r.keyword, 80);
  return {
    keyword: kw,
    intent: ["informational", "commercial", "transactional", "navigational"].includes(String(r.intent)) ? String(r.intent) : "informational",
    slug: slugify(String(r.slug || kw || title), { max: 60, fallback: slugify(title, { max: 60, fallback: "bai-viet" }) }),
    title: cutWords(r.title || title, 70),
    seo_title: cutWords(r.seo_title, 60),
    seo_desc: cutWords(r.seo_desc, 160),
    excerpt: cutWords(r.excerpt, 200),
    tags: [...new Set((Array.isArray(r.tags) ? r.tags : []).map((t) => cutWords(t, 40).toLowerCase()).filter(Boolean))].slice(0, 6),
    alts: (Array.isArray(r.alts) ? r.alts : [])
      .map((a) => ({ src: String((a as { src?: unknown })?.src ?? ""), alt: cutWords((a as { alt?: unknown })?.alt, 125).replace(/[\[\]]/g, "") }))
      .filter((a) => imgs.has(a.src) && a.alt),
    issues: (Array.isArray(r.issues) ? r.issues : []).map((i) => cutWords(i, 200)).filter(Boolean).slice(0, 5),
  };
}

// ───────── Ảnh: AI nhìn ảnh để viết alt + đặt tên tệp ─────────
const b64 = (u8: Uint8Array) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
export const VISION_MAX = 5 * 1024 * 1024;

/** Trả về { alt, name } hoặc null nếu ảnh quá lớn / AI lỗi — không bao giờ chặn việc tải lên */
export async function describeImage(context: Readonly<RouterContextProvider>, bytes: Uint8Array, mime: string, hint = ""): Promise<{ alt: string; name: string } | null> {
  if (bytes.length > VISION_MAX || !/^image\/(jpeg|png|webp|gif)$/.test(mime)) return null;
  try {
    const cfg = await moduleSettings(context, "ai", { model: DEFAULT_MODEL, visionModel: DEFAULT_VISION });
    const vm = VISION_MODELS.find((m) => m.id === cfg.visionModel)?.id ?? VISION_MODELS.find((m) => m.id === cfg.model)?.id ?? DEFAULT_VISION;
    const res = (await env(context).AI.run(vm as keyof AiModels, {
      messages: [{ role: "user", content: [
        { type: "text", text: `Bạn viết alt text SEO cho ảnh trên blog tiếng Việt (làm game, đồ hoạ, kinh doanh cà phê).${hint ? ` Ngữ cảnh: ${hint}.` : ""}
Trả về DUY NHẤT JSON {"alt": "mô tả cụ thể nội dung ảnh bằng tiếng Việt, 1 câu ≤ 120 ký tự, không mở đầu bằng 'Hình ảnh'/'Ảnh'", "name": "tên tệp 3–6 từ tiếng Việt nêu chủ thể chính"}` },
        { type: "image_url", image_url: { url: `data:${mime};base64,${b64(bytes)}` } },
      ] }],
      max_tokens: 300,
      chat_template_kwargs: { enable_thinking: false },
    } as never)) as { response?: string; choices?: { message?: { content?: string } }[] };
    const text = (res.response ?? res.choices?.[0]?.message?.content ?? "").trim();
    const j = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? "null") as { alt?: string; name?: string } | null;
    const alt = cutWords(j?.alt, 125).replace(/[\[\]"]/g, "");
    if (!alt) return null;
    return { alt, name: slugify(j?.name || alt, { max: 60, fallback: "anh" }) };
  } catch { return null; }
}

/** Làm sạch lời bình AI: bỏ tiêu đề/ngoặc kép bao ngoài, giữ tối đa 2 đoạn */
export function cleanNote(text: string) {
  return text.replace(/^\s*(#+\s*)?(lời bình[^\n]*|author'?s note[^\n]*)\n+/i, "").replace(/^["“]|["”]$/g, "")
    .split(/\n{2,}/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 3).join("\n\n").slice(0, 1500);
}

/** Bài đã đăng mà chưa có lời bình → AI soạn (chạy ngầm sau khi lưu, không chặn người dùng) */
/** Lời bình cần (viết lại): chưa có, hoặc do AI viết theo kiểu cũ (trước khi có in đậm + link, mốc 09/12/2026) — mỗi bài chỉ viết lại một lần */
export const NOTE_DUE = "(author_note IS NULL OR trim(author_note) = '' OR (author_note_by = 'ai' AND author_note_at < 1796809800))";

/** Bài đặc san khoa học: không để AI tự thêm lời bình hay tự dịch rồi đăng khi chưa qua bộ kiểm chuẩn */
const inSeries = async (d: D1Database, id: string) => !!(await d.prepare("SELECT 1 FROM posts WHERE id = ? AND series_id IS NOT NULL").bind(id).first());

export async function fillAuthorNotes(context: Readonly<RouterContextProvider>, postId: string, today: string) {
  const d = env(context).DB;
  if (await inSeries(d, postId)) return;
  const rows = (await d.prepare(`SELECT lang, title, body FROM post_translations WHERE post_id = ? AND ${NOTE_DUE} AND length(body) > 200`).bind(postId).all<{ lang: string; title: string; body: string }>()).results;
  for (const r of rows) {
    try {
      // Link được phép: các mục trong chính bài (#mục) + bài liên quan cùng ngôn ngữ trên site
      const heads = [...r.body.matchAll(/^##\s+(.+)$/gm)].slice(0, 8).map((m) => ({ text: m[1].trim(), url: `#${anchorSlug(m[1])}` }));
      const others = (await d.prepare(`SELECT t.title, t.slug FROM post_translations t JOIN posts p ON p.id = t.post_id
        WHERE t.lang = ? AND p.status = 'published' AND p.type = 'post' AND p.id != ? ORDER BY p.published_at DESC LIMIT 12`).bind(r.lang, postId).all<{ title: string; slug: string }>()).results
        .map((o) => ({ text: o.title, url: localePath(r.lang as Lang, `/blog/${o.slug}`) }));
      const all = [...heads, ...others];
      const links = all.map((l) => `  ${l.url} — ${l.text}`).join("\n");
      const out = await runAi(context, "author_note", { lang: r.lang, title: r.title, text: r.body.slice(0, 20_000), today, links });
      const note = keepLinks(cleanNote(out.text).replace(/\]\(\s+/g, "](").replace(/\s+\)/g, ")"), new Set(all.map((l) => l.url)));
      if (note.length > 80) await d.prepare(`UPDATE post_translations SET author_note = ?, author_note_by = 'ai', author_note_at = unixepoch() WHERE post_id = ? AND lang = ? AND ${NOTE_DUE}`).bind(note, postId, r.lang).run();
    } catch { /* lần sau sẽ thử lại */ }
  }
}

/** Dịch một bài đã đăng sang ngôn ngữ còn thiếu (mặc định vi → en): tiêu đề, slug, nội dung, tóm tắt, SEO, lời bình */
export async function translatePost(context: Readonly<RouterContextProvider>, postId: string, from = "vi", to = "en") {
  const d = env(context).DB;
  if (await inSeries(d, postId)) return false;
  const src = await d.prepare("SELECT * FROM post_translations WHERE post_id = ? AND lang = ?").bind(postId, from)
    .first<{ title: string; body: string; author_note: string | null; author_note_by: string | null; author_note_at: number | null }>();
  if (!src || src.body.length < 200) return false;
  if (await d.prepare("SELECT 1 FROM post_translations WHERE post_id = ? AND lang = ?").bind(postId, to).first()) return false;

  const out = (await runAi(context, "translate", { to, title: src.title, text: src.body })).text
    .replace(/^```(?:markdown)?\s*|\s*```$/g, "").trim();
  const [first, ...rest] = out.split("\n");
  const title = first.replace(/^#+\s*/, "").replace(/^(title|tiêu đề)\s*:\s*/i, "").replace(/^["“]|["”]$/g, "").trim().slice(0, 200);
  const body = rest.join("\n").trim();
  // bản dịch bị cắt cụt/hỏng → bỏ, lượt cron sau thử lại
  if (!title || body.length < src.body.length * 0.6 || (src.body.match(/^#{2,3} /gm)?.length ?? 0) > (body.match(/^#{2,3} /gm)?.length ?? 0) + 1) return false;

  const [seo, excerpt, note] = await Promise.all([
    runAi(context, "seo", { lang: to, text: body.slice(0, 8000) }).catch(() => null),
    runAi(context, "excerpt", { lang: to, text: body.slice(0, 8000) }).catch(() => null),
    src.author_note ? runAi(context, "translate_short", { from, to, text: src.author_note }).catch(() => null) : Promise.resolve(null),
  ]);
  const sd = (seo?.data ?? {}) as { title?: string; description?: string };
  const taken = new Set((await d.prepare("SELECT slug FROM post_translations WHERE lang = ?").bind(to).all<{ slug: string }>()).results.map((r) => r.slug));
  const slug = await uniqueSlug(slugify(title, { max: 70, fallback: "post" }), (x) => taken.has(x), 80);
  const noteText = note?.text ? cleanNote(note.text) : null;
  await d.prepare(`INSERT INTO post_translations (post_id, lang, slug, title, excerpt, body, seo_title, seo_desc, author_note, author_note_by, author_note_at, translated_by, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?, 'ai', unixepoch()) ON CONFLICT(post_id, lang) DO NOTHING`)
    .bind(postId, to, slug, title, excerpt?.text.replace(/^["“]|["”]$/g, "").trim().slice(0, 300) || null, body,
      sd.title?.slice(0, 120) || null, sd.description?.slice(0, 300) || null,
      noteText, noteText ? src.author_note_by : null, noteText ? src.author_note_at : null).run();
  return true;
}

// ───────── Ảnh, ghi âm, tài liệu dài ─────────
/** Hỏi AI về một ảnh (mô hình đọc ảnh trong cài đặt) */
export async function askImage(context: Readonly<RouterContextProvider>, bytes: Uint8Array, mime: string, question: string) {
  if (bytes.length > VISION_MAX) return null;
  const cfg = await moduleSettings(context, "ai", { model: DEFAULT_MODEL, visionModel: DEFAULT_VISION });
  const vm = VISION_MODELS.find((m) => m.id === cfg.visionModel)?.id ?? DEFAULT_VISION;
  const res = (await env(context).AI.run(vm as keyof AiModels, {
    messages: [{ role: "system", content: SYSTEM }, { role: "user", content: [
      { type: "text", text: `Trả lời BẰNG TIẾNG VIỆT (kể cả khi chữ trong ảnh là tiếng Anh; chỉ giữ nguyên tên riêng/thuật ngữ), ngắn gọn, rõ ràng, được dùng **in đậm** và gạch đầu dòng "- ".\n\nCâu hỏi về ảnh: ${question}` },
      { type: "image_url", image_url: { url: `data:${mime};base64,${b64(bytes)}` } },
    ] }],
    max_tokens: 900, chat_template_kwargs: { enable_thinking: false },
  } as never)) as { response?: string; choices?: { message?: { content?: string } }[] };
  return (res.response ?? res.choices?.[0]?.message?.content ?? "").trim() || null;
}

/** Ghi âm (ogg/opus của Telegram, mp3, m4a, wav…) → chữ */
export async function transcribe(context: Readonly<RouterContextProvider>, bytes: Uint8Array) {
  const cfg = await moduleSettings(context, "ai", { asrModel: DEFAULT_ASR });
  const m = ASR_MODELS.find((x) => x.id === cfg.asrModel)?.id ?? DEFAULT_ASR;
  const input = m.includes("large-v3-turbo") ? { audio: b64(bytes), language: "vi" } : { audio: Array.from(bytes) };
  const r = (await env(context).AI.run(m as keyof AiModels, input as never)) as { text?: string };
  return (r.text ?? "").trim();
}

/** PDF, Word, Excel, HTML, ảnh… → Markdown (Workers AI toMarkdown) */
export async function docToMarkdown(context: Readonly<RouterContextProvider>, name: string, bytes: Uint8Array, mime: string) {
  if (/^text\/|json|csv|xml|markdown/.test(mime) || /\.(txt|md|csv|json|log)$/i.test(name)) return new TextDecoder().decode(bytes);
  const ai = env(context).AI as unknown as { toMarkdown(files: { name: string; blob: Blob }[]): Promise<{ data?: string; error?: string }[]> };
  const [r] = await ai.toMarkdown([{ name, blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }) }]);
  return r?.data ?? "";
}

/** Chọn mô hình đủ sức đọc ngữ cảnh dài (ước ~3 ký tự/token tiếng Việt) */
export async function modelForContext(context: Readonly<RouterContextProvider>, chars: number) {
  const cfg = await moduleSettings(context, "ai", { model: DEFAULT_MODEL });
  const cur = modelInfo(cfg.model) ?? modelInfo(DEFAULT_MODEL)!;
  return chars / 3 > cur.ctx * 0.7 ? LONG_MODEL : cur.id;
}
