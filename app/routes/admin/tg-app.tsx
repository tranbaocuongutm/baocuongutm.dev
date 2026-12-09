// Mini App quản trị mở trong Telegram (nút "Quản trị" chỉ đặt cho chat của người quản trị).
// Trang không chứa dữ liệu: mọi dữ liệu lấy qua /api/tg-app bằng initData đã ký → người lạ mở link cũng chỉ thấy màn hình khoá.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { Route } from "./+types/tg-app";
import {
  AlertTriangle, BarChart3, Bell, Brain, Check, CheckCircle2, ChevronRight, Clock, FileText, Globe, Image as ImageIcon, Inbox, Info, Lock, Mail, MessageSquare, Mic, Phone, Plus,
  RefreshCw, Repeat, Rocket, Search, Send, Settings2, Sparkles, Square, Trash2, Undo2, Users, WifiOff, X, XCircle,
} from "lucide-react";
import { fmtDateTime } from "~/lib/time";

export const meta: Route.MetaFunction = () => [{ title: "Quản trị · baocuongutm.dev" }, { name: "robots", content: "noindex, nofollow" }];

// ───────── Telegram WebApp ─────────
type MainBtn = {
  setParams(p: { text?: string; is_active?: boolean; is_visible?: boolean }): void;
  onClick(f: () => void): void; offClick(f: () => void): void;
  showProgress(leaveActive?: boolean): void; hideProgress(): void; hide(): void;
};
type TG = {
  initData: string; colorScheme: "light" | "dark"; version: string;
  ready(): void; expand(): void; disableVerticalSwipes?(): void;
  setHeaderColor?(c: string): void; setBackgroundColor?(c: string): void; setBottomBarColor?(c: string): void;
  BackButton: { show(): void; hide(): void; onClick(f: () => void): void; offClick(f: () => void): void };
  MainButton?: MainBtn;
  HapticFeedback?: { impactOccurred(s: "light" | "medium" | "heavy" | "soft" | "rigid"): void; notificationOccurred(t: "success" | "error" | "warning"): void; selectionChanged(): void };
  showConfirm?(msg: string, cb: (ok: boolean) => void): void;
  openLink?(url: string): void;
  isVersionAtLeast?(v: string): boolean;
};
const tg = (): TG | undefined => (typeof window !== "undefined" ? (window as unknown as { Telegram?: { WebApp?: TG } }).Telegram?.WebApp : undefined);
const haptic = (k: "ok" | "err" | "tap") => {
  const h = tg()?.HapticFeedback;
  if (!h) return;
  try { if (k === "tap") h.selectionChanged(); else h.notificationOccurred(k === "ok" ? "success" : "error"); } catch { /* bản cũ */ }
};
const confirmTg = (msg: string) => new Promise<boolean>((res) => {
  const t = tg();
  if (t?.showConfirm && t.isVersionAtLeast?.("6.2")) t.showConfirm(msg, res); else res(window.confirm(msg));
});

// ───────── Kiểu dữ liệu ─────────
type Stats = { posts: Record<string, number>; leads: number; leadsWeek: number; unread: number; tasks: number; late: number; needEn: number };
type Auto = { translate: boolean; notes: boolean; digest: boolean; remind: boolean; seo: boolean };
type Charts = { days: string[]; leads: number[]; mail: number[]; posts: number[] };
type Boot = { charts: Charts; me: { name: string; role: "owner" | "editor" }; site: string; auto: Auto; lastCron: number | null; ai: boolean; stats: Stats };
type Post = { id: string; status: string; title: string; slug: string; excerpt: string | null; published_at: number | null; updated_at: number; cover: string | null; en: boolean };
type Task = { id: string; title: string; due_at: number | null; repeat: string | null; done: number };
type Lead = { id: string; name: string; email: string | null; phone: string | null; stage: string; created_at: number; msg: string | null };
type MailRow = { id: string; from_addr: string; subject: string; text: string; is_read: number; created_at: number };
type AiModel = { id: string; label: string; ctx: number; vision?: boolean; reasoning?: boolean; note: string };
type AiKey = "model" | "visionModel" | "asrModel";
type Settings = { ai: Record<AiKey, string>; models: Record<AiKey, AiModel[]>; reply: string; defaultReply: string; strangerReply: boolean };
type Tab = "home" | "posts" | "tasks" | "people" | "settings";
type Kind = "success" | "error" | "info";
type Say = (text: string, kind?: Kind, retry?: () => void) => void;
type Api = <T>(op: string, data?: Record<string, unknown>) => Promise<T>;

const STATUS: Record<string, [string, string]> = {
  draft: ["Nháp", "var(--hint)"], review: ["Chờ duyệt", "#e6a700"], scheduled: ["Hẹn giờ", "#2f80ed"], published: ["Đã đăng", "#18a957"], archived: ["Lưu trữ", "var(--hint)"],
};
const REPEAT: Record<string, string> = { daily: "hằng ngày", weekly: "hằng tuần", monthly: "hằng tháng" };
const QUICK_WHEN = ["20h hôm nay", "mai 8h", "mai 20h", "thứ 7 9h"];
const SITE_TAG = "{site}";

// ───────── Lớp gọi API ─────────
class ApiError extends Error {
  status: number;
  constructor(m: string, status = 0) { super(m); this.status = status; }
}
let INIT = "";

const netMessage = () => (typeof navigator !== "undefined" && !navigator.onLine ? "Bạn đang mất kết nối mạng. Kiểm tra lại rồi thử nhé." : "Không kết nối được máy chủ. Thử lại sau giây lát.");
const httpMessage = (status: number, fromServer: unknown) => {
  if (typeof fromServer === "string" && fromServer && fromServer !== "auth" && fromServer !== "forbidden") return fromServer;
  if (status === 429) return "Bạn thao tác hơi nhanh, đợi một chút rồi thử lại.";
  if (status >= 500) return `Máy chủ đang gặp sự cố (mã ${status}). Thử lại sau ít phút.`;
  return "Có lỗi xảy ra, thử lại nhé.";
};

async function call<T>(op: string, data: Record<string, unknown>, onAuth: () => void, ms = 30000): Promise<T> {
  const ac = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ac.abort(); }, ms);
  try {
    const r = await fetch("/api/tg-app", { method: "POST", headers: { "content-type": "application/json", "x-tg-init": INIT }, body: JSON.stringify({ op, ...data }), signal: ac.signal });
    const j = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    if (r.status === 401 || r.status === 403) { if (j?.error === "auth" || j?.error === "forbidden") onAuth(); }
    if (!r.ok) throw new ApiError(httpMessage(r.status, j?.error), r.status);
    return (j ?? {}) as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(timedOut ? "Máy chủ phản hồi quá chậm. Thử lại nhé." : netMessage());
  } finally { clearTimeout(timer); }
}

/** Đọc luồng NDJSON của newPostStream. Người dùng bấm Dừng → ném lỗi AbortError gốc. */
async function streamPost(idea: string, ext: AbortSignal, onText: (t: string) => void): Promise<{ id: string; title: string }> {
  const ac = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ac.abort(); }, 120000);
  const onExt = () => ac.abort();
  ext.addEventListener("abort", onExt);
  try {
    const r = await fetch("/api/tg-app", { method: "POST", headers: { "content-type": "application/json", "x-tg-init": INIT }, body: JSON.stringify({ op: "newPostStream", idea }), signal: ac.signal });
    if (!r.ok || !r.body) {
      const j = (await r.json().catch(() => null)) as Record<string, unknown> | null;
      throw new ApiError(httpMessage(r.status, j?.error), r.status);
    }
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buf = "", result: { id: string; title: string } | null = null;
    const handle = (line: string) => {
      if (!line.trim()) return;
      let o: { t?: string; done?: boolean; id?: string; title?: string; error?: string };
      try { o = JSON.parse(line); } catch { return; }
      if (o.error) throw new ApiError(o.error);
      if (typeof o.t === "string") onText(o.t);
      if (o.done && o.id) result = { id: o.id, title: o.title ?? "" };
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const parts = buf.split("\n");
      buf = parts.pop() ?? "";
      parts.forEach(handle);
    }
    handle(buf + dec.decode());
    if (!result) throw new ApiError("Kết nối bị ngắt giữa chừng. Thử lại nhé.");
    return result;
  } catch (e) {
    if (e instanceof ApiError || (ext.aborted && !timedOut)) throw e;
    throw new ApiError(timedOut ? "AI viết quá lâu (hơn 2 phút). Thử lại với ý tưởng ngắn hơn nhé." : netMessage());
  } finally { clearTimeout(timer); ext.removeEventListener("abort", onExt); }
}

