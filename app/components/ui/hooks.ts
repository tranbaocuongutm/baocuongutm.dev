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

/** Khoá cuộn trang nền khi mở lớp phủ (sheet, popover toàn màn) */
export function useScrollLock(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const { overflow, paddingRight } = document.body.style;
    const gap = innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (gap > 0) document.body.style.paddingRight = `${gap}px`;
    return () => { document.body.style.overflow = overflow; document.body.style.paddingRight = paddingRight; };
  }, [on]);
}

/** Chỉ true sau khi đã chạy ở trình duyệt (dùng cho portal) */
export function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}

/** Bỏ dấu tiếng Việt để tìm kiếm: "Đà Nẵng" ~ "da nang" */
export const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
