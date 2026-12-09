import { redirect, type RouterContextProvider, type MiddlewareFunction } from "react-router";
import { db, env, now, one, run, uid, all } from "./db.server";
import { cfContext, userContext } from "./context";
import { can, type Perm, type Role, type Scope } from "./perms";

export type SessionUser = { id: string; email: string; name: string; role: Role; locale: string };

const COOKIE = "bc_session";
const SESSION_TTL = 60 * 60 * 24 * 30; // 30 ngày, gia hạn trượt
const PBKDF2_ITER = 100_000;            // trần của Workers runtime

// ───────── Mật khẩu ─────────
const enc = new TextEncoder();
const b64u = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iter: number) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256);
}

export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITER);
  return `pbkdf2$sha256$${PBKDF2_ITER}$${b64u(salt)}$${b64u(hash)}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [alg, , iter, salt, hash] = stored.split("$");
  if (alg !== "pbkdf2") return false;
  const got = new Uint8Array(await pbkdf2(password, fromB64u(salt), Number(iter)));
  const want = fromB64u(hash);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  return diff === 0;
}

export function passwordProblem(pw: string) {
  if (pw.length < 10) return "Mật khẩu tối thiểu 10 ký tự.";
  if (!/[a-zA-Z]/.test(pw) || !/[0-9]/.test(pw)) return "Mật khẩu cần có cả chữ và số.";
  return null;
}

export async function sha256(s: string) {
  return b64u(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}
export const randomToken = (bytes = 32) => b64u(crypto.getRandomValues(new Uint8Array(bytes)));

// ───────── Cookie phiên ─────────
function readCookie(request: Request, name: string) {
  const m = request.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}
function sessionCookie(request: Request, value: string, maxAge: number) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export async function createSession(context: Readonly<RouterContextProvider>, request: Request, userId: string) {
  const token = randomToken();
  const id = await sha256(token + env(context).SESSION_SECRET);
  await run(db(context),
    "INSERT INTO sessions (id, user_id, expires_at, ip, user_agent) VALUES (?,?,?,?,?)",
    id, userId, now() + SESSION_TTL, request.headers.get("cf-connecting-ip"), request.headers.get("user-agent")?.slice(0, 200) ?? null);
  await run(db(context), "UPDATE users SET last_login_at = ? WHERE id = ?", now(), userId);
  return sessionCookie(request, token, SESSION_TTL);
}

export async function destroySession(context: Readonly<RouterContextProvider>, request: Request) {
  const token = readCookie(request, COOKIE);
  if (token) await run(db(context), "DELETE FROM sessions WHERE id = ?", await sha256(token + env(context).SESSION_SECRET));
  return sessionCookie(request, "", 0);
}

export async function getSessionUser(context: Readonly<RouterContextProvider>, request: Request): Promise<SessionUser | null> {
  const token = readCookie(request, COOKIE);
  if (!token) return null;
  const id = await sha256(token + env(context).SESSION_SECRET);
  const row = await one<SessionUser & { expires_at: number }>(db(context),
    `SELECT u.id, u.email, u.name, u.role, u.locale, s.expires_at FROM sessions s
     JOIN users u ON u.id = s.user_id WHERE s.id = ? AND u.status = 'active'`, id);
  if (!row || row.expires_at < now()) return null;
  // Gia hạn trượt khi đã qua nửa vòng đời
  if (row.expires_at - now() < SESSION_TTL / 2) {
    context.get(cfContext).ctx.waitUntil(
      run(db(context), "UPDATE sessions SET expires_at = ? WHERE id = ?", now() + SESSION_TTL, id).then(() => {}));
  }
  const { expires_at: _, ...user } = row;
  return user;
}

// ───────── Giới hạn đăng nhập sai ─────────
export async function tooManyAttempts(context: Readonly<RouterContextProvider>, keys: string[]) {
  const since = now() - 15 * 60;
  for (const k of keys) {
    const r = await one<{ n: number }>(db(context), "SELECT COUNT(*) n FROM login_attempts WHERE key = ? AND at > ?", k, since);
    if ((r?.n ?? 0) >= 8) return true;
  }
  return false;
}
export async function recordFailure(context: Readonly<RouterContextProvider>, keys: string[]) {
  const d = db(context);
  await d.batch([
    ...keys.map((k) => d.prepare("INSERT INTO login_attempts (key) VALUES (?)").bind(k)),
    d.prepare("DELETE FROM login_attempts WHERE at < ?").bind(now() - 86400),
  ]);
}

// ───────── Middleware & guard ─────────
export const authMiddleware: MiddlewareFunction<Response> = async ({ request, context }) => {
  const user = await getSessionUser(context, request);
  if (!user) {
    const url = new URL(request.url);
    throw redirect(`/admin/login?next=${encodeURIComponent(url.pathname + url.search)}`);
  }
  context.set(userContext, user);
};

export function requireUser(context: Readonly<RouterContextProvider>) {
  const u = context.get(userContext);
  if (!u) throw redirect("/admin/login");
  return u;
}

export function requirePerm(context: Readonly<RouterContextProvider>, perm: Perm) {
  const u = requireUser(context);
  if (!can(u.role, perm)) throw new Response("Bạn không có quyền thực hiện thao tác này.", { status: 403 });
  return u;
}

// ───────── API token (Bearer) cho AI agent / tích hợp ─────────
export type ApiPrincipal = { user: SessionUser; scopes: Scope[]; via: "token" | "session" };

export async function apiPrincipal(context: Readonly<RouterContextProvider>, request: Request): Promise<ApiPrincipal | null> {
  const auth = request.headers.get("authorization");
  if (auth?.startsWith("Bearer ")) {
    const hash = await sha256(auth.slice(7).trim());
    const row = await one<SessionUser & { scopes: string; expires_at: number | null; tid: string }>(db(context),
      `SELECT u.id, u.email, u.name, u.role, u.locale, t.scopes, t.expires_at, t.id tid FROM api_tokens t
       JOIN users u ON u.id = t.user_id WHERE t.token_hash = ? AND u.status = 'active'`, hash);
    if (!row || (row.expires_at && row.expires_at < now())) return null;
    context.get(cfContext).ctx.waitUntil(run(db(context), "UPDATE api_tokens SET last_used_at = ? WHERE id = ?", now(), row.tid).then(() => {}));
    const { scopes, expires_at: _e, tid: _t, ...user } = row;
    return { user, scopes: JSON.parse(scopes), via: "token" };
  }
  // Người đã xác thực sẵn trong context (vd. cầu nối Mini App Telegram) được coi như phiên đăng nhập
  const user = context.get(userContext) ?? await getSessionUser(context, request);
  if (!user) return null;
  const scopes: Scope[] = ["content:read"];
  if (can(user.role, "posts.write") || can(user.role, "posts.write_own")) scopes.push("content:write");
  if (can(user.role, "crm.read")) scopes.push("crm:read");
  if (can(user.role, "crm.write")) scopes.push("crm:write");
  if (can(user.role, "media.write")) scopes.push("media:write");
  if (can(user.role, "ai.use")) scopes.push("ai:use");
  return { user, scopes, via: "session" };
}

export async function requireScope(context: Readonly<RouterContextProvider>, request: Request, scope: Scope) {
  const p = await apiPrincipal(context, request);
  if (!p) throw Response.json({ error: "unauthorized" }, { status: 401 });
  if (!p.scopes.includes(scope)) throw Response.json({ error: "forbidden", need: scope }, { status: 403 });
  return p;
}

export async function createApiToken(context: Readonly<RouterContextProvider>, userId: string, name: string, scopes: Scope[], days: number | null) {
  const raw = `bc_${randomToken(24)}`;
  await run(db(context),
    "INSERT INTO api_tokens (id, user_id, name, token_hash, prefix, scopes, expires_at) VALUES (?,?,?,?,?,?,?)",
    uid("tok_"), userId, name, await sha256(raw), raw.slice(0, 7), JSON.stringify(scopes), days ? now() + days * 86400 : null);
  return raw;
}

export const listUsers = (context: Readonly<RouterContextProvider>) =>
  all<SessionUser & { status: string; last_login_at: number | null; created_at: number }>(db(context),
    "SELECT id, email, name, role, locale, status, last_login_at, created_at FROM users ORDER BY created_at");
