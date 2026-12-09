import { Form, useLoaderData, data } from "react-router";
import type { Route } from "./+types/account";
import { hashPassword, passwordProblem, requireUser, verifyPassword, createSession } from "~/lib/auth.server";
import { all, audit, db, one, run } from "~/lib/db.server";
import { PageHead, fmtDate, useActionToast } from "~/components/admin/ui";
import { Select } from "~/components/ui";

export async function loader({ context }: Route.LoaderArgs) {
  const u = requireUser(context);
  const sessions = await all<{ ip: string | null; user_agent: string | null; created_at: number }>(db(context), "SELECT ip, user_agent, created_at FROM sessions WHERE user_id = ? AND expires_at > unixepoch() ORDER BY created_at DESC", u.id);
  return { u, sessions };
}

export async function action({ request, context }: Route.ActionArgs) {
  const u = requireUser(context);
  const f = await request.formData();
  const intent = String(f.get("intent"));
  const d = db(context);
  if (intent === "profile") {
    await run(d, "UPDATE users SET name = ?, locale = ? WHERE id = ?", String(f.get("name")).slice(0, 80) || u.name, f.get("locale") === "en" ? "en" : "vi", u.id);
    return { ok: true };
  }
  if (intent === "password") {
    const row = await one<{ password_hash: string }>(d, "SELECT password_hash FROM users WHERE id = ?", u.id);
    if (!row || !(await verifyPassword(String(f.get("current")), row.password_hash))) return data({ error: "Mật khẩu hiện tại sai" }, { status: 400 });
    const pw = String(f.get("next"));
    const prob = passwordProblem(pw);
    if (prob) return data({ error: prob }, { status: 400 });
    if (pw !== String(f.get("confirm"))) return data({ error: "Nhập lại không khớp" }, { status: 400 });
    // đổi mật khẩu → đăng xuất mọi nơi, tạo phiên mới cho thiết bị này
    await d.batch([d.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(pw), u.id), d.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id)]);
    await audit(context, request, u.id, "user.password_change", "user", u.id);
    return data({ ok: true, message: "Đã đổi mật khẩu, các thiết bị khác đã bị đăng xuất" }, { headers: { "Set-Cookie": await createSession(context, request, u.id) } });
  }
  return data({ error: "?" }, { status: 400 });
}

export const meta = () => [{ title: "Tài khoản — CMS" }];

const ROLE_LABEL: Record<string, string> = { owner: "Chủ site", admin: "Quản trị", editor: "Biên tập", author: "Tác giả", sales: "Bán hàng", viewer: "Chỉ xem" };
function device(ua: string | null) {
  if (!ua) return "Thiết bị lạ";
  const os = /iPhone|iPad/.test(ua) ? "iPhone/iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Máy Mac" : "Thiết bị khác";
  const br = /Telegram/i.test(ua) ? "Telegram" : /Edg\//.test(ua) ? "Edge" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Firefox/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : "";
  return br ? `${os} · ${br}` : os;
}

export default function Account() {
  const { u, sessions } = useLoaderData<typeof loader>();
  useActionToast();
  return (
    <>
      <PageHead title="Tài khoản" />
      <div className="grid gap-3 sm:gap-6 lg:grid-cols-2">
        <Form method="post" className="card p-3.5 sm:p-4 grid gap-3">
          <input type="hidden" name="intent" value="profile" />
          <div className="min-w-0 truncate text-sm text-muted">{u.email} · {ROLE_LABEL[u.role] ?? u.role}</div>
          <label className="field">Tên hiển thị<input className="input" name="name" defaultValue={u.name} placeholder="Ví dụ: Nguyễn Văn An" /></label>
          <label className="field">Ngôn ngữ<Select label="Ngôn ngữ" name="locale" defaultValue={u.locale} options={[{ value: "vi", label: "Tiếng Việt" }, { value: "en", label: "English" }]} /></label>
          <button className="btn btn-primary min-h-11 w-full sm:w-auto sm:justify-self-start">Lưu</button>
        </Form>
        <Form method="post" className="card p-3.5 sm:p-4 grid gap-3">
          <input type="hidden" name="intent" value="password" />
          <h2 className="font-semibold">Đổi mật khẩu</h2>
          <label className="field">Mật khẩu hiện tại<input className="input" type="password" name="current" autoComplete="current-password" required /></label>
          <label className="field">Mật khẩu mới<input className="input" type="password" name="next" autoComplete="new-password" required minLength={10} placeholder="Ít nhất 10 ký tự, có chữ và số" /></label>
          <label className="field">Nhập lại mật khẩu mới<input className="input" type="password" name="confirm" autoComplete="new-password" required /></label>
          <button className="btn btn-primary min-h-11 w-full sm:w-auto sm:justify-self-start">Đổi mật khẩu</button>
        </Form>
      </div>
      <details className="mt-4 sm:mt-6 rounded-xl border border-line px-3">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Thiết bị đang đăng nhập ({sessions.length})</summary>
        <ul className="divide-y divide-dashed text-sm pb-1">{sessions.map((s, i) => <li key={i} className="py-2.5"><div>{device(s.user_agent)}</div><div className="text-xs text-muted">{fmtDate(s.created_at)}</div></li>)}</ul>
      </details>
    </>
  );
}
