// Hộp thư: mọi thư đến (Email Routing) và thư đi (Email Sending) của CMS
import { Form, Link, useLoaderData, useSearchParams, data } from "react-router";
import type { Route } from "./+types/inbox";
import { requirePerm } from "~/lib/auth.server";
import { all, audit, db, env, one, run, uid } from "~/lib/db.server";
import { requireModule } from "~/lib/site.server";
import { emailSettings, sendMail } from "~/lib/email.server";
import { can } from "~/lib/perms";
import { PageHead, fmtDate, useActionToast } from "~/components/admin/ui";
import { Icon } from "~/components/admin/icons";

type Msg = { id: string; direction: "in" | "out"; contact_id: string | null; contact: string | null; from_addr: string; to_addr: string; subject: string; text_body: string; message_id: string | null; status: string; error: string | null; is_read: number; created_at: number };

export async function loader({ request, context }: Route.LoaderArgs) {
  const u = requirePerm(context, "crm.read");
  await requireModule(context, "email");
  const sp = new URL(request.url).searchParams;
  const box = ["in", "out", "spam"].includes(sp.get("box") ?? "") ? sp.get("box")! : "in";
  const q = (sp.get("q") ?? "").trim().slice(0, 80);
  const where = box === "spam" ? "m.status = 'spam'" : box === "out" ? "m.direction = 'out'" : "m.direction = 'in' AND m.status != 'spam'";
  const d = db(context);
  const [msgs, counts, settings] = await Promise.all([
    all<Msg>(d, `SELECT m.*, c.name contact FROM email_messages m LEFT JOIN crm_contacts c ON c.id = m.contact_id
      WHERE ${where} ${q ? "AND (m.subject LIKE ?1 OR m.from_addr LIKE ?1 OR m.to_addr LIKE ?1 OR m.text_body LIKE ?1)" : ""}
      ORDER BY m.created_at DESC LIMIT 100`, ...(q ? [`%${q}%`] : [])),
    one<{ unread: number; failed: number }>(d, "SELECT SUM(direction='in' AND is_read=0 AND status!='spam') unread, SUM(status='failed') failed FROM email_messages"),
    emailSettings(env(context)),
  ]);
  const sel = sp.get("id") ? msgs.find((m) => m.id === sp.get("id")) ?? await one<Msg>(d, "SELECT m.*, c.name contact FROM email_messages m LEFT JOIN crm_contacts c ON c.id = m.contact_id WHERE m.id = ?", sp.get("id")) : null;
  if (sel && !sel.is_read) await run(d, "UPDATE email_messages SET is_read = 1 WHERE id = ?", sel.id);
  return { box, q, msgs, sel, unread: counts?.unread ?? 0, failed: counts?.failed ?? 0, from: settings?.fromAddress ?? "", canWrite: can(u.role, "crm.write") };
}

export async function action({ request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "crm.write");
  await requireModule(context, "email");
  const f = await request.formData();
  const intent = String(f.get("intent"));
  const id = String(f.get("id") ?? "");
  const d = db(context);
  if (intent === "reply") {
    const m = await one<Msg>(d, "SELECT * FROM email_messages WHERE id = ? AND direction = 'in'", id);
    const text = String(f.get("text") ?? "").trim().slice(0, 20_000);
    if (!m || !text) return data({ error: "Thiếu nội dung" }, { status: 400 });
    const s = await emailSettings(env(context));
    if (!s) return data({ error: "Extension Email đang tắt" }, { status: 400 });
    const r = await sendMail(env(context), s, { to: m.from_addr, subject: m.subject.startsWith("Re:") ? m.subject : `Re: ${m.subject}`, text, inReplyTo: m.message_id, contactId: m.contact_id, userId: u.id });
    if (m.contact_id) await run(d, "INSERT INTO crm_activities (id, contact_id, kind, content, user_id) VALUES (?,?, 'email', ?, ?)", uid("ac_"), m.contact_id, `↩ Re: ${m.subject}\n\n${text.slice(0, 2000)}`, u.id);
    await audit(context, request, u.id, "email.reply", "email", id);
    return r.ok ? { ok: true, message: "Đã gửi trả lời" } : data({ error: `Gửi lỗi: ${r.error}` }, { status: 502 });
  }
  if (intent === "spam" || intent === "not-spam") {
    await run(d, "UPDATE email_messages SET status = ? WHERE id = ? AND direction = 'in'", intent === "spam" ? "spam" : "received", id);
    return { ok: true, message: intent === "spam" ? "Đã chuyển vào thư rác" : "Đã đưa về hộp thư" };
  }
  if (intent === "delete") {
    await run(d, "DELETE FROM email_messages WHERE id = ?", id);
    await audit(context, request, u.id, "email.delete", "email", id);
    return { ok: true, message: "Đã xoá thư" };
  }
  return data({ error: "?" }, { status: 400 });
}

export const meta = () => [{ title: "Hộp thư — CMS" }];

