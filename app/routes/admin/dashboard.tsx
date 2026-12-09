import { Link, useRouteLoaderData } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api } from "~/lib/api-client";
import { Bars } from "~/components/admin/Bars";
import { PageHead, fmtDate, fmtVnd } from "~/components/admin/ui";
import type { loader as layoutLoader } from "./layout";
import { Icon } from "~/components/admin/icons";

type Stats = {
  posts: { status: string; n: number }[]; contacts: { stage: string; n: number }[];
  deals: { stage: string; n: number; total: number }[]; media: { n: number; bytes: number };
  activities: { id: string; kind: string; content: string; created_at: number; contact_id: string; name: string }[];
  leadsWeek: { day: string; n: number }[];
};

export const meta = () => [{ title: "Tổng quan — CMS" }];

export default function Dashboard() {
  const { user } = useRouteLoaderData<typeof layoutLoader>("routes/admin/layout")!;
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
