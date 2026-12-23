// Bot Telegram: báo lời nhắn form, thư mới, đăng nhập quản trị… về chat riêng của chủ site.
// Token nằm ở secret TELEGRAM_BOT_TOKEN (không lưu DB). Chat của chủ được gắn bằng mã một lần: /start <mã>.

export type TgEvent = "contact" | "email" | "login";
export type TgRole = "owner" | "editor";
export type TgAdmin = { id: number; name: string; role: TgRole; userId?: string; at: number };
export type TgPending = { kind: "schedule" | "idea" | "cover"; id?: string; text?: string; at: number };
export type TgAuto = { translate: boolean; notes: boolean; digest: boolean; remind: boolean; seo: boolean };
export type TgConfig = {
  chatId?: number; chatName?: string; bot?: string; linkCode?: string; linkedAt?: number;
  events: Record<TgEvent, boolean>;
  /** Người quản trị qua bot: người kết nối đầu tiên là chủ (owner), người được mời là biên tập (editor) */
  admins?: TgAdmin[];
  invite?: { code: string; exp: number };
  /** Đang chờ người dùng trả lời (vd. gửi giờ hẹn đăng) — theo từng chat */
  pending?: Record<string, TgPending>;
  auto: TgAuto;
  hookVer?: number;
  /** 8 ký tự đầu của mã bí mật webhook đang đặt — đổi token thì cron tự cài lại */
  hookSig?: string;
  lastCron?: number;
  /** Tin trả lời mặc định cho người lạ (không phải quản trị viên); strangerReply=false → im lặng */
  reply?: string;
  strangerReply: boolean;
  /** Yêu cầu viết bài SEO ngay (từ nút bấm) — cron lấy ra xử lý vì việc này kéo dài vài phút */
  seoQueue?: ("owner" | "gamer")[];
  /** Bài đang được viết trong chat; xong/dừng thì gỡ. Còn sót quá lâu = lượt viết bị ngắt giữa chừng → cron viết lại một lần */
  writing?: { id: number; chat: number; idea: string; cover?: string; at: number }[];
  /** Link một lần để chủ site tự đặt mật khẩu web (tạo qua /matkhau, hết hạn 15 phút) */
  setup?: { nonce: string; exp: number; chat: number };
  /** Link một lần đặt/đặt lại mật khẩu web, gửi qua Telegram (xem pw-link.server.ts) */
  pwLinks?: { nonce: string; exp: number; chat: number; at: number }[];
};
export const DEFAULT_REPLY = "Chào bạn! Đây là bot riêng của baocuongutm.dev nên mình không nhận tin nhắn ở đây.\nMuốn trao đổi công việc, bạn để lại lời nhắn tại {site}/#contact — mình thường phản hồi trong 24 giờ.";
const DEFAULTS: TgConfig = { events: { contact: true, email: true, login: true }, auto: { translate: true, notes: true, digest: true, remind: true, seo: true }, strangerReply: true };
/** Tăng khi đổi cấu hình webhook (allowed_updates…) → cron tự cài lại, không cần token thủ công */
export const HOOK_VER = 6;
const UPDATES = ["message", "callback_query", "stopped_message_generation", "my_chat_member"];

type TgEnv = { DB: D1Database; SITE_URL?: string; TELEGRAM_BOT_TOKEN?: string };
const token = (env: object) => (env as TgEnv).TELEGRAM_BOT_TOKEN;
export const tgHasToken = (env: object) => !!token(env);

export const tgEsc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

export async function tgConfig(env: object): Promise<TgConfig> {
  const row = await (env as TgEnv).DB.prepare("SELECT value FROM settings WHERE key = 'telegram'").first<{ value: string }>();
  let v: Partial<TgConfig> = {};
  try { v = row ? JSON.parse(row.value) : {}; } catch { /* mặc định */ }
  const c: TgConfig = { ...DEFAULTS, ...v, events: { ...DEFAULTS.events, ...v.events }, auto: { ...DEFAULTS.auto, ...v.auto } };
  // Cấu hình cũ chỉ có chatId → chat đó là chủ
  if (!c.admins?.length && c.chatId) c.admins = [{ id: c.chatId, name: c.chatName ?? String(c.chatId), role: "owner", at: c.linkedAt ?? 0 }];
  return c;
}

/**
 * Đọc–sửa–ghi có điều kiện (so giá trị cũ) để hai thao tác đồng thời không ghi đè nhau;
 * fn nhận cấu hình mới nhất và trả về phần cần đổi.
 */
export async function mutateTg(env: object, fn: (c: TgConfig) => Partial<TgConfig> | null) {
  const DB = (env as TgEnv).DB;
  for (let i = 0; i < 5; i++) {
    const row = await DB.prepare("SELECT value FROM settings WHERE key = 'telegram'").first<{ value: string }>();
    const cur = await tgConfig(env);
    const patch = fn(cur);
    if (!patch) return cur;
    const next = { ...cur, ...patch };
    const r = row
      ? await DB.prepare("UPDATE settings SET value = ? WHERE key = 'telegram' AND value = ?").bind(JSON.stringify(next), row.value).run()
      : await DB.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('telegram', ?)").bind(JSON.stringify(next)).run();
    if (r.meta.changes) return next;
  }
  throw new Error("telegram settings busy");
}

