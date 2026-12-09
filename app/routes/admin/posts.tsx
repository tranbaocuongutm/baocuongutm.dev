import { useEffect, useMemo, useState } from "react";
import { Form, Link, data, useFetcher, useLoaderData, useSearchParams } from "react-router";
import type { Route } from "./+types/posts";
import { requirePerm } from "~/lib/auth.server";
import { all, audit, db, run } from "~/lib/db.server";
import { can } from "~/lib/perms";
import { statusLabel } from "~/lib/status";
import { PageHead, Status, fmtDate } from "~/components/admin/ui";
import { Icon } from "~/components/admin/icons";
import { actions, useAppDispatch } from "~/store";

const STATUSES = ["draft", "review", "scheduled", "published", "archived"] as const;
const TARGET: Record<string, string> = { draft: "draft", review: "review", archived: "archived", restore: "draft" };
const MAX_BULK = 80; // D1: tối đa 100 tham số mỗi câu lệnh

type Row = { id: string; campaign: string | null; status: string; published_at: number | null; updated_at: number; title: string | null; langs: string | null; author: string | null; author_id: string | null };

export async function loader({ request, context }: Route.LoaderArgs) {
  const u = requirePerm(context, "posts.read");
  const sp = new URL(request.url).searchParams;
  const q = sp.get("q")?.trim().slice(0, 80) ?? "";
  const st = sp.get("status") ?? "";
  const status = (STATUSES as readonly string[]).includes(st) ? st : "";
  const type = sp.get("type") === "page" ? "page" : "post";
  const cp = sp.get("camp") ?? "";
  const camp = cp === "owner" || cp === "gamer" || cp === "none" ? cp : "";
  const canWriteAll = can(u.role, "posts.write");
  const own = !canWriteAll ? "AND p.author_id = ?" : "";
  const tail: unknown[] = [];
  if (q) tail.push(`%${q}%`);
  if (camp === "owner" || camp === "gamer") tail.push(camp);
  if (own) tail.push(u.id);
  const qSql = (q ? "AND EXISTS (SELECT 1 FROM post_translations t WHERE t.post_id = p.id AND t.title LIKE ?)" : "")
    + (camp === "none" ? " AND p.campaign IS NULL" : camp ? " AND p.campaign = ?" : "");
  const d = db(context);
  const [posts, cnt] = await Promise.all([
    all<Row>(d,
      `SELECT p.id, p.campaign, p.status, p.published_at, p.updated_at, p.author_id, u.name author,
         (SELECT title FROM post_translations WHERE post_id = p.id ORDER BY lang = 'vi' DESC LIMIT 1) title,
         (SELECT group_concat(lang) FROM post_translations WHERE post_id = p.id) langs
       FROM posts p LEFT JOIN users u ON u.id = p.author_id
       WHERE p.type = ? ${status ? "AND p.status = ?" : ""} ${qSql} ${own}
       ORDER BY p.updated_at DESC LIMIT 200`,
      type, ...(status ? [status] : []), ...tail),
    all<{ status: string; n: number }>(d,
      `SELECT p.status, COUNT(*) n FROM posts p WHERE p.type = ? ${qSql} ${own} GROUP BY p.status`, type, ...tail),
  ]);
  const counts: Record<string, number> = {};
  let total = 0;
  for (const c of cnt) { counts[c.status] = c.n; total += c.n; }
  counts[""] = total;
  return {
    posts, type, q, status, counts, camp,
    canDelete: can(u.role, "posts.delete"),
    canWrite: canWriteAll || can(u.role, "posts.write_own"),
    now: Math.floor(Date.now() / 1000),
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "posts.read");
  const f = await request.formData();
  if (String(f.get("intent")) !== "bulk") return data({ error: "Yêu cầu không hợp lệ" }, { status: 400 });
  const to = String(f.get("to") ?? "");
  const type = f.get("type") === "page" ? "page" : "post";
  const ids = [...new Set(f.getAll("ids").map(String).filter(Boolean))];
  if (!ids.length) return data({ error: "Chưa chọn bài nào" }, { status: 400 });
  if (ids.length > MAX_BULK) return data({ error: `Chỉ xử lý tối đa ${MAX_BULK} bài một lần` }, { status: 400 });
  const isDelete = to === "delete";
  if (!isDelete && !(to in TARGET)) return data({ error: "Thao tác không hợp lệ" }, { status: 400 });
  if (isDelete && !can(u.role, "posts.delete")) return data({ error: "Bạn không có quyền xoá" }, { status: 403 });
  const writeAll = can(u.role, "posts.write");
  if (!writeAll && !can(u.role, "posts.write_own")) return data({ error: "Bạn không có quyền sửa bài" }, { status: 403 });

  const d = db(context);
  const ph = ids.map(() => "?").join(",");
  const own = writeAll ? "" : " AND author_id = ?";
  const extra = writeAll ? [] : [u.id];
  const res = isDelete
    ? await run(d, `DELETE FROM posts WHERE type = ? AND id IN (${ph})${own}`, type, ...ids, ...extra)
    : await run(d, `UPDATE posts SET status = ?, updated_at = unixepoch() WHERE type = ? AND id IN (${ph})${own}`, TARGET[to], type, ...ids, ...extra);
  const n = res.meta?.changes ?? 0;
  if (n) await audit(context, request, u.id, "post.bulk", "post", undefined, { to, ids, n });
  if (!n) return data({ error: "Không có bài nào được áp dụng (kiểm tra quyền)" }, { status: 403 });
  const msg = isDelete ? `Đã xoá ${n} bài` : to === "restore" ? `Đã khôi phục ${n} bài về nháp` : `Đã chuyển ${n} bài sang “${statusLabel(TARGET[to])}”`;
  return { ok: true, message: msg };
}

