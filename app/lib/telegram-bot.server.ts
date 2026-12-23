// Bot Telegram làm bảng điều khiển: đăng bài, hẹn giờ, việc cần làm, nhắc lịch, xem khách/thư, bật tắt việc tự động.
// Chỉ người quản trị (chat đã kết nối) mới dùng được; người lạ được mời gửi lời nhắn qua form.
import { notReady } from "~/lib/science.server";
import { sendPwLink } from "~/lib/pw-link.server";
import type { RouterContextProvider } from "react-router";
import { cfContext } from "./context";
import { all, db, json, now, one, run, uid } from "./db.server";
import { askImage, describeImage, docToMarkdown, fillAuthorNotes, modelForContext, runAi, streamAi, transcribe } from "./ai.server";
import { getSite, moduleOn } from "./site.server";
import { localePath } from "./i18n";
import { pingLater } from "./indexnow.server";
import { imageMeta, mediaKey, mediaUrl, titleFromFile } from "./media.server";
import { stampImage } from "./image-meta";
import { slugify, uniqueSlug } from "./slug";
import { fmtDateTime, fmtDay } from "./time";
import { nextRepeat, parseWhen, type Repeat } from "./vn-when";
import { randomToken } from "./auth.server";
import { paperOf, writeLongPost } from "./long-post.server";
import { addFigures, figureCount } from "./auto-figures.server";
import { DISCIPLINES } from "./fields";
import { prose, wordCount } from "./markdown";
import type { PaperInfo } from "./paper";
import { campaignForDay, campaignLabel, writeSeoPost } from "./seo-writer.server";
import { DEFAULT_REPLY, mutateTg, saveTg, tgApi, tgMenuButton, tgConfig, tgDownload, tgEsc as esc, type TgAdmin, type TgConfig, type TgPending } from "./telegram.server";

type Ctx = Readonly<RouterContextProvider>;
type Btn = { text: string; callback_data?: string; url?: string; web_app?: { url: string } };
type Kb = Btn[][];
type Chat = { id: number; type: string; first_name?: string; username?: string };
type Msg = {
  message_id: number; chat: Chat; text?: string; caption?: string;
  voice?: { file_id: string; duration: number; file_size?: number };
  audio?: { file_id: string; duration: number; file_size?: number; mime_type?: string };
  video_note?: { file_id: string; duration: number; file_size?: number };
  photo?: { file_id: string; file_size?: number; width: number; height: number }[];
  document?: { file_id: string; mime_type?: string; file_name?: string; file_size?: number };
};
export type Update = {
  update_id: number;
  message?: Msg;
  callback_query?: { id: string; data?: string; message?: Msg; from: { id: number } };
  stopped_message_generation?: { draft_id?: number; chat?: { id: number } };
  my_chat_member?: { chat: Chat; new_chat_member: { status: string } };
};

const SITE = (c: Ctx) => (c.get(cfContext).env as { SITE_URL?: string }).SITE_URL ?? "https://baocuongutm.dev";
const envOf = (c: Ctx) => c.get(cfContext).env;
const VN_STATUS: Record<string, string> = { draft: "Nháp", review: "Chờ duyệt", scheduled: "Hẹn giờ", published: "Đã đăng", archived: "Lưu trữ" };
const REPEAT_VN: Record<string, string> = { daily: "hằng ngày", weekly: "hằng tuần", monthly: "hằng tháng" };

// ───────── Gửi / sửa tin ─────────
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
/** Chia HTML theo đoạn (thẻ của mdLite không vắt qua đoạn) để mỗi tin ≤ 3900 ký tự */
function chunks(html: string, max = 3900) {
  if (html.length <= max) return [html];
  const out: string[] = [];
  let cur = "";
  for (const para of html.split("\n\n")) {
    const piece = para.length > max ? plain(para).slice(0, max) : para;
    if ((cur ? cur.length + 2 : 0) + piece.length > max) { out.push(cur); cur = piece; } else cur = cur ? `${cur}\n\n${piece}` : piece;
  }
  if (cur) out.push(cur);
  return out;
}
/** Gửi tin HTML: tự chia tin dài, lỗi định dạng thì gửi lại dạng chữ thường; bàn phím gắn vào tin cuối */
export async function send(c: Ctx, chat: number, html: string, kb?: Kb) {
  const parts = chunks(html);
  let last: { ok: boolean; result?: unknown; description?: string } = { ok: false };
  for (let i = 0; i < parts.length; i++) {
    const markup = kb && i === parts.length - 1 ? { reply_markup: { inline_keyboard: kb } } : {};
    last = await tgApi(envOf(c), "sendMessage", { chat_id: chat, text: parts[i], parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...markup });
    if (!last.ok) {
      console.error("tg send", last.description);
      last = await tgApi(envOf(c), "sendMessage", { chat_id: chat, text: plain(parts[i]).slice(0, 4000), link_preview_options: { is_disabled: true }, ...markup });
    }
  }
  return last;
}
const edit = (c: Ctx, chat: number, msgId: number, html: string, kb?: Kb) =>
  tgApi(envOf(c), "editMessageText", { chat_id: chat, message_id: msgId, text: html.length > 4000 ? plain(html).slice(0, 4000) : html, ...(html.length > 4000 ? {} : { parse_mode: "HTML" }), link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: kb ?? [] } });
const typing = (c: Ctx, chat: number) => tgApi(envOf(c), "sendChatAction", { chat_id: chat, action: "typing" });

export const APP_PATH = "/admin/tg";
const MENU: Kb = [
  [{ text: "Tổng quan", callback_data: "m:stats" }, { text: "Bài viết", callback_data: "m:posts" }],
  [{ text: "Lịch đăng", callback_data: "m:queue" }, { text: "Việc cần làm", callback_data: "m:tasks" }],
  [{ text: "Khách mới", callback_data: "m:leads" }, { text: "Thư mới", callback_data: "m:mail" }],
  [{ text: "Tự động", callback_data: "m:cron" }, { text: "Hướng dẫn", callback_data: "m:help" }],
];
const menu = (c: Ctx): Kb => [[{ text: "Mở app quản trị", web_app: { url: `${SITE(c)}${APP_PATH}` } }], ...MENU];


const HELP = `<b>Bot quản trị baocuongutm.dev</b>

<b>Viết bài</b>
• <code>/new ý tưởng</code>: AI viết nháp, bạn bấm Đăng hoặc Hẹn giờ
• Gửi ảnh kèm chú thích: ảnh làm bìa, chú thích là ý tưởng
• Gửi ảnh kèm câu hỏi: AI xem ảnh và trả lời

<b>Ghi âm, tài liệu</b>
• Gửi ghi âm: bot nghe và làm theo
• Gửi PDF, Word, Excel: bot đọc và tóm tắt

<b>Việc cần làm</b>
• <code>/task mai 9h gọi khách</code>
• <code>/task mỗi ngày 8h đọc tin</code>
• /tasks: xem và đánh dấu xong

<b>Khác</b>
• /stats số liệu · /leads khách mới · /mail thư mới
• /cron việc tự động · /invite mời người · /matkhau đặt mật khẩu web

Nhắn chữ bất kỳ: bot hỏi bạn muốn biến thành bài viết hay việc.`;

// ───────── Điều phối ─────────
export async function handleUpdate(c: Ctx, u: Update) {
  // Telegram gửi lại khi chậm → mỗi update chỉ xử lý một lần
  const fresh = await db(c).prepare("INSERT OR IGNORE INTO tg_updates (update_id) VALUES (?)").bind(u.update_id).run();
  if (!fresh.meta.changes) return;
  if (u.stopped_message_generation?.draft_id) {
    await db(c).prepare("INSERT OR IGNORE INTO tg_stops (draft_id) VALUES (?)").bind(u.stopped_message_generation.draft_id).run();
    return;
  }
  // Từ chối mọi kết nối ngoài chat riêng: bị thêm vào nhóm/kênh → rời ngay
  const outside = u.my_chat_member?.chat ?? (u.message && u.message.chat.type !== "private" ? u.message.chat : null);
  if (outside && outside.type !== "private") {
    if (u.my_chat_member?.new_chat_member.status !== "left" && u.my_chat_member?.new_chat_member.status !== "kicked") await tgApi(envOf(c), "leaveChat", { chat_id: outside.id });
    return;
  }
  if (u.callback_query) return onCallback(c, u.callback_query);
  if (u.message) return onMessage(c, u.message);
}

const adminOf = (cfg: TgConfig, chatId: number) => cfg.admins?.find((a) => a.id === chatId);

