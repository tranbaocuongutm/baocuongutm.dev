import type { Route } from "./+types/v1-index";
import { guardApi } from "~/lib/api-v1.server";

// Mô tả API cho người & AI agent
export async function loader({ context }: Route.LoaderArgs) {
  await guardApi(context);
  return Response.json({
    name: "baocuongutm CMS API", version: 1,
    auth: "Read of published content is public. Everything else: header `Authorization: Bearer <token>` (create tokens in /admin/settings). Scopes: content:read, content:write, crm:read, crm:write, media:write, ai:use.",
    endpoints: [
      { method: "GET", path: "/api/v1/posts?lang=vi&status=published&limit=20&offset=0", scope: "public (published) / content:read (all statuses)" },
      { method: "POST", path: "/api/v1/posts", scope: "content:write", body: { type: "post|page", status: "draft|review|scheduled|published", published_at: "unix seconds", cover_media: "? media id", tags: "? string[]", series: "? series slug", series_no: "?", paper: "? see /api/v1/check", translations: [{ lang: "vi|en", title: "", slug: "?", excerpt: "?", body: "markdown", seo_title: "?", seo_desc: "?" }] } },
      { method: "GET", path: "/api/v1/posts/:id", scope: "public (published) / content:read" },
      { method: "PATCH", path: "/api/v1/posts/:id", scope: "content:write", body: "same as POST" },
      { method: "DELETE", path: "/api/v1/posts/:id", scope: "content:write (role must allow delete)" },
      { method: "GET", path: "/api/v1/series", scope: "public (published) / content:read (drafts too)" },
      { method: "POST", path: "/api/v1/series", scope: "content:write + role may publish", body: { slug: "? (existing slug = update)", issue: "?", title: { vi: "", en: "" }, summary: { vi: "", en: "" }, questions: { vi: "one per line", en: "" }, discipline: "see error message for list", cover_media: "?", status: "draft|published" } },
      { method: "POST", path: "/api/v1/check", scope: "content:write", body: { paper: { kind: "research|review|note|tutorial", ai: "AI use statement" }, translations: [{ lang: "vi|en", title: "", excerpt: "", body: "markdown" }] } },
      { method: "GET", path: "/api/v1/contacts?q=&stage=", scope: "crm:read" },
      { method: "POST", path: "/api/v1/contacts", scope: "crm:write", body: { name: "", email: "?", phone: "?", company: "?", source: "?", note: "?" } },
      { method: "POST", path: "/api/admin/media (multipart: file, alt)", scope: "media:write" },
      { method: "POST", path: "/api/ai/:task (draft|outline|rewrite|translate|excerpt|seo|tags|crm_summary|crm_reply|chat)", scope: "ai:use", body: { lang: "vi|en", topic: "?", text: "?", to: "?" } },
    ],
    feeds: ["/rss.xml?lang=vi|en", "/sitemap.xml", "/llms.txt"],
  });
}
