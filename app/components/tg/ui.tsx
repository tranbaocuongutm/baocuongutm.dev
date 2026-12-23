// Bộ thành phần giao diện app quản trị Telegram — Tailwind, dùng chung token màu với web
// (màu tự theo giao diện Telegram nhờ :root.tg trong app.css). Không viết CSS riêng.
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Link } from "react-router";
import type { UseQueryResult } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Info, RefreshCw, X, XCircle, type LucideIcon } from "lucide-react";
import { actions, useAppDispatch, useAppSelector } from "~/store";
import { haptic, STATUS, useMainButton, useTg } from "./core";

export { Sheet, Select, DateTimeInput, type SelectOption } from "~/components/ui";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// ───────── Khung màn hình ─────────
/** Mỗi màn: tiêu đề + nút quay lại (tuỳ chọn) + nội dung. back=true: lùi như nút Back Telegram. */
export function Screen({ title, back, right, children, className }: { title: ReactNode; back?: boolean; right?: ReactNode; children: ReactNode; className?: string }) {
  const { back: goBack } = useTg();
  return (
    <div className={cx("animate-[tg-in_.16s_ease-out]", className)}>
      <header className="mb-3 flex min-h-11 items-center gap-1">
        {back && (
          <button type="button" onClick={() => { haptic("tap"); goBack(); }} aria-label="Quay lại"
            className="-ml-2 grid size-11 shrink-0 place-items-center rounded-full text-[var(--link)] active:bg-fill">
            <ChevronLeft size={26} />
          </button>
        )}
        <h1 className="min-w-0 flex-1 truncate text-[22px] font-bold tracking-tight">{title}</h1>
        {right && <div className="flex shrink-0 items-center gap-1.5">{right}</div>}
      </header>
      {children}
    </div>
  );
}

