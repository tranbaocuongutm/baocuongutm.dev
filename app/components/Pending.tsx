// Trạng thái đang tải cho MỌI nút, ở một chỗ: nhớ nút vừa bấm, khi trang gửi/tải dữ liệu thì gắn data-loading
// (vòng quay + chặn bấm lặp, xem app.css) cho tới lúc xong. Nút mới thêm sau này tự có, không cần viết gì.
import { useEffect, useRef, useState } from "react";
import { useFetchers, useNavigation } from "react-router";

let pressed: { el: HTMLElement; at: number } | null = null;
/** Gọi sau khi người dùng đồng ý ở hộp xác nhận bất đồng bộ, để nút ban đầu vẫn được tính là vừa bấm */
export const keepPressed = () => { if (pressed) pressed.at = performance.now(); };
const BTN = "button, a.btn, a.icon-btn, [role=button]";

function usePressed() {
  useEffect(() => {
    const on = (e: Event) => {
      const t = e.type === "submit" ? (e as SubmitEvent).submitter : (e.target as Element | null)?.closest?.(BTN);
      if (!(t instanceof HTMLElement)) return;
      const p = { el: t, at: performance.now() }; pressed = p;
      // confirm() chặn luồng trong lúc xử lý bấm → tính giờ lại sau khi hộp thoại đóng
      setTimeout(() => { if (pressed === p) p.at = performance.now(); });
    };
    document.addEventListener("click", on, true); document.addEventListener("submit", on, true);
    return () => { document.removeEventListener("click", on, true); document.removeEventListener("submit", on, true); };
  }, []);
}

/** busy đổi từ false → true ngay sau một lần bấm thì đánh dấu nút đó */
export function useMark(busy: boolean) {
  const el = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!busy) return;
    const p = pressed; if (!p || performance.now() - p.at > 700 || !p.el.isConnected || p.el.dataset.loading) return;
    // Thao tác rất nhanh thì không nháy vòng quay
    const h = setTimeout(() => {
      if (!p.el.isConnected || p.el.querySelector(".animate-spin")) return;
      el.current = p.el; p.el.dataset.loading = "1"; p.el.setAttribute("aria-busy", "true");
    }, 120);
    return () => { clearTimeout(h); if (el.current) { delete el.current.dataset.loading; el.current.removeAttribute("aria-busy"); el.current = null; } };
  }, [busy]);
}

/** Đặt một lần ở gốc trang: form, fetcher, chuyển trang */
export function PendingButtons({ bar = false }: { bar?: boolean }) {
  const nav = useNavigation().state !== "idle", fetching = useFetchers().some((f) => f.state !== "idle");
  usePressed(); useMark(nav || fetching);
  const [slow, setSlow] = useState(false);
  useEffect(() => { if (!nav) { setSlow(false); return; } const h = setTimeout(() => setSlow(true), 150); return () => clearTimeout(h); }, [nav]);
  return bar && slow ? <div className="nav-progress" role="progressbar" aria-label="Đang tải" /> : null;
}
