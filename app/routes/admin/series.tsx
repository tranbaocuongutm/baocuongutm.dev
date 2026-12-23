import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/series";
import { requirePerm } from "~/lib/auth.server";
import { listSeries } from "~/lib/science.server";
import { DISCIPLINES } from "~/lib/fields";
import { pick } from "~/lib/i18n";
import { PageHead, Status } from "~/components/admin/ui";
import { Icon } from "~/components/admin/icons";

export async function loader({ context }: Route.LoaderArgs) {
  requirePerm(context, "posts.publish");
  return { items: await listSeries(context, { drafts: true }) };
}
export const meta = () => [{ title: "Đặc san khoa học — CMS" }];
export default function SeriesList() {
  const { items } = useLoaderData<typeof loader>();
  return (
    <>
      <PageHead title="Đặc san khoa học"><Link className="btn btn-primary min-h-11" to="/admin/series/new"><Icon name="plus" size={16} /> Thêm đặc san</Link></PageHead>
      <div className="card overflow-hidden">
        {items.map((s) => (
          <Link key={s.id} to={`/admin/series/${s.id}`} className="flex min-h-14 items-center gap-3 border-t border-line px-3 py-3 first:border-t-0 hover:bg-fill/50 sm:px-4">
            <span className="w-8 shrink-0 text-center font-semibold tabular-nums text-muted">{s.issue}</span>
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{pick(s.title, "vi")}</span><span className="block truncate text-xs text-muted">{pick(DISCIPLINES.find((d) => d.slug === s.discipline)?.name, "vi")}, {s.n} bài</span></span>
            <Status s={s.status} />
          </Link>
        ))}
        {!items.length && <p className="p-6 text-center text-muted sm:p-10">Chưa có đặc san nào. Bấm “Thêm đặc san” để mở cụm đề tài đầu tiên.</p>}
      </div>
    </>
  );
}