async function onMessage(c: Ctx, m: Msg) {
  const cfg = await tgConfig(envOf(c));
  const text = (m.text ?? m.caption ?? "").trim();
  const [cmd0, ...restParts] = text.split(/\s+/);
  const cmd = cmd0?.startsWith("/") ? cmd0.split("@")[0].toLowerCase() : "";
  const arg = restParts.join(" ").trim();

  // Kết nối: mã một lần của chủ, hoặc mã mời
  if (cmd === "/start" && arg) return link(c, cfg, m.chat, arg);

  const me = adminOf(cfg, m.chat.id);
  if (!me) return stranger(c, cfg, m.chat.id);

  if (m.photo?.length || (m.document && m.document.mime_type?.startsWith("image/"))) return onPhoto(c, m, me, text);
  if (m.voice || m.audio || m.video_note) return onVoice(c, m, me);
  if (m.document) return onDocument(c, m, me, text);
  if (!text) return send(c, m.chat.id, "Mình đọc được chữ, ghi âm, ảnh và tài liệu (PDF, Word…). Gõ /menu để mở bảng điều khiển.");

  switch (cmd) {
    case "/start": case "/menu": return send(c, m.chat.id, `Chào ${esc(me.name)}! Chọn việc cần làm:`, menu(c));
    case "/help": return send(c, m.chat.id, HELP, menu(c));
    case "/ping": return send(c, m.chat.id, "Bot vẫn chạy.");
    case "/matkhau": case "/password": {
      if (m.chat.type && m.chat.type !== "private") return send(c, m.chat.id, "Lệnh này chỉ dùng trong chat riêng với bot.");
      if (!me.userId && me.role !== "owner") return send(c, m.chat.id, "Tài khoản Telegram này chưa liên kết tài khoản web. Nhờ chủ site tạo tài khoản cho bạn trước.");
      const r = await sendPwLink(envOf(c), SITE(c), me, !!me.userId);
      if (r === "cooldown") return send(c, m.chat.id, "Vừa gửi link xong, đợi 1 phút rồi thử lại nhé.");
      if (r === "fail") return send(c, m.chat.id, "Không gửi được link, thử lại sau.");
      return;
    }
    case "/cancel": await setPending(c, m.chat.id, null); return send(c, m.chat.id, "Đã huỷ.");
    case "/forget": await run(db(c), "DELETE FROM tg_context WHERE chat_id = ?", m.chat.id); return send(c, m.chat.id, "Đã bỏ tài liệu đang dùng làm ngữ cảnh.");
    case "/new": case "/bai":
      if (!arg) { await setPending(c, m.chat.id, { kind: "idea", at: now() }); return send(c, m.chat.id, "Gửi ý tưởng hoặc ghi chú cho bài viết nhé (hoặc /cancel)."); }
      return newPost(c, m.chat.id, me, arg);
    case "/posts": return send(c, m.chat.id, ...(await postsView(c, arg)));
    case "/queue": return send(c, m.chat.id, ...(await queueView(c)));
    case "/task": case "/viec":
      if (!arg) return send(c, m.chat.id, "Ví dụ: <code>/task mai 9h gọi khách</code> hoặc <code>/task mỗi ngày 8h đọc tin</code>");
      return addTask(c, m.chat.id, arg);
    case "/tasks": return send(c, m.chat.id, ...(await tasksView(c)));
    case "/stats": return send(c, m.chat.id, ...(await statsView(c)));
    case "/leads": return send(c, m.chat.id, ...(await leadsView(c)));
    case "/mail": return send(c, m.chat.id, ...(await mailView(c)));
    case "/cron": return send(c, m.chat.id, ...(await cronView(c, me)));
    case "/invite":
      if (me.role !== "owner") return send(c, m.chat.id, "Chỉ chủ site mới mời được người quản trị.");
      return invite(c, m.chat.id, cfg);
    case "/admins": return send(c, m.chat.id, ...adminsView(cfg, me));
    case "/stop":
      await mutateTg(envOf(c), (cur) => dropAdmin(cur, m.chat.id));
      await tgMenuButton(envOf(c), m.chat.id, false);
      return send(c, m.chat.id, "Đã ngắt kết nối khỏi bot. Vào Cài đặt → Telegram trên web để kết nối lại.");
  }
  if (cmd) return send(c, m.chat.id, "Không rõ lệnh này. Gõ /help để xem hướng dẫn.", menu(c));

  // Đang chờ câu trả lời
  const p = cfg.pending?.[String(m.chat.id)];
  if (p && now() - p.at < 3600) {
    await setPending(c, m.chat.id, null);
    if (p.kind === "schedule" && p.id && me.role === "owner") return schedulePost(c, m.chat.id, p.id, text);
    if (p.kind === "idea") return newPost(c, m.chat.id, me, text);
    if (p.kind === "cover" && p.id) return newPost(c, m.chat.id, me, text, p.id);
  }

  // Chữ thường: trợ lý AI hiểu ý (việc / bài viết / trả lời), hiện "Thinking…" trong lúc xử lý
  if (await moduleOn(c, "ai")) return agent(c, m.chat.id, me, text);
  const w = parseWhen(text);
  await setPending(c, m.chat.id, { kind: "idea", text, at: now() });
  return send(c, m.chat.id, `Bạn muốn làm gì với ghi chú này?${w ? `\nMình đọc được thời gian: <b>${fmtDateTime(w.at)}</b>${w.repeat ? ` (${REPEAT_VN[w.repeat]})` : ""}` : ""}`, [
    [{ text: "Thêm thành việc", callback_data: "i:task" }, { text: "Viết thành bài", callback_data: "i:post" }],
    [{ text: "Bỏ qua", callback_data: "i:no" }],
  ]);
}

