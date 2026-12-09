import type { Role } from "~/lib/perms";
// Bộ khung dùng chung của Mini App quản trị Telegram: gọi API, hook, thành phần giao diện, CSS.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { AlertTriangle, CheckCircle2, Inbox, Info, Lock, RefreshCw, X, XCircle } from "lucide-react";

// ───────── Telegram WebApp ─────────
export type MainBtn = {
  setParams(p: { text?: string; is_active?: boolean; is_visible?: boolean }): void;
  onClick(f: () => void): void; offClick(f: () => void): void;
  showProgress(leaveActive?: boolean): void; hideProgress(): void; hide(): void;
};
export type TG = {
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
export const tg = (): TG | undefined => (typeof window !== "undefined" ? (window as unknown as { Telegram?: { WebApp?: TG } }).Telegram?.WebApp : undefined);
export const haptic = (k: "ok" | "err" | "tap") => {
  const h = tg()?.HapticFeedback;
  if (!h) return;
  try { if (k === "tap") h.selectionChanged(); else h.notificationOccurred(k === "ok" ? "success" : "error"); } catch { /* bản cũ */ }
};
export const confirmTg = (msg: string) => new Promise<boolean>((res) => {
  const t = tg();
  if (t?.showConfirm && t.isVersionAtLeast?.("6.2")) t.showConfirm(msg, res); else res(window.confirm(msg));
});

// ───────── Kiểu dữ liệu ─────────
export type Stats = { posts: Record<string, number>; leads: number; leadsWeek: number; unread: number; tasks: number; late: number; needEn: number };
export type Auto = { translate: boolean; notes: boolean; digest: boolean; remind: boolean; seo: boolean };
export type Charts = { days: string[]; leads: number[]; mail: number[]; posts: number[] };
export type Boot = { charts: Charts; me: { name: string; role: "owner" | "editor"; webRole: Role | null }; site: string; auto: Auto; lastCron: number | null; ai: boolean; stats: Stats };
export type Post = { id: string; status: string; title: string; slug: string; excerpt: string | null; published_at: number | null; updated_at: number; cover: string | null; en: boolean };
export type Task = { id: string; title: string; due_at: number | null; repeat: string | null; done: number };
export type Lead = { id: string; name: string; email: string | null; phone: string | null; stage: string; created_at: number; msg: string | null };
export type MailRow = { id: string; from_addr: string; subject: string; text: string; is_read: number; created_at: number };
export type AiModel = { id: string; label: string; ctx: number; vision?: boolean; reasoning?: boolean; note: string };
export type AiKey = "model" | "visionModel" | "asrModel";
export type Settings = { ai: Record<AiKey, string>; models: Record<AiKey, AiModel[]>; reply: string; defaultReply: string; strangerReply: boolean };
export type Tab = "home" | "posts" | "tasks" | "people" | "more";
export type Kind = "success" | "error" | "info";
export type Say = (text: string, kind?: Kind, retry?: () => void) => void;
export type Api = <T>(op: string, data?: Record<string, unknown>) => Promise<T>;

export const STATUS: Record<string, [string, string]> = {
  draft: ["Bản nháp", "var(--hint)"], review: ["Chờ duyệt", "#e6a700"], scheduled: ["Hẹn giờ", "#2f80ed"], published: ["Đã đăng", "#18a957"], archived: ["Lưu trữ", "var(--hint)"],
};
export const REPEAT: Record<string, string> = { daily: "hằng ngày", weekly: "hằng tuần", monthly: "hằng tháng" };
export const QUICK_WHEN = ["20h hôm nay", "mai 8h", "mai 20h", "thứ 7 9h"];
export const SITE_TAG = "{site}";

// ───────── Lớp gọi API ─────────
export class ApiError extends Error {
  status: number;
  constructor(m: string, status = 0) { super(m); this.status = status; }
}
export let INIT = "";
export const setInit = (v: string) => { INIT = v; };

export const netMessage = () => (typeof navigator !== "undefined" && !navigator.onLine ? "Bạn đang mất kết nối mạng. Kiểm tra lại rồi thử nhé." : "Không kết nối được máy chủ. Thử lại sau giây lát.");
export const httpMessage = (status: number, fromServer: unknown) => {
  if (typeof fromServer === "string" && fromServer && fromServer !== "auth" && fromServer !== "forbidden") return fromServer;
  if (status === 429) return "Bạn thao tác hơi nhanh, đợi một chút rồi thử lại.";
  if (status >= 500) return `Máy chủ đang gặp sự cố (mã ${status}). Thử lại sau ít phút.`;
  return "Có lỗi xảy ra, thử lại nhé.";
};

// ───────── Cầu nối tới trang quản trị web ─────────
export type AdmOpts = {
  /** Tham số đường dẫn, vd { id: "p_123" } cho màn "post" */
  params?: Record<string, string>;
  /** Query của loader, vd { status: "draft", q: "cà phê" } */
  query?: Record<string, string | number | undefined | null> | string;
  /** Có form → gọi action (POST); không có → gọi loader (GET) */
  form?: FormData | Record<string, string | number | boolean | null | undefined | string[] | Blob>;
  /** Gửi thân JSON (cho API nhận JSON như "ai") → gọi action */
  json?: unknown;
  /** Phương thức đặc biệt cho API REST (vd. ảnh: PATCH sửa mô tả, DELETE xoá) */
  method?: "PATCH" | "DELETE";
  ms?: number;
};
export type AdmResult<T> = { data: T; redirect?: string; text?: string; status: number };
export type Adm = <T = Record<string, unknown>>(route: string, opts?: AdmOpts) => Promise<AdmResult<T>>;
/** Gọi loader/action của trang quản trị web. Lỗi → ném ApiError với thông điệp tiếng Việt từ máy chủ. */
export async function admCall<T>(route: string, o: AdmOpts = {}, onAuth: () => void, onNoLink: () => void): Promise<AdmResult<T>> {
  const fd = new FormData();
  fd.set("__route", route);
  if (o.params) fd.set("__params", JSON.stringify(o.params));
  if (o.query) fd.set("__query", typeof o.query === "string" ? o.query : new URLSearchParams(Object.entries(o.query).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)])).toString());
  const post = !!o.form || o.json !== undefined;
  fd.set("__method", o.method ?? (post ? "POST" : "GET"));
  if (o.json !== undefined) fd.set("__json", JSON.stringify(o.json));
  if (o.form instanceof FormData) for (const [k, v] of o.form) fd.append(k, v);
  else if (o.form) for (const [k, v] of Object.entries(o.form)) {
    if (v == null) continue;
    if (Array.isArray(v)) v.forEach((x) => fd.append(k, x)); else fd.append(k, v instanceof Blob ? v : typeof v === "boolean" ? (v ? "on" : "") : String(v));
  }
  const ac = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ac.abort(); }, o.ms ?? 45000);
  try {
    const r = await fetch("/api/tg-admin", { method: "POST", headers: { "x-tg-init": INIT }, body: fd, signal: ac.signal });
    const j = (await r.json().catch(() => null)) as { ok?: boolean; status?: number; data?: unknown; redirect?: string; text?: string; error?: string } | null;
    if (j?.error === "auth" || j?.error === "forbidden") onAuth();
    if (j?.error === "nolink") { onNoLink(); throw new ApiError("Telegram của bạn chưa gắn với tài khoản web. Gõ /matkhau trong bot để tạo.", 409); }
    if (!j) throw new ApiError(httpMessage(r.status, null), r.status);
    if (!j.ok) {
      const d = j.data as { error?: unknown; message?: unknown } | null;
      throw new ApiError(httpMessage(j.status ?? r.status, typeof d?.error === "string" ? d.error : typeof d?.message === "string" ? d.message : j.error), j.status ?? r.status);
    }
    return { data: j.data as T, redirect: j.redirect, text: j.text, status: j.status ?? 200 };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(timedOut ? "Máy chủ phản hồi quá chậm. Thử lại nhé." : netMessage());
  } finally { clearTimeout(timer); }
}

