import { Form, Link, redirect, useFetcher, useLoaderData, data } from "react-router";
import { useState } from "react";
import type { Route } from "./+types/library-edit";
import { requirePerm } from "~/lib/auth.server";
import { all, audit, db, json, now, one, run } from "~/lib/db.server";
import { enabledExtensions } from "~/lib/site.server";
import { BLOCK_MAP, validateBlocks } from "~/blocks/defs";
import { FieldRow } from "~/components/admin/Fields";
import { PageHead, fmtDate, useActionToast } from "~/components/admin/ui";
import { Icon } from "~/components/admin/icons";

export async function loader({ params, context }: Route.LoaderArgs) {
  requirePerm(context, "pages.write");
  const d = db(context);
  const b = await one<{ id: string; name: string; type: string; data: string; version: number }>(d, "SELECT * FROM library_blocks WHERE id = ?", params.id);
  if (!b) throw new Response("Not found", { status: 404 });
  const [versions, cols] = await Promise.all([
    all<{ version: number; created_at: number; user: string | null }>(d, "SELECT v.version, v.created_at, u.name user FROM library_block_versions v LEFT JOIN users u ON u.id = v.created_by WHERE block_id = ? ORDER BY version DESC LIMIT 30", b.id),
    all<{ slug: string; title: string }>(d, "SELECT slug, title FROM poster_collections"),
  ]);
  return { b: { ...b, data: json<Record<string, unknown>>(b.data, {}) }, versions, collections: cols.map((c) => ({ value: c.slug, label: json<Record<string, string>>(c.title, {}).vi ?? c.slug })) };
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "pages.write");
  const d = db(context);
  const body = (await request.json().catch(() => ({}))) as { intent?: string; name?: string; data?: unknown; version?: number };
  const b = await one<{ type: string; version: number }>(d, "SELECT type, version FROM library_blocks WHERE id = ?", params.id);
  if (!b) return data({ ok: false, error: "Không thấy" }, { status: 404 });
  if (body.intent === "delete") {
    const pat = `%"ref":"${params.id}"%`;
    const used = await one<{ n: number }>(d, "SELECT COUNT(*) n FROM pages p LEFT JOIN page_versions v ON v.page_id = p.id AND v.version = p.published_version WHERE p.draft LIKE ? OR v.content LIKE ?", pat, pat);
    if (used?.n) return data({ ok: false, error: `Khối đang được ${used.n} trang dùng. Gỡ khỏi các trang trước.` }, { status: 400 });
    await run(d, "DELETE FROM library_blocks WHERE id = ?", params.id);
    await audit(context, request, u.id, "library.delete", "library_block", params.id);
    throw redirect("/admin/library");
  }
  if (body.intent === "restore") {
    const v = await one<{ data: string }>(d, "SELECT data FROM library_block_versions WHERE block_id = ? AND version = ?", params.id, Number(body.version));
    if (!v) return data({ ok: false, error: "Không có phiên bản" }, { status: 404 });
    body.data = json(v.data, {});
    body.version = b.version;
  }
  if (body.version !== b.version) return data({ ok: false, error: "Khối vừa được sửa ở nơi khác — tải lại trang." }, { status: 409 });
  const v = validateBlocks([{ id: "lib-check", type: b.type, data: body.data }], await enabledExtensions(context));
  if (!v.ok) return data({ ok: false, error: v.error }, { status: 400 });
  const next = b.version + 1;
  const dataStr = JSON.stringify(v.blocks[0].data);
  await d.batch([
    d.prepare("UPDATE library_blocks SET name = COALESCE(?, name), data = ?, version = ?, updated_at = ?, updated_by = ? WHERE id = ? AND version = ?").bind(body.name?.slice(0, 80) || null, dataStr, next, now(), u.id, params.id, b.version),
    d.prepare("INSERT INTO library_block_versions (block_id, version, data, created_by) VALUES (?,?,?,?)").bind(params.id, next, dataStr, u.id),
  ]);
  await audit(context, request, u.id, "library.update", "library_block", params.id, { version: next });
  return { ok: true, message: `Đã lưu phiên bản ${next} — mọi trang dùng khối này đã cập nhật` };
}

export const meta = () => [{ title: "Sửa khối — CMS" }];

export default function LibraryEdit() {
  const { b, versions, collections } = useLoaderData<typeof loader>();
  useActionToast();
  const def = BLOCK_MAP[b.type];
  const [name, setName] = useState(b.name);
  const [val, setVal] = useState(b.data);
  const f = useFetcher<{ ok: boolean; message?: string; error?: string }>();
  const submit = (body: object) => f.submit(body as never, { method: "post", encType: "application/json" });
  return (
    <div key={b.version}>
      <PageHead title={b.name}>
        <button className="btn btn-primary min-h-11" disabled={f.state !== "idle"} onClick={() => submit({ intent: "save", name, data: val, version: b.version })}>{f.state !== "idle" ? "Đang lưu…" : "Lưu thay đổi"}</button>
      </PageHead>
      <p className="text-muted -mt-1 mb-3 text-sm">Lưu xong, mọi trang dùng khối này đổi theo. Đang ở bản {b.version}.</p>
      {f.data?.error && <p className="mb-3 sm:mb-4 text-danger">{f.data.error}</p>}
      {f.data?.message && <p className="mb-3 sm:mb-4 text-success">{f.data.message}</p>}
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-[minmax(0,460px)_1fr]">
        <div className="card p-3.5 sm:p-5 grid gap-3 sm:gap-4 content-start">
          <label className="grid gap-1.5"><span className="text-[13px] font-semibold">Tên khối</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
          {def?.fields.map((fd) => <FieldRow key={fd.key} f={fd} value={val[fd.key]} onChange={(v) => setVal({ ...val, [fd.key]: v })} opts={{ collections }} />)}
        </div>
        <div className="grid gap-3 sm:gap-4 content-start">
          <iframe key={b.version} src={`/admin/preview/${b.id}`} title="Xem trước" className="w-full h-[320px] sm:h-[420px] bg-white rounded-xl border border-line" />
          <details className="card p-3 sm:p-4">
            <summary className="font-semibold cursor-pointer min-h-11 flex items-center">Lịch sử ({versions.length})</summary>
            <ol className="grid gap-1 mt-1">
              {versions.map((v) => (
                <li key={v.version} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm py-1">
                  <span className={`badge ${v.version === b.version ? "!bg-success !text-white" : ""}`}>{v.version === b.version ? `Bản ${v.version} (đang dùng)` : `Bản ${v.version}`}</span>
                  <span className="flex-1 min-w-0 truncate text-muted">{fmtDate(v.created_at)} · {v.user ?? "—"}</span>
                  {v.version !== b.version && <button className="btn btn-sm btn-plain min-h-11" onClick={() => confirm(`Quay lại nội dung của bản ${v.version}?`) && submit({ intent: "restore", version: v.version })}>Quay lại bản này</button>}
                </li>
              ))}
            </ol>
          </details>
          <Form method="post" onSubmit={(e) => { e.preventDefault(); if (confirm("Xoá khối khỏi kho?")) submit({ intent: "delete" }); }}><button className="btn btn-danger min-h-11 w-full sm:w-auto">Xoá khối</button></Form>
          <Link to="/admin/library" className="text-sm text-accent inline-flex items-center gap-1 min-h-11"><Icon name="back" size={15} /> Kho khối</Link>
        </div>
      </div>
    </div>
  );
}
