// /email/confirm?s=&t= — bấm link trong thư xác nhận
import { Form, useActionData, useLoaderData, useNavigation } from "react-router";
import type { Route } from "./+types/confirm";
import { cfContext } from "~/lib/context";
import { confirmSubscriber, getSubscriber, signLink, verifyLink } from "~/lib/newsletter.server";
import { segmentsOf, SEGMENTS } from "~/lib/newsletter";
import { EmailShell, Subscribe } from "~/components/site/Subscribe";
import { CheckCircle2, TriangleAlert } from "lucide-react";

// GET chỉ kiểm chữ ký và hiện nút; POST mới kích hoạt — trình quét link của hộp thư không tự xác nhận hộ người dùng
async function view(env: Env, id: string, sub: { lang: string; segments: string; status: string }) {
  const lang = sub.lang === "en" ? ("en" as const) : ("vi" as const);
  const manage = `/email/preferences?s=${encodeURIComponent(id)}&t=${await signLink(env, id, "manage")}`;
  return { ok: true as const, lang, manage, done: sub.status === "active", topics: segmentsOf(sub).map((s) => SEGMENTS[s][lang]) };
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const { env } = context.get(cfContext);
  const u = new URL(request.url);
  const id = u.searchParams.get("s") ?? "", t = u.searchParams.get("t") ?? "";
  if (!(await verifyLink(env, id, "confirm", t))) return { ok: false as const };
  const sub = await getSubscriber(env, id);
  if (!sub || sub.status === "complained") return { ok: false as const };
  return { ...(await view(env, id, sub)), id, t };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { env } = context.get(cfContext);
  const f = await request.formData();
  const id = String(f.get("s") ?? ""), t = String(f.get("t") ?? "");
  const sub = await confirmSubscriber(env, id, t);
  if (!sub) return { ok: false as const };
  return { ...(await view(env, id, sub)), done: true };
}

export const meta = () => [{ title: "Xác nhận đăng ký — baocuongutm.dev" }, { name: "robots", content: "noindex" }];

export default function Confirm() {
  const l = useLoaderData<typeof loader>();
  const a = useActionData<typeof action>();
  const busy = useNavigation().state !== "idle";
  const d = a ?? l;
  if (!d.ok) {
    return (
      <EmailShell>
        <div className="card p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <TriangleAlert className="mt-0.5 shrink-0 text-danger" size={22} aria-hidden />
            <div>
              <h1 className="text-xl font-semibold tracking-tight">Liên kết không hợp lệ hoặc đã hết hạn</h1>
              <p className="mt-1 text-[15px] text-muted">Bạn có thể đăng ký lại bên dưới, mình sẽ gửi một thư xác nhận mới.</p>
            </div>
          </div>
        </div>
        <Subscribe source="confirm-retry" compact />
      </EmailShell>
    );
  }
  const vi = d.lang === "vi";
  if (!d.done && l.ok) {
    return (
      <EmailShell lang={d.lang}>
        <div className="card p-5 sm:p-6">
          <h1 className="text-xl font-semibold tracking-tight">{vi ? "Xác nhận đăng ký bản tin" : "Confirm your subscription"}</h1>
          <p className="mt-1 text-[15px] text-muted">{vi ? "Bạn sẽ nhận bài mới theo các chủ đề:" : "You'll get new posts on:"}</p>
          <div className="mt-3 flex flex-wrap gap-2">{d.topics.map((x) => <span key={x} className="badge">{x}</span>)}</div>
          <Form method="post" className="mt-5">
            <input type="hidden" name="s" value={l.id} /><input type="hidden" name="t" value={l.t} />
            <button className="btn btn-primary w-full sm:w-auto" disabled={busy}>{busy ? "…" : vi ? "Xác nhận đăng ký" : "Confirm subscription"}</button>
          </Form>
        </div>
      </EmailShell>
    );
  }
  return (
    <EmailShell lang={d.lang}>
      <div className="card p-5 sm:p-6" aria-live="polite">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 shrink-0 text-success" size={24} aria-hidden />
          <div>
            <h1 className="text-xl font-semibold tracking-tight">{vi ? "Đã xác nhận đăng ký" : "Subscription confirmed"}</h1>
            <p className="mt-1 text-[15px] text-muted">{vi ? "Cảm ơn bạn! Từ giờ bạn sẽ nhận bài mới theo các chủ đề:" : "Thank you! You'll now get new posts on:"}</p>
            <div className="mt-3 flex flex-wrap gap-2">{d.topics.map((x) => <span key={x} className="badge">{x}</span>)}</div>
            <a href={d.manage} className="btn btn-sm mt-5 inline-flex">{vi ? "Đổi chủ đề hoặc huỷ đăng ký" : "Change topics or unsubscribe"}</a>
          </div>
        </div>
      </div>
    </EmailShell>
  );
}