export async function saveTg(env: object, patch: Partial<TgConfig>) {
  return mutateTg(env, () => patch);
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
  if (!c.chatId || !c.events[event]) return false; // thông báo về chat của chủ
  const markup = button ? { reply_markup: { inline_keyboard: [[button]] } } : {};
  let r = await tgApi(env, "sendMessage", { chat_id: c.chatId, text: html.length > 4000 ? html.replace(/<[^>]+>/g, "").slice(0, 4000) : html, ...(html.length > 4000 ? {} : { parse_mode: "HTML" }), link_preview_options: { is_disabled: true }, ...markup });
  if (!r.ok) r = await tgApi(env, "sendMessage", { chat_id: c.chatId, text: html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").slice(0, 4000), link_preview_options: { is_disabled: true }, ...markup });
  return r.ok;
}

/** Cài đặt bot: đọc tên bot, đặt webhook + lệnh, tạo mã liên kết mới */
export async function tgSetup(env: object, origin: string) {
  const me = await tgApi<{ username: string }>(env, "getMe", {});
  if (!me.ok || !me.result) throw new Error(me.description ?? "Token không hợp lệ");
  const hook = await tgApi(env, "setWebhook", {
    url: `${origin}/api/telegram`, secret_token: await webhookSecret(env),
    allowed_updates: UPDATES, drop_pending_updates: true, max_connections: 5,
  });
  if (!hook.ok) throw new Error(hook.description ?? "Không đặt được webhook");
  await tgApi(env, "setMyCommands", { commands: COMMANDS });
  await tgApi(env, "setMyDescription", { description: "Bot riêng của baocuongutm.dev: báo lời nhắn từ form liên hệ, thư mới và các yêu cầu khác." });
  const linkCode = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  const c = await saveTg(env, { bot: me.result.username, linkCode, hookVer: HOOK_VER, hookSig: (await webhookSecret(env)).slice(0, 8) });
  return { bot: c.bot!, link: `https://t.me/${c.bot}?start=${linkCode}` };
}

export const COMMANDS = [
  { command: "menu", description: "Bảng điều khiển" },
  { command: "new", description: "Viết bài từ ý tưởng: /new <ý tưởng>" },
  { command: "posts", description: "Bài viết gần đây" },
  { command: "queue", description: "Lịch đăng bài" },
  { command: "task", description: "Thêm việc: /task mai 9h gọi khách" },
  { command: "tasks", description: "Việc cần làm" },
  { command: "stats", description: "Tổng quan site" },
  { command: "leads", description: "Khách mới từ form" },
  { command: "mail", description: "Thư mới" },
  { command: "cron", description: "Việc tự động" },
  { command: "invite", description: "Mời thêm người quản trị" },
  { command: "help", description: "Hướng dẫn" },
  { command: "cancel", description: "Huỷ thao tác đang chờ" },
  { command: "forget", description: "Bỏ tài liệu đang dùng làm ngữ cảnh" },
  { command: "matkhau", description: "Đặt hoặc đặt lại mật khẩu đăng nhập web" },
];

/** Nút menu mở Mini App quản trị — chỉ đặt riêng cho chat của người quản trị (người khác chỉ thấy nút lệnh) */
export function tgMenuButton(env: object, chatId: number, on: boolean) {
  const site = (env as TgEnv).SITE_URL ?? "https://baocuongutm.dev";
  return tgApi(env, "setChatMenuButton", { chat_id: chatId, menu_button: on ? { type: "web_app", text: "Quản trị", web_app: { url: `${site}/admin/tg` } } : { type: "commands" } });
}

/** Cron gọi: webhook cũ (thiếu callback_query…) → tự cài lại theo HOOK_VER */
export async function tgEnsureWebhook(env: object) {
  if (!token(env)) return;
  const c = await tgConfig(env);
  const sig = (await webhookSecret(env)).slice(0, 8);
  if (!c.bot || ((c.hookVer ?? 1) >= HOOK_VER && (!c.hookSig || c.hookSig === sig))) return;
  const site = (env as TgEnv).SITE_URL ?? "https://baocuongutm.dev";
  const r = await tgApi(env, "setWebhook", { url: `${site}/api/telegram`, secret_token: await webhookSecret(env), allowed_updates: UPDATES, max_connections: 5 });
  if (!r.ok) return;
  await tgApi(env, "setMyCommands", { commands: COMMANDS });
  for (const a of c.admins ?? []) await tgMenuButton(env, a.id, true);
  await saveTg(env, { hookVer: HOOK_VER, hookSig: sig });
}

/** Tải tệp người dùng gửi cho bot (ảnh…) — Bot API giới hạn 20 MB */
export async function tgDownload(env: object, fileId: string) {
  const f = await tgApi<{ file_path?: string; file_size?: number }>(env, "getFile", { file_id: fileId });
  if (!f.ok || !f.result?.file_path) return null;
  const r = await fetch(`https://api.telegram.org/file/bot${token(env)}/${f.result.file_path}`);
  return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
}

/** Kiểm chữ ký initData của Mini App (HMAC-SHA256, khoá "WebAppData") → người dùng Telegram hoặc null */
export async function tgVerifyInit(env: object, initData: string, maxAge = 86400) {
  const t = token(env);
  if (!t || !initData) return null;
  const p = new URLSearchParams(initData);
  const hash = p.get("hash");
  if (!hash) return null;
  p.delete("hash");
  const dcs = [...p].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`).join("\n");
  const enc = new TextEncoder();
  const hmac = async (key: BufferSource, data: string) =>
    crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), enc.encode(data));
  const secret = await hmac(enc.encode("WebAppData"), t);
  const sig = new Uint8Array(await hmac(secret, dcs));
  const want = new Uint8Array((hash.match(/../g) ?? []).map((h) => parseInt(h, 16)));
  if (want.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig[i] ^ want[i];
  if (diff) return null;
  const auth = Number(p.get("auth_date"));
  if (!auth || Date.now() / 1000 - auth > maxAge) return null;
  try { return JSON.parse(p.get("user") ?? "") as { id: number; first_name?: string; username?: string; photo_url?: string }; } catch { return null; }
}
