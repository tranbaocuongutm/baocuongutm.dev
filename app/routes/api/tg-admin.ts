// Cầu nối Mini App Telegram → toàn bộ trang quản trị web.
// Mini App gửi initData đã ký + tên màn hình; máy chủ gọi đúng loader/action của trang quản trị web
// với tài khoản web đã liên kết của người quản trị Telegram đó. Phân quyền, kiểm tra dữ liệu, nhật ký: dùng chung với web.
//
// Yêu cầu: POST multipart/form-data
//   __route   khoá màn hình (xem ROUTES)       __params  JSON tham số đường dẫn, vd {"id":"p_x"}
//   __method  "GET" (gọi loader) | "POST" (gọi action)   __query  chuỗi query, vd "status=draft&q=abc"
//   __json    (tuỳ chọn) gửi thân JSON thay cho form — cho các API nhận JSON (vd. ai)
//   còn lại   trường form gửi nguyên cho action (kể cả tệp)
// Trả về JSON: { ok, status, data?, redirect?, error?, text? }
import type { RouterContextProvider } from "react-router";
import type { Route } from "./+types/tg-admin";
import { cfContext, userContext } from "~/lib/context";
import { tgConfig, tgVerifyInit } from "~/lib/telegram.server";
import type { SessionUser } from "~/lib/auth.server";

import * as dashboard from "../admin/dashboard";
import * as posts from "../admin/posts";
import * as postEdit from "../admin/post-edit";
import * as posters from "../admin/posters";
import * as posterEdit from "../admin/poster-edit";
import * as media from "../admin/media";
import * as crm from "../admin/crm";
import * as crmContact from "../admin/crm-contact";
import * as themes from "../admin/themes";
import * as pages from "../admin/pages";
import * as pageEdit from "../admin/page-edit";
import * as library from "../admin/library";
import * as libraryEdit from "../admin/library-edit";
import * as extensions from "../admin/extensions";
import * as inbox from "../admin/inbox";
import * as users from "../admin/users";
import * as tasks from "../admin/tasks";
import * as newsletter from "../admin/newsletter";
import * as settings from "../admin/settings";
import * as audit from "../admin/audit";
import * as account from "../admin/account";
import * as apiMedia from "./media";
import * as apiAi from "./ai";
import * as apiStats from "./stats";

type Fn = (args: { request: Request; context: Readonly<RouterContextProvider>; params: Record<string, string> }) => unknown;
type Mod = { loader?: unknown; action?: unknown };
/** khoá → [module, đường dẫn web (để dựng URL), tên tham số bắt buộc] */
const ROUTES: Record<string, [Mod, string, string[]?]> = {
  dashboard: [dashboard, "/admin"],
  posts: [posts, "/admin/posts"],
  post: [postEdit, "/admin/posts/:id", ["id"]],
  posters: [posters, "/admin/posters"],
  poster: [posterEdit, "/admin/posters/:id", ["id"]],
  media: [media, "/admin/media"],
  crm: [crm, "/admin/crm"],
  contact: [crmContact, "/admin/crm/:id", ["id"]],
  themes: [themes, "/admin/themes"],
  pages: [pages, "/admin/pages"],
  page: [pageEdit, "/admin/pages/:id", ["id"]],
  library: [library, "/admin/library"],
  libraryItem: [libraryEdit, "/admin/library/:id", ["id"]],
  extensions: [extensions, "/admin/extensions"],
  inbox: [inbox, "/admin/inbox"],
  users: [users, "/admin/users"],
  tasks: [tasks, "/admin/tasks"],
  newsletter: [newsletter, "/admin/newsletter"],
  settings: [settings, "/admin/settings"],
  audit: [audit, "/admin/audit"],
  account: [account, "/admin/account"],
  uploadMedia: [apiMedia, "/api/admin/media"],
  ai: [apiAi, "/api/ai/:task", ["task"]],
  stats: [apiStats, "/api/admin/stats"],
};

const J = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

export async function loader() { return new Response("Not found", { status: 404 }); }

