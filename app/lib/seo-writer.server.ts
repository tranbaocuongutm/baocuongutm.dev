// Bài SEO tự động mỗi ngày (06:00 giờ VN), luân phiên hai chiến dịch: Chủ quán ↔ Cộng đồng game.
//  1. AI chọn chủ đề mới (tránh trùng bài đã có) + 3 câu tìm kiếm
//  2. Tìm trên web (Cloudflare Web Search API qua AI Gateway "default"), đọc 3 trang đầu thành Markdown
//  3. AI viết bài 900–1300 chữ: H2, FAQ, link nội bộ, nguồn tham khảo — không bịa số liệu
//  4. Lưu NHÁP gắn chiến dịch, gửi Telegram cho chủ site duyệt (Đăng ngay / Hẹn giờ / Lưu trữ)
// Tìm web tính phí vào tín dụng AI Gateway; hết tín dụng → vẫn viết từ kiến thức sẵn có và báo nạp thêm.
import type { RouterContextProvider } from "react-router";
import { cfContext } from "./context";
import { all, db, now, one, uid } from "./db.server";
import { modelForContext, runAi } from "./ai.server";
import { slugify, uniqueSlug } from "./slug";
import { SEGMENTS, type Segment } from "./newsletter.server";

type Ctx = Readonly<RouterContextProvider>;
const envOf = (c: Ctx) => c.get(cfContext).env;

export const CAMPAIGN_BRIEF: Record<Segment, string> = {
  owner: `Đối tượng: CHỦ QUÁN — người đang mở hoặc vận hành quán cà phê, xe cà phê mang đi, quán nước nhỏ ở Việt Nam.
Họ cần: mẹo vận hành, giảm chi phí, công thức/menu bán chạy, máy pha và thiết bị, marketing địa phương (Facebook, TikTok, Google Maps, Zalo), quản lý nhân viên, phần mềm bán hàng, xu hướng đồ uống, pháp lý cơ bản khi mở quán.
Tác giả có kinh nghiệm thật: chủ quán True Cafe và làm phần mềm/web cho quán.`,
  gamer: `Đối tượng: CỘNG ĐỒNG GAME — người chơi và người làm game Việt Nam trong nhóm Facebook của tác giả (game Đế Chế Vỉa Hè, pixel art, Godot).
Họ cần: tin và xu hướng game indie, hướng dẫn làm game (Godot, pixel art, thiết kế gameplay), mẹo chơi, câu chuyện phát triển game, công cụ miễn phí, sự kiện/cuộc thi game jam, tối ưu máy chơi game.
Tác giả là lập trình viên game, đang làm game Đế Chế Vỉa Hè.`,
};

type Found = { title: string; url: string; description?: string };