export default function Inbox() {
  const { box, q, msgs, sel, unread, failed, from, canWrite } = useLoaderData<typeof loader>();
  const [sp] = useSearchParams();
  useActionToast();
  const link = (extra: Record<string, string | null>) => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(extra)) v === null ? n.delete(k) : n.set(k, v);
    return `?${n}`;
  };
  return (
    <>
      <PageHead title="Hộp thư">
        <span className="text-sm text-muted">Nhận & gửi qua <b className="font-medium text-ink">{from || "—"}</b></span>
      </PageHead>
      <div className="mb-3 sm:mb-4 flex flex-wrap items-center gap-3">
        <div className="seg">
          {([["in", `Thư đến${unread ? ` (${unread})` : ""}`], ["out", `Đã gửi${failed ? ` · ${failed} lỗi` : ""}`], ["spam", "Thư rác"]] as const).map(([k, l]) => (
            <Link key={k} to={`?box=${k}`} className={`rounded-lg px-3 py-1 text-[13px] font-medium ${box === k ? "bg-paper shadow-sm" : "text-ink/80"}`}>{l}</Link>
          ))}
        </div>
        <Form className="w-full sm:ml-auto sm:w-64"><input type="hidden" name="box" value={box} /><input className="input" type="search" enterKeyHint="search" name="q" defaultValue={q} placeholder="Tìm thư…" /></Form>
      </div>
      <div className="grid gap-3 sm:gap-4 lg:grid-cols-[380px_1fr]">
        <div className={`card overflow-y-auto lg:max-h-[70dvh] ${sel ? "max-lg:hidden" : ""}`}>
          {msgs.map((m) => (
            <Link key={m.id} to={link({ id: m.id })} className={`block border-t border-line px-3 sm:px-4 py-3 first:border-t-0 ${sel?.id === m.id ? "bg-accent/10" : "hover:bg-fill/50"}`}>
              <div className="flex items-center gap-2">
                {m.direction === "in" && !m.is_read && <span className="size-2 shrink-0 rounded-full bg-accent" />}
                <span className={`flex-1 truncate text-sm ${m.is_read ? "" : "font-semibold"}`}>{m.direction === "in" ? (m.contact ?? m.from_addr) : <><Icon name="send" size={13} className="inline -mt-0.5 mr-1 text-muted" />{m.to_addr}</>}</span>
                <span className="shrink-0 text-xs text-muted">{fmtDate(m.created_at)}</span>
              </div>
              <div className="truncate text-sm">{m.subject}</div>
              <div className="truncate text-xs text-muted">{m.status === "failed" ? <span className="text-danger">Gửi lỗi: {m.error}</span> : m.text_body.slice(0, 120)}</div>
            </Link>
          ))}
          {!msgs.length && <div className="grid place-items-center gap-2 p-7 sm:p-12 text-center text-muted"><Icon name="mail" size={28} />Chưa có thư.</div>}
        </div>
        <div className={`card p-4 sm:p-6 lg:min-h-[50dvh] ${sel ? "" : "max-lg:hidden"}`}>
          {sel && <Link to={link({ id: null })} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-accent lg:hidden"><Icon name="chevronLeft" size={16} /> Hộp thư</Link>}
          {!sel ? <p className="py-12 sm:py-20 text-center text-muted">Chọn một thư để đọc.</p> : (
            <article className="grid gap-3 sm:gap-4">
              <header>
                <h2 className="text-xl font-semibold tracking-tight">{sel.subject}</h2>
                <div className="mt-1 text-sm text-muted">
                  {sel.direction === "in" ? <>Từ <b className="font-medium text-ink">{sel.from_addr}</b> tới {sel.to_addr}</> : <>Gửi tới <b className="font-medium text-ink">{sel.to_addr}</b></>} · {fmtDate(sel.created_at)}
                  {sel.contact_id && <> · <Link className="text-accent hover:underline" to={`/admin/crm/${sel.contact_id}`}>Hồ sơ khách: {sel.contact}</Link></>}
                </div>
              </header>
              <pre className="whitespace-pre-wrap rounded-xl bg-fill/50 p-3 sm:p-4 font-sans text-[15px] leading-relaxed">{sel.text_body || "(trống)"}</pre>
              {canWrite && (
                <div className="flex flex-wrap gap-2">
                  {sel.direction === "in" && <Form method="post"><input type="hidden" name="id" value={sel.id} /><button className="btn btn-sm" name="intent" value={sel.status === "spam" ? "not-spam" : "spam"}>{sel.status === "spam" ? "Không phải thư rác" : "Đánh dấu rác"}</button></Form>}
                  <Form method="post" onSubmit={(e) => { if (!confirm("Xoá thư này?")) e.preventDefault(); }}><input type="hidden" name="id" value={sel.id} /><button className="btn btn-sm btn-danger" name="intent" value="delete">Xoá</button></Form>
                </div>
              )}
              {canWrite && sel.direction === "in" && sel.status !== "spam" && (
                <Form method="post" className="grid gap-2 border-t border-line pt-3 sm:pt-4" onSubmit={(e) => setTimeout(() => (e.target as HTMLFormElement).reset())}>
                  <input type="hidden" name="id" value={sel.id} />
                  <label className="field">Trả lời {sel.from_addr}<textarea className="input" name="text" rows={6} required placeholder="Nội dung trả lời…" /></label>
                  <button className="btn btn-primary justify-self-start" name="intent" value="reply"><Icon name="mail" size={16} /> Gửi trả lời</button>
                </Form>
              )}
            </article>
          )}
        </div>
      </div>
    </>
  );
}
