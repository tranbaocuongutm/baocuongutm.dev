import type { RouterContextProvider } from "react-router";
import { cfContext } from "./context";

export const env = (context: Readonly<RouterContextProvider>) => context.get(cfContext).env;
export const db = (context: Readonly<RouterContextProvider>) => env(context).DB;

export const now = () => Math.floor(Date.now() / 1000);
export const uid = (prefix = "") => prefix + crypto.randomUUID().replace(/-/g, "").slice(0, 20);

export async function one<T>(d: D1Database, sql: string, ...args: unknown[]) {
  return (await d.prepare(sql).bind(...args).first<T>()) ?? null;
}
export async function all<T>(d: D1Database, sql: string, ...args: unknown[]) {
  return (await d.prepare(sql).bind(...args).all<T>()).results;
}
export async function run(d: D1Database, sql: string, ...args: unknown[]) {
  return d.prepare(sql).bind(...args).run();
}

export function json<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

export function slugify(s: string) {
  return s
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d").replace(/Đ/g, "D")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "bai-viet";
}

export async function audit(
  context: Readonly<RouterContextProvider>, request: Request, userId: string | null,
  action: string, entity?: string, entityId?: string, meta?: unknown,
) {
  await run(db(context),
    "INSERT INTO audit_log (user_id, action, entity, entity_id, meta, ip) VALUES (?,?,?,?,?,?)",
    userId, action, entity ?? null, entityId ?? null, meta ? JSON.stringify(meta) : null,
    request.headers.get("cf-connecting-ip"));
}
