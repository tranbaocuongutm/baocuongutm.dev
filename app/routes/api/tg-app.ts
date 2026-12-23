// API cho Mini App quản trị trong Telegram: mỗi yêu cầu mang initData đã ký, chỉ người quản trị của bot được dùng.
import { notReady } from "~/lib/science.server";
import type { Route } from "./+types/tg-app";
import { cfContext } from "~/lib/context";
import { all, db, now, one, run } from "~/lib/db.server";
import { moduleOn } from "~/lib/site.server";
import { mediaUrl } from "~/lib/media.server";
import { nextRepeat, parseWhen, type Repeat } from "~/lib/vn-when";
import { DEFAULT_REPLY, mutateTg, saveTg, tgConfig, tgVerifyInit, type TgAuto } from "~/lib/telegram.server";
import { ASR_MODELS, DEFAULT_ASR, DEFAULT_MODEL, DEFAULT_VISION, TEXT_MODELS, VISION_MODELS } from "~/lib/ai-models";
import { moduleSettings } from "~/lib/site.server";
import { sendPwLink } from "~/lib/pw-link.server";
import { createPostFromIdea, insertTask, publishPost } from "~/lib/telegram-bot.server";

const J = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

export async function loader() { return new Response("Not found", { status: 404 }); }

export async function action({ request, context }: Route.ActionArgs) {
  const { env, ctx } = context.get(cfContext);
  const user = await tgVerifyInit(env, request.headers.get("x-tg-init") ?? "");
  if (!user) return J({ error: "auth" }, 401);
  const cfg = await tgConfig(env);
  const me = cfg.admins?.find((a) => a.id === user.id);
  if (!me) return J({ error: "forbidden" }, 403);
  const owner = me.role === "owner";
  const body = (await request.json().catch(() => ({}))) as Record<string, string>;
  const d = db(context), t = now();
  const site = env.SITE_URL ?? "https://baocuongutm.dev";

  switch (body.op) {
    case "pwLink": {
      if (!me.userId && !owner) return J({ error: "Tài khoản Telegram này chưa liên kết tài khoản web. Nhờ chủ site tạo tài khoản trước." }, 400);
      const r = await sendPwLink(env, site, me, !!me.userId);
      if (r === "cooldown") return J({ error: "Vừa gửi link xong, đợi 1 phút rồi thử lại." }, 429);
      if (r === "fail") return J({ error: "Không gửi được tin Telegram, thử lại sau." }, 502);
      return J({ ok: true });
    }
    case "boot": {
      const [posts, leads, mail, tasks, en] = await Promise.all([
        all<{ status: string; n: number }>(d, "SELECT status, COUNT(*) n FROM posts WHERE type = 'post' GROUP BY status"),
        one<{ n: number; w: number }>(d, "SELECT COUNT(*) n, COALESCE(SUM(created_at > ?), 0) w FROM crm_contacts", t - 7 * 86400),
        one<{ n: number }>(d, "SELECT COUNT(*) n FROM email_messages WHERE direction = 'in' AND is_read = 0 AND status != 'spam'"),
        one<{ n: number; late: number }>(d, "SELECT COUNT(*) n, COALESCE(SUM(due_at IS NOT NULL AND due_at < ?), 0) late FROM tasks WHERE done = 0", t),
        one<{ n: number }>(d, `SELECT COUNT(*) n FROM posts p WHERE p.type='post' AND p.status='published' AND NOT EXISTS (SELECT 1 FROM post_translations e WHERE e.post_id = p.id AND e.lang = 'en')`),
      ]);
      // Biểu đồ 14 ngày (theo ngày giờ VN): khách mới, thư đến, bài đăng
      const since = t - 14 * 86400;
      const day = (col: string) => `date(${col} + 25200, 'unixepoch')`;
      const [cl, cm, cp] = await Promise.all([
        all<{ d: string; n: number }>(d, `SELECT ${day("created_at")} d, COUNT(*) n FROM crm_contacts WHERE created_at > ? GROUP BY d`, since),
        all<{ d: string; n: number }>(d, `SELECT ${day("created_at")} d, COUNT(*) n FROM email_messages WHERE direction = 'in' AND status != 'spam' AND created_at > ? GROUP BY d`, since),
        all<{ d: string; n: number }>(d, `SELECT ${day("published_at")} d, COUNT(*) n FROM posts WHERE type = 'post' AND status = 'published' AND published_at > ? GROUP BY d`, since),
      ]);
      const days = Array.from({ length: 14 }, (_, i) => new Date((t + 25200 - (13 - i) * 86400) * 1000).toISOString().slice(0, 10));
      const pick = (rows: { d: string; n: number }[]) => days.map((x) => rows.find((r) => r.d === x)?.n ?? 0);
      return J({
        charts: { days, leads: pick(cl), mail: pick(cm), posts: pick(cp) },
        me: { name: me.name, role: me.role, webRole: me.userId ? ((await one<{ role: string }>(d, "SELECT role FROM users WHERE id = ? AND status = 'active'", me.userId))?.role ?? null) : null }, site, auto: cfg.auto, lastCron: cfg.lastCron ?? null, ai: await moduleOn(context, "ai"),
        stats: { posts: Object.fromEntries(posts.map((r) => [r.status, r.n])), leads: leads?.n ?? 0, leadsWeek: leads?.w ?? 0, unread: mail?.n ?? 0, tasks: tasks?.n ?? 0, late: tasks?.late ?? 0, needEn: en?.n ?? 0 },
      });
    }
    case "posts": {
      const f = body.filter ?? "all";
      const where = f === "draft" ? "AND p.status IN ('draft','review')" : f === "published" ? "AND p.status = 'published'" : f === "scheduled" ? "AND p.status = 'scheduled'" : "AND p.status != 'archived'";
      const rows = await all<{ id: string; status: string; title: string; slug: string; excerpt: string | null; published_at: number | null; updated_at: number; cover: string | null; en: number }>(d,
        `SELECT p.id, p.status, t.title, t.slug, t.excerpt, p.published_at, p.updated_at, m.key AS cover,
          EXISTS (SELECT 1 FROM post_translations e WHERE e.post_id = p.id AND e.lang = 'en') AS en
         FROM posts p JOIN post_translations t ON t.post_id = p.id AND t.lang = 'vi' LEFT JOIN media m ON m.id = p.cover_media
         WHERE p.type = 'post' ${where} ORDER BY ${f === "scheduled" ? "p.published_at" : "p.updated_at DESC"} LIMIT 40`);
      return J({ items: rows.map((r) => ({ ...r, cover: r.cover ? mediaUrl(r.cover) : null, en: !!r.en })) });
    }
    case "publish":
      if (!owner) return J({ error: "Chỉ chủ site được đăng bài." }, 403);
      { const why = await notReady(context, [body.id]); if (why) return J({ error: why }, 400); }
      await publishPost(context, body.id);
      return J({ ok: true });
    case "schedule": {
      if (!owner) return J({ error: "Chỉ chủ site được hẹn giờ đăng." }, 403);
      const w = parseWhen(body.when ?? "");
      if (!w || w.at <= t + 60) return J({ error: "Chưa hiểu thời điểm — thử “mai 8h”, “20h”, “15/12 9:00”." }, 400);
      { const why = await notReady(context, [body.id]); if (why) return J({ error: why }, 400); }
      await run(d, "UPDATE posts SET status='scheduled', published_at=?, updated_at=? WHERE id=?", w.at, t, body.id);
      return J({ ok: true, at: w.at });
    }
    case "draft":
      if (!owner) return J({ error: "Chỉ chủ site được đổi trạng thái bài." }, 403);
      await run(d, "UPDATE posts SET status='draft', updated_at=? WHERE id=? AND status = 'scheduled'", t, body.id); return J({ ok: true });
    case "archive":
      if (!owner) return J({ error: "Chỉ chủ site được lưu trữ bài." }, 403);
      await run(d, "UPDATE posts SET status='archived', updated_at=? WHERE id=?", t, body.id); return J({ ok: true });
    case "newPost": {
      if (!(await moduleOn(context, "ai"))) return J({ error: "Mô-đun AI đang tắt." }, 400);
      const idea = (body.idea ?? "").trim();
      if (idea.length < 5) return J({ error: "Ý tưởng hơi ngắn." }, 400);
      const made = await createPostFromIdea(context, me, idea);
      return made ? J({ ok: true, id: made.id, title: made.title }) : J({ error: "AI chưa viết được bài lần này, thử lại nhé." }, 502);
    }
    case "when": {
      const w = parseWhen(body.text ?? "");
      return J({ at: w?.at ?? null, repeat: w?.repeat ?? null, rest: w?.rest ?? null });
    }
    case "tasks": {
      const rows = await all(d, `SELECT id, title, due_at, repeat, done, done_at FROM tasks
        WHERE done = 0 OR done_at > ? ORDER BY done, due_at IS NULL, due_at LIMIT 60`, t - 3 * 86400);
      return J({ items: rows });
    }
    case "addTask": {
      const text = (body.text ?? "").trim();
      if (!text) return J({ error: "Nhập nội dung việc." }, 400);
      const r = await insertTask(context, user.id, text);
      return J({ ok: true, id: r.id, at: r.w?.at ?? null });
    }
    case "taskDone": {
      const r = await one<{ due_at: number | null; repeat: Repeat; done: number }>(d, "SELECT due_at, repeat, done FROM tasks WHERE id = ?", body.id);
      if (!r) return J({ error: "Không còn việc này." }, 404);
      if (r.done) { await run(d, "UPDATE tasks SET done=0, done_at=NULL WHERE id=?", body.id); return J({ ok: true }); }
      const next = r.repeat && r.due_at ? nextRepeat(r.due_at, r.repeat) : null;
      if (next) await run(d, "UPDATE tasks SET due_at=?, reminded_at=NULL WHERE id=?", next, body.id);
      else await run(d, "UPDATE tasks SET done=1, done_at=? WHERE id=?", t, body.id);
      return J({ ok: true, next });
    }
    case "taskWhen": {
      const w = parseWhen(body.when ?? "");
      if (!w) return J({ error: "Chưa hiểu thời điểm." }, 400);
      await run(d, "UPDATE tasks SET due_at=?, repeat=COALESCE(?, repeat), reminded_at=NULL WHERE id=?", w.at, w.repeat, body.id);
      return J({ ok: true, at: w.at });
    }
    case "taskDelete": await run(d, "DELETE FROM tasks WHERE id=?", body.id); return J({ ok: true });
    case "taskClearDone": {
      const r = await run(d, "DELETE FROM tasks WHERE done = 1");
      return J({ ok: true, n: r.meta.changes ?? 0 });
    }
    case "leads": {
      const rows = await all(d, `SELECT c.id, c.name, c.email, c.phone, c.stage, c.created_at,
          (SELECT content FROM crm_activities a WHERE a.contact_id = c.id ORDER BY a.created_at DESC LIMIT 1) AS msg
        FROM crm_contacts c ORDER BY c.created_at DESC LIMIT 30`);
      return J({ items: rows });
    }
    case "mail": {
      const rows = await all(d, `SELECT id, from_addr, subject, substr(text_body, 1, 400) AS text, is_read, created_at FROM email_messages
        WHERE direction = 'in' AND status != 'spam' ORDER BY created_at DESC LIMIT 30`);
      return J({ items: rows });
    }
    case "settings": {
      const ai = await moduleSettings(context, "ai", { model: DEFAULT_MODEL, visionModel: DEFAULT_VISION, asrModel: DEFAULT_ASR });
      return J({
        ai: { model: ai.model, visionModel: ai.visionModel, asrModel: ai.asrModel },
        models: { model: TEXT_MODELS, visionModel: VISION_MODELS, asrModel: ASR_MODELS },
        reply: cfg.reply ?? "", defaultReply: DEFAULT_REPLY.replaceAll("{site}", site), strangerReply: cfg.strangerReply,
      });
    }
    case "setAi": {
      if (!owner) return J({ error: "Chỉ chủ site được đổi mô hình." }, 403);
      const lists = { model: TEXT_MODELS, visionModel: VISION_MODELS, asrModel: ASR_MODELS } as const;
      const key = body.key as keyof typeof lists;
      if (!lists[key]?.some((m) => m.id === body.value)) return J({ error: "Mô hình không hợp lệ." }, 400);
      await run(d, "UPDATE extensions SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), ?, ?) WHERE key = 'ai'", `$.${key}`, body.value);
      return J({ ok: true });
    }
    case "setReply": {
      if (!owner) return J({ error: "Chỉ chủ site được đổi." }, 403);
      const reply = String(body.reply ?? "").slice(0, 1000);
      await saveTg(env, { reply, strangerReply: String(body.strangerReply) !== "false" });
      return J({ ok: true });
    }
    case "newPostStream": {
      if (!(await moduleOn(context, "ai"))) return J({ error: "Mô-đun AI đang tắt." }, 400);
      const idea = (body.idea ?? "").trim();
      if (idea.length < 5) return J({ error: "Ý tưởng hơi ngắn." }, 400);
      // Trả về NDJSON: {"t": toàn văn đang viết} … rồi {"done":true,id,title} hoặc {"error"}
      const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
      const w = writable.getWriter();
      const enc = new TextEncoder();
      const line = (o: unknown) => w.write(enc.encode(JSON.stringify(o) + "\n")).catch(() => undefined);
      let gone = false;
      ctx.waitUntil((async () => {
        try {
          let last = 0;
          const made = await createPostFromIdea(context, me, idea, undefined, async (full) => {
            if (Date.now() - last > 250) { last = Date.now(); await line({ t: full }); }
            return gone;
          });
          await line(made ? { done: true, id: made.id, title: made.title } : { error: "AI chưa viết được bài lần này, thử lại nhé." });
        } catch (e) { console.error("tg-app stream", e); await line({ error: "Có lỗi khi viết bài." }); }
        finally { await w.close().catch(() => undefined); }
      })());
      request.signal?.addEventListener("abort", () => { gone = true; });
      return new Response(readable, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
    }
    case "seoNow": {
      if (!owner) return J({ error: "Chỉ chủ site được dùng." }, 403);
      const camp: "owner" | "gamer" = body.campaign === "gamer" ? "gamer" : "owner";
      await mutateTg(env, (cur) => ({ seoQueue: [...(cur.seoQueue ?? []), camp].slice(-4) }));
      return J({ ok: true });
    }
    case "toggleAuto": {
      if (!owner) return J({ error: "Chỉ chủ site được đổi." }, 403);
      const k = body.key as keyof TgAuto;
      if (!(k in cfg.auto)) return J({ error: "?" }, 400);
      const next = await mutateTg(env, (cur) => ({ auto: { ...cur.auto, [k]: !cur.auto[k] } }));
      return J({ ok: true, auto: next.auto });
    }
  }
  return J({ error: "unknown op" }, 400);
}
