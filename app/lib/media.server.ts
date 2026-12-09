import { seoFileName, type ImageMeta } from "./image-meta";
import { SITE } from "./seo";
// Phục vụ & tải lên tệp trên R2
export async function serveMedia(request: Request, env: Env, ctx: ExecutionContext) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
  const url = new URL(request.url);
  const key = decodeURIComponent(url.pathname.slice("/media/".length));
  if (!key || key.includes("..")) return new Response("Not found", { status: 404 });

  const cache = (caches as unknown as { default: Cache }).default;
  const hit = await cache.match(request);
  if (hit) return hit;

  const obj = await env.MEDIA.get(key, { range: request.headers, onlyIf: request.headers });
  if (!obj) return new Response("Not found", { status: 404 });
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("etag", obj.httpEtag);
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  headers.set("X-Content-Type-Options", "nosniff");
  if (!("body" in obj) || !obj.body) return new Response(null, { status: 304, headers });
  const res = new Response(obj.body, { headers, status: request.headers.has("range") ? 206 : 200 });
  if (res.status === 200 && request.method === "GET") ctx.waitUntil(cache.put(request, res.clone()));
  return res;
}

export const ALLOWED_MIME = new Set([
  "image/webp", "image/png", "image/jpeg", "image/gif", "image/svg+xml", "image/avif",
  "video/mp4", "application/pdf",
]);
export const MAX_UPLOAD = 25 * 1024 * 1024;

/** Khoá R2 thân thiện SEO: 2026/12/<mo-ta-anh>.jpg — lấy từ alt (ưu tiên) hoặc tên tệp, không chuỗi ngẫu nhiên */
export function mediaKey(filename: string, label?: string | null) {
  const d = new Date();
  const ext = ((filename.match(/\.[a-z0-9]{2,5}$/i)?.[0] ?? "").toLowerCase()).replace(".jpeg", ".jpg");
  const base = seoFileName(label || filename.replace(/\.[^.]+$/, ""));
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${base}${ext}`;
}

/** Tên tệp → tiêu đề đọc được ("anh-quan-cafe_01" → "Anh quan cafe 01") khi người dùng chưa nhập alt */
export const titleFromFile = (filename: string) => {
  const t = filename.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : "Ảnh";
};

/** Thuộc tính ghi vào ảnh: tiêu đề/alt + tác giả, bản quyền, trang tác giả */
export function imageMeta(author: string, title: string, alt?: string | null, keywords: string[] = []): ImageMeta {
  return { title, alt: alt || title, description: alt || title, creator: author, credit: `${author} — baocuongutm.dev`, keywords, url: SITE };
}

export { mediaUrl } from "./media-url";