async function onCallback(c: Ctx, q: NonNullable<Update["callback_query"]>) {
  const env = envOf(c);
  const cfg = await tgConfig(env);
  const me = adminOf(cfg, q.from.id);
  const answer = (text?: string) => tgApi(env, "answerCallbackQuery", { callback_query_id: q.id, ...(text ? { text } : {}) });
  if (!me || !q.message || !q.data) { await answer("Bạn không có quyền."); return; }
  const chat = q.message.chat.id, mid = q.message.message_id;
  const [kind, a, b] = q.data.split(":");
  const show = async (v: [string, Kb?]) => { await answer(); await edit(c, chat, mid, v[0], v[1]); };

  if (kind === "m") {
    const views: Record<string, () => Promise<[string, Kb?]>> = {
      stats: () => statsView(c), posts: () => postsView(c, ""), queue: () => queueView(c), tasks: () => tasksView(c),
      leads: () => leadsView(c), mail: () => mailView(c), cron: () => cronView(c, me),
      help: async () => [HELP, menu(c)], home: async () => ["Chọn việc cần làm:", menu(c)],
      drafts: () => postsView(c, "nhap"), published: () => postsView(c, "dang"),
    };
    return show(await (views[a] ?? views.home)());
  }

  if (kind === "p") {
    const owner = me.role === "owner";
    if (a === "v") return show(await postCard(c, b));
    if (a === "pub") {
      if (!owner) return answer("Chỉ chủ site được đăng bài.");
      const why = await notReady(c, [b]);
      if (why) { await answer("Bài chưa đạt chuẩn"); return send(c, chat, esc(why)); }
      await publishPost(c, b);
      await answer("Đã đăng!");
      return edit(c, chat, mid, ...(await postCard(c, b)));
    }
    if (a === "sch") {
      if (!owner) return answer("Chỉ chủ site được hẹn giờ đăng.");
      await setPending(c, chat, { kind: "schedule", id: b, at: now() });
      await answer();
      return send(c, chat, "Gửi thời điểm đăng, ví dụ: <code>20h</code>, <code>mai 8h30</code>, <code>15/12 9:00</code>, <code>thứ 6 19h</code> (hoặc /cancel).");
    }
    if (a === "draft") { if (!owner) return answer("Chỉ chủ site được đổi trạng thái bài."); await run(db(c), "UPDATE posts SET status='draft', updated_at=? WHERE id=?", now(), b); await answer("Đã chuyển về nháp"); return edit(c, chat, mid, ...(await postCard(c, b))); }
    if (a === "fig" || a === "fld" || a === "set") {
      if (!owner) return answer("Chỉ chủ site được sửa bài.");
      const [pid, slug] = b.split("~"), p = await postLite(c, pid);
      if (!p || p.series_id) return answer("Bài này không đổi được ở đây.");
      if (a === "fld") {
        await answer();
        return edit(c, chat, mid, `<b>${esc(p.title)}</b>\nChọn chuyên mục khoa học cho bài:`, [
          ...DISCIPLINES.map((x) => [{ text: x.name.vi ?? x.slug, callback_data: `p:set:${pid}~${x.slug}` }]),
          [{ text: "Không phải bài khoa học", callback_data: `p:set:${pid}~none` }], [{ text: "« Quay lại", callback_data: `p:v:${pid}` }]]);
      }
      if (a === "set") {
        const { discipline: _, ...rest } = json<PaperInfo>(p.paper, {}), next: PaperInfo = DISCIPLINES.some((x) => x.slug === slug) ? { ...rest, discipline: slug } : rest;
        await run(db(c), "UPDATE posts SET paper = ?, updated_at = ? WHERE id = ?", Object.keys(next).length ? JSON.stringify(next) : null, now(), pid);
        await answer("Đã đổi chuyên mục");
        return edit(c, chat, mid, ...(await postCard(c, pid)));
      }
      if (!(await moduleOn(c, "ai"))) return answer("Mô-đun AI đang tắt.");
      if (figureCount(p.body)) return answer("Bài đã có hình.");
      await answer("Đang vẽ, chờ khoảng nửa phút…");
      const stop = thinking(c, chat);
      const r = await addFigures(c, { title: p.title, body: p.body }).catch((e) => { console.error("tg figures", e); return null; }).finally(stop);
      if (!r?.count) return send(c, chat, "Mình chưa vẽ được hình nào hợp với bài này. Bạn thử lại sau nhé.");
      // Trong lúc vẽ có người sửa bài thì không ghi đè
      const w = await run(db(c), "UPDATE post_translations SET body = ?, updated_at = ? WHERE post_id = ? AND lang = 'vi' AND body = ?", r.body, now(), pid, p.body);
      if (!w.meta.changes) return send(c, chat, "Bài vừa được sửa ở nơi khác nên mình chưa ghi hình vào. Bấm Vẽ hình lại nhé.");
      await run(db(c), "INSERT INTO post_revisions (post_id, lang, title, body, user_id) VALUES (?, 'vi', ?, ?, ?)", pid, p.title, p.body, me.userId ?? null);
      await send(c, chat, `Đã vẽ ${r.count} hình cho bài.`);
      return edit(c, chat, mid, ...(await postCard(c, pid)));
    }
    if (a === "arc") {
      if (!owner) return answer("Chỉ chủ site được lưu trữ bài.");
      await run(db(c), "UPDATE posts SET status='archived', updated_at=? WHERE id=?", now(), b); await answer("Đã lưu trữ"); return edit(c, chat, mid, ...(await postCard(c, b)));
    }
  }

  if (kind === "t") {
    if (a === "clr") {
      const r = await run(db(c), "DELETE FROM tasks WHERE done = 1");
      await answer(`Đã xoá ${r.meta.changes ?? 0} việc đã xong`);
      return edit(c, chat, mid, ...(await tasksView(c)));
    }
    const t = await one<{ id: string; title: string; due_at: number | null; repeat: Repeat }>(db(c), "SELECT id, title, due_at, repeat FROM tasks WHERE id = ?", b);
    if (!t) return answer("Việc này không còn.");
    if (a === "d") {
      const next = t.repeat && t.due_at ? nextRepeat(t.due_at, t.repeat) : null;
      if (next) await run(db(c), "UPDATE tasks SET due_at=?, reminded_at=NULL WHERE id=?", next, t.id);
      else await run(db(c), "UPDATE tasks SET done=1, done_at=? WHERE id=?", now(), t.id);
      await answer(next ? `Xong! Lần tới: ${fmtDateTime(next)}` : "Xong!");
    } else if (a === "s1" || a === "sm") {
      const at = a === "s1" ? now() + 3600 : parseWhen("mai 8h")!.at;
      await run(db(c), "UPDATE tasks SET due_at=?, reminded_at=NULL WHERE id=?", at, t.id);
      await answer(`Hoãn tới ${fmtDateTime(at)}`);
    } else if (a === "x") { await run(db(c), "DELETE FROM tasks WHERE id=?", t.id); await answer("Đã xoá"); }
    return edit(c, chat, mid, ...(await tasksView(c)));
  }

  if (kind === "i") {
    const p = cfg.pending?.[String(chat)];
    await setPending(c, chat, null);
    if (a === "no" || !p?.text) { await answer(); return edit(c, chat, mid, "Đã bỏ qua."); }
    await answer();
    if (a === "task") { await edit(c, chat, mid, "Đang thêm việc…"); return addTask(c, chat, p.text); }
    await edit(c, chat, mid, "Đang viết bài…");
    return newPost(c, chat, me, p.text);
  }

  if (kind === "c") {
    if (me.role !== "owner") return answer("Chỉ chủ site được đổi.");
    if (a === "seonow" && (b === "owner" || b === "gamer")) {
      await mutateTg(env, (cur) => ({ seoQueue: [...(cur.seoQueue ?? []), b as "owner" | "gamer"].slice(-4) }));
      return answer(`Đã nhận: bài ${campaignLabel(b)}. Vài phút nữa bot gửi bản nháp để bạn duyệt.`);
    }
    const key = a as keyof TgConfig["auto"];
    if (key in cfg.auto) await mutateTg(env, (cur) => ({ auto: { ...cur.auto, [key]: !cur.auto[key] } }));
    return show(await cronView(c, me));
  }

  if (kind === "a" && a === "rm") {
    if (me.role !== "owner") return answer("Chỉ chủ site được gỡ.");
    const id = Number(b);
    if (id === me.id) return answer("Không tự gỡ chủ site ở đây — dùng /stop.");
    const next = await mutateTg(env, (cur) => dropAdmin(cur, id));
    await tgMenuButton(env, id, false);
    await answer("Đã gỡ");
    return edit(c, chat, mid, ...adminsView(next, me));
  }
  await answer();
}

// ───────── Người lạ, ghi âm, tài liệu ─────────
/** Người không phải quản trị viên: chỉ nhận tin trả lời mặc định (tối đa 1 lần / 6 giờ), không dùng được chức năng nào */
async function stranger(c: Ctx, cfg: TgConfig, chat: number) {
  if (!cfg.strangerReply) return;
  const seen = await one<{ at: number }>(db(c), "SELECT at FROM tg_seen WHERE chat_id = ?", chat);
  if (seen && now() - seen.at < 6 * 3600) return;
  await run(db(c), "INSERT INTO tg_seen (chat_id, at) VALUES (?, ?) ON CONFLICT(chat_id) DO UPDATE SET at = excluded.at", chat, now());
  const text = (cfg.reply?.trim() || DEFAULT_REPLY).replaceAll("{site}", SITE(c));
  await send(c, chat, esc(text), [[{ text: "Gửi lời nhắn", url: `${SITE(c)}/#contact` }]]);
}

async function onVoice(c: Ctx, m: Msg, me: TgAdmin) {
  if (!(await moduleOn(c, "ai"))) return send(c, m.chat.id, "Mô-đun AI đang tắt nên mình chưa nghe được ghi âm.");
  const f = m.voice ?? m.audio ?? m.video_note!;
  if ((f.file_size ?? 0) > 20 * 1024 * 1024) return send(c, m.chat.id, "Ghi âm quá 20 MB, Telegram không cho bot tải về.");
  const stop = thinking(c, m.chat.id);
  try {
    const bytes = await tgDownload(envOf(c), f.file_id);
    if (!bytes) throw new Error("download");
    const text = await transcribe(c, bytes);
    stop();
    if (!text) return send(c, m.chat.id, "Mình chưa nghe rõ, bạn nói lại giúp nhé.");
    await send(c, m.chat.id, `Ghi âm: <i>${esc(text.slice(0, 1500))}</i>`);
    if (text.length > 1500 || f.duration > 120) {
      // Ghi âm dài: giữ làm tài liệu để hỏi tiếp
      await run(db(c), "INSERT INTO tg_context (chat_id, name, text, at) VALUES (?,?,?,?) ON CONFLICT(chat_id) DO UPDATE SET name=excluded.name, text=excluded.text, at=excluded.at", m.chat.id, "ghi âm", text, now());
    }
    return agent(c, m.chat.id, me, text);
  } catch (e) {
    stop(); console.error("tg voice", e);
    return send(c, m.chat.id, "Không chuyển được ghi âm thành chữ. Thử gửi lại hoặc gõ chữ nhé.");
  }
}

