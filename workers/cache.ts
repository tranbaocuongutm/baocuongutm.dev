// Cache trang công khai ở edge (Cache API của Cloudflare) — chịu tải cao, tiết kiệm băng thông, luôn đúng dữ liệu.
//
//  • Khoá cache = phiên bản nội dung + chế độ sáng/tối + đường dẫn + tham số (đã bỏ utm/fbclid…).
//    Phiên bản lấy từ bảng cache_state, do trigger trong D1 tự tăng mỗi khi bài/trang/cài đặt đổi
//    → sửa là trang mới hiện ngay, không cần xoá cache, không bao giờ hiện bản cũ sau khi sửa.
//  • Bản cache "tươi" 60 giây; sau đó vẫn trả ngay (stale) và làm mới ngầm (stale-while-revalidate);
//    hết hạn hẳn sau 1 ngày. Bài hẹn giờ do cron đăng → phiên bản tăng → cache tự đổi.
//  • ETag (SHA-1 nội dung) + If-None-Match → 304 không gửi lại thân trang: trình duyệt quay lại tốn ~0 byte.
//  • Chỉ cache GET/HEAD ẩn danh, mã 200, không Set-Cookie; /admin, /api, POST… luôn đi thẳng.
//  • Gom request trùng: nhiều người cùng mở một trang chưa có cache chỉ dựng 1 lần trong mỗi isolate.

const FRESH_S = 60;
const MAX_S = 86_400;
const VERSION_TTL_MS = 1_000;
const CACHEABLE_TYPE = /^(text\/html|application\/xml|text\/xml|application\/rss\+xml|text\/plain|text\/x-script|application\/json)/;
const BYPASS = /^\/(admin|api|media|set-mode|email|__)/; // email/*: trang cá nhân theo link ký, không cache
const DROP_PARAMS = /^(utm_\w+|fbclid|gclid|gbraid|wbraid|msclkid|yclid|igshid|mc_\w+|ref|_ga|v)$/i;

let ver: { v: number; at: number } | null = null;
let verPending: Promise<number> | null = null;

async function contentVersion(env: Env): Promise<number> {
  if (ver && Date.now() - ver.at < VERSION_TTL_MS) return ver.v;
  verPending ??= env.DB.prepare("SELECT v FROM cache_state WHERE scope = 'site'").first<{ v: number }>()
    .then((r) => { ver = { v: r?.v ?? 0, at: Date.now() }; return ver.v; })
    .catch(() => ver?.v ?? 0)
    .finally(() => { verPending = null; });
  return verPending;
}

export function isCacheable(request: Request, url: URL) {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  if (BYPASS.test(url.pathname)) return false;
  if (request.headers.get("authorization")) return false;
  if (/(^|;\s*)bc_session=/.test(request.headers.get("cookie") ?? "")) return false; // người đang đăng nhập quản trị
  if (request.headers.get("cache-control")?.includes("no-cache") && request.headers.get("x-bypass-cache")) return false;
  return true;
}

function cacheKey(request: Request, url: URL, v: number, build: string) {
  const mode = request.headers.get("cookie")?.match(/bc_mode=(light|dark|system)/)?.[1] ?? "system";
  const q = [...url.searchParams].filter(([k]) => !DROP_PARAMS.test(k)).sort(([a], [b]) => a.localeCompare(b));
  const qs = q.length ? "?" + new URLSearchParams(q).toString() : "";
  return new Request(`https://page-cache.internal/${build}/v${v}/${mode}${url.pathname}${qs}`, { method: "GET" });
}

async function etagOf(buf: ArrayBuffer) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-1", buf));
  return `W/"${[...h.slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("")}"`;
}

