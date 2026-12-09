// Nhãn giao diện quản trị (vi/en) — người dùng chọn trong Tài khoản.
import type { Lang } from "./i18n";
const d = {
  vi: {
    dashboard: "Tổng quan", posts: "Bài viết", posters: "Poster", media: "Thư viện media", crm: "Khách hàng (CRM)",
    themes: "Giao diện", modules: "Module", users: "Người dùng", settings: "Cài đặt", audit: "Nhật ký",
    account: "Tài khoản", logout: "Đăng xuất", viewSite: "Xem trang", save: "Lưu", saved: "Đã lưu",
    create: "Tạo mới", delete: "Xoá", cancel: "Huỷ", search: "Tìm kiếm", status: "Trạng thái", actions: "Thao tác",
    ai: "Trợ lý AI",
  },
  en: {
    dashboard: "Dashboard", posts: "Posts", posters: "Posters", media: "Media library", crm: "Customers (CRM)",
    themes: "Themes", modules: "Modules", users: "Users", settings: "Settings", audit: "Audit log",
    account: "Account", logout: "Sign out", viewSite: "View site", save: "Save", saved: "Saved",
    create: "New", delete: "Delete", cancel: "Cancel", search: "Search", status: "Status", actions: "Actions",
    ai: "AI assistant",
  },
};
export type AKey = keyof (typeof d)["vi"];
export const at = (lang: Lang | string, k: AKey) => (d as Record<string, Record<AKey, string>>)[lang]?.[k] ?? d.vi[k];
