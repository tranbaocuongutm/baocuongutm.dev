import { useEffect, type ReactNode } from "react";
import { useActionData, useNavigation } from "react-router";
import { actions, useAppDispatch, useAppSelector } from "~/store";

export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 mb-6">
      <h1 className="text-3xl font-extrabold mr-auto">{title}</h1>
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
    <div className="fixed bottom-4 right-4 z-50 grid gap-2" aria-live="polite">
      {list.map((t) => (
        <button key={t.id} onClick={() => dispatch(actions.dismissToast(t.id))}
          className={`card px-4 py-2 font-bold text-left shadow-[3px_3px_0_var(--ink)] ${t.kind === "error" ? "!bg-red-600 text-white" : t.kind === "ok" ? "!bg-[var(--accent2)] text-white" : ""}`}>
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
  draft: "text-muted", review: "text-amber-600", scheduled: "text-sky-600", published: "text-emerald-600", archived: "text-muted",
  lead: "text-sky-600", contacted: "text-amber-600", qualified: "text-violet-600", customer: "text-emerald-600", churned: "text-muted",
  new: "text-sky-600", proposal: "text-amber-600", negotiation: "text-violet-600", won: "text-emerald-600", lost: "text-red-600",
};
export const Status = ({ s }: { s: string }) => <span className={`badge ${STATUS_COLORS[s] ?? ""}`}>{s}</span>;

export const fmtDate = (ts: number | null | undefined) =>
  ts ? new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(ts * 1000) : "—";
export const fmtVnd = (n: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(n);
