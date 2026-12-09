// Bản đồ app quản trị Telegram: tab dưới đáy và các phân hệ trong "Thêm". Đường dẫn = /admin/tg/<path>.
import { BarChart3, BookOpen, Check, Contact, FileStack, FileText, History, Image as ImageIcon, Inbox, LayoutGrid, LayoutTemplate, Mail, Palette, Puzzle, Settings2, SlidersHorizontal, UserRound, Users, type LucideIcon } from "lucide-react";
import type { Perm } from "~/lib/perms";

export type Tab = { path: string; label: string; icon: LucideIcon };
export const TABS: Tab[] = [
  { path: "", label: "Tổng quan", icon: BarChart3 },
  { path: "posts", label: "Bài viết", icon: FileText },
  { path: "tasks", label: "Việc", icon: Check },
  { path: "inbox", label: "Hộp thư", icon: Inbox },
  { path: "more", label: "Thêm", icon: LayoutGrid },
];

export type Section = { path: string; label: string; hint: string; icon: LucideIcon; perm: Perm | null; group: "Nội dung" | "Khách hàng" | "Hệ thống" };
export const SECTIONS: Section[] = [
  { group: "Nội dung", path: "pages", label: "Trang", hint: "Giới thiệu, dịch vụ…", icon: FileStack, perm: "pages.write" },
  { group: "Nội dung", path: "media", label: "Thư viện ảnh", hint: "Tải ảnh, sửa mô tả", icon: ImageIcon, perm: "media.write" },
  { group: "Nội dung", path: "posters", label: "Poster", hint: "Ảnh quảng cáo theo mẫu", icon: LayoutTemplate, perm: "posters.write" },
  { group: "Nội dung", path: "library", label: "Kho khối", hint: "Khối dùng lại nhiều trang", icon: BookOpen, perm: "posts.write" },
  { group: "Khách hàng", path: "crm", label: "Khách hàng", hint: "Liên hệ, ghi chú, thư", icon: Contact, perm: "crm.read" },
  { group: "Khách hàng", path: "newsletter", label: "Email marketing", hint: "Người đăng ký, chiến dịch", icon: Mail, perm: "crm.read" },
  { group: "Hệ thống", path: "users", label: "Người dùng", hint: "Tài khoản, vai trò", icon: Users, perm: "users.manage" },
  { group: "Hệ thống", path: "extensions", label: "Tính năng", hint: "Bật tắt tính năng", icon: Puzzle, perm: "modules.write" },
  { group: "Hệ thống", path: "themes", label: "Giao diện", hint: "Màu sắc, kiểu chữ", icon: Palette, perm: "themes.write" },
  { group: "Hệ thống", path: "site", label: "Cài đặt website", hint: "Tên, mạng xã hội, Google", icon: SlidersHorizontal, perm: "settings.write" },
  { group: "Hệ thống", path: "bot", label: "Bot & AI", hint: "Việc tự động, mô hình AI", icon: Settings2, perm: null },
  { group: "Hệ thống", path: "audit", label: "Nhật ký", hint: "Ai đã làm gì, khi nào", icon: History, perm: "audit.read" },
  { group: "Hệ thống", path: "account", label: "Tài khoản của tôi", hint: "Mật khẩu, thiết bị", icon: UserRound, perm: null },
];

/** Tab đang sáng theo đường dẫn: mọi phân hệ trong SECTIONS thuộc tab "Thêm" */
export function tabOf(pathname: string) {
  const seg = pathname.replace(/^\/admin\/tg\/?/, "").split("/")[0] ?? "";
  if (TABS.some((t) => t.path === seg)) return seg;
  return "more";
}
/** Màn gốc (không có nút quay lại): các tab */
export const isRoot = (pathname: string) => TABS.some((t) => pathname.replace(/\/+$/, "") === ("/admin/tg" + (t.path ? `/${t.path}` : "")));
/** Trang cha để quay về khi không có lịch sử (mở thẳng từ link) */
export function parentOf(pathname: string) {
  const parts = pathname.replace(/\/+$/, "").split("/");
  const rel = parts.slice(3);
  if (rel.length > 1) return parts.slice(0, -1).join("/");
  if (rel.length === 1 && SECTIONS.some((s) => s.path === rel[0])) return "/admin/tg/more";
  return "/admin/tg";
}
