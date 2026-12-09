import { type RouteConfig, index, layout, prefix, route } from "@react-router/dev/routes";

export default [
  // ── Trang công khai (vi không tiền tố, /en/... cho tiếng Anh) ──
  layout("routes/site/layout.tsx", [
    route(":lang?", "routes/site/home.tsx"),
    route(":lang?/blog", "routes/site/blog.tsx"),
    route(":lang?/blog/:slug", "routes/site/post.tsx"),
    route(":lang?/posters/:slug", "routes/site/posters.tsx"),
    route(":lang?/p/:slug", "routes/site/page.tsx"),
    route(":lang?/chinh-sach/:slug", "routes/site/policy.tsx"),
    route("*", "routes/site/page-view.tsx"),
  ]),
  route("contact", "routes/site/contact.ts"),
  route("email/subscribe", "routes/email/subscribe.ts"),
  route("email/unsubscribe", "routes/email/unsubscribe.tsx"),
  route("email/confirm", "routes/email/confirm.tsx"),
  route("email/preferences", "routes/email/preferences.tsx"),
  route("set-mode", "routes/site/set-mode.ts"),

  // ── Tài nguyên máy chủ ──
  route("sitemap.xml", "routes/feeds/sitemap.ts"),
  route("rss.xml", "routes/feeds/rss.ts"),
  route("llms.txt", "routes/feeds/llms.ts"),
  route("llms-full.txt", "routes/feeds/llms-full.ts"),
  route("indexnow.txt", "routes/feeds/indexnow.ts"),
  route("robots.txt", "routes/feeds/robots.ts"),

  // ── Quản trị (bảo vệ bằng middleware phía máy chủ) ──
  route("admin/login", "routes/admin/login.tsx"),
  route("admin/setup", "routes/admin/setup.tsx"),
  route("admin/logout", "routes/admin/logout.ts"),
  route("admin/preview/:id", "routes/admin/preview.tsx"),
  route("admin/tg", "routes/admin/tg-app.tsx"),
  route("admin", "routes/admin/layout.tsx", [
    index("routes/admin/dashboard.tsx"),
    route("posts", "routes/admin/posts.tsx"),
    route("posts/:id", "routes/admin/post-edit.tsx"),
    route("posters", "routes/admin/posters.tsx"),
    route("posters/:id", "routes/admin/poster-edit.tsx"),
    route("media", "routes/admin/media.tsx"),
    route("crm", "routes/admin/crm.tsx"),
    route("crm/:id", "routes/admin/crm-contact.tsx"),
    route("themes", "routes/admin/themes.tsx"),
    route("pages", "routes/admin/pages.tsx"),
    route("pages/:id", "routes/admin/page-edit.tsx"),
    route("library", "routes/admin/library.tsx"),
    route("library/:id", "routes/admin/library-edit.tsx"),
    route("extensions", "routes/admin/extensions.tsx"),
    route("inbox", "routes/admin/inbox.tsx"),
    route("modules", "routes/admin/modules-redirect.ts"),
    route("users", "routes/admin/users.tsx"),
    route("tasks", "routes/admin/tasks.tsx"),
    route("newsletter", "routes/admin/newsletter.tsx"),
    route("settings", "routes/admin/settings.tsx"),
    route("audit", "routes/admin/audit.tsx"),
    route("account", "routes/admin/account.tsx"),
  ]),

  // ── API ──
  ...prefix("api", [
    route("admin/stats", "routes/api/stats.ts"),
    route("admin/media", "routes/api/media.ts"),
    route("ai/:task", "routes/api/ai.ts"),
    route("v1", "routes/api/v1-index.ts"),
    route("v1/posts", "routes/api/v1-posts.ts"),
    route("v1/posts/:id", "routes/api/v1-post.ts"),
    route("v1/contacts", "routes/api/v1-contacts.ts"),
    route("telegram", "routes/api/telegram.ts"),
    route("tg-app", "routes/api/tg-app.ts"),
    route("tg-admin", "routes/api/tg-admin.ts"),
  ]),
] satisfies RouteConfig;
