// Kiểu dữ liệu + nhãn dùng chung cho màn Email marketing và màn Chiến dịch (khớp loader app/routes/admin/newsletter.tsx)
export type SubStatus = "pending" | "active" | "unsubscribed" | "bounced" | "complained";
export type Seg = "owner" | "gamer" | "all";
export type Stats = { active: number; pending: number; unsub: number; owner: number; gamer: number; rate: number };
export type Sub = { id: string; email: string; name: string | null; status: SubStatus; segments: string; source: string | null; confirmed_at: number | null; created_at: number };
export type Camp = {
  id: string; name: string; segment: Seg; subject: string; preheader: string | null; body_md: string; post_id: string | null;
  status: string; scheduled_at: number | null; error?: string | null; sent?: number | null; bad?: number | null; created_at?: number; sent_at?: number | null;
};
export type PostOpt = { id: string; title: string; slug: string; excerpt: string | null };
export type EventRow = { id: string; type: string; detail: string | null; at: number };
export type NL = {
  tab: string; subs: Sub[]; camps: Camp[]; editing: Camp | null; posts: PostOpt[]; stats: Stats; events: EventRow[];
  ready: boolean; canWrite: boolean; myEmail: string;
};
type Tone = "ok" | "danger" | "accent" | undefined;

export const SUB_STATUS: Record<SubStatus, [string, Tone]> = {
  pending: ["Chờ xác nhận", undefined], active: ["Đang nhận", "ok"], unsubscribed: ["Đã huỷ", undefined], bounced: ["Thư hỏng", "danger"], complained: ["Báo rác", "danger"],
};
export const CAMP_STATUS: Record<string, [string, Tone]> = {
  draft: ["Nháp", undefined], scheduled: ["Đã hẹn giờ", "accent"], sending: ["Đang gửi", "accent"], sent: ["Đã gửi xong", "ok"], cancelled: ["Đã huỷ", undefined], failed: ["Gửi lỗi", "danger"],
};
export const EVENT_LABEL: Record<string, string> = {
  subscribe: "Đăng ký", confirm: "Xác nhận email", unsubscribe: "Huỷ đăng ký", resubscribe: "Đăng ký lại", preferences: "Đổi chủ đề", bounce: "Thư hỏng", erase: "Xoá dữ liệu",
};
export const SEG_LABEL: Record<string, string> = { owner: "Chủ quán", gamer: "Cộng đồng game", all: "Tất cả" };
export const segsOf = (s: string): string[] => {
  try { return (JSON.parse(s) as unknown[]).filter((x): x is string => typeof x === "string" && x in SEG_LABEL); } catch { return []; }
};
export const segTotal = (s: Stats, seg: string) => (seg === "owner" ? s.owner : seg === "gamer" ? s.gamer : s.active);

