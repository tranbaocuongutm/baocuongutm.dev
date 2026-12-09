// Email marketing có đồng ý rõ ràng (double opt-in) và huỷ đăng ký chặt chẽ.
//  • Thư giao dịch (xác nhận đăng ký, báo đã huỷ) gửi qua Cloudflare Email Service (binding EMAIL).
//  • Thư chiến dịch (bản tin) KHÔNG được gửi qua Cloudflare Email Service (chỉ cho phép thư giao dịch),
//    nên đi qua dịch vụ gửi bản tin riêng: Resend (secret RESEND_API_KEY). Chưa có khoá → chiến dịch không gửi.
//  • Mọi liên kết trong thư ký HMAC bằng SESSION_SECRET; link huỷ luôn dùng được, không hết hạn, không cần đăng nhập.
//  • Mỗi thư chiến dịch có List-Unsubscribe + List-Unsubscribe-Post (huỷ một chạm, RFC 8058).
import { emailSettings, isEmail, sendMail } from "./email.server";
import { renderMarkdown } from "./markdown";
import { tgEsc, tgNotify } from "./telegram.server";

import { CONSENT_TEXT, isSegment, SEGMENTS, segmentsOf, type Segment, type SubStatus } from "./newsletter";
export { CONSENT_TEXT, isSegment, SEGMENTS, segmentsOf, type Segment, type SubStatus };
export type Subscriber = {
  id: string; email: string; name: string | null; status: SubStatus; segments: string; lang: string;
  source: string | null; confirmed_at: number | null; unsubscribed_at: number | null; created_at: number;
};
export type Campaign = {
  id: string; name: string; segment: Segment | "all"; subject: string; preheader: string | null; body_md: string;
  post_id: string | null; status: string; scheduled_at: number | null;
};

const now = () => Math.floor(Date.now() / 1000);
const uid = (p: string) => p + crypto.randomUUID().replace(/-/g, "").slice(0, 20);


