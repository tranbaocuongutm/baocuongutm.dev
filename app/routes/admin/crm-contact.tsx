import { parseVN } from "~/lib/time";
import { DateTimeInput } from "~/components/ui";
import { Form, Link, redirect, useLoaderData, data, useFetcher } from "react-router";
import { useState } from "react";
import type { Route } from "./+types/crm-contact";
import { requirePerm } from "~/lib/auth.server";
import { all, audit, db, env, json, now, one, run, uid } from "~/lib/db.server";
import { emailSettings, sendMail } from "~/lib/email.server";
import { can } from "~/lib/perms";
import { PageHead, Status, fmtDate, fmtVnd, useActionToast } from "~/components/admin/ui";
import { useAi } from "~/components/admin/AiPanel";
import { actions, useAppDispatch } from "~/store";
import { Select } from "~/components/ui";
import { Icon } from "~/components/admin/icons";
import { statusLabel } from "~/lib/status";

type Contact = { id: string; name: string; email: string | null; phone: string | null; company: string | null; source: string; stage: string; tags: string; owner_id: string | null; notes: string | null; ai_summary: string | null; created_at: number; updated_at: number };

export async function loader({ params, context }: Route.LoaderArgs) {
  const u = requirePerm(context, "crm.read");
  const d = db(context);
  const c = await one<Contact>(d, "SELECT * FROM crm_contacts WHERE id = ?", params.id);
  if (!c) throw new Response("Not found", { status: 404 });
  const [deals, acts, users, mails, es] = await Promise.all([
    all<{ id: string; title: string; value: number; stage: string; expected_close: number | null }>(d, "SELECT * FROM crm_deals WHERE contact_id = ? ORDER BY created_at DESC", c.id),
    all<{ id: string; kind: string; content: string; due_at: number | null; done: number; created_at: number; user: string | null }>(d,
      "SELECT a.*, u.name user FROM crm_activities a LEFT JOIN users u ON u.id = a.user_id WHERE contact_id = ? ORDER BY a.created_at DESC LIMIT 100", c.id),
    all<{ id: string; name: string }>(d, "SELECT id, name FROM users WHERE status='active' ORDER BY name"),
    all<{ id: string; direction: string; subject: string; text_body: string; status: string; created_at: number; message_id: string | null }>(d,
      "SELECT id, direction, subject, text_body, status, created_at, message_id FROM email_messages WHERE contact_id = ? ORDER BY created_at DESC LIMIT 30", c.id),
    emailSettings(env(context)),
  ]);
  return { c: { ...c, tags: json<string[]>(c.tags, []) }, deals, acts, users, mails, emailOn: !!es, canWrite: can(u.role, "crm.write"), canAi: can(u.role, "ai.use") };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "crm.write");
  const d = db(context);
  const f = await request.formData();
  const intent = String(f.get("intent"));
  const id = params.id;
  const s = (k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);
  switch (intent) {
    case "update": {
      const stage = s("stage");
      if (!["lead", "contacted", "qualified", "customer", "churned"].includes(stage)) return data({ error: "Sai giai đoạn" }, { status: 400 });
      const tags = s("tags").split(",").map((t) => t.trim()).filter(Boolean).slice(0, 15);
      await run(d, "UPDATE crm_contacts SET name=?, email=?, phone=?, company=?, source=?, stage=?, tags=?, owner_id=?, notes=?, updated_at=? WHERE id=?",
        s("name", 120) || "?", s("email").toLowerCase() || null, s("phone", 30) || null, s("company", 160) || null, s("source", 40) || "manual",
        stage, JSON.stringify(tags), s("owner_id") || null, s("notes", 10_000) || null, now(), id);
      break;
    }
    case "activity": {
      const kind = s("kind");
      if (!["note", "call", "email", "meeting", "task"].includes(kind) || !s("content")) return data({ error: "Thiếu nội dung" }, { status: 400 });
      const due = s("due_at");
      await run(d, "INSERT INTO crm_activities (id, contact_id, kind, content, due_at, user_id) VALUES (?,?,?,?,?,?)", uid("ac_"), id, kind, s("content", 5000),
        parseVN(due), u.id);
      await run(d, "UPDATE crm_contacts SET updated_at = ?, stage = CASE WHEN stage = 'lead' AND ? IN ('call','email','meeting') THEN 'contacted' ELSE stage END WHERE id = ?", now(), kind, id);
      break;
    }
    case "toggle-task":
      await run(d, "UPDATE crm_activities SET done = 1 - done WHERE id = ? AND contact_id = ?", s("aid"), id);
      break;
    case "deal": {
      const title = s("title", 160);
      if (!title) return data({ error: "Thiếu tên deal" }, { status: 400 });
      await run(d, "INSERT INTO crm_deals (id, contact_id, title, value, owner_id) VALUES (?,?,?,?,?)", uid("dl_"), id, title, Math.max(0, Math.round(Number(s("value").replace(/\D/g, "")) || 0)), u.id);
      break;
    }
    case "send-email": {
      const c = await one<{ email: string | null }>(d, "SELECT email FROM crm_contacts WHERE id = ?", id);
      const es = await emailSettings(env(context));
      if (!es) return data({ error: "Extension Email đang tắt" }, { status: 400 });
      if (!c?.email) return data({ error: "Khách chưa có email" }, { status: 400 });
      const subject = s("subject", 200), text = s("text", 20_000);
      if (!subject || !text) return data({ error: "Cần tiêu đề và nội dung" }, { status: 400 });
      const last = await one<{ message_id: string | null }>(d, "SELECT message_id FROM email_messages WHERE contact_id = ? AND direction = 'in' ORDER BY created_at DESC LIMIT 1", id);
      const r = await sendMail(env(context), es, { to: c.email, subject, text, contactId: id, userId: u.id, inReplyTo: subject.startsWith("Re:") ? last?.message_id : null });
      if (!r.ok) return data({ error: `Gửi lỗi: ${r.error}` }, { status: 502 });
      await run(d, "INSERT INTO crm_activities (id, contact_id, kind, content, user_id) VALUES (?,?, 'email', ?, ?)", uid("ac_"), id, `${subject}\n\n${text.slice(0, 2000)}`, u.id);
      await run(d, "UPDATE crm_contacts SET updated_at = ?, stage = CASE WHEN stage = 'lead' THEN 'contacted' ELSE stage END WHERE id = ?", now(), id);
      await audit(context, request, u.id, "crm.send-email", "contact", id);
      return { ok: true, message: "Đã gửi email" };
    }
    case "ai-summary":
      await run(d, "UPDATE crm_contacts SET ai_summary = ?, updated_at = ? WHERE id = ?", s("summary", 4000), now(), id);
      break;
    case "delete":
      await run(d, "DELETE FROM crm_contacts WHERE id = ?", id);
      await audit(context, request, u.id, "crm.contact.delete", "contact", id);
      throw redirect("/admin/crm");
  }
  await audit(context, request, u.id, `crm.${intent}`, "contact", id);
  return { ok: true };
}

