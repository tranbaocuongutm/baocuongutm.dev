import { Form, Link, useLoaderData, useSearchParams } from "react-router";
import type { Route } from "./+types/posts";
import { requirePerm } from "~/lib/auth.server";
import { all, db } from "~/lib/db.server";
import { can } from "~/lib/perms";
import { PageHead, Status, fmtDate } from "~/components/admin/ui";
import { Select } from "~/components/ui";
import { Icon } from "~/components/admin/icons";

export async function loader({ request, context }: Route.LoaderArgs) {
  const u = requirePerm(context, "posts.read");
  const sp = new URL(request.url).searchParams;
  const q = sp.get("q")?.trim() ?? "";
  const status = sp.get("status") ?? "";
  const type = sp.get("type") === "page" ? "page" : "post";
  const own = !can(u.role, "posts.write") ? "AND p.author_id = ?" : "";
  const args: unknown[] = [type];
  if (status) args.push(status);
  if (q) args.push(`%${q}%`);
  if (own) args.push(u.id);
  const posts = await all<{ id: string; status: string; published_at: number | null; updated_at: number; title: string | null; langs: string; author: string | null }>(db(context),
    `SELECT p.id, p.status, p.published_at, p.updated_at, u.name author,
       (SELECT title FROM post_translations WHERE post_id = p.id ORDER BY lang = 'vi' DESC LIMIT 1) title,
       (SELECT group_concat(lang) FROM post_translations WHERE post_id = p.id) langs
     FROM posts p LEFT JOIN users u ON u.id = p.author_id
     WHERE p.type = ? ${status ? "AND p.status = ?" : ""}
       ${q ? "AND EXISTS (SELECT 1 FROM post_translations t WHERE t.post_id = p.id AND (t.title LIKE ? ))" : ""} ${own}
     ORDER BY p.updated_at DESC LIMIT 200`, ...args);
  return { posts, type };
}

export const meta = () => [{ title: "Bài viết — CMS" }];

export default function Posts() {
  const { posts, type } = useLoaderData<typeof loader>();
  const [sp] = useSearchParams();
  return (
    <>
      <PageHead title={type === "page" ? "Trang tĩnh" : "Bài viết"}>
        <Link to={`/admin/posts/new?type=${type}`} className="btn btn-primary"><Icon name="plus" size={16} /> Tạo mới</Link>
      </PageHead>
      <Form className="flex flex-wrap gap-2 mb-3 sm:mb-4">
        <input type="hidden" name="type" value={type} />
        <input className="input basis-full sm:basis-auto sm:max-w-xs" type="search" enterKeyHint="search" name="q" placeholder="Tìm theo tiêu đề…" defaultValue={sp.get("q") ?? ""} />
        <Select label="Trạng thái" name="status" defaultValue={sp.get("status") ?? ""} wrapClassName="flex-1 sm:w-44 sm:flex-none" options={[{ value: "", label: "Mọi trạng thái" }, "draft", "review", "scheduled", "published", "archived"]} />
        <button className="btn">Lọc</button>
      </Form>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Tiêu đề</th><th>Ngôn ngữ</th><th>Trạng thái</th><th>Tác giả</th><th>Đăng lúc</th><th>Sửa lúc</th></tr></thead>
          <tbody>
            {posts.map((p) => (
              <tr key={p.id}>
                <td><Link className="font-bold hover:underline" to={`/admin/posts/${p.id}`}>{p.title || "(chưa có tiêu đề)"}</Link></td>
                <td data-label="Ngôn ngữ" className="uppercase text-sm font-bold">{p.langs}</td>
                <td data-label="Trạng thái"><Status s={p.status} /></td>
                <td data-label="Tác giả" className="text-sm">{p.author ?? "—"}</td>
                <td data-label="Đăng lúc" className="text-sm">{fmtDate(p.published_at)}</td>
                <td data-label="Sửa lúc" className="text-sm text-muted">{fmtDate(p.updated_at)}</td>
              </tr>
            ))}
            {!posts.length && <tr><td colSpan={6} className="text-center text-muted font-bold py-6 sm:py-10">Chưa có gì ở đây.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
