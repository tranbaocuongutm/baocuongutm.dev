/** Danh mục trạng thái dùng chung cho trang quản trị web và Mini App Telegram: nhãn tiếng Việt + tông màu. */
export type Tone = "muted" | "info" | "warn" | "ok" | "danger" | "violet";

export const STATUS: Record<string, { label: string; tone: Tone }> = {
  // Bài viết / trang / poster
  draft: { label: "Nháp", tone: "muted" },
  review: { label: "Chờ duyệt", tone: "warn" },
  scheduled: { label: "Hẹn giờ", tone: "info" },
  published: { label: "Đã đăng", tone: "ok" },
  archived: { label: "Lưu trữ", tone: "muted" },
  // Khách hàng (CRM)
  lead: { label: "Khách mới", tone: "info" },
  contacted: { label: "Đã liên hệ", tone: "warn" },
  qualified: { label: "Tiềm năng", tone: "violet" },
  customer: { label: "Khách hàng", tone: "ok" },
  churned: { label: "Đã rời", tone: "muted" },
  // Giao dịch
  new: { label: "Mới", tone: "info" },
  proposal: { label: "Báo giá", tone: "warn" },
  negotiation: { label: "Thương lượng", tone: "violet" },
  won: { label: "Thành công", tone: "ok" },
  lost: { label: "Thất bại", tone: "danger" },
  // Việc cần làm
  open: { label: "Đang mở", tone: "info" },
  late: { label: "Quá hạn", tone: "danger" },
  done: { label: "Xong", tone: "ok" },
  // Thư
  unread: { label: "Chưa đọc", tone: "info" },
  received: { label: "Đã nhận", tone: "muted" },
  sent: { label: "Đã gửi", tone: "ok" },
  failed: { label: "Gửi lỗi", tone: "danger" },
  spam: { label: "Thư rác", tone: "muted" },
};

export const statusLabel = (s: string) => STATUS[s]?.label ?? s;
export const statusTone = (s: string): Tone => STATUS[s]?.tone ?? "muted";

/** Lớp Tailwind cho từng tông (trang quản trị web) */
export const TONE_CLASS: Record<Tone, string> = {
  muted: "text-muted", info: "text-sky-600", warn: "text-warning", ok: "text-success", danger: "text-danger", violet: "text-violet-600",
};

/** Trạng thái của một việc cần làm */
export const taskState = (t: { done: number; due_at: number | null }, now = Math.floor(Date.now() / 1000)) =>
  t.done ? "done" : t.due_at && t.due_at < now ? "late" : "open";
