// Bottom sheet cho điện thoại: kéo xuống để đóng, chạm nền để đóng, Esc để đóng, tôn trọng safe-area.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMounted, useScrollLock } from "./hooks";
import { useBackLayer } from "./back";

export function Sheet({ open, onClose, title, children, footer, initialFocus, tall }: {
  open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode;
  initialFocus?: React.RefObject<HTMLElement | null>;
  tall?: boolean; // giữ chiều cao cố định (vd. khi có ô tìm kiếm) để không nhảy khi lọc
}) {
  const mounted = useMounted();
  const panel = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  const [dy, setDy] = useState(0);
  useScrollLock(open);
  useBackLayer(open, onClose);
  useEffect(() => {
    if (!open) return;
    setDy(0);
    const prev = document.activeElement as HTMLElement | null;
    (initialFocus?.current ?? panel.current)?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    addEventListener("keydown", onKey, true);
    return () => { removeEventListener("keydown", onKey, true); prev?.focus?.({ preventScroll: true }); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!mounted || !open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center overscroll-contain" role="presentation">
      <div className="absolute inset-0 touch-none bg-black/40 animate-[fade_.2s_ease-out]" onClick={onClose} />
      <div ref={panel} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} tabIndex={-1}
        className={`relative flex ${tall ? "h-[75dvh]" : ""} max-h-[88dvh] w-full max-w-lg flex-col rounded-t-[22px] bg-paper text-ink shadow-2xl outline-none animate-[sheet_.28s_cubic-bezier(.2,.8,.2,1)]`}
        style={{ transform: dy ? `translateY(${dy}px)` : undefined, transition: start.current === null ? "transform .2s" : "none" }}>
        {/* tay nắm: kéo xuống để đóng */}
        <div className="shrink-0 touch-none cursor-grab px-3.5 sm:px-5 pt-2.5 pb-1"
          onPointerDown={(e) => { start.current = e.clientY; (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { if (start.current !== null) setDy(Math.max(0, e.clientY - start.current)); }}
          onPointerUp={() => { const d = dy; start.current = null; if (d > 90) onClose(); else setDy(0); }}>
          <div className="mx-auto h-1.5 w-10 rounded-full bg-ink/20" />
          {title && <div className="mt-3 text-center text-[15px] font-semibold">{title}</div>}
        </div>
        <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]">{children}</div>
        {footer && <div className="shrink-0 border-t border-line p-3">{footer}</div>}
        <div className="shrink-0" style={{ height: "env(safe-area-inset-bottom)" }} />
      </div>
    </div>,
    document.body,
  );
}
