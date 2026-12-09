import { MEDIA_BASE } from "./media-url";
/** Ảnh trong poster: khoá R2 → /media/..., đường dẫn tuyệt đối giữ nguyên (không phụ thuộc zod) */
export const assetUrl = (src: string) => (/^(https?:)?\//.test(src) ? src : `${MEDIA_BASE}/${src}`);
