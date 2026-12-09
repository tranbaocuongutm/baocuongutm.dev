// Link đặt / đặt lại mật khẩu web gửi qua Telegram: một lần, hết hạn 15 phút, chỉ gửi vào chat riêng của quản trị viên.
import { randomToken } from "~/lib/auth.server";
import { now } from "~/lib/db.server";
import { mutateTg, tgApi, tgConfig, type TgAdmin } from "~/lib/telegram.server";

export type PwLink = { nonce: string; exp: number; chat: number; at: number };
const TTL = 900;

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Tạo link và gửi vào chat Telegram của quản trị viên. "cooldown" nếu vừa gửi trong 60 giây. */
export async function sendPwLink(env: object, site: string, admin: TgAdmin, reset: boolean): Promise<"sent" | "cooldown" | "fail"> {
  const nonce = randomToken(24);
  let cool = false;
  await mutateTg(env, (cur) => {
    const list = (cur.pwLinks ?? []).filter((l) => l.exp > now());
    if (list.some((l) => l.chat === admin.id && now() - l.at < 60)) { cool = true; return null; }
    // mỗi chat chỉ giữ link mới nhất
    return { pwLinks: [...list.filter((l) => l.chat !== admin.id), { nonce, exp: now() + TTL, chat: admin.id, at: now() }].slice(-20), setup: undefined };
  });
  if (cool) return "cooldown";
  const head = reset ? "<b>Đặt lại mật khẩu đăng nhập web</b>" : "<b>Đặt mật khẩu đăng nhập web</b>";
  const r = await tgApi(env, "sendMessage", {
    chat_id: admin.id, parse_mode: "HTML",
    text: `${head}\nBấm nút bên dưới và nhập mật khẩu <b>do bạn tự chọn</b>. Link chỉ dùng được <b>một lần</b>, hết hạn sau 15 phút. Đừng chuyển tiếp tin này cho ai.\nNếu bạn không yêu cầu, cứ bỏ qua tin này.`,
    reply_markup: { inline_keyboard: [[{ text: reset ? "Đặt lại mật khẩu" : "Mở trang đặt mật khẩu", url: `${site}/admin/setup?t=${nonce}` }]] },
  }).catch(() => ({ ok: false }));
  return r.ok ? "sent" : "fail";
}

/** Tìm link còn hạn; trả về quản trị viên Telegram tương ứng */
export async function findPwLink(env: object, t: string) {
  if (!t) return null;
  const cfg = await tgConfig(env);
  const l = (cfg.pwLinks ?? []).find((x) => x.exp > now() && same(x.nonce, t));
  if (!l) return null;
  const admin = cfg.admins?.find((a) => a.id === l.chat);
  return admin ? { link: l, admin } : null;
}

/** Dùng link (một lần). true nếu lần gọi này là lần dùng hợp lệ */
export async function consumePwLink(env: object, t: string) {
  let ok = false;
  await mutateTg(env, (cur) => {
    const list = cur.pwLinks ?? [];
    if (!list.some((x) => x.exp > now() && same(x.nonce, t))) return null;
    ok = true;
    return { pwLinks: list.filter((x) => !same(x.nonce, t) && x.exp > now()) };
  });
  return ok;
}
