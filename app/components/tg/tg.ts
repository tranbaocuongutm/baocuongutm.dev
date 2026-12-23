// Lớp nền app quản trị Telegram (không giao diện): Telegram WebApp, gọi máy chủ, kiểu dữ liệu.
import { keepPressed } from "~/components/Pending";
import { useEffect, useRef, useState } from "react";
import type { Role } from "~/lib/perms";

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
  if (t?.showConfirm && t.isVersionAtLeast?.("6.2")) t.showConfirm(msg, (ok) => { keepPressed(); res(ok); }); else res(window.confirm(msg));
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
export type Api = <T>(op: string, data?: Record<string, unknown>) => Promise<T>;

export const STATUS: Record<string, [string, string]> = {
  draft: ["Bản nháp", "var(--muted)"], review: ["Chờ duyệt", "#e6a700"], scheduled: ["Hẹn giờ", "#2f80ed"], published: ["Đã đăng", "#18a957"], archived: ["Lưu trữ", "var(--muted)"],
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
  method?: "POST" | "PATCH" | "DELETE";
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
  const timer = setTimeout(() => { timedOut = true; ac.abort(); }, 240000);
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
    throw new ApiError(timedOut ? "AI viết quá lâu (hơn 4 phút). Thử lại với ý tưởng ngắn hơn nhé." : netMessage());
  } finally { clearTimeout(timer); ext.removeEventListener("abort", onExt); }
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

/** Nút chính của Telegram (BottomButton). Trả về true nếu đang dùng nút Telegram → ẩn nút trong trang. */
let mbOwner = 0, mbSeq = 0;
export function useMainButton({ text, enabled = true, loading = false, onClick, visible: want = true }: { text: string; enabled?: boolean; loading?: boolean; onClick: () => void; visible?: boolean }): boolean {
  const visible = want;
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

