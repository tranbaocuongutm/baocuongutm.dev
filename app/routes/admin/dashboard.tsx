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
const HEALTH_TEXT: Record<Health, string> = { ok: "Ổn", warn: "Cần chú ý", bad: "Lỗi", off: "Đang tắt" };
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

type SysTileProps = { icon: string; label: string; value: string; sub: string; health: Health; to: string; wide?: boolean };

function SysTile({ icon, label, value, sub, health, to, wide }: SysTileProps) {
  // Số thuần → cỡ lớn; chữ/đơn vị ("39 phút", "Đã kết nối") → cỡ nhỏ để không vỡ dòng trên 375px
  const big = /^\d+$/.test(value);
  return (
    <Link to={to} title={HEALTH_TEXT[health]} className={`card block min-w-0 p-3.5 sm:p-5 hover:shadow-md transition ${wide ? "lg:col-span-2" : ""}`}>
      <div className="flex min-w-0 items-start gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
        <span className="shrink-0"><Icon name={icon} size={16} /></span>
        <span className="min-w-0 break-words leading-tight">{label}</span>
        <span className={`ml-auto mt-0.5 size-2.5 shrink-0 rounded-full ${DOT[health]}`} aria-hidden />
        <span className="sr-only">{HEALTH_TEXT[health]}</span>
      </div>
      <div className={`mt-1 min-w-0 break-words font-semibold ${big ? "text-2xl sm:text-3xl" : "text-lg sm:text-xl"}`}>{value}</div>
      <div className="min-w-0 break-words text-sm font-semibold text-muted">{sub}</div>
    </Link>
  );
}

