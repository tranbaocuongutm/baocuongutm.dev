import { Link, useLoaderData, useRouteLoaderData } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "~/lib/api-client";
import { Bars } from "~/components/admin/Bars";
import { PageHead, fmtDate, fmtVnd } from "~/components/admin/ui";
import type { loader as layoutLoader } from "./layout";
import { Icon } from "~/components/admin/icons";
import type { Route } from "./+types/dashboard";
import { requirePerm } from "~/lib/auth.server";
import { db, env, now } from "~/lib/db.server";
import { tgConfig, tgHasToken } from "~/lib/telegram.server";
import { TONE_CLASS, statusLabel, statusTone } from "~/lib/status";
import { can } from "~/lib/perms";

type Stats = {
  posts: { status: string; n: number }[]; contacts: { stage: string; n: number }[];
  deals: { stage: string; n: number; total: number }[]; media: { n: number; bytes: number };
  activities: { id: string; kind: string; content: string; created_at: number; contact_id: string; name: string }[];
  leadsWeek: { day: string; n: number }[];
};

type Health = "ok" | "warn" | "bad" | "off";
const DOT: Record<Health, string> = { ok: "bg-success", warn: "bg-warning", bad: "bg-danger", off: "bg-muted/40" };
const POSTS_ORDER = ["published", "scheduled", "review", "draft", "archived"];
const CRON_MAX_MIN = 15;

/**
 * Số liệu khối "Trạng thái hệ thống". Mỗi vai trò chỉ nhận phần được phép:
 * posts.read → bài viết · crm.read → thư · settings.write → cron + Telegram · modules.write → AI.
 * Phần không được phép trả về null (UI ẩn thẻ tương ứng). Việc mở luôn có sẵn cho mọi vai trò có dashboard.
 */
export async function loader({ context }: Route.LoaderArgs) {
  const u = requirePerm(context, "dashboard");
  const seePosts = can(u.role, "posts.read");
  const seeMail = can(u.role, "crm.read");
  const seeSettings = can(u.role, "settings.write");
  const seeAi = can(u.role, "modules.write");
  const d = db(context);
  const e = env(context);
  const t = now();

  // Gộp mọi truy vấn được phép vào một batch D1; việc mở luôn được đọc
  const stmts = [d.prepare("SELECT SUM(done = 0) open, SUM(done = 0 AND due_at IS NOT NULL AND due_at < ?) late FROM tasks").bind(t)];
  const iPosts = seePosts ? stmts.push(d.prepare("SELECT status, COUNT(*) n FROM posts WHERE type = 'post' GROUP BY status")) - 1 : -1;
  const iMail = seeMail ? stmts.push(d.prepare("SELECT SUM(direction = 'in' AND is_read = 0 AND status != 'spam') unread, SUM(status = 'failed') failed FROM email_messages")) - 1 : -1;
  const iAi = seeAi ? stmts.push(d.prepare("SELECT enabled FROM extensions WHERE key = 'ai'")) - 1 : -1;
  const [rs, cfg] = await Promise.all([
    d.batch(stmts),
    seeSettings ? tgConfig(e) : Promise.resolve(null),
  ]);

  const task = (rs[0].results[0] ?? {}) as { open?: number | null; late?: number | null };
  const open = Number(task.open ?? 0);
  const late = Number(task.late ?? 0);

  // Bài viết
  const posts = iPosts >= 0 ? (rs[iPosts].results as { status: string; n: number }[]) : null;
  const postN = (s: string) => posts?.find((p) => p.status === s)?.n ?? 0;
  const postsHealth = (postN("review") > 0 ? "warn" : "ok") as Health;

  // Thư
  const mailRow = iMail >= 0 ? ((rs[iMail].results[0] ?? {}) as { unread?: number | null; failed?: number | null }) : null;
  const unread = Number(mailRow?.unread ?? 0);
  const failed = Number(mailRow?.failed ?? 0);
  const mailHealth = (failed > 0 ? "bad" : unread > 0 ? "warn" : "ok") as Health;

  // AI
  const aiOn = iAi >= 0 ? !!(rs[iAi].results[0] as { enabled?: number } | undefined)?.enabled : null;

  // Cron + Telegram (cùng cấu hình)
  const admins = cfg?.admins?.length ?? 0;
  const linked = admins > 0;
  const hasToken = cfg ? tgHasToken(e) : false;
  // Cron chỉ ghi lastCron khi đã có quản trị viên Telegram (xem tgCron) → chưa liên kết thì không đánh giá được
  const last = cfg?.lastCron;
  const cronMin = last ? Math.floor((t - last) / 60) : null;
  const cronHealth = (!linked ? "off" : cronMin === null || cronMin > CRON_MAX_MIN ? "bad" : "ok") as Health;
  const tgHealth = (!hasToken ? "bad" : !linked ? "warn" : "ok") as Health;

  return {
    posts: posts ? { rows: posts, health: postsHealth } : null,
    tasks: { open, late, health: (late > 0 ? "warn" : "ok") as Health },
    mail: mailRow ? { unread, failed, health: mailHealth } : null,
    cron: cfg ? { at: last ?? null, min: cronMin, linked, health: cronHealth } : null,
    tg: cfg ? { linked, admins, bot: cfg.bot ?? null, hasToken, health: tgHealth } : null,
    ai: aiOn === null ? null : { on: aiOn, health: (aiOn ? "ok" : "off") as Health },
  };
}

