import { Form, useActionData, useLoaderData, data } from "react-router";
import { z } from "zod";
import type { Route } from "./+types/settings";
import { createApiToken, requirePerm } from "~/lib/auth.server";
import { all, audit, db, json, one, run, slugify, uid } from "~/lib/db.server";
import { SCOPES, type Scope } from "~/lib/perms";
import { PageHead, fmtDate, useActionToast } from "~/components/admin/ui";
import type { SiteSettings } from "~/lib/site.server";
import { cfContext } from "~/lib/context";
import { DEFAULT_REPLY, saveTg, tgConfig, tgHasToken, tgMenuButton, tgNotify, tgSetup, type TgEvent } from "~/lib/telegram.server";
import { allPublicPaths, pingIndexNow, saveSeo, seoSettings, VERIFY_META } from "~/lib/indexnow.server";

export async function loader({ context }: Route.LoaderArgs) {
  const u = requirePerm(context, "settings.write");
  const d = db(context);
  const site = json<SiteSettings>((await one<{ value: string }>(d, "SELECT value FROM settings WHERE key='site'"))?.value, {} as SiteSettings);
  const tokens = await all<{ id: string; name: string; prefix: string; scopes: string; last_used_at: number | null; expires_at: number | null; created_at: number; owner: string }>(d,
    "SELECT t.id, t.name, t.prefix, t.scopes, t.last_used_at, t.expires_at, t.created_at, u.name owner FROM api_tokens t JOIN users u ON u.id = t.user_id ORDER BY t.created_at DESC");
  const cats = await all<{ id: string; slug: string; name: string }>(d, "SELECT * FROM categories ORDER BY slug");
  const seoCfg = await seoSettings(context);
  const { env } = context.get(cfContext);
  const tgc = await tgConfig(env);
  const tg = { hasToken: tgHasToken(env), bot: tgc.bot ?? null, chatName: tgc.chatName ?? null, linked: !!tgc.chatId, events: tgc.events,
    reply: tgc.reply ?? "", strangerReply: tgc.strangerReply, defaultReply: DEFAULT_REPLY.replaceAll("{site}", env.SITE_URL ?? "https://baocuongutm.dev"),
    link: tgc.bot && tgc.linkCode && !tgc.chatId ? `https://t.me/${tgc.bot}?start=${tgc.linkCode}` : null };
  return { tg, site, tokens, seo: { verify: seoCfg.verify ?? {}, lastPing: seoCfg.lastPing ?? null, key: !!seoCfg.indexnowKey }, cats: cats.map((c) => ({ ...c, name: json<Record<string, string>>(c.name, {}) })), me: u };
}

const SiteSchema = z.object({
  name: z.string().min(1).max(80), handle: z.string().regex(/^[\w.]{1,40}$/),
  bio: z.object({ vi: z.string().max(400), en: z.string().max(400) }),
  chips: z.object({ vi: z.array(z.string().max(30)).max(8), en: z.array(z.string().max(30)).max(8) }),
  socials: z.array(z.object({ kind: z.enum(["github", "facebook", "zalo", "tiktok", "youtube", "x"]), url: z.string().url() })).max(8),
});

