// /admin/setup?t=<nonce> — chủ site tự đặt mật khẩu web qua link một lần do bot Telegram gửi (/matkhau).
// Link chỉ tạo được từ chat Telegram của chủ site đã liên kết; dùng một lần, hết hạn 15 phút.
import { Form, data, redirect, useActionData, useLoaderData, useNavigation } from "react-router";
import type { Route } from "./+types/setup";
import { createSession, hashPassword, passwordProblem } from "~/lib/auth.server";
import { audit, db, now, one, run, uid } from "~/lib/db.server";
import { cfContext } from "~/lib/context";
import { mutateTg, tgConfig, tgEsc, tgNotify } from "~/lib/telegram.server";
import { BRAND } from "~/lib/brand";

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function check(env: Env, t: string) {
  const cfg = await tgConfig(env);
  const s = cfg.setup;
  if (!t || !s || s.exp < now() || !same(s.nonce, t)) return null;
  return { setup: s, owner: cfg.admins?.find((a) => a.id === s.chat && a.role === "owner") ?? null };
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const { env } = context.get(cfContext);
  const t = new URL(request.url).searchParams.get("t") ?? "";
  const ok = await check(env, t);
  if (!ok?.owner) return { valid: false as const };
  const linked = ok.owner.userId ? await one<{ email: string; name: string }>(db(context), "SELECT email, name FROM users WHERE id = ?", ok.owner.userId) : null;
  return { valid: true as const, t, email: linked?.email ?? "", name: linked?.name ?? ok.owner.name ?? "" };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { env } = context.get(cfContext);
  const f = await request.formData();
  const t = String(f.get("t") ?? "");
  const ok = await check(env, t);
  if (!ok?.owner) return data({ error: "Link không hợp lệ hoặc đã hết hạn. Gõ /matkhau trong bot để lấy link mới." }, { status: 400 });
  const email = String(f.get("email") ?? "").trim().toLowerCase().slice(0, 160);
  const name = String(f.get("name") ?? "").trim().slice(0, 80) || "Chủ site";
  const pw = String(f.get("password") ?? "");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return data({ error: "Email không hợp lệ." }, { status: 400 });
  const prob = passwordProblem(pw);
  if (prob) return data({ error: prob }, { status: 400 });
  if (pw !== String(f.get("again") ?? "")) return data({ error: "Hai lần nhập mật khẩu không khớp." }, { status: 400 });
  // Dùng link ngay (một lần) trước khi ghi, tránh bấm gửi hai lần
  let consumed = false;
  await mutateTg(env, (cur) => (cur.setup && same(cur.setup.nonce, t) ? ((consumed = true), { setup: undefined }) : null));
  if (!consumed) return data({ error: "Link đã được dùng. Gõ /matkhau để lấy link mới." }, { status: 400 });

  const d = db(context);
  const hash = await hashPassword(pw);
  const ex = await one<{ id: string }>(d, "SELECT id FROM users WHERE email = ?", email);
  const id = ex?.id ?? uid("u_");
  if (ex) await run(d, "UPDATE users SET password_hash = ?, role = 'owner', status = 'active', name = ?, updated_at = ? WHERE id = ?", hash, name, now(), id);
  else await run(d, "INSERT INTO users (id, email, name, role, password_hash) VALUES (?,?,?, 'owner', ?)", id, email, name, hash);
  await run(d, "DELETE FROM sessions WHERE user_id = ?", id);
  const chat = ok.setup.chat;
  await mutateTg(env, (cur) => ({ admins: (cur.admins ?? []).map((a) => (a.id === chat ? { ...a, userId: id } : a)) }));
  await audit(context, request, id, ex ? "user.password_reset" : "user.create", "user", id, { via: "telegram-setup" });
  await tgNotify(env, "login", `🔑 Đã ${ex ? "đặt lại" : "tạo"} mật khẩu web cho <b>${tgEsc(email)}</b>. Nếu không phải bạn, gõ /matkhau ngay để đổi lại.`).catch(() => false);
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
        <div className="flex items-center gap-2 font-bold"><img src={BRAND.logo} alt="" className="size-7 rounded-lg" /> Đặt mật khẩu quản trị</div>
        {!d.valid ? (
          <p className="text-sm text-muted">Link không hợp lệ, đã dùng hoặc đã hết hạn. Mở bot Telegram và gõ <b>/matkhau</b> để lấy link mới.</p>
        ) : (
          <Form method="post" className="grid gap-3">
            <input type="hidden" name="t" value={d.t} />
            <label className="field">Email đăng nhập<input className="input" type="email" name="email" required autoComplete="username" defaultValue={d.email} /></label>
            <label className="field">Tên hiển thị<input className="input" name="name" defaultValue={d.name} autoComplete="name" /></label>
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
