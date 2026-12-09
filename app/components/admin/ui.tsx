import { STATUS, TONE_CLASS, statusLabel, statusTone } from "~/lib/status";
import { useEffect, type ReactNode } from "react";
import { useActionData, useNavigation } from "react-router";
import { actions, useAppDispatch, useAppSelector } from "~/store";

export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 mb-3 sm:gap-3 sm:mb-6">
      <h1 className="mr-auto text-[22px] font-semibold tracking-tight sm:text-[28px]">{title}</h1>
      {children}
    </div>
  );
}

export function Toasts() {
  const list = useAppSelector((s) => s.toasts);
  const dispatch = useAppDispatch();
  useEffect(() => {
    if (!list.length) return;
    const id = setTimeout(() => dispatch(actions.dismissToast(list[0].id)), 3500);
    return () => clearTimeout(id);
  }, [list, dispatch]);
  return (
    <div className="fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-50 grid gap-2 sm:inset-x-auto sm:right-4 sm:bottom-4" aria-live="polite">
      {list.map((t) => (
        <button key={t.id} onClick={() => dispatch(actions.dismissToast(t.id))}
          className={`flex items-center gap-2 rounded-2xl px-3 sm:px-4 py-3 text-left text-sm font-medium shadow-xl backdrop-blur-xl animate-rise ${t.kind === "error" ? "bg-danger text-white" : t.kind === "ok" ? "bg-ink text-bg" : "bg-paper text-ink ring-1 ring-line"}`}>
          {t.text}
        </button>
      ))}
    </div>
  );
}

/** Hiện toast khi action trả { ok, message } hoặc { error } */
export function useActionToast() {
  const a = useActionData() as { ok?: boolean; message?: string; error?: string } | undefined;
  const nav = useNavigation();
  const dispatch = useAppDispatch();
  useEffect(() => {
    if (nav.state !== "idle" || !a) return;
    if (a.error) dispatch(actions.toast("error", a.error));
    else if (a.ok) dispatch(actions.toast("ok", a.message ?? "Đã lưu"));
  }, [a, nav.state, dispatch]);
  return a;
}

export const STATUS_COLORS: Record<string, string> = Object.fromEntries(Object.keys(STATUS).map((k) => [k, TONE_CLASS[statusTone(k)]]));
/** Huy hiệu trạng thái: nhãn tiếng Việt, màu theo nhóm (xem app/lib/status.ts) */
export const Status = ({ s, label }: { s: string; label?: string }) => <span className={`badge ${TONE_CLASS[statusTone(s)]}`}>{label ?? statusLabel(s)}</span>;

/** dd/mm/yyyy hh:mm, giờ Việt Nam — xem app/lib/time.ts */
export { fmtDateTime as fmtDate } from "~/lib/time";
export const fmtVnd = (n: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(n);
