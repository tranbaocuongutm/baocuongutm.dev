// App quản trị trong Telegram — khung chung: xác thực initData, React Query, Redux (thông báo),
// React Router (mỗi màn một đường dẫn, nút Back Telegram = lùi lịch sử), Tailwind (màu theo Telegram).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, RefreshCw, WifiOff, AlertTriangle } from "lucide-react";
import { actions, useAppDispatch } from "~/store";
import { backLayers, useBackLayerCount } from "~/components/ui";
import { admCall, ApiError, BASE, call, haptic, makeQueryClient, setInit, tg, Tg, type Adm, type Boot, type Say, type TgCtx } from "~/components/tg/core";
import { Btn, keepRetry, Sk, Toaster } from "~/components/tg/ui";
import { isRoot, parentOf, TABS, tabOf } from "~/components/tg/nav";

export const meta = () => [{ title: "Quản trị · baocuongutm.dev" }, { name: "robots", content: "noindex" }, { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" }];

import { PendingMutations } from "~/components/PendingMutations";

type Phase = "wait" | "ok" | "locked" | "outside";

export default function TgLayout() {
  const [qc] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={qc}>
      <PendingMutations />
      <Shell />
      <Toaster />
    </QueryClientProvider>
  );
}

function Shell() {
  const [phase, setPhase] = useState<Phase>("wait");
  const dispatch = useAppDispatch();
  const qc = useQueryClient();
  const nav = useNavigate();
  const loc = useLocation();

  // 1. Chờ script Telegram, lấy initData
  useEffect(() => {
    let tries = 0, stop = false;
    const go = () => {
      if (stop) return;
      const t = tg();
      if (!t) { if (tries++ < 60) return void setTimeout(go, 50); return setPhase("outside"); }
      t.ready(); t.expand();
      try { (t as unknown as { disableVerticalSwipes?: () => void }).disableVerticalSwipes?.(); } catch { /* bản cũ */ }
      if (!t.initData) return setPhase("outside");
      setInit(t.initData);
      setPhase("ok");
    };
    go();
    return () => { stop = true; };
  }, []);

  const say = useCallback<Say>((text, kind = "ok", retry) => {
    haptic(kind === "ok" ? "ok" : kind === "error" ? "err" : "tap");
    dispatch(actions.toast(kind, text, keepRetry(retry)));
  }, [dispatch]);
  const api = useCallback(<T,>(op: string, data: Record<string, unknown> = {}) => call<T>(op, data, () => setPhase("locked")), []);
  const adm = useCallback<Adm>((route, opts) => admCall(route, opts, () => setPhase("locked"),
    () => qc.setQueryData<Boot>(["api", "boot", null], (b) => (b ? { ...b, me: { ...b.me, webRole: null } } : b))), [qc]);

  // 2. Dữ liệu khởi động (tên, quyền, số liệu) — dùng chung qua React Query
  const boot = useQuery<Boot, Error>({ queryKey: ["api", "boot", null], queryFn: () => api<Boot>("boot"), enabled: phase === "ok", staleTime: 60_000, retry: (n, e) => !(e instanceof ApiError && (e.status === 401 || e.status === 403)) && n < 2 });

  // 3. Nút Back của Telegram: đóng bảng đang mở → lùi trang → về trang cha
  const layers = useBackLayerCount();
  const back = useCallback(() => {
    if (backLayers.pop()) return;
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) nav(-1); else nav(parentOf(loc.pathname), { replace: true });
  }, [nav, loc.pathname]);
  const backRef = useRef(back);
  useEffect(() => { backRef.current = back; });
  const showBack = phase === "ok" && (layers > 0 || !isRoot(loc.pathname));
  useEffect(() => {
    const b = tg()?.BackButton;
    if (!b || phase !== "ok") return;
    const h = () => backRef.current();
    b.onClick(h);
    return () => b.offClick(h);
  }, [phase]);
  useEffect(() => { const b = tg()?.BackButton; if (!b) return; try { if (showBack) b.show(); else b.hide(); } catch { /* bản cũ */ } }, [showBack]);

  // 4. Mất mạng
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const up = () => setOnline(navigator.onLine);
    up(); addEventListener("online", up); addEventListener("offline", up);
    return () => { removeEventListener("online", up); removeEventListener("offline", up); };
  }, []);

  const ctx = useMemo<TgCtx | null>(() => (boot.data ? { api, adm, boot: boot.data, owner: boot.data.me.role === "owner", say, back } : null), [api, adm, boot.data, say, back]);

  if (phase === "outside") return <Locked title="Mở trong Telegram" text="Đây là app quản trị, chỉ mở được từ bot baocuongutm.dev trong Telegram." />;
  if (phase === "locked") return <Locked title="Chỉ dành cho quản trị viên" text="Tài khoản Telegram này chưa được cấp quyền quản trị." />;
  if (!ctx) {
    if (boot.isError) return <Fail text={boot.error.message} retry={() => void boot.refetch()} />;
    return <BootSkeleton />;
  }

  const tab = tabOf(loc.pathname);
  return (
    <Tg.Provider value={ctx}>
      {!online && <div className="sticky top-0 z-40 flex items-center justify-center gap-1.5 bg-danger px-3 py-1.5 text-[13px] font-semibold text-white" role="alert"><WifiOff size={15} /> Mất kết nối</div>}
      <main className="min-h-dvh px-3.5 pt-[calc(var(--tg-content-safe-area-inset-top,0px)+12px)] pb-[calc(var(--tabbar-h)+var(--tg-safe-area-inset-bottom,0px)+env(safe-area-inset-bottom)+24px)] [--tabbar-h:60px]">
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-paper/95 px-1 pt-1.5 pb-[calc(6px+var(--tg-safe-area-inset-bottom,0px)+env(safe-area-inset-bottom))] backdrop-blur-xl" aria-label="Điều hướng">
        {TABS.map((t) => {
          const on = tab === t.path;
          const href = t.path ? `${BASE}/${t.path}` : BASE;
          return (
            <NavLink key={t.path} to={href} replace aria-current={on ? "page" : undefined}
              onClick={(e) => { haptic("tap"); if (on && loc.pathname === href) { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); } }}
              className={`relative flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${on ? "text-accent" : "text-muted"}`}>
              <t.icon size={21} strokeWidth={on ? 2.3 : 1.9} />
              <span>{t.label}</span>
              {t.path === "tasks" && ctx.boot.stats.late > 0 && <i className="absolute top-1 right-[calc(50%-16px)] size-2 rounded-full bg-danger" />}
            </NavLink>
          );
        })}
      </nav>
    </Tg.Provider>
  );
}