/** Nhóm nội dung có tiêu đề nhỏ */
export function Group({ title, right, children, className }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("mb-5", className)}>
      {(title || right) && (
        <div className="mb-1.5 flex items-end justify-between gap-2 px-1">
          {title && <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

/** Danh sách kiểu iOS: các Row xếp trong một khối bo góc */
export function List({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("overflow-hidden rounded-[14px] bg-paper divide-y divide-line", className)}>{children}</div>;
}

type RowProps = {
  title: ReactNode; sub?: ReactNode; icon?: LucideIcon; media?: ReactNode; right?: ReactNode; chevron?: boolean;
  to?: string; onClick?: () => void; danger?: boolean; className?: string; selected?: boolean;
};
/** Một dòng: bấm được (to = đường dẫn trong app, hoặc onClick) */
export function Row({ title, sub, icon: I, media, right, chevron, to, onClick, danger, className, selected }: RowProps) {
  const body = (
    <>
      {media ?? (I && <I size={20} className={cx("shrink-0", danger ? "text-danger" : "text-accent")} />)}
      <span className="min-w-0 flex-1">
        <span className={cx("block truncate text-[15px] font-medium", danger && "text-danger")}>{title}</span>
        {sub && <span className="mt-0.5 block truncate text-[13px] text-muted">{sub}</span>}
      </span>
      {right && <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-muted">{right}</span>}
      {(chevron ?? !!to) && <ChevronRight size={17} className="shrink-0 text-muted/70" />}
    </>
  );
  const cls = cx("flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors active:bg-fill", selected && "bg-accent/10", className);
  if (to) return <Link to={to} className={cls} onClick={() => haptic("tap")}>{body}</Link>;
  if (onClick) return <button type="button" className={cls} onClick={() => { haptic("tap"); onClick(); }}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

/** Ô lớn trên lưới (menu "Thêm", số liệu) */
export function Tile({ icon: I, title, sub, to, onClick, value }: { icon?: LucideIcon; title: ReactNode; sub?: ReactNode; to?: string; onClick?: () => void; value?: ReactNode }) {
  const inner = (
    <>
      {I && <I size={20} className="text-accent" />}
      {value !== undefined && <span className="text-2xl font-bold leading-none">{value}</span>}
      <b className="text-[15px] font-semibold leading-tight">{title}</b>
      {sub && <small className="text-[12px] leading-snug text-muted">{sub}</small>}
    </>
  );
  const cls = "flex min-h-[84px] flex-col items-start gap-1.5 rounded-[14px] bg-paper p-3.5 text-left active:bg-fill";
  if (to) return <Link to={to} className={cls} onClick={() => haptic("tap")}>{inner}</Link>;
  return <button type="button" className={cls} onClick={() => { haptic("tap"); onClick?.(); }}>{inner}</button>;
}
export const Grid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-2 gap-2.5">{children}</div>;

export const Card = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cx("rounded-[14px] bg-paper p-3.5", className)}>{children}</div>;

/** Ghi chú ngắn (thông tin / cảnh báo) */
export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" | "danger" }) {
  const I = tone === "info" ? Info : AlertTriangle;
  return (
    <div className={cx("mb-3 flex items-start gap-2 rounded-xl px-3 py-2.5 text-[13px] leading-snug", tone === "info" ? "bg-accent/10" : tone === "warn" ? "bg-warning/15" : "bg-danger/10 text-danger")}>
      <I size={16} className="mt-px shrink-0" /><div className="min-w-0">{children}</div>
    </div>
  );
}

/** Nhãn trạng thái bài/trang (Bản nháp, Đã đăng…) */
export function StatusBadge({ s }: { s: string }) {
  const [label, color] = STATUS[s] ?? [s, "var(--muted)"];
  return <span className="inline-flex items-center gap-1 text-[12px] font-medium" style={{ color }}><span className="size-1.5 rounded-full" style={{ background: color }} />{label}</span>;
}
export const Badge = ({ children, tone }: { children: ReactNode; tone?: "accent" | "danger" | "ok" }) => (
  <span className={cx("inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold", tone === "accent" ? "bg-accent/15 text-accent" : tone === "danger" ? "bg-danger/15 text-danger" : tone === "ok" ? "bg-success/15 text-success" : "bg-fill text-muted")}>{children}</span>
);

// ───────── Điều khiển ─────────
/** Thanh chọn ngang (tab con / bộ lọc). Cuộn ngang được khi nhiều mục. */
export function Seg<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; count?: number }[]; className?: string }) {
  return (
    <div className={cx("-mx-3.5 mb-3 flex gap-1.5 overflow-x-auto px-3.5 pb-0.5 [scrollbar-width:none]", className)} role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => { haptic("tap"); onChange(o.value); }}
          className={cx("flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-medium transition-colors", value === o.value ? "bg-accent text-[var(--accent-ink)]" : "bg-paper text-ink")}>
          {o.label}{o.count !== undefined && <span className={cx("text-[12px]", value === o.value ? "opacity-80" : "text-muted")}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Switch({ on, onChange, label, sub, disabled }: { on: boolean; onChange: (v: boolean) => void; label: ReactNode; sub?: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => { haptic("tap"); onChange(!on); }}
      className="flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2.5 text-left disabled:opacity-50">
      <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium">{label}</span>{sub && <span className="mt-0.5 block text-[13px] text-muted">{sub}</span>}</span>
      <span className={cx("switch", on && "on")}><span /></span>
    </button>
  );
}

/** Ô nhập có nhãn */
export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("mb-3 grid gap-1.5", className)}>
      <span className="px-1 text-[13px] font-semibold text-muted">{label}</span>
      {children}
      {hint && <span className="px-1 text-[12px] text-muted">{hint}</span>}
    </label>
  );
}

/** Nút: kind = primary | plain | danger. full = rộng hết dòng. */
export function Btn({ children, onClick, kind = "plain", full, disabled, loading, icon: I, type = "button", className }: {
  children: ReactNode; onClick?: () => void; kind?: "primary" | "plain" | "danger"; full?: boolean; disabled?: boolean; loading?: boolean; icon?: LucideIcon; type?: "button" | "submit"; className?: string;
}) {
  return (
    <button type={type} disabled={disabled || loading} onClick={() => { haptic("tap"); onClick?.(); }}
      className={cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold transition active:scale-[.98] disabled:opacity-50",
        kind === "primary" ? "bg-accent text-[var(--accent-ink)]" : kind === "danger" ? "bg-danger/10 text-danger" : "bg-paper text-[var(--link)]",
        full && "w-full", className)}>
      {loading ? <Spinner /> : I && <I size={17} />}{children}
    </button>
  );
}
export const Spinner = ({ className }: { className?: string }) => <span className={cx("inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent", className)} aria-hidden />;

