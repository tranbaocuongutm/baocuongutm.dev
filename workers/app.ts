import { createRequestHandler, RouterContextProvider } from "react-router";
import { cfContext } from "../app/lib/context";
import { serveMedia } from "../app/lib/media.server";
import { handleInbound } from "../app/lib/email.server";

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
    // API dùng Bearer token được miễn vì không dựa vào cookie.
    if (!SAFE.has(request.method) && !request.headers.get("authorization")?.startsWith("Bearer ")) {
      const origin = request.headers.get("origin");
      const site = request.headers.get("sec-fetch-site");
      const sameOrigin = origin ? origin === url.origin : site ? site === "same-origin" || site === "none" : false;
      if (!sameOrigin) return new Response("Forbidden (cross-origin)", { status: 403 });
    }

    const context = new RouterContextProvider();
    context.set(cfContext, { env, ctx });
    const res = await requestHandler(request, context);
    return withSecurityHeaders(res, url);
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
  h.set("X-Frame-Options", url.pathname.startsWith("/admin") && !url.pathname.startsWith("/admin/preview/") ? "DENY" : "SAMEORIGIN");
  h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (url.protocol === "https:") h.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  if (url.pathname.startsWith("/admin") || url.pathname.startsWith("/api/")) {
    h.set("Cache-Control", "private, no-store");
    h.set("X-Robots-Tag", "noindex, nofollow");
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