export default function Dashboard() {
  const { user } = useRouteLoaderData<typeof layoutLoader>("routes/admin/layout")!;
  const sys = useLoaderData<typeof loader>();
  const postRows = sys.posts?.rows ?? [];
  const postN = (s: string) => postRows.find((p) => p.status === s)?.n ?? 0;
  const postTotal = postRows.reduce((a, b) => a + b.n, 0);

  // Thẻ hiển thị theo quyền — thẻ không có quyền không được tạo
  const sysTiles: SysTileProps[] = [];
  if (sys.posts) sysTiles.push({
    icon: "posts", label: "Bài viết", value: String(postTotal), health: sys.posts.health,
    sub: `${postN("review")} chờ duyệt · ${postN("draft")} nháp`,
    to: postN("review") ? "/admin/posts?status=review" : "/admin/posts",
  });
  sysTiles.push({
    icon: "checkCircle", label: "Việc mở", value: String(sys.tasks.open), health: sys.tasks.health,
    sub: sys.tasks.late ? `${sys.tasks.late} quá hạn` : "Không có việc quá hạn",
    to: sys.tasks.late ? "/admin/tasks?f=late" : "/admin/tasks",
  });
  if (sys.mail) sysTiles.push({
    icon: "mail", label: "Thư mới", value: String(sys.mail.unread), health: sys.mail.health,
    sub: `${sys.mail.failed} thư gửi lỗi`, to: "/admin/inbox",
  });
  if (sys.cron) {
    const { min, at, linked, health } = sys.cron;
    const value = min === null ? "—" : min < 1 ? "< 1 phút" : `${min} phút`;
    const sub = !linked ? "Cần kết nối Telegram để theo dõi"
      : at === null ? "Chưa ghi nhận lần chạy nào"
      : `Lần chạy cuối: ${fmtDate(at)}${health === "bad" ? ` · quá ${CRON_MAX_MIN} phút` : ""}`;
    sysTiles.push({ icon: "history", label: "Cron", value, health, sub, to: "/admin/settings" });
  }
  if (sys.tg) {
    const { linked, admins, bot, hasToken, health } = sys.tg;
    // Thiếu token thì không bao giờ báo "Đã kết nối"
    sysTiles.push({
      icon: "bot", label: "Telegram", wide: true, health,
      value: !hasToken ? "Thiếu token" : !linked ? "Chưa liên kết" : "Đã kết nối",
      sub: !hasToken ? "Chưa cài mã bot (secret)" : !linked ? "Chưa có quản trị viên" : `${admins} quản trị viên${bot ? ` · @${bot}` : ""}`,
      to: "/admin/settings",
    });
  }
  if (sys.ai) sysTiles.push({
    icon: "ai", label: "AI", wide: true, health: sys.ai.health,
    value: sys.ai.on ? "Đang bật" : "Đang tắt",
    sub: "Module AI trong Extensions", to: "/admin/extensions",
  });

  const { data, isLoading } = useQuery({ queryKey: ["stats"], queryFn: () => api<Stats>("/api/admin/stats"), refetchInterval: 60_000 });
  const count = (arr: { n: number }[] | undefined) => arr?.reduce((a, b) => a + b.n, 0) ?? 0;
  const published = data?.posts.find((p) => p.status === "published")?.n ?? 0;
  const pipeline = data?.deals.filter((d) => !["won", "lost"].includes(d.stage)).reduce((a, b) => a + b.total, 0) ?? 0;
  const won = data?.deals.find((d) => d.stage === "won")?.total ?? 0;
  const tiles = [
    { label: "Bài viết đã đăng", value: String(published), sub: `${count(data?.posts)} tổng`, to: "/admin/posts" },
    { label: "Khách hàng", value: String(count(data?.contacts)), sub: `${data?.contacts.find((c) => c.stage === "lead")?.n ?? 0} lead mới`, to: "/admin/crm" },
    { label: "Pipeline đang mở", value: fmtVnd(pipeline), sub: `Đã chốt ${fmtVnd(won)}`, to: "/admin/crm?view=pipeline" },
    { label: "Media", value: String(data?.media.n ?? 0), sub: `${((data?.media.bytes ?? 0) / 1048576).toFixed(1)} MB trên R2`, to: "/admin/media" },
  ];
  return (
    <>
      <PageHead title={`Chào ${user.name.split(" ").pop()} 👋`}>
        <Link to="/admin/pages" className="btn">Quản lý trang</Link>
        <Link to="/admin/posts/new" className="btn btn-primary"><Icon name="plus" size={16} /> Bài viết mới</Link>
      </PageHead>
      {sysTiles.length > 0 && (
      <section aria-labelledby="sys-h" className="mb-5 sm:mb-8">
        <h2 id="sys-h" className="font-semibold text-lg mb-3">Trạng thái hệ thống</h2>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {sysTiles.map((t) => <SysTile key={t.label} {...t} />)}
        </div>
        {sys.posts && (
        <div className="card p-3.5 sm:p-5 mt-3 sm:mt-4">
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <h3 className="font-semibold">Bài viết theo trạng thái</h3>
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
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {tiles.map((t, i) => (
          <Link key={t.label} to={t.to}>
            <div className="card p-3.5 sm:p-5 hover:shadow-md transition" data-i={i}>
              <div className="text-xs font-semibold uppercase tracking-wider text-muted">{t.label}</div>
              <div className="text-2xl font-semibold mt-0.5 sm:text-3xl sm:mt-1">{isLoading ? "…" : t.value}</div>
              <div className="text-sm font-semibold text-muted">{t.sub}</div>
            </div>
          </Link>
        ))}
      </div>
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-2 mt-5 sm:mt-8">
        <div className="card p-3.5 sm:p-5">
          <h2 className="font-semibold mb-3">Lead mới 14 ngày</h2>
          {data?.leadsWeek.length ? <Bars data={data.leadsWeek.map((d) => ({ label: d.day, value: d.n }))} /> : <p className="text-muted py-6 sm:py-10 text-center">Chưa có lead nào.</p>}
        </div>
        <div className="card p-3.5 sm:p-5">
          <h2 className="font-semibold mb-3">Pipeline theo giai đoạn</h2>
          <Bars color="var(--success)" format={(n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}tr` : String(n))}
            data={["new", "proposal", "negotiation", "won", "lost"].map((s) => ({ label: s, value: data?.deals.find((d) => d.stage === s)?.total ?? 0 }))} />
        </div>
      </div>
      {!!data?.activities.length && (
        <section className="mt-5 sm:mt-8">
          <h2 className="font-semibold text-lg mb-3">Hoạt động CRM gần đây</h2>
          <div className="card divide-y divide-dashed divide-muted/40">
            {data.activities.map((a) => (
              <Link key={a.id} to={`/admin/crm/${a.contact_id}`} className="flex gap-3 p-3 hover:bg-bg">
                <span className="badge text-muted shrink-0">{a.kind}</span>
                <span className="font-bold shrink-0">{a.name}</span>
                <span className="text-muted truncate">{a.content}</span>
                <span className="ml-auto text-xs text-muted shrink-0">{fmtDate(a.created_at)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
