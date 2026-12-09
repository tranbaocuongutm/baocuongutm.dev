// Email Service của Cloudflare:
//  • Gửi: binding `EMAIL` (send_email) — thông báo lead mới, trả lời khách từ CRM.
//  • Nhận: Email Routing chuyển thư tới handler email() (workers/app.ts) → handleInbound() lưu vào CRM.
// Mọi thư đi/đến đều ghi vào bảng email_messages để xem lại trong Hộp thư.
import PostalMime from "postal-mime";
import { now, uid } from "./db.server";
import { tgEsc, tgNotify } from "./telegram.server";

export type EmailSettings = {
  fromAddress: string;      // địa chỉ gửi, thuộc tên miền đã bật Email Sending
  fromName: string;
  notifyTo: string;         // nhận thông báo khi có lead / thư mới
  forwardTo: string;        // chuyển tiếp thư đến (phải là địa chỉ đã xác minh trong Email Routing)
  inboundToCrm: boolean;    // thư đến tự tạo/ghép khách trong CRM
  autoReply: boolean;       // tự trả lời xác nhận đã nhận thư
  notifyOnContact: boolean; // báo cho notifyTo khi có người gửi form liên hệ
  confirmToVisitor: boolean;// gửi thư xác nhận cho người điền form
};
export const EMAIL_DEFAULTS: EmailSettings = {
  fromAddress: "hello@baocuongutm.dev", fromName: "Trần Bảo Cường", notifyTo: "", forwardTo: "",
  inboundToCrm: true, autoReply: false, notifyOnContact: true, confirmToVisitor: false,
};

export const isEmail = (s: string) => /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(s);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Đọc cài đặt extension email; null nếu extension đang tắt */
export async function emailSettings(env: Env): Promise<EmailSettings | null> {
  const row = await env.DB.prepare("SELECT enabled, settings FROM extensions WHERE key = 'email'").first<{ enabled: number; settings: string }>();
  if (!row?.enabled) return null;
  let s: Partial<EmailSettings> = {};
  try { s = JSON.parse(row.settings); } catch { /* giữ mặc định */ }
  return { ...EMAIL_DEFAULTS, ...s };
}

/** Khung thư HTML gọn, đọc tốt trên mọi ứng dụng mail */
export function emailLayout(title: string, bodyText: string, footer = "baocuongutm.dev") {
  const paragraphs = esc(bodyText).split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, "<br>")}</p>`).join("");
  return `<!doctype html><html><body style="margin:0;background:#f5f5f7;font-family:-apple-system,Segoe UI,Inter,Arial,sans-serif;color:#1d1d1f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:560px;background:#fff;border-radius:16px;border:1px solid #e5e5ea" cellpadding="0" cellspacing="0">