// ───────── Ký & kiểm liên kết ─────────
type Purpose = "confirm" | "manage";
async function hmac(secret: string, msg: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "").slice(0, 32);
}
export const signLink = (env: Env, id: string, purpose: Purpose) => hmac(env.SESSION_SECRET, `nl:${purpose}:${id}`);
export async function verifyLink(env: Env, id: string, purpose: Purpose, token: string) {
  if (!id || !token) return false;
  const want = await signLink(env, id, purpose);
  if (want.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}
const base = (env: Env) => (env.SITE_URL || "https://baocuongutm.dev").replace(/\/$/, "");
export async function links(env: Env, id: string) {
  const m = await signLink(env, id, "manage");
  const q = `s=${encodeURIComponent(id)}&t=${m}`;
  return {
    confirm: `${base(env)}/email/confirm?s=${encodeURIComponent(id)}&t=${await signLink(env, id, "confirm")}`,
    manage: `${base(env)}/email/preferences?${q}`,
    unsubscribe: `${base(env)}/email/unsubscribe?${q}`,
  };
}

async function ipHash(env: Env, ip: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${ip}|${env.SESSION_SECRET}`));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const event = (env: Env, subscriberId: string, type: string, detail?: unknown) =>
  env.DB.prepare("INSERT INTO subscriber_events (id, subscriber_id, type, detail) VALUES (?,?,?,?)")
    .bind(uid("se_"), subscriberId, type, detail == null ? null : JSON.stringify(detail)).run();

// ───────── Đăng ký / xác nhận / huỷ ─────────
export type SubscribeInput = { email: string; name?: string; segments: string[]; source?: string; lang?: string; ip?: string };
export type SubscribeResult = { ok: true; state: "check-inbox" | "updated" } | { ok: false; error: "invalid" | "segments" | "rate" | "email-off" };

/**
 * Đăng ký mới hoặc đăng ký lại → trạng thái pending + gửi thư xác nhận (double opt-in).
 * Người đã active chỉ được cập nhật chủ đề khi bấm link trong thư (không đổi qua form công khai, tránh người khác sửa hộ).
 * Phản hồi giống nhau cho mọi trường hợp để không lộ email nào đã có trong danh sách.
 */
export async function subscribe(env: Env, inp: SubscribeInput): Promise<SubscribeResult> {
  const email = inp.email.trim().toLowerCase().slice(0, 160);
  if (!isEmail(email)) return { ok: false, error: "invalid" };
  const segments = [...new Set(inp.segments.filter(isSegment))];
  if (!segments.length) return { ok: false, error: "segments" };
  const lang = inp.lang === "en" ? "en" : "vi";
  const ip = inp.ip ?? "local";
  const ih = await ipHash(env, ip);
  // chống lạm dụng: ≤ 5 lần đăng ký / giờ / IP, ≤ 3 thư xác nhận / ngày / email
  const recent = await env.DB.prepare("SELECT COUNT(*) n FROM login_attempts WHERE key = ? AND at > ?").bind(`nl:${ih}`, now() - 3600).first<{ n: number }>();
  if ((recent?.n ?? 0) >= 5) return { ok: false, error: "rate" };
  await env.DB.prepare("INSERT INTO login_attempts (key) VALUES (?)").bind(`nl:${ih}`).run();

  const s = await emailSettings(env);
  if (!s) return { ok: false, error: "email-off" };
  const ex = await env.DB.prepare("SELECT * FROM subscribers WHERE email = ?").bind(email).first<Subscriber & { confirm_sent_at: number | null }>();
  if (ex?.status === "active") {
    // gửi lại link quản lý để chính chủ tự đổi chủ đề (không đổi gì từ form công khai)
    if (!ex.confirm_sent_at || ex.confirm_sent_at < now() - 3600) {
      await sendManageMail(env, ex.id, email, lang);
      await env.DB.prepare("UPDATE subscribers SET confirm_sent_at = ? WHERE id = ?").bind(now(), ex.id).run();
    }
    return { ok: true, state: "check-inbox" };
  }
  if (ex?.status === "complained") return { ok: true, state: "check-inbox" }; // đã báo spam: không bao giờ gửi lại
  const id = ex?.id ?? uid("sb_");
  if (ex && ex.confirm_sent_at && ex.confirm_sent_at > now() - 600) return { ok: true, state: "check-inbox" }; // vừa gửi xong
  if (ex) { // tối đa 3 thư xác nhận / ngày / email
    const n = await env.DB.prepare("SELECT COUNT(*) n FROM subscriber_events WHERE subscriber_id = ? AND type IN ('subscribe','resubscribe') AND at > ?").bind(ex.id, now() - 86400).first<{ n: number }>();
    if ((n?.n ?? 0) >= 3) return { ok: true, state: "check-inbox" };
  }
  if (ex) {
    await env.DB.prepare(`UPDATE subscribers SET status = 'pending', name = COALESCE(?, name), segments = ?, lang = ?, source = ?, consent_text = ?, consent_ip_hash = ?, updated_at = ? WHERE id = ?`)
      .bind(inp.name?.trim().slice(0, 80) || null, JSON.stringify(segments), lang, inp.source?.slice(0, 120) ?? null, CONSENT_TEXT[lang], ih, now(), id).run();
  } else {
    await env.DB.prepare(`INSERT INTO subscribers (id, email, name, segments, lang, source, consent_text, consent_ip_hash) VALUES (?,?,?,?,?,?,?,?)`)
      .bind(id, email, inp.name?.trim().slice(0, 80) || null, JSON.stringify(segments), lang, inp.source?.slice(0, 120) ?? null, CONSENT_TEXT[lang], ih).run();
  }
  await event(env, id, ex ? "resubscribe" : "subscribe", { segments, source: inp.source ?? null });
  await sendConfirmMail(env, id, email, segments, lang);
  await env.DB.prepare("UPDATE subscribers SET confirm_sent_at = ? WHERE id = ?").bind(now(), id).run();
  return { ok: true, state: "check-inbox" };
}

async function sendConfirmMail(env: Env, id: string, email: string, segments: Segment[], lang: "vi" | "en") {
  const s = await emailSettings(env);
  if (!s) return;
  const l = await links(env, id);
  const topics = segments.map((x) => SEGMENTS[x][lang]).join(", ");
  const vi = lang === "vi";
  const subject = vi ? "Xác nhận đăng ký bản tin baocuongutm.dev" : "Confirm your baocuongutm.dev subscription";
  const text = vi
    ? `Chào bạn,\n\nBạn (hoặc ai đó dùng địa chỉ này) vừa đăng ký nhận bản tin chủ đề: ${topics}.\n\nBấm để xác nhận: ${l.confirm}\n\nNếu không phải bạn, cứ bỏ qua thư này — bạn sẽ không nhận thêm thư nào.\n\nCường`
    : `Hi,\n\nYou (or someone using this address) signed up for the newsletter: ${topics}.\n\nConfirm here: ${l.confirm}\n\nIf this wasn't you, just ignore this email — you won't hear from us again.\n\nCuong`;
  await sendMail(env, s, { to: email, subject, text, html: actionMail(subject, text.split(/\n\nBấm để xác nhận:|\n\nConfirm here:/)[0], vi ? "Xác nhận đăng ký" : "Confirm subscription", l.confirm,
    vi ? "Nếu không phải bạn, cứ bỏ qua thư này — bạn sẽ không nhận thêm thư nào." : "If this wasn't you, just ignore this email.") });
}

async function sendManageMail(env: Env, id: string, email: string, lang: "vi" | "en") {
  const s = await emailSettings(env);
  if (!s) return;
  const l = await links(env, id);
  const vi = lang === "vi";
  const subject = vi ? "Quản lý đăng ký bản tin baocuongutm.dev" : "Manage your baocuongutm.dev subscription";
  const text = vi
    ? `Chào bạn,\n\nĐịa chỉ này đã đăng ký bản tin rồi. Muốn đổi chủ đề hoặc huỷ, dùng link sau: ${l.manage}\n\nCường`
    : `Hi,\n\nThis address is already subscribed. To change topics or unsubscribe: ${l.manage}\n\nCuong`;
  await sendMail(env, s, { to: email, subject, text, html: actionMail(subject, vi ? "Địa chỉ này đã đăng ký bản tin rồi. Bạn có thể đổi chủ đề hoặc huỷ bất cứ lúc nào." : "This address is already subscribed. You can change topics or unsubscribe at any time.", vi ? "Quản lý đăng ký" : "Manage subscription", l.manage) });
}

/** Thư một nút bấm (xác nhận / quản lý) */
function actionMail(title: string, intro: string, button: string, href: string, note = "") {
  const e = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return `<!doctype html><html><body style="margin:0;background:#f5f5f7;font-family:-apple-system,Segoe UI,Inter,Arial,sans-serif;color:#1d1d1f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:520px;background:#fff;border-radius:16px;border:1px solid #e5e5ea" cellpadding="0" cellspacing="0">
<tr><td style="padding:28px 28px 6px;font-size:20px;font-weight:600">${e(title)}</td></tr>
<tr><td style="padding:6px 28px 18px;font-size:15px;line-height:1.6">${e(intro).replace(/\n/g, "<br>")}</td></tr>
<tr><td style="padding:0 28px 22px"><a href="${e(href)}" style="display:inline-block;background:#ff6a3d;color:#fff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:12px">${e(button)}</a></td></tr>
${note ? `<tr><td style="padding:0 28px 22px;font-size:13px;color:#6e6e73;line-height:1.5">${e(note)}</td></tr>` : ""}
<tr><td style="padding:14px 28px;border-top:1px solid #f0f0f2;font-size:12px;color:#86868b">baocuongutm.dev · Trần Bảo Cường</td></tr>
</table></td></tr></table></body></html>`;
}

export async function getSubscriber(env: Env, id: string) {
  return env.DB.prepare("SELECT * FROM subscribers WHERE id = ?").bind(id).first<Subscriber>();
}

/** Bấm link xác nhận → active */
export async function confirmSubscriber(env: Env, id: string, token: string): Promise<Subscriber | null> {
  if (!(await verifyLink(env, id, "confirm", token))) return null;
  const sub = await getSubscriber(env, id);
  if (!sub || sub.status === "complained") return null;
  if (sub.status !== "active") {
    await env.DB.prepare("UPDATE subscribers SET status = 'active', confirmed_at = ?, unsubscribed_at = NULL, unsub_reason = NULL, updated_at = ? WHERE id = ?").bind(now(), now(), id).run();
    await event(env, id, "confirm");
    await tgNotify(env, "contact", `📬 <b>Người đăng ký bản tin mới</b>\n${tgEsc(sub.email)} · ${segmentsOf(sub).map((s) => SEGMENTS[s].vi).join(", ")}`).catch(() => undefined);
  }
  return { ...sub, status: "active" };
}

/** Huỷ toàn bộ. via: link | one-click | mailto | admin | bounce | complaint */
export async function unsubscribe(env: Env, id: string, via: string, reason?: string) {
  const sub = await getSubscriber(env, id);
  if (!sub) return null;
  const status = via === "complaint" ? "complained" : via === "bounce" ? "bounced" : "unsubscribed";
  // Đã báo rác / thư hỏng thì giữ nguyên (trạng thái chặn mạnh hơn), không hạ xuống "đã huỷ"
  if ((sub.status === "complained" || sub.status === "bounced") && status === "unsubscribed") return sub;
  if (sub.status !== status) {
    await env.DB.prepare("UPDATE subscribers SET status = ?, unsubscribed_at = ?, unsub_reason = ?, updated_at = ? WHERE id = ?")
      .bind(status, now(), reason?.slice(0, 300) ?? null, now(), id).run();
    await event(env, id, "unsubscribe", { via, reason: reason ?? null });
  }
  return { ...sub, status };
}

/** Đổi chủ đề nhận (từ trang quản lý). Bỏ hết chủ đề = huỷ đăng ký. */
export async function setSegments(env: Env, id: string, segments: string[]) {
  const segs = [...new Set(segments.filter(isSegment))];
  if (!segs.length) return unsubscribe(env, id, "preferences", "Bỏ chọn mọi chủ đề");
  await env.DB.prepare("UPDATE subscribers SET segments = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(segs), now(), id).run();
  await event(env, id, "preferences", { segments: segs });
  return getSubscriber(env, id);
}

/** Xoá vĩnh viễn dữ liệu cá nhân theo yêu cầu (giữ một dòng băm email để không vô tình thêm lại khi nhập danh sách) */
export async function eraseSubscriber(env: Env, id: string) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM email_sends WHERE subscriber_id = ?").bind(id),
    env.DB.prepare("DELETE FROM subscriber_events WHERE subscriber_id = ?").bind(id),
    env.DB.prepare("DELETE FROM subscribers WHERE id = ?").bind(id),
  ]);
}

// ───────── Thư chiến dịch ─────────
/** Thay biến {name} {email} trong nội dung */
const fill = (s: string, sub: Pick<Subscriber, "name" | "email">) =>
  s.replaceAll("{name}", sub.name?.trim() || "bạn").replaceAll("{email}", sub.email);

export async function renderCampaign(env: Env, c: Pick<Campaign, "subject" | "preheader" | "body_md" | "segment">, sub: Pick<Subscriber, "id" | "name" | "email" | "lang">) {
  const l = await links(env, sub.id);
  const vi = sub.lang !== "en";
  const subject = fill(c.subject, sub);
  const bodyHtml = renderMarkdown(fill(c.body_md, sub))
    .replace(/<a /g, '<a style="color:#ff6a3d" ')
    .replace(/<img /g, '<img style="max-width:100%;height:auto;border-radius:12px" ');
  const why = vi
    ? `Bạn nhận thư này vì đã đăng ký bản tin baocuongutm.dev${c.segment !== "all" ? ` chủ đề “${SEGMENTS[c.segment].vi}”` : ""} và đã xác nhận qua email.`
    : `You're receiving this because you subscribed to the baocuongutm.dev newsletter${c.segment !== "all" ? ` (“${SEGMENTS[c.segment].en}”)` : ""} and confirmed by email.`;
  const e = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
  const html = `<!doctype html><html lang="${vi ? "vi" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${e(subject)}</title></head>
<body style="margin:0;background:#f5f5f7;font-family:-apple-system,Segoe UI,Inter,Arial,sans-serif;color:#1d1d1f">
${c.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${e(fill(c.preheader, sub))}</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" style="max-width:600px;background:#fff;border-radius:18px;border:1px solid #e5e5ea" cellpadding="0" cellspacing="0">
<tr><td style="padding:22px 28px 0;font-size:13px;color:#86868b">baocuongutm.dev</td></tr>
<tr><td style="padding:8px 28px 6px;font-size:16px;line-height:1.65">${bodyHtml}</td></tr>
<tr><td style="padding:18px 28px 24px;border-top:1px solid #f0f0f2;font-size:12.5px;color:#6e6e73;line-height:1.6">
${e(why)}<br>
<a href="${e(l.manage)}" style="color:#6e6e73">${vi ? "Đổi chủ đề nhận thư" : "Change topics"}</a> ·
<a href="${e(l.unsubscribe)}" style="color:#6e6e73;font-weight:600">${vi ? "Huỷ đăng ký (một chạm)" : "Unsubscribe (one click)"}</a> ·
<a href="${base(env)}/chinh-sach/quyen-rieng-tu" style="color:#6e6e73">${vi ? "Quyền riêng tư" : "Privacy"}</a><br>
Trần Bảo Cường · baocuongutm.dev · hello@baocuongutm.dev
</td></tr></table></td></tr></table></body></html>`;
  const text = `${fill(c.body_md, sub).replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)").replace(/[#*_`>]/g, "")}\n\n—\n${why}\n${vi ? "Đổi chủ đề" : "Change topics"}: ${l.manage}\n${vi ? "Huỷ đăng ký" : "Unsubscribe"}: ${l.unsubscribe}\n`;
  const headers = {
    "List-Unsubscribe": `<${l.unsubscribe}>, <mailto:hello@baocuongutm.dev?subject=unsubscribe%20${sub.id}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
  return { subject, html, text, headers };
}

