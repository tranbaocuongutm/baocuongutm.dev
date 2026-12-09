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

export default function Users() {
  const { users, me } = useLoaderData<typeof loader>();
  useActionToast();
  return (
    <>
      <PageHead title="Người dùng & phân quyền" />
      <div className="card overflow-x-auto mb-4 sm:mb-6">
        <table className="table">
          <thead><tr><th>Người dùng</th><th>Vai trò</th><th>Trạng thái</th><th>Đăng nhập cuối</th><th></th></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id + u.role + u.status}>
                <td colSpan={2}>
                  <Form method="post" className="flex gap-2 items-center">
                    <input type="hidden" name="id" value={u.id} />
                    <input className="input !w-44" name="name" defaultValue={u.name} />
                    <span className="text-sm text-muted w-52 truncate">{u.email}</span>
                    <Select label="Vai trò" name="role" defaultValue={u.role} wrapClassName="w-32" options={ROLES.filter((r) => r !== "owner" || me.role === "owner" || u.role === "owner")} />
                    <button className="btn btn-sm" name="intent" value="update">Lưu</button>
                  </Form>
                </td>
                <td data-label="Trạng thái"><span className={`badge ${u.status === "active" ? "text-success" : "text-danger"}`}>{u.status}</span></td>
                <td data-label="Đăng nhập cuối" className="text-sm">{fmtDate(u.last_login_at)}</td>
                <td>
                  {u.id !== me.id && (
                    <div className="flex gap-1">
                      <Form method="post"><input type="hidden" name="id" value={u.id} /><input type="hidden" name="role" value={u.role} /><button className="btn btn-sm" name="intent" value="toggle">{u.status === "active" ? "Khoá" : "Mở"}</button></Form>
                      <Form method="post" className="flex gap-1" onSubmit={(e) => { const p = prompt("Mật khẩu mới (≥10 ký tự, có chữ và số):"); if (!p) e.preventDefault(); else (e.currentTarget.elements.namedItem("password") as HTMLInputElement).value = p; }}>
                        <input type="hidden" name="id" value={u.id} /><input type="hidden" name="role" value={u.role} /><input type="hidden" name="password" />
                        <button className="btn btn-sm" name="intent" value="reset">Đặt lại MK</button>
                      </Form>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Form method="post" className="card p-3 sm:p-4 grid gap-3 sm:grid-cols-5 items-end">
        <input type="hidden" name="intent" value="create" />
        <label className="field">Tên<input className="input" name="name" required /></label>
        <label className="field">Email<input className="input" name="email" type="email" required /></label>
        <label className="field">Mật khẩu tạm<input className="input" name="password" type="password" autoComplete="new-password" required minLength={10} /></label>
        <label className="field">Vai trò<Select label="Vai trò" name="role" defaultValue="author" options={ROLES.filter((r) => r !== "owner" || me.role === "owner")} /></label>
        <button className="btn btn-primary"><Icon name="plus" size={16} /> Thêm người</button>
      </Form>
      <div className="mt-4 sm:mt-6 text-sm text-muted grid gap-1">
        <p><b>owner/admin</b>: toàn quyền · <b>editor</b>: nội dung, poster, media, xem CRM · <b>author</b>: viết bài của mình (gửi duyệt) · <b>sales</b>: CRM · <b>viewer</b>: chỉ xem.</p>
      </div>
    </>
  );
}