<tr><td style="padding:28px 28px 8px;font-size:20px;font-weight:600;letter-spacing:-.01em">${esc(title)}</td></tr>
<tr><td style="padding:8px 28px 20px;font-size:15px;line-height:1.6">${paragraphs}</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #f0f0f2;font-size:12px;color:#86868b">${esc(footer)}</td></tr>
</table></td></tr></table></body></html>`;
}

type SendInput = {
  to: string; subject: string; text: string; html?: string; replyTo?: string;
  inReplyTo?: string | null; contactId?: string | null; userId?: string | null;
};

/** Gửi thư qua binding EMAIL và ghi lại kết quả. Không ném lỗi — trả { ok, error }. */
export async function sendMail(env: Env, s: EmailSettings, m: SendInput): Promise<{ ok: boolean; id: string; error?: string }> {
  const id = uid("em_");
  const headers: Record<string, string> = {};
  if (m.inReplyTo) { headers["In-Reply-To"] = m.inReplyTo; headers["References"] = m.inReplyTo; }
  let messageId: string | null = null, error: string | null = null;
  try {
    if (!isEmail(m.to)) throw new Error("Địa chỉ nhận không hợp lệ");
    if (!isEmail(s.fromAddress)) throw new Error("Chưa cấu hình địa chỉ gửi");
    const r = await env.EMAIL.send({
      to: m.to, from: { email: s.fromAddress, name: s.fromName || s.fromAddress },
      subject: m.subject.slice(0, 250), text: m.text, html: m.html ?? emailLayout(m.subject, m.text),
      ...(m.replyTo ? { replyTo: m.replyTo } : {}), ...(Object.keys(headers).length ? { headers } : {}),
    } as EmailMessageBuilder);
    messageId = r.messageId;
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  await env.DB.prepare(`INSERT INTO email_messages (id, direction, contact_id, from_addr, to_addr, subject, text_body, html_body, message_id, in_reply_to, status, error, is_read, user_id)
    VALUES (?, 'out', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`)
    .bind(id, m.contactId ?? null, s.fromAddress, m.to, m.subject, m.text, null, messageId, m.inReplyTo ?? null, error ? "failed" : "sent", error, m.userId ?? null).run();
  return { ok: !error, id, error: error ?? undefined };
}

const MAX_INBOUND = 10 * 1024 * 1024;
const BOT_SENDER = /^(mailer-daemon|postmaster|no-?reply|bounce)/i;

/** Thư đến từ Email Routing. Lưu, ghép khách CRM, chuyển tiếp, (tuỳ chọn) tự trả lời. */
export async function handleInbound(message: ForwardableEmailMessage, env: Env, ctx: ExecutionContext) {
  const s = await emailSettings(env);
  if (!s) {
    // extension tắt: chỉ chuyển tiếp nếu có thể, không lưu
    message.setReject("Mailbox unavailable");
    return;
  }
  if (message.rawSize > MAX_INBOUND) { message.setReject("Message too large"); return; }

  const raw = await new Response(message.raw).arrayBuffer(); // raw chỉ đọc được một lần
  const mail = await PostalMime.parse(raw);
  const from = message.from.toLowerCase();                   // địa chỉ phong bì: tin cậy hơn header From
  const name = (mail.from && "name" in mail.from ? mail.from.name : "") || from.split("@")[0];
  const subject = (mail.subject ?? "").slice(0, 300) || "(không tiêu đề)";
  const text = (mail.text ?? (mail.html ? mail.html.replace(/<[^>]+>/g, " ") : "")).slice(0, 50_000);
  const msgId = message.headers.get("message-id");
  const auto = message.headers.get("auto-submitted");
  // Huỷ bản tin qua mailto (List-Unsubscribe): tiêu đề "unsubscribe <id>" từ đúng địa chỉ đã đăng ký
  if (/^unsubscribe\s+sb_/i.test(subject)) {
    const { handleMailtoUnsubscribe } = await import("./newsletter.server");
    if (await handleMailtoUnsubscribe(env, from, subject)) return;
  }
  const isBot = BOT_SENDER.test(from) || (auto && auto !== "no") || message.headers.has("list-id");
  const spamScore = Number(message.headers.get("x-cf-spamh-score") ?? 0);

  // chống ghi trùng khi Email Routing gửi lại
  if (msgId && (await env.DB.prepare("SELECT 1 FROM email_messages WHERE message_id = ? AND direction = 'in'").bind(msgId).first())) return;

  let contactId: string | null = null;
  if (s.inboundToCrm && !isBot) {
    const ex = await env.DB.prepare("SELECT id FROM crm_contacts WHERE email = ?").bind(from).first<{ id: string }>();
    const crmOn = await env.DB.prepare("SELECT enabled FROM extensions WHERE key = 'crm'").first<{ enabled: number }>();
    if (crmOn?.enabled) {
      contactId = ex?.id ?? uid("ct_");
      const stmts = [
        ex ? env.DB.prepare("UPDATE crm_contacts SET updated_at = ? WHERE id = ?").bind(now(), contactId)
          : env.DB.prepare("INSERT INTO crm_contacts (id, name, email, source, stage) VALUES (?,?,?, 'email', 'lead')").bind(contactId, name.slice(0, 120), from),
        env.DB.prepare("INSERT INTO crm_activities (id, contact_id, kind, content) VALUES (?,?, 'email', ?)").bind(uid("ac_"), contactId, `✉ ${subject}\n\n${text.slice(0, 2000)}`),
      ];
      await env.DB.batch(stmts);
    }
  }

  await env.DB.prepare(`INSERT INTO email_messages (id, direction, contact_id, from_addr, to_addr, subject, text_body, html_body, message_id, in_reply_to, status)
    VALUES (?, 'in', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(uid("em_"), contactId, from, message.to, subject, text, mail.html?.slice(0, 200_000) ?? null, msgId, message.headers.get("in-reply-to"), isBot || spamScore >= 5 ? "spam" : "received").run();

  // chuyển tiếp tới hộp thư cá nhân (địa chỉ phải được xác minh trong Email Routing)
  if (isEmail(s.forwardTo)) {
    try { await message.forward(s.forwardTo, new Headers({ "X-CMS-Contact": contactId ?? "" })); } catch (e) { console.error("forward failed", e); }
  }

  // tự trả lời: chỉ người thật, tối đa 1 lần / 24h / người gửi
  if (s.autoReply && !isBot) {
    const recent = await env.DB.prepare("SELECT 1 FROM email_messages WHERE direction = 'out' AND to_addr = ? AND subject LIKE 'Đã nhận%' AND created_at > ?").bind(from, now() - 86400).first();
    if (!recent) ctx.waitUntil(sendMail(env, s, {
      to: from, subject: `Đã nhận: ${subject}`, inReplyTo: msgId, contactId,
      text: `Chào ${name},\n\nMình đã nhận được thư của bạn và sẽ trả lời sớm nhất có thể.\n\nThanks for your email — I'll get back to you soon.\n\n${s.fromName}`,
    }));
  }
  if (!isBot && spamScore < 5) ctx.waitUntil(tgNotify(env, "email",
    `✉️ <b>Thư mới</b> tới ${tgEsc(message.to)}\nTừ: <b>${tgEsc(name)}</b> ${tgEsc(from)}\n<b>${tgEsc(subject)}</b>\n\n${tgEsc(text.replace(/\s+\n/g, "\n").trim().slice(0, 1500))}`,
    { text: "Mở hộp thư", url: `${env.SITE_URL}/admin/inbox` }).catch(() => false));
  if (isEmail(s.notifyTo) && !isBot && s.notifyTo.toLowerCase() !== from && !isEmail(s.forwardTo)) {
    ctx.waitUntil(sendMail(env, s, {
      to: s.notifyTo, subject: `[Thư mới] ${subject}`, replyTo: from, contactId,
      text: `Từ: ${name} <${from}>\n\n${text.slice(0, 3000)}\n\nXem trong CMS: ${env.SITE_URL}/admin/inbox`,
    }));
  }
}
