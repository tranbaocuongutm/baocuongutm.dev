// Webhook Telegram: chỉ nhận yêu cầu có đúng mã bí mật (suy ra từ token bot)
import type { Route } from "./+types/telegram";
import { cfContext } from "~/lib/context";
import { tgHasToken, webhookSecret } from "~/lib/telegram.server";
import { handleUpdate, type Update } from "~/lib/telegram-bot.server";

export async function loader() { return new Response("Not found", { status: 404 }); }

export async function action({ request, context }: Route.ActionArgs) {
  const { env } = context.get(cfContext);
  if (!tgHasToken(env) || request.headers.get("x-telegram-bot-api-secret-token") !== (await webhookSecret(env)))
    return new Response("Forbidden", { status: 403 });
  const update = (await request.json().catch(() => null)) as Update | null;
  // Xử lý ngay trong request (AI viết bài có thể mất vài chục giây); Telegram gửi lại thì bảng tg_updates chặn trùng
  if (update?.update_id) await handleUpdate(context, update).catch((e) => console.error("telegram", e));
  return new Response("ok");
}