async function webSearch(c: Ctx, query: string, limit = 5): Promise<Found[]> {
  const ai = envOf(c).AI as unknown as { websearch(r: { gatewayId: string; query: string; limit?: number }): Promise<Response> };
  const r = await ai.websearch({ gatewayId: "default", query, limit });
  if (!r.ok) throw new Error(`websearch ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = (await r.json()) as Record<string, unknown>;
  const list = (j.items ?? j.results ?? (j.result as Record<string, unknown> | undefined)?.items ?? (j.result as Record<string, unknown> | undefined)?.results ?? []) as Found[];
  return list.filter((x) => x?.url && /^https?:\/\//.test(x.url)).map((x) => ({ title: String(x.title ?? x.url).slice(0, 200), url: x.url, description: String(x.description ?? "").slice(0, 500) }));
}

/** Tải một trang công khai và chuyển sang Markdown gọn (tối đa ~9k ký tự) */
async function readPage(c: Ctx, url: string): Promise<string> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12_000);
  try {
    const r = await fetch(url, { signal: ctl.signal, redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (compatible; baocuongutm-research/1.0)", Accept: "text/html" } });
    if (!r.ok || !/text\/html/.test(r.headers.get("content-type") ?? "")) return "";
    const html = (await r.text()).slice(0, 1_500_000);
    const ai = envOf(c).AI as unknown as { toMarkdown(f: { name: string; blob: Blob }[]): Promise<{ data?: string }[]> };
    const [m] = await ai.toMarkdown([{ name: "page.html", blob: new Blob([html], { type: "text/html" }) }]);
    return (m?.data ?? "").replace(/\n{3,}/g, "\n\n").slice(0, 9000);
  } catch { return ""; } finally { clearTimeout(timer); }
}

const pickJson = <T,>(s: string): T | null => { const m = s.match(/\{[\s\S]*\}/); try { return m ? JSON.parse(m[0]) as T : null; } catch { return null; } };

export type SeoResult = { ok: true; postId: string; title: string; campaign: Segment; sources: Found[]; searched: boolean } | { ok: false; error: string; campaign: Segment };

/** Chiến dịch hôm nay: luân phiên theo ngày (giờ VN) */
export const campaignForDay = (t: number): Segment => (Math.floor((t + 7 * 3600) / 86400) % 2 === 0 ? "owner" : "gamer");

export async function writeSeoPost(c: Ctx, campaign: Segment, authorId: string | null): Promise<SeoResult> {
  const d = db(c);
  const recent = await all<{ topic: string }>(d, "SELECT topic FROM seo_topics WHERE campaign = ? ORDER BY created_at DESC LIMIT 40", campaign);
  const titles = await all<{ title: string; slug: string; campaign: string | null }>(d,
    `SELECT t.title, t.slug, p.campaign FROM posts p JOIN post_translations t ON t.post_id = p.id AND t.lang = 'vi'
     WHERE p.type = 'post' AND p.status = 'published' ORDER BY (p.campaign = ?) DESC, p.published_at DESC LIMIT 30`, campaign);
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

  // 1) Chọn chủ đề
  const plan = pickJson<{ topic: string; keyword: string; queries: string[] }>((await runAi(c, "chat", {
    text: `${CAMPAIGN_BRIEF[campaign]}
Hôm nay ${today}. Đề xuất MỘT chủ đề bài blog SEO mới, hữu ích thực tế, có lượng tìm kiếm ở Việt Nam, khác hẳn các chủ đề đã viết:
${[...recent.map((r) => r.topic), ...titles.map((t) => t.title)].slice(0, 60).map((x) => `- ${x}`).join("\n") || "(chưa có)"}
Trả về DUY NHẤT JSON: {"topic":"tiêu đề làm việc","keyword":"từ khoá chính tiếng Việt","queries":["3 câu tìm kiếm web để nghiên cứu, ưu tiên tiếng Việt, có thể 1 câu tiếng Anh"]}`,
  }, { maxTokens: 2500 })).text.replace(/<think>[\s\S]*?<\/think>/g, ""));
  if (!plan?.topic || !plan.queries?.length) return { ok: false, error: "AI không đề xuất được chủ đề", campaign };

  // 2) Tìm web + đọc nguồn
  const sources: Found[] = [];
  let searchErr = "";
  for (const q of plan.queries.slice(0, 3)) {
    try {
      for (const f of await webSearch(c, q, 5)) if (!sources.some((s) => s.url === f.url)) sources.push(f);
    } catch (e) { searchErr = e instanceof Error ? e.message : String(e); break; }
  }
  const pages: { src: Found; md: string }[] = [];
  for (const s of sources.filter((x) => !/facebook\.com|tiktok\.com|youtube\.com|instagram\.com|baocuongutm\.dev/.test(x.url)).slice(0, 6)) {
    if (pages.length >= 3) break;
    const md = await readPage(c, s.url);
    if (md.length > 600) pages.push({ src: s, md });
  }
  const research = pages.length
    ? pages.map((p, i) => `### Nguồn [${i + 1}] ${p.src.title}\nURL: ${p.src.url}\n${p.md}`).join("\n\n")
    : sources.slice(0, 8).map((s, i) => `[${i + 1}] ${s.title} — ${s.url}\n${s.description ?? ""}`).join("\n");
  const used = pages.length ? pages.map((p) => p.src) : sources.slice(0, 8);

  // 3) Viết bài
  const internal = titles.slice(0, 12).map((t) => `- [${t.title}](/blog/${t.slug})`).join("\n");
  const prompt = `${CAMPAIGN_BRIEF[campaign]}

Viết một bài blog SEO tiếng Việt hoàn chỉnh về: "${plan.topic}" (từ khoá chính: "${plan.keyword}").
Yêu cầu:
- Dòng đầu tiên là tiêu đề (≤ 65 ký tự, chứa từ khoá), KHÔNG có dấu # hay chữ "Tiêu đề:".
- Sau đó là thân bài Markdown 900–1300 chữ: mở bài 2–3 câu nêu vấn đề của người đọc; 4–6 mục ## H2 rõ ràng (có thể ### H3); danh sách, bảng khi hợp; ví dụ thực tế ở Việt Nam; giọng thân thiện, gần gũi, như người trong nghề chia sẻ.
- Mục "## Câu hỏi thường gặp" gồm 3–4 câu hỏi dạng "### Câu hỏi?" kèm trả lời ngắn.
- Chèn 1–3 liên kết nội bộ phù hợp tự nhiên trong bài (chỉ dùng các link dưới đây, nếu không hợp thì bỏ):
${internal || "(chưa có)"}
- Chỉ dùng số liệu/sự kiện có trong tài liệu nghiên cứu; trích dẫn dạng [1], [2] ngay sau câu dùng nguồn. Không bịa số liệu. Không chép nguyên văn quá 1 câu từ nguồn.
- Kết bài có lời kêu gọi nhẹ nhàng: ${campaign === "owner" ? "để lại lời nhắn nếu cần tư vấn mở quán/phần mềm quán, hoặc đăng ký bản tin Chủ quán" : "tham gia nhóm Facebook cộng đồng game của tác giả (https://www.facebook.com/share/g/1CJ3SdeoRZ/) hoặc đăng ký bản tin Cộng đồng game"}.
- Cuối cùng mục "## Nguồn tham khảo" liệt kê các nguồn đã dùng dạng "[n] [Tên](URL)".

TÀI LIỆU NGHIÊN CỨU${pages.length ? "" : " (chỉ có đoạn mô tả — dùng thận trọng)"}:
${research || "(không có — chỉ dùng kiến thức phổ biến, chắc chắn đúng, không nêu số liệu cụ thể, bỏ mục Nguồn tham khảo)"}`;
  const model = await modelForContext(c, prompt.length + 8000);
  const out = (await runAi(c, "chat", { text: prompt }, { model, maxTokens: 6000 })).text.replace(/^```[a-z]*\n?|```$/g, "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  const lines = out.split("\n");
  const title = (lines.shift() ?? "").replace(/^#+\s*|\*\*/g, "").replace(/^(tiêu đề|title)\s*:\s*/i, "").trim().slice(0, 120);
  const body = lines.join("\n").trim();
  if (!title || body.length < 1500) return { ok: false, error: "AI viết bài quá ngắn hoặc lỗi định dạng", campaign };

  // 4) SEO meta + lưu nháp
  let seo = null as { title?: string; description?: string } | null;
  try { seo = (await runAi(c, "seo", { lang: "vi", title, text: body.slice(0, 5000) })).data as typeof seo; } catch { /* bỏ qua */ }
  let excerpt = "";
  try { excerpt = (await runAi(c, "excerpt", { lang: "vi", text: body.slice(0, 4000) })).text.slice(0, 300); } catch { /* bỏ qua */ }
  const slug = await uniqueSlug(slugify(plan.keyword || title, { max: 70, fallback: "bai-viet" }),
    async (x) => !!(await one(d, "SELECT 1 FROM post_translations WHERE lang = 'vi' AND slug = ?", x)), 80);
  const id = uid("p_");
  await d.batch([
    d.prepare("INSERT INTO posts (id, type, status, author_id, campaign) VALUES (?, 'post', 'draft', ?, ?)").bind(id, authorId, campaign),
    d.prepare("INSERT INTO post_translations (post_id, lang, slug, title, excerpt, body, seo_title, seo_desc) VALUES (?, 'vi', ?, ?, ?, ?, ?, ?)")
      .bind(id, slug, title, excerpt || null, body, seo?.title?.slice(0, 70) ?? null, seo?.description?.slice(0, 170) ?? null),
    d.prepare("INSERT INTO seo_topics (id, campaign, topic, keyword, post_id, sources, error) VALUES (?,?,?,?,?,?,?)")
      .bind(uid("st_"), campaign, plan.topic.slice(0, 200), plan.keyword?.slice(0, 100) ?? null, id, JSON.stringify(used.map((s) => ({ title: s.title, url: s.url }))), searchErr || null),
  ]);
  return { ok: true, postId: id, title, campaign, sources: used, searched: !searchErr && sources.length > 0 };
}

export const campaignLabel = (s: string | null | undefined) => (s && s in SEGMENTS ? SEGMENTS[s as Segment].vi : "");
export { now };
