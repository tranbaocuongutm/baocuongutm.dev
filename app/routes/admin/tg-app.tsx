// Mini App quản trị mở trong Telegram (nút "Quản trị" chỉ đặt cho chat của người quản trị).
// Trang không chứa dữ liệu: mọi dữ liệu lấy qua /api/tg-app bằng initData đã ký → người lạ mở link cũng chỉ thấy màn hình khoá.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, BarChart3, Check, FileText, Inbox, Info, LayoutGrid, RefreshCw, WifiOff } from "lucide-react";
import { type Adm, admCall, ApiError, App, type AppCtx, type Boot, CSS, ErrorState, setInit, Locked, useApp, type Say, type Tab, type ToastItem, Toaster, call, haptic, tg } from "~/components/tg/kit";
import type { Route } from "./+types/tg-app";
import { PwLinkRow } from "~/components/tg/sections/system/account";
import { Css } from "~/components/tg/sections/system/shared";
import { SECTIONS } from "~/components/tg/sections";
import { can } from "~/lib/perms";
import { Home } from "~/components/tg/sections/home";
import { Posts } from "~/components/tg/sections/posts";
import { Tasks } from "~/components/tg/sections/tasks";
import { People } from "~/components/tg/sections/people";

export const meta: Route.MetaFunction = () => [{ title: "Quản trị · baocuongutm.dev" }, { name: "robots", content: "noindex, nofollow" }];

export default function TgApp() {
  const [state, setState] = useState<"loading" | "ok" | "locked" | "outside" | "fail">("loading");
  const [failMsg, setFailMsg] = useState("");
  const [boot, setBoot] = useState<Boot | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [refreshing, setRefreshing] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [online, setOnline] = useState(true);
  const booted = useRef(false);
  const tid = useRef(0);

  const api = useCallback(<T,>(op: string, data: Record<string, unknown> = {}) => call<T>(op, data, () => setState("locked")), []);
  const adm = useCallback<Adm>((route, opts) => admCall(route, opts, () => setState("locked"), () => setBoot((b) => (b ? { ...b, me: { ...b.me, webRole: null } } : b))), []);
  const [section, setSection] = useState<string | null>(null);

  const dismiss = useCallback((id: number) => setToasts((l) => l.filter((x) => x.id !== id)), []);
  const say = useCallback<Say>((text, kind = "success", retry) => {
    const id = ++tid.current;
    setToasts((l) => [...l.slice(-2), { id, text, kind, retry }]);
    haptic(kind === "success" ? "ok" : kind === "error" ? "err" : "tap");
    setTimeout(() => dismiss(id), kind === "error" ? 5000 : 3000);
  }, [dismiss]);

  const load = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try { setBoot(await api<Boot>("boot")); booted.current = true; setState("ok"); }
    catch (e) {
      const err = e as ApiError;
      if (err.status === 401 || err.status === 403) return;
      if (!booted.current) { setFailMsg(err.message); setState("fail"); }
      else if (!silent) say(err.message, "error", () => void load());
    } finally { setRefreshing(false); }
  }, [api, say]);

  const start = useCallback(() => {
    let tries = 0;
    const go = () => {
      const t = tg();
      if (!t) { if (tries++ < 40) return void setTimeout(go, 50); return setState("outside"); }
      t.ready(); t.expand(); t.disableVerticalSwipes?.();
      try { t.setHeaderColor?.("bg_color"); t.setBackgroundColor?.("bg_color"); t.setBottomBarColor?.("secondary_bg_color"); } catch { /* bản cũ */ }
      setInit(t.initData);
      if (!t.initData) return setState("outside");
      void load();
    };
    go();
  }, [load]);
  useEffect(() => { start(); }, [start]);

  useEffect(() => {
    const up = () => setOnline(navigator.onLine);
    up();
    window.addEventListener("online", up); window.addEventListener("offline", up);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", up); };
  }, []);

  const ctx = useMemo<AppCtx | null>(() => (boot ? { api, say, boot, setBoot, refresh: () => void load(true), go: (t: Tab) => { setSection(null); setTab(t); }, owner: boot.me.role === "owner", adm, open: (k: string) => { setTab("more"); setSection(k); } } : null), [api, say, boot, load, adm]);

  return (
    <div className="tga">
      <style>{CSS}</style>
      <script src="https://telegram.org/js/telegram-web-app.js" />
      {!online && <div className="offline" role="alert"><WifiOff size={15} /> Mất kết nối</div>}
      {state === "loading" && <div className="center"><div className="spin" /></div>}
      {state === "outside" && <Locked title="Mở trong Telegram" text="Trang này là app quản trị, chỉ mở được từ bot baocuongutm.dev trong Telegram." />}
      {state === "locked" && <Locked title="Chỉ dành cho quản trị viên" text="Tài khoản Telegram này chưa được cấp quyền quản trị site." />}
      {state === "fail" && <div className="center"><ErrorState text={failMsg} retry={() => { setState("loading"); start(); }} /></div>}
      {state === "ok" && ctx && (
        <App.Provider value={ctx}>
          <main className="page">
            {tab === "home" && <Home refreshing={refreshing} reload={() => void load()} />}
            {tab === "posts" && <Posts />}
            {tab === "tasks" && <Tasks />}
            {tab === "people" && <People />}
            {tab === "more" && <More section={section} setSection={setSection} />}
          </main>
          <nav className="tabs" aria-label="Điều hướng">
            {([["home", BarChart3, "Tổng quan"], ["posts", FileText, "Bài viết"], ["tasks", Check, "Việc"], ["people", Inbox, "Hộp thư"], ["more", LayoutGrid, "Thêm"]] as const).map(([k, I, l]) => (
              <button key={k} className={tab === k ? "on" : ""} aria-label={l} aria-current={tab === k} onClick={() => { haptic("tap"); setTab(k); if (k === "more") setSection(null); }}>
                <I size={20} />
                <span>{l}</span>
                {k === "tasks" && ctx.boot.stats.late > 0 && <i className="dot" />}
              </button>
            ))}
          </nav>
        </App.Provider>
      )}
      <Toaster items={toasts} dismiss={dismiss} />
    </div>
  );
}

