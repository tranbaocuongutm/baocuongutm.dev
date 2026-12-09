// Webhook Telegram: chỉ nhận yêu cầu có đúng mã bí mật (suy ra từ token bot)
import type { Route } from "./+types/telegram";
import { cfContext } from "~/lib/context";
import { tgHandleUpdate, tgHasToken, webhookSecret } from "~/lib/telegram.server";

export async function loader() { return new Response("Not found", { status: 404 }); }

export async function action({ request, context }: Route.ActionArgs) {
  const { env, ctx } = context.get(cfContext);
  if (!tgHasToken(env) || request.headers.get("x-telegram-bot-api-secret-token") !== (await webhookSecret(env)))
    return new Response("Forbidden", { status: 403 });
  const update = await request.json().catch(() => null);
  if (update) ctx.waitUntil(tgHandleUpdate(env, update).catch((e) => console.error("telegram", e)));
  return new Response("ok");
}
