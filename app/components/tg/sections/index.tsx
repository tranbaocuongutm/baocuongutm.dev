// Danh mục phân hệ trong tab "Thêm" của Mini App. Mỗi phân hệ là một màn hình đầy đủ, nhận prop close().
import type { ComponentType } from "react";
import { BookOpen, FileStack, History, Image as ImageIcon, LayoutTemplate, Mail, Palette, Puzzle, Settings2, SlidersHorizontal, UserCog, Users, UserRound, Contact } from "lucide-react";
import type { Perm } from "~/lib/perms";
import { PagesSection } from "./pages";
import { MediaSection } from "./media";
import { NewsletterSection } from "./marketing";
import { PostersSection } from "./posters";
import { CrmSection } from "./crm";
import { AccountSection, AuditSection, ExtensionsSection, LibrarySection, SiteSettingsSection, ThemesSection, UsersSection } from "./system";
import { SettingsView } from "./settings";

export type Section = { key: string; label: string; hint: string; icon: ComponentType<{ size?: number }>; perm: Perm | null; Comp: ComponentType<{ close: () => void }>; group: string };

const BotSettings = ({ close }: { close: () => void }) => <SettingsView close={close} />;

export const SECTIONS: Section[] = [
  { group: "Nội dung", key: "pages", label: "Trang tĩnh", hint: "Trang giới thiệu, dịch vụ…", icon: FileStack, perm: "pages.write", Comp: PagesSection },
  { group: "Nội dung", key: "media", label: "Thư viện ảnh", hint: "Tải ảnh, sửa mô tả, xoá", icon: ImageIcon, perm: "media.write", Comp: MediaSection },
  { group: "Nội dung", key: "posters", label: "Poster", hint: "Ảnh quảng cáo theo mẫu", icon: LayoutTemplate, perm: "posters.write", Comp: PostersSection },
  { group: "Nội dung", key: "library", label: "Kho nội dung", hint: "Đoạn văn, mẫu dùng lại", icon: BookOpen, perm: "posts.write", Comp: LibrarySection },
  { group: "Khách hàng", key: "crm", label: "Khách hàng (CRM)", hint: "Liên hệ, giai đoạn, ghi chú", icon: Contact, perm: "crm.read", Comp: CrmSection },
  { group: "Khách hàng", key: "newsletter", label: "Email marketing", hint: "Người đăng ký, chiến dịch", icon: Mail, perm: "crm.read", Comp: NewsletterSection },
  { group: "Hệ thống", key: "users", label: "Người dùng", hint: "Tài khoản, vai trò", icon: Users, perm: "users.manage", Comp: UsersSection },
  { group: "Hệ thống", key: "extensions", label: "Mô-đun & tiện ích", hint: "Bật tắt tính năng", icon: Puzzle, perm: "modules.write", Comp: ExtensionsSection },
  { group: "Hệ thống", key: "themes", label: "Giao diện", hint: "Chủ đề, màu sắc", icon: Palette, perm: "themes.write", Comp: ThemesSection },
  { group: "Hệ thống", key: "site", label: "Cài đặt site", hint: "Tên, SEO, liên hệ", icon: SlidersHorizontal, perm: "settings.write", Comp: SiteSettingsSection },
  { group: "Hệ thống", key: "bot", label: "Bot & AI", hint: "Việc tự động, mô hình AI", icon: Settings2, perm: null, Comp: BotSettings },
  { group: "Hệ thống", key: "audit", label: "Nhật ký", hint: "Ai đã làm gì, khi nào", icon: History, perm: "audit.read", Comp: AuditSection },
  { group: "Hệ thống", key: "account", label: "Tài khoản của tôi", hint: "Đổi mật khẩu, mã API", icon: UserRound, perm: null, Comp: AccountSection },
];
export { UserCog };
