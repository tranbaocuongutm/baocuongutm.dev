// Icon mạng xã hội bằng Lucide. Lucide 1.x không còn logo thương hiệu,
// nên mỗi mạng dùng một biểu tượng Lucide gần nghĩa (nhãn đọc màn hình đặt ở thẻ <a>).
import { CodeXml, ThumbsUp, Music2, TvMinimalPlay, AtSign, MessageCircleMore, Globe, Mail, Phone, type LucideIcon } from "lucide-react";

const MAP: Record<string, LucideIcon> = {
  github: CodeXml, facebook: ThumbsUp, tiktok: Music2, youtube: TvMinimalPlay, x: AtSign, twitter: AtSign,
  zalo: MessageCircleMore, email: Mail, phone: Phone, web: Globe,
};
export function SocialIcon({ kind }: { kind: string }) {
  const C = MAP[kind] ?? Globe;
  return <C size={20} strokeWidth={1.75} aria-hidden />;
}