const matches = (inm: string | null, etag: string | null) =>
  !!inm && !!etag && inm.split(",").map((s) => s.trim().replace(/^W\//, "")).includes(etag.replace(/^W\//, ""));

/** Header gửi cho trình duyệt/CDN: luôn hỏi lại (có ETag nên rẻ), không để CDN giữ HTML ngoài tầm kiểm soát */
function clientHeaders(h: Headers, state: string, age: number) {
  h.set("Cache-Control", "public, max-age=0, must-revalidate");
  h.set("X-Cache", state);
  h.set("Age", String(Math.max(0, Math.floor(age))));
  h.delete("x-cached-at");
  h.append("Vary", "Accept-Encoding");
  return h;
}

function finalize(res: Response, request: Request, state: string) {
  const at = Number(res.headers.get("x-cached-at") ?? Date.now());
  const headers = clientHeaders(new Headers(res.headers), state, (Date.now() - at) / 1000);
  if (matches(request.headers.get("if-none-match"), headers.get("etag"))) {
    for (const k of ["content-length", "content-type", "content-encoding"]) headers.delete(k);
    return new Response(null, { status: 304, headers });
  }
  return new Response(request.method === "HEAD" ? null : res.body, { status: res.status, headers });
}

type Rendered = { status: number; statusText: string; headers: Headers; body: ArrayBuffer | null; stream: ReadableStream | null; bypass: boolean };
const inflight = new Map<string, Promise<Rendered>>();

/** Dựng trang; nếu đủ điều kiện thì nạp vào bộ nhớ, gắn ETag và lưu cache. Kết quả dùng chung được cho nhiều request. */
async function renderAndStore(key: Request, render: () => Promise<Response>, ctx: ExecutionContext): Promise<Rendered> {
  const res = await render();
  const type = res.headers.get("content-type") ?? "";
  if (res.status !== 200 || res.headers.has("set-cookie") || !CACHEABLE_TYPE.test(type) || /no-store|private/.test(res.headers.get("cache-control") ?? "")) {
    const h = new Headers(res.headers); h.set("X-Cache", "BYPASS");
    return { status: res.status, statusText: res.statusText, headers: h, body: null, stream: res.body, bypass: true };
  }
  const buf = await res.arrayBuffer();
  const h = new Headers(res.headers);
  // Trang rỗng là lỗi dựng, tuyệt đối không lưu: lưu lại là mọi người (và Googlebot) nhận trang trắng
  if (buf.byteLength === 0) {
    h.set("X-Cache", "BYPASS");
    return { status: res.status, statusText: res.statusText, headers: h, body: null, stream: null, bypass: true };
  }
  h.set("ETag", await etagOf(buf));
  h.set("x-cached-at", String(Date.now()));
  h.set("Cache-Control", `public, max-age=${MAX_S}`); // tuổi thọ trong Cache API (không gửi ra trình duyệt)
  ctx.waitUntil(edge().put(key, new Response(buf, { status: 200, headers: h })));
  return { status: 200, statusText: "OK", headers: h, body: buf, stream: null, bypass: false };
}

/** Kiểu DOM che mất `caches.default` của Workers */
function edge() { return (caches as unknown as { default: Cache }).default; }

export async function cachedPage(request: Request, url: URL, env: Env, ctx: ExecutionContext, render: () => Promise<Response>): Promise<Response> {
  const v = await contentVersion(env);
  // Khoá = bản build + phiên bản nội dung: deploy code mới hay sửa bài đều làm trang được dựng lại
  const build = (env as { CF_VERSION_METADATA?: { id: string } }).CF_VERSION_METADATA?.id.slice(0, 8) ?? "dev";
  const key = cacheKey(request, url, v, build);
  const hit = await edge().match(key);
  if (hit) {
    const age = (Date.now() - Number(hit.headers.get("x-cached-at") ?? 0)) / 1000;
    if (age > FRESH_S && !inflight.has(key.url)) {
      // Trả ngay bản cũ, làm mới ngầm
      const p = renderAndStore(key, render, ctx).finally(() => inflight.delete(key.url));
      inflight.set(key.url, p);
      ctx.waitUntil(p.then(() => undefined, () => undefined));
      return finalize(hit, request, "STALE");
    }
    return finalize(hit, request, "HIT");
  }
  // Gom các request trùng đang chờ dựng cùng một trang
  let p = inflight.get(key.url);
  const leader = !p;
  if (!p) { p = renderAndStore(key, render, ctx).finally(() => inflight.delete(key.url)); inflight.set(key.url, p); }
  const r = await p;
  if (r.bypass) {
    // Không cache được (lỗi, chuyển hướng, có cookie…): người khác không dùng chung luồng này → tự dựng
    if (leader) return new Response(r.stream, { status: r.status, statusText: r.statusText, headers: r.headers });
    return render();
  }
  return finalize(new Response(r.body, { status: r.status, headers: r.headers }), request, leader ? "MISS" : "SHARED");
}
