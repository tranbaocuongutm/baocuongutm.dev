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

export default function Account() {
  const { u, sessions } = useLoaderData<typeof loader>();
  useActionToast();
  return (
    <>
      <PageHead title="Tài khoản của tôi" />
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
        <Form method="post" className="card p-3 sm:p-4 grid gap-3">
          <input type="hidden" name="intent" value="profile" />
          <div className="text-sm text-muted font-bold">{u.email} · {u.role}</div>
          <label className="field">Tên hiển thị<input className="input" name="name" defaultValue={u.name} /></label>
          <label className="field">Ngôn ngữ giao diện<Select label="Ngôn ngữ giao diện" name="locale" defaultValue={u.locale} options={[{ value: "vi", label: "Tiếng Việt" }, { value: "en", label: "English" }]} /></label>
          <button className="btn btn-primary justify-self-start">Lưu</button>
        </Form>
        <Form method="post" className="card p-3 sm:p-4 grid gap-3">
          <input type="hidden" name="intent" value="password" />
          <label className="field">Mật khẩu hiện tại<input className="input" type="password" name="current" autoComplete="current-password" required /></label>
          <label className="field">Mật khẩu mới<input className="input" type="password" name="next" autoComplete="new-password" required minLength={10} /></label>
          <label className="field">Nhập lại<input className="input" type="password" name="confirm" autoComplete="new-password" required /></label>
          <button className="btn btn-primary justify-self-start">Đổi mật khẩu</button>
        </Form>
      </div>
      <h2 className="font-semibold text-lg mt-5 sm:mt-8 mb-2">Phiên đăng nhập đang hoạt động</h2>
      <ul className="card divide-y divide-dashed text-sm">{sessions.map((s, i) => <li key={i} className="p-3">{fmtDate(s.created_at)} · {s.ip ?? "?"} · <span className="text-muted">{s.user_agent}</span></li>)}</ul>
    </>
  );
}
