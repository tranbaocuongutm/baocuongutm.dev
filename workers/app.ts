import { processCampaigns } from "../app/lib/newsletter.server";
import { createRequestHandler, RouterContextProvider } from "react-router";
import { cfContext } from "../app/lib/context";
import { fillAuthorNotes, NOTE_DUE, translatePost } from "../app/lib/ai.server";
import { moduleOn } from "../app/lib/site.server";
import { fmtDay } from "../app/lib/time";
import { serveMedia } from "../app/lib/media.server";
import { handleInbound } from "../app/lib/email.server";
import { tgEnsureWebhook, tgConfig } from "../app/lib/telegram.server";
import { tgCron } from "../app/lib/telegram-bot.server";
import { fillSeoGaps } from "../app/lib/seo-fill.server";
import { cachedPage, isCacheable } from "./cache";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // www → apex
    if (url.hostname === "www.baocuongutm.dev") {
      url.hostname = "baocuongutm.dev";
      return Response.redirect(url.toString(), 301);
    }

    // Ảnh/tệp từ R2, phục vụ thẳng ở edge, không qua React Router
    if (url.pathname.startsWith("/media/")) return serveMedia(request, env, ctx);

    // Chống CSRF: mọi request ghi dữ liệu bằng cookie phải đến từ chính origin này.
    // API dùng Bearer token và webhook Telegram (tự kiểm mã bí mật, không dùng cookie) được miễn.
    const exempt = request.headers.get("authorization")?.startsWith("Bearer ")
      || (url.pathname === "/api/telegram" && request.headers.has("x-telegram-bot-api-secret-token"))
      // Huỷ một chạm từ ứng dụng mail (RFC 8058): không có Origin; tự kiểm chữ ký HMAC, chỉ huỷ đúng người sở hữu link
      || url.pathname === "/email/unsubscribe";
    if (!SAFE.has(request.method) && !exempt) {
      const origin = request.headers.get("origin");
      const site = request.headers.get("sec-fetch-site");
      const sameOrigin = origin ? origin === url.origin : site ? site === "same-origin" || site === "none" : false;
      if (!sameOrigin) return new Response("Forbidden (cross-origin)", { status: 403 });
    }

    const render = () => {
      const context = new RouterContextProvider();
      context.set(cfContext, { env, ctx });
      return requestHandler(request, context);
    };
    // Trang công khai: qua cache edge có phiên bản (xem workers/cache.ts); còn lại dựng trực tiếp
    const res = isCacheable(request, url) ? await cachedPage(request, url, env, ctx, render) : await render();
    return withSecurityHeaders(res, url);
  },

  // Cron mỗi 5 phút: đăng bài hẹn giờ (→ phiên bản cache tăng), dọn dữ liệu tạm, tối ưu chỉ mục mỗi ngày
  async scheduled(event, env, ctx) {
    const t = Math.floor(Date.now() / 1000);
    // Bài hẹn giờ sắp được đăng ở lượt này → báo lên Telegram sau khi đăng
    const justPublished = (await env.DB.prepare("SELECT id FROM posts WHERE status = 'scheduled' AND published_at <= ?").bind(t).all<{ id: string }>()).results.map((r) => r.id);
    const jobs = [
      env.DB.prepare("UPDATE posts SET status = 'published' WHERE status = 'scheduled' AND published_at <= ?").bind(t),
      env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(t),
      env.DB.prepare("DELETE FROM login_attempts WHERE at < ?").bind(t - 7 * 86400),
    ];
    await env.DB.batch(jobs);
    if (new Date(event.scheduledTime).getUTCHours() === 20 && new Date(event.scheduledTime).getUTCMinutes() < 5) {
      await env.DB.prepare("PRAGMA optimize").run(); // 03:00 giờ VN
    }
    // Lời bình của tác giả: bài đã đăng mà chưa có → AI soạn dần (tối đa 2 bài/lượt để nhẹ tải)
    const context = new RouterContextProvider();
    context.set(cfContext, { env, ctx });
    const tg = await tgConfig(env);
    await tgEnsureWebhook(env).catch((e) => console.error("tg hook", e));
    await tgCron(context, event.scheduledTime, justPublished).catch((e) => console.error("tg cron", e));
    // Bản tin email: gửi dần chiến dịch đến hạn (không chặn các việc khác nếu lỗi)
    await processCampaigns(env).catch((e) => console.error("newsletter", e));
    // SEO: tự điền dần chỗ còn trống (tiêu đề/mô tả Google, tóm tắt, mô tả ảnh, ảnh bìa)
    if (await moduleOn(context, "ai")) await fillSeoGaps(context).catch((e) => console.error("seo-fill", e));
    if (await moduleOn(context, "ai")) {
      const due = (await env.DB.prepare(`SELECT DISTINCT p.id FROM posts p JOIN post_translations t ON t.post_id = p.id
        WHERE p.type = 'post' AND p.status = 'published' AND ${NOTE_DUE.replace(/author_note/g, "t.author_note")} AND length(t.body) > 200
        ORDER BY p.published_at DESC LIMIT 2`).all<{ id: string }>()).results;
      if (tg.auto.notes) for (const r of due) await fillAuthorNotes(context, r.id, fmtDay(t));
      // Bản tiếng Anh: bài đã đăng chưa có bản en → AI dịch (2 bài/lượt, song song)
      const missing = (await env.DB.prepare(`SELECT p.id FROM posts p JOIN post_translations v ON v.post_id = p.id AND v.lang = 'vi'
        WHERE p.type = 'post' AND p.status = 'published' AND NOT EXISTS (SELECT 1 FROM post_translations e WHERE e.post_id = p.id AND e.lang = 'en')
        ORDER BY p.published_at DESC LIMIT 2`).all<{ id: string }>()).results;
      if (tg.auto.translate) await Promise.all(missing.map((r) => translatePost(context, r.id).catch((e) => console.error("translate", r.id, e))));
    }
  },

  // Email Routing → Worker: thư gửi tới hello@baocuongutm.dev (theo quy tắc định tuyến) vào CRM/Hộp thư
  async email(message, env, ctx) {
    await handleInbound(message, env, ctx);
  },
} satisfies ExportedHandler<Env>;

function withSecurityHeaders(res: Response, url: URL) {
  const h = new Headers(res.headers);
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Referrer-Policy", "strict-origin-when-cross-origin");
  if (url.pathname === "/admin/tg" || url.pathname.startsWith("/admin/tg/")) {
    // Mini App quản trị: Telegram Web mở trong khung → chỉ cho phép nhúng từ chính site và telegram.org
    h.set("Content-Security-Policy", "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org");
  } else h.set("X-Frame-Options", url.pathname.startsWith("/admin") && !url.pathname.startsWith("/admin/preview/") ? "DENY" : "SAMEORIGIN");
  h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (url.protocol === "https:") h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  if (url.pathname.startsWith("/admin") || url.pathname.startsWith("/api/")) {
    h.set("Cache-Control", "private, no-store");
    h.set("X-Robots-Tag", "noindex, nofollow");
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
