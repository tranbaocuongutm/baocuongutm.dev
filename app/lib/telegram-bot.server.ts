// Bot Telegram làm bảng điều khiển: đăng bài, hẹn giờ, việc cần làm, nhắc lịch, xem khách/thư, bật tắt việc tự động.
// Chỉ người quản trị (chat đã kết nối) mới dùng được; người lạ được mời gửi lời nhắn qua form.
import type { RouterContextProvider } from "react-router";
import { cfContext } from "./context";
import { all, db, now, one, run, uid } from "./db.server";
import { describeImage, fillAuthorNotes, runAi } from "./ai.server";
import { getSite, moduleOn } from "./site.server";
import { localePath } from "./i18n";
import { pingLater } from "./indexnow.server";
import { imageMeta, mediaKey, mediaUrl, titleFromFile } from "./media.server";
import { stampImage } from "./image-meta";
import { slugify, uniqueSlug } from "./slug";
import { fmtDateTime, fmtDay } from "./time";
import { nextRepeat, parseWhen, type Repeat } from "./vn-when";
import { saveTg, tgApi, tgMenuButton, tgConfig, tgDownload, tgEsc as esc, type TgAdmin, type TgConfig, type TgPending } from "./telegram.server";

type Ctx = Readonly<RouterContextProvider>;
type Btn = { text: string; callback_data?: string; url?: string; web_app?: { url: string } };
type Kb = Btn[][];
type Chat = { id: number; type: string; first_name?: string; username?: string };
type Msg = {
  message_id: number; chat: Chat; text?: string; caption?: string;
  photo?: { file_id: string; file_size?: number; width: number; height: number }[];
  document?: { file_id: string; mime_type?: string; file_name?: string; file_size?: number };
};
export type Update = {
  update_id: number;
  message?: Msg;
  callback_query?: { id: string; data?: string; message?: Msg; from: { id: number } };
};

const SITE = (c: Ctx) => (c.get(cfContext).env as { SITE_URL?: string }).SITE_URL ?? "https://baocuongutm.dev";
const envOf = (c: Ctx) => c.get(cfContext).env;
const VN_STATUS: Record<string, string> = { draft: "📝 Nháp", review: "👀 Chờ duyệt", scheduled: "⏰ Hẹn giờ", published: "✅ Đã đăng", archived: "📦 Lưu trữ" };
const REPEAT_VN: Record<string, string> = { daily: "hằng ngày", weekly: "hằng tuần", monthly: "hằng tháng" };

// ───────── Gửi / sửa tin ─────────
export const send = (c: Ctx, chat: number, html: string, kb?: Kb) =>
  tgApi(envOf(c), "sendMessage", { chat_id: chat, text: html.slice(0, 4000), parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...(kb ? { reply_markup: { inline_keyboard: kb } } : {}) });
const edit = (c: Ctx, chat: number, msgId: number, html: string, kb?: Kb) =>
  tgApi(envOf(c), "editMessageText", { chat_id: chat, message_id: msgId, text: html.slice(0, 4000), parse_mode: "HTML", link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: kb ?? [] } });
const typing = (c: Ctx, chat: number) => tgApi(envOf(c), "sendChatAction", { chat_id: chat, action: "typing" });

export const APP_PATH = "/admin/tg";
const MENU: Kb = [
  [{ text: "📊 Tổng quan", callback_data: "m:stats" }, { text: "📝 Bài viết", callback_data: "m:posts" }],
  [{ text: "⏰ Lịch đăng", callback_data: "m:queue" }, { text: "✅ Việc cần làm", callback_data: "m:tasks" }],
  [{ text: "👥 Khách mới", callback_data: "m:leads" }, { text: "✉️ Thư mới", callback_data: "m:mail" }],
  [{ text: "⚙️ Tự động", callback_data: "m:cron" }, { text: "❓ Hướng dẫn", callback_data: "m:help" }],
];
const menu = (c: Ctx): Kb => [[{ text: "📱 Mở app quản trị", web_app: { url: `${SITE(c)}${APP_PATH}` } }], ...MENU];


