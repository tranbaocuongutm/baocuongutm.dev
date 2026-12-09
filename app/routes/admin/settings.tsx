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
      const sent = await tgNotify(env, "contact", "🧪 <b>Gửi thử</b> từ Cài đặt — bot đang hoạt động.");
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

export default function Settings() {
  const { site, tokens, cats, seo, tg } = useLoaderData<typeof loader>();
  useActionToast();
  const a = useActionData<typeof action>() as { token?: string } | undefined;
  return (
    <>
      <PageHead title="Cài đặt" />
      <Form method="post" className="card p-3 sm:p-4 grid gap-3 sm:grid-cols-2 mb-5 sm:mb-8">
        <input type="hidden" name="intent" value="site" />
        <h2 className="font-semibold text-lg sm:col-span-2">Hồ sơ trang</h2>
        <label className="field">Tên<input className="input" name="name" defaultValue={site.name} /></label>
        <label className="field">Handle<input className="input" name="handle" defaultValue={site.handle} /></label>
        <label className="field">Giới thiệu (vi) — **in đậm**<textarea className="input" name="bio.vi" defaultValue={site.bio?.vi ?? ""} /></label>
        <label className="field">Bio (en)<textarea className="input" name="bio.en" defaultValue={site.bio?.en ?? ""} /></label>
        <label className="field">Nhãn (vi), phẩy ngăn cách<input className="input" name="chips.vi" defaultValue={(site.chips?.vi ?? []).join(", ")} /></label>
        <label className="field">Chips (en)<input className="input" name="chips.en" defaultValue={(site.chips?.en ?? []).join(", ")} /></label>
        <label className="field sm:col-span-2">Mạng xã hội — mỗi dòng: <code>loại url</code> (github, facebook, zalo, tiktok, youtube, x)
          <textarea className="input font-mono text-sm" name="socials" defaultValue={(site.socials ?? []).map((s) => `${s.kind} ${s.url}`).join("\n")} />
        </label>
        <button className="btn btn-primary justify-self-start">Lưu hồ sơ</button>
      </Form>

      <section className="card p-3 sm:p-4 mb-5 sm:mb-8">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold text-lg">Thông báo Telegram</h2>
          <span className={`badge ${tg.linked ? "text-success" : "text-muted"}`}>{tg.linked ? `Đã kết nối ${tg.chatName ?? ""}` : tg.hasToken ? "Chưa kết nối chat" : "Chưa có token"}</span>
          {tg.bot && <a className="badge hover:!text-accent" href={`https://t.me/${tg.bot}`} target="_blank" rel="noreferrer">@{tg.bot}</a>}
        </div>
        <p className="text-sm text-muted mt-1 mb-3">Lời nhắn form liên hệ, thư mới và cảnh báo đăng nhập gửi thẳng về Telegram.
          {!tg.hasToken && <> Tạo bot với @BotFather rồi lưu token: <code>npx wrangler secret put TELEGRAM_BOT_TOKEN</code>.</>}</p>
        <div className="flex flex-wrap gap-2">
          <Form method="post"><button className="btn" name="intent" value="tg-setup" disabled={!tg.hasToken}>{tg.bot ? "Cài lại bot & tạo mã kết nối" : "Cài bot"}</button></Form>
          {tg.link && <a className="btn btn-primary" href={tg.link} target="_blank" rel="noreferrer">Mở Telegram để kết nối</a>}
          {tg.linked && <Form method="post"><button className="btn" name="intent" value="tg-test">Gửi thử</button></Form>}
          {tg.linked && <Form method="post"><button className="btn btn-plain" name="intent" value="tg-unlink">Ngắt kết nối</button></Form>}
        </div>
        {tg.linked && (
          <Form method="post" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 text-sm">
            <input type="hidden" name="intent" value="tg-events" />
            {([["contact", "Lời nhắn form"], ["email", "Thư mới"], ["login", "Đăng nhập quản trị"]] as const).map(([k, l]) => (
              <label key={k} className="flex items-center gap-2"><input type="checkbox" name={`ev.${k}`} defaultChecked={tg.events[k]} className="size-4 accent-[var(--accent)]" />{l}</label>
            ))}
            <button className="btn btn-sm">Lưu</button>
          </Form>
        )}
        <Form method="post" className="mt-3 grid gap-2 border-t border-line pt-3 text-sm">
          <input type="hidden" name="intent" value="tg-reply" />
          <label className="flex items-center gap-2"><input type="checkbox" name="strangerReply" defaultChecked={tg.strangerReply} className="size-4 accent-[var(--accent)]" />Tự trả lời người lạ (tối đa 1 lần / 6 giờ mỗi người)</label>
          <label className="field">Tin trả lời người lạ
            <textarea className="input" name="reply" rows={4} defaultValue={tg.reply} placeholder={tg.defaultReply} />
          </label>
          <p className="text-xs text-muted">Để trống = dùng câu mặc định. {"{site}"} sẽ thay bằng địa chỉ web. Bot cũng tự rời mọi nhóm/kênh nó bị thêm vào.</p>
          <div><button className="btn btn-sm">Lưu tin trả lời</button></div>
        </Form>
      </section>

      <section className="card p-3 sm:p-4 mb-5 sm:mb-8">
        <h2 className="font-semibold text-lg">SEO & công cụ tìm kiếm</h2>
        <p className="text-sm text-muted mb-3">Sitemap, robots.txt, llms.txt, RSS toàn văn và dữ liệu có cấu trúc đã bật sẵn. Bài đăng/sửa được tự báo qua IndexNow (Bing, Cốc Cốc, Yandex, Naver, Seznam). Google: thêm trang trong Search Console rồi dán mã xác minh dưới đây.</p>
        <div className="flex flex-wrap gap-2 mb-3 text-sm">
          {["/sitemap.xml", "/robots.txt", "/llms.txt", "/llms-full.txt", "/rss.xml", "/indexnow.txt"].map((p) => <a key={p} href={p} target="_blank" className="badge !text-[12px] hover:!text-accent">{p}</a>)}
        </div>
        <Form method="post" className="grid gap-2 sm:grid-cols-2">
          <input type="hidden" name="intent" value="seo" />
          {([["google", "Google Search Console"], ["bing", "Bing Webmaster"], ["yandex", "Yandex Webmaster"], ["naver", "Naver Search Advisor"], ["baidu", "Baidu"], ["coccoc", "Cốc Cốc"], ["pinterest", "Pinterest"], ["facebook", "Facebook (domain)"]] as const).map(([k, l]) => (
            <label key={k} className="field">{l}<input className="input font-mono text-sm" name={`v.${k}`} defaultValue={(seo.verify as Record<string, string>)[k] ?? ""} placeholder="dán mã hoặc cả thẻ <meta …>" /></label>
          ))}
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <button className="btn btn-primary">Lưu mã xác minh</button>
          </div>
        </Form>
        <Form method="post" className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <input type="hidden" name="intent" value="seo-ping" />
          <button className="btn">Gửi toàn bộ URL cho công cụ tìm kiếm</button>
          <span className="text-xs text-muted">{seo.lastPing ? `Lần gần nhất: ${fmtDate(seo.lastPing.at)} · ${seo.lastPing.count} URL · mã ${seo.lastPing.status}` : "Chưa gửi lần nào"}</span>
        </Form>
      </section>

      <section className="card p-3 sm:p-4 mb-5 sm:mb-8">
        <h2 className="font-semibold text-lg">API token cho AI agent & tích hợp</h2>
        <p className="text-sm text-muted mb-3">Dùng header <code>Authorization: Bearer bc_…</code> với <code>/api/v1</code>. Chỉ lưu bản băm; token chỉ hiện một lần.</p>
        {a?.token && <div className="card !border-accent p-3 mb-3 font-mono text-sm break-all select-all">{a.token}</div>}
        <Form method="post" className="flex flex-wrap gap-3 items-end mb-3 sm:mb-4">
          <input type="hidden" name="intent" value="token" />
          <label className="field">Tên<input className="input" name="name" placeholder="vd: Claude agent" /></label>
          <label className="field">Hết hạn sau (ngày, trống = không)<input className="input !w-28" name="days" inputMode="numeric" /></label>
          <fieldset className="flex flex-wrap gap-3 text-sm font-bold">{SCOPES.map((s) => <label key={s} className="flex gap-1 items-center"><input type="checkbox" name="scopes" value={s} defaultChecked={s === "content:read"} />{s}</label>)}</fieldset>
          <button className="btn btn-primary">Tạo token</button>
        </Form>
        <table className="table text-sm">
          <thead><tr><th>Tên</th><th>Tiền tố</th><th>Phạm vi</th><th>Chủ</th><th>Dùng lần cuối</th><th>Hết hạn</th><th></th></tr></thead>
          <tbody>{tokens.map((t) => (
            <tr key={t.id}><td className="font-bold">{t.name}</td><td data-label="Tiền tố" className="font-mono">{t.prefix}…</td><td data-label="Phạm vi">{JSON.parse(t.scopes).join(", ")}</td><td data-label="Chủ">{t.owner}</td><td data-label="Dùng lần cuối">{fmtDate(t.last_used_at)}</td><td data-label="Hết hạn">{fmtDate(t.expires_at)}</td>
              <td><Form method="post"><input type="hidden" name="id" value={t.id} /><button className="btn btn-sm btn-danger" name="intent" value="revoke">Thu hồi</button></Form></td></tr>
          ))}</tbody>
        </table>
      </section>

      <section className="card p-3 sm:p-4">
        <h2 className="font-semibold text-lg mb-2">Chuyên mục blog</h2>
        <ul className="flex flex-wrap gap-2 mb-3">{cats.map((c) => <li key={c.id} className="badge">{c.name.vi} / {c.name.en}</li>)}</ul>
        <Form method="post" className="flex gap-2"><input type="hidden" name="intent" value="category" /><input className="input" name="vi" placeholder="Tên (vi)" /><input className="input" name="en" placeholder="Name (en)" /><button className="btn">Thêm</button></Form>
      </section>
    </>
  );
}