/** Nút chính của màn: dùng nút dưới đáy của Telegram nếu có, không thì hiện nút trong trang */
export function MainAction({ text, onClick, enabled = true, loading = false, visible = true, icon }: { text: string; onClick: () => void; enabled?: boolean; loading?: boolean; visible?: boolean; icon?: LucideIcon }) {
  const native = useMainButton({ text, onClick, enabled, loading, visible });
  if (native || !visible) return null;
  return <div className="sticky bottom-[calc(var(--tabbar-h,64px)+8px)] z-10 mt-3"><Btn kind="primary" full onClick={onClick} disabled={!enabled} loading={loading} icon={icon}>{text}</Btn></div>;
}

// ───────── Trạng thái tải / lỗi / rỗng ─────────
export function Sk({ h = 16, w = "100%", r = 8, className }: { h?: number | string; w?: number | string; r?: number; className?: string }) {
  return <div className={cx("shrink-0 animate-pulse bg-fill", className)} style={{ height: h, width: w, borderRadius: r }} />;
}
/** Khung chờ dạng danh sách — đúng chiều cao Row để không nhảy khi dữ liệu về */
export function SkRows({ n = 5, media = false }: { n?: number; media?: boolean }) {
  return (
    <div className="overflow-hidden rounded-[14px] bg-paper divide-y divide-line" aria-busy="true" aria-label="Đang tải">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex min-h-[52px] items-center gap-3 px-3.5 py-2.5">
          {media && <Sk h={44} w={44} r={10} />}
          <div className="grid flex-1 gap-2"><Sk h={14} w={`${70 - (i % 3) * 12}%`} /><Sk h={11} w="40%" /></div>
        </div>
      ))}
    </div>
  );
}
export function SkForm({ n = 4 }: { n?: number }) {
  return <div className="grid gap-4" aria-busy="true">{Array.from({ length: n }, (_, i) => <div key={i} className="grid gap-1.5"><Sk h={12} w={90} /><Sk h={44} r={12} /></div>)}</div>;
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const text = error instanceof Error ? error.message : String(error ?? "Có lỗi xảy ra.");
  return (
    <div className="grid justify-items-center gap-3 px-4 py-10 text-center">
      <div className="grid size-14 place-items-center rounded-full bg-danger/10 text-danger"><AlertTriangle size={26} /></div>
      <p className="max-w-[280px] text-[14px] text-muted">{text}</p>
      {retry && <Btn icon={RefreshCw} onClick={retry}>Thử lại</Btn>}
    </div>
  );
}
export function Empty({ icon: I, text, action, onAction }: { icon: ComponentType<{ size?: number }>; text: ReactNode; action?: string; onAction?: () => void }) {
  return (
    <div className="grid justify-items-center gap-3 px-4 py-10 text-center">
      <div className="grid size-14 place-items-center rounded-full bg-fill text-muted"><I size={26} /></div>
      <p className="max-w-[280px] text-[14px] text-muted">{text}</p>
      {action && onAction && <Btn onClick={onAction}>{action}</Btn>}
    </div>
  );
}

/**
 * Hiển thị kết quả React Query: lần đầu → khung chờ; lỗi → nút Thử lại; có dữ liệu → nội dung
 * (khi làm mới ngầm vẫn giữ nội dung cũ, chỉ hiện chấm nhỏ). empty(data) = true → hiện Empty.
 */
export function QueryView<T>({ q, skeleton, empty, children }: { q: UseQueryResult<T, Error>; skeleton?: ReactNode; empty?: { when: (d: T) => boolean; icon: ComponentType<{ size?: number }>; text: ReactNode; action?: string; onAction?: () => void }; children: (d: T) => ReactNode }) {
  if (q.data === undefined) {
    if (q.isError) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
    return <>{skeleton ?? <SkRows />}</>;
  }
  if (empty && empty.when(q.data)) return <Empty icon={empty.icon} text={empty.text} action={empty.action} onAction={empty.onAction} />;
  return <div className={cx("transition-opacity", q.isPlaceholderData && "opacity-60")}>{children(q.data)}</div>;
}

