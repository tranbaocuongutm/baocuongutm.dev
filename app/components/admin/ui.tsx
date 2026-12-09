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
    <div className="fixed right-4 bottom-4 z-50 grid gap-2" aria-live="polite">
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

export const STATUS_COLORS: Record<string, string> = {
  draft: "text-muted", review: "text-warning", scheduled: "text-sky-600", published: "text-success", archived: "text-muted",
  lead: "text-sky-600", contacted: "text-warning", qualified: "text-violet-600", customer: "text-success", churned: "text-muted",
  new: "text-sky-600", proposal: "text-warning", negotiation: "text-violet-600", won: "text-success", lost: "text-danger",
};
export const Status = ({ s }: { s: string }) => <span className={`badge ${STATUS_COLORS[s] ?? ""}`}>{s}</span>;

export const fmtDate = (ts: number | null | undefined) =>
  ts ? new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(ts * 1000) : "—";
export const fmtVnd = (n: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(n);