export const meta = () => [{ title: "Khách hàng — CMS" }];

const STAGE_OPTS = ["lead", "contacted", "qualified", "customer", "churned"].map((s) => ({ value: s, label: statusLabel(s) }));
const KIND_LABEL: Record<string, string> = { note: "Ghi chú", call: "Gọi điện", email: "Email", meeting: "Gặp mặt", task: "Việc cần làm" };

export default function ContactPage() {
  const { c, deals, acts, users, mails, emailOn, canWrite, canAi } = useLoaderData<typeof loader>();
  const lastIn = mails.find((m) => m.direction === "in");
  const [subject, setSubject] = useState(lastIn ? (lastIn.subject.startsWith("Re:") ? lastIn.subject : `Re: ${lastIn.subject}`) : "");
  useActionToast();
  const ai = useAi();
  const save = useFetcher();
  const dispatch = useAppDispatch();
  const [reply, setReply] = useState("");
  const history = () => [
    `Tên: ${c.name}${c.company ? ` (${c.company})` : ""}; nguồn: ${c.source}; giai đoạn: ${c.stage}`,
    c.notes ? `Ghi chú: ${c.notes}` : "",
    `Deal: ${deals.map((d) => `${d.title} ${fmtVnd(d.value)} [${d.stage}]`).join("; ") || "chưa có"}`,
    "Lịch sử:", ...acts.slice(0, 20).map((a) => `- ${fmtDate(a.created_at)} [${a.kind}] ${a.content}`),
  ].filter(Boolean).join("\n");

  return (
    <>
      <PageHead title={c.name}>
        <Status s={c.stage} />
        <Link to="/admin/crm" className="btn btn-ghost min-h-11"><Icon name="back" size={15} /> Danh sách khách</Link>
      </PageHead>
      <div className="grid gap-4 sm:gap-6 xl:grid-cols-[1fr_380px]">
        <div className="grid min-w-0 gap-4 sm:gap-6 content-start">
          <Form method="post" className="card p-3 sm:p-4 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="intent" value="update" />
            <fieldset disabled={!canWrite} className="contents">
              <label className="field">Tên khách<input className="input" name="name" defaultValue={c.name} /></label>
              <label className="field">Số điện thoại<input className="input" name="phone" inputMode="tel" defaultValue={c.phone ?? ""} placeholder="0901 234 567" /></label>
              <label className="field">Giai đoạn<Select label="Giai đoạn" name="stage" defaultValue={c.stage} options={STAGE_OPTS} /></label>
              <label className="field">Người phụ trách<Select label="Người phụ trách" name="owner_id" defaultValue={c.owner_id ?? ""} options={[{ value: "", label: "Chưa giao" }, ...users.map((u) => ({ value: u.id, label: u.name }))]} /></label>
              <label className="field sm:col-span-2">Ghi chú (không bắt buộc)<textarea className="input" name="notes" rows={3} defaultValue={c.notes ?? ""} placeholder="Thích cà phê ít đường, hay đặt vào sáng thứ Bảy" /></label>
              <details className="sm:col-span-2">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-accent">Thông tin thêm</summary>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <label className="field">Email (không bắt buộc)<input className="input" name="email" defaultValue={c.email ?? ""} placeholder="lan@gmail.com" /></label>
                  <label className="field">Công ty hoặc quán (không bắt buộc)<input className="input" name="company" defaultValue={c.company ?? ""} placeholder="Quán Cà Phê Xanh" /></label>
                  <label className="field">Khách biết đến từ đâu<input className="input" name="source" defaultValue={c.source} placeholder="Zalo, người quen…" /></label>
                  <label className="field">Nhãn, cách nhau bằng dấu phẩy<input className="input" name="tags" defaultValue={c.tags.join(", ")} placeholder="khách quen, mua sỉ" /></label>
                </div>
              </details>
              {canWrite && <div className="flex flex-wrap gap-2 sm:col-span-2">
                <button className="btn btn-primary min-h-11 flex-1 sm:flex-none">Lưu</button>
                <button className="btn btn-danger min-h-11 sm:ml-auto" name="intent" value="delete" onClick={(e) => { if (!confirm("Xoá khách này cùng toàn bộ lịch sử?")) e.preventDefault(); }}>Xoá khách</button>
              </div>}
            </fieldset>
          </Form>

          {emailOn && (
            <section className="card p-3.5 sm:p-5">
              <div className="mb-3 flex min-w-0 flex-wrap items-baseline gap-x-2"><h2 className="text-lg font-semibold">Email</h2><span className="min-w-0 break-all text-sm text-muted">{c.email ?? "chưa có địa chỉ"}</span></div>
              {canWrite && c.email && (
                <Form method="post" className="grid gap-2" onSubmit={(e) => setTimeout(() => { (e.target as HTMLFormElement).reset(); setReply(""); })}>
                  <input type="hidden" name="intent" value="send-email" />
                  <input className="input" name="subject" placeholder="Tiêu đề" required value={subject} onChange={(e) => setSubject(e.target.value)} />
                  <textarea className="input" name="text" rows={5} required placeholder="Viết nội dung thư tại đây" value={reply} onChange={(e) => setReply(e.target.value)} />
                  <button className="btn btn-primary min-h-11 justify-self-start">Gửi email</button>
                </Form>
              )}
              {mails.length > 0 && (
                <ol className="mt-3 sm:mt-4 grid gap-2">
                  {mails.map((m) => (
                    <li key={m.id} className={`min-w-0 rounded-xl p-3 text-sm ${m.direction === "in" ? "bg-fill/60" : "ml-4 sm:ml-8 bg-accent/8 ring-1 ring-accent/15"}`}>
                      <div className="flex flex-wrap gap-x-2 text-xs text-muted"><span>{m.direction === "in" ? "Khách gửi" : "Đã gửi"}</span>{m.status === "failed" && <span className="text-danger">· gửi không được</span>}<span className="ml-auto">{fmtDate(m.created_at)}</span></div>
                      <div className="break-words font-medium">{m.subject}</div>
                      <p className="line-clamp-4 whitespace-pre-wrap text-muted">{m.text_body}</p>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}

          <section>
            <h2 className="font-semibold text-lg mb-2">Hoạt động</h2>
            {canWrite && (
              <Form method="post" className="card p-3 grid gap-2 mb-3" onSubmit={(e) => setTimeout(() => (e.target as HTMLFormElement).reset())}>
                <input type="hidden" name="intent" value="activity" />
                <Select label="Ghi lại việc gì" name="kind" defaultValue="note" wrapClassName="w-full sm:w-44" options={[{ value: "note", label: "Ghi chú" }, { value: "call", label: "Gọi điện" }, { value: "email", label: "Email" }, { value: "meeting", label: "Gặp mặt" }, { value: "task", label: "Việc cần làm" }]} />
                <input className="input" name="content" placeholder="Vd: Đã gọi, khách hẹn thứ Sáu" required />
                <label className="field">Hạn làm (không bắt buộc)<DateTimeInput name="due_at" title="Hạn làm" /></label>
                <button className="btn min-h-11">Thêm</button>
              </Form>
            )}
            <ol className="grid gap-2">
              {acts.map((a) => (
                <li key={a.id} className="card min-w-0 p-3 text-sm">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                    <span className="badge">{KIND_LABEL[a.kind] ?? a.kind}</span>
                    <span className="ml-auto">{fmtDate(a.created_at)} · {a.user ?? "Trang web"}</span>
                  </div>
                  <div className="mt-1 whitespace-pre-wrap break-words">{a.content}{a.due_at && <div className="text-xs font-bold mt-1">Hạn: {fmtDate(a.due_at)}</div>}</div>
                  {a.kind === "task" && canWrite && (
                    <Form method="post" className="mt-2"><input type="hidden" name="aid" value={a.id} /><button className="btn min-h-11" name="intent" value="toggle-task">{a.done ? <><Icon name="check" size={15} /> Xong</> : "Đánh dấu xong"}</button></Form>
                  )}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="grid gap-3.5 sm:gap-5 content-start">
          <div className="card p-3 sm:p-4">
            <h3 className="font-semibold mb-2">Đơn hàng</h3>
            <ul className="grid gap-2 mb-3">
              {deals.map((d) => (
                <li key={d.id} className="min-w-0 text-sm">
                  <div className="break-words font-bold">{d.title}</div>
                  <div className="flex flex-wrap items-center gap-x-2"><span>{fmtVnd(d.value)}</span><Status s={d.stage} /></div>
                </li>
              ))}
              {!deals.length && <li className="text-sm text-muted">Chưa có đơn hàng.</li>}
            </ul>
            {canWrite && (
              <Form method="post" className="grid gap-2">
                <input type="hidden" name="intent" value="deal" />
                <input className="input" name="title" placeholder="Vd: 20 ly cà phê mang đi" />
                <input className="input" name="value" placeholder="Số tiền, vd: 500000" inputMode="numeric" />
                <button className="btn min-h-11"><Icon name="plus" size={16} /> Thêm đơn hàng</button>
              </Form>
            )}
          </div>
          {canAi && (
            <div className="card p-3 sm:p-4 grid gap-2">
              <h3 className="font-semibold flex items-center gap-1.5"><Icon name="ai" size={16} className="text-accent" /> Trợ lý viết giúp</h3>
              {c.ai_summary && <pre className="whitespace-pre-wrap break-words text-sm bg-bg rounded-xl p-3 font-sans">{c.ai_summary}</pre>}
              <div className="flex flex-wrap gap-2">
                <button className="btn min-h-11" disabled={ai.isPending} onClick={async () => {
                  const r = await ai.mutateAsync({ task: "crm_summary", input: { text: history() } });
                  if (canWrite) save.submit({ intent: "ai-summary", summary: r.text }, { method: "post" });
                }}>Tóm tắt khách</button>
                <button className="btn min-h-11" disabled={ai.isPending} onClick={async () => setReply((await ai.mutateAsync({ task: "crm_reply", input: { lang: "vi", text: history() } })).text)}>Soạn tin trả lời</button>
              </div>
              {ai.isPending && <p className="text-sm font-medium text-muted animate-pulse">Đang viết…</p>}
              {ai.error && <p className="text-sm font-bold text-danger">{ai.error.message}</p>}
              {reply && (
                <>
                  <textarea className="input text-sm" value={reply} onChange={(e) => setReply(e.target.value)} />
                  <button className="btn min-h-11 justify-self-start" onClick={() => { navigator.clipboard.writeText(reply); dispatch(actions.toast("info", "Đã chép — dán vào Zalo hoặc email")); }}>Chép lại</button>
                </>
              )}
            </div>
          )}
          <div className="text-xs text-muted">Tạo {fmtDate(c.created_at)} · Cập nhật {fmtDate(c.updated_at)}</div>
        </aside>
      </div>
    </>
  );
}
