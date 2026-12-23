import { Form, redirect, useActionData, useNavigation, data } from "react-router";
import { useState } from "react";
import type { Route } from "./+types/login";
import { createSession, getSessionUser, recordFailure, tooManyAttempts, verifyPassword } from "~/lib/auth.server";
import { audit, db, one } from "~/lib/db.server";
import { BRAND } from "~/lib/brand";
import { cfContext } from "~/lib/context";
import { tgConfig, tgEsc, tgNotify } from "~/lib/telegram.server";
import { sendPwLink } from "~/lib/pw-link.server";

const safeNext = (n: string | null) => (n && n.startsWith("/admin") && !n.startsWith("//") ? n : "/admin");

export async function loader({ request, context }: Route.LoaderArgs) {
  if (await getSessionUser(context, request)) throw redirect(safeNext(new URL(request.url).searchParams.get("next")));
  return null;
}

export async function action({ request, context }: Route.ActionArgs) {
  const f = await request.formData();
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  const password = String(f.get("password") ?? "");
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  if (f.get("intent") === "forgot") {
    // Luôn trả cùng một câu để không lộ email nào có tài khoản
    const done = { sent: "Nếu email này đã liên kết với Telegram, bot vừa gửi link đặt lại mật khẩu (hết hạn sau 15 phút). Chưa liên kết thì nhờ chủ site đặt lại giúp." };
    const fk = [`forgot:${ip}`];
    if (await tooManyAttempts(context, fk)) return data({ error: "Yêu cầu quá nhiều lần. Thử lại sau 15 phút." }, { status: 429 });
    await recordFailure(context, fk);
    const u = email ? await one<{ id: string; status: string }>(db(context), "SELECT id, status FROM users WHERE email = ?", email) : null;
    if (u?.status === "active") {
      const { env } = context.get(cfContext);
      const admin = (await tgConfig(env)).admins?.find((a) => a.userId === u.id);
      if (admin) {
        const r = await sendPwLink(env, new URL(request.url).origin, admin, true);
        await audit(context, request, u.id, "user.password_link", "user", u.id, { via: "login", result: r });
      }
    }
    return done;
  }
  const keys = [`ip:${ip}`, `email:${email}`];
  if (await tooManyAttempts(context, keys)) return data({ error: "Sai quá nhiều lần. Thử lại sau 15 phút." }, { status: 429 });

  const user = await one<{ id: string; email: string; name: string | null; password_hash: string; status: string }>(db(context), "SELECT id, email, name, password_hash, status FROM users WHERE email = ?", email);
  // vẫn băm khi không có user để thời gian phản hồi như nhau
  const ok = await verifyPassword(password, user?.password_hash ?? "pbkdf2$sha256$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
  if (!user || !ok || user.status !== "active") {
    await recordFailure(context, keys);
    await audit(context, request, user?.id ?? null, "login.failed", "user", undefined, { email });
    return data({ error: "Email hoặc mật khẩu không đúng." }, { status: 401 });
  }
  const cookie = await createSession(context, request, user.id);
  await audit(context, request, user.id, "login.ok", "user", user.id);
  const { env, ctx } = context.get(cfContext);
  const cf = (request as { cf?: { city?: string; country?: string } }).cf;
  ctx.waitUntil(tgNotify(env, "login", `<b>Đăng nhập quản trị</b>: ${tgEsc(user.name ?? user.email)}\nIP ${tgEsc(request.headers.get("cf-connecting-ip") ?? "?")}${cf?.city || cf?.country ? ` · ${tgEsc([cf.city, cf.country].filter(Boolean).join(", "))}` : ""}\n${tgEsc((request.headers.get("user-agent") ?? "").slice(0, 120))}`).catch(() => false));
  throw redirect(safeNext(new URL(request.url).searchParams.get("next")), { headers: { "Set-Cookie": cookie } });
}

export const meta = () => [{ title: "Đăng nhập quản trị" }, { name: "robots", content: "noindex" }];

export default function Login() {
  const a = useActionData<typeof action>() as { error?: string; sent?: string } | undefined;
  const busy = useNavigation().state !== "idle";
  const [forgot, setForgot] = useState(false);
  return (
    <main className="admin min-h-dvh grid place-items-center p-3.5 sm:p-5">
      <div className="w-full max-w-sm">
        <div className="text-center mb-4 sm:mb-6">
          <img src={BRAND.logo} alt="baocuongutm" width={56} height={56} className="inline-block size-14 rounded-2xl mb-3 sm:mb-4" />
          <h1 className="text-2xl font-semibold">Đăng nhập</h1>
          <p className="text-muted">baocuongutm CMS</p>
        </div>
        <div className="card p-4 sm:p-6">
          {forgot ? (
            <Form method="post" className="grid gap-3">
              <input type="hidden" name="intent" value="forgot" />
              <p className="text-sm text-muted">Nhập email đăng nhập. Bot Telegram sẽ gửi link đặt lại mật khẩu vào chat riêng của bạn.</p>
              <label className="field">Email<input className="input" name="email" type="email" autoComplete="username" required autoFocus /></label>
              {a?.sent && <p className="text-sm font-bold" role="status">{a.sent}</p>}
              {a?.error && <p className="text-danger font-bold text-sm" role="alert">{a.error}</p>}
              <button className="btn btn-primary mt-2" disabled={busy}>{busy ? "Đang gửi…" : "Gửi link qua Telegram"}</button>
              <button type="button" className="btn btn-ghost" onClick={() => setForgot(false)}>Quay lại đăng nhập</button>
            </Form>
          ) : (
            <Form method="post" className="grid gap-3">
              <label className="field">Email<input className="input" name="email" type="email" autoComplete="username" required autoFocus /></label>
              <label className="field">Mật khẩu<input className="input" name="password" type="password" autoComplete="current-password" required /></label>
              {a?.error && <p className="text-danger font-bold text-sm" role="alert">{a.error}</p>}
              <button className="btn btn-primary mt-2" disabled={busy}>{busy ? "Đang vào…" : "Đăng nhập"}</button>
              <button type="button" className="btn btn-ghost" onClick={() => setForgot(true)}>Quên mật khẩu? Đặt lại qua Telegram</button>
            </Form>
          )}
        </div>
      </div>
    </main>
  );
}