// ───────── Hooks ─────────
function useLoad<T>(fn: () => Promise<T>) {
  const [s, set] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const seq = useRef(0);
  const run = useCallback(() => {
    const n = ++seq.current;
    set((p) => ({ ...p, error: null, loading: true }));
    fn().then(
      (data) => { if (n === seq.current) set({ data, error: null, loading: false }); },
      (e) => { if (n === seq.current) set((p) => ({ ...p, error: (e as Error).message, loading: false })); },
    );
  }, [fn]);
  useEffect(() => { run(); }, [run]);
  const patch = useCallback((f: (d: T) => T) => set((p) => (p.data ? { ...p, data: f(p.data) } : p)), []);
  return { ...s, reload: run, patch };
}

/** Xem trước một câu chỉ thời gian (debounce 250ms) */
function useWhen(text: string, api: Api) {
  const [r, setR] = useState<{ at: number | null; repeat: string | null } | null>(null);
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    if (!text.trim()) { setR(null); setChecking(false); return; }
    setChecking(true);
    let live = true;
    const h = setTimeout(() => {
      api<{ at: number | null; repeat: string | null }>("when", { text })
        .then((x) => live && setR(x)).catch(() => live && setR(null)).finally(() => live && setChecking(false));
    }, 250);
    return () => { live = false; clearTimeout(h); };
  }, [text, api]);
  const on = !!text.trim();
  return { at: on ? r?.at ?? null : null, repeat: on ? r?.repeat ?? null : null, checking };
}

/** Nút Back của Telegram đóng bảng đang mở */
function useBack(onBack: () => void) {
  const ref = useRef(onBack);
  useEffect(() => { ref.current = onBack; });
  useEffect(() => {
    const b = tg()?.BackButton;
    if (!b) return;
    const h = () => ref.current();
    b.show(); b.onClick(h);
    return () => { b.offClick(h); b.hide(); };
  }, []);
}

/** Nút chính của Telegram (BottomButton). Trả về true nếu đang dùng nút Telegram → ẩn nút trong trang. */
let mbOwner = 0, mbSeq = 0;
function useMainButton({ text, enabled = true, loading = false, onClick, visible = true }: { text: string; enabled?: boolean; loading?: boolean; onClick: () => void; visible?: boolean }): boolean {
  const t = tg();
  const mb = t?.MainButton && t.isVersionAtLeast?.("6.0") ? t.MainButton : undefined;
  const id = useRef(0);
  const cb = useRef(onClick);
  useEffect(() => { cb.current = onClick; });
  useEffect(() => {
    if (!mb) return;
    const me = (id.current ||= ++mbSeq);
    const h = () => { if (mbOwner === me) cb.current(); };
    mb.onClick(h);
    return () => {
      mb.offClick(h);
      if (mbOwner === me) { mbOwner = 0; try { mb.hideProgress(); mb.hide(); } catch { /* bản cũ */ } }
    };
  }, [mb]);
  useEffect(() => {
    if (!mb) return;
    const me = id.current;
    try {
      if (visible) {
        mbOwner = me;
        mb.setParams({ text, is_active: enabled && !loading, is_visible: true });
        if (loading) mb.showProgress(false); else mb.hideProgress();
      } else if (mbOwner === me) {
        mbOwner = 0; mb.hideProgress(); mb.hide();
      }
    } catch { /* bản cũ */ }
  }, [mb, text, enabled, loading, visible]);
  return !!mb;
}

// ───────── Context ứng dụng ─────────
type AppCtx = { api: Api; say: Say; boot: Boot; setBoot: Dispatch<SetStateAction<Boot | null>>; refresh: () => void; go: (t: Tab) => void; owner: boolean };
const App = createContext<AppCtx>(null as unknown as AppCtx);
const useApp = () => useContext(App);

type ToastItem = { id: number; text: string; kind: Kind; retry?: () => void };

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
      INIT = t.initData;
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

  const ctx = useMemo<AppCtx | null>(() => (boot ? { api, say, boot, setBoot, refresh: () => void load(true), go: setTab, owner: boot.me.role === "owner" } : null), [api, say, boot, load]);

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
            {tab === "settings" && <SettingsView />}
          </main>
          <nav className="tabs" aria-label="Điều hướng">
            {([["home", BarChart3, "Tổng quan"], ["posts", FileText, "Bài viết"], ["tasks", Check, "Việc"], ["people", Users, "Khách"], ["settings", Settings2, "Cài đặt"]] as const).map(([k, I, l]) => (
              <button key={k} className={tab === k ? "on" : ""} aria-label={l} aria-current={tab === k} onClick={() => { haptic("tap"); setTab(k); }}>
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

// ───────── Khung dùng chung ─────────
function Locked({ title, text }: { title: string; text: string }) {
  return <div className="center col"><div className="lock"><Lock size={28} /></div><h1>{title}</h1><p className="hint">{text}</p></div>;
}

function Toaster({ items, dismiss }: { items: ToastItem[]; dismiss: (id: number) => void }) {
  const x0 = useRef(0);
  const Ico = { success: CheckCircle2, error: XCircle, info: Info };
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => {
        const I = Ico[t.kind];
        return (
          <div key={t.id} className={`toast ${t.kind}`} onClick={() => dismiss(t.id)} onTouchStart={(e) => { x0.current = e.touches[0].clientX; }}
            onTouchEnd={(e) => { if (Math.abs(e.changedTouches[0].clientX - x0.current) > 40) dismiss(t.id); }}>
            <I size={18} className="ti" />
            <span className="grow">{t.text}</span>
            {t.retry && <button className="tr" onClick={(e) => { e.stopPropagation(); dismiss(t.id); t.retry?.(); }}>Thử lại</button>}
            <button className="tx" aria-label="Đóng thông báo" onClick={(e) => { e.stopPropagation(); dismiss(t.id); }}><X size={14} /></button>
          </div>
        );
      })}
    </div>
  );
}

function Sk({ h = 16, w = "100%", r = 8 }: { h?: number; w?: number | string; r?: number }) {
  return <div className="sk" style={{ height: h, width: w, borderRadius: r, flex: "none" }} />;
}
function SkRows({ n = 4, img = false }: { n?: number; img?: boolean }) {
  return (
    <div className="list" aria-busy="true" aria-label="Đang tải">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="row">
          {img && <Sk h={52} w={52} r={10} />}
          <div className="grow" style={{ gap: 8 }}><Sk h={14} w="80%" /><Sk h={11} w="45%" /></div>
        </div>
      ))}
    </div>
  );
}
function ErrorState({ text, retry }: { text: string; retry: () => void }) {
  return (
    <div className="state">
      <div className="ill bad"><AlertTriangle size={30} /></div>
      <p>{text}</p>
      <button className="ghost fit" onClick={() => { haptic("tap"); retry(); }}><RefreshCw size={16} /> Thử lại</button>
    </div>
  );
}
function Empty({ icon: I, text, action, onAction }: { icon: typeof Inbox; text: string; action?: string; onAction?: () => void }) {
  return (
    <div className="state">
      <div className="ill"><I size={30} /></div>
      <p>{text}</p>
      {action && onAction && <button className="ghost fit" onClick={onAction}>{action}</button>}
    </div>
  );
}

/** Khoá cuộn trang nền (an toàn cho iOS/WebView Telegram): ghim body tại vị trí đang cuộn */
function useLockScroll() {
  useEffect(() => {
    const b = document.body, h = document.documentElement, y = scrollY;
    const prev = [b.style.position, b.style.top, b.style.width, b.style.overflow, h.style.overflow];
    b.style.position = "fixed"; b.style.top = `-${y}px`; b.style.width = "100%"; b.style.overflow = "hidden"; h.style.overflow = "hidden";
    return () => {
      [b.style.position, b.style.top, b.style.width, b.style.overflow, h.style.overflow] = prev;
      scrollTo(0, y);
    };
  }, []);
}

