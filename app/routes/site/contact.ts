// Form liên hệ công khai → tạo/ cập nhật khách trong CRM + hoạt động "form"
import { data } from "react-router";
import type { Route } from "./+types/contact";
import { db, now, one, run, uid } from "~/lib/db.server";
import { requireModule, moduleSettings } from "~/lib/site.server";
import { emailSettings, isEmail, sendMail } from "~/lib/email.server";
import { cfContext } from "~/lib/context";

export async function loader() { throw new Response(null, { status: 302, headers: { Location: "/#contact" } }); }

export async function action({ request, context }: Route.ActionArgs) {
  await requireModule(context, "contact");
  const f = await request.formData();
  if (f.get("website")) return { ok: true }; // bot
  const name = String(f.get("name") ?? "").trim().slice(0, 120);
  const email = String(f.get("email") ?? "").trim().toLowerCase().slice(0, 160);
  const phone = String(f.get("phone") ?? "").replace(/[^\d+ ]/g, "").slice(0, 30);
  const message = String(f.get("message") ?? "").trim().slice(0, 4000);
  if (!name || !message || (!email && !phone) || (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) return data({ error: "invalid" }, { status: 400 });

  // chống spam: tối đa 5 lời nhắn / giờ / IP
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  const d = db(context);
  const recent = await one<{ n: number }>(d, "SELECT COUNT(*) n FROM login_attempts WHERE key = ? AND at > ?", `contact:${ip}`, now() - 3600);
  const { perHour } = await moduleSettings(context, "contact", { perHour: 5 });
  if ((recent?.n ?? 0) >= perHour) return data({ error: "rate" }, { status: 429 });
  await run(d, "INSERT INTO login_attempts (key) VALUES (?)", `contact:${ip}`);

  const existing = email ? await one<{ id: string }>(d, "SELECT id FROM crm_contacts WHERE email = ?", email)
    : await one<{ id: string }>(d, "SELECT id FROM crm_contacts WHERE phone = ?", phone);
  const contactId = existing?.id ?? uid("ct_");
  if (!existing) {
    await run(d, "INSERT INTO crm_contacts (id, name, email, phone, source, stage) VALUES (?,?,?,?, 'website', 'lead')", contactId, name, email || null, phone || null);
  } else {
    await run(d, "UPDATE crm_contacts SET updated_at = ? WHERE id = ?", now(), contactId);
  }
  await run(d, "INSERT INTO crm_activities (id, contact_id, kind, content) VALUES (?,?, 'form', ?)", uid("ac_"), contactId,
    `[${String(f.get("lang") ?? "vi")}] ${message}`);

  // Email Worker: báo chủ site + (tuỳ chọn) xác nhận cho khách — chạy nền, không làm chậm form
  const { env, ctx } = context.get(cfContext);
  ctx.waitUntil((async () => {
    const s = await emailSettings(env);
    if (!s) return;
    const vi = String(f.get("lang") ?? "vi") === "vi";
    if (s.notifyOnContact && isEmail(s.notifyTo))
      await sendMail(env, s, { to: s.notifyTo, subject: `[Lead mới] ${name}`, replyTo: email || undefined, contactId,
        text: `${name}${email ? ` <${email}>` : ""}${phone ? ` · ${phone}` : ""}\n\n${message}\n\nMở trong CRM: ${env.SITE_URL}/admin/crm/${contactId}` });
    if (s.confirmToVisitor && email)
      await sendMail(env, s, { to: email, contactId, subject: vi ? "Mình đã nhận được lời nhắn của bạn" : "I got your message",
        text: vi ? `Chào ${name},\n\nCảm ơn bạn đã liên hệ. Mình sẽ trả lời sớm nhất có thể.\n\nLời nhắn của bạn:\n${message}\n\n${s.fromName}`
          : `Hi ${name},\n\nThanks for reaching out — I'll reply as soon as I can.\n\nYour message:\n${message}\n\n${s.fromName}` });
  })());
  return { ok: true };
}