/** Dịch vụ gửi bản tin đã sẵn sàng chưa */
export const marketingReady = (env: Env) => !!(env as unknown as { RESEND_API_KEY?: string }).RESEND_API_KEY;

async function sendMarketing(env: Env, from: string, to: string, m: { subject: string; html: string; text: string; headers: Record<string, string> }) {
  const key = (env as unknown as { RESEND_API_KEY?: string }).RESEND_API_KEY;
  if (!key) return { ok: false, error: "Chưa cấu hình dịch vụ gửi bản tin (RESEND_API_KEY)" };
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject: m.subject, html: m.html, text: m.text, headers: m.headers, reply_to: "hello@baocuongutm.dev" }),
  });
  if (r.ok) return { ok: true as const };
  const j = (await r.json().catch(() => ({}))) as { message?: string };
  return { ok: false, error: `${r.status} ${j.message ?? ""}`.trim(), status: r.status };
}

/** Thư thử gửi tới một địa chỉ (đi đường giao dịch để chủ site xem trước) */
export async function sendTest(env: Env, c: Campaign, to: string) {
  const s = await emailSettings(env);
  if (!s) return { ok: false, error: "Extension Email đang tắt" };
  const m = await renderCampaign(env, c, { id: "test", name: "Bạn", email: to, lang: "vi" });
  return sendMail(env, s, { to, subject: `[Thử] ${m.subject}`, text: m.text, html: m.html });
}