export const meta = () => [{ title: "Tổng quan — CMS" }];

const KIND_LABEL: Record<string, string> = { note: "Ghi chú", call: "Cuộc gọi", email: "Email", meeting: "Cuộc hẹn", task: "Việc", stage: "Giai đoạn" };
const STAGE_LABEL: Record<string, string> = { new: "Mới", proposal: "Báo giá", negotiation: "Thương lượng", won: "Chốt", lost: "Mất" };

type Issue = { text: string; to: string; health: Health };

export default function Dashboard() {
  const { user } = useRouteLoaderData<typeof layoutLoader>("routes/admin/layout")!;
  const sys = useLoaderData<typeof loader>();
  const postRows = sys.posts?.rows ?? [];
  const postN = (s: string) => postRows.find((p) => p.status === s)?.n ?? 0;
  const postTotal = postRows.reduce((a, b) => a + b.n, 0);

  // Mọi việc cần xem, nói bằng lời thường — chỉ theo quyền của người dùng
  const issues: Issue[] = [];
  if (sys.posts && postN("review") > 0) issues.push({ text: `${postN("review")} bài đang chờ duyệt`, to: "/admin/posts?status=review", health: "warn" });
  if (sys.tasks.late > 0) issues.push({ text: `${sys.tasks.late} việc quá hạn`, to: "/admin/tasks?f=late", health: "warn" });
  if (sys.mail && sys.mail.failed > 0) issues.push({ text: `${sys.mail.failed} thư gửi không được`, to: "/admin/inbox", health: "bad" });
  if (sys.mail && sys.mail.unread > 0) issues.push({ text: `${sys.mail.unread} thư chưa đọc`, to: "/admin/inbox", health: "warn" });
  if (sys.cron && sys.cron.health === "bad") issues.push({ text: "Việc tự động có vẻ đã dừng", to: "/admin/settings", health: "bad" });
  if (sys.tg && sys.tg.health !== "ok") issues.push({ text: sys.tg.hasToken ? "Telegram chưa nối với quản trị viên" : "Telegram chưa được cài đặt", to: "/admin/settings", health: sys.tg.health });
  const allGood = issues.length === 0;

  const { data, isLoading } = useQuery({ queryKey: ["stats"], queryFn: () => api<Stats>("/api/admin/stats"), refetchInterval: 60_000 });
  const count = (arr: { n: number }[] | undefined) => arr?.reduce((a, b) => a + b.n, 0) ?? 0;
  const published = data?.posts.find((p) => p.status === "published")?.n ?? 0;
  const pipeline = data?.deals.filter((d) => !["won", "lost"].includes(d.stage)).reduce((a, b) => a + b.total, 0) ?? 0;
  const won = data?.deals.find((d) => d.stage === "won")?.total ?? 0;
  const tiles = [
    { label: "Bài đã đăng", value: String(published), sub: `${count(data?.posts)} bài tất cả`, to: "/admin/posts" },
    { label: "Khách hàng", value: String(count(data?.contacts)), sub: `${data?.contacts.find((c) => c.stage === "lead")?.n ?? 0} khách mới`, to: "/admin/crm" },
    { label: "Đơn đang theo", value: fmtVnd(pipeline), sub: `Đã chốt ${fmtVnd(won)}`, to: "/admin/crm?view=pipeline" },
    { label: "Ảnh và tệp", value: String(data?.media.n ?? 0), sub: `${((data?.media.bytes ?? 0) / 1048576).toFixed(1)} MB đã dùng`, to: "/admin/media" },
  ];
  return (
    <>
      <PageHead title={`Chào ${user.name.split(" ").pop()}`}>
        <Link to="/admin/pages" className="btn min-h-11">Các trang</Link>
        <Link to="/admin/posts/new" className="btn btn-primary min-h-11"><Icon name="plus" size={16} /> Viết bài mới</Link>
      </PageHead>
      <section aria-labelledby="sys-h" className="mb-5 sm:mb-8">
        <h2 id="sys-h" className="sr-only">Tình hình chung</h2>
        <div className="card min-w-0 p-3.5 sm:p-5">
          <div className="flex min-w-0 items-center gap-2">
            <span className={`size-2.5 shrink-0 rounded-full ${allGood ? DOT.ok : DOT.warn}`} aria-hidden />
            <b className="min-w-0 break-words">{allGood ? "Mọi thứ đang chạy tốt" : "Cần xem:"}</b>
          </div>
          {!allGood && (
            <ul className="mt-2 divide-y divide-dashed divide-muted/40">
              {issues.map((i) => (
                <li key={i.text}>
                  <Link to={i.to} className="flex min-h-11 min-w-0 items-center gap-2 py-2">
                    <span className={`size-2 shrink-0 rounded-full ${DOT[i.health]}`} aria-hidden />
                    <span className="min-w-0 flex-1 break-words">{i.text}</span>
                    <span className="shrink-0 text-sm text-muted">Xem</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        {sys.posts && (
        <div className="card p-3.5 sm:p-5 mt-3 sm:mt-4">
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <h3 className="font-semibold">Bài viết</h3>
            <span className="text-sm text-muted">{postTotal} bài</span>
          </div>
          {postTotal ? (
            <>
              <div role="img" aria-label={POSTS_ORDER.map((s) => `${statusLabel(s)}: ${postN(s)}`).join(", ")}
                className="flex h-3 w-full overflow-hidden rounded-full bg-muted/20">
                {POSTS_ORDER.filter((s) => postN(s) > 0).map((s) => (
                  <div key={s} title={`${statusLabel(s)}: ${postN(s)}`} className={`${TONE_CLASS[statusTone(s)]} bg-current`}
                    style={{ width: `${(postN(s) / postTotal) * 100}%` }} />
                ))}
              </div>
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
                {POSTS_ORDER.map((s) => (
                  <li key={s} className="flex items-center gap-1.5">
                    <span className={`size-2.5 rounded-full bg-current ${TONE_CLASS[statusTone(s)]}`} aria-hidden />
                    <span>{statusLabel(s)}</span>
                    <b className="font-semibold">{postN(s)}</b>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-muted py-4 text-center">Chưa có bài viết nào.</p>
          )}
        </div>
        )}
      </section>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {tiles.map((t, i) => (
          <Link key={t.label} to={t.to} className="block min-w-0">
            <div className="card min-w-0 p-3.5 sm:p-5 hover:shadow-md transition" data-i={i}>
              <div className="text-xs font-semibold text-muted">{t.label}</div>
              <div className="mt-0.5 break-words text-xl font-semibold sm:mt-1 sm:text-3xl">{isLoading ? "…" : t.value}</div>
              <div className="break-words text-sm text-muted">{t.sub}</div>
            </div>
          </Link>
        ))}
      </div>
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-2 mt-5 sm:mt-8">
        <div className="card p-3.5 sm:p-5">
          <h2 className="font-semibold mb-3">Khách mới 14 ngày qua</h2>
          {data?.leadsWeek.length ? <Bars data={data.leadsWeek.map((d) => ({ label: d.day, value: d.n }))} /> : <p className="text-muted py-6 sm:py-10 text-center">Chưa có khách mới.</p>}
        </div>
        <div className="card p-3.5 sm:p-5">
          <h2 className="font-semibold mb-3">Đơn theo giai đoạn</h2>
          <Bars color="var(--success)" format={(n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}tr` : String(n))}
            data={["new", "proposal", "negotiation", "won", "lost"].map((s) => ({ label: STAGE_LABEL[s], value: data?.deals.find((d) => d.stage === s)?.total ?? 0 }))} />
        </div>
      </div>
      {!!data?.activities.length && (
        <section className="mt-5 sm:mt-8">
          <h2 className="font-semibold text-lg mb-3">Hoạt động gần đây với khách</h2>
          <div className="card divide-y divide-dashed divide-muted/40">
            {data.activities.map((a) => (
              <Link key={a.id} to={`/admin/crm/${a.contact_id}`} className="block min-h-11 min-w-0 p-3 hover:bg-bg">
                <div className="flex min-w-0 items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate font-bold">{a.name}</span>
                  <span className="shrink-0 text-xs text-muted">{fmtDate(a.created_at)}</span>
                </div>
                <div className="mt-0.5 flex min-w-0 items-center gap-2">
                  <span className="badge shrink-0 text-muted">{KIND_LABEL[a.kind] ?? a.kind}</span>
                  <span className="min-w-0 truncate text-sm text-muted">{a.content}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
