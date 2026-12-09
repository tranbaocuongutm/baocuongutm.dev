// Lõi app quản trị Telegram (không giao diện): gọi máy chủ, ngữ cảnh app, dữ liệu qua React Query.
import { createContext, useCallback, useContext } from "react";
import { QueryClient, useMutation, useQuery, useQueryClient, type UseQueryOptions } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import type { Adm, AdmOpts, Api, Boot } from "./tg";

export {
  tg, haptic, confirmTg, ApiError, call, admCall, streamPost, useWhen, useMainButton, setInit, netMessage,
  STATUS, REPEAT, QUICK_WHEN, SITE_TAG,
  type TG, type Boot, type Stats, type Auto, type Charts, type Post, type Task, type Lead, type MailRow,
  type AiModel, type AiKey, type Settings, type Api, type Adm, type AdmOpts, type AdmResult,
} from "./tg";

export const BASE = "/admin/tg";
export type ToastKind = "ok" | "error" | "info";
export type Say = (text: string, kind?: ToastKind, retry?: () => void) => void;

export type TgCtx = {
  /** Lệnh riêng của app (api/tg-app): boot, việc, AI, cài đặt bot… */
  api: Api;
  /** Gọi loader/action của trang quản trị web qua cầu nối (đủ quyền, nhật ký như web) */
  adm: Adm;
  boot: Boot;
  owner: boolean;
  say: Say;
  /** Lùi một bước: đóng bảng đang mở → về trang trước trong app → về trang cha */
  back: () => void;
};
export const Tg = createContext<TgCtx>(null as unknown as TgCtx);
export const useTg = () => useContext(Tg);

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      // Dữ liệu dùng lại ngay khi quay lại màn (không nháy khung chờ), làm mới ngầm sau 30 giây
      queries: { staleTime: 30_000, gcTime: 15 * 60_000, retry: 1, refetchOnWindowFocus: false, },
      mutations: { retry: 0 },
    },
  });
}

/**
 * Giữ dữ liệu cũ trong lúc tải CHỈ khi cùng route + cùng bản ghi (params), chỉ khác bộ lọc/ô tìm.
 * Sang bản ghi khác → khung chờ: không bao giờ hiện nội dung bài A dưới đường dẫn bài B.
 */
const sameRecord = (key: readonly unknown[]) => <T,>(prev: T | undefined, pq?: { queryKey: readonly unknown[] }) =>
  pq && pq.queryKey[0] === key[0] && pq.queryKey[1] === key[1] && JSON.stringify(pq.queryKey[2]) === JSON.stringify(key[2]) ? prev : undefined;
type Q<T> = Omit<UseQueryOptions<T, Error, T, readonly unknown[]>, "queryKey" | "queryFn">;
const clean = (v: unknown) => (v === undefined ? null : v);

/** Khoá dữ liệu: ["adm", route, params, query] — làm mới theo route bằng useRefresh()("posts") */
export const admKey = (route: string, opts?: AdmOpts) => ["adm", route, clean(opts?.params), clean(opts?.query)] as const;
export const apiKey = (op: string, body?: Record<string, unknown>) => ["api", op, clean(body)] as const;

/** Đọc dữ liệu từ loader trang quản trị web. Trả về data của loader. */
export function useAdmQuery<T>(route: string, opts?: Pick<AdmOpts, "params" | "query">, q?: Q<T>) {
  const { adm } = useTg();
  const key = admKey(route, opts);
  return useQuery<T, Error, T, readonly unknown[]>({ queryKey: key, queryFn: () => adm<T>(route, opts).then((r) => r.data), placeholderData: sameRecord(key), ...q });
}

/** Đọc dữ liệu từ lệnh riêng của app (api/tg-app) */
export function useApiQuery<T>(op: string, body?: Record<string, unknown>, q?: Q<T>) {
  const { api } = useTg();
  const key = apiKey(op, body);
  return useQuery<T, Error, T, readonly unknown[]>({ queryKey: key, queryFn: () => api<T>(op, body ?? {}), placeholderData: sameRecord(key), ...q });
}

/** Làm mới dữ liệu đã lưu: useRefresh()("posts", "dashboard") hoặc ("api:boot") */
export function useRefresh() {
  const qc = useQueryClient();
  return useCallback((...keys: string[]) => Promise.all(keys.map((k) => (k.startsWith("api:")
    ? qc.invalidateQueries({ queryKey: ["api", k.slice(4)] })
    : qc.invalidateQueries({ queryKey: ["adm", k] })))), [qc]);
}

/**
 * Gửi thao tác (action trang web) rồi tự làm mới các route liên quan.
 * const save = useAdmAction("post", { refresh: ["posts", "post"], ok: "Đã lưu" });
 * save.mutate({ params: { id }, form: { intent: "save", ... } })
 */
export function useAdmAction<T = Record<string, unknown>>(route: string, o: { refresh?: string[]; ok?: string | ((r: { data: T; redirect?: string }) => string | null) } = {}) {
  const { adm, say } = useTg();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (opts: AdmOpts) => adm<T>(route, opts),
    onSuccess: async (r) => {
      await refresh(...(o.refresh ?? [route]));
      const msg = typeof o.ok === "function" ? o.ok(r) : o.ok;
      if (msg) say(msg, "ok");
    },
    onError: (e: Error) => say(e.message, "error"),
  });
}

/** Gửi lệnh riêng của app rồi làm mới */
export function useApiAction<T = Record<string, unknown>>(op: string, o: { refresh?: string[]; ok?: string } = {}) {
  const { api, say } = useTg();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: Record<string, unknown> = {}) => api<T>(op, body),
    onSuccess: async () => { if (o.refresh?.length) await refresh(...o.refresh); if (o.ok) say(o.ok, "ok"); },
    onError: (e: Error) => say(e.message, "error"),
  });
}

/** Đường dẫn trong app: to("posts", id) → /admin/tg/posts/<id> */
export const to = (...parts: (string | number | null | undefined)[]) => [BASE, ...parts.filter((x) => x !== null && x !== undefined && x !== "").map((x) => encodeURIComponent(String(x)))].join("/");
export function useGo() {
  const nav = useNavigate();
  return useCallback((...parts: (string | number | null | undefined)[]) => nav(to(...parts)), [nav]);
}

/** Lấy id mới từ redirect sau khi tạo (vd "/admin/posts/p_123" → "p_123") */
export const idFromRedirect = (r?: string) => (r ? decodeURIComponent(r.split("?")[0].split("/").filter(Boolean).pop() ?? "") : "");
