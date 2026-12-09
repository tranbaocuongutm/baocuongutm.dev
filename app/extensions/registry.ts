import { ASR_MODELS, DEFAULT_ASR, DEFAULT_MODEL, DEFAULT_VISION, TEXT_MODELS, VISION_MODELS } from "~/lib/ai-models";
// Danh mục extension đi kèm mã nguồn. DB chỉ lưu trạng thái cài đặt (phiên bản đã cài, bật/tắt, cài đặt).
// Tăng `version` khi đổi extension; trang Extensions sẽ báo "Có bản cập nhật" và chạy migrate() khi cập nhật.
import type { Field } from "~/blocks/defs";

export const CORE_VERSION = "2.0.0";

export type ExtensionManifest = {
  key: string;
  name: string;
  version: string;           // semver
  description: string;
  author: string;
  requires?: string[];       // extension phụ thuộc
  blocks?: string[];         // khối giao diện cung cấp
  adminNav?: string;         // đường dẫn admin
  settings?: Field[];        // form cài đặt (nhập liệu, không JSON)
  locked?: boolean;          // không gỡ được
  /** Chạy khi cập nhật từ phiên bản cũ; trả về câu SQL cần chạy (nếu có) */
  migrate?: (from: string) => string[];
};

export const EXTENSIONS: ExtensionManifest[] = [
  {
    key: "blog", name: "Blog", version: "1.1.0", author: "baocuongutm", blocks: ["latest_posts"], adminNav: "/admin/posts",
    description: "Bài viết song ngữ, chuyên mục, tag, hẹn giờ đăng, RSS.",
    settings: [{ key: "perPage", label: "Số bài mỗi trang", type: "number", default: 10, min: 3, max: 50 }],
  },
  {
    key: "posters", name: "Poster truyện tranh", version: "1.1.0", author: "baocuongutm", blocks: ["poster_rail"], adminNav: "/admin/posters",
    description: "Bộ poster 4:5 cuộn ngang với bong bóng thoại song ngữ.",
  },
  {
    key: "crm", name: "CRM", version: "1.0.0", author: "baocuongutm", adminNav: "/admin/crm",
    description: "Danh bạ khách, pipeline deal, hoạt động và nhắc việc.",
  },
  {
    key: "contact", name: "Form liên hệ", version: "1.1.0", author: "baocuongutm", requires: ["crm"], blocks: ["contact_form"],
    description: "Form trên trang công khai, tự tạo lead trong CRM, chống spam.",
    settings: [{ key: "perHour", label: "Giới hạn lời nhắn / giờ / IP", type: "number", default: 5, min: 1, max: 100 }],
  },
  {
    key: "ai", name: "Trợ lý AI", version: "1.0.0", author: "baocuongutm",
    description: "Workers AI: viết nháp, dịch, SEO, tóm tắt khách, soạn tin trả lời.",
    settings: [
      { key: "model", label: "Mô hình viết & trò chuyện", type: "select", default: DEFAULT_MODEL, options: TEXT_MODELS.map((m) => ({ value: m.id, label: `${m.label} — ${m.note}` })) },
      { key: "visionModel", label: "Mô hình đọc ảnh", type: "select", default: DEFAULT_VISION, options: VISION_MODELS.map((m) => ({ value: m.id, label: `${m.label} — ${m.note}` })) },
      { key: "asrModel", label: "Mô hình nghe ghi âm", type: "select", default: DEFAULT_ASR, options: ASR_MODELS.map((m) => ({ value: m.id, label: `${m.label} — ${m.note}` })) },
      { key: "maxTokens", label: "Độ dài tối đa (token)", type: "number", default: 1800, min: 200, max: 6000 },
      { key: "perHour", label: "Lượt / giờ / người", type: "number", default: 60, min: 1, max: 1000 },
    ],
  },
  {
    key: "api", name: "API & AI agent", version: "1.0.0", author: "baocuongutm", requires: [],
    description: "REST /api/v1 với Bearer token theo phạm vi; llms.txt cho mô hình AI.",
  },
  {
    key: "email", name: "Email Worker", version: "1.0.0", author: "baocuongutm", requires: ["crm"], adminNav: "/admin/inbox",
    description: "Cloudflare Email Service: nhận thư vào CRM (Email Routing), báo lead mới, trả lời khách ngay trong CMS (Email Sending).",
    settings: [
      { key: "fromAddress", label: "Địa chỉ gửi", type: "text", default: "hello@baocuongutm.dev", help: "Thuộc tên miền đã bật Email Sending (wrangler email sending enable)" },
      { key: "fromName", label: "Tên người gửi", type: "text", default: "Trần Bảo Cường" },
      { key: "notifyTo", label: "Email nhận thông báo", type: "text", help: "Báo khi có lead/thư mới. Để trống = không báo" },
      { key: "forwardTo", label: "Chuyển tiếp thư đến", type: "text", help: "Phải là địa chỉ đã xác minh trong Email Routing" },
      { key: "inboundToCrm", label: "Thư đến tự tạo/ghép khách CRM", type: "toggle", default: true },
      { key: "notifyOnContact", label: "Báo khi có người gửi form liên hệ", type: "toggle", default: true },
      { key: "confirmToVisitor", label: "Gửi thư xác nhận cho người điền form", type: "toggle", default: false },
      { key: "autoReply", label: "Tự trả lời thư đến (1 lần/ngày/người)", type: "toggle", default: false },
    ],
  },
  {
    key: "embed", name: "Nhúng nội dung", version: "1.0.0", author: "baocuongutm", blocks: ["embed"],
    description: "Nhúng YouTube, Google Maps, TikTok vào trang (chỉ nguồn được phép).",
  },
  {
    key: "gallery", name: "Thư viện ảnh", version: "1.0.0", author: "baocuongutm", blocks: ["gallery"],
    description: "Khối lưới ảnh có phóng to cho trang.",
  },
];

export const EXT_MAP = Object.fromEntries(EXTENSIONS.map((e) => [e.key, e])) as Record<string, ExtensionManifest>;

/** So sánh semver đơn giản: -1, 0, 1 */
export function cmpVersion(a: string, b: string) {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0) ? -1 : 1;
  }
  return 0;
}
