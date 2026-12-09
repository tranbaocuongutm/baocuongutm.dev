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

export const meta = () => [{ title: "Thư viện khối — CMS" }];

export default function Library() {
  const { blocks } = useLoaderData<typeof loader>();
  return (
    <>
      <PageHead title="Thư viện khối" />
      <p className="text-[var(--a-muted)] -mt-3 mb-5">Khối dùng chung giữa nhiều trang (chân trang, kêu gọi hành động, bảng giá…). Sửa ở đây — mọi trang dùng khối cập nhật theo, mỗi lần lưu tạo một phiên bản. Tạo khối mới bằng nút “Lưu vào thư viện khối” trong trình dựng trang.</p>
      <div className="card overflow-hidden">
        {blocks.map((b) => (
          <Link key={b.id} to={`/admin/library/${b.id}`} className="flex items-center gap-3 px-4 py-3 border-t border-[var(--a-line)] first:border-t-0 hover:bg-[color-mix(in_srgb,var(--a-fill)_40%,transparent)]">
            <span className="w-9 h-9 rounded-lg grid place-items-center bg-[var(--a-fill)] text-[var(--a-orange)]"><Icon name={BLOCK_MAP[b.type]?.icon ?? "library"} /></span>
            <span className="flex-1"><span className="font-medium block">{b.name}</span><span className="text-xs text-[var(--a-muted)]">{BLOCK_MAP[b.type]?.name ?? b.type}</span></span>
            <span className="badge">v{b.version}</span>
            <span className="text-sm text-[var(--a-muted)] w-28 text-right">{b.uses} trang dùng</span>
            <span className="text-xs text-[var(--a-muted)] w-28 text-right hidden md:block">{fmtDate(b.updated_at)}</span>
          </Link>
        ))}
        {!blocks.length && <p className="p-10 text-center text-[var(--a-muted)]">Chưa có khối nào trong thư viện.</p>}
      </div>
    </>
  );
}
