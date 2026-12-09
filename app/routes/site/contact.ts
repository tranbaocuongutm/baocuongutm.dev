// Form liên hệ công khai → tạo/ cập nhật khách trong CRM + hoạt động "form"
import { data } from "react-router";
import type { Route } from "./+types/contact";
import { db, now, one, run, uid } from "~/lib/db.server";
import { requireModule, moduleSettings } from "~/lib/site.server";
import { emailSettings, isEmail, sendMail } from "~/lib/email.server";
import { cfContext } from "~/lib/context";
import { tgEsc, tgNotify } from "~/lib/telegram.server";

export async function loader() { throw new Response(null, { status: 302, headers: { Location: "/#contact" } }); }

export async function action({ request, context }: Route.ActionArgs) {
  await requireModule(context, "contact");
  const f = await request.formData();
  if (f.get("website")) return { ok: true }; // bot
  const name = String(f.get("name") ?? "").trim().slice(0, 120);
  // Ô gộp "reach": có @ → email, còn lại → số điện thoại (vẫn nhận email/phone riêng cho form cũ)
  const reach = String(f.get("reach") ?? "").trim();
  const email = String(f.get("email") ?? (reach.includes("@") ? reach : "")).trim().toLowerCase().slice(0, 160);
  const phone = String(f.get("phone") ?? (reach.includes("@") ? "" : reach)).replace(/[^\d+ ]/g, "").slice(0, 30);
  if (reach && !reach.includes("@") && phone.replace(/\D/g, "").length < 8) return data({ error: "invalid" }, { status: 400 });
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
    `[${String(f.get("lang") ?? "vi")}]${f.get("topic") ? ` [${String(f.get("topic")).slice(0, 40)}]` : ""} ${message}`);

  // Email Worker: báo chủ site + (tuỳ chọn) xác nhận cho khách — chạy nền, không làm chậm form
  const { env, ctx } = context.get(cfContext);
  const lang = String(f.get("lang") ?? "vi") === "en" ? "en" : "vi";
  const topic = String(f.get("topic") ?? "").slice(0, 40);
  ctx.waitUntil(tgNotify(env, "contact",
    `📩 <b>Lời nhắn mới</b>${topic ? ` · ${tgEsc(topic)}` : ""} · ${lang === "en" ? "🇬🇧" : "🇻🇳"}${existing ? " · khách cũ" : ""}\n` +
    `<b>${tgEsc(name)}</b>\n${[email, phone].filter(Boolean).map(tgEsc).join(" · ")}\n\n${tgEsc(message.slice(0, 3000))}`,
    { text: "Mở trong CRM", url: `${env.SITE_URL}/admin/crm/${contactId}` }).catch(() => false));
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