async function onDocument(c: Ctx, m: Msg, me: TgAdmin, caption: string) {
  const d = m.document!;
  if (!(await moduleOn(c, "ai"))) return send(c, m.chat.id, "Mô-đun AI đang tắt nên mình chưa đọc được tài liệu.");
  if ((d.file_size ?? 0) > 20 * 1024 * 1024) return send(c, m.chat.id, "Tệp quá 20 MB, Telegram không cho bot tải về.");
  const stop = thinking(c, m.chat.id);
  try {
    const bytes = await tgDownload(envOf(c), d.file_id);
    if (!bytes) throw new Error("download");
    const name = d.file_name ?? "tai-lieu";
    const md = (await docToMarkdown(c, name, bytes, d.mime_type ?? "application/octet-stream")).trim();
    stop();
    if (md.length < 20) return send(c, m.chat.id, "Mình không đọc được nội dung tệp này (hỗ trợ PDF, Word, Excel, HTML, văn bản…).");
    const text = md.slice(0, 2_400_000); // ~800k token
    await run(db(c), "INSERT INTO tg_context (chat_id, name, text, at) VALUES (?,?,?,?) ON CONFLICT(chat_id) DO UPDATE SET name=excluded.name, text=excluded.text, at=excluded.at", m.chat.id, name, text, now());
    const model = await modelForContext(c, text.length);
    await send(c, m.chat.id, `Đã đọc <b>${esc(name)}</b> — ${text.length.toLocaleString("vi-VN")} ký tự (~${Math.ceil(text.length / 3).toLocaleString("vi-VN")} token${model.includes("deepseek") ? ", dùng DeepSeek 1 triệu token" : ""}).\nCứ hỏi về tài liệu này trong 24 giờ tới; /forget để bỏ.`);
    return agent(c, m.chat.id, me, caption || "Tóm tắt tài liệu vừa gửi thành 5–7 ý chính và gợi ý việc nên làm tiếp.");
  } catch (e) {
    stop(); console.error("tg doc", e);
    return send(c, m.chat.id, "Không đọc được tệp này. Thử PDF/Word khác hoặc dán nội dung vào chat.");
  }
}

// ───────── Trợ lý AI ─────────
/** Bản nháp đang soạn (Bot API: sendMessageDraft) — chữ rỗng hiện "Thinking…"; tự làm mới vì nháp chỉ sống ~30 giây */
function thinking(c: Ctx, chat: number) {
  const draft_id = newDraftId();
  const ping = () => tgApi(envOf(c), "sendMessageDraft", { chat_id: chat, draft_id, text: "" }).catch(() => undefined);
  ping();
  const timer = setInterval(ping, 20_000);
  return () => clearInterval(timer);
}
const newDraftId = () => Math.floor(Math.random() * 2 ** 30) + 1;

/** Phần cuối văn bản (≤ 3400 ký tự) cắt ở đầu đoạn/dòng để không vỡ định dạng */
const tail = (t: string, max = 3400) => { if (t.length <= max) return t; const s = t.slice(-max); const i = s.indexOf("\n"); return "…" + (i >= 0 && i < 400 ? s.slice(i + 1) : s); };