/** Header của một màn con: tiêu đề + nút quay lại (kèm nút Back của Telegram) */
export function Head({ title, back, right }: { title: string; back?: () => void; right?: ReactNode }) {
  return (
    <div className="phead">
      {back && <BackBtn onBack={back} />}
      <h1 className="ptitle">{title}</h1>
      {right && <div className="pright">{right}</div>}
    </div>
  );
}
function BackBtn({ onBack }: { onBack: () => void }) {
  useBack(onBack);
  return <button className="pback" onClick={onBack} aria-label="Quay lại">‹</button>;
}

export async function call<T>(op: string, data: Record<string, unknown>, onAuth: () => void, ms = 30000): Promise<T> {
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
export async function streamPost(idea: string, ext: AbortSignal, onText: (t: string) => void): Promise<{ id: string; title: string }> {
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
export function useLoad<T>(fn: () => Promise<T>) {
  const [s, set] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const seq = useRef(0);
  const active = useActive();
  const wasActive = useRef(active);
  const run = useCallback(() => {
    const n = ++seq.current;
    set((p) => ({ ...p, error: null, loading: true }));
    fn().then(
      (data) => { if (n === seq.current) set({ data, error: null, loading: false }); },
      (e) => { if (n === seq.current) set((p) => ({ ...p, error: (e as Error).message, loading: false })); },
    );
  }, [fn]);
  useEffect(() => { run(); }, [run]);
  // Quay lại màn đã mở: giữ nguyên dữ liệu đang có, làm mới ngầm
  useEffect(() => { if (active && !wasActive.current) run(); wasActive.current = active; }, [active, run]);
  const patch = useCallback((f: (d: T) => T) => set((p) => (p.data ? { ...p, data: f(p.data) } : p)), []);
  return { ...s, reload: run, patch };
}

/** Xem trước một câu chỉ thời gian (debounce 250ms) */
export function useWhen(text: string, api: Api) {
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
/** Màn đang hiện hay đang được giữ sẵn (ẩn) — màn ẩn không giữ nút Back/nút chính, không mở bảng */
export const Active = createContext(true);
export const useActive = () => useContext(Active);

// Nút Back của Telegram: một ngăn xếp, bấm Back chỉ đóng thứ trên cùng (bảng → màn con → danh sách)
const backStack: { id: number; fn: () => void }[] = [];
let backBound = false, backSeq = 0;
function syncBack() {
  const b = tg()?.BackButton;
  if (!b) return;
  try {
    if (!backBound) { b.onClick(() => backStack[backStack.length - 1]?.fn()); backBound = true; }
    if (backStack.length) b.show(); else b.hide();
  } catch { /* bản cũ */ }
}
export function useBack(onBack: () => void) {
  const active = useActive();
  const ref = useRef(onBack);
  useEffect(() => { ref.current = onBack; });
  useEffect(() => {
    if (!active) return;
    const id = ++backSeq;
    backStack.push({ id, fn: () => ref.current() });
    syncBack();
    return () => { const i = backStack.findIndex((x) => x.id === id); if (i >= 0) backStack.splice(i, 1); syncBack(); };
  }, [active]);
}

/** Nút chính của Telegram (BottomButton). Trả về true nếu đang dùng nút Telegram → ẩn nút trong trang. */
export let mbOwner = 0, mbSeq = 0;
export function useMainButton({ text, enabled = true, loading = false, onClick, visible: want = true }: { text: string; enabled?: boolean; loading?: boolean; onClick: () => void; visible?: boolean }): boolean {
  const act = useActive();
  const visible = want && act;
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
export type AppCtx = {
  api: Api; say: Say; boot: Boot; setBoot: Dispatch<SetStateAction<Boot | null>>; refresh: () => void; go: (t: Tab) => void; owner: boolean;
  /** Gọi màn hình quản trị web qua cầu nối /api/tg-admin (đầy đủ tính năng, phân quyền như web) */
  adm: Adm;
  /** Mở một phân hệ trong tab "Thêm" (key trong danh sách SECTIONS của shell) */
  open: (section: string) => void;
};
export const App = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(App);

export type ToastItem = { id: number; text: string; kind: Kind; retry?: () => void };

// ───────── Khung dùng chung ─────────
export function Locked({ title, text }: { title: string; text: string }) {
  return <div className="center col"><div className="lock"><Lock size={28} /></div><h1>{title}</h1><p className="hint">{text}</p></div>;
}

export function Toaster({ items, dismiss }: { items: ToastItem[]; dismiss: (id: number) => void }) {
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

export function Sk({ h = 16, w = "100%", r = 8 }: { h?: number; w?: number | string; r?: number }) {
  return <div className="sk" style={{ height: h, width: w, borderRadius: r, flex: "none" }} />;
}
export function SkRows({ n = 4, img = false }: { n?: number; img?: boolean }) {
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
export function ErrorState({ text, retry }: { text: string; retry: () => void }) {
  return (
    <div className="state">
      <div className="ill bad"><AlertTriangle size={30} /></div>
      <p>{text}</p>
      <button className="ghost fit" onClick={() => { haptic("tap"); retry(); }}><RefreshCw size={16} /> Thử lại</button>
    </div>
  );
}
export function Empty({ icon: I, text, action, onAction }: { icon: typeof Inbox; text: string; action?: string; onAction?: () => void }) {
  return (
    <div className="state">
      <div className="ill"><I size={30} /></div>
      <p>{text}</p>
      {action && onAction && <button className="ghost fit" onClick={onAction}>{action}</button>}
    </div>
  );
}

/** Khoá cuộn trang nền (an toàn cho iOS/WebView Telegram): ghim body tại vị trí đang cuộn */
export function useLockScroll() {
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

export function Sheet(p: { close: () => void; children: ReactNode }) {
  return useActive() ? <SheetIn {...p} /> : null;
}
function SheetIn({ close, children }: { close: () => void; children: ReactNode }) {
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
export function Primary({ native, text, icon, disabled, loading, onClick, small }: { native: boolean; text: string; icon?: ReactNode; disabled?: boolean; loading?: boolean; onClick: () => void; small?: boolean }) {
  if (native) return null;
  return <button className={`btn ${small ? "sm" : ""}`} disabled={disabled || loading} onClick={onClick}>{loading ? <span className="spin sm" /> : icon}{text}</button>;
}

// ───────── Tổng quan ─────────
export function Md({ text }: { text: string }) {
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


export const CSS = `
.phead{display:flex;align-items:center;gap:8px;margin:4px 0 12px}.ptitle{font-size:22px;font-weight:700;margin:0;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pback{font-size:28px;line-height:1;color:var(--link);padding:0 10px 2px 0;min-width:44px;min-height:44px}.pright{display:flex;gap:6px;flex:none}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}.tile{background:var(--sec);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:6px;min-height:84px}.tile b{font-size:15px}.tile small{color:var(--hint);font-size:12px;line-height:1.3}.tile svg{color:var(--acc)}
.tga{--bg:var(--tg-theme-bg-color,#fff);--bg2:var(--tg-theme-secondary-bg-color,#f2f2f7);--sec:var(--tg-theme-section-bg-color,var(--bg));--tx:var(--tg-theme-text-color,#111);--hint:var(--tg-theme-hint-color,#8a8a8e);--acc:var(--tg-theme-button-color,#ff6a3d);--acctx:var(--tg-theme-button-text-color,#fff);--link:var(--tg-theme-link-color,#ff6a3d);--sep:var(--tg-theme-section-separator-color,rgba(127,127,127,.18));--red:var(--tg-theme-destructive-text-color,#e5484d);
  position:fixed;inset:0;background:var(--bg2);color:var(--tx);font:15px/1.4 -apple-system,system-ui,"Segoe UI",Roboto,sans-serif;-webkit-tap-highlight-color:transparent;overflow:hidden;display:flex;flex-direction:column}
.tga *{box-sizing:border-box}:where(.tga) button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-align:left}
:where(.tga) input,:where(.tga) textarea{font:inherit;color:var(--tx);background:var(--bg2);border:1px solid var(--sep);border-radius:12px;padding:10px 12px;width:100%;outline:none;resize:none}
.tga input:focus,.tga textarea:focus{border-color:var(--acc)}.tga textarea:disabled,.tga input:disabled{opacity:.6}
.tga button:disabled{cursor:default}
.tga :focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.offline{display:flex;align-items:center;justify-content:center;gap:6px;background:var(--red);color:#fff;font-size:13px;font-weight:600;padding:calc(var(--tg-content-safe-area-inset-top,0px) + 6px) 10px 6px;flex:none}
.panes{flex:1;min-height:0;display:flex;flex-direction:column}.panes [hidden]{display:none!important}.stack{flex:1;min-height:0;display:flex;flex-direction:column}
.page:not([hidden]){animation:fade .14s ease-out}
.page{flex:1;min-height:0;overflow-y:auto;overscroll-behavior-y:contain;padding:calc(var(--tg-content-safe-area-inset-top,0px) + 14px) 14px 96px;-webkit-overflow-scrolling:touch}
.offline~.panes .page{padding-top:14px}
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
.btn{min-height:44px;display:flex;gap:8px;align-items:center;justify-content:center;background:var(--acc);color:var(--acctx)!important;border-radius:12px;padding:12px 16px;font-weight:600;width:100%;text-align:center!important}
.btn.sm{width:auto;padding:9px 14px;flex:none}.btn:disabled{opacity:.45}
.inrow{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.inrow input{flex:1;min-width:0}.between{justify-content:space-between;flex-wrap:nowrap}.nowrap{flex-wrap:nowrap;min-width:0}
.pill{display:inline-flex;gap:5px;align-items:center;font-size:13px;background:var(--bg2);padding:6px 11px;border-radius:999px;color:var(--link);text-decoration:none}
.avatar{width:30px;height:30px;border-radius:50%;background:var(--bg2);color:var(--acc);display:grid;place-items:center;font-weight:700;flex:none}
.unread{color:var(--link)}.udot{width:8px;height:8px;border-radius:50%;background:var(--link);flex:none}.strike{text-decoration:line-through;color:var(--hint)}
.del{flex:none;width:44px;height:44px;display:grid;place-items:center;border-radius:10px;color:var(--red)}.del:active{background:var(--bg2)}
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
.icon{width:44px;height:44px;flex:none;border-radius:50%;background:var(--sec);display:grid;place-items:center}.icon:disabled{opacity:.6}
.sheet-bg{position:fixed;inset:0;background:rgba(0,0,0,.4);display:flex;align-items:flex-end;z-index:20;animation:fade .15s;touch-action:none;overscroll-behavior:contain}
.sheet{background:var(--bg);width:100%;max-height:88vh;max-height:88dvh;overflow:hidden;border-radius:20px 20px 0 0;display:flex;flex-direction:column;animation:up .22s ease-out;touch-action:pan-y}
.sheet>.grab{flex:none;margin:8px auto 4px}
.sheet-body{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;padding:4px 16px calc(18px + var(--tg-safe-area-inset-bottom,0px) + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:10px}
.sheet-body>*{flex-shrink:0}
.sheet .list{background:var(--bg2);flex:none}.sheet .cover{width:100%;height:140px;object-fit:cover;border-radius:12px;flex:none}
.grab{width:38px;height:5px;border-radius:3px;background:var(--sep);margin:2px auto 6px;flex:none}
.when{display:flex;flex-direction:column;gap:8px;background:var(--bg2);border-radius:14px;padding:12px}.when .chips{padding-bottom:2px}.when .chips button{background:var(--bg)}
.when label,.sheet label{display:flex;gap:6px;align-items:center}
.actions{display:flex;gap:8px;flex-wrap:wrap}.ghost{flex:1;min-width:120px;min-height:44px;display:flex;gap:6px;justify-content:center;align-items:center;padding:11px;border-radius:12px;background:var(--bg2);font-weight:600;color:var(--link)!important;text-align:center!important}.ghost.danger{color:var(--red)!important}.ghost.fit{flex:none;min-width:0;padding:9px 16px}.ghost.stop{padding:6px 12px;color:var(--red)!important}
.tag{width:8px;height:8px;border-radius:50%;display:inline-block}
.toasts{position:fixed;left:12px;right:12px;bottom:calc(72px + var(--tg-safe-area-inset-bottom,0px) + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:8px;z-index:30;pointer-events:none}
.toast{pointer-events:auto;display:flex;align-items:center;gap:10px;background:rgba(32,32,34,.95);color:#fff;padding:11px 12px;border-radius:14px;font-size:14px;animation:up .2s;box-shadow:0 4px 16px rgba(0,0,0,.2)}
.toast .ti{flex:none}.toast.success .ti{color:#4cd37b}.toast.error{background:var(--red)}.toast.info .ti{color:#6cb6ff}
.toast .tr{flex:none;font-weight:700;padding:5px 10px;border-radius:8px;background:rgba(255,255,255,.2);color:#fff}.toast .tx{flex:none;opacity:.7;display:grid;place-items:center;width:36px;height:36px;color:#fff}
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

