import { Form, Link, redirect, useLoaderData } from "react-router";
import type { Route } from "./+types/posters";
import { requirePerm } from "~/lib/auth.server";
import { all, audit, db, json, run, slugify, uid } from "~/lib/db.server";
import { PageHead, Status } from "~/components/admin/ui";
import { Icon } from "~/components/admin/icons";

export async function loader({ context }: Route.LoaderArgs) {
  requirePerm(context, "posters.write");
  const rows = await all<{ id: string; slug: string; title: string; status: string; is_featured: number; n: number }>(db(context),
    "SELECT c.*, (SELECT COUNT(*) FROM posters p WHERE p.collection_id = c.id) n FROM poster_collections c ORDER BY c.created_at DESC");
  return { rows: rows.map((r) => ({ ...r, title: json<Record<string, string>>(r.title, {}).vi ?? r.slug })) };
}

export async function action({ request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "posters.write");
  const name = String((await request.formData()).get("title") ?? "").trim() || "Bộ poster mới";
  const id = uid("pc_");
  await run(db(context), "INSERT INTO poster_collections (id, slug, title, status) VALUES (?,?,?, 'draft')", id, `${slugify(name)}-${id.slice(-4)}`, JSON.stringify({ vi: name, en: name }));
  await audit(context, request, u.id, "posters.create", "poster_collection", id);
  throw redirect(`/admin/posters/${id}`);
}

export const meta = () => [{ title: "Poster — CMS" }];

export default function PosterCollections() {
  const { rows } = useLoaderData<typeof loader>();
  return (
    <>
      <PageHead title="Bộ poster">
        <Form method="post" className="flex w-full gap-2 sm:w-auto"><input className="input min-w-0 flex-1" name="title" aria-label="Tên bộ poster" placeholder="Ví dụ: Khuyến mãi tháng 12" /><button className="btn btn-primary min-h-11 shrink-0"><Icon name="plus" size={16} /> Tạo bộ</button></Form>
      </PageHead>
      {!rows.length && <div className="card p-8 text-center text-muted">Chưa có bộ poster nào. Gõ tên rồi bấm “Tạo bộ”.</div>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => (
          <Link key={r.id} to={`/admin/posters/${r.id}`} className="card block min-w-0 p-3.5 sm:p-5 hover:shadow-[4px_4px_0_var(--ink)] transition">
            <div className="text-xl font-semibold [overflow-wrap:anywhere]">{r.title}</div>
            <div className="mt-1 text-sm text-muted">{r.n} poster</div>
            <div className="mt-2 flex flex-wrap items-center gap-2"><Status s={r.status} />{r.is_featured ? <span className="badge text-accent">Hiện ở trang chủ</span> : null}</div>
          </Link>
        ))}
      </div>
    </>
  );
}