export async function action({ request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "settings.write");
  const f = await request.formData();
  const intent = String(f.get("intent"));
  const d = db(context);
  if (intent === "site") {
    const lines = (k: string) => String(f.get(k) ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
    const socials = lines("socials").map((l) => { const [kind, url] = l.split(/\s+/); return { kind, url }; });
    const p = SiteSchema.safeParse({
      name: String(f.get("name")), handle: String(f.get("handle")),
      bio: { vi: String(f.get("bio.vi")), en: String(f.get("bio.en")) },
      chips: { vi: String(f.get("chips.vi")).split(",").map((s) => s.trim()).filter(Boolean), en: String(f.get("chips.en")).split(",").map((s) => s.trim()).filter(Boolean) },
      socials,
    });
    if (!p.success) return data({ error: `Sai: ${p.error.issues[0]?.path.join(".")} — ${p.error.issues[0]?.message}` }, { status: 400 });
    const cur = json<Record<string, unknown>>((await one<{ value: string }>(d, "SELECT value FROM settings WHERE key='site'"))?.value, {});
    await run(d, "INSERT INTO settings (key, value) VALUES ('site', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify({ ...cur, ...p.data }));
    await audit(context, request, u.id, "settings.site");
    return { ok: true };
  }
  if (intent.startsWith("tg-")) {
    const { env } = context.get(cfContext);
    if (intent === "tg-setup") {
      try {
        const r = await tgSetup(env, new URL(request.url).origin);
        await audit(context, request, u.id, "telegram.setup");
        return { ok: true, message: `Đã cài @${r.bot}. Bấm "Mở Telegram để kết nối".` };
      } catch (e) { return data({ error: `Telegram: ${(e as Error).message}` }, { status: 400 }); }
    }
    if (intent === "tg-test") {
      const sent = await tgNotify(env, "contact", "<b>Gửi thử</b> từ Cài đặt — bot đang hoạt động.");
      return sent ? { ok: true, message: "Đã gửi tin thử" } : data({ error: "Chưa gửi được (chưa kết nối hoặc đã tắt thông báo lời nhắn)" }, { status: 400 });
    }
    if (intent === "tg-events") {
      const events = Object.fromEntries((["contact", "email", "login"] as TgEvent[]).map((k) => [k, f.get(`ev.${k}`) === "on"])) as Record<TgEvent, boolean>;
      await saveTg(env, { events });
      return { ok: true, message: "Đã lưu loại thông báo" };
    }
    if (intent === "tg-reply") {
      const reply = String(f.get("reply") ?? "").trim().slice(0, 1000);
      const strangerReply = f.get("strangerReply") === "on";
      await saveTg(env, { reply, strangerReply });
      await audit(context, request, u.id, "telegram.reply");
      return { ok: true, message: "Đã lưu tin trả lời" };
    }
    if (intent === "tg-unlink") {
      for (const a of (await tgConfig(env)).admins ?? []) await tgMenuButton(env, a.id, false);
      await saveTg(env, { chatId: undefined, chatName: undefined, admins: [] });
      await audit(context, request, u.id, "telegram.unlink");
      return { ok: true, message: "Đã ngắt kết nối chat" };
    }
  }
  if (intent === "seo") {
    const verify: Record<string, string> = Object.fromEntries(Object.keys(VERIFY_META).map((k) => [k, String(f.get(`v.${k}`) ?? "").trim().replace(/^.*content="([^"]+)".*$/s, "$1").slice(0, 200)]).filter(([, v]) => v));
    if (Object.values(verify).some((v) => !/^[\w\-.:=+/]+$/.test(v))) return data({ error: "Mã xác minh chỉ gồm chữ, số và - _ . : = + /" }, { status: 400 });
    await saveSeo(context, { verify });
    await audit(context, request, u.id, "settings.seo");
    return { ok: true, message: "Đã lưu mã xác minh" };
  }
  if (intent === "seo-ping") {
    const paths = await allPublicPaths(context);
    const status = await pingIndexNow(context, paths);
    await audit(context, request, u.id, "seo.indexnow", undefined, undefined, { count: paths.length, status });
    return status >= 200 && status < 300 ? { ok: true, message: `Đã gửi ${paths.length} URL cho Bing, Yandex, Naver, Seznam (IndexNow ${status})` } : data({ error: `IndexNow trả về ${status || "lỗi mạng"}` }, { status: 502 });
  }
  if (intent === "token") {
    const scopes = f.getAll("scopes").map(String).filter((s): s is Scope => (SCOPES as readonly string[]).includes(s));
    if (!scopes.length) return data({ error: "Chọn ít nhất một phạm vi" }, { status: 400 });
    const days = Number(f.get("days")) || null;
    const raw = await createApiToken(context, u.id, String(f.get("name") || "AI agent").slice(0, 60), scopes, days);
    await audit(context, request, u.id, "token.create", "api_token", undefined, { scopes });
    return { ok: true, message: "Đã tạo token — sao chép ngay, sẽ không hiện lại", token: raw };
  }
  if (intent === "revoke") {
    await run(d, "DELETE FROM api_tokens WHERE id = ?", String(f.get("id")));
    await audit(context, request, u.id, "token.revoke", "api_token", String(f.get("id")));
    return { ok: true, message: "Đã thu hồi" };
  }
  if (intent === "category") {
    const vi = String(f.get("vi") ?? "").trim();
    if (!vi) return data({ error: "Thiếu tên" }, { status: 400 });
    await run(d, "INSERT OR IGNORE INTO categories (id, slug, name) VALUES (?,?,?)", uid("cat_"), slugify(vi), JSON.stringify({ vi, en: String(f.get("en") ?? "").trim() || vi }));
    return { ok: true };
  }
  return data({ error: "?" }, { status: 400 });
}

export const meta = () => [{ title: "Cài đặt — CMS" }];

const SCOPE_LABEL: Record<string, string> = {
  "content:read": "Xem bài viết", "content:write": "Sửa bài viết", "crm:read": "Xem khách hàng", "crm:write": "Sửa khách hàng", "media:write": "Tải ảnh lên", "ai:use": "Dùng trợ lý AI",
};
const VERIFY_FIELDS = [["google", "Google"], ["bing", "Bing"], ["yandex", "Yandex"], ["naver", "Naver"], ["baidu", "Baidu"], ["coccoc", "Cốc Cốc"], ["pinterest", "Pinterest"], ["facebook", "Facebook"]] as const;
const SOCIAL_HINT = "facebook https://facebook.com/ten-ban\nyoutube https://youtube.com/@ten-ban";

function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card p-3.5 sm:p-5 mb-4 sm:mb-6 grid gap-3">
      <div>
        <h2 className="font-semibold text-lg">{title}</h2>
        {hint && <p className="text-sm text-muted">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function More({ title, children, open }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details className="rounded-xl border border-line px-3" open={open}>
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">{title}</summary>
      <div className="grid gap-3 pb-3">{children}</div>
    </details>
  );
}

export default function Settings() {
  const { site, tokens, cats, seo, tg } = useLoaderData<typeof loader>();
  useActionToast();
  const a = useActionData<typeof action>() as { token?: string } | undefined;
  return (
    <>
      <PageHead title="Cài đặt" />
      <Form method="post" className="card p-3.5 sm:p-5 grid gap-3 sm:grid-cols-2 mb-4 sm:mb-6">
        <input type="hidden" name="intent" value="site" />
        <h2 className="font-semibold text-lg sm:col-span-2">Thông tin trang</h2>
        <label className="field">Tên trang<input className="input" name="name" defaultValue={site.name} placeholder="Ví dụ: Bảo Cương" /></label>
        <label className="field">Tên ngắn<input className="input" name="handle" defaultValue={site.handle} placeholder="Ví dụ: baocuong" autoCapitalize="none" /></label>
        <label className="field sm:col-span-2">Giới thiệu<textarea className="input" rows={3} name="bio.vi" defaultValue={site.bio?.vi ?? ""} placeholder="Một hai câu về bạn" /><span className="text-xs text-muted">Bọc chữ trong ** ** để in đậm.</span></label>
        <label className="field sm:col-span-2">Nhãn ngắn dưới tên<input className="input" name="chips.vi" defaultValue={(site.chips?.vi ?? []).join(", ")} placeholder="Lập trình, Thiết kế, Du lịch" /><span className="text-xs text-muted">Cách nhau bằng dấu phẩy.</span></label>
        <label className="field sm:col-span-2">Mạng xã hội<textarea className="input text-sm" rows={3} name="socials" defaultValue={(site.socials ?? []).map((s) => `${s.kind} ${s.url}`).join("\n")} placeholder={SOCIAL_HINT} /><span className="text-xs text-muted">Mỗi dòng một mạng: tên rồi địa chỉ.</span></label>
        <div className="sm:col-span-2"><More title="Bản tiếng Anh (không bắt buộc)">
          <label className="field">Giới thiệu bằng tiếng Anh<textarea className="input" rows={3} name="bio.en" defaultValue={site.bio?.en ?? ""} placeholder="A short intro" /></label>
          <label className="field">Nhãn ngắn bằng tiếng Anh<input className="input" name="chips.en" defaultValue={(site.chips?.en ?? []).join(", ")} placeholder="Coding, Design, Travel" /></label>
        </More></div>
        <button className="btn btn-primary min-h-11 w-full sm:w-auto sm:justify-self-start">Lưu thông tin</button>
      </Form>

      <Group title="Thông báo Telegram" hint="Nhận tin mới về điện thoại qua Telegram.">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`badge ${tg.linked ? "text-success" : "text-muted"}`}>{tg.linked ? `Đã kết nối ${tg.chatName ?? ""}` : tg.hasToken ? "Chưa kết nối" : "Chưa có bot"}</span>
          {tg.bot && <a className="badge hover:!text-accent" href={`https://t.me/${tg.bot}`} target="_blank" rel="noreferrer">@{tg.bot}</a>}
        </div>
        {!tg.hasToken && <p className="text-sm text-muted">Cần nhờ người quản lý máy chủ gắn bot Telegram trước.</p>}
        <div className="flex flex-wrap gap-2">
          <Form method="post"><button className="btn min-h-11" name="intent" value="tg-setup" disabled={!tg.hasToken}>{tg.bot ? "Cài lại bot" : "Cài bot"}</button></Form>
          {tg.link && <a className="btn btn-primary min-h-11" href={tg.link} target="_blank" rel="noreferrer">Mở Telegram để kết nối</a>}
          {tg.linked && <Form method="post"><button className="btn min-h-11" name="intent" value="tg-test">Gửi thử</button></Form>}
          {tg.linked && <Form method="post"><button className="btn btn-plain min-h-11" name="intent" value="tg-unlink">Ngắt kết nối</button></Form>}
        </div>
        {tg.linked && (
          <Form method="post" className="grid gap-1 border-t border-line pt-3 text-sm">
            <input type="hidden" name="intent" value="tg-events" />
            <div className="font-semibold">Báo cho tôi khi có</div>
            {([["contact", "Lời nhắn từ khách"], ["email", "Thư mới"], ["login", "Đăng nhập quản trị"]] as const).map(([k, l]) => (
              <label key={k} className="flex min-h-11 items-center gap-3"><input type="checkbox" name={`ev.${k}`} defaultChecked={tg.events[k]} className="size-5 accent-[var(--accent)]" />{l}</label>
            ))}
            <div><button className="btn btn-sm min-h-11">Lưu</button></div>
          </Form>
        )}
        <div className="border-t border-line pt-3"><More title="Tự trả lời người lạ (không bắt buộc)">
          <Form method="post" className="grid gap-2 text-sm">
            <input type="hidden" name="intent" value="tg-reply" />
            <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="strangerReply" defaultChecked={tg.strangerReply} className="size-5 accent-[var(--accent)]" />Bật tự trả lời</label>
            <label className="field">Nội dung trả lời
              <textarea className="input" name="reply" rows={4} defaultValue={tg.reply} placeholder={tg.defaultReply} />
            </label>
            <p className="text-xs text-muted">Để trống sẽ dùng câu có sẵn.</p>
            <div><button className="btn btn-sm min-h-11">Lưu tin trả lời</button></div>
          </Form>
        </More></div>
      </Group>

      <Group title="Hiển thị trên Google" hint="Site đã tự báo Google và các công cụ tìm kiếm khi có bài mới.">
        <More title="Xác minh chủ sở hữu (không bắt buộc)">
          <Form method="post" className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="intent" value="seo" />
            {VERIFY_FIELDS.map(([k, l]) => (
              <label key={k} className="field">{l}<input className="input text-sm" name={`v.${k}`} defaultValue={(seo.verify as Record<string, string>)[k] ?? ""} placeholder={`Dán mã xác minh ${l} đưa cho bạn`} autoCapitalize="none" autoCorrect="off" /></label>
            ))}
            <div className="sm:col-span-2"><button className="btn btn-primary min-h-11 w-full sm:w-auto">Lưu mã</button></div>
          </Form>
        </More>
        <More title="Nâng cao">
          <Form method="post" className="grid gap-2">
            <input type="hidden" name="intent" value="seo-ping" />
            <div><button className="btn min-h-11">Báo công cụ tìm kiếm ngay</button></div>
            <span className="text-xs text-muted">{seo.lastPing ? `Lần gần nhất: ${fmtDate(seo.lastPing.at)}` : "Chưa báo lần nào"}</span>
          </Form>
        </More>
      </Group>

      <Group title="Chuyên mục blog">
        <ul className="flex flex-wrap gap-2">{cats.map((c) => <li key={c.id} className="badge">{c.name.vi}</li>)}</ul>
        <Form method="post" className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><input type="hidden" name="intent" value="category" />
          <input className="input" name="vi" aria-label="Tên chuyên mục" placeholder="Tên chuyên mục, ví dụ: Du lịch" />
          <input className="input" name="en" aria-label="Tên tiếng Anh (không bắt buộc)" placeholder="Tiếng Anh (không bắt buộc)" />
          <button className="btn min-h-11">Thêm</button>
        </Form>
      </Group>

      <Group title="Nâng cao">
        <More title="Kết nối ứng dụng khác" open={!!a?.token}>
          <p className="text-sm text-muted">Cấp khoá để công cụ hoặc trợ lý AI làm việc thay bạn.</p>
          {a?.token && <div className="card !border-accent p-3 font-mono text-sm break-all select-all">{a.token}</div>}
          <Form method="post" className="grid gap-3">
            <input type="hidden" name="intent" value="token" />
            <label className="field">Tên khoá<input className="input" name="name" placeholder="Ví dụ: Trợ lý của tôi" /></label>
            <label className="field">Hết hạn sau bao nhiêu ngày (không bắt buộc)<input className="input sm:!w-28" name="days" inputMode="numeric" placeholder="30" /></label>
            <fieldset className="grid gap-0 text-sm sm:grid-cols-2">{SCOPES.map((s) => <label key={s} className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5" name="scopes" value={s} defaultChecked={s === "content:read"} />{SCOPE_LABEL[s] ?? s}</label>)}</fieldset>
            <div><button className="btn btn-primary min-h-11 w-full sm:w-auto">Tạo khoá</button></div>
          </Form>
          <table className="table text-sm">
            <thead><tr><th>Tên</th><th>Quyền</th><th>Chủ</th><th>Dùng lần cuối</th><th>Hết hạn</th><th></th></tr></thead>
            <tbody>{tokens.map((t) => (
              <tr key={t.id}><td className="font-bold">{t.name}</td><td data-label="Quyền">{(JSON.parse(t.scopes) as string[]).map((s) => SCOPE_LABEL[s] ?? s).join(", ")}</td><td data-label="Chủ">{t.owner}</td><td data-label="Dùng lần cuối">{fmtDate(t.last_used_at)}</td><td data-label="Hết hạn">{fmtDate(t.expires_at)}</td>
                <td><Form method="post" onSubmit={(e) => { if (!confirm("Thu hồi khoá này?")) e.preventDefault(); }}><input type="hidden" name="id" value={t.id} /><button className="btn btn-sm btn-danger min-h-11" name="intent" value="revoke">Thu hồi</button></Form></td></tr>
            ))}</tbody>
          </table>
        </More>
      </Group>
    </>
  );
}
