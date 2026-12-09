// /email/preferences?s=&t= — quản lý chủ đề / huỷ (chữ ký "manage")
import { data, useLoaderData, useActionData, useNavigation, Form } from "react-router";
import type { Route } from "./+types/preferences";
import { cfContext } from "~/lib/context";
import { getSubscriber, setSegments, unsubscribe, verifyLink } from "~/lib/newsletter.server";
import { segmentsOf, SEGMENTS, type Segment } from "~/lib/newsletter";
import { EmailShell, Subscribe } from "~/components/site/Subscribe";
import { Loader2, TriangleAlert } from "lucide-react";

const mask = (e: string) => { const [u, h = ""] = e.split("@"); return (u.length <= 2 ? u[0] + "•" : u[0] + "•".repeat(Math.min(6, u.length - 2)) + u.slice(-1)) + "@" + h; };

export async function loader({ request, context }: Route.LoaderArgs) {
  const { env } = context.get(cfContext);
  const u = new URL(request.url);
  const id = u.searchParams.get("s") ?? "", t = u.searchParams.get("t") ?? "";
  if (!(await verifyLink(env, id, "manage", t))) return { valid: false as const };
  const sub = await getSubscriber(env, id);
  if (!sub) return { valid: false as const };
  return {
    valid: true as const, email: mask(sub.email), status: sub.status, segments: segmentsOf(sub),
    lang: sub.lang === "en" ? ("en" as const) : ("vi" as const),
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { env } = context.get(cfContext);
  const u = new URL(request.url);
  const id = u.searchParams.get("s") ?? "", t = u.searchParams.get("t") ?? "";
  if (!(await verifyLink(env, id, "manage", t))) return data({ ok: false as const, error: "invalid" as const }, { status: 400 });
  const f = await request.formData();
  if (f.get("intent") === "unsubscribe") {
    const r = await unsubscribe(env, id, "link");
    return r ? { ok: true as const, done: "unsubscribed" as const } : data({ ok: false as const, error: "invalid" as const }, { status: 400 });
  }
  const sub = await getSubscriber(env, id);
  if (!sub || sub.status !== "active") return data({ ok: false as const, error: "inactive" as const }, { status: 400 });
  const r = await setSegments(env, id, f.getAll("segments").map(String));
  if (!r) return data({ ok: false as const, error: "invalid" as const }, { status: 400 });
  return { ok: true as const, done: r.status === "unsubscribed" ? ("unsubscribed" as const) : ("saved" as const) };
}

export const meta = () => [{ title: "Quản lý đăng ký — baocuongutm.dev" }, { name: "robots", content: "noindex" }];

export default function Preferences() {
  const d = useLoaderData<typeof loader>();
  const res = useActionData<typeof action>();
  const nav = useNavigation();
  const busy = nav.state !== "idle";
  if (!d.valid) {
    return (
      <EmailShell>
        <div className="card flex items-start gap-3 p-5 sm:p-6">
          <TriangleAlert className="mt-0.5 shrink-0 text-danger" size={22} aria-hidden />
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Liên kết không hợp lệ</h1>
            <p className="mt-1 text-[15px] text-muted">Liên kết quản lý này sai hoặc không còn dùng được. Hãy dùng liên kết trong thư gần nhất bạn nhận.</p>
          </div>
        </div>
      </EmailShell>
    );
  }
  const vi = d.lang === "vi";
  const unsubscribed = d.status === "unsubscribed" || d.status === "bounced" || d.status === "complained" || (res?.ok === true && res.done === "unsubscribed");
  const statusLabel: Record<string, string> = vi
    ? { pending: "Chờ xác nhận", active: "Đang nhận thư", unsubscribed: "Đã huỷ", bounced: "Email không nhận được", complained: "Đã huỷ" }
    : { pending: "Awaiting confirmation", active: "Subscribed", unsubscribed: "Unsubscribed", bounced: "Email bounced", complained: "Unsubscribed" };
  const shown = unsubscribed && d.status === "active" ? "unsubscribed" : d.status;
  const msg = res?.ok
    ? res.done === "saved" ? (vi ? "Đã lưu chủ đề của bạn." : "Your topics are saved.") : (vi ? "Đã huỷ đăng ký. Bạn sẽ không nhận thêm thư nào." : "Unsubscribed. You won't receive any more emails.")
    : res ? (res.error === "inactive" ? (vi ? "Đăng ký này chưa hoạt động nên chưa thể đổi chủ đề." : "This subscription isn't active yet.") : (vi ? "Có lỗi xảy ra, vui lòng thử lại." : "Something went wrong. Please try again.")) : null;
  const canResub = unsubscribed && d.status !== "complained";

  return (
    <EmailShell lang={d.lang}>
      <div className="card p-5 sm:p-6">
        <h1 className="text-xl font-semibold tracking-tight">{vi ? "Quản lý đăng ký" : "Manage subscription"}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[15px]">
          <span className="font-medium">{d.email}</span>
          <span className="badge">{statusLabel[shown]}</span>
        </div>
        {msg && <p role="status" aria-live="polite" className={`mt-4 rounded-xl px-3 py-2 text-sm ${res?.ok ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>{msg}</p>}
        {!unsubscribed && (
          <Form method="post" className="mt-5 grid gap-3">
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-[13px] font-semibold">{vi ? "Chủ đề bạn muốn nhận" : "Topics you want"}</legend>
              {(Object.keys(SEGMENTS) as Segment[]).map((s) => (
                <label key={s} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 hover:bg-fill">
                  <input type="checkbox" name="segments" value={s} defaultChecked={d.segments.includes(s)} className="mt-1 size-4 accent-[var(--accent)]" />
                  <span><span className="block text-[15px] font-semibold">{SEGMENTS[s][d.lang]}</span>
                    <span className="block text-[13px] text-muted">{vi ? SEGMENTS[s].hint : s === "owner" ? "Running a café, coffee cart or F&B business" : "Indie games, pixel art, Godot and community updates"}</span></span>
                </label>
              ))}
            </fieldset>
            <p className="text-xs text-muted">{vi ? "Bỏ chọn hết các chủ đề đồng nghĩa với huỷ đăng ký." : "Unticking every topic unsubscribes you."}</p>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
              <button type="submit" name="intent" value="save" className="btn btn-primary" disabled={busy}>
                {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}{vi ? "Lưu" : "Save"}
              </button>
              <button type="submit" name="intent" value="unsubscribe" className="btn btn-danger" disabled={busy}>{vi ? "Huỷ toàn bộ" : "Unsubscribe from all"}</button>
            </div>
          </Form>
        )}
        {canResub && (
          <p className="mt-5 text-sm text-muted">{vi ? "Bạn đổi ý? Đăng ký lại bên dưới, mình sẽ gửi thư xác nhận mới." : "Changed your mind? Subscribe again below and we'll send a new confirmation email."}</p>
        )}
      </div>
      {canResub && <Subscribe source="preferences-resub" lang={d.lang} compact />}
    </EmailShell>
  );
}
