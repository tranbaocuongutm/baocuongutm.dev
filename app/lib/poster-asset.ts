/** Ảnh trong poster: khoá R2 → /media/..., đường dẫn tuyệt đối giữ nguyên (không phụ thuộc zod) */
export const assetUrl = (src: string) => (/^(https?:)?\//.test(src) ? src : `/media/${src}`);
