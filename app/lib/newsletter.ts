// Hằng số bản tin dùng chung cho cả máy chủ lẫn trình duyệt (không chứa logic máy chủ)
export const SEGMENTS = {
  owner: { vi: "Chủ quán", en: "Shop owners", hint: "Vận hành quán cà phê, xe cà phê, kinh doanh F&B" },
  gamer: { vi: "Cộng đồng game", en: "Game community", hint: "Làm game indie, pixel art, Godot, cập nhật cộng đồng" },
} as const;
export type Segment = keyof typeof SEGMENTS;
export const isSegment = (s: unknown): s is Segment => typeof s === "string" && s in SEGMENTS;
export const segmentsOf = (s: { segments: string }): Segment[] => {
  try { return (JSON.parse(s.segments) as unknown[]).filter(isSegment); } catch { return []; }
};
export type SubStatus = "pending" | "active" | "unsubscribed" | "bounced" | "complained";

/** Câu đồng ý hiển thị cạnh form — lưu nguyên văn vào hồ sơ người đăng ký làm bằng chứng */
export const CONSENT_TEXT = {
  vi: "Tôi đồng ý nhận email bản tin từ baocuongutm.dev theo chủ đề đã chọn. Có thể huỷ bất cứ lúc nào bằng một chạm ở cuối mỗi thư. Xem Chính sách quyền riêng tư.",
  en: "I agree to receive newsletter emails from baocuongutm.dev on the topics I chose. I can unsubscribe at any time with one click at the bottom of every email. See the Privacy Policy.",
};