export const meta = () => [{ title: "Bài viết — CMS" }];

function rel(ts: number, now: number) {
  const diff = ts - now, a = Math.abs(diff);
  const [v, unit] = a < 60 ? [0, ""] : a < 3600 ? [Math.floor(a / 60), "phút"] : a < 86400 ? [Math.floor(a / 3600), "giờ"] : a < 30 * 86400 ? [Math.floor(a / 86400), "ngày"] : a < 365 * 86400 ? [Math.floor(a / (30 * 86400)), "tháng"] : [Math.floor(a / (365 * 86400)), "năm"];
  if (!unit) return diff > 0 ? "sắp tới" : "vừa xong";
  return diff > 0 ? `sau ${v} ${unit}` : `${v} ${unit} trước`;
}

export default function Posts() {
  const { posts, type, q, status, counts, camp, canDelete, canWrite, now } = useLoaderData<typeof loader>();
  const [sp] = useSearchParams();
  const fetcher = useFetcher<{ ok?: boolean; message?: string; error?: string }>();
  const dispatch = useAppDispatch();
  const [sel, setSel] = useState<string[]>([]);
  const busy = fetcher.state !== "idle";
  const ids = useMemo(() => new Set(posts.map((p) => p.id)), [posts]);
  const chosen = sel.filter((id) => ids.has(id));
  const allOn = posts.length > 0 && chosen.length === Math.min(posts.length, MAX_BULK);
  const selectable = canWrite || canDelete;

  useEffect(() => {
    const r = fetcher.data;
    if (fetcher.state !== "idle" || !r) return;
    if (r.error) dispatch(actions.toast("error", r.error));
    else if (r.ok) { dispatch(actions.toast("ok", r.message ?? "Đã lưu")); setSel([]); }
  }, [fetcher.data, fetcher.state, dispatch]);

  const campHref = (k: string) => {
    const n = new URLSearchParams(sp);
    if (k) n.set("camp", k); else n.delete("camp");
    return `?${n}`;
  };
  const tabHref = (s: string) => {
    const n = new URLSearchParams(sp);
    if (s) n.set("status", s); else n.delete("status");
    return `?${n}`;
  };
  const toggle = (id: string) => setSel((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const bulk = (to: string, ask?: string) => {
    if (!chosen.length || busy) return;
    if (ask && !confirm(ask)) return;
    const fd = new FormData();
    fd.set("intent", "bulk");
    fd.set("to", to);
    fd.set("type", type);
    chosen.forEach((id) => fd.append("ids", id));
    fetcher.submit(fd, { method: "post" });
  };

  const tabs: [string, string][] = [["", "Tất cả"], ...STATUSES.map((s) => [s, statusLabel(s)] as [string, string])];
  const newHref = `/admin/posts/new?type=${type}`;
  const future = (p: Row) => p.status === "scheduled" && !!p.published_at && p.published_at > now;
  const when = (p: Row) => future(p)
    ? <span className="text-accent font-medium">Hẹn lúc {fmtDate(p.published_at)} <span className="text-muted font-normal">({rel(p.published_at!, now)})</span></span>
    : p.published_at ? <span>Đăng {rel(p.published_at, now)}</span> : <span className="text-muted">Sửa {rel(p.updated_at, now)}</span>;
  const check = (id: string) => (
    <input type="checkbox" className="size-4 shrink-0" checked={chosen.includes(id)} onChange={() => toggle(id)} aria-label="Chọn bài" />
  );

  return (
    <>
      <PageHead title={type === "page" ? "Trang" : "Bài viết"}>
        <Link to={newHref} className="btn btn-primary min-h-11"><Icon name="plus" size={16} /> Viết mới</Link>
      </PageHead>

      <div className="-mx-1 mb-3 overflow-x-auto px-1 pb-1">
        <div className="seg flex-nowrap min-w-max" role="tablist">
          {tabs.map(([k, l]) => (
            <Link key={k} to={tabHref(k)} role="tab" aria-selected={status === k} preventScrollReset
              className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 text-[13px] font-medium ${status === k ? "bg-paper text-ink shadow-sm" : "text-ink/80"}`}>
              {l} <span className="text-muted tabular-nums">{counts[k] ?? 0}</span>
            </Link>
          ))}
        </div>
      </div>

      {type === "post" && (
        <div className="mb-3 flex flex-wrap gap-1.5 text-[13px]" aria-label="Lọc theo chiến dịch">
          {([["", "Mọi chiến dịch"], ["owner", "Chủ quán"], ["gamer", "Cộng đồng game"], ["none", "Chưa gắn"]] as const).map(([k, l]) => (
            <Link key={k} to={campHref(k)} preventScrollReset
              className={`inline-flex min-h-11 items-center rounded-full border px-3.5 font-medium ${camp === k ? "border-accent bg-accent/10 text-accent" : "border-line text-ink/80"}`}>{l}</Link>
          ))}
        </div>
      )}

      <Form className="flex gap-2 mb-3 sm:mb-4">
        <input type="hidden" name="type" value={type} />
        {camp && <input type="hidden" name="camp" value={camp} />}
        {status && <input type="hidden" name="status" value={status} />}
        <input className="input flex-1 sm:max-w-xs sm:flex-none" type="search" enterKeyHint="search" name="q" placeholder="Tìm bài, ví dụ: bảng giá" defaultValue={q} />
        <button className="btn min-h-11">Tìm</button>
      </Form>

      {!posts.length ? (
        <div className="card grid place-items-center gap-3 p-8 sm:p-12 text-center">
          <Icon name="posts" size={32} className="text-muted" />
          <p className="font-medium">{q || status ? "Không tìm thấy bài nào." : "Chưa có bài nào."}</p>
          <p className="text-sm text-muted">{q || status ? "Thử chọn mục khác hoặc gõ chữ khác." : "Hãy viết bài đầu tiên."}</p>
          <Link to={newHref} className="btn btn-primary min-h-11"><Icon name="plus" size={16} /> Viết bài mới</Link>
        </div>
      ) : (
        <>
          {selectable && (
            <label className="mb-2 flex min-h-11 items-center gap-3 px-1 text-sm">
              <input type="checkbox" className="size-5" checked={allOn} onChange={() => setSel(allOn ? [] : posts.slice(0, MAX_BULK).map((p) => p.id))} />
              {posts.length > MAX_BULK ? `Chọn ${MAX_BULK} bài đầu tiên` : `Chọn tất cả (${posts.length})`}
            </label>
          )}
          {/* Điện thoại: dạng thẻ */}
          <div className="grid gap-2 md:hidden">
            {posts.map((p) => (
              <div key={p.id} className={`card flex items-start gap-3 p-3 ${chosen.includes(p.id) ? "ring-2 ring-accent/50" : ""}`}>
                {selectable && <label className="-m-2 grid size-11 shrink-0 place-items-center">{check(p.id)}</label>}
                <div className="min-w-0 flex-1 grid gap-1.5">
                  <Link className="block font-bold leading-snug hover:underline [overflow-wrap:anywhere]" to={`/admin/posts/${p.id}`}>{p.title || "(chưa đặt tiêu đề)"}</Link>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <Status s={p.status} />
                    <CampBadge c={p.campaign} />
                    {p.langs && <span className="uppercase text-xs font-bold text-muted">{p.langs}</span>}
                  </div>
                  <div className="text-xs">{when(p)}</div>
                </div>
              </div>
            ))}
          </div>
          {/* Màn hình rộng: bảng */}
          <div className="card hidden overflow-x-auto md:block">
            <table className="table">
              <thead><tr>{selectable && <th className="w-8" />}<th>Tiêu đề</th><th>Ngôn ngữ</th><th>Trạng thái</th><th>Tác giả</th><th>Đăng lúc</th><th>Sửa lúc</th></tr></thead>
              <tbody>
                {posts.map((p) => (
                  <tr key={p.id} className={chosen.includes(p.id) ? "bg-accent/5" : ""}>
                    {selectable && <td>{check(p.id)}</td>}
                    <td><Link className="font-bold hover:underline" to={`/admin/posts/${p.id}`}>{p.title || "(chưa đặt tiêu đề)"}</Link> <CampBadge c={p.campaign} /></td>
                    <td className="uppercase text-sm font-bold">{p.langs}</td>
                    <td><Status s={p.status} /></td>
                    <td className="text-sm">{p.author ?? "—"}</td>
                    <td className="text-sm" title={fmtDate(p.published_at)}>
                      {future(p)
                        ? <span className="text-accent font-medium">Hẹn lúc {fmtDate(p.published_at)}<br /><span className="text-muted font-normal">{rel(p.published_at!, now)}</span></span>
                        : p.published_at ? <>{fmtDate(p.published_at)}<br /><span className="text-muted">{rel(p.published_at, now)}</span></> : "—"}
                    </td>
                    <td className="text-sm text-muted" title={fmtDate(p.updated_at)}>{rel(p.updated_at, now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {chosen.length > 0 && (
        <>
          <div className="h-32 sm:h-16" />
          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/95 px-3 py-2 backdrop-blur pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2">
              <span className="w-full text-sm font-medium sm:mr-auto sm:w-auto">Đã chọn {chosen.length} bài</span>
              {canWrite && status === "archived" && <button className="btn min-h-11" disabled={busy} onClick={() => bulk("restore")}><Icon name="undo" size={14} /> Khôi phục</button>}
              {canWrite && status !== "archived" && status !== "draft" && <button className="btn min-h-11" disabled={busy} onClick={() => bulk("draft")}>Về bản nháp</button>}
              {canWrite && status !== "archived" && <button className="btn min-h-11" disabled={busy} onClick={() => bulk("archived")}>Cất đi</button>}
              {canDelete && <button className="btn btn-danger min-h-11" disabled={busy} onClick={() => bulk("delete", `Xoá hẳn ${chosen.length} bài đã chọn?`)}><Icon name="trash" size={14} /> Xoá</button>}
              <button className="btn min-h-11 min-w-11" onClick={() => setSel([])} aria-label="Bỏ chọn" title="Bỏ chọn"><Icon name="close" size={14} /></button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

function CampBadge({ c }: { c: string | null }) {
  if (c !== "owner" && c !== "gamer") return null;
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${c === "owner" ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-violet-500/15 text-violet-700 dark:text-violet-300"}`}>{c === "owner" ? "Chủ quán" : "Game"}</span>;
}
