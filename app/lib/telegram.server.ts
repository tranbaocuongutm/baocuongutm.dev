// Bot Telegram: báo lời nhắn form, thư mới, đăng nhập quản trị… về chat riêng của chủ site.
// Token nằm ở secret TELEGRAM_BOT_TOKEN (không lưu DB). Chat của chủ được gắn bằng mã một lần: /start <mã>.

export type TgEvent = "contact" | "email" | "login";
export type TgConfig = {
  chatId?: number; chatName?: string; bot?: string; linkCode?: string; linkedAt?: number;
  events: Record<TgEvent, boolean>;
};
const DEFAULTS: TgConfig = { events: { contact: true, email: true, login: true } };

type TgEnv = { DB: D1Database; SITE_URL?: string; TELEGRAM_BOT_TOKEN?: string };
const token = (env: object) => (env as TgEnv).TELEGRAM_BOT_TOKEN;
export const tgHasToken = (env: object) => !!token(env);

export const tgEsc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

export async function tgConfig(env: object): Promise<TgConfig> {
  const row = await (env as TgEnv).DB.prepare("SELECT value FROM settings WHERE key = 'telegram'").first<{ value: string }>();
  let v: Partial<TgConfig> = {};
  try { v = row ? JSON.parse(row.value) : {}; } catch { /* mặc định */ }
  return { ...DEFAULTS, ...v, events: { ...DEFAULTS.events, ...v.events } };
}

export async function saveTg(env: object, patch: Partial<TgConfig>) {
  const next = { ...(await tgConfig(env)), ...patch };
  await (env as TgEnv).DB.prepare("INSERT INTO settings (key, value) VALUES ('telegram', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(JSON.stringify(next)).run();
  return next;
}

export async function tgApi<T = unknown>(env: object, method: string, body: unknown): Promise<{ ok: boolean; result?: T; description?: string }> {
  const t = token(env);
  if (!t) return { ok: false, description: "Chưa có TELEGRAM_BOT_TOKEN" };
  const r = await fetch(`https://api.telegram.org/bot${t}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  return r.json();
}

/** Mã bí mật webhook suy ra từ token: Telegram gửi kèm header X-Telegram-Bot-Api-Secret-Token */
export async function webhookSecret(env: object) {
  const t = token(env) ?? "";
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`bc-webhook:${t}`));
  return [...new Uint8Array(h)].slice(0, 24).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Gửi thông báo cho chủ site (bỏ qua êm nếu chưa cấu hình hoặc sự kiện bị tắt) */
export async function tgNotify(env: object, event: TgEvent, html: string, button?: { text: string; url: string }) {
  if (!token(env)) return false;
  const c = await tgConfig(env);
  if (!c.chatId || !c.events[event]) return false;
  const r = await tgApi(env, "sendMessage", {
    chat_id: c.chatId, text: html.slice(0, 4000), parse_mode: "HTML", link_preview_options: { is_disabled: true },
    ...(button ? { reply_markup: { inline_keyboard: [[button]] } } : {}),
  });
  return r.ok;
}

/** Cài đặt bot: đọc tên bot, đặt webhook + lệnh, tạo mã liên kết mới */
export async function tgSetup(env: object, origin: string) {
  const me = await tgApi<{ username: string }>(env, "getMe", {});
  if (!me.ok || !me.result) throw new Error(me.description ?? "Token không hợp lệ");
  const hook = await tgApi(env, "setWebhook", {
    url: `${origin}/api/telegram`, secret_token: await webhookSecret(env),
    allowed_updates: ["message"], drop_pending_updates: true, max_connections: 5,
  });
  if (!hook.ok) throw new Error(hook.description ?? "Không đặt được webhook");
  await tgApi(env, "setMyCommands", { commands: [
    { command: "start", description: "Kết nối với baocuongutm.dev" },
    { command: "ping", description: "Kiểm tra bot còn chạy" },
    { command: "stop", description: "Ngừng nhận thông báo" },
  ] });
  await tgApi(env, "setMyDescription", { description: "Bot riêng của baocuongutm.dev: báo lời nhắn từ form liên hệ, thư mới và các yêu cầu khác." });
  const linkCode = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  const c = await saveTg(env, { bot: me.result.username, linkCode });
  return { bot: c.bot!, link: `https://t.me/${c.bot}?start=${linkCode}` };
}

type Update = { message?: { text?: string; chat: { id: number; type: string; first_name?: string; username?: string } } };

/** Xử lý tin nhắn gửi tới bot (webhook) */
export async function tgHandleUpdate(env: object, u: Update) {
  const m = u.message;
  if (!m?.text || m.chat.type !== "private") return;
  const c = await tgConfig(env);
  const reply = (text: string) => tgApi(env, "sendMessage", { chat_id: m.chat.id, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } });
  const [cmd, arg] = m.text.trim().split(/\s+/, 2);
  const site = (env as TgEnv).SITE_URL ?? "https://baocuongutm.dev";

  if (cmd === "/start" && arg && c.linkCode && arg === c.linkCode) {
    await saveTg(env, { chatId: m.chat.id, chatName: m.chat.username ? `@${m.chat.username}` : m.chat.first_name ?? String(m.chat.id), linkCode: undefined, linkedAt: Math.floor(Date.now() / 1000) });
    await reply(`✅ <b>Đã kết nối</b> với ${tgEsc(site)}.\nLời nhắn từ form liên hệ, thư mới và cảnh báo đăng nhập sẽ về đây.`);
    return;
  }
  if (m.chat.id !== c.chatId) {
    await reply(`Đây là bot riêng của baocuongutm.dev.\nMuốn nhắn cho mình? Gửi lời nhắn tại ${tgEsc(site)}/#contact`);
    return;
  }
  if (cmd === "/ping") { await reply("🏓 Bot vẫn chạy."); return; }
  if (cmd === "/stop") {
    await saveTg(env, { chatId: undefined, chatName: undefined });
    await reply("Đã ngừng gửi thông báo. Vào Cài đặt → Telegram để kết nối lại.");
    return;
  }
  await reply("Lệnh: /ping, /stop. Mọi thông báo sẽ tự về đây.");
}
