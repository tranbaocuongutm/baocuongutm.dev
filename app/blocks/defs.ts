// Định nghĩa khối giao diện (module trang) — dùng chung cho server (kiểm tra chặt) và trình dựng (form nhập liệu).
import { z } from "zod";

export type FieldType =
  | "text" | "l10n" | "l10n_long" | "markdown" | "url" | "media" | "select" | "number" | "toggle" | "color" | "collection" | "list";

export type Field = {
  key: string;
  label: string;
  type: FieldType;
  help?: string;
  options?: { value: string; label: string }[];
  min?: number; max?: number;
  default?: unknown;
  required?: boolean;
  item?: Field[];          // cho list
  maxItems?: number;
};

export type BlockDef = {
  type: string;
  name: string;
  icon: string;            // tên icon trong components/admin/icons
  description: string;
  extension: string;       // "core" hoặc khoá extension cung cấp khối
  fields: Field[];
  summary?: (d: Record<string, unknown>) => string;
};

const l10nStr = (d: unknown) => (d && typeof d === "object" ? String((d as Record<string, string>).vi || (d as Record<string, string>).en || "") : "");

/** Thiết lập chung cho mọi khối */
export const COMMON_FIELDS: Field[] = [
  { key: "_width", label: "Độ rộng", type: "select", default: "normal", options: [{ value: "narrow", label: "Hẹp (720px)" }, { value: "normal", label: "Vừa (1100px)" }, { value: "full", label: "Tràn màn hình" }] },
  { key: "_bg", label: "Nền", type: "select", default: "none", options: [{ value: "none", label: "Không" }, { value: "paper", label: "Thẻ" }, { value: "subtle", label: "Nhạt" }, { value: "accent", label: "Màu nhấn" }, { value: "ink", label: "Tối" }] },
  { key: "_space", label: "Khoảng cách trên", type: "select", default: "md", options: [{ value: "none", label: "Không" }, { value: "sm", label: "Nhỏ" }, { value: "md", label: "Vừa" }, { value: "lg", label: "Lớn" }] },
  { key: "_anchor", label: "Neo (#id)", type: "text", help: "Để liên kết tới khối, ví dụ #lien-he" },
];