// ───────── Thông báo (Redux) ─────────
const retries = new Map<number, () => void>();
let retrySeq = 0;
/** Ghi nhận hàm "Thử lại" (không lưu được trong Redux) → trả về khoá */
export const keepRetry = (fn?: () => void) => { if (!fn) return undefined; const k = ++retrySeq; retries.set(k, fn); return k; };

export function Toaster() {
  const list = useAppSelector((s) => s.toasts);
  const dispatch = useAppDispatch();
  const x0 = useRef(0);
  const close = (id: number, ref?: number) => { dispatch(actions.dismissToast(id)); if (ref) retries.delete(ref); };
  useEffect(() => {
    const t = list[0];
    if (!t) return;
    const h = setTimeout(() => close(t.id, t.ref), t.kind === "error" ? 5000 : 2800);
    return () => clearTimeout(h);
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps
  const Ico = { ok: CheckCircle2, error: XCircle, info: Info };
  return (
    <div className="pointer-events-none fixed inset-x-3 top-[calc(var(--tg-content-safe-area-inset-top,0px)+10px)] z-[80] grid gap-2" role="status" aria-live="polite">
      {list.slice(-3).map((t) => {
        const I = Ico[t.kind];
        return (
          <div key={t.id} onClick={() => close(t.id, t.ref)} onTouchStart={(e) => { x0.current = e.touches[0].clientX; }}
            onTouchEnd={(e) => { if (Math.abs(e.changedTouches[0].clientX - x0.current) > 40) close(t.id, t.ref); }}
            className="pointer-events-auto flex items-center gap-2.5 rounded-2xl bg-[rgb(32_32_34/.95)] px-3 py-2.5 text-[14px] text-white shadow-lg animate-[rise_.2s_ease-out]">
            <I size={18} className={t.kind === "error" ? "text-[#ff8a8a]" : t.kind === "ok" ? "text-[#5ee09a]" : "text-white/80"} />
            <span className="min-w-0 flex-1">{t.text}</span>
            {t.ref && retries.has(t.ref) && (
              <button type="button" className="rounded-lg bg-white/20 px-2.5 py-1 font-semibold" onClick={(e) => { e.stopPropagation(); const f = retries.get(t.ref!); close(t.id, t.ref); f?.(); }}>Thử lại</button>
            )}
            <button type="button" aria-label="Đóng" className="grid size-8 place-items-center opacity-70" onClick={(e) => { e.stopPropagation(); close(t.id, t.ref); }}><X size={14} /></button>
          </div>
        );
      })}
    </div>
  );
}

// ───────── Chữ ─────────
/** Markdown rất nhẹ cho câu trả lời AI (đậm, tiêu đề, gạch đầu dòng) */
export function Md({ text }: { text: string }) {
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((x, i) => (x.startsWith("**") && x.endsWith("**") && x.length > 4 ? <strong key={i}>{x.slice(2, -2)}</strong> : x));
  return (
    <div className="grid gap-1.5 text-[15px] leading-relaxed">
      {text.split("\n").map((ln, i) => {
        const h = /^#{1,6}\s+(.*)/.exec(ln);
        if (h) return <h4 key={i} className="mt-1 font-semibold">{inline(h[1])}</h4>;
        const li = /^\s*[-*•]\s+(.*)/.exec(ln);
        if (li) return <div key={i} className="flex gap-2"><span className="text-muted">•</span><span>{inline(li[1])}</span></div>;
        return ln.trim() ? <p key={i}>{inline(ln)}</p> : null;
      })}
    </div>
  );
}

/** Ô tìm có trễ 300ms — trả về [giá trị ô, giá trị đã trễ, setter] */
export function useSearch(initial = "") {
  const [q, setQ] = useState(initial);
  const [dq, setDq] = useState(initial);
  useEffect(() => { const h = setTimeout(() => setDq(q.trim()), 300); return () => clearTimeout(h); }, [q]);
  return [q, dq, setQ] as const;
}
export function SearchBox({ value, onChange, placeholder = "Tìm…" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input type="search" className="input mb-3 w-full rounded-xl bg-paper" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} enterKeyHint="search" />;
}
