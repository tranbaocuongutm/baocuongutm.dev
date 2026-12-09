import { Form, Link, useFetcher, useLoaderData, useSearchParams, redirect, data } from "react-router";
import { useState } from "react";
import type { Route } from "./+types/crm";
import { requirePerm } from "~/lib/auth.server";
import { all, audit, db, now, run, uid } from "~/lib/db.server";
import { can } from "~/lib/perms";
import { PageHead, Status, fmtDate, fmtVnd, useActionToast } from "~/components/admin/ui";
import { Select } from "~/components/ui";
import { Icon } from "~/components/admin/icons";
import { statusLabel } from "~/lib/status";

const STAGES = ["lead", "contacted", "qualified", "customer", "churned"] as const;
const DEAL_STAGES = ["new", "proposal", "negotiation", "won", "lost"] as const;

export async function loader({ request, context }: Route.LoaderArgs) {
  const u = requirePerm(context, "crm.read");
  const sp = new URL(request.url).searchParams;
  const q = sp.get("q")?.trim() ?? "";
  const stage = sp.get("stage") ?? "";
  const d = db(context);
  const args: unknown[] = [];
  let where = "1=1";
  if (q) { where += " AND (c.name LIKE ? OR c.email LIKE ? OR c.phone LIKE ? OR c.company LIKE ?)"; args.push(...Array(4).fill(`%${q}%`)); }
  if (stage) { where += " AND c.stage = ?"; args.push(stage); }
  const [contacts, deals] = await Promise.all([
    all<{ id: string; name: string; email: string | null; phone: string | null; company: string | null; stage: string; source: string; updated_at: number; owner: string | null; open_value: number }>(d,
      `SELECT c.*, u.name owner, (SELECT COALESCE(SUM(value),0) FROM crm_deals WHERE contact_id = c.id AND stage NOT IN ('won','lost')) open_value
       FROM crm_contacts c LEFT JOIN users u ON u.id = c.owner_id WHERE ${where} ORDER BY c.updated_at DESC LIMIT 300`, ...args),
    all<{ id: string; title: string; value: number; stage: string; contact_id: string; contact: string; expected_close: number | null }>(d,
      "SELECT dl.*, c.name contact FROM crm_deals dl JOIN crm_contacts c ON c.id = dl.contact_id ORDER BY dl.updated_at DESC LIMIT 500"),
  ]);
  return { contacts, deals, canWrite: can(u.role, "crm.write") };
}

export async function action({ request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "crm.write");
  const f = await request.formData();
  const d = db(context);
  const intent = String(f.get("intent"));
  if (intent === "create") {
    const name = String(f.get("name") ?? "").trim().slice(0, 120);
    if (!name) return data({ error: "Cần tên khách" }, { status: 400 });
    const id = uid("ct_");
    await run(d, "INSERT INTO crm_contacts (id, name, email, phone, company, source, owner_id) VALUES (?,?,?,?,?,?,?)", id, name,
      String(f.get("email") ?? "").trim().toLowerCase() || null, String(f.get("phone") ?? "").trim() || null,
      String(f.get("company") ?? "").trim() || null, String(f.get("source") ?? "manual"), u.id);
    await audit(context, request, u.id, "crm.contact.create", "contact", id);
    throw redirect(`/admin/crm/${id}`);
  }
  if (intent === "deal-stage") {
    const stage = String(f.get("stage"));
    if (!(DEAL_STAGES as readonly string[]).includes(stage)) return data({ error: "Sai giai đoạn" }, { status: 400 });
    const id = String(f.get("id"));
    await run(d, "UPDATE crm_deals SET stage = ?, updated_at = ? WHERE id = ?", stage, now(), id);
    if (stage === "won") await run(d, "UPDATE crm_contacts SET stage = 'customer', updated_at = ? WHERE id = (SELECT contact_id FROM crm_deals WHERE id = ?)", now(), id);
    await audit(context, request, u.id, "crm.deal.stage", "deal", id, { stage });
    return { ok: true, message: `Chuyển sang ${stage}` };
  }
  return data({ error: "?" }, { status: 400 });
}

export const meta = () => [{ title: "Khách hàng — CMS" }];

const SOURCES = [
  { value: "manual", label: "Tự nhập" }, { value: "website", label: "Trang web" }, { value: "email", label: "Email" },
  { value: "zalo", label: "Zalo" }, { value: "facebook", label: "Facebook" }, { value: "tiktok", label: "TikTok" },
  { value: "referral", label: "Người quen giới thiệu" }, { value: "walk-in", label: "Khách đến tiệm" },
];