/** Markdown gọn → HTML Telegram (an toàn cả khi đang viết dở) */
export function mdLite(md: string) {
  return esc(md)
    .replace(/^#{1,6}\s+(.+)$/gm, "<b>$1</b>")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, "$1<i>$2</i>");
}

/**
 * Trả lời dạng luồng (Streaming replies): cập nhật bản nháp ~0,8 giây/lần, có nút Dừng.
 * Kết thúc: trả về toàn văn + cờ đã dừng; người gọi tự gửi tin nhắn hoàn chỉnh (nháp chỉ là xem trước).
 */
export async function streamToChat(c: Ctx, chat: number, gen: AsyncGenerator<string>, view: (text: string) => string) {
  const draft_id = newDraftId();
  const env = envOf(c);
  let text = "", lastDraft = 0, lastStop = Date.now(), stopped = false;
  const draft = (t: string) => tgApi(env, "sendMessageDraft", { chat_id: chat, draft_id, text: t, parse_mode: "HTML", can_stop: true }).catch(() => undefined);
  await draft("");
  for await (const d of gen) {
    text += d;
    const nowMs = Date.now();
    if (nowMs - lastDraft > 800) { lastDraft = nowMs; await draft(view(tail(text))); }
    if (nowMs - lastStop > 1500) {
      lastStop = nowMs;
      if (await one(db(c), "SELECT 1 FROM tg_stops WHERE draft_id = ?", draft_id)) { stopped = true; break; }
    }
  }
  return { text: text.trim(), stopped };
}

async function agent(c: Ctx, chat: number, me: TgAdmin, text: string) {
  const stop = thinking(c, chat);
  try {
    const [stats] = await statsView(c);
    const tasks = await all<{ title: string; due_at: number | null }>(db(c), "SELECT title, due_at FROM tasks WHERE done = 0 ORDER BY due_at IS NULL, due_at LIMIT 6");
    const posts = await all<{ title: string; status: string }>(db(c), `SELECT t.title, p.status FROM posts p JOIN post_translations t ON t.post_id = p.id AND t.lang = 'vi' WHERE p.type = 'post' ORDER BY p.updated_at DESC LIMIT 8`);
    const context = [stats.replace(/<[^>]+>/g, ""),
      `Việc đang mở: ${tasks.map((t) => `${t.title}${t.due_at ? ` (${fmtDateTime(t.due_at)})` : ""}`).join("; ") || "không có"}`,
      `Bài gần đây: ${posts.map((p) => `${p.title} [${VN_STATUS[p.status] ?? p.status}]`).join("; ")}`].join("\n");
    const doc = await one<{ name: string; text: string }>(db(c), "SELECT name, text FROM tg_context WHERE chat_id = ? AND at > ?", chat, now() - 86400);
    const out = await runAi(c, "tg_agent", { text: text.slice(0, 2000), context: doc ? `${context}\nĐang có tài liệu "${doc.name}" để hỏi đáp (câu hỏi về tài liệu → "answer").` : context, today: fmtDay(now()) });
    const r = (out.data ?? {}) as { action?: string; text?: string; reply?: string };
    if (r.action === "task" && r.text) { stop(); return addTask(c, chat, r.text); }
    if (r.action === "post" && r.text) {
      stop();
      await setPending(c, chat, { kind: "idea", text: r.text, at: now() });
      return send(c, chat, `${esc(r.reply || "Viết thành bài nhé?")}\n<i>${esc(r.text.slice(0, 300))}</i>`, [
        [{ text: "Viết bài này", callback_data: "i:post" }, { text: "Thành việc", callback_data: "i:task" }], [{ text: "Thôi", callback_data: "i:no" }],
      ]);
    }
    stop();
    // Câu hỏi / trò chuyện: viết câu trả lời dạng luồng
    const input = { text: text.slice(0, 4000), context, today: fmtDay(now()), doc: doc?.text ?? "", docName: doc?.name ?? "" };
    const model = doc ? await modelForContext(c, doc.text.length) : undefined;
    const { text: reply, stopped } = await streamToChat(c, chat, streamAi(c, "tg_answer", input, { model, maxTokens: doc ? 1500 : 900 }), mdLite);
    if (!reply) throw new Error("empty");
    await setPending(c, chat, { kind: "idea", text, at: now() });
    return send(c, chat, `${mdLite(reply)}${stopped ? "\n\n<i>— đã dừng —</i>" : ""}`, [[{ text: "Lưu thành việc", callback_data: "i:task" }, { text: "Viết thành bài", callback_data: "i:post" }]]);
  } catch (e) {
    stop();
    console.error("tg agent", e);
    await setPending(c, chat, { kind: "idea", text, at: now() });
    return send(c, chat, "Mình chưa hiểu ý lắm. Bạn muốn làm gì với ghi chú này?", [
      [{ text: "Thêm thành việc", callback_data: "i:task" }, { text: "Viết thành bài", callback_data: "i:post" }], [{ text: "Bỏ qua", callback_data: "i:no" }],
    ]);
  }
}

// ───────── Kết nối, mời, quản trị viên ─────────
async function link(c: Ctx, cfg: TgConfig, chat: Chat, code: string) {
  const env = envOf(c);
  const name = chat.username ? `@${chat.username}` : chat.first_name ?? String(chat.id);
  const admins = (cfg.admins ?? []).filter((a) => a.id !== chat.id);
  if (cfg.linkCode && code === cfg.linkCode) {
    // Người kết nối bằng mã của chủ = chủ site; gắn với tài khoản owner trên web để đứng tên bài viết
    const owner = await one<{ id: string }>(db(c), "SELECT id FROM users WHERE role = 'owner' AND status = 'active' ORDER BY created_at LIMIT 1");
    const isFirst = !admins.some((a) => a.role === "owner");
    const me: TgAdmin = { id: chat.id, name, role: "owner", userId: owner?.id, at: now() };
    await mutateTg(env, (cur) => ({ chatId: chat.id, chatName: name, linkCode: undefined, linkedAt: now(), admins: [me, ...(cur.admins ?? []).filter((a) => a.id !== chat.id)] }));
    await tgMenuButton(env, chat.id, true);
    await send(c, chat.id, `<b>Đã kết nối</b> với ${esc(SITE(c))}${isFirst ? " — bạn là <b>quản trị viên chính</b>" : ""}.\nTin nhắn khách, thư mới và cảnh báo đăng nhập sẽ về đây.`, menu(c));
    return;
  }
  if (cfg.invite && code === cfg.invite.code && cfg.invite.exp > now()) {
    if (admins.length !== (cfg.admins ?? []).length) return send(c, chat.id, "Bạn đã là quản trị viên rồi.");
    const editor = await one<{ id: string }>(db(c), "SELECT id FROM users WHERE role = 'owner' AND status = 'active' ORDER BY created_at LIMIT 1");
    let used = false;
    await mutateTg(env, (cur) => {
      // Mã mời chỉ dùng một lần: người đến sau thấy mã đã bị xoá
      if (!cur.invite || cur.invite.code !== code) { used = true; return null; }
      return { invite: undefined, admins: [...(cur.admins ?? []).filter((a) => a.id !== chat.id), { id: chat.id, name, role: "editor", userId: editor?.id, at: now() }] };
    });
    if (used) return send(c, chat.id, "Mã mời đã được dùng.");
    await tgMenuButton(env, chat.id, true);
    await send(c, chat.id, `Bạn đã được thêm làm <b>biên tập viên</b> của ${esc(SITE(c))}. Gõ /help để xem bot làm được gì.`, menu(c));
    if (cfg.chatId) await send(c, cfg.chatId, `${esc(name)} vừa tham gia quản trị qua lời mời.`);
    return;
  }
  await send(c, chat.id, "Mã kết nối không đúng hoặc đã hết hạn.");
}

async function invite(c: Ctx, chat: number, cfg: TgConfig) {
  const code = "inv" + uid().slice(0, 14);
  await saveTg(envOf(c), { invite: { code, exp: now() + 86400 } });
  const url = `https://t.me/${cfg.bot}?start=${code}`;
  return send(c, chat, `Gửi link này cho người cần thêm (dùng 1 lần, hết hạn sau 24 giờ). Người đó viết nháp và quản lý việc, không tự đăng bài được.\n\n${url}`);
}

function adminsView(cfg: TgConfig, me: TgAdmin): [string, Kb] {
  const list = cfg.admins ?? [];
  const lines = list.map((a) => `${esc(a.name)} — ${a.role === "owner" ? "chủ site" : "biên tập"}`);
  const kb: Kb = me.role === "owner" ? list.filter((a) => a.id !== me.id).map((a) => [{ text: `Gỡ ${a.name}`, callback_data: `a:rm:${a.id}` }]) : [];
  return [`<b>Người quản trị qua bot</b>\n${lines.join("\n") || "—"}`, [...kb, [{ text: "« Menu", callback_data: "m:home" }]]];
}

function dropAdmin(cfg: TgConfig, id: number): Partial<TgConfig> {
  const admins = (cfg.admins ?? []).filter((a) => a.id !== id);
  return cfg.chatId === id ? { admins, chatId: admins.find((a) => a.role === "owner")?.id, chatName: admins.find((a) => a.role === "owner")?.name } : { admins };
}

async function setPending(c: Ctx, chat: number, p: TgPending | null) {
  await mutateTg(envOf(c), (cur) => {
    const pending = { ...(cur.pending ?? {}) };
    if (p) pending[String(chat)] = p; else delete pending[String(chat)];
    return { pending };
  });
}

// ───────── Bài viết ─────────
type PostLite = { id: string; status: string; published_at: number | null; series_id: string | null; paper: string | null; title: string; slug: string; body: string; cover: string | null };
const postLite = (c: Ctx, id: string) => one<PostLite>(db(c),
  `SELECT p.id, p.status, p.published_at, p.series_id, p.paper, t.title, t.slug, t.body, m.key AS cover FROM posts p
   JOIN post_translations t ON t.post_id = p.id AND t.lang = 'vi' LEFT JOIN media m ON m.id = p.cover_media WHERE p.id = ?`, id);

export async function postCard(c: Ctx, id: string): Promise<[string, Kb]> {
  const p = await postLite(c, id);
  if (!p) return ["Không tìm thấy bài này.", [[{ text: "« Bài viết", callback_data: "m:posts" }]]];
  const words = wordCount(prose(p.body)), figs = figureCount(p.body), field = DISCIPLINES.find((x) => x.slug === json<PaperInfo>(p.paper, {}).discipline);
  const en = await one<{ slug: string }>(db(c), "SELECT slug FROM post_translations WHERE post_id = ? AND lang = 'en'", id);
  const url = `${SITE(c)}/blog/${p.slug}`;
  const when = p.published_at ? (p.status === "scheduled" ? `\nĐăng lúc: <b>${fmtDateTime(p.published_at)}</b>` : p.status === "published" ? `\nĐăng lúc: ${fmtDateTime(p.published_at)}` : "") : "";
  const html = `<b>${esc(p.title)}</b>\n${VN_STATUS[p.status] ?? p.status} · ${words} chữ · ${figs ? `${figs} hình` : "chưa có hình"}${en ? " · có bản tiếng Anh" : ""}${field ? `\nChuyên mục: Khoa học / ${esc(field.name.vi ?? "")}` : ""}${when}${p.status === "published" ? `\n${esc(url)}` : ""}`;
  const kb: Kb = [];
  if (p.status !== "published" && p.status !== "archived") kb.push([{ text: "Đăng ngay", callback_data: `p:pub:${id}` }, { text: "Hẹn giờ", callback_data: `p:sch:${id}` }]);
  if (p.status === "scheduled") kb.push([{ text: "↩️ Huỷ hẹn, về nháp", callback_data: `p:draft:${id}` }]);
  kb.push([{ text: "Sửa trong app", web_app: { url: `${SITE(c)}${APP_PATH}/posts/${encodeURIComponent(id)}` } }, ...(p.status === "published" ? [{ text: "Xem bài", url }] : [{ text: "Xem thử", url: `${SITE(c)}/admin/preview/${id}` }])]);
  if (!p.series_id) kb.push([...(figs ? [] : [{ text: "Vẽ hình", callback_data: `p:fig:${id}` }]), { text: field ? "Đổi chuyên mục" : "Xếp vào Khoa học", callback_data: `p:fld:${id}` }]);
  if (p.status !== "archived") kb.push([{ text: "Lưu trữ", callback_data: `p:arc:${id}` }, { text: "« Bài viết", callback_data: "m:posts" }]);
  else kb.push([{ text: "« Bài viết", callback_data: "m:posts" }]);
  return [html, kb];
}

async function postsView(c: Ctx, filter: string): Promise<[string, Kb]> {
  const f = filter.toLowerCase();
  const where = /nhap|draft/.test(f) ? "AND p.status IN ('draft','review')" : /dang|pub/.test(f) ? "AND p.status = 'published'" : /hen|sch/.test(f) ? "AND p.status = 'scheduled'" : "AND p.status != 'archived'";
  const rows = await all<{ id: string; status: string; title: string }>(db(c),
    `SELECT p.id, p.status, t.title FROM posts p JOIN post_translations t ON t.post_id = p.id AND t.lang = 'vi'
     WHERE p.type = 'post' ${where} ORDER BY p.updated_at DESC LIMIT 8`);
  const kb: Kb = rows.map((r) => [{ text: `${(VN_STATUS[r.status] ?? "").split(" ")[0]} ${r.title}`.slice(0, 60), callback_data: `p:v:${r.id}` }]);
  kb.push([{ text: "Nháp", callback_data: "m:drafts" }, { text: "Đã đăng", callback_data: "m:published" }, { text: "Lịch", callback_data: "m:queue" }]);
  kb.push([{ text: "« Menu", callback_data: "m:home" }]);
  return [rows.length ? "<b>Bài viết</b> — bấm để xem, đăng hoặc hẹn giờ.\nViết bài mới: <code>/new ý tưởng…</code>" : "Chưa có bài nào ở mục này. Viết bài mới: <code>/new ý tưởng…</code>", kb];
}

async function queueView(c: Ctx): Promise<[string, Kb]> {
  const rows = await all<{ id: string; title: string; published_at: number }>(db(c),
    `SELECT p.id, t.title, p.published_at FROM posts p JOIN post_translations t ON t.post_id = p.id AND t.lang = 'vi'
     WHERE p.status = 'scheduled' ORDER BY p.published_at LIMIT 10`);
  const lines = rows.map((r) => `<b>${fmtDateTime(r.published_at)}</b> — ${esc(r.title)}`);
  const kb: Kb = rows.map((r) => [{ text: r.title.slice(0, 50), callback_data: `p:v:${r.id}` }]);
  kb.push([{ text: "Bài nháp", callback_data: "m:drafts" }, { text: "« Menu", callback_data: "m:home" }]);
  return [rows.length ? `<b>Lịch đăng</b>\n${lines.join("\n")}` : "Chưa có bài nào hẹn giờ. Mở một bài nháp và bấm Hẹn giờ.", kb];
}

/** AI viết nháp từ ý tưởng → lưu bài nháp; trả về id hoặc null nếu AI không viết được */
/** onText: nhận toàn văn đang viết (để hiển thị dạng luồng); trả true để dừng */
export async function createPostFromIdea(c: Ctx, me: Pick<TgAdmin, "userId">, idea: string, coverId?: string, onText?: (text: string) => Promise<boolean | void>) {
  const cover = coverId ? await one<{ id: string; alt: string | null }>(db(c), "SELECT id, alt FROM media WHERE id = ?", coverId) : null;
  const made = await writeLongPost(c, { topic: idea.slice(0, 3000), rules: cover?.alt ? `Bài có ảnh bìa: ${cover.alt}` : undefined }, { onText })
    .catch((e) => { console.error("tg long post", e); return null; });
  if (!made) return null;
  const { title, body } = made;
  let excerpt = "";
  try { excerpt = (await runAi(c, "excerpt", { lang: "vi", text: prose(body).slice(0, 4000) })).text.slice(0, 300); } catch { /* bỏ qua */ }
  const d = db(c);
  const slug = await uniqueSlug(slugify(title, { max: 70, fallback: "bai-viet" }),
    async (x) => !!(await one(d, "SELECT 1 FROM post_translations WHERE lang = 'vi' AND slug = ?", x)), 80);
  const id = uid("p_");
  await d.batch([
    d.prepare("INSERT INTO posts (id, type, status, author_id, cover_media, paper) VALUES (?, 'post', 'draft', ?, ?, ?)").bind(id, me.userId ?? null, cover?.id ?? null, paperOf(made.discipline)),
    d.prepare("INSERT INTO post_translations (post_id, lang, slug, title, excerpt, body) VALUES (?, 'vi', ?, ?, ?, ?)").bind(id, slug, title, excerpt || null, body),
  ]);
  return { id, title, body };
}

/** Quá ngần này giây mà chưa xong thì coi như lượt viết đã bị ngắt */
const WRITE_LOST = 240;

async function newPost(c: Ctx, chat: number, me: TgAdmin, idea: string, coverId?: string) {
  if (!(await moduleOn(c, "ai"))) return send(c, chat, "Mô-đun AI đang tắt — bật trong Cài đặt → Mô-đun để bot viết bài.");
  // Viết dạng luồng: người dùng thấy bài hiện dần trong bản nháp, bấm Dừng để huỷ
  const draft_id = newDraftId();
  const env = envOf(c);
  let lastDraft = 0, lastStop = Date.now(), stopped = false;
  await tgApi(env, "sendMessageDraft", { chat_id: chat, draft_id, text: "" }).catch(() => undefined);
  // Telegram có thể ngắt kết nối trước khi viết xong: ghi lại để cron viết bù (xem writing trong TgConfig)
  await mutateTg(env, (cur) => ({ writing: [...(cur.writing ?? []), { id: draft_id, chat, idea: idea.slice(0, 3000), cover: coverId, at: now() }].slice(-5) })).catch(() => undefined);
  const made = await createPostFromIdea(c, me, idea, coverId, async (full) => {
    const t = Date.now();
    if (t - lastDraft > 900) {
      lastDraft = t;
      await tgApi(env, "sendMessageDraft", { chat_id: chat, draft_id, text: `<b>Đang viết bài…</b>\n\n${mdLite(tail(full))}`, parse_mode: "HTML", can_stop: true }).catch(() => undefined);
    }
    if (t - lastStop > 1500) { lastStop = t; stopped = !!(await one(db(c), "SELECT 1 FROM tg_stops WHERE draft_id = ?", draft_id)); }
    return stopped;
  }).finally(() => mutateTg(env, (cur) => ({ writing: (cur.writing ?? []).filter((w) => w.id !== draft_id) })).catch(() => undefined));
  if (stopped) return send(c, chat, "Đã dừng, không lưu bài.");
  if (!made) return send(c, chat, "AI chưa viết đủ bài lần này. Thử lại với ý tưởng cụ thể hơn nhé.");
  const [html, kb] = await postCard(c, made.id);
  return send(c, chat, `${html}\n\n<blockquote expandable>${esc(prose(made.body).replace(/[#*_`>]/g, "").slice(0, 1500))}…</blockquote>`, kb);
}

export async function publishPost(c: Ctx, id: string) {
  await run(db(c), "UPDATE posts SET status='published', published_at=?, updated_at=? WHERE id=?", now(), now(), id);
  const trs = await all<{ lang: "vi" | "en"; slug: string }>(db(c), "SELECT lang, slug FROM post_translations WHERE post_id = ?", id);
  pingLater(c, trs.map((t) => localePath(t.lang, `/blog/${t.slug}`)));
  c.get(cfContext).ctx.waitUntil(fillAuthorNotes(c, id, fmtDay(now())).catch(() => undefined));
}

async function schedulePost(c: Ctx, chat: number, id: string, text: string) {
  const w = parseWhen(text);
  if (!w || w.at <= now() + 60) {
    await setPending(c, chat, { kind: "schedule", id, at: now() });
    return send(c, chat, "Mình chưa hiểu thời điểm này. Thử: <code>20h</code>, <code>mai 8h30</code>, <code>15/12 9:00</code> (hoặc /cancel).");
  }
  const why = await notReady(c, [id]);
  if (why) return send(c, chat, esc(why));
  await run(db(c), "UPDATE posts SET status='scheduled', published_at=?, updated_at=? WHERE id=?", w.at, now(), id);
  return send(c, chat, `Đã hẹn đăng lúc <b>${fmtDateTime(w.at)}</b>. Bot sẽ báo khi bài lên sóng.`, (await postCard(c, id))[1]);
}

async function onPhoto(c: Ctx, m: Msg, me: TgAdmin, caption: string) {
  const env = envOf(c);
  // Chú thích là câu hỏi ("…?", "đây là gì", "đọc giúp") → hỏi AI về ảnh, không lưu vào thư viện
  if (caption && (/\?\s*$/.test(caption) || /^(hỏi|đọc|dịch|phân tích|giải thích|tóm tắt|mô tả)\b/i.test(caption))) {
    const stop = thinking(c, m.chat.id);
    const big0 = m.photo?.length ? m.photo[m.photo.length - 1] : null;
    let ans: string | null = null;
    try {
      const bytes = await tgDownload(env, big0?.file_id ?? m.document!.file_id);
      ans = bytes ? await askImage(c, bytes, big0 ? "image/jpeg" : (m.document!.mime_type ?? "image/jpeg"), caption).catch(() => null) : null;
    } finally { stop(); }
    return send(c, m.chat.id, ans ? mdLite(ans) : "Mình chưa đọc được ảnh này (ảnh tối đa 5 MB).");
  }
  await typing(c, m.chat.id);
  const big = m.photo?.length ? m.photo[m.photo.length - 1] : null;
  const fileId = big?.file_id ?? m.document!.file_id;
  const mime = big ? "image/jpeg" : (m.document!.mime_type ?? "image/jpeg");
  if (!["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"].includes(mime)) return send(c, m.chat.id, "Định dạng ảnh này chưa hỗ trợ.");
  const bytes = await tgDownload(env, fileId);
  if (!bytes) return send(c, m.chat.id, "Không tải được ảnh (Telegram giới hạn 20 MB).");
  let alt: string | null = caption ? caption.slice(0, 160) : null, aiName: string | null = null;
  if (await moduleOn(c, "ai")) {
    const d = await describeImage(c, bytes, mime, caption.slice(0, 200)).catch(() => null);
    if (d) { alt = d.alt; aiName = d.name; }
  }
  const ext = mime === "image/jpeg" ? ".jpg" : `.${mime.split("/")[1]}`;
  let key = mediaKey(`anh${ext}`, aiName ?? alt ?? "anh-telegram");
  if (await one(db(c), "SELECT 1 FROM media WHERE key = ?", key)) key = key.replace(/(\.[a-z0-9]+)$/, `-${uid().slice(0, 4)}$1`);
  const author = (await getSite(c)).site.name || "Trần Bảo Cường";
  const body = stampImage(bytes, mime, imageMeta(author, alt ?? titleFromFile(key.split("/").pop()!), alt));
  await env.MEDIA.put(key, body, { httpMetadata: { contentType: mime, cacheControl: "public, max-age=31536000, immutable" } });
  const id = uid("m_");
  await run(db(c), "INSERT INTO media (id, key, filename, mime, size, alt, uploaded_by) VALUES (?,?,?,?,?,?,?)", id, key, key.split("/").pop()!, mime, body.length, alt, me.userId ?? null);
  const url = `${SITE(c)}${mediaUrl(key)}`;
  if (caption && !caption.startsWith("/")) {
    await send(c, m.chat.id, `Đã lưu ảnh bìa: ${esc(url)}`);
    return newPost(c, m.chat.id, me, caption, id);
  }
  await setPending(c, m.chat.id, { kind: "cover", id, at: now() });
  return send(c, m.chat.id, `Đã lưu vào thư viện${alt ? `: <i>${esc(alt)}</i>` : ""}\n${esc(url)}\n\nGửi ý tưởng nếu muốn viết bài dùng ảnh này làm bìa (hoặc /cancel).`);
}

// ───────── Việc cần làm ─────────
/** Thêm việc từ câu tự nhiên ("mai 9h gọi khách") */
export async function insertTask(c: Ctx, chat: number, text: string) {
  const w = parseWhen(text);
  const title = (w?.rest || text).slice(0, 300);
  const id = uid("t_");
  await run(db(c), "INSERT INTO tasks (id, title, due_at, repeat, chat_id) VALUES (?,?,?,?,?)", id, title, w?.at ?? null, w?.repeat ?? null, chat);
  return { id, title, w };
}

async function addTask(c: Ctx, chat: number, text: string) {
  const { title, w } = await insertTask(c, chat, text);
  const when = w ? `\nNhắc lúc ${fmtDateTime(w.at)}${w.repeat ? ` · lặp ${REPEAT_VN[w.repeat]}` : ""} — bot sẽ nhắc đúng giờ.` : "\n(Chưa có giờ nhắc — thêm giờ vào câu, vd. <code>mai 9h</code>.)";
  return send(c, chat, `Đã thêm việc: <b>${esc(title)}</b>${when}`, [[{ text: "Xem việc", callback_data: "m:tasks" }]]);
}

async function tasksView(c: Ctx): Promise<[string, Kb]> {
  const rows = await all<{ id: string; title: string; due_at: number | null; repeat: Repeat }>(db(c),
    "SELECT id, title, due_at, repeat FROM tasks WHERE done = 0 ORDER BY due_at IS NULL, due_at LIMIT 10");
  if (!rows.length) {
    const done = (await one<{ n: number }>(db(c), "SELECT COUNT(*) n FROM tasks WHERE done = 1"))?.n ?? 0;
    return ["Không còn việc nào. Thêm việc: <code>/task mai 9h gọi khách</code>", [
      ...(done ? [[{ text: `Xoá ${done} việc đã xong`, callback_data: "t:clr:0" }]] : []), [{ text: "« Menu", callback_data: "m:home" }]]];
  }
  const t = now();
  const lines = rows.map((r, i) => `${i + 1}. ${r.due_at && r.due_at < t ? "<b>Quá hạn</b> · " : ""}${esc(r.title)}${r.due_at ? ` — <i>${fmtDateTime(r.due_at)}</i>` : ""}${r.repeat ? " · lặp" : ""}`);
  const kb: Kb = rows.map((r, i) => [
    { text: `Xong ${i + 1}`, callback_data: `t:d:${r.id}` }, { text: "+1h", callback_data: `t:s1:${r.id}` },
    { text: "Mai 8h", callback_data: `t:sm:${r.id}` }, { text: "Xoá", callback_data: `t:x:${r.id}` },
  ]);
  const done = (await one<{ n: number }>(db(c), "SELECT COUNT(*) n FROM tasks WHERE done = 1"))?.n ?? 0;
  if (done) kb.push([{ text: `Xoá ${done} việc đã xong`, callback_data: "t:clr:0" }]);
  kb.push([{ text: "« Menu", callback_data: "m:home" }]);
  return [`<b>Việc cần làm</b>\n${lines.join("\n")}`, kb];
}

// ───────── Theo dõi ─────────
async function statsView(c: Ctx): Promise<[string, Kb]> {
  const d = db(c), t = now(), week = t - 7 * 86400;
  const [posts, leads, mail, tasks, en] = await Promise.all([
    all<{ status: string; n: number }>(d, "SELECT status, COUNT(*) n FROM posts WHERE type = 'post' GROUP BY status"),
    one<{ n: number; w: number }>(d, "SELECT COUNT(*) n, SUM(created_at > ?) w FROM crm_contacts", week),
    one<{ n: number }>(d, "SELECT COUNT(*) n FROM email_messages WHERE direction = 'in' AND is_read = 0 AND status != 'spam'"),
    one<{ n: number; late: number }>(d, "SELECT COUNT(*) n, SUM(due_at IS NOT NULL AND due_at < ?) late FROM tasks WHERE done = 0", t),
    one<{ n: number }>(d, `SELECT COUNT(*) n FROM posts p WHERE p.type='post' AND p.status='published' AND p.series_id IS NULL AND NOT EXISTS (SELECT 1 FROM post_translations e WHERE e.post_id = p.id AND e.lang = 'en')`),
  ]);
  const by = Object.fromEntries(posts.map((r) => [r.status, r.n]));
  const html = `<b>Tổng quan baocuongutm.dev</b>
