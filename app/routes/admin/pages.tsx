import { pageSlug } from "~/lib/slug";
import { Form, Link, redirect, useLoaderData, data, useFetcher } from "react-router";
import { useState } from "react";
import type { Route } from "./+types/pages";
import { requirePerm } from "~/lib/auth.server";
import { audit, db, json, now, one, run, uid } from "~/lib/db.server";
import { allPages, buildPaths, homePageId, EMPTY_CONTENT, type PageContent } from "~/lib/pages.server";
import { PageHead, fmtDate, useActionToast } from "~/components/admin/ui";
import { Icon } from "~/components/admin/icons";
import { Select, Sheet } from "~/components/ui";
import { Ellipsis } from "lucide-react";

export async function loader({ context }: Route.LoaderArgs) {
  requirePerm(context, "pages.write");
  const [pages, home, pub] = await Promise.all([allPages(context), homePageId(context),
    db(context).prepare("SELECT p.id, v.content FROM pages p JOIN page_versions v ON v.page_id = p.id AND v.version = p.published_version").all<{ id: string; content: string }>()]);
  const pubMap = new Map(pub.results.map((r) => [r.id, r.content]));
  const paths = buildPaths(pages, home);
  return {
    home,
    pages: pages.map((p) => ({
      id: p.id, parent_id: p.parent_id, sort: p.sort, status: p.status, show_in_nav: !!p.show_in_nav, slug: p.slug,
      title: json<PageContent>(p.draft, EMPTY_CONTENT).title, path: paths.get(p.id)!, updated_at: p.updated_at,
      published_version: p.published_version, changed: pubMap.has(p.id) && pubMap.get(p.id) !== p.draft,
    })),
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "pages.write");
  const f = await request.formData();
  const intent = String(f.get("intent"));
  const d = db(context);
  const id = String(f.get("id") ?? "");
  switch (intent) {
    case "create": {
      const title = String(f.get("title") ?? "").trim().slice(0, 120);
      if (!title) return data({ error: "Cần tên trang" }, { status: 400 });
      const parent = String(f.get("parent_id") ?? "") || null;
      let slug = pageSlug(title);
      if (["admin", "api", "media", "en", "vi", "contact", "set-mode", "blog", "posters", "p"].includes(slug)) slug = `${slug}-trang`;
      while (await one(d, "SELECT 1 FROM pages WHERE slug = ? AND parent_id IS ?", slug, parent)) slug = `${slug}-${Math.random().toString(36).slice(2, 5)}`;
      const pid = uid("pg_");
      const max = await one<{ m: number }>(d, "SELECT COALESCE(MAX(sort),0) m FROM pages WHERE parent_id IS ?", parent);
      const content: PageContent = { ...EMPTY_CONTENT, title: { vi: title, en: "" }, blocks: [{ id: "b" + Date.now().toString(36), type: "heading", data: { text: { vi: title, en: "" }, level: "1", align: "left", mark: "underline", _width: "normal", _bg: "none", _space: "md", _sketch: false } }] };
      await run(d, "INSERT INTO pages (id, parent_id, slug, sort, draft, updated_by) VALUES (?,?,?,?,?,?)", pid, parent, slug, (max?.m ?? 0) + 10, JSON.stringify(content), u.id);
      await audit(context, request, u.id, "page.create", "page", pid);
      throw redirect(`/admin/pages/${pid}`);
    }
    case "set-home": {
      const p = await one<{ status: string }>(d, "SELECT status FROM pages WHERE id = ?", id);
      if (!p) return data({ error: "Không thấy trang" }, { status: 404 });
      if (p.status !== "published") return data({ error: "Xuất bản trang trước khi đặt làm trang chủ" }, { status: 400 });
      await run(d, "INSERT INTO settings (key, value) VALUES ('home_page_id', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(id));
      await audit(context, request, u.id, "page.set_home", "page", id);
      return { ok: true, message: "Đã đặt làm trang chủ" };
    }
    case "move": {
      const dir = Number(f.get("dir"));
      const p = await one<{ parent_id: string | null }>(d, "SELECT parent_id FROM pages WHERE id = ?", id);
      if (!p) break;
      const sib = (await d.prepare("SELECT id FROM pages WHERE parent_id IS ? ORDER BY sort, created_at").bind(p.parent_id).all<{ id: string }>()).results;
      const i = sib.findIndex((s) => s.id === id), j = i + dir;
      if (j < 0 || j >= sib.length) break;
      [sib[i], sib[j]] = [sib[j], sib[i]];
      await d.batch(sib.map((s, k) => d.prepare("UPDATE pages SET sort = ? WHERE id = ?").bind((k + 1) * 10, s.id)));
      break;
    }
    case "nav":
      await run(d, "UPDATE pages SET show_in_nav = 1 - show_in_nav, updated_at = ? WHERE id = ?", now(), id);
      break;
    case "duplicate": {
      const p = await one<{ parent_id: string | null; slug: string; draft: string }>(d, "SELECT parent_id, slug, draft FROM pages WHERE id = ?", id);
      if (!p) break;
      const pid = uid("pg_");
      const c = json<PageContent>(p.draft, EMPTY_CONTENT);
      c.title = { vi: `${c.title.vi ?? ""} (bản sao)`, en: c.title.en ? `${c.title.en} (copy)` : "" };
      await run(d, "INSERT INTO pages (id, parent_id, slug, sort, draft, updated_by) VALUES (?,?,?,?,?,?)", pid, p.parent_id, `${p.slug}-ban-sao-${pid.slice(-4)}`, 9999, JSON.stringify(c), u.id);
      await audit(context, request, u.id, "page.duplicate", "page", pid, { from: id });
      throw redirect(`/admin/pages/${pid}`);
    }
    case "delete": {
      if (id === (await homePageId(context))) return data({ error: "Không xoá được trang chủ. Đặt trang khác làm trang chủ trước." }, { status: 400 });
      const kids = await one<{ n: number }>(d, "SELECT COUNT(*) n FROM pages WHERE parent_id = ?", id);
      if (kids?.n) return data({ error: `Trang còn ${kids.n} trang con — chuyển hoặc xoá chúng trước.` }, { status: 400 });
      await run(d, "DELETE FROM pages WHERE id = ?", id);
      await audit(context, request, u.id, "page.delete", "page", id);
      return { ok: true, message: "Đã xoá trang" };
    }
  }
  await audit(context, request, u.id, `page.${intent}`, "page", id);
  return { ok: true };
}

export const meta = () => [{ title: "Trang — CMS" }];

type Row = Awaited<ReturnType<typeof loader>>["pages"][number];

function PageRowView({ p, depth, home, isFirst, isLast }: { p: Row; depth: number; home: string | null; isFirst: boolean; isLast: boolean }) {
  const f = useFetcher();
  const act = (intent: string, extra: Record<string, string> = {}) => f.submit({ intent, id: p.id, ...extra }, { method: "post" });
  const [menu, setMenu] = useState(false);
  const item = "flex w-full items-center gap-3 px-4 min-h-12 text-left text-[15px] hover:bg-fill disabled:opacity-40";
  const go = (fn: () => void) => () => { setMenu(false); fn(); };
  const name = p.title.vi || p.title.en || "(chưa đặt tên)";
  return (
    <div className="flex items-center gap-2 pr-1.5 sm:pr-3 py-2 border-t border-line first:border-t-0 hover:bg-fill/50" style={{ paddingLeft: 12 + depth * 20 }}>
      <Icon name={p.id === home ? "home" : "pages"} className={`shrink-0 ${p.id === home ? "text-accent" : "text-muted"}`} />
      <Link to={`/admin/pages/${p.id}`} className="flex-1 min-w-0 py-1.5">
        <span className="block truncate font-medium">{name}</span>
        <span className="mt-1 flex flex-wrap items-center gap-1">
          {p.id === home && <span className="badge !text-accent">Trang chủ</span>}
          <span className={`badge ${p.status === "published" ? "!text-success" : ""}`}>{p.status === "published" ? "Đang hiện" : "Bản nháp"}</span>
          {p.changed && <span className="badge !text-warning">Có sửa chưa đăng</span>}
          {!p.show_in_nav && p.status === "published" && <span className="badge">Ẩn khỏi menu</span>}
        </span>
        <span className="block truncate text-xs text-muted mt-0.5">{p.path} <span className="max-md:hidden">· {fmtDate(p.updated_at)}</span></span>
      </Link>
      <button className="icon-btn shrink-0 !w-11 !h-11" aria-label={`Tuỳ chọn cho trang ${name}`} title="Tuỳ chọn" onClick={() => setMenu(true)}><Ellipsis size={20} /></button>
      <Sheet open={menu} onClose={() => setMenu(false)} title={name}>
        <div className="pb-2">
          <Link to={`/admin/pages/${p.id}`} className={item}><Icon name="pages" size={18} /> Mở để sửa</Link>
          <button className={item} onClick={go(() => act("nav"))}><Icon name="menu" size={18} /> {p.show_in_nav ? "Ẩn khỏi menu" : "Hiện trên menu"}</button>
          <button className={item} disabled={isFirst} onClick={go(() => act("move", { dir: "-1" }))}><Icon name="up" size={18} /> Đưa lên trên</button>
          <button className={item} disabled={isLast} onClick={go(() => act("move", { dir: "1" }))}><Icon name="down" size={18} /> Đưa xuống dưới</button>
          {p.id !== home && <button className={item} onClick={go(() => act("set-home"))}><Icon name="home" size={18} /> Đặt làm trang chủ</button>}
          <button className={item} onClick={go(() => act("duplicate"))}><Icon name="copy" size={18} /> Nhân bản trang</button>
          {p.id !== home && <button className={`${item} text-danger`} onClick={go(() => { if (confirm("Xoá trang này cùng toàn bộ lịch sử?")) act("delete"); })}><Icon name="trash" size={18} /> Xoá trang</button>}
        </div>
      </Sheet>
    </div>
  );
}

export default function Pages() {
  const { pages, home } = useLoaderData<typeof loader>();
  useActionToast();
  const [creating, setCreating] = useState(false);
  const tree: { p: Row; depth: number; first: boolean; last: boolean }[] = [];
  const walk = (parent: string | null, depth: number) => {
    const kids = pages.filter((p) => p.parent_id === parent).sort((a, b) => (a.id === home ? -1 : b.id === home ? 1 : a.sort - b.sort));
    kids.forEach((p, i) => { tree.push({ p, depth, first: i === 0, last: i === kids.length - 1 }); walk(p.id, depth + 1); });
  };
  walk(null, 0);
  return (
    <>
      <PageHead title="Trang">
        <button className="btn btn-primary min-h-11" onClick={() => setCreating(!creating)}><Icon name="plus" size={16} /> Trang mới</button>
      </PageHead>
      <p className="text-muted -mt-1 mb-3.5 sm:mb-5">Bấm vào trang để sửa. Bấm dấu ba chấm để xem thêm.</p>
      {creating && (
        <Form method="post" className="card p-3 sm:p-4 mb-3.5 sm:mb-5 flex flex-wrap items-end gap-3">
          <input type="hidden" name="intent" value="create" />
          <label className="field w-full sm:flex-1 sm:min-w-60">Tên trang<input className="input" name="title" required autoFocus placeholder="Ví dụ: Giới thiệu" /></label>
          <label className="field w-full sm:w-auto sm:min-w-60">Nằm trong trang (không bắt buộc)
            <Select label="Nằm trong trang" name="parent_id" defaultValue=""
              options={[{ value: "", label: "— Không, là trang chính —" }, ...tree.map(({ p, depth }) => ({ value: p.id, label: `${"— ".repeat(depth)}${p.title.vi || p.slug}`, hint: p.path }))]} />
          </label>
          <button className="btn btn-primary min-h-11 w-full sm:w-auto">Tạo trang và mở để sửa</button>
        </Form>
      )}
      <div className="card overflow-hidden">
        {tree.map(({ p, depth, first, last }) => <PageRowView key={p.id} p={p} depth={depth} home={home} isFirst={first} isLast={last} />)}
        {!tree.length && <p className="p-6 sm:p-10 text-center text-muted">Chưa có trang nào.</p>}
      </div>
    </>
  );
}