function Sheet({ close, children }: { close: () => void; children: ReactNode }) {
  useBack(close);
  useLockScroll();
  return (
    <div className="sheet-bg" onClick={close}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="grab" />
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

/** Nút chính: dùng BottomButton của Telegram, không có thì hiện nút trong trang */
function Primary({ native, text, icon, disabled, loading, onClick, small }: { native: boolean; text: string; icon?: ReactNode; disabled?: boolean; loading?: boolean; onClick: () => void; small?: boolean }) {
  if (native) return null;
  return <button className={`btn ${small ? "sm" : ""}`} disabled={disabled || loading} onClick={onClick}>{loading ? <span className="spin sm" /> : icon}{text}</button>;
}

// ───────── Tổng quan ─────────
function Home({ refreshing, reload }: { refreshing: boolean; reload: () => void }) {
  const { boot, go } = useApp();
  const s = boot.stats, p = s.posts;
  const [series, setSeries] = useState<"leads" | "mail" | "posts">("leads");
  const card = (label: string, value: number, sub: string, tab: Tab, Icon: typeof FileText, warn = false) => (
    <button className="stat" onClick={() => { haptic("tap"); go(tab); }}>
      <Icon size={18} className={warn ? "warn" : "accent"} />
      <b>{value}</b><span>{label}</span><small>{sub}</small>
    </button>
  );
  return (
    <>
      <header className="head">
        <div><small className="hint">Xin chào</small><h1>{boot.me.name}</h1></div>
        <button className="icon" aria-label="Làm mới" disabled={refreshing} onClick={() => { haptic("tap"); reload(); }}><RefreshCw size={18} className={refreshing ? "rot" : ""} /></button>
      </header>
      {refreshing ? (
        <>
          <div className="grid">{[0, 1, 2, 3].map((i) => <div key={i} className="stat"><Sk h={18} w={18} r={9} /><Sk h={28} w={50} /><Sk h={13} w="70%" /><Sk h={11} w="55%" /></div>)}</div>
          <div className="card" style={{ marginTop: 12 }}><Sk h={14} w="40%" /><Sk h={110} r={12} /><Sk h={10} /></div>
        </>
      ) : (
        <>
          <div className="grid">
            {card("Bài đã đăng", p.published ?? 0, `${(p.draft ?? 0) + (p.review ?? 0)} nháp · ${p.scheduled ?? 0} hẹn giờ`, "posts", FileText)}
            {card("Việc đang mở", s.tasks, s.late ? `${s.late} quá hạn` : "không có việc trễ", "tasks", Check, s.late > 0)}
            {card("Khách", s.leads, `${s.leadsWeek} mới trong 7 ngày`, "people", Users)}
            {card("Thư chưa đọc", s.unread, "hello@baocuongutm.dev", "people", Mail, s.unread > 0)}
          </div>
          <div className="card" style={{ marginTop: 12 }}>
            <div className="chips tight">
              {([["leads", "Khách"], ["mail", "Thư"], ["posts", "Bài đăng"]] as const).map(([k, l]) => (
                <button key={k} className={series === k ? "on" : ""} onClick={() => { haptic("tap"); setSeries(k); }}>{l}</button>
              ))}
            </div>
            <BarChart days={boot.charts.days} values={boot.charts[series]} key={series} />
          </div>
          <PostRatio posts={p} />
        </>
      )}
      {s.needEn > 0 && <p className="note"><Globe size={16} /> {s.needEn} bài đang chờ AI dịch sang tiếng Anh (2 bài mỗi 5 phút).</p>}
      <h2>Làm nhanh</h2>
      <div className="list">
        <button className="row" onClick={() => go("posts")}><Sparkles size={18} className="accent" /><span className="grow">Viết bài mới từ ý tưởng</span><ChevronRight size={16} className="hint" /></button>
        <button className="row" onClick={() => go("tasks")}><Plus size={18} className="accent" /><span className="grow">Thêm việc, đặt nhắc lịch</span><ChevronRight size={16} className="hint" /></button>
        <button className="row" onClick={() => tg()?.openLink?.(`${boot.site}/admin`)}><Globe size={18} className="accent" /><span className="grow">Mở trang quản trị đầy đủ</span><ChevronRight size={16} className="hint" /></button>
      </div>
    </>
  );
}

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function BarChart({ days, values }: { days: string[]; values: number[] }) {
  const [sel, setSel] = useState(values.length - 1);
  const W = 280, H = 104, top = 14, slot = W / Math.max(values.length, 1), bw = Math.min(14, slot - 6);
  const max = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  return (
    <div>
      <div className="inrow between" style={{ marginBottom: 6 }}>
        <small className="hint">{days[sel] ? dm(days[sel]) : ""}</small>
        <b>{values[sel] ?? 0}</b>
        <small className="hint">Tổng 14 ngày: {total}</small>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Biểu đồ cột 14 ngày" className="chart">
        <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} stroke="var(--sep)" />
        {values.map((v, i) => {
          const h = v ? Math.max(3, (v / max) * (H - top)) : 2;
          const x = i * slot + (slot - bw) / 2;
          return (
            <g key={i} onClick={() => { haptic("tap"); setSel(i); }} style={{ cursor: "pointer" }}>
              <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" role="button" aria-label={`${days[i] ? dm(days[i]) : ""}: ${v}`} />
              <rect x={x} y={H - h} width={bw} height={h} rx={3} fill="var(--acc)" opacity={i === sel ? 1 : 0.4} className="bar" style={{ animationDelay: `${i * 20}ms` }} />
            </g>
          );
        })}
      </svg>
      <div className="inrow between"><small className="hint">{days[0] ? dm(days[0]) : ""}</small><small className="hint">{days.length ? dm(days[days.length - 1]) : ""}</small></div>
    </div>
  );
}

function PostRatio({ posts }: { posts: Record<string, number> }) {
  const parts = [["Đã đăng", posts.published ?? 0, "#18a957"], ["Nháp", (posts.draft ?? 0) + (posts.review ?? 0), "#9aa0a6"], ["Hẹn giờ", posts.scheduled ?? 0, "#2f80ed"]] as const;
  const total = parts.reduce((a, p) => a + p[1], 0);
  return (
    <div className="card" style={{ marginTop: 12 }}>
      <b>Tỉ lệ trạng thái bài</b>
      {total === 0 ? <small className="hint">Chưa có bài nào.</small> : (
        <div className="ratio" role="img" aria-label={parts.map((p) => `${p[0]} ${p[1]}`).join(", ")}>
          {parts.map(([l, n, c]) => n > 0 && <i key={l} style={{ width: `${(n / total) * 100}%`, background: c }} />)}
        </div>
      )}
      <div className="legend">{parts.map(([l, n, c]) => <span key={l}><i style={{ background: c }} />{l} <b>{n}</b></span>)}</div>
    </div>
  );
}

// ───────── Bài viết ─────────
function Md({ text }: { text: string }) {
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((x, i) => (x.startsWith("**") && x.endsWith("**") && x.length > 4 ? <strong key={i}>{x.slice(2, -2)}</strong> : x));
  return (
    <div className="md">
      {text.split("\n").map((ln, i) => {
        const h = /^#{1,6}\s+(.*)/.exec(ln);
        if (h) return <h4 key={i}>{inline(h[1])}</h4>;
        const li = /^\s*[-*•]\s+(.*)/.exec(ln);
        if (li) return <div key={i} className="li"><span>•</span><span>{inline(li[1])}</span></div>;
        return ln.trim() ? <p key={i}>{inline(ln)}</p> : null;
      })}
    </div>
  );
}

function Posts() {
  const { api, say, boot, refresh } = useApp();
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<Post | null>(null);
  const [idea, setIdea] = useState("");
  const [writing, setWriting] = useState(false);
  const [live, setLive] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const fn = useCallback(() => api<{ items: Post[] }>("posts", { filter }), [api, filter]);
  const list = useLoad(fn);

  useEffect(() => { if (cardRef.current) cardRef.current.scrollTop = cardRef.current.scrollHeight; }, [live]);
  useEffect(() => () => abort.current?.abort(), []);

  const canWrite = idea.trim().length >= 5;
  const writeRef = useRef<() => void>(() => undefined);
  const write = async () => {
    if (writing || !canWrite) return;
    const ac = new AbortController();
    abort.current = ac;
    setWriting(true); setLive("");
    try {
      const r = await streamPost(idea.trim(), ac.signal, setLive);
      say(`Đã viết nháp: ${r.title}`);
      setIdea("");
      if (filter === "draft") list.reload(); else setFilter("draft");
      refresh();
    } catch (e) {
      if (e instanceof ApiError) say(e.message, "error", () => writeRef.current());
      else say("Đã dừng viết bài.", "info");
    } finally { setWriting(false); setLive(null); abort.current = null; }
  };
  useEffect(() => { writeRef.current = () => void write(); });

  const native = useMainButton({ text: writing ? "AI đang viết…" : "AI viết nháp", enabled: canWrite && !writing, loading: writing, onClick: () => void write(), visible: boot.ai && !open && (canWrite || writing) });

  return (
    <>
      <h1 className="title">Bài viết</h1>
      {boot.ai && (
        <div className="card">
          <textarea rows={3} placeholder="Ý tưởng bài mới… vd: 5 sai lầm khi mở quán cà phê nhỏ" value={idea} disabled={writing} onChange={(e) => setIdea(e.target.value)} maxLength={3000} aria-label="Ý tưởng bài viết" />
          <Primary native={native} text={writing ? "AI đang viết…" : "AI viết nháp"} icon={<Sparkles size={16} />} disabled={!canWrite} loading={writing} onClick={() => void write()} />
        </div>
      )}
      {live !== null && (
        <div className="card live">
          <div className="inrow between">
            <small className="hint"><Sparkles size={13} /> AI đang viết…</small>
            <button className="ghost fit stop" aria-label="Dừng viết" onClick={() => { haptic("tap"); abort.current?.abort(); }}><Square size={13} /> Dừng</button>
          </div>
          <div className="stream" ref={cardRef}>{live ? <Md text={live} /> : <><Sk h={14} w="60%" /><Sk h={12} /><Sk h={12} w="85%" /></>}<span className="caret" /></div>
        </div>
      )}
      <div className="chips">
        {[["all", "Tất cả"], ["draft", "Nháp"], ["scheduled", "Hẹn giờ"], ["published", "Đã đăng"]].map(([k, l]) => (
          <button key={k} className={filter === k ? "on" : ""} onClick={() => { haptic("tap"); setFilter(k); }}>{l}</button>
        ))}
      </div>
      {list.loading ? <SkRows n={5} img /> : list.error ? <ErrorState text={list.error} retry={list.reload} /> : !list.data?.items.length ? (
        <Empty icon={FileText} text={filter === "all" ? "Chưa có bài nào. Gõ một ý tưởng để AI viết nháp đầu tiên nhé." : "Chưa có bài nào ở mục này."} action={filter === "all" ? undefined : "Xem tất cả"} onAction={() => setFilter("all")} />
      ) : (
        <div className="list">
          {list.data.items.map((p) => (
            <button key={p.id} className="row post" onClick={() => { haptic("tap"); setOpen(p); }}>
              {p.cover ? <img src={p.cover} alt="" loading="lazy" /> : <div className="ph"><ImageIcon size={18} /></div>}
              <div className="grow">
                <b className="clamp">{p.title}</b>
                <small><i style={{ background: STATUS[p.status]?.[1] }} />{STATUS[p.status]?.[0]}
                  {p.status === "scheduled" && p.published_at ? ` · ${fmtDateTime(p.published_at)}` : ""}{p.en ? " · EN" : ""}</small>
              </div>
              <ChevronRight size={16} className="hint" />
            </button>
          ))}
        </div>
      )}
      {open && <PostSheet post={open} close={() => setOpen(null)} done={() => { setOpen(null); list.reload(); refresh(); }} />}
    </>
  );
}

function PostSheet({ post, close, done }: { post: Post; close: () => void; done: () => void }) {
  const { api, say, boot, owner } = useApp();
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);
  const w = useWhen(when, api);
  const act = async (op: string, extra: Record<string, unknown> = {}, ok = "Xong"): Promise<void> => {
    setBusy(true);
    try { await api(op, { id: post.id, ...extra }); say(ok); done(); }
    catch (e) { say((e as Error).message, "error", () => void act(op, extra, ok)); setBusy(false); }
  };
  const canSchedule = owner && post.status !== "published";
  const schedule = () => { if (w.at && !busy) void act("schedule", { when }, "Đã hẹn giờ đăng"); };
  const native = useMainButton({ text: w.at ? `Hẹn giờ · ${fmtDateTime(w.at)}` : "Hẹn giờ", enabled: !!w.at && !busy, loading: busy, onClick: schedule, visible: canSchedule && !!when.trim() });
  const url = `${boot.site}/blog/${post.slug}`;
  return (
    <Sheet close={close}>
      {post.cover && <img className="cover" src={post.cover} alt="" />}
      <h3>{post.title}</h3>
      <p className="hint small"><i className="tag" style={{ background: STATUS[post.status]?.[1] }} /> {STATUS[post.status]?.[0]}
        {post.published_at ? ` · ${fmtDateTime(post.published_at)}` : ""}</p>
      {post.excerpt && <p className="small">{post.excerpt}</p>}
      {canSchedule && (
        <>
          <button className="btn" disabled={busy} onClick={async () => { if (await confirmTg("Đăng bài này ngay?")) void act("publish", {}, "Đã đăng bài"); }}><Rocket size={16} /> Đăng ngay</button>
          <div className="when">
            <label className="small hint"><Clock size={14} /> Hẹn giờ đăng</label>
            <div className="chips">{QUICK_WHEN.map((q) => <button key={q} className={when === q ? "on" : ""} onClick={() => { haptic("tap"); setWhen(q); }}>{q}</button>)}</div>
            <div className="inrow">
              <input value={when} onChange={(e) => setWhen(e.target.value)} placeholder="vd: mai 8h30, 15/12 9:00" aria-label="Thời điểm đăng" />
              <Primary native={native} small text="Hẹn giờ" disabled={!w.at} loading={busy} onClick={schedule} />
            </div>
            {when.trim() && <small className={w.at ? "ok" : "hint"}>{w.checking ? "Đang hiểu…" : w.at ? `→ ${fmtDateTime(w.at)}` : "Chưa hiểu thời điểm này"}</small>}
          </div>
        </>
      )}
      <div className="actions">
        {post.status === "scheduled" && <button className="ghost" disabled={busy} onClick={() => void act("draft", {}, "Đã huỷ hẹn, bài về nháp")}><Undo2 size={16} /> Huỷ hẹn</button>}
        <button className="ghost" onClick={() => tg()?.openLink?.(post.status === "published" ? url : `${boot.site}/admin/posts/${post.id}`)}>
          <Globe size={16} /> {post.status === "published" ? "Xem bài" : "Sửa trên web"}
        </button>
        {owner && post.status !== "archived" && <button className="ghost danger" disabled={busy} onClick={async () => { if (await confirmTg("Lưu trữ bài này? Bài sẽ ẩn khỏi site.")) void act("archive", {}, "Đã lưu trữ"); }}><Trash2 size={16} /> Lưu trữ</button>}
      </div>
    </Sheet>
  );
}

