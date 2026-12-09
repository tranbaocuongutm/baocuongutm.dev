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

export function mediaKey(filename: string) {
  const d = new Date();
  const ext = (filename.match(/\.[a-z0-9]{2,5}$/i)?.[0] ?? "").toLowerCase();
  const base = filename.replace(/\.[^.]+$/, "").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "file";
  return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${base}-${crypto.randomUUID().slice(0, 8)}${ext}`;
}

export const mediaUrl = (key: string | null | undefined) => (key ? `/media/${key.split("/").map(encodeURIComponent).join("/")}` : null);
