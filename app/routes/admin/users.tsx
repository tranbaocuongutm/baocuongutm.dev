import { Form, useLoaderData, data } from "react-router";
import type { Route } from "./+types/users";
import { hashPassword, listUsers, passwordProblem, requirePerm } from "~/lib/auth.server";
import { audit, db, now, one, run, uid } from "~/lib/db.server";
import { ROLES } from "~/lib/perms";
import { PageHead, fmtDate, useActionToast } from "~/components/admin/ui";
import { Select } from "~/components/ui";
import { Icon } from "~/components/admin/icons";

export async function loader({ context }: Route.LoaderArgs) {
  const me = requirePerm(context, "users.manage");
  return { users: await listUsers(context), me };
}

export async function action({ request, context }: Route.ActionArgs) {
  const me = requirePerm(context, "users.manage");
  const f = await request.formData();
  const intent = String(f.get("intent"));
  const d = db(context);
  const role = String(f.get("role") ?? "author");
  if (!(ROLES as readonly string[]).includes(role)) return data({ error: "Vai trò sai" }, { status: 400 });
  // chỉ owner mới cấp/đổi quyền owner
  if (role === "owner" && me.role !== "owner") return data({ error: "Chỉ owner mới cấp quyền owner." }, { status: 403 });

  if (intent === "create") {
    const email = String(f.get("email") ?? "").trim().toLowerCase();
    const pw = String(f.get("password") ?? "");
    const prob = passwordProblem(pw);
    if (!/^[^@\s]+@[^@\s]+$/.test(email)) return data({ error: "Email sai" }, { status: 400 });
    if (prob) return data({ error: prob }, { status: 400 });
    if (await one(d, "SELECT 1 FROM users WHERE email = ?", email)) return data({ error: "Email đã tồn tại" }, { status: 400 });
    const id = uid("u_");
    await run(d, "INSERT INTO users (id, email, name, role, password_hash) VALUES (?,?,?,?,?)", id, email, String(f.get("name") ?? email).slice(0, 80), role, await hashPassword(pw));
    await audit(context, request, me.id, "user.create", "user", id, { role });
    return { ok: true, message: "Đã tạo tài khoản" };
  }
  const id = String(f.get("id"));
  const target = await one<{ role: string }>(d, "SELECT role FROM users WHERE id = ?", id);
  if (!target) return data({ error: "Không thấy" }, { status: 404 });
  if (target.role === "owner" && me.role !== "owner") return data({ error: "Không thể sửa owner." }, { status: 403 });
  if (id === me.id && intent !== "update") return data({ error: "Không tự khoá chính mình." }, { status: 400 });
  if (intent === "update") {
    if (id === me.id && role !== me.role) return data({ error: "Không tự đổi vai trò của mình." }, { status: 400 });
    await run(d, "UPDATE users SET role = ?, name = ?, updated_at = ? WHERE id = ?", role, String(f.get("name")).slice(0, 80), now(), id);
  } else if (intent === "toggle") {
    await d.batch([
      d.prepare("UPDATE users SET status = CASE status WHEN 'active' THEN 'disabled' ELSE 'active' END WHERE id = ?").bind(id),
      d.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id),
    ]);
  } else if (intent === "reset") {
    const pw = String(f.get("password") ?? "");
    const prob = passwordProblem(pw);
    if (prob) return data({ error: prob }, { status: 400 });
    await d.batch([
      d.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(pw), id),
      d.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id),
    ]);
  }
  await audit(context, request, me.id, `user.${intent}`, "user", id);
  return { ok: true };
}

export const meta = () => [{ title: "Người dùng — CMS" }];

const ROLE_LABEL: Record<string, string> = { owner: "Chủ site", admin: "Quản trị", editor: "Biên tập", author: "Tác giả", sales: "Bán hàng", viewer: "Chỉ xem" };
const roleOpts = (rs: readonly string[]) => rs.map((r) => ({ value: r, label: ROLE_LABEL[r] ?? r }));