// ───────── Việc cần làm ─────────
function Tasks() {
  const { api, say, refresh } = useApp();
  const [text, setText] = useState("");
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Task | null>(null);
  const fn = useCallback(() => api<{ items: Task[] }>("tasks"), [api]);
  const list = useLoad(fn);
  const w = useWhen(text, api);
  const items = list.data?.items;

  const add = async (): Promise<void> => {
    const t = text.trim();
    if (!t || adding) return;
    setAdding(true);
    try { await api("addTask", { text: t }); setText(""); say("Đã thêm việc"); list.reload(); refresh(); }
    catch (e) { say((e as Error).message, "error", () => void add()); }
    finally { setAdding(false); }
  };
  const native = useMainButton({ text: "Thêm việc", enabled: !!text.trim(), loading: adding, onClick: () => void add(), visible: !open && !!text.trim() });

  const toggle = async (t: Task): Promise<void> => {
    const put = (f: (x: Task) => Task) => list.patch((d) => ({ items: d.items.map((x) => (x.id === t.id ? f(x) : x)) }));
    haptic("tap");
    put((x) => ({ ...x, done: x.done ? 0 : 1 }));
    try {
      const r = await api<{ next?: number | null }>("taskDone", { id: t.id });
      if (r.next) put((x) => ({ ...x, done: 0, due_at: r.next ?? x.due_at }));
      say(r.next ? `Xong! Lần tới ${fmtDateTime(r.next)}` : t.done ? "Đã mở lại việc" : "Xong rồi, giỏi quá!");
      refresh();
    } catch (e) {
      put(() => t);
      say((e as Error).message, "error", () => void toggle(t));
    }
  };

  const remove = async (t: Task): Promise<void> => {
    if (!(await confirmTg(`Xoá việc “${t.title.slice(0, 60)}”?`))) return;
    const before = list.data;
    list.patch((d) => ({ items: d.items.filter((x) => x.id !== t.id) }));
    try { await api("taskDelete", { id: t.id }); haptic("ok"); say("Đã xoá việc"); refresh(); }
    catch (e) { if (before) list.patch(() => before); say((e as Error).message, "error", () => void remove(t)); }
  };
  const clearDone = async (): Promise<void> => {
    if (!(await confirmTg("Xoá tất cả việc đã xong?"))) return;
    try { const r = await api<{ n: number }>("taskClearDone"); say(`Đã xoá ${r.n} việc`); list.reload(); refresh(); }
    catch (e) { say((e as Error).message, "error", () => void clearDone()); }
  };

  const now = Date.now() / 1000;
  const openItems = items?.filter((t) => !t.done) ?? [];
  const doneItems = items?.filter((t) => t.done) ?? [];

  return (
    <>
      <h1 className="title">Việc cần làm</h1>
      <div className="card">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void add()} placeholder="vd: mai 9h gọi anh Vinh · mỗi ngày 8h đọc tin" aria-label="Việc mới" />
        <div className="inrow between">
          <small className={w.at ? "ok" : "hint"}>
            {w.at ? <><Bell size={13} /> Nhắc {fmtDateTime(w.at)}{w.repeat ? ` · ${REPEAT[w.repeat] ?? ""}` : ""}</> : w.checking ? "Đang hiểu…" : "Ghi giờ trong câu để bot nhắc đúng lúc"}
          </small>
          <Primary native={native} small text="Thêm việc" icon={<Plus size={16} />} disabled={!text.trim()} loading={adding} onClick={() => void add()} />
        </div>
      </div>
      {list.loading && !items ? <SkRows n={5} /> : list.error && !items ? <ErrorState text={list.error} retry={list.reload} /> : items && (
        <>
          {!openItems.length && <Empty icon={CheckCircle2} text="Không còn việc nào. Thêm việc mới ở ô phía trên nhé." />}
          {openItems.length > 0 && (
            <div className="list">
              {openItems.map((t) => (
                <div key={t.id} className="row task">
                  <button className="check" aria-label={`Đánh dấu xong: ${t.title}`} onClick={() => void toggle(t)} />
                  <button className="grow txt" onClick={() => { haptic("tap"); setOpen(t); }}>
                    <span>{t.title}</span>
                    {t.due_at && <small className={t.due_at < now ? "late" : "hint"}>{t.repeat ? <Repeat size={12} /> : <Clock size={12} />} {fmtDateTime(t.due_at)}{t.repeat ? ` · ${REPEAT[t.repeat] ?? ""}` : ""}</small>}
                  </button>
                  <button className="del" aria-label={`Xoá việc: ${t.title}`} onClick={() => void remove(t)}><Trash2 size={17} /></button>
                </div>
              ))}
            </div>
          )}
          {doneItems.length > 0 && <>
            <div className="inrow between"><h2>Đã xong (3 ngày qua)</h2><button className="ghost fit danger" onClick={() => void clearDone()}><Trash2 size={15} /> Xoá hết</button></div>
            <div className="list dim">
              {doneItems.map((t) => <div key={t.id} className="row task"><button className="check on" aria-label={`Mở lại: ${t.title}`} onClick={() => void toggle(t)}><Check size={14} /></button><span className="grow strike">{t.title}</span><button className="del" aria-label={`Xoá việc: ${t.title}`} onClick={() => void remove(t)}><Trash2 size={17} /></button></div>)}
            </div>
          </>}
        </>
      )}
      {open && <TaskSheet task={open} close={() => setOpen(null)} done={() => { setOpen(null); list.reload(); refresh(); }} />}
    </>
  );
}

