import type { Route } from "./+types/ai";
import { requireScope } from "~/lib/auth.server";
import { runAi, type AiTask } from "~/lib/ai.server";
import { audit, db, now, one, run } from "~/lib/db.server";
import { requireModule, moduleSettings } from "~/lib/site.server";

const TASKS: AiTask[] = ["draft", "rewrite", "translate", "excerpt", "seo", "tags", "outline", "crm_summary", "crm_reply", "chat"];

export async function action({ request, params, context }: Route.ActionArgs) {
  await requireModule(context, "ai");
  const p = await requireScope(context, request, "ai:use");
  const task = params.task as AiTask;
  if (!TASKS.includes(task)) return Response.json({ error: "Tác vụ AI không tồn tại" }, { status: 404 });
  const input = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const clean = Object.fromEntries(Object.entries(input).map(([k, v]) => [k, String(v ?? "").slice(0, 24_000)]));

  // hạn mức: 60 lượt / giờ / người
  const key = `ai:${p.user.id}`;
  const used = await one<{ n: number }>(db(context), "SELECT COUNT(*) n FROM login_attempts WHERE key = ? AND at > ?", key, now() - 3600);
  const { perHour } = await moduleSettings(context, "ai", { perHour: 60 });
  if ((used?.n ?? 0) >= perHour) return Response.json({ error: `Đã dùng hết ${perHour} lượt AI trong giờ này.` }, { status: 429 });
  await run(db(context), "INSERT INTO login_attempts (key) VALUES (?)", key);

  try {
    const out = await runAi(context, task, clean);
    await audit(context, request, p.user.id, `ai.${task}`, undefined, undefined, { via: p.via, chars: out.text.length });
    return Response.json(out);
  } catch (e) {
    return Response.json({ error: `AI lỗi: ${(e as Error).message}` }, { status: 502 });
  }
}
export const loader = () => Response.json({ tasks: TASKS });
