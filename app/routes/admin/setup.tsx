// /admin/setup?t=<nonce> — chủ site tự đặt mật khẩu web qua link một lần do bot Telegram gửi (/matkhau).
// Cũng dùng để đặt lại mật khẩu cho quản trị viên đã liên kết (bot /matkhau, nút "Quên mật khẩu" ở trang đăng nhập, Mini App).
// Link gửi vào chat riêng của quản trị viên; dùng một lần, hết hạn 15 phút.
import { Form, data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";
import type { Route } from "./+types/setup";
import { createSession, hashPassword, passwordProblem } from "~/lib/auth.server";
import { audit, db, now, one, run, uid } from "~/lib/db.server";
import { cfContext } from "~/lib/context";
import { mutateTg, tgApi, tgEsc } from "~/lib/telegram.server";
import { consumePwLink, findPwLink } from "~/lib/pw-link.server";
import { BRAND } from "~/lib/brand";

type Who = { mode: "reset"; chat: number; user: { id: string; email: string; name: string } } | { mode: "create"; chat: number; name: string };

/** Link hợp lệ → reset (tài khoản Telegram đã liên kết tài khoản web) hoặc create (chủ site chưa có tài khoản web) */
async function who(context: Route.LoaderArgs["context"], t: string): Promise<Who | null> {
  const { env } = context.get(cfContext);
  const f = await findPwLink(env, t);
  if (!f) return null;
  const { admin } = f;
  if (admin.userId) {
    const u = await one<{ id: string; email: string; name: string; status: string }>(db(context), "SELECT id, email, name, status FROM users WHERE id = ?", admin.userId);
    if (u && u.status === "active") return { mode: "reset", chat: admin.id, user: u };
  }
  return admin.role === "owner" ? { mode: "create", chat: admin.id, name: admin.name ?? "" } : null;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const t = new URL(request.url).searchParams.get("t") ?? "";
  const w = await who(context, t);
  if (!w) return { valid: false as const };
  return w.mode === "reset"
    ? { valid: true as const, t, reset: true, email: w.user.email, name: w.user.name }
    : { valid: true as const, t, reset: false, email: "", name: w.name };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { env } = context.get(cfContext);
  const f = await request.formData();
  const t = String(f.get("t") ?? "");
  const w = await who(context, t);
  if (!w) return data({ error: "Link không hợp lệ hoặc đã hết hạn. Gõ /matkhau trong bot để lấy link mới." }, { status: 400 });
  const pw = String(f.get("password") ?? "");
  const prob = passwordProblem(pw);
  if (prob) return data({ error: prob }, { status: 400 });
  if (pw !== String(f.get("again") ?? "")) return data({ error: "Hai lần nhập mật khẩu không khớp." }, { status: 400 });
  let email = "", name = "";
  if (w.mode === "create") {
    email = String(f.get("email") ?? "").trim().toLowerCase().slice(0, 160);
    name = String(f.get("name") ?? "").trim().slice(0, 80) || "Chủ site";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return data({ error: "Email không hợp lệ." }, { status: 400 });
  }
  // Dùng link ngay (một lần) trước khi ghi, tránh bấm gửi hai lần
  if (!(await consumePwLink(env, t))) return data({ error: "Link đã được dùng. Gõ /matkhau để lấy link mới." }, { status: 400 });

  const d = db(context);
  const hash = await hashPassword(pw);
  let id: string, created = false;
  if (w.mode === "reset") {
    id = w.user.id; email = w.user.email;
    // Chỉ đổi mật khẩu, giữ nguyên vai trò
    await d.batch([d.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").bind(hash, now(), id), d.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id)]);
  } else {
    const ex = await one<{ id: string }>(d, "SELECT id FROM users WHERE email = ?", email);
    id = ex?.id ?? uid("u_"); created = !ex;
    if (ex) await run(d, "UPDATE users SET password_hash = ?, role = 'owner', status = 'active', name = ?, updated_at = ? WHERE id = ?", hash, name, now(), id);
    else await run(d, "INSERT INTO users (id, email, name, role, password_hash) VALUES (?,?,?, 'owner', ?)", id, email, name, hash);
    await run(d, "DELETE FROM sessions WHERE user_id = ?", id);
    await mutateTg(env, (cur) => ({ admins: (cur.admins ?? []).map((a) => (a.id === w.chat ? { ...a, userId: id } : a)) }));
  }
  await audit(context, request, id, created ? "user.create" : "user.password_reset", "user", id, { via: "telegram" });
  await tgApi(env, "sendMessage", { chat_id: w.chat, parse_mode: "HTML", text: `Đã ${created ? "tạo tài khoản và đặt" : "đặt lại"} mật khẩu web cho <b>${tgEsc(email)}</b>. Các thiết bị khác đã bị đăng xuất. Nếu không phải bạn, gõ /matkhau ngay để đổi lại.` }).catch(() => null);
  const cookie = await createSession(context, request, id);
  throw redirect("/admin", { headers: { "Set-Cookie": cookie } });
}

export const meta = () => [{ title: "Đặt mật khẩu quản trị" }, { name: "robots", content: "noindex" }];

export default function Setup() {
  const d = useLoaderData<typeof loader>();
  const a = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";
  return (
    <main className="min-h-dvh grid place-items-center bg-paper px-4 py-10">
      <div className="card w-full max-w-sm p-6 grid gap-4">
        <div className="flex items-center gap-2 font-bold"><img src={BRAND.logo} alt="" className="size-7 rounded-lg" /> {d.valid && d.reset ? "Đặt lại mật khẩu" : "Đặt mật khẩu quản trị"}</div>
        {!d.valid ? (
          <p className="text-sm text-muted">Link không hợp lệ, đã dùng hoặc đã hết hạn. Mở bot Telegram và gõ <b>/matkhau</b> để lấy link mới.</p>
        ) : (
          <Form method="post" className="grid gap-3">
            <input type="hidden" name="t" value={d.t} />
            {d.reset ? (
              <>
                <p className="text-sm text-muted">Tài khoản: <b>{d.email}</b></p>
                <input type="hidden" name="email" value={d.email} autoComplete="username" />
              </>
            ) : (
              <>
                <label className="field">Email đăng nhập<input className="input" type="email" name="email" required autoComplete="username" defaultValue={d.email} /></label>
                <label className="field">Tên hiển thị<input className="input" name="name" defaultValue={d.name} autoComplete="name" /></label>
              </>
            )}
            <label className="field">Mật khẩu mới<input className="input" type="password" name="password" required minLength={10} autoComplete="new-password" /></label>
            <label className="field">Nhập lại<input className="input" type="password" name="again" required minLength={10} autoComplete="new-password" /></label>
            <p className="text-xs text-muted">Tối thiểu 10 ký tự, có cả chữ và số. Link chỉ dùng được một lần.</p>
            {a?.error && <p className="text-sm text-red-600">{a.error}</p>}
            <button className="btn btn-primary" disabled={busy}>{busy ? "Đang lưu…" : "Lưu và đăng nhập"}</button>
          </Form>
        )}
      </div>
    </main>
  );
}
