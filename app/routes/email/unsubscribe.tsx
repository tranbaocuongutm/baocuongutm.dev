// /email/unsubscribe?s=<id>&t=<chữ ký>
//  • GET: trang xác nhận huỷ (một nút) — KHÔNG huỷ ngay khi GET vì trình quét link của hộp thư có thể tự mở link.
//  • POST: huỷ ngay. Gồm cả "huỷ một chạm" RFC 8058 (body List-Unsubscribe=One-Click do Gmail/Apple Mail gửi).
import { data, Form, useActionData, useLoaderData, useNavigation } from "react-router";
import { EmailShell } from "~/components/site/Subscribe";
import { Loader2, TriangleAlert } from "lucide-react";
import type { Route } from "./+types/unsubscribe";
import { cfContext } from "~/lib/context";
import { getSubscriber, unsubscribe, verifyLink } from "~/lib/newsletter.server";

const mask = (e: string) => { const [u, h = ""] = e.split("@"); return (u.length <= 2 ? u[0] + "•" : u[0] + "•".repeat(Math.min(6, u.length - 2)) + u.slice(-1)) + "@" + h; };

export async function loader({ request, context }: Route.LoaderArgs) {
  const { env } = context.get(cfContext);
  const u = new URL(request.url);
  const id = u.searchParams.get("s") ?? "", t = u.searchParams.get("t") ?? "";
  if (!(await verifyLink(env, id, "manage", t))) return { valid: false as const };
  const sub = await getSubscriber(env, id);
  if (!sub) return { valid: false as const };
  return { valid: true as const, id, t, email: mask(sub.email), status: sub.status, lang: sub.lang === "en" ? "en" : "vi" };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { env } = context.get(cfContext);
  const u = new URL(request.url);
  const body = await request.formData().catch(() => new FormData());
  const id = String(body.get("s") ?? u.searchParams.get("s") ?? ""), t = String(body.get("t") ?? u.searchParams.get("t") ?? "");
  if (!(await verifyLink(env, id, "manage", t))) return data({ ok: false, error: "invalid" }, { status: 400 });
  const oneClick = body.get("List-Unsubscribe") === "One-Click";
  const r = await unsubscribe(env, id, oneClick ? "one-click" : "link", String(body.get("reason") ?? "").slice(0, 300) || undefined);
  if (!r) return data({ ok: false, error: "invalid" }, { status: 400 });
  if (oneClick) return new Response("Unsubscribed", { status: 200 });
  return { ok: true };
}

export const meta = () => [{ title: "Huỷ đăng ký — baocuongutm.dev" }, { name: "robots", content: "noindex" }];

const REASONS = [
  { v: "Quá nhiều thư", l: "Nhận quá nhiều thư" },
  { v: "Không còn phù hợp", l: "Nội dung không còn phù hợp" },
  { v: "Chưa từng đăng ký", l: "Tôi chưa từng đăng ký" },
  { v: "Khác", l: "Lý do khác" },
];

export default function Unsubscribe() {
  const d = useLoaderData<typeof loader>();
  const res = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";
  if (!d.valid) {
    return (
      <EmailShell>
        <div className="card flex items-start gap-3 p-5 sm:p-6">
          <TriangleAlert className="mt-0.5 shrink-0 text-danger" size={22} aria-hidden />
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Liên kết không hợp lệ</h1>
            <p className="mt-1 text-[15px] text-muted">Liên kết huỷ này sai hoặc đã bị cắt bớt. Hãy mở lại từ thư gốc, hoặc trả lời thư đó để mình huỷ giúp bạn.</p>
          </div>
        </div>
      </EmailShell>
    );
  }
  const manage = `/email/preferences?s=${encodeURIComponent(d.id)}&t=${encodeURIComponent(d.t)}`;
  const done = d.status === "unsubscribed" || d.status === "complained" || d.status === "bounced" || (res != null && "ok" in res && res.ok === true);
  if (done) {
    return (
      <EmailShell>
        <div className="card p-5 sm:p-6" aria-live="polite">
          <h1 className="text-xl font-semibold tracking-tight">Đã huỷ</h1>
          <p className="mt-1 text-[15px] text-muted">Đã huỷ. Bạn sẽ không nhận thêm thư nào.</p>
          <a href={manage} className="mt-4 inline-block text-sm font-medium text-accent hover:underline">Đổi ý? Đăng ký lại hoặc chọn chủ đề</a>
        </div>
      </EmailShell>
    );
  }
  return (
    <EmailShell>
      <Form method="post" className="card grid gap-4 p-5 sm:p-6">
        <input type="hidden" name="s" value={d.id} />
        <input type="hidden" name="t" value={d.t} />
        <h1 className="text-xl font-semibold tracking-tight">Huỷ nhận thư cho {d.email}?</h1>
        {res != null && "error" in res && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">Không huỷ được, vui lòng thử lại.</p>}
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-[13px] font-semibold">Lý do (không bắt buộc)</legend>
          {REASONS.map((r) => (
            <label key={r.v} className="flex cursor-pointer items-center gap-3 rounded-xl border border-line p-3 text-[15px] hover:bg-fill">
              <input type="radio" name="reason" value={r.v} className="size-4 accent-[var(--accent)]" />{r.l}
            </label>
          ))}
        </fieldset>
        <button type="submit" className="btn btn-danger w-full sm:w-auto sm:justify-self-start" disabled={busy}>
          {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}Huỷ đăng ký
        </button>
        <a href={manage} className="text-sm text-muted hover:text-ink">Chỉ muốn đổi chủ đề? Quản lý đăng ký</a>
      </Form>
    </EmailShell>
  );
}