const HELP = `<b>Bot quản trị baocuongutm.dev</b>

<b>Đăng bài</b>
• <code>/new ý tưởng…</code>: AI viết nháp, bạn bấm Đăng hoặc Hẹn giờ
• Gửi <b>ảnh kèm chú thích</b>: ảnh làm bìa, chú thích là ý tưởng bài
• Gửi ảnh không chú thích: lưu vào thư viện, rồi gửi ý tưởng để viết bài
• /posts, /queue: xem bài và lịch đăng

<b>Việc &amp; nhắc lịch</b>
• <code>/task mai 9h gọi anh Vinh</code>
• <code>/task mỗi ngày 8h đọc tin AI</code> (lặp lại)
• <code>/task 30 phút nữa kiểm tra deploy</code>
• /tasks: xem, bấm Xong / Hoãn

<b>Theo dõi</b>
• /stats tổng quan · /leads khách mới · /mail thư mới
• /cron bật tắt việc tự động (dịch bài, lời bình, nhắc việc, bản tin 8h sáng)
• /invite mời thêm người quản trị

Nhắn chữ thường bất kỳ: bot hỏi bạn muốn biến nó thành bài viết hay việc cần làm.`;

// ───────── Điều phối ─────────
export async function handleUpdate(c: Ctx, u: Update) {
  // Telegram gửi lại khi chậm → mỗi update chỉ xử lý một lần
  const fresh = await db(c).prepare("INSERT OR IGNORE INTO tg_updates (update_id) VALUES (?)").bind(u.update_id).run();
  if (!fresh.meta.changes) return;
  if (u.callback_query) return onCallback(c, u.callback_query);
  if (u.message && u.message.chat.type === "private") return onMessage(c, u.message);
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
  if (!me) {
    await send(c, m.chat.id, `Đây là bot riêng của baocuongutm.dev.\nMuốn nhắn cho mình? Gửi lời nhắn tại ${esc(SITE(c))}/#contact`);
    return;
  }

  if (m.photo?.length || (m.document && m.document.mime_type?.startsWith("image/"))) return onPhoto(c, m, me, text);

  switch (cmd) {
    case "/start": case "/menu": return send(c, m.chat.id, `Chào ${esc(me.name)} 👋 Chọn việc cần làm:`, menu(c));
    case "/help": return send(c, m.chat.id, HELP, menu(c));
    case "/ping": return send(c, m.chat.id, "🏓 Bot vẫn chạy.");
    case "/cancel": await setPending(c, m.chat.id, null); return send(c, m.chat.id, "Đã huỷ.");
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
      await saveTg(envOf(c), dropAdmin(cfg, m.chat.id));
      await tgMenuButton(envOf(c), m.chat.id, false);
      return send(c, m.chat.id, "Đã ngắt kết nối khỏi bot. Vào Cài đặt → Telegram trên web để kết nối lại.");
  }
  if (cmd) return send(c, m.chat.id, "Không rõ lệnh này. Gõ /help để xem hướng dẫn.", menu(c));

  // Đang chờ câu trả lời
  const p = cfg.pending?.[String(m.chat.id)];
  if (p && now() - p.at < 3600) {
    await setPending(c, m.chat.id, null);
    if (p.kind === "schedule" && p.id) return schedulePost(c, m.chat.id, p.id, text);
    if (p.kind === "idea") return newPost(c, m.chat.id, me, text);
    if (p.kind === "cover" && p.id) return newPost(c, m.chat.id, me, text, p.id);
  }

  // Chữ thường: trợ lý AI hiểu ý (việc / bài viết / trả lời), hiện "Thinking…" trong lúc xử lý
  if (await moduleOn(c, "ai")) return agent(c, m.chat.id, me, text);
  const w = parseWhen(text);
  await setPending(c, m.chat.id, { kind: "idea", text, at: now() });
  return send(c, m.chat.id, `Bạn muốn làm gì với ghi chú này?${w ? `\n⏰ Mình đọc được thời gian: <b>${fmtDateTime(w.at)}</b>${w.repeat ? ` (${REPEAT_VN[w.repeat]})` : ""}` : ""}`, [
    [{ text: "✅ Thêm thành việc", callback_data: "i:task" }, { text: "📝 Viết thành bài", callback_data: "i:post" }],
    [{ text: "✖️ Bỏ qua", callback_data: "i:no" }],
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
      await publishPost(c, b);
      await answer("Đã đăng!");
      return edit(c, chat, mid, ...(await postCard(c, b)));
    }
    if (a === "sch") {
      await setPending(c, chat, { kind: "schedule", id: b, at: now() });
      await answer();
      return send(c, chat, "Gửi thời điểm đăng, ví dụ: <code>20h</code>, <code>mai 8h30</code>, <code>15/12 9:00</code>, <code>thứ 6 19h</code> (hoặc /cancel).");
    }
    if (a === "draft") { await run(db(c), "UPDATE posts SET status='draft', updated_at=? WHERE id=?", now(), b); await answer("Đã chuyển về nháp"); return edit(c, chat, mid, ...(await postCard(c, b))); }
    if (a === "arc") {
      if (!owner) return answer("Chỉ chủ site được lưu trữ bài.");
      await run(db(c), "UPDATE posts SET status='archived', updated_at=? WHERE id=?", now(), b); await answer("Đã lưu trữ"); return edit(c, chat, mid, ...(await postCard(c, b)));
    }
  }

  if (kind === "t") {
    const t = await one<{ id: string; title: string; due_at: number | null; repeat: Repeat }>(db(c), "SELECT id, title, due_at, repeat FROM tasks WHERE id = ?", b);
    if (!t) return answer("Việc này không còn.");
    if (a === "d") {
      const next = t.repeat && t.due_at ? nextRepeat(t.due_at, t.repeat) : null;
      if (next) await run(db(c), "UPDATE tasks SET due_at=?, reminded_at=NULL WHERE id=?", next, t.id);
      else await run(db(c), "UPDATE tasks SET done=1, done_at=? WHERE id=?", now(), t.id);
      await answer(next ? `Xong! Lần tới: ${fmtDateTime(next)}` : "Xong! 🎉");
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
    if (a === "task") { await edit(c, chat, mid, "✅ Đang thêm việc…"); return addTask(c, chat, p.text); }
    await edit(c, chat, mid, "📝 Đang viết bài…");
    return newPost(c, chat, me, p.text);
  }

  if (kind === "c") {
    if (me.role !== "owner") return answer("Chỉ chủ site được đổi.");
    const key = a as keyof TgConfig["auto"];
    if (key in cfg.auto) await saveTg(env, { auto: { ...cfg.auto, [key]: !cfg.auto[key] } });
    return show(await cronView(c, me));
  }

  if (kind === "a" && a === "rm") {
    if (me.role !== "owner") return answer("Chỉ chủ site được gỡ.");
    const id = Number(b);
    if (id === me.id) return answer("Không tự gỡ chủ site ở đây — dùng /stop.");
    const next = dropAdmin(cfg, id);
    await saveTg(env, next);
    await tgMenuButton(env, id, false);
    await answer("Đã gỡ");
    return edit(c, chat, mid, ...adminsView({ ...cfg, ...next } as TgConfig, me));
  }
  await answer();
}

// ───────── Trợ lý AI ─────────
/** Bản nháp đang soạn (Bot API: sendMessageDraft) — chữ rỗng hiện "Thinking…"; tự làm mới vì nháp chỉ sống ~30 giây */
function thinking(c: Ctx, chat: number) {
  const draft_id = Math.floor(Math.random() * 2 ** 30) + 1;
  const ping = () => tgApi(envOf(c), "sendMessageDraft", { chat_id: chat, draft_id, text: "" }).catch(() => undefined);
  ping();
  const timer = setInterval(ping, 20_000);
  return () => clearInterval(timer);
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
    const out = await runAi(c, "tg_agent", { text: text.slice(0, 2000), context, today: fmtDay(now()) });
    const r = (out.data ?? {}) as { action?: string; text?: string; reply?: string };
    if (r.action === "task" && r.text) { stop(); return addTask(c, chat, r.text); }
    if (r.action === "post" && r.text) {
      stop();
      await setPending(c, chat, { kind: "idea", text: r.text, at: now() });
      return send(c, chat, `${esc(r.reply || "Viết thành bài nhé?")}\n<i>${esc(r.text.slice(0, 300))}</i>`, [
        [{ text: "📝 Viết bài này", callback_data: "i:post" }, { text: "✅ Thành việc", callback_data: "i:task" }], [{ text: "✖️ Thôi", callback_data: "i:no" }],
      ]);
    }
    stop();
    const reply = r.reply || out.text.replace(/^[\s\S]*?"reply"\s*:\s*"|"\s*}\s*$/g, "").trim();
    if (!reply) throw new Error("empty");
    return send(c, chat, esc(reply).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>"), [[{ text: "✅ Lưu thành việc", callback_data: "i:task" }, { text: "📋 Menu", callback_data: "m:home" }]])
      .then(() => setPending(c, chat, { kind: "idea", text, at: now() }));
  } catch (e) {
    stop();
    console.error("tg agent", e);
    await setPending(c, chat, { kind: "idea", text, at: now() });
    return send(c, chat, "Mình chưa hiểu ý lắm. Bạn muốn làm gì với ghi chú này?", [
      [{ text: "✅ Thêm thành việc", callback_data: "i:task" }, { text: "📝 Viết thành bài", callback_data: "i:post" }], [{ text: "✖️ Bỏ qua", callback_data: "i:no" }],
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
    await saveTg(env, { chatId: chat.id, chatName: name, linkCode: undefined, linkedAt: now(), admins: [me, ...admins] });
    await tgMenuButton(env, chat.id, true);
    await send(c, chat.id, `✅ <b>Đã kết nối</b> với ${esc(SITE(c))}${isFirst ? " — bạn là <b>quản trị viên chính</b>" : ""}.\nLời nhắn form, thư mới và cảnh báo đăng nhập sẽ về đây. Bạn cũng có thể đăng bài, hẹn giờ và quản lý việc ngay trong chat này.`, menu(c));
    return;
  }
  if (cfg.invite && code === cfg.invite.code && cfg.invite.exp > now()) {
    const editor = await one<{ id: string }>(db(c), "SELECT id FROM users WHERE role = 'owner' AND status = 'active' ORDER BY created_at LIMIT 1");
    await saveTg(env, { invite: undefined, admins: [...admins, { id: chat.id, name, role: "editor", userId: editor?.id, at: now() }] });
    await tgMenuButton(env, chat.id, true);
    await send(c, chat.id, `✅ Bạn đã được thêm làm <b>biên tập viên</b> của ${esc(SITE(c))}. Gõ /help để xem bot làm được gì.`, menu(c));
    if (cfg.chatId) await send(c, cfg.chatId, `👤 ${esc(name)} vừa tham gia quản trị qua lời mời.`);
    return;
  }
  await send(c, chat.id, "Mã kết nối không đúng hoặc đã hết hạn.");
}

async function invite(c: Ctx, chat: number, cfg: TgConfig) {
  const code = "inv" + uid().slice(0, 14);
  await saveTg(envOf(c), { invite: { code, exp: now() + 86400 } });
  const url = `https://t.me/${cfg.bot}?start=${code}`;
  return send(c, chat, `Gửi link này cho người bạn muốn thêm (dùng một lần, hết hạn sau 24 giờ). Người đó sẽ là <b>biên tập viên</b>: viết nháp, quản lý việc, xem số liệu; không đăng/lưu trữ bài.\n\n${url}`);
}

function adminsView(cfg: TgConfig, me: TgAdmin): [string, Kb] {
  const list = cfg.admins ?? [];
  const lines = list.map((a) => `${a.role === "owner" ? "👑" : "✏️"} ${esc(a.name)} — ${a.role === "owner" ? "chủ site" : "biên tập"}`);
  const kb: Kb = me.role === "owner" ? list.filter((a) => a.id !== me.id).map((a) => [{ text: `Gỡ ${a.name}`, callback_data: `a:rm:${a.id}` }]) : [];
  return [`<b>Người quản trị qua bot</b>\n${lines.join("\n") || "—"}`, [...kb, [{ text: "« Menu", callback_data: "m:home" }]]];
}

function dropAdmin(cfg: TgConfig, id: number): Partial<TgConfig> {
  const admins = (cfg.admins ?? []).filter((a) => a.id !== id);
  return cfg.chatId === id ? { admins, chatId: admins.find((a) => a.role === "owner")?.id, chatName: admins.find((a) => a.role === "owner")?.name } : { admins };
}

async function setPending(c: Ctx, chat: number, p: TgPending | null) {
  const cfg = await tgConfig(envOf(c));
  const pending = { ...(cfg.pending ?? {}) };
  if (p) pending[String(chat)] = p; else delete pending[String(chat)];
  await saveTg(envOf(c), { pending });
}

// ───────── Bài viết ─────────
type PostLite = { id: string; status: string; published_at: number | null; title: string; slug: string; body: string; cover: string | null };
const postLite = (c: Ctx, id: string) => one<PostLite>(db(c),
  `SELECT p.id, p.status, p.published_at, t.title, t.slug, t.body, m.key AS cover FROM posts p
   JOIN post_translations t ON t.post_id = p.id AND t.lang = 'vi' LEFT JOIN media m ON m.id = p.cover_media WHERE p.id = ?`, id);

async function postCard(c: Ctx, id: string): Promise<[string, Kb]> {
  const p = await postLite(c, id);
  if (!p) return ["Không tìm thấy bài này.", [[{ text: "« Bài viết", callback_data: "m:posts" }]]];
  const words = p.body.split(/\s+/).filter(Boolean).length;
  const en = await one<{ slug: string }>(db(c), "SELECT slug FROM post_translations WHERE post_id = ? AND lang = 'en'", id);
  const url = `${SITE(c)}/blog/${p.slug}`;
  const when = p.published_at ? (p.status === "scheduled" ? `\n⏰ Đăng lúc: <b>${fmtDateTime(p.published_at)}</b>` : p.status === "published" ? `\n📅 ${fmtDateTime(p.published_at)}` : "") : "";
  const html = `<b>${esc(p.title)}</b>\n${VN_STATUS[p.status] ?? p.status} · ${words} chữ${en ? " · 🇬🇧 có bản tiếng Anh" : ""}${when}${p.status === "published" ? `\n🔗 ${esc(url)}` : ""}`;
  const kb: Kb = [];
  if (p.status !== "published") kb.push([{ text: "🚀 Đăng ngay", callback_data: `p:pub:${id}` }, { text: "⏰ Hẹn giờ", callback_data: `p:sch:${id}` }]);
  if (p.status === "scheduled") kb.push([{ text: "↩️ Huỷ hẹn, về nháp", callback_data: `p:draft:${id}` }]);
  kb.push([{ text: "✏️ Sửa trên web", url: `${SITE(c)}/admin/posts/${id}` }, ...(p.status === "published" ? [{ text: "🌐 Xem bài", url }] : [{ text: "👁 Xem thử", url: `${SITE(c)}/admin/preview/${id}` }])]);
  if (p.status !== "archived") kb.push([{ text: "📦 Lưu trữ", callback_data: `p:arc:${id}` }, { text: "« Bài viết", callback_data: "m:posts" }]);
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
  kb.push([{ text: "📝 Nháp", callback_data: "m:drafts" }, { text: "✅ Đã đăng", callback_data: "m:published" }, { text: "⏰ Lịch", callback_data: "m:queue" }]);
  kb.push([{ text: "« Menu", callback_data: "m:home" }]);
  return [rows.length ? "<b>Bài viết</b> — bấm để xem, đăng hoặc hẹn giờ.\nViết bài mới: <code>/new ý tưởng…</code>" : "Chưa có bài nào ở mục này. Viết bài mới: <code>/new ý tưởng…</code>", kb];
}

async function queueView(c: Ctx): Promise<[string, Kb]> {
  const rows = await all<{ id: string; title: string; published_at: number }>(db(c),
    `SELECT p.id, t.title, p.published_at FROM posts p JOIN post_translations t ON t.post_id = p.id AND t.lang = 'vi'
     WHERE p.status = 'scheduled' ORDER BY p.published_at LIMIT 10`);
  const lines = rows.map((r) => `⏰ <b>${fmtDateTime(r.published_at)}</b> — ${esc(r.title)}`);
  const kb: Kb = rows.map((r) => [{ text: r.title.slice(0, 50), callback_data: `p:v:${r.id}` }]);
  kb.push([{ text: "📝 Bài nháp", callback_data: "m:drafts" }, { text: "« Menu", callback_data: "m:home" }]);
  return [rows.length ? `<b>Lịch đăng</b>\n${lines.join("\n")}` : "Chưa có bài nào hẹn giờ. Mở một bài nháp và bấm ⏰ Hẹn giờ.", kb];
}

/** AI viết nháp từ ý tưởng → lưu bài nháp; trả về id hoặc null nếu AI không viết được */
export async function createPostFromIdea(c: Ctx, me: Pick<TgAdmin, "userId">, idea: string, coverId?: string) {
  const cover = coverId ? await one<{ id: string; alt: string | null }>(db(c), "SELECT id, alt FROM media WHERE id = ?", coverId) : null;
  let text = "";
  try { text = (await runAi(c, "post_idea", { lang: "vi", topic: idea.slice(0, 3000), image: cover?.alt ?? "" })).text; } catch (e) { console.error("tg post_idea", e); }
  const lines = text.replace(/^```[a-z]*\n?|```$/g, "").trim().split("\n");
  const title = (lines.shift() ?? "").replace(/^#+\s*|\*\*/g, "").replace(/^(tiêu đề|title)\s*:\s*/i, "").trim().slice(0, 120);
  const body = lines.join("\n").trim();
  if (!title || body.length < 200) return null;
  let excerpt = "";
  try { excerpt = (await runAi(c, "excerpt", { lang: "vi", text: body.slice(0, 4000) })).text.slice(0, 300); } catch { /* bỏ qua */ }
  const d = db(c);
  const slug = await uniqueSlug(slugify(title, { max: 70, fallback: "bai-viet" }),
    async (x) => !!(await one(d, "SELECT 1 FROM post_translations WHERE lang = 'vi' AND slug = ?", x)), 80);
  const id = uid("p_");
  await d.batch([
    d.prepare("INSERT INTO posts (id, type, status, author_id, cover_media) VALUES (?, 'post', 'draft', ?, ?)").bind(id, me.userId ?? null, cover?.id ?? null),
    d.prepare("INSERT INTO post_translations (post_id, lang, slug, title, excerpt, body) VALUES (?, 'vi', ?, ?, ?, ?)").bind(id, slug, title, excerpt || null, body),
  ]);
  return { id, title, body };
}

async function newPost(c: Ctx, chat: number, me: TgAdmin, idea: string, coverId?: string) {
  if (!(await moduleOn(c, "ai"))) return send(c, chat, "Mô-đun AI đang tắt — bật trong Cài đặt → Mô-đun để bot viết bài.");
  const stop = thinking(c, chat);
  const status = await send(c, chat, "✍️ Đang viết bài nháp, khoảng 20–40 giây…");
  const msgId = (status.result as { message_id?: number } | undefined)?.message_id;
  const made = await createPostFromIdea(c, me, idea, coverId).finally(stop);
  if (!made) {
    const err = "😕 AI chưa viết được bài lần này. Thử lại với ý tưởng cụ thể hơn nhé.";
    return msgId ? edit(c, chat, msgId, err) : send(c, chat, err);
  }
  const [html, kb] = await postCard(c, made.id);
  const out = `${html}\n\n<i>${esc(made.body.replace(/[#*_`>]/g, "").slice(0, 600))}…</i>`;
  return msgId ? edit(c, chat, msgId, out, kb) : send(c, chat, out, kb);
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
  await run(db(c), "UPDATE posts SET status='scheduled', published_at=?, updated_at=? WHERE id=?", w.at, now(), id);
  return send(c, chat, `⏰ Đã hẹn đăng lúc <b>${fmtDateTime(w.at)}</b>. Bot sẽ báo khi bài lên sóng.`, (await postCard(c, id))[1]);
}

async function onPhoto(c: Ctx, m: Msg, me: TgAdmin, caption: string) {
  const env = envOf(c);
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
    await send(c, m.chat.id, `🖼 Đã lưu ảnh bìa: ${esc(url)}`);
    return newPost(c, m.chat.id, me, caption, id);
  }
  await setPending(c, m.chat.id, { kind: "cover", id, at: now() });
  return send(c, m.chat.id, `🖼 Đã lưu vào thư viện${alt ? `: <i>${esc(alt)}</i>` : ""}\n${esc(url)}\n\nGửi ý tưởng nếu muốn viết bài dùng ảnh này làm bìa (hoặc /cancel).`);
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
  const when = w ? `\n⏰ ${fmtDateTime(w.at)}${w.repeat ? ` · lặp ${REPEAT_VN[w.repeat]}` : ""} — bot sẽ nhắc đúng giờ.` : "\n(Chưa có giờ nhắc — thêm giờ vào câu, vd. <code>mai 9h</code>.)";
  return send(c, chat, `✅ Đã thêm việc: <b>${esc(title)}</b>${when}`, [[{ text: "📋 Xem việc", callback_data: "m:tasks" }]]);
}

async function tasksView(c: Ctx): Promise<[string, Kb]> {
  const rows = await all<{ id: string; title: string; due_at: number | null; repeat: Repeat }>(db(c),
    "SELECT id, title, due_at, repeat FROM tasks WHERE done = 0 ORDER BY due_at IS NULL, due_at LIMIT 10");
  if (!rows.length) return ["🎉 Không còn việc nào. Thêm việc: <code>/task mai 9h gọi khách</code>", [[{ text: "« Menu", callback_data: "m:home" }]]];
  const t = now();
  const lines = rows.map((r, i) => `${i + 1}. ${r.due_at && r.due_at < t ? "🔴" : "⚪️"} ${esc(r.title)}${r.due_at ? ` — <i>${fmtDateTime(r.due_at)}</i>` : ""}${r.repeat ? ` 🔁` : ""}`);
  const kb: Kb = rows.map((r, i) => [
    { text: `✅ ${i + 1}`, callback_data: `t:d:${r.id}` }, { text: "+1h", callback_data: `t:s1:${r.id}` },
    { text: "Mai 8h", callback_data: `t:sm:${r.id}` }, { text: "🗑", callback_data: `t:x:${r.id}` },
  ]);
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
    one<{ n: number }>(d, `SELECT COUNT(*) n FROM posts p WHERE p.type='post' AND p.status='published' AND NOT EXISTS (SELECT 1 FROM post_translations e WHERE e.post_id = p.id AND e.lang = 'en')`),
  ]);
  const by = Object.fromEntries(posts.map((r) => [r.status, r.n]));
  const html = `<b>📊 Tổng quan baocuongutm.dev</b>