export default function Users() {
  const { users, me } = useLoaderData<typeof loader>();
  useActionToast();
  return (
    <>
      <PageHead title="Người dùng" />
      <div className="grid gap-3 mb-4 sm:mb-6">
        {users.map((u) => (
          <div key={u.id + u.role + u.status} className="card p-3.5 sm:p-4 grid gap-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="min-w-0 max-w-full truncate text-sm text-muted">{u.email}</span>
              <span className={`badge ${u.status === "active" ? "text-success" : "text-danger"}`}>{u.status === "active" ? "Đang dùng" : "Đã khoá"}</span>
              <span className="w-full text-xs text-muted">Đăng nhập gần nhất: {u.last_login_at ? fmtDate(u.last_login_at) : "chưa lần nào"}</span>
            </div>
            <Form method="post" className="grid gap-2 sm:grid-cols-[1fr_12rem_auto] sm:items-center">
              <input type="hidden" name="id" value={u.id} />
              <input className="input" name="name" defaultValue={u.name} aria-label="Tên" placeholder="Tên hiển thị" />
              <Select label="Quyền" name="role" defaultValue={u.role} options={roleOpts(ROLES.filter((r) => r !== "owner" || me.role === "owner" || u.role === "owner"))} />
              <button className="btn btn-sm min-h-11" name="intent" value="update">Lưu</button>
            </Form>
            {u.id !== me.id && (
              <div className="flex flex-wrap gap-2">
                <Form method="post"><input type="hidden" name="id" value={u.id} /><input type="hidden" name="role" value={u.role} /><button className="btn btn-sm min-h-11" name="intent" value="toggle">{u.status === "active" ? "Khoá tài khoản" : "Mở lại"}</button></Form>
                <Form method="post" onSubmit={(e) => { const p = prompt("Mật khẩu mới (ít nhất 10 ký tự, có chữ và số):"); if (!p) e.preventDefault(); else (e.currentTarget.elements.namedItem("password") as HTMLInputElement).value = p; }}>
                  <input type="hidden" name="id" value={u.id} /><input type="hidden" name="role" value={u.role} /><input type="hidden" name="password" />
                  <button className="btn btn-sm min-h-11" name="intent" value="reset">Đổi mật khẩu</button>
                </Form>
              </div>
            )}
          </div>
        ))}
      </div>
      <Form method="post" className="card p-3.5 sm:p-4 grid gap-3 sm:grid-cols-2">
        <input type="hidden" name="intent" value="create" />
        <h2 className="font-semibold text-lg sm:col-span-2">Thêm người mới</h2>
        <label className="field">Tên<input className="input" name="name" required placeholder="Ví dụ: Nguyễn Văn An" /></label>
        <label className="field">Email<input className="input" name="email" type="email" required placeholder="an@gmail.com" autoCapitalize="none" /></label>
        <label className="field">Mật khẩu tạm<input className="input" name="password" type="password" autoComplete="new-password" required minLength={10} placeholder="Ít nhất 10 ký tự, có chữ và số" /></label>
        <label className="field">Quyền<Select label="Quyền" name="role" defaultValue="author" options={roleOpts(ROLES.filter((r) => r !== "owner" || me.role === "owner"))} /></label>
        <button className="btn btn-primary min-h-11 sm:col-span-2 sm:justify-self-start"><Icon name="plus" size={16} /> Thêm người</button>
      </Form>
      <details className="mt-4 sm:mt-6 rounded-xl border border-line px-3 text-sm text-muted">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-ink">Mỗi quyền làm được gì?</summary>
        <ul className="grid gap-1 pb-3">
          <li><b>Chủ site, Quản trị</b>: làm được mọi việc.</li>
          <li><b>Biên tập</b>: sửa nội dung, ảnh, xem khách hàng.</li>
          <li><b>Tác giả</b>: viết bài của mình rồi gửi duyệt.</li>
          <li><b>Bán hàng</b>: chăm sóc khách hàng.</li>
          <li><b>Chỉ xem</b>: chỉ xem, không sửa.</li>
        </ul>
      </details>
    </>
  );
}