export const BLOCKS: BlockDef[] = [
  {
    type: "profile", name: "Hồ sơ", icon: "user", extension: "core",
    description: "Ảnh đại diện, tên, giới thiệu, nhãn và mạng xã hội (lấy từ Cài đặt).",
    fields: [
      { key: "bio", label: "Giới thiệu riêng (để trống = dùng Cài đặt)", type: "l10n_long" },
      { key: "showChips", label: "Hiện nhãn", type: "toggle", default: true },
      { key: "showSocials", label: "Hiện mạng xã hội", type: "toggle", default: true },
    ],
  },
  {
    type: "heading", name: "Tiêu đề", icon: "heading", extension: "core", description: "Tiêu đề lớn kèm dòng phụ.",
    fields: [
      { key: "text", label: "Chữ", type: "l10n", required: true },
      { key: "sub", label: "Dòng phụ", type: "l10n" },
      { key: "level", label: "Cỡ", type: "select", default: "2", options: [{ value: "1", label: "H1 — rất lớn" }, { value: "2", label: "H2 — lớn" }, { value: "3", label: "H3 — vừa" }, { value: "eyebrow", label: "Nhãn nhỏ in hoa" }] },
      { key: "align", label: "Căn", type: "select", default: "left", options: [{ value: "left", label: "Trái" }, { value: "center", label: "Giữa" }] },
      { key: "style", label: "Kiểu chữ", type: "select", default: "plain", options: [{ value: "plain", label: "Thường" }, { value: "gradient", label: "Chuyển màu" }] },
    ],
    summary: (d) => l10nStr(d.text),
  },
  {
    type: "text", name: "Văn bản", icon: "text", extension: "core", description: "Đoạn văn Markdown song ngữ.",
    fields: [{ key: "body", label: "Nội dung (Markdown)", type: "markdown", required: true }],
    summary: (d) => l10nStr(d.body).slice(0, 80),
  },
  {
    type: "image", name: "Ảnh", icon: "image", extension: "core", description: "Một ảnh từ thư viện R2, có chú thích.",
    fields: [
      { key: "media", label: "Ảnh", type: "media", required: true },
      { key: "alt", label: "Mô tả ảnh (alt)", type: "l10n" },
      { key: "caption", label: "Chú thích", type: "l10n" },
      { key: "link", label: "Liên kết khi bấm", type: "url" },
      { key: "rounded", label: "Bo góc", type: "toggle", default: true },
    ],
  },
  {
    type: "buttons", name: "Nút bấm", icon: "button", extension: "core", description: "Một hàng nút kêu gọi hành động.",
    fields: [
      { key: "align", label: "Căn", type: "select", default: "left", options: [{ value: "left", label: "Trái" }, { value: "center", label: "Giữa" }] },
      { key: "items", label: "Các nút", type: "list", maxItems: 6, item: [
        { key: "label", label: "Chữ", type: "l10n", required: true },
        { key: "url", label: "Liên kết", type: "url", required: true },
        { key: "style", label: "Kiểu", type: "select", default: "primary", options: [{ value: "primary", label: "Chính" }, { value: "secondary", label: "Phụ" }, { value: "link", label: "Chữ" }] },
      ] },
    ],
  },
  {
    type: "cards", name: "Thẻ nội dung", icon: "grid", extension: "core", description: "Lưới thẻ: dịch vụ, dự án, tính năng…",
    fields: [
      { key: "columns", label: "Số cột", type: "select", default: "3", options: [{ value: "2", label: "2" }, { value: "3", label: "3" }, { value: "4", label: "4" }] },
      { key: "items", label: "Thẻ", type: "list", maxItems: 12, item: [
        { key: "title", label: "Tiêu đề", type: "l10n", required: true },
        { key: "text", label: "Mô tả", type: "l10n_long" },
        { key: "media", label: "Ảnh", type: "media" },
        { key: "alt", label: "Mô tả ảnh", type: "l10n" },
        { key: "url", label: "Liên kết", type: "url" },
        { key: "url_en", label: "Liên kết bản tiếng Anh (để trống = dùng chung)", type: "url" },
      ] },
    ],
  },
  {
    type: "faq", name: "Hỏi đáp", icon: "help", extension: "core", description: "Danh sách câu hỏi thường gặp (có schema FAQ cho SEO).",
    fields: [{ key: "items", label: "Câu hỏi", type: "list", maxItems: 30, item: [
      { key: "q", label: "Câu hỏi", type: "l10n", required: true },
      { key: "a", label: "Trả lời (Markdown)", type: "markdown", required: true },
    ] }],
  },
  {
    type: "child_pages", name: "Danh sách trang con", icon: "tree", extension: "core", description: "Tự liệt kê các trang con của trang này.",
    fields: [{ key: "style", label: "Kiểu", type: "select", default: "cards", options: [{ value: "cards", label: "Thẻ" }, { value: "list", label: "Danh sách" }] }],
  },
  {
    type: "spacer", name: "Khoảng trống / kẻ ngang", icon: "spacer", extension: "core", description: "Tạo khoảng trống hoặc đường kẻ.",
    fields: [
      { key: "size", label: "Cao (px)", type: "number", default: 40, min: 0, max: 400 },
      { key: "line", label: "Kẻ ngang", type: "toggle", default: false },
    ],
  },
  {
    type: "illustration", name: "Minh hoạ vẽ tay", icon: "sparkle", extension: "core", description: "Hình minh hoạ phác thảo bằng rough.js, có thể kèm chữ.",
    fields: [
      { key: "preset", label: "Hình", type: "select", default: "workspace", options: [
        { value: "workspace", label: "Bàn làm việc" }, { value: "growth", label: "Tăng trưởng" }, { value: "chat", label: "Trò chuyện" },
        { value: "rocket", label: "Tên lửa" }, { value: "arrow", label: "Mũi tên" }, { value: "divider", label: "Đường lượn" },
      ] },
      { key: "size", label: "Cỡ", type: "select", default: "md", options: [{ value: "sm", label: "Nhỏ" }, { value: "md", label: "Vừa" }, { value: "lg", label: "Lớn" }] },
      { key: "side", label: "Vị trí chữ", type: "select", default: "none", options: [{ value: "none", label: "Chỉ hình" }, { value: "right", label: "Chữ bên phải" }, { value: "left", label: "Chữ bên trái" }] },
      { key: "title", label: "Tiêu đề", type: "l10n" },
      { key: "body", label: "Nội dung (Markdown)", type: "markdown" },
    ],
    summary: (d) => l10nStr(d.title) || String(d.preset ?? ""),
  },
  // ── Khối do extension cung cấp ──
  {
    type: "poster_rail", name: "Dải poster", icon: "poster", extension: "posters", description: "Bộ poster cuộn ngang.",
    fields: [
      { key: "collection", label: "Bộ poster", type: "collection", required: true },
      { key: "showTitle", label: "Hiện tiêu đề bộ", type: "toggle", default: true },
    ],
  },
  {
    type: "latest_posts", name: "Bài viết mới", icon: "posts", extension: "blog", description: "Các bài blog mới nhất.",
    fields: [
      { key: "title", label: "Tiêu đề khối", type: "l10n" },
      { key: "count", label: "Số bài", type: "number", default: 4, min: 1, max: 12 },
      { key: "layout", label: "Bố cục", type: "select", default: "grid", options: [{ value: "grid", label: "Lưới 2 cột" }, { value: "list", label: "Danh sách" }, { value: "report", label: "Báo cáo (tên, tác giả, tóm tắt)" }] },
    ],
  },
  {
    type: "field_index", name: "Chuyên ngành", icon: "tree", extension: "blog", description: "Ô tìm báo cáo và bảng chuyên ngành theo lĩnh vực.",
    fields: [
      { key: "title", label: "Tiêu đề khối", type: "l10n" },
      { key: "search", label: "Hiện ô tìm", type: "toggle", default: true },
    ],
  },
  {
    type: "contact_form", name: "Form liên hệ", icon: "mail", extension: "contact", description: "Form gửi lời nhắn, tự tạo lead trong CRM.",
    fields: [{ key: "title", label: "Tiêu đề (để trống = mặc định)", type: "l10n" }],
  },
  {
    type: "embed", name: "Nhúng video/bản đồ", icon: "play", extension: "embed", description: "YouTube, Google Maps, TikTok (chỉ nguồn tin cậy).",
    fields: [
      { key: "url", label: "Liên kết YouTube / Google Maps / TikTok", type: "url", required: true },
      { key: "ratio", label: "Tỉ lệ", type: "select", default: "16/9", options: [{ value: "16/9", label: "16:9" }, { value: "4/3", label: "4:3" }, { value: "9/16", label: "9:16 (dọc)" }, { value: "1/1", label: "1:1" }] },
      { key: "caption", label: "Chú thích", type: "l10n" },
    ],
  },
  {
    type: "gallery", name: "Thư viện ảnh", icon: "images", extension: "gallery", description: "Lưới ảnh có phóng to.",
    fields: [
      { key: "columns", label: "Số cột", type: "select", default: "3", options: [{ value: "2", label: "2" }, { value: "3", label: "3" }, { value: "4", label: "4" }] },
      { key: "items", label: "Ảnh", type: "list", maxItems: 40, item: [
        { key: "media", label: "Ảnh", type: "media", required: true },
        { key: "caption", label: "Chú thích", type: "l10n" },
      ] },
    ],
  },
];