📝 Bài: ${by.published ?? 0} đã đăng · ${(by.draft ?? 0) + (by.review ?? 0)} nháp · ${by.scheduled ?? 0} hẹn giờ
🇬🇧 Chờ dịch tiếng Anh: ${en?.n ?? 0}
👥 Khách: ${leads?.n ?? 0} (mới 7 ngày: ${leads?.w ?? 0})
✉️ Thư chưa đọc: ${mail?.n ?? 0}
✅ Việc: ${tasks?.n ?? 0} đang mở${tasks?.late ? ` · 🔴 ${tasks.late} quá hạn` : ""}`;
  return [html, [[{ text: "🔄 Cập nhật", callback_data: "m:stats" }, { text: "« Menu", callback_data: "m:home" }]]];
}

async function leadsView(c: Ctx): Promise<[string, Kb]> {
  const rows = await all<{ id: string; name: string; email: string | null; phone: string | null; created_at: number; msg: string | null }>(db(c),
    `SELECT c.id, c.name, c.email, c.phone, c.created_at,
      (SELECT content FROM crm_activities a WHERE a.contact_id = c.id ORDER BY a.created_at DESC LIMIT 1) AS msg
     FROM crm_contacts c ORDER BY c.created_at DESC LIMIT 5`);
  const lines = rows.map((r) => `• <b>${esc(r.name)}</b> ${esc(r.email ?? r.phone ?? "")} — <i>${fmtDateTime(r.created_at)}</i>${r.msg ? `\n  ${esc(r.msg.slice(0, 140))}` : ""}`);
  return [rows.length ? `<b>👥 Khách gần đây</b>\n${lines.join("\n")}` : "Chưa có khách nào.",
    [[{ text: "Mở CRM", url: `${SITE(c)}/admin/crm` }, { text: "« Menu", callback_data: "m:home" }]]];
}

async function mailView(c: Ctx): Promise<[string, Kb]> {
  const rows = await all<{ from_addr: string; subject: string; text_body: string; created_at: number; is_read: number }>(db(c),
    "SELECT from_addr, subject, text_body, created_at, is_read FROM email_messages WHERE direction = 'in' AND status != 'spam' ORDER BY created_at DESC LIMIT 5");
  const lines = rows.map((r) => `${r.is_read ? "◽️" : "🔵"} <b>${esc(r.subject || "(không tiêu đề)")}</b>\n  ${esc(r.from_addr)} — <i>${fmtDateTime(r.created_at)}</i>\n  ${esc(r.text_body.replace(/\s+/g, " ").slice(0, 120))}`);
  return [rows.length ? `<b>✉️ Thư gần đây</b>\n${lines.join("\n")}` : "Chưa có thư nào.",
    [[{ text: "Mở hộp thư", url: `${SITE(c)}/admin/inbox` }, { text: "« Menu", callback_data: "m:home" }]]];
}

async function cronView(c: Ctx, me: TgAdmin): Promise<[string, Kb]> {
  const cfg = await tgConfig(envOf(c));
  const a = cfg.auto;
  const on = (b: boolean) => (b ? "🟢" : "⚪️");
  const html = `<b>⚙️ Việc tự động</b> (chạy mỗi 5 phút)