/**
 * Cron: gửi dần chiến dịch đến hạn (mỗi lượt tối đa `max` thư để nằm trong giới hạn thời gian của Worker).
 * Chỉ gửi người active, đúng chủ đề, chưa từng nhận chiến dịch này.
 */
export async function processCampaigns(env: Env, max = 40) {
  const t = now();
  const c = await env.DB.prepare("SELECT * FROM email_campaigns WHERE (status = 'scheduled' AND scheduled_at <= ?) OR status = 'sending' ORDER BY scheduled_at LIMIT 1").bind(t).first<Campaign>();
  if (!c) return;
  if (!marketingReady(env)) {
    await env.DB.prepare("UPDATE email_campaigns SET status = 'failed', error = ?, updated_at = ? WHERE id = ?").bind("Chưa cấu hình dịch vụ gửi bản tin — Cloudflare Email chỉ cho phép thư giao dịch.", t, c.id).run();
    return;
  }
  if (c.status === "scheduled") await env.DB.prepare("UPDATE email_campaigns SET status = 'sending', started_at = ?, updated_at = ? WHERE id = ?").bind(t, t, c.id).run();
  const s = await emailSettings(env);
  const from = `${s?.fromName || "Trần Bảo Cường"} <${s?.fromAddress || "hello@baocuongutm.dev"}>`;
  const segFilter = c.segment === "all" ? "" : "AND EXISTS (SELECT 1 FROM json_each(s.segments) j WHERE j.value = ?)";
  const args: unknown[] = [t - 86400, c.id]; // cam kết: tối đa 1 thư bản tin / 24 giờ / người
  if (c.segment !== "all") args.push(c.segment);
  args.push(max);
  const subs = (await env.DB.prepare(`SELECT s.id, s.email, s.name, s.lang FROM subscribers s
      WHERE s.status = 'active' AND (s.last_sent_at IS NULL OR s.last_sent_at <= ?) AND NOT EXISTS (SELECT 1 FROM email_sends e WHERE e.campaign_id = ? AND e.subscriber_id = s.id) ${segFilter}
      ORDER BY s.created_at LIMIT ?`).bind(...args).all<Pick<Subscriber, "id" | "email" | "name" | "lang">>()).results;
  if (!subs.length) {
    const waiting = await env.DB.prepare(`SELECT 1 FROM subscribers s WHERE s.status = 'active' AND NOT EXISTS (SELECT 1 FROM email_sends e WHERE e.campaign_id = ? AND e.subscriber_id = s.id) ${segFilter} LIMIT 1`)
      .bind(...(c.segment === "all" ? [c.id] : [c.id, c.segment])).first();
    if (waiting) return; // còn người đang trong 24 giờ chờ — lượt sau gửi tiếp
    await env.DB.prepare("UPDATE email_campaigns SET status = 'sent', sent_at = ?, updated_at = ? WHERE id = ?").bind(t, t, c.id).run();
    const n = await env.DB.prepare("SELECT SUM(status='sent') ok, SUM(status='failed') bad FROM email_sends WHERE campaign_id = ?").bind(c.id).first<{ ok: number; bad: number }>();
    await tgNotify(env, "contact", `📨 <b>Đã gửi xong chiến dịch</b> “${tgEsc(c.name)}”: ${n?.ok ?? 0} thư${n?.bad ? `, lỗi ${n.bad}` : ""}.`).catch(() => undefined);
    return;
  }
  for (const sub of subs) {
    const m = await renderCampaign(env, c, sub);
    const r = await sendMarketing(env, from, sub.email, m);
    await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO email_sends (campaign_id, subscriber_id, status, error) VALUES (?,?,?,?)").bind(c.id, sub.id, r.ok ? "sent" : "failed", r.ok ? null : r.error ?? null),
      ...(r.ok ? [env.DB.prepare("UPDATE subscribers SET last_sent_at = ? WHERE id = ?").bind(t, sub.id)] : []),
    ]);
    if (!r.ok && (r as { status?: number }).status === 429) break; // bị giới hạn tốc độ: để lượt sau
  }
}

/** Thư đến hello@ với tiêu đề "unsubscribe <id>" (từ mailto trong List-Unsubscribe) → huỷ */
export async function handleMailtoUnsubscribe(env: Env, from: string, subject: string) {
  const m = /unsubscribe\s+(sb_[a-z0-9]+)/i.exec(subject);
  if (!m) return false;
  const sub = await getSubscriber(env, m[1]);
  if (!sub || sub.email !== from.toLowerCase()) return false; // chỉ chính chủ địa chỉ đó
  await unsubscribe(env, sub.id, "mailto");
  return true;
}
