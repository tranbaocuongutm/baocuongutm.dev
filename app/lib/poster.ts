import { z } from "zod";

// Mô hình lớp của một poster. Chữ là {vi,en}; *nhấn* → màu đỏ, ~nhỏ~ → chữ nhỏ, xuống dòng giữ nguyên.
const l10n = z.record(z.string(), z.string());
const style = z.object({
  left: z.string(), right: z.string(), top: z.string(), bottom: z.string(), width: z.string(),
  translate: z.string(), rotate: z.string(), transform: z.string(), whiteSpace: z.string(), background: z.string(),
}).partial().default({});

export const LayerSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bubble"), text: l10n, size: z.enum(["big", "mid", "sm"]).default("mid"), tail: z.enum(["bl", "br", "bc", "tl", "tr", "none"]).default("bl"), think: z.boolean().optional(), style }),
  z.object({ type: z.literal("image"), src: z.string(), alt: l10n.optional(), wobble: z.boolean().optional(), style }),
  z.object({ type: z.literal("sticker"), text: l10n, style }),
  z.object({ type: z.literal("cta"), text: l10n, style }),
  z.object({ type: z.literal("num"), light: z.boolean().optional() }),
  z.object({ type: z.literal("burst") }),
  z.object({ type: z.literal("ground"), color: z.string().optional() }),
]);
export const LayersSchema = z.array(LayerSchema).max(30);
export type Layer = z.infer<typeof LayerSchema>;

export type PosterData = { id: string; bg_color: string | null; bg_url: string | null; href: string | null; layers: Layer[] };

/** Ảnh trong poster: khoá R2 → /media/..., đường dẫn tuyệt đối giữ nguyên */
export const assetUrl = (src: string) => (/^(https?:)?\//.test(src) ? src : `/media/${src}`);