function Pipeline({ deals, canWrite }: { deals: { id: string; title: string; value: number; stage: string; contact_id: string; contact: string }[]; canWrite: boolean }) {
  const f = useFetcher();
  const [dragId, setDragId] = useState<string | null>(null);
  // cập nhật lạc quan khi đang gửi
  const pending = f.formData ? { id: String(f.formData.get("id")), stage: String(f.formData.get("stage")) } : null;
  const list = deals.map((d) => (pending && d.id === pending.id ? { ...d, stage: pending.stage } : d));
  return (
    <div className="grid gap-3 sm:gap-4 grid-cols-1 md:grid-cols-5">
      {DEAL_STAGES.map((s) => {
        const col = list.filter((d) => d.stage === s);
        return (
          <div key={s} className="min-w-0 rounded-2xl bg-fill p-3 md:min-h-60">
            <div onDragOver={(e) => canWrite && e.preventDefault()}
              onDrop={() => { if (dragId) f.submit({ intent: "deal-stage", id: dragId, stage: s }, { method: "post" }); setDragId(null); }}
              className="md:min-h-52">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2"><Status s={s} /><span className="text-xs font-bold">{fmtVnd(col.reduce((a, b) => a + b.value, 0))}</span></div>
              <div className="grid gap-2">
                {!col.length && <p className="py-2 text-center text-sm text-muted md:hidden">Chưa có đơn nào.</p>}
                {col.map((d) => (
                  <div key={d.id} draggable={canWrite} onDragStart={() => setDragId(d.id)} className="card min-w-0 p-2.5 text-sm md:cursor-grab md:active:cursor-grabbing">
                    <div className="break-words font-semibold leading-tight">{d.title}</div>
                    <Link to={`/admin/crm/${d.contact_id}`} className="inline-flex min-h-11 items-center text-muted hover:underline">{d.contact}</Link>
                    <div className="font-bold">{fmtVnd(d.value)}</div>
                    {canWrite && (
                      <div className="mt-1.5 md:hidden">
                        <Select label="Chuyển sang giai đoạn" value={d.stage} options={DEAL_STAGES.map((x) => ({ value: x, label: statusLabel(x) }))}
                          onChange={(v) => f.submit({ intent: "deal-stage", id: d.id, stage: v }, { method: "post" })} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function Crm() {
  const { contacts, deals, canWrite } = useLoaderData<typeof loader>();
  useActionToast();
  const [sp, setSp] = useSearchParams();
  const view = sp.get("view") === "pipeline" ? "pipeline" : "contacts";
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHead title="Khách hàng">
        <div className="flex gap-1">
          {(["contacts", "pipeline"] as const).map((v) => (
            <button key={v} className={`btn min-h-11 ${view === v ? "!bg-ink !text-bg" : ""}`} onClick={() => { sp.set("view", v); setSp(sp); }}>{v === "contacts" ? "Danh sách" : "Đơn hàng"}</button>
          ))}
        </div>
        {canWrite && <button className="btn btn-primary min-h-11" onClick={() => setAdding(!adding)}><Icon name="plus" size={16} /> Thêm khách</button>}
      </PageHead>
      {adding && (
        <Form method="post" className="card p-3 sm:p-4 grid gap-3 sm:grid-cols-2 mb-3.5 sm:mb-5">
          <input type="hidden" name="intent" value="create" />
          <label className="field">Tên khách<input className="input" name="name" required placeholder="Chị Lan" /></label>
          <label className="field">Số điện thoại (không bắt buộc)<input className="input" name="phone" inputMode="tel" placeholder="0901 234 567" /></label>
          <details className="sm:col-span-2">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-accent">Thông tin thêm</summary>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <label className="field">Email (không bắt buộc)<input className="input" name="email" type="email" placeholder="lan@gmail.com" /></label>
              <label className="field">Công ty hoặc quán (không bắt buộc)<input className="input" name="company" placeholder="Quán Cà Phê Xanh" /></label>
              <label className="field">Khách biết đến từ đâu<Select label="Khách biết đến từ đâu" name="source" defaultValue="manual" options={SOURCES} /></label>
            </div>
          </details>
          <div className="sm:col-span-2"><button className="btn btn-primary min-h-11 w-full sm:w-auto">Lưu khách</button></div>
        </Form>
      )}
      {view === "pipeline" ? <Pipeline deals={deals} canWrite={canWrite} /> : (
        <>
          <Form className="flex flex-wrap gap-2 mb-3 sm:mb-4">
            <input type="hidden" name="view" value="contacts" />
            <input className="input basis-full sm:basis-auto sm:max-w-xs" type="search" enterKeyHint="search" name="q" placeholder="Tìm theo tên hoặc số điện thoại" defaultValue={sp.get("q") ?? ""} />
            <Select label="Giai đoạn" name="stage" defaultValue={sp.get("stage") ?? ""} wrapClassName="flex-1 sm:w-44 sm:flex-none" options={[{ value: "", label: "Mọi giai đoạn" }, ...STAGES.map((s) => ({ value: s, label: statusLabel(s) }))]} />
            <button className="btn min-h-11">Tìm</button>
          </Form>
          <div className="card divide-y divide-line">
            {contacts.map((c) => (
              <Link key={c.id} to={`/admin/crm/${c.id}`} className="block min-h-11 min-w-0 p-3 hover:bg-fill/50 sm:px-4">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 max-w-full truncate font-bold">{c.name}</span>
                  <Status s={c.stage} />
                </div>
                {c.company && <div className="truncate text-sm text-muted">{c.company}</div>}
                <div className="mt-0.5 flex min-w-0 flex-wrap gap-x-3 text-sm text-muted">
                  {c.phone && <span className="truncate">{c.phone}</span>}
                  {c.email && <span className="min-w-0 truncate">{c.email}</span>}
                </div>
                <div className="mt-1 flex min-w-0 flex-wrap items-baseline gap-x-3 text-xs text-muted">
                  {c.open_value > 0 && <span className="font-bold text-ink">{fmtVnd(c.open_value)}</span>}
                  {c.owner && <span className="truncate">Phụ trách: {c.owner}</span>}
                  <span className="ml-auto shrink-0">{fmtDate(c.updated_at)}</span>
                </div>
              </Link>
            ))}
            {!contacts.length && <p className="px-4 py-6 text-center font-bold text-muted sm:py-10">Chưa có khách nào. Khách điền form trên trang web sẽ hiện ở đây.</p>}
          </div>
        </>
      )}
    </>
  );
}