/** Chuẩn hoá kết quả loader/action (giá trị thường, data(), Response, redirect) thành JSON */
async function normalize(r: unknown): Promise<Response> {
  if (r instanceof Response) {
    const loc = r.headers.get("Location");
    if (r.status >= 300 && r.status < 400 && loc) return J({ ok: true, status: r.status, redirect: loc });
    const ct = r.headers.get("content-type") ?? "";
    if (ct.includes("json")) {
      const body = await r.json().catch(() => null) as Record<string, unknown> | null;
      return r.ok ? J({ ok: true, status: r.status, data: body }) : J({ ok: false, status: r.status, error: (body?.error as string) ?? `Lỗi ${r.status}`, data: body });
    }
    const text = await r.text();
    return r.ok ? J({ ok: true, status: r.status, text }) : J({ ok: false, status: r.status, error: text.slice(0, 500) || `Lỗi ${r.status}` });
  }
  if (r && typeof r === "object" && (r as { type?: string }).type === "DataWithResponseInit") {
    const x = r as { data: unknown; init?: { status?: number } | null };
    const status = x.init?.status ?? 200;
    const err = status >= 400 ? ((x.data as { error?: string } | null)?.error ?? `Lỗi ${status}`) : undefined;
    return J({ ok: status < 400, status, data: x.data ?? null, ...(err ? { error: err } : {}) });
  }
  return J({ ok: true, status: 200, data: r ?? null });
}

export async function action({ request, context }: Route.ActionArgs) {
  const { env } = context.get(cfContext);
  const tgUser = await tgVerifyInit(env, request.headers.get("x-tg-init") ?? "");
  if (!tgUser) return J({ ok: false, status: 401, error: "auth" }, 401);
  const cfg = await tgConfig(env);
  const me = cfg.admins?.find((a) => a.id === tgUser.id);
  if (!me) return J({ ok: false, status: 403, error: "forbidden" }, 403);
  const row = me.userId ? await env.DB.prepare("SELECT id, email, name, role, locale FROM users WHERE id = ? AND status = 'active'").bind(me.userId).first<SessionUser>() : null;
  if (!row) return J({ ok: false, status: 409, error: "nolink" }, 409);

  const f = await request.formData().catch(() => null);
  if (!f) return J({ ok: false, status: 400, error: "Yêu cầu không hợp lệ" }, 400);
  const key = String(f.get("__route") ?? "");
  const entry = ROUTES[key];
  if (!entry) return J({ ok: false, status: 404, error: "Không có màn hình này" }, 404);
  const [mod, pattern, need = []] = entry;
  let params: Record<string, string> = {};
  try { params = JSON.parse(String(f.get("__params") ?? "{}")) as Record<string, string>; } catch { /* rỗng */ }
  for (const k of need) if (!params[k] || !/^[\w.-]{1,80}$/.test(params[k])) return J({ ok: false, status: 400, error: `Thiếu tham số ${k}` }, 400);
  const mm = String(f.get("__method") ?? "GET").toUpperCase();
  const method = mm === "POST" || mm === "PATCH" || mm === "DELETE" ? mm : "GET";
  const fn = (method === "GET" ? mod.loader : mod.action) as Fn | undefined;
  if (typeof fn !== "function") return J({ ok: false, status: 405, error: "Màn hình này không hỗ trợ thao tác đó" }, 405);

  const origin = new URL(request.url).origin;
  const path = pattern.replace(/:(\w+)/g, (_, k: string) => encodeURIComponent(params[k] ?? ""));
  const query = String(f.get("__query") ?? "").replace(/^\?/, "");
  const url = `${origin}${path}${query ? `?${query}` : ""}`;
  const headers = new Headers({ origin, "cf-connecting-ip": request.headers.get("cf-connecting-ip") ?? "", "user-agent": `${request.headers.get("user-agent") ?? ""} TelegramMiniApp` });
  let inner: Request;
  if (method === "GET" || method === "DELETE") inner = new Request(url, { method, headers });
  else if (f.has("__json")) { headers.set("content-type", "application/json"); inner = new Request(url, { method, headers, body: String(f.get("__json")) }); }
  else {
    const body = new FormData();
    for (const [k, v] of f) if (!k.startsWith("__")) body.append(k, v);
    inner = new Request(url, { method, headers, body });
  }

  context.set(userContext, row);
  try {
    return await normalize(await fn({ request: inner, context, params }));
  } catch (e) {
    if (e instanceof Response) return normalize(e);
    console.error("tg-admin", key, e);
    return J({ ok: false, status: 500, error: e instanceof Error ? e.message : "Lỗi máy chủ" }, 500);
  }
}
