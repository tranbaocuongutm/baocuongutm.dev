import { useEffect, useState, useSyncExternalStore } from "react";

/** Khớp media query; trên server luôn trả `serverValue` để không lệch khi hydrate */
export function useMediaQuery(query: string, serverValue = false) {
  return useSyncExternalStore(
    (cb) => { const m = matchMedia(query); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => matchMedia(query).matches,
    () => serverValue,
  );
}

/** Điện thoại / màn hình nhỏ: rộng < 640px hoặc thiết bị cảm ứng không chuột trên màn < 900px */
export const useCompact = () => useMediaQuery("(max-width: 639px), (pointer: coarse) and (max-width: 899px)");

/**
 * Khoá cuộn trang nền khi mở lớp phủ (sheet, popover toàn màn).
 * iOS Safari bỏ qua `overflow:hidden` trên body nên ghim body bằng position:fixed tại vị trí đang cuộn,
 * đóng thì trả lại đúng chỗ. Đếm số lớp để sheet lồng nhau không mở khoá sớm.
 */
let locks = 0, saved: { y: number; css: string; html: string } | null = null;
export function useScrollLock(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const b = document.body, h = document.documentElement;
    if (locks++ === 0) {
      const y = scrollY, gap = innerWidth - h.clientWidth;
      saved = { y, css: b.style.cssText, html: h.style.overflow };
      Object.assign(b.style, { position: "fixed", top: `-${y}px`, left: "0", right: "0", width: "100%", overflow: "hidden", paddingRight: gap > 0 ? `${gap}px` : b.style.paddingRight });
      h.style.overflow = "hidden";
    }
    return () => {
      if (--locks > 0 || !saved) return;
      b.style.cssText = saved.css; h.style.overflow = saved.html;
      scrollTo(0, saved.y); saved = null;
    };
  }, [on]);
}

/** Chỉ true sau khi đã chạy ở trình duyệt (dùng cho portal) */
export function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}

/** Bỏ dấu tiếng Việt để tìm kiếm: "Đà Nẵng" ~ "da nang" */
export { fold } from "~/lib/slug";
