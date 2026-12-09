// /admin/tg/ — Tổng quan
import { useState } from "react";
import { useIsFetching } from "@tanstack/react-query";
import { Check, FileText, Globe, Inbox, Mail, Plus, RefreshCw, Sparkles, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Link } from "react-router";
import { haptic, tg, useRefresh, useTg } from "~/components/tg/core";
import { Card, Group, List, Note, Row, Screen, Seg, Spinner } from "~/components/tg/ui";
import { fmtDateTime } from "~/lib/time";

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const cx = (...a: (string | false | undefined)[]) => a.filter(Boolean).join(" ");

function StatCard({ icon: I, value, label, sub, to, warn }: { icon: LucideIcon; value: number; label: string; sub: string; to: string; warn?: boolean }) {
  return (
    <Link to={to} onClick={() => haptic("tap")} className="flex min-h-[104px] min-w-0 flex-col items-start gap-1 rounded-[14px] bg-paper p-3.5 active:bg-fill">
      <I size={20} className={warn ? "text-warning" : "text-accent"} />
      <b className="text-[26px] font-bold leading-none tracking-tight">{value}</b>
      <span className="w-full truncate text-[14px] font-semibold">{label}</span>
      <small className="w-full truncate text-[12px] text-muted">{sub}</small>
    </Link>
  );
}

function BarChart({ days, values }: { days: string[]; values: number[] }) {
  const [sel, setSel] = useState(values.length - 1);
  const max = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <small className="text-[12px] text-muted">{days[sel] ? dm(days[sel]) : ""}</small>
        <b className="text-[18px]">{values[sel] ?? 0}</b>
        <small className="text-[12px] text-muted">Tổng 14 ngày: {total}</small>
      </div>
      <div className="flex h-28 items-end gap-1 border-b border-line" role="img" aria-label="Biểu đồ cột 14 ngày">
        {values.map((v, i) => (
          <button key={i} type="button" aria-label={`${days[i] ? dm(days[i]) : ""}: ${v}`} onClick={() => { haptic("tap"); setSel(i); }}
            className="flex h-full min-w-0 flex-1 items-end justify-center">
            <span className={cx("w-full max-w-3.5 rounded-t-[3px] bg-accent transition-opacity", i === sel ? "opacity-100" : "opacity-40")}
              style={{ height: v ? `${Math.max(4, (v / max) * 100)}%` : 2 }} />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[12px] text-muted">
        <span>{days[0] ? dm(days[0]) : ""}</span><span>{days.length ? dm(days[days.length - 1]) : ""}</span>
      </div>
    </div>
  );
}

function PostRatio({ posts }: { posts: Record<string, number> }) {
  const parts = [
    { l: "Đã đăng", n: posts.published ?? 0, c: "bg-success" },
    { l: "Bản nháp", n: (posts.draft ?? 0) + (posts.review ?? 0), c: "bg-muted" },
    { l: "Hẹn giờ", n: posts.scheduled ?? 0, c: "bg-accent" },
  ];
  const total = parts.reduce((a, p) => a + p.n, 0);
  return (
    <Card>
      <b className="text-[15px]">Tình trạng các bài viết</b>
      {total === 0 ? (
        <p className="mt-2 text-[13px] text-muted">Chưa có bài nào.</p>
      ) : (
        <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-fill" role="img" aria-label={parts.map((p) => `${p.l} ${p.n}`).join(", ")}>
          {parts.map((p) => p.n > 0 && <i key={p.l} className={p.c} style={{ width: `${(p.n / total) * 100}%` }} />)}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
        {parts.map((p) => <span key={p.l} className="inline-flex items-center gap-1.5"><i className={cx("size-2 rounded-full", p.c)} />{p.l} <b>{p.n}</b></span>)}
      </div>
    </Card>
  );
}

export default function HomeScreen() {
  const { boot } = useTg();
  const refresh = useRefresh();
  const busy = useIsFetching({ queryKey: ["api", "boot"] }) > 0;
  const [series, setSeries] = useState<"leads" | "mail" | "posts">("leads");
  const s = boot.stats, p = s.posts;
  const drafts = (p.draft ?? 0) + (p.review ?? 0);

  return (
    <Screen
      title={<span className="block min-w-0"><small className="block text-[13px] font-normal text-muted">Xin chào</small><span className="block truncate">{boot.me.name}</span></span>}
      right={
        <button type="button" aria-label="Làm mới" disabled={busy} onClick={() => { haptic("tap"); void refresh("api:boot"); }}
          className="grid size-11 place-items-center rounded-full text-[var(--link)] active:bg-fill disabled:opacity-60">
          {busy ? <Spinner /> : <RefreshCw size={20} />}
        </button>
      }
    >
      <div className="mb-3 grid grid-cols-2 gap-2.5">
        <StatCard icon={FileText} value={p.published ?? 0} label="Bài đã đăng" sub={`${drafts} bản nháp · ${p.scheduled ?? 0} hẹn giờ`} to="/admin/tg/posts" />
        <StatCard icon={Check} value={s.tasks} label="Việc đang mở" sub={s.late ? `${s.late} quá hạn` : "Không có việc trễ"} to="/admin/tg/tasks" warn={s.late > 0} />
        <StatCard icon={Users} value={s.leads} label="Khách" sub={`${s.leadsWeek} mới trong 7 ngày`} to="/admin/tg/crm" />
        <StatCard icon={Mail} value={s.unread} label="Thư chưa đọc" sub={s.unread ? "Cần xem" : "Đã đọc hết"} to="/admin/tg/inbox" warn={s.unread > 0} />
      </div>

      <Card className="mb-3">
        <Seg className="!mb-3" value={series} onChange={setSeries}
          options={[{ value: "leads", label: "Khách" }, { value: "mail", label: "Thư" }, { value: "posts", label: "Bài đăng" }]} />
        <BarChart key={series} days={boot.charts.days} values={boot.charts[series]} />
      </Card>

      <div className="mb-3"><PostRatio posts={p} /></div>

      {s.needEn > 0 && <Note>{s.needEn} bài đang chờ dịch sang tiếng Anh.</Note>}

      <Group title="Làm nhanh">
        <List>
          <Row icon={Sparkles} title="Viết bài mới" to="/admin/tg/posts/new" />
          <Row icon={Plus} title="Thêm việc và đặt giờ nhắc" to="/admin/tg/tasks" />
          <Row icon={Inbox} title="Xem hộp thư" sub={s.unread ? `${s.unread} thư chưa đọc` : undefined} to="/admin/tg/inbox" />
          <Row icon={Globe} title="Mở trang quản trị trên web" onClick={() => tg()?.openLink?.(`${boot.site}/admin`)} />
        </List>
      </Group>

      {boot.lastCron ? <p className="px-1 text-center text-[12px] text-muted">Bot tự động chạy lần cuối: {fmtDateTime(boot.lastCron)}</p> : null}
    </Screen>
  );
}
