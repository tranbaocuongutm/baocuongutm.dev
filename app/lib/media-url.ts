// Đường dẫn ảnh/tệp (dùng được cả máy chủ lẫn trình duyệt).
// Bản chạy thật phục vụ thẳng từ R2 qua tên miền CDN; khi phát triển dùng /media/ của Worker cục bộ.
import { SITE } from "./seo";

export const MEDIA_CDN = "https://cdn.baocuongutm.dev";
export const MEDIA_BASE = import.meta.env.PROD ? MEDIA_CDN : "/media";
const enc = (key: string) => key.split("/").map(encodeURIComponent).join("/");

/** Khoá R2 → URL hiển thị */
export const mediaUrl = (key: string | null | undefined) => (key ? `${MEDIA_BASE}/${enc(key)}` : null);
/** Khoá R2 → URL tuyệt đối (sitemap, RSS, Open Graph, JSON-LD) */
export const mediaAbs = (key: string) => `${import.meta.env.PROD ? MEDIA_CDN : SITE + "/media"}/${enc(key)}`;
/** Đường dẫn trong nội dung bài ("/media/…" hoặc URL ngoài) → URL hiển thị */
export const mediaSrc = (src: string) => (src.startsWith("/media/") ? MEDIA_BASE + src.slice(6) : src);
/** Như mediaSrc nhưng luôn tuyệt đối */
export const mediaSrcAbs = (src: string) => (src.startsWith("/media/") ? mediaAbs(decodeURIComponent(src.slice(7))) : src.startsWith("http") ? src : SITE + src);