Bài: ${by.published ?? 0} đã đăng · ${(by.draft ?? 0) + (by.review ?? 0)} nháp · ${by.scheduled ?? 0} hẹn giờ
Chờ dịch tiếng Anh: ${en?.n ?? 0}
Khách: ${leads?.n ?? 0} (mới 7 ngày: ${leads?.w ?? 0})
Thư chưa đọc: ${mail?.n ?? 0}
Việc: ${tasks?.n ?? 0} đang mở${tasks?.late ? ` · ${tasks.late} quá hạn` : ""}`;
  return [html, [[{ text: "Cập nhật", callback_data: "m:stats" }, { text: "« Menu", callback_data: "m:home" }]]];
}

async function leadsView(c: Ctx): Promise<[string, Kb]> {
  const rows = await all<{ id: string; name: string; email: string | null; phone: string | null; created_at: number; msg: string | null }>(db(c),
    `SELECT c.id, c.name, c.email, c.phone, c.created_at,
      (SELECT content FROM crm_activities a WHERE a.contact_id = c.id ORDER BY a.created_at DESC LIMIT 1) AS msg
     FROM crm_contacts c ORDER BY c.created_at DESC LIMIT 5`);
  const lines = rows.map((r) => `• <b>${esc(r.name)}</b> ${esc(r.email ?? r.phone ?? "")} — <i>${fmtDateTime(r.created_at)}</i>${r.msg ? `\n  ${esc(r.msg.slice(0, 140))}` : ""}`);
  return [rows.length ? `<b>Khách gần đây</b>\n${lines.join("\n")}` : "Chưa có khách nào.",
    [[{ text: "Mở CRM", url: `${SITE(c)}/admin/crm` }, { text: "« Menu", callback_data: "m:home" }]]];
}

async function mailView(c: Ctx): Promise<[string, Kb]> {
  const rows = await all<{ from_addr: string; subject: string; text_body: string; created_at: number; is_read: number }>(db(c),
    "SELECT from_addr, subject, text_body, created_at, is_read FROM email_messages WHERE direction = 'in' AND status != 'spam' ORDER BY created_at DESC LIMIT 5");
  const lines = rows.map((r) => `${r.is_read ? "" : "[Mới] "}<b>${esc(r.subject || "(không tiêu đề)")}</b>\n  ${esc(r.from_addr)} — <i>${fmtDateTime(r.created_at)}</i>\n  ${esc(r.text_body.replace(/\s+/g, " ").slice(0, 120))}`);
  return [rows.length ? `<b>Thư gần đây</b>\n${lines.join("\n")}` : "Chưa có thư nào.",
    [[{ text: "Mở hộp thư", url: `${SITE(c)}/admin/inbox` }, { text: "« Menu", callback_data: "m:home" }]]];
}

async function cronView(c: Ctx, me: TgAdmin): Promise<[string, Kb]> {
  const cfg = await tgConfig(envOf(c));
  const a = cfg.auto;
  const on = (b: boolean) => (b ? "[Bật]" : "[Tắt]");
  const html = `<b>Việc tự động</b> (chạy mỗi 5 phút)