export function ErrorBoundary() {
  return (
    <div className="tga">
      <style>{CSS}</style>
      <div className="center">
        <div className="state">
          <div className="ill bad"><AlertTriangle size={30} /></div>
          <h1 style={{ fontSize: 20, margin: 0 }}>Ứng dụng gặp sự cố</h1>
          <p>Có lỗi bất ngờ xảy ra. Tải lại trang để tiếp tục nhé.</p>
          <button className="btn" style={{ width: "auto" }} onClick={() => window.location.reload()}><RefreshCw size={16} /> Tải lại</button>
        </div>
      </div>
    </div>
  );
}

// ───────── Tab "Thêm": mọi phân hệ còn lại của trang quản trị ─────────
function More({ section, setSection }: { section: string | null; setSection: (k: string | null) => void }) {
  const { boot } = useApp();
  const role = boot.me.webRole;
  const list = SECTIONS.filter((x) => !x.perm || can(role, x.perm) || (x.key === "bot"));
  const cur = section ? SECTIONS.find((x) => x.key === section) : null;
  if (cur) { const C = cur.Comp; return <C close={() => setSection(null)} />; }
  const groups = [...new Set(list.map((x) => x.group))];
  return (
    <>
      <h1 className="title">Quản trị</h1>
      {!role && (
        <>
          <p className="note"><Info size={16} /> Tài khoản Telegram này chưa liên kết tài khoản web nên chỉ dùng được Bot &amp; AI. Đặt mật khẩu web để mở khoá toàn bộ chức năng.</p>
          {boot.me.role === "owner" && <div className="list"><Css /><PwLinkRow text="Đặt mật khẩu web qua Telegram" sub="Bot gửi link một lần vào chat riêng, hết hạn 15 phút" /></div>}
        </>
      )}
      {groups.map((g) => (
        <section key={g}>
          <h2>{g}</h2>
          <div className="grid2">
            {list.filter((x) => x.group === g && (x.perm === null || role)).map((x) => {
              const I = x.icon;
              return (
                <button key={x.key} className="tile" onClick={() => { haptic("tap"); setSection(x.key); }}>
                  <I size={20} /><b>{x.label}</b><small>{x.hint}</small>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