export const BLOCK_MAP = Object.fromEntries(BLOCKS.map((b) => [b.type, b])) as Record<string, BlockDef>;

export type Block = { id: string; type: string; data: Record<string, unknown> } | { id: string; type: "library"; ref: string; data?: Record<string, unknown> };

/** Giá trị mặc định khi thêm khối mới */
export function defaultData(fields: Field[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (f.default !== undefined) out[f.key] = f.default;
    else if (f.type === "l10n" || f.type === "l10n_long" || f.type === "markdown") out[f.key] = { vi: "", en: "" };
    else if (f.type === "list") out[f.key] = [];
    else if (f.type === "toggle") out[f.key] = false;
    else out[f.key] = "";
  }
  return out;
}

// ───────── Kiểm tra chặt phía máy chủ ─────────
const L = z.object({ vi: z.string().max(20_000).default(""), en: z.string().max(20_000).default("") }).partial();
const safeUrl = z.string().max(2000).refine((u) => u === "" || /^(https?:\/\/|\/|#|mailto:|tel:)/i.test(u), "Liên kết không hợp lệ");

function fieldSchema(f: Field): z.ZodTypeAny {
  let s: z.ZodTypeAny;
  switch (f.type) {
    case "text": s = z.string().max(500); break;
    case "l10n": case "l10n_long": case "markdown": s = L; break;
    case "url": s = safeUrl; break;
    case "media": s = z.string().max(300); break;
    case "collection": s = z.string().max(60); break;
    case "color": s = z.string().regex(/^(#[0-9a-fA-F]{3,8})?$/); break;
    case "select": s = z.enum((f.options ?? []).map((o) => o.value) as [string, ...string[]]); break;
    case "number": s = z.coerce.number().min(f.min ?? -1e9).max(f.max ?? 1e9); break;
    case "toggle": s = z.boolean(); break;
    case "list": s = z.array(z.object(Object.fromEntries((f.item ?? []).map((i) => [i.key, fieldSchema(i)]))).passthrough()).max(f.maxItems ?? 50); break;
  }
  return f.default !== undefined ? s.default(f.default) : s.optional();
}

export function blockDataSchema(def: BlockDef) {
  return z.object(Object.fromEntries([...def.fields, ...COMMON_FIELDS].map((f) => [f.key, fieldSchema(f)]))).strip();
}

/** Kiểm tra cả mảng khối; chỉ chấp nhận loại thuộc lõi hoặc extension đang bật */
export function validateBlocks(input: unknown, enabledExt: Set<string>) {
  if (!Array.isArray(input)) return { ok: false as const, error: "Danh sách khối không hợp lệ" };
  if (input.length > 80) return { ok: false as const, error: "Tối đa 80 khối mỗi trang" };
  const out: Block[] = [];
  for (const [i, raw] of input.entries()) {
    const b = raw as { id?: unknown; type?: unknown; data?: unknown; ref?: unknown };
    const id = typeof b.id === "string" && /^[\w-]{4,40}$/.test(b.id) ? b.id : `b${i}${Date.now().toString(36)}`;
    if (b.type === "library") {
      if (typeof b.ref !== "string") return { ok: false as const, error: `Khối #${i + 1}: thiếu tham chiếu thư viện` };
      const common = z.object(Object.fromEntries(COMMON_FIELDS.map((f) => [f.key, fieldSchema(f)]))).strip().safeParse(b.data ?? {});
      out.push({ id, type: "library", ref: b.ref, data: common.success ? common.data : {} });
      continue;
    }
    const def = BLOCK_MAP[String(b.type)];
    if (!def) return { ok: false as const, error: `Khối #${i + 1}: loại "${String(b.type)}" không tồn tại` };
    if (def.extension !== "core" && !enabledExt.has(def.extension)) return { ok: false as const, error: `Khối "${def.name}" cần bật extension "${def.extension}"` };
    const p = blockDataSchema(def).safeParse(b.data ?? {});
    if (!p.success) {
      const iss = p.error.issues[0];
      return { ok: false as const, error: `Khối #${i + 1} (${def.name}) — ${iss.path.join(".")}: ${iss.message}` };
    }
    for (const f of def.fields) {
      if (f.required) {
        const v = (p.data as Record<string, unknown>)[f.key];
        const empty = v == null || v === "" || (typeof v === "object" && !Array.isArray(v) && !Object.values(v as object).some(Boolean));
        if (empty) return { ok: false as const, error: `Khối #${i + 1} (${def.name}): cần nhập "${f.label}"` };
      }
    }
    out.push({ id, type: def.type, data: p.data as Record<string, unknown> });
  }
  return { ok: true as const, blocks: out };
}