${on(a.translate)} Dịch bài đã đăng sang tiếng Anh (2 bài/lượt)
${on(a.notes)} AI viết lời bình cho bài chưa có
${on(a.remind)} Nhắc việc đúng giờ
${on(a.digest)} Bản tin 8:00 sáng mỗi ngày
${on(a.seo)} AI tìm web và viết bài SEO lúc 6:00 (luân phiên Chủ quán / Cộng đồng game), lưu nháp chờ duyệt
Đăng bài hẹn giờ + báo khi lên sóng (luôn bật)
Lần chạy gần nhất: ${cfg.lastCron ? fmtDateTime(cfg.lastCron) : "—"}`;
  const kb: Kb = me.role === "owner" ? [
    [{ text: `${on(a.translate)} Dịch`, callback_data: "c:translate" }, { text: `${on(a.notes)} Lời bình`, callback_data: "c:notes" }],
    [{ text: `${on(a.remind)} Nhắc việc`, callback_data: "c:remind" }, { text: `${on(a.digest)} Bản tin 8h`, callback_data: "c:digest" }],
    [{ text: `${on(a.seo)} Bài SEO 6h`, callback_data: "c:seo" }],
    [{ text: "Viết ngay: Chủ quán", callback_data: "c:seonow:owner" }, { text: "Viết ngay: Game", callback_data: "c:seonow:gamer" }],
    [{ text: "« Menu", callback_data: "m:home" }],
  ] : [[{ text: "« Menu", callback_data: "m:home" }]];
  return [html, kb];
}

// ───────── Cron: nhắc việc, báo bài lên sóng, bản tin sáng ─────────
export async function tgCron(c: Ctx, scheduledTime: number, justPublished: string[]) {
  const env = envOf(c);
  const cfg = await tgConfig(env);
  if (!cfg.admins?.length) return;
  const owner = cfg.chatId;
  const t = now();

  for (const id of justPublished) {
    const p = await postLite(c, id);
    if (p && owner) await send(c, owner, `Bài hẹn giờ đã lên sóng: <b>${esc(p.title)}</b>\n${esc(SITE(c))}/blog/${esc(p.slug)}`);
  }

  if (cfg.auto.remind) {
    const due = await all<{ id: string; title: string; due_at: number; repeat: Repeat; chat_id: number | null }>(db(c),
      "SELECT id, title, due_at, repeat, chat_id FROM tasks WHERE done = 0 AND due_at IS NOT NULL AND due_at <= ? AND reminded_at IS NULL LIMIT 20", t);
    for (const r of due) {
      const chat = r.chat_id ?? owner;
      if (!chat) continue;
      await send(c, chat, `<b>Nhắc việc:</b> ${esc(r.title)}${r.repeat ? ` · lặp ${REPEAT_VN[r.repeat]}` : ""}`, [[
        { text: "Xong", callback_data: `t:d:${r.id}` }, { text: "+1h", callback_data: `t:s1:${r.id}` }, { text: "Mai 8h", callback_data: `t:sm:${r.id}` },
      ]]);
      // Việc lặp: chuyển sang lần kế tiếp; việc thường: đánh dấu đã nhắc, chờ bấm Xong
      const next = nextRepeat(r.due_at, r.repeat, t);
      if (next) await run(db(c), "UPDATE tasks SET due_at = ? WHERE id = ?", next, r.id);
      else await run(db(c), "UPDATE tasks SET reminded_at = ? WHERE id = ?", t, r.id);
    }
  }

  // Bài viết trong chat bị ngắt giữa chừng → viết lại, mỗi lượt cron một bài; gỡ khỏi danh sách trước nên không lặp vô hạn
  const lost = (cfg.writing ?? []).find((w) => w.at < t - WRITE_LOST);
  if (lost) {
    let mine = false;
    await mutateTg(env, (cur) => { mine = !!cur.writing?.some((w) => w.id === lost.id); return mine ? { writing: cur.writing!.filter((w) => w.id !== lost.id) } : null; });
    const who = cfg.admins.find((a) => a.id === lost.chat);
    if (mine && who) {
      const made = await createPostFromIdea(c, who, lost.idea, lost.cover);
      if (made) { const [html, kb] = await postCard(c, made.id); await send(c, lost.chat, `Bài bạn nhờ viết đã xong.\n\n${html}`, kb); }
      else await send(c, lost.chat, "AI chưa viết được bài bạn nhờ lúc nãy. Gửi lại ý tưởng giúp mình nhé.");
    }
  }

  const st = new Date(scheduledTime);
  // Bài SEO: 06:00 giờ VN (23:00 UTC) hoặc khi có yêu cầu "Viết ngay" — mỗi lượt cron tối đa 1 bài
  const queued = cfg.seoQueue ?? [];
  if (owner && (queued.length || (cfg.auto.seo && st.getUTCHours() === 23 && st.getUTCMinutes() < 5))) {
    const camp = queued[0] ?? campaignForDay(t);
    if (queued.length) await mutateTg(env, (cur) => ({ seoQueue: (cur.seoQueue ?? []).slice(1) }));
    await sendSeoDraft(c, owner, camp, cfg.admins.find((x) => x.role === "owner")?.userId ?? null);
  }

  // 8:00 giờ VN = 01:00 UTC
  if (cfg.auto.digest && owner && st.getUTCHours() === 1 && st.getUTCMinutes() < 5) {
    const endOfDay = t + 16 * 3600;
    const today = await all<{ title: string; due_at: number }>(db(c), "SELECT title, due_at FROM tasks WHERE done = 0 AND due_at IS NOT NULL AND due_at <= ? ORDER BY due_at LIMIT 8", endOfDay);
    const sched = await all<{ title: string; published_at: number }>(db(c),
      `SELECT t.title, p.published_at FROM posts p JOIN post_translations t ON t.post_id = p.id AND t.lang = 'vi' WHERE p.status = 'scheduled' AND p.published_at <= ? ORDER BY p.published_at`, t + 86400);
    const [stats] = await statsView(c);
    const parts = [`<b>Chào buổi sáng!</b>`, stats.replace(/^<b>.*?<\/b>\n/, "")];
    if (today.length) parts.push(`\n<b>Việc hôm nay</b>\n${today.map((r) => `• ${esc(r.title)} — ${fmtDateTime(r.due_at)}`).join("\n")}`);
    if (sched.length) parts.push(`\n<b>Sắp đăng</b>\n${sched.map((r) => `• ${esc(r.title)} — ${fmtDateTime(r.published_at)}`).join("\n")}`);
    await send(c, owner, parts.join("\n"), menu(c));
  }

  await db(c).batch([
    db(c).prepare("DELETE FROM tg_updates WHERE at < ?").bind(t - 2 * 86400),
    db(c).prepare("DELETE FROM tg_stops WHERE at < ?").bind(t - 86400),
    db(c).prepare("DELETE FROM tg_context WHERE at < ?").bind(t - 2 * 86400),
  ]);
  await saveTg(env, { lastCron: t });
}

/** Viết bài SEO theo chiến dịch rồi gửi bản nháp cho chủ site duyệt */
async function sendSeoDraft(c: Ctx, chat: number, camp: "owner" | "gamer", authorId: string | null) {
  const label = campaignLabel(camp);
  let r: Awaited<ReturnType<typeof writeSeoPost>>;
  try { r = await writeSeoPost(c, camp, authorId); }
  catch (e) { r = { ok: false, error: e instanceof Error ? e.message : String(e), campaign: camp }; }
  if (!r.ok) {
    await send(c, chat, `Chưa viết được bài SEO <b>${esc(label)}</b>: ${esc(r.error.slice(0, 300))}`);
    return;
  }
  const [card, kb] = await postCard(c, r.postId);
  const src = r.sources.slice(0, 5).map((s, i) => `${i + 1}. <a href="${esc(s.url)}">${esc(s.title.slice(0, 70))}</a>`).join("\n");
  const warn = r.searched ? "" : "\n<i>Lần này không tra cứu được trên mạng nên bài viết từ kiến thức có sẵn. Đọc kỹ trước khi đăng nhé.</i>";
  await send(c, chat, `<b>Bài SEO mới · ${esc(label)}</b> — bản nháp chờ duyệt\n\n${card}${src ? `\n\n<b>Nguồn đã đọc</b>\n${src}` : ""}${warn}`, kb);
}
