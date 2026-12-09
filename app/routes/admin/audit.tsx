import { useLoaderData, useSearchParams } from "react-router";
import type { Route } from "./+types/audit";
import { requirePerm } from "~/lib/auth.server";
import { all, db } from "~/lib/db.server";
import { PageHead, fmtDate } from "~/components/admin/ui";
import { Icon } from "~/components/admin/icons";

export async function loader({ request, context }: Route.LoaderArgs) {
  requirePerm(context, "audit.read");
  const page = Math.max(1, Number(new URL(request.url).searchParams.get("page")) || 1);
  const rows = await all<{ id: number; action: string; entity: string | null; entity_id: string | null; meta: string | null; ip: string | null; at: number; user: string | null }>(db(context),
    "SELECT a.*, u.name user FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 100 OFFSET ?", (page - 1) * 100);
  return { rows, page };
}
export const meta = () => [{ title: "Nhật ký — CMS" }];
export default function Audit() {
  const { rows, page } = useLoaderData<typeof loader>();
  const [, setSp] = useSearchParams();
  return (
    <>
      <PageHead title="Nhật ký hệ thống" />
      <div className="card overflow-x-auto">
        <table className="table text-sm">
          <thead><tr><th>Lúc</th><th>Người</th><th>Hành động</th><th>Đối tượng</th><th>IP</th><th>Chi tiết</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}><td className="whitespace-nowrap">{fmtDate(r.at)}</td><td data-label="Người">{r.user ?? "—"}</td><td data-label="Hành động" className="font-bold">{r.action}</td>
              <td data-label="Đối tượng">{r.entity}{r.entity_id ? ` · ${r.entity_id}` : ""}</td><td data-label="IP" className="text-muted">{r.ip}</td><td data-label="Chi tiết" className="font-mono text-xs text-muted max-w-xs truncate">{r.meta}</td></tr>
          ))}</tbody>
        </table>
      </div>
      <div className="flex gap-2 mt-3 sm:mt-4">
        {page > 1 && <button className="btn btn-sm" onClick={() => setSp({ page: String(page - 1) })}><Icon name="back" size={15} /> Mới hơn</button>}
        {rows.length === 100 && <button className="btn btn-sm" onClick={() => setSp({ page: String(page + 1) })}>Cũ hơn <Icon name="next" size={15} /></button>}
      </div>
    </>
  );
}