/** Khung chờ lúc mở app — đúng bố cục Tổng quan để không bị nhảy khi dữ liệu về */
function BootSkeleton() {
  return (
    <div className="min-h-dvh px-3.5 pt-[calc(var(--tg-content-safe-area-inset-top,0px)+16px)]" aria-busy="true" aria-label="Đang tải">
      <Sk h={13} w={80} /><div className="h-2" /><Sk h={26} w={170} r={10} />
      <div className="mt-4 grid grid-cols-2 gap-2.5">{[0, 1, 2, 3].map((i) => <Sk key={i} h={92} r={14} />)}</div>
      <div className="h-4" /><Sk h={190} r={14} /><div className="h-4" /><Sk h={150} r={14} />
      <div className="fixed inset-x-0 bottom-0 flex border-t border-line bg-paper px-1 pt-2 pb-[calc(8px+env(safe-area-inset-bottom))]">
        {TABS.map((t) => <span key={t.path} className="grid flex-1 justify-items-center gap-1"><Sk h={20} w={20} r={6} /><Sk h={9} w={36} /></span>)}
      </div>
    </div>
  );
}

function Locked({ title, text }: { title: string; text: string }) {
  return (
    <div className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="grid justify-items-center gap-3">
        <div className="grid size-16 place-items-center rounded-full bg-fill text-muted"><Lock size={28} /></div>
        <h1 className="text-xl font-bold">{title}</h1>
        <p className="max-w-[300px] text-[14px] text-muted">{text}</p>
      </div>
    </div>
  );
}
function Fail({ text, retry }: { text: string; retry: () => void }) {
  return (
    <div className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="grid justify-items-center gap-3">
        <div className="grid size-16 place-items-center rounded-full bg-danger/10 text-danger"><AlertTriangle size={28} /></div>
        <p className="max-w-[300px] text-[14px] text-muted">{text}</p>
        <Btn kind="primary" icon={RefreshCw} onClick={retry}>Thử lại</Btn>
      </div>
    </div>
  );
}

export function ErrorBoundary() {
  return <Fail text="Ứng dụng gặp sự cố. Tải lại để tiếp tục nhé." retry={() => window.location.reload()} />;
}