function TaskSheet({ task, close, done }: { task: Task; close: () => void; done: () => void }) {
  const { api, say } = useApp();
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);
  const w = useWhen(when, api);
  const act = async (op: string, extra: Record<string, unknown> = {}, ok = "Xong"): Promise<void> => {
    setBusy(true);
    try { await api(op, { id: task.id, ...extra }); say(ok); done(); }
    catch (e) { say((e as Error).message, "error", () => void act(op, extra, ok)); setBusy(false); }
  };
  return (
    <Sheet close={close}>
      <h3>{task.title}</h3>
      <p className="hint small">{task.due_at ? `Nhắc lúc ${fmtDateTime(task.due_at)}${task.repeat ? ` · ${REPEAT[task.repeat] ?? ""}` : ""}` : "Chưa đặt giờ nhắc"}</p>
      <label className="small hint"><Clock size={14} /> Đổi giờ nhắc</label>
      <div className="chips">{["+1h", "20h hôm nay", "mai 8h", "mỗi ngày 8h"].map((q) => (
        <button key={q} disabled={busy} onClick={() => void act("taskWhen", { when: q }, "Đã đổi giờ nhắc")}>{q}</button>
      ))}</div>
      <div className="inrow">
        <input value={when} onChange={(e) => setWhen(e.target.value)} placeholder="vd: thứ 6 14h" aria-label="Giờ nhắc mới" />
        <button className="btn sm" disabled={busy || !when.trim()} onClick={() => void act("taskWhen", { when }, "Đã đổi giờ nhắc")}>Đặt</button>
      </div>
      {when.trim() && <small className={w.at ? "ok" : "hint"}>{w.checking ? "Đang hiểu…" : w.at ? `→ ${fmtDateTime(w.at)}${w.repeat ? ` · ${REPEAT[w.repeat] ?? ""}` : ""}` : "Chưa hiểu thời điểm này"}</small>}
      <div className="actions">
        <button className="ghost" disabled={busy} onClick={() => void act("taskDone", {}, "Xong rồi!")}><Check size={16} /> Xong</button>
        <button className="ghost danger" disabled={busy} onClick={async () => { if (await confirmTg("Xoá việc này?")) void act("taskDelete", {}, "Đã xoá việc"); }}><Trash2 size={16} /> Xoá</button>
      </div>
    </Sheet>
  );
}

// ───────── Khách & thư ─────────
function People() {
  const [view, setView] = useState<"leads" | "mail">("leads");
  return (
    <>
      <h1 className="title">Khách &amp; thư</h1>
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={view === "leads"} className={view === "leads" ? "on" : ""} onClick={() => { haptic("tap"); setView("leads"); }}><Users size={16} /> Khách</button>
        <button role="tab" aria-selected={view === "mail"} className={view === "mail" ? "on" : ""} onClick={() => { haptic("tap"); setView("mail"); }}><Inbox size={16} /> Thư</button>
      </div>
      {view === "leads" ? <Leads /> : <MailList />}
    </>
  );
}

