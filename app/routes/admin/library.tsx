import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/library";
import { requirePerm } from "~/lib/auth.server";
import { all, db } from "~/lib/db.server";
import { BLOCK_MAP } from "~/blocks/defs";
import { PageHead, fmtDate } from "~/components/admin/ui";
import { Icon } from "~/components/admin/icons";

export async function loader({ context }: Route.LoaderArgs) {
  requirePerm(context, "pages.write");
  const d = db(context);
  const [blocks, pages] = await Promise.all([
    all<{ id: string; name: string; type: string; version: number; updated_at: number }>(d, "SELECT id, name, type, version, updated_at FROM library_blocks ORDER BY name"),
    all<{ draft: string }>(d, "SELECT draft FROM pages"),
  ]);
  // đếm số trang đang dùng mỗi khối
  const uses = new Map<string, number>();
  for (const p of pages) for (const m of p.draft.matchAll(/"ref":"(lb_[\w]+)"/g)) uses.set(m[1], (uses.get(m[1]) ?? 0) + 1);
  return { blocks: blocks.map((b) => ({ ...b, uses: uses.get(b.id) ?? 0 })) };
}

export const meta = () => [{ title: "Kho khối — CMS" }];

export default function Library() {
  const { blocks } = useLoaderData<typeof loader>();
  return (
    <>
      <PageHead title="Kho khối" />
      <p className="text-muted -mt-1 mb-3.5 sm:mb-5">Khối dùng chung cho nhiều trang. Sửa một chỗ, mọi trang đổi theo.</p>
      <div className="card overflow-hidden">
        {blocks.map((b) => (
          <Link key={b.id} to={`/admin/library/${b.id}`} className="flex items-center gap-3 px-3 sm:px-4 py-3 min-h-14 border-t border-line first:border-t-0 hover:bg-fill/50">
            <span className="w-9 h-9 shrink-0 rounded-lg grid place-items-center bg-fill text-warning"><Icon name={BLOCK_MAP[b.type]?.icon ?? "library"} /></span>
            <span className="flex-1 min-w-0">
              <span className="font-medium block truncate">{b.name}</span>
              <span className="block truncate text-xs text-muted">{BLOCK_MAP[b.type]?.name ?? b.type} · {b.uses ? `${b.uses} trang đang dùng` : "Chưa trang nào dùng"}</span>
            </span>
            <span className="text-xs text-muted shrink-0 text-right hidden md:block">{fmtDate(b.updated_at)}</span>
            <Icon name="chevron" size={16} className="shrink-0 text-muted" />
          </Link>
        ))}
        {!blocks.length && <p className="p-6 sm:p-10 text-center text-muted">Chưa có khối nào. Mở một trang, chọn khối rồi bấm “Lưu vào kho khối”.</p>}
      </div>
    </>
  );
}