${on(a.translate)} Dịch bài đã đăng sang tiếng Anh (2 bài/lượt)
${on(a.notes)} AI viết lời bình cho bài chưa có
${on(a.remind)} Nhắc việc đúng giờ
${on(a.digest)} Bản tin 8:00 sáng mỗi ngày
✅ Đăng bài hẹn giờ + báo khi lên sóng (luôn bật)
Lần chạy gần nhất: ${cfg.lastCron ? fmtDateTime(cfg.lastCron) : "—"}`;
  const kb: Kb = me.role === "owner" ? [
    [{ text: `${on(a.translate)} Dịch`, callback_data: "c:translate" }, { text: `${on(a.notes)} Lời bình`, callback_data: "c:notes" }],
    [{ text: `${on(a.remind)} Nhắc việc`, callback_data: "c:remind" }, { text: `${on(a.digest)} Bản tin 8h`, callback_data: "c:digest" }],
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
    if (p && owner) await send(c, owner, `🚀 Bài hẹn giờ đã lên sóng: <b>${esc(p.title)}</b>\n${esc(SITE(c))}/blog/${esc(p.slug)}`);
  }

  if (cfg.auto.remind) {
    const due = await all<{ id: string; title: string; due_at: number; repeat: Repeat; chat_id: number | null }>(db(c),
      "SELECT id, title, due_at, repeat, chat_id FROM tasks WHERE done = 0 AND due_at IS NOT NULL AND due_at <= ? AND reminded_at IS NULL LIMIT 20", t);
    for (const r of due) {
      const chat = r.chat_id ?? owner;
      if (!chat) continue;
      await send(c, chat, `⏰ <b>Nhắc việc:</b> ${esc(r.title)}${r.repeat ? ` 🔁 ${REPEAT_VN[r.repeat]}` : ""}`, [[
        { text: "✅ Xong", callback_data: `t:d:${r.id}` }, { text: "+1h", callback_data: `t:s1:${r.id}` }, { text: "Mai 8h", callback_data: `t:sm:${r.id}` },
      ]]);
      // Việc lặp: chuyển sang lần kế tiếp; việc thường: đánh dấu đã nhắc, chờ bấm Xong
      const next = nextRepeat(r.due_at, r.repeat, t);
      if (next) await run(db(c), "UPDATE tasks SET due_at = ? WHERE id = ?", next, r.id);
      else await run(db(c), "UPDATE tasks SET reminded_at = ? WHERE id = ?", t, r.id);
    }
  }

  // 8:00 giờ VN = 01:00 UTC
  const st = new Date(scheduledTime);
  if (cfg.auto.digest && owner && st.getUTCHours() === 1 && st.getUTCMinutes() < 5) {
    const endOfDay = t + 16 * 3600;
    const today = await all<{ title: string; due_at: number }>(db(c), "SELECT title, due_at FROM tasks WHERE done = 0 AND due_at IS NOT NULL AND due_at <= ? ORDER BY due_at LIMIT 8", endOfDay);
    const sched = await all<{ title: string; published_at: number }>(db(c),
      `SELECT t.title, p.published_at FROM posts p JOIN post_translations t ON t.post_id = p.id AND t.lang = 'vi' WHERE p.status = 'scheduled' AND p.published_at <= ? ORDER BY p.published_at`, t + 86400);
    const [stats] = await statsView(c);
    const parts = [`☀️ <b>Chào buổi sáng!</b>`, stats.replace(/^<b>.*?<\/b>\n/, "")];
    if (today.length) parts.push(`\n<b>Việc hôm nay</b>\n${today.map((r) => `• ${esc(r.title)} — ${fmtDateTime(r.due_at)}`).join("\n")}`);
    if (sched.length) parts.push(`\n<b>Sắp đăng</b>\n${sched.map((r) => `• ${esc(r.title)} — ${fmtDateTime(r.published_at)}`).join("\n")}`);
    await send(c, owner, parts.join("\n"), menu(c));
  }

  await run(db(c), "DELETE FROM tg_updates WHERE at < ?", t - 2 * 86400);
  await saveTg(env, { lastCron: t });
}
