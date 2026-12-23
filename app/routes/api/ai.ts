import type { Route } from "./+types/ai";
import { requireScope } from "~/lib/auth.server";
import { normalizeSeo, runAi, type AiTask } from "~/lib/ai.server";
import { writeLongPost } from "~/lib/long-post.server";
import { uniqueSlug } from "~/lib/slug";
import { audit, db, now, one, run } from "~/lib/db.server";
import { requireModule, moduleSettings } from "~/lib/site.server";

/** draft: viết cả bài dài theo dàn ý (long-post.server.ts), còn lại là một lượt gọi AI */
const TASKS: (AiTask | "draft")[] = ["draft", "rewrite", "translate", "excerpt", "seo", "seo_full", "author_note", "tags", "outline", "crm_summary", "crm_reply", "chat"];

export async function action({ request, params, context }: Route.ActionArgs) {
  await requireModule(context, "ai");
  const p = await requireScope(context, request, "ai:use");
  const task = params.task as AiTask | "draft";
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
    if (task === "draft") {
      const made = await writeLongPost(context, { topic: (clean.topic ?? "").slice(0, 3000), lang: clean.lang });
      if (!made) return Response.json({ error: "AI chưa viết đủ bài lần này, thử lại nhé." }, { status: 502 });
      await audit(context, request, p.user.id, "ai.draft", undefined, undefined, { via: p.via, chars: made.body.length });
      return Response.json({ text: made.body, data: { title: made.title } });
    }
    const out = await runAi(context, task, clean);
    if (task === "seo_full") {
      const s = normalizeSeo(out.data, clean.text ?? "", clean.title ?? "");
      if (!s) return Response.json({ error: "AI trả về sai định dạng, thử lại." }, { status: 502 });
      // Slug không được trùng bài khác cùng ngôn ngữ
      const lang = clean.lang === "en" ? "en" : "vi";
      s.slug = await uniqueSlug(s.slug, async (x) => !!(await one(db(context), "SELECT 1 FROM post_translations WHERE lang = ? AND slug = ? AND post_id != ?", lang, x, clean.postId || "")), 60);
      out.data = s;
    }
    await audit(context, request, p.user.id, `ai.${task}`, undefined, undefined, { via: p.via, chars: out.text.length });
    return Response.json(out);
  } catch (e) {
    return Response.json({ error: `AI lỗi: ${(e as Error).message}` }, { status: 502 });
  }
}
export const loader = () => Response.json({ tasks: TASKS });