function Leads() {
  const { api } = useApp();
  const fn = useCallback(() => api<{ items: Lead[] }>("leads"), [api]);
  const l = useLoad(fn);
  if (l.loading) return <SkRows n={4} />;
  if (l.error) return <ErrorState text={l.error} retry={l.reload} />;
  if (!l.data?.items.length) return <Empty icon={Users} text="Chưa có khách nào. Khi có người để lại thông tin trên site, họ sẽ hiện ở đây." />;
  return (
    <div className="list">
      {l.data.items.map((x) => (
        <div key={x.id} className="row block">
          <div className="inrow between">
            <div className="inrow nowrap"><span className="avatar">{(x.name.trim()[0] ?? "?").toUpperCase()}</span><b>{x.name}</b></div>
            <small className="hint">{fmtDateTime(x.created_at)}</small>
          </div>
          {x.msg && <p className="small clamp3">{x.msg}</p>}
          {(x.phone || x.email) && (
            <div className="inrow">
              {x.phone && <a className="pill" href={`tel:${x.phone}`} aria-label={`Gọi ${x.name}`}><Phone size={13} /> {x.phone}</a>}
              {x.email && <a className="pill" href={`mailto:${x.email}`} aria-label={`Gửi email cho ${x.name}`}><Mail size={13} /> {x.email}</a>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function MailList() {
  const { api } = useApp();
  const fn = useCallback(() => api<{ items: MailRow[] }>("mail"), [api]);
  const l = useLoad(fn);
  if (l.loading) return <SkRows n={4} />;
  if (l.error) return <ErrorState text={l.error} retry={l.reload} />;
  if (!l.data?.items.length) return <Empty icon={Inbox} text="Hộp thư trống. Thư gửi tới hello@baocuongutm.dev sẽ hiện ở đây." />;
  return (
    <div className="list">
      {l.data.items.map((m) => (
        <div key={m.id} className="row block">
          <div className="inrow between">
            <div className="inrow nowrap">{!m.is_read && <i className="udot" aria-label="Chưa đọc" />}<b className={m.is_read ? "" : "unread"}>{m.subject || "(không tiêu đề)"}</b></div>
            <small className="hint nw">{fmtDateTime(m.created_at)}</small>
          </div>
          <small className="hint">{m.from_addr}{!m.is_read && " · Chưa đọc"}</small>
          <p className="small clamp3">{m.text}</p>
        </div>
      ))}
    </div>
  );
}

// ───────── Cài đặt ─────────
const ctxBadge = (n: number) => (n >= 1_000_000 ? "1M token" : n > 0 ? `${Math.round(n / 1000)}K` : "");
const AI_ROWS: [AiKey, string, typeof Brain][] = [["model", "Viết & trò chuyện", MessageSquare], ["visionModel", "Đọc ảnh", ImageIcon], ["asrModel", "Nghe ghi âm", Mic]];

function SettingsView() {
  const { api } = useApp();
  const fn = useCallback(() => api<Settings>("settings"), [api]);
  const s = useLoad(fn);
  return (
    <>
      <h1 className="title">Cài đặt</h1>
      <AutoSection />
      {s.loading && !s.data ? (
        <>
          <h2>Mô hình AI</h2><SkRows n={3} />
          <h2>Tin nhắn người lạ</h2><div className="card"><Sk h={44} r={12} /><Sk h={90} r={12} /><Sk h={40} r={12} /></div>
        </>
      ) : s.error && !s.data ? <ErrorState text={s.error} retry={s.reload} /> : s.data && <SettingsBody data={s.data} patch={s.patch} />}
    </>
  );
}

function AutoSection() {
  const { api, say, boot, setBoot, owner } = useApp();
  const rows: [keyof Auto, string, string][] = [
    ["translate", "Dịch sang tiếng Anh", "Bài đã đăng chưa có bản EN → AI dịch kèm SEO, 2 bài mỗi 5 phút"],
    ["notes", "Lời bình của tác giả", "AI soạn lời bình cho bài chưa có"],
    ["remind", "Nhắc việc", "Gửi tin nhắc đúng giờ, việc lặp tự chuyển lần kế tiếp"],
    ["digest", "Bản tin 8:00 sáng", "Tổng quan, việc hôm nay và bài sắp đăng"],
    ["seo", "Bài SEO 6:00 sáng", "AI tìm web, viết bài luân phiên Chủ quán / Cộng đồng game, lưu nháp và gửi bạn duyệt"],
  ];
  const flip = async (k: keyof Auto): Promise<void> => {
    if (!owner) return say("Chỉ chủ site được đổi.", "info");
    haptic("tap");
    const set = (v: boolean) => setBoot((b) => (b ? { ...b, auto: { ...b.auto, [k]: v } } : b));
    const prev = boot.auto[k];
    set(!prev);
    try { const r = await api<{ auto: Auto }>("toggleAuto", { key: k }); setBoot((b) => (b ? { ...b, auto: r.auto } : b)); }
    catch (e) { set(prev); say((e as Error).message, "error", () => void flip(k)); }
  };
  return (
    <>
      <h2>Việc tự động</h2>
      <div className="list">
        {rows.map(([k, t, d]) => (
          <button key={k} className="row" onClick={() => void flip(k)} role="switch" aria-checked={boot.auto[k]} aria-label={t} aria-disabled={!owner}>
            <div className="grow"><b>{t}</b><small className="hint">{d}</small></div>
            <span className={`sw ${boot.auto[k] ? "on" : ""}`} />
          </button>
        ))}
        <div className="row"><div className="grow"><b>Đăng bài hẹn giờ</b><small className="hint">Luôn bật · bot báo khi bài lên sóng</small></div><Send size={16} className="accent" /></div>
      </div>
      <p className="hint small pad0">Chạy mỗi 5 phút · lần gần nhất {boot.lastCron ? fmtDateTime(boot.lastCron) : "—"}</p>
      {owner && (
        <>
          <h2>Viết bài SEO ngay</h2>
          <div className="list">
            {(["owner", "gamer"] as const).map((k) => (
              <button key={k} className="row" onClick={async () => {
                haptic("tap");
                try { await api("seoNow", { campaign: k }); say(`Đã xếp hàng bài ${k === "owner" ? "Chủ quán" : "Cộng đồng game"} — vài phút nữa bot gửi bản nháp để duyệt.`, "success"); }
                catch (e) { say((e as Error).message, "error"); }
              }}>
                <div className="grow"><b>{k === "owner" ? "☕ Chủ quán" : "🎮 Cộng đồng game"}</b><small className="hint">AI tìm web, đọc nguồn, viết nháp chuẩn SEO</small></div>
                <Send size={16} className="accent" />
              </button>
            ))}
          </div>
        </>
      )}
      {!owner && <p className="note"><Info size={16} /> Bạn là biên tập viên nên chỉ xem được các cài đặt này.</p>}
    </>
  );
}

function SettingsBody({ data, patch }: { data: Settings; patch: (f: (d: Settings) => Settings) => void }) {
  const { api, say, owner } = useApp();
  const [pick, setPick] = useState<AiKey | null>(null);
  const [reply, setReply] = useState(data.reply);
  const [stranger, setStranger] = useState(data.strangerReply);
  const [saved, setSaved] = useState({ reply: data.reply, stranger: data.strangerReply });
  const [saving, setSaving] = useState(false);
  const dirty = reply !== saved.reply || stranger !== saved.stranger;

  const choose = async (key: AiKey, id: string): Promise<void> => {
    setPick(null);
    const prev = data.ai[key];
    if (id === prev) return;
    patch((d) => ({ ...d, ai: { ...d.ai, [key]: id } }));
    try { await api("setAi", { key, value: id }); say("Đã đổi mô hình AI"); }
    catch (e) { patch((d) => ({ ...d, ai: { ...d.ai, [key]: prev } })); say((e as Error).message, "error", () => void choose(key, id)); }
  };
  const save = async (): Promise<void> => {
    if (saving) return;
    setSaving(true);
    try { await api("setReply", { reply, strangerReply: stranger }); setSaved({ reply, stranger }); say("Đã lưu tin nhắn trả lời"); }
    catch (e) { say((e as Error).message, "error", () => void save()); }
    finally { setSaving(false); }
  };
  const name = (k: AiKey) => data.models[k].find((m) => m.id === data.ai[k])?.label ?? data.ai[k].split("/").pop() ?? "—";

  return (
    <>
      <h2>Mô hình AI</h2>
      <div className="list">
        {AI_ROWS.map(([k, label, I]) => (
          <button key={k} className="row" aria-label={`${label}: ${name(k)}. Bấm để đổi`} onClick={() => { haptic("tap"); if (owner) setPick(k); else say("Chỉ chủ site được đổi mô hình.", "info"); }}>
            <I size={18} className="accent" />
            <div className="grow"><b>{label}</b><small className="hint">{name(k)}</small></div>
            <ChevronRight size={16} className="hint" />
          </button>
        ))}
      </div>
      <h2>Tin nhắn người lạ</h2>
      <div className="card">
        <button className="inrow between swrow" role="switch" aria-checked={stranger} aria-label="Trả lời người lạ" aria-disabled={!owner} onClick={() => { if (!owner) return say("Chỉ chủ site được đổi.", "info"); haptic("tap"); setStranger(!stranger); }}>
          <div><b>Trả lời người lạ</b><small className="hint" style={{ display: "block" }}>Bot tự đáp khi người lạ nhắn tin</small></div>
          <span className={`sw ${stranger ? "on" : ""}`} />
        </button>
        <textarea rows={4} value={reply} disabled={!owner || !stranger} maxLength={1000} onChange={(e) => setReply(e.target.value)} placeholder={data.defaultReply} aria-label="Tin trả lời người lạ" />
        <small className="hint">Dùng {SITE_TAG} để tự thay bằng địa chỉ web. Để trống sẽ dùng tin mặc định.</small>
        {owner ? <button className="btn" disabled={!dirty || saving} onClick={() => void save()}>{saving ? <span className="spin sm" /> : <Check size={16} />} Lưu</button>
          : <small className="hint"><Info size={13} /> Chỉ chủ site được sửa phần này.</small>}
      </div>
      {pick && <ModelSheet title={AI_ROWS.find((r) => r[0] === pick)?.[1] ?? ""} models={data.models[pick]} value={data.ai[pick]} close={() => setPick(null)} choose={(id) => void choose(pick, id)} />}
    </>
  );
}

function ModelSheet({ title, models, value, close, choose }: { title: string; models: AiModel[]; value: string; close: () => void; choose: (id: string) => void }) {
  const [q, setQ] = useState("");
  const shown = models.filter((m) => `${m.label} ${m.note}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Sheet close={close}>
      <h3>{title}</h3>
      {models.length > 5 && <div className="search"><Search size={16} className="hint" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mô hình…" aria-label="Tìm mô hình" /></div>}
      <div className="list" role="radiogroup" aria-label={title}>
        {shown.map((m) => (
          <button key={m.id} className="row" role="radio" aria-checked={m.id === value} onClick={() => { haptic("tap"); choose(m.id); }}>
            <span className={`radio ${m.id === value ? "on" : ""}`} />
            <div className="grow">
              <b>{m.label}</b>
              <small className="hint">{m.note}</small>
              <span className="badges">
                {ctxBadge(m.ctx) && <em>{ctxBadge(m.ctx)}</em>}
                {m.vision && <em><ImageIcon size={11} /> Ảnh</em>}
                {m.reasoning && <em><Brain size={11} /> Suy luận</em>}
              </span>
            </div>
          </button>
        ))}
        {!shown.length && <p className="hint pad">Không có mô hình phù hợp.</p>}
      </div>
    </Sheet>
  );
}

// ───────── Màn hình lỗi của route ─────────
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

const CSS = `
.tga{--bg:var(--tg-theme-bg-color,#fff);--bg2:var(--tg-theme-secondary-bg-color,#f2f2f7);--sec:var(--tg-theme-section-bg-color,var(--bg));--tx:var(--tg-theme-text-color,#111);--hint:var(--tg-theme-hint-color,#8a8a8e);--acc:var(--tg-theme-button-color,#ff6a3d);--acctx:var(--tg-theme-button-text-color,#fff);--link:var(--tg-theme-link-color,#ff6a3d);--sep:var(--tg-theme-section-separator-color,rgba(127,127,127,.18));--red:var(--tg-theme-destructive-text-color,#e5484d);
  position:fixed;inset:0;background:var(--bg2);color:var(--tx);font:15px/1.4 -apple-system,system-ui,"Segoe UI",Roboto,sans-serif;-webkit-tap-highlight-color:transparent;overflow:hidden;display:flex;flex-direction:column}
.tga *{box-sizing:border-box}:where(.tga) button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-align:left}
:where(.tga) input,:where(.tga) textarea{font:inherit;color:var(--tx);background:var(--bg2);border:1px solid var(--sep);border-radius:12px;padding:10px 12px;width:100%;outline:none;resize:none}
.tga input:focus,.tga textarea:focus{border-color:var(--acc)}.tga textarea:disabled,.tga input:disabled{opacity:.6}
.tga button:disabled{cursor:default}
.tga :focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.offline{display:flex;align-items:center;justify-content:center;gap:6px;background:var(--red);color:#fff;font-size:13px;font-weight:600;padding:calc(var(--tg-content-safe-area-inset-top,0px) + 6px) 10px 6px;flex:none}
.page{flex:1;overflow-y:auto;padding:calc(var(--tg-content-safe-area-inset-top,0px) + 14px) 14px 96px;-webkit-overflow-scrolling:touch}
.offline~.page{padding-top:14px}
.head{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px}.head h1{margin:0;font-size:22px}
.title{font-size:24px;margin:2px 2px 12px}.tga h2{font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--hint);margin:20px 6px 8px;font-weight:600}
.tga h3{margin:4px 0 6px;font-size:18px}
.hint{color:var(--hint)}.small{font-size:13px}.pad{padding:18px 6px}.pad0{margin:4px 6px 10px}.accent{color:var(--acc)}.warn{color:#e6a700}.ok{color:#18a957}.late{color:var(--red)}.nw{white-space:nowrap}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.stat{background:var(--sec);border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:2px;min-height:112px;transition:transform .12s}.stat:active{transform:scale(.97)}
.stat b{font-size:28px;line-height:1.1;margin-top:6px}.stat span{font-weight:600;font-size:14px}.stat small{color:var(--hint);font-size:12px}
.note{display:flex;gap:8px;align-items:center;background:var(--sec);border-radius:14px;padding:10px 12px;margin:12px 0 0;font-size:13px}
.list{background:var(--sec);border-radius:16px;overflow:hidden}.list.dim{opacity:.6}
.row{display:flex;align-items:center;gap:12px;padding:12px 14px;width:100%;border-bottom:1px solid var(--sep);min-height:52px}.row:last-child{border-bottom:0}
.row.block{flex-direction:column;align-items:stretch;gap:6px}
.row .grow,.grow{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}.toast .grow{flex-direction:row}.row small{font-size:12px;display:flex;align-items:center;gap:5px}
.row.post img,.row.post .ph{width:52px;height:52px;border-radius:10px;object-fit:cover;flex:none;background:var(--bg2);display:grid;place-items:center;color:var(--hint)}
.row small i{width:7px;height:7px;border-radius:50%;display:inline-block}
.clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-weight:600}.clamp3{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;margin:2px 0 0}
.chips{display:flex;gap:8px;overflow-x:auto;padding:2px 0 10px;scrollbar-width:none}.chips::-webkit-scrollbar{display:none}.chips.tight{padding-bottom:0}
.chips button{flex:none;padding:7px 14px;border-radius:999px;background:var(--sec);font-size:14px;border:1px solid var(--sep)}
.chips button.on{background:var(--acc);color:var(--acctx);border-color:transparent}
.seg{display:flex;background:var(--sec);border-radius:12px;padding:3px;margin-bottom:12px}.seg button{flex:1;display:flex;gap:6px;justify-content:center;align-items:center;padding:8px;border-radius:9px;font-weight:600;color:var(--hint)}.seg button.on{background:var(--bg);color:var(--tx);box-shadow:0 1px 3px rgba(0,0,0,.08)}
.card{background:var(--sec);border-radius:16px;padding:12px;margin-bottom:12px;display:flex;flex-direction:column;gap:10px}
.btn{display:flex;gap:8px;align-items:center;justify-content:center;background:var(--acc);color:var(--acctx)!important;border-radius:12px;padding:12px 16px;font-weight:600;width:100%;text-align:center!important}
.btn.sm{width:auto;padding:9px 14px;flex:none}.btn:disabled{opacity:.45}
.inrow{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.inrow input{flex:1;min-width:0}.between{justify-content:space-between;flex-wrap:nowrap}.nowrap{flex-wrap:nowrap;min-width:0}
.pill{display:inline-flex;gap:5px;align-items:center;font-size:13px;background:var(--bg2);padding:6px 11px;border-radius:999px;color:var(--link);text-decoration:none}
.avatar{width:30px;height:30px;border-radius:50%;background:var(--bg2);color:var(--acc);display:grid;place-items:center;font-weight:700;flex:none}
.unread{color:var(--link)}.udot{width:8px;height:8px;border-radius:50%;background:var(--link);flex:none}.strike{text-decoration:line-through;color:var(--hint)}
.del{flex:none;width:36px;height:36px;display:grid;place-items:center;border-radius:10px;color:var(--red)}.del:active{background:var(--bg2)}
.task .check{width:24px;height:24px;border-radius:50%;border:2px solid var(--hint);flex:none;display:grid;place-items:center}.task .check.on{background:var(--acc);border-color:var(--acc);color:var(--acctx)}
.task .txt{display:flex;flex-direction:column;gap:2px;align-items:flex-start}
.sw{width:46px;height:28px;border-radius:999px;background:var(--sep);position:relative;flex:none;transition:.2s}.sw:after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:.2s}
.sw.on{background:#34c759}.sw.on:after{left:21px}
.swrow{width:100%}.swrow small{font-size:12px}
.radio{width:20px;height:20px;border-radius:50%;border:2px solid var(--hint);flex:none;position:relative}.radio.on{border-color:var(--acc)}.radio.on:after{content:"";position:absolute;inset:3px;border-radius:50%;background:var(--acc)}
.badges{display:flex;gap:5px;flex-wrap:wrap;margin-top:3px}.badges em{font-style:normal;font-size:11px;display:inline-flex;gap:3px;align-items:center;padding:2px 7px;border-radius:999px;background:var(--bg2);color:var(--hint)}
.search{display:flex;align-items:center;gap:8px;background:var(--bg2);border-radius:12px;padding:0 12px}.search input{border:0;background:none;padding:10px 0}
.tabs{position:fixed;left:0;right:0;bottom:0;display:flex;background:var(--bg);border-top:1px solid var(--sep);padding:6px 4px calc(6px + var(--tg-safe-area-inset-bottom,0px) + env(safe-area-inset-bottom,0px));z-index:10}
.tabs button{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;font-size:11px;color:var(--hint);padding:4px 0;position:relative;text-align:center}
.tabs button.on{color:var(--acc)}.tabs .dot{position:absolute;top:2px;right:calc(50% - 16px);width:8px;height:8px;border-radius:50%;background:var(--red)}
.icon{width:38px;height:38px;border-radius:50%;background:var(--sec);display:grid;place-items:center}.icon:disabled{opacity:.6}
.sheet-bg{position:fixed;inset:0;background:rgba(0,0,0,.4);display:flex;align-items:flex-end;z-index:20;animation:fade .15s;touch-action:none;overscroll-behavior:contain}
.sheet{background:var(--bg);width:100%;max-height:88vh;max-height:88dvh;overflow:hidden;border-radius:20px 20px 0 0;display:flex;flex-direction:column;animation:up .22s ease-out;touch-action:pan-y}
.sheet>.grab{flex:none;margin:8px auto 4px}
.sheet-body{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;padding:4px 16px calc(18px + var(--tg-safe-area-inset-bottom,0px) + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:10px}
.sheet-body>*{flex-shrink:0}
.sheet .list{background:var(--bg2);flex:none}.sheet .cover{width:100%;height:140px;object-fit:cover;border-radius:12px;flex:none}
.grab{width:38px;height:5px;border-radius:3px;background:var(--sep);margin:2px auto 6px;flex:none}
.when{display:flex;flex-direction:column;gap:8px;background:var(--bg2);border-radius:14px;padding:12px}.when .chips{padding-bottom:2px}.when .chips button{background:var(--bg)}
.when label,.sheet label{display:flex;gap:6px;align-items:center}
.actions{display:flex;gap:8px;flex-wrap:wrap}.ghost{flex:1;min-width:120px;display:flex;gap:6px;justify-content:center;align-items:center;padding:11px;border-radius:12px;background:var(--bg2);font-weight:600;color:var(--link)!important;text-align:center!important}.ghost.danger{color:var(--red)!important}.ghost.fit{flex:none;min-width:0;padding:9px 16px}.ghost.stop{padding:6px 12px;color:var(--red)!important}
.tag{width:8px;height:8px;border-radius:50%;display:inline-block}
.toasts{position:fixed;left:12px;right:12px;bottom:calc(72px + var(--tg-safe-area-inset-bottom,0px) + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:8px;z-index:30;pointer-events:none}
.toast{pointer-events:auto;display:flex;align-items:center;gap:10px;background:rgba(32,32,34,.95);color:#fff;padding:11px 12px;border-radius:14px;font-size:14px;animation:up .2s;box-shadow:0 4px 16px rgba(0,0,0,.2)}
.toast .ti{flex:none}.toast.success .ti{color:#4cd37b}.toast.error{background:var(--red)}.toast.info .ti{color:#6cb6ff}
.toast .tr{flex:none;font-weight:700;padding:5px 10px;border-radius:8px;background:rgba(255,255,255,.2);color:#fff}.toast .tx{flex:none;opacity:.7;display:grid;place-items:center;width:22px;height:22px;color:#fff}
.center{flex:1;display:grid;place-items:center;padding:30px;text-align:center}.center.col{display:flex;flex-direction:column;justify-content:center;align-items:center;gap:6px}.center h1{font-size:20px;margin:8px 0 0}
.lock{width:64px;height:64px;border-radius:50%;background:var(--sec);display:grid;place-items:center;color:var(--hint)}
.state{display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;padding:26px 16px;color:var(--hint)}.state p{margin:0;max-width:280px}
.ill{width:72px;height:72px;border-radius:50%;background:var(--sec);display:grid;place-items:center;color:var(--acc)}.ill.bad{color:var(--red)}
.chart .bar{transform-box:fill-box;transform-origin:bottom;animation:grow .4s ease-out both}
.ratio{display:flex;height:12px;border-radius:999px;overflow:hidden;background:var(--bg2);gap:2px}.ratio i{display:block;height:100%}
.legend{display:flex;gap:14px;flex-wrap:wrap;font-size:13px;color:var(--hint)}.legend span{display:inline-flex;align-items:center;gap:5px}.legend i{width:9px;height:9px;border-radius:50%}.legend b{color:var(--tx)}
.live{border:1px solid var(--acc)}.stream{max-height:260px;overflow-y:auto;font-size:14px;display:flex;flex-direction:column;gap:8px}
.md h4{margin:8px 0 4px;font-size:15px}.md p{margin:4px 0}.md .li{display:flex;gap:8px;margin:2px 0}
.caret{display:inline-block;width:2px;height:1em;background:var(--acc);vertical-align:text-bottom;margin-left:2px;animation:blink 1s steps(2) infinite}
.sk{background:linear-gradient(90deg,var(--sep) 25%,rgba(127,127,127,.3) 50%,var(--sep) 75%);background-size:200% 100%;animation:shimmer 1.3s linear infinite}
.spin{width:26px;height:26px;border-radius:50%;border:3px solid var(--sep);border-top-color:var(--acc);animation:rot .8s linear infinite}.spin.sm{width:16px;height:16px;border-width:2px;border-color:rgba(255,255,255,.4);border-top-color:#fff}
.rot{animation:rot .8s linear infinite}
@keyframes rot{to{transform:rotate(360deg)}}@keyframes up{from{transform:translateY(24px);opacity:0}}@keyframes fade{from{opacity:0}}
@keyframes shimmer{to{background-position:-200% 0}}@keyframes blink{50%{opacity:0}}@keyframes grow{from{transform:scaleY(0)}}
@media (prefers-reduced-motion:reduce){.tga *,.tga *:before,.tga *:after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important}.sk{animation:none}.caret{animation:none}}
`;
