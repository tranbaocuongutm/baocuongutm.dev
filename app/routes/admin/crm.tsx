import { Form, Link, useFetcher, useLoaderData, useSearchParams, redirect, data } from "react-router";
import { useState } from "react";
import type { Route } from "./+types/crm";
import { requirePerm } from "~/lib/auth.server";
import { all, audit, db, now, run, uid } from "~/lib/db.server";
import { can } from "~/lib/perms";
import { PageHead, Status, fmtDate, fmtVnd, useActionToast } from "~/components/admin/ui";
import { Select } from "~/components/ui";
import { Icon } from "~/components/admin/icons";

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

export const meta = () => [{ title: "CRM — CMS" }];

function Pipeline({ deals, canWrite }: { deals: { id: string; title: string; value: number; stage: string; contact_id: string; contact: string }[]; canWrite: boolean }) {
  const f = useFetcher();
  const [dragId, setDragId] = useState<string | null>(null);
  // cập nhật lạc quan khi đang gửi
  const pending = f.formData ? { id: String(f.formData.get("id")), stage: String(f.formData.get("stage")) } : null;
  const list = deals.map((d) => (pending && d.id === pending.id ? { ...d, stage: pending.stage } : d));
  return (
    <div className="grid gap-3 sm:gap-4 grid-cols-1 md:grid-cols-5 overflow-x-auto">
      {DEAL_STAGES.map((s) => {
        const col = list.filter((d) => d.stage === s);
        return (
          <div key={s} className="rounded-2xl bg-fill p-3 min-h-60">
            <div onDragOver={(e) => canWrite && e.preventDefault()}
              onDrop={() => { if (dragId) f.submit({ intent: "deal-stage", id: dragId, stage: s }, { method: "post" }); setDragId(null); }}
              className="min-h-52">
              <div className="flex justify-between items-baseline mb-2"><Status s={s} /><span className="text-xs font-bold">{fmtVnd(col.reduce((a, b) => a + b.value, 0))}</span></div>
              <div className="grid gap-2">
                {col.map((d) => (
                  <div key={d.id} draggable={canWrite} onDragStart={() => setDragId(d.id)} className="card p-2.5 cursor-grab active:cursor-grabbing text-sm">
                    <div className="font-semibold leading-tight">{d.title}</div>
                    <Link to={`/admin/crm/${d.contact_id}`} className="text-muted hover:underline">{d.contact}</Link>
                    <div className="font-bold mt-1">{fmtVnd(d.value)}</div>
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
            <button key={v} className={`btn btn-sm ${view === v ? "!bg-ink !text-bg" : ""}`} onClick={() => { sp.set("view", v); setSp(sp); }}>{v === "contacts" ? "Danh bạ" : "Pipeline"}</button>
          ))}
        </div>
        {canWrite && <button className="btn btn-primary" onClick={() => setAdding(!adding)}><Icon name="plus" size={16} /> Khách mới</button>}
      </PageHead>
      {adding && (
        <Form method="post" className="card p-3 sm:p-4 grid gap-3 sm:grid-cols-3 mb-3.5 sm:mb-5">
          <input type="hidden" name="intent" value="create" />
          <label className="field">Tên *<input className="input" name="name" required /></label>
          <label className="field">Email<input className="input" name="email" type="email" /></label>
          <label className="field">Điện thoại<input className="input" name="phone" /></label>
          <label className="field">Công ty / quán<input className="input" name="company" /></label>
          <label className="field">Nguồn<Select label="Nguồn" name="source" defaultValue="manual" options={["manual", "website", "email", "zalo", "facebook", "tiktok", "referral", "walk-in"]} /></label>
          <div className="flex items-end"><button className="btn btn-primary">Tạo</button></div>
        </Form>
      )}
      {view === "pipeline" ? <Pipeline deals={deals} canWrite={canWrite} /> : (
        <>
          <Form className="flex flex-wrap gap-2 mb-3 sm:mb-4">
            <input type="hidden" name="view" value="contacts" />
            <input className="input basis-full sm:basis-auto sm:max-w-xs" type="search" enterKeyHint="search" name="q" placeholder="Tên, email, SĐT, công ty…" defaultValue={sp.get("q") ?? ""} />
            <Select label="Giai đoạn" name="stage" defaultValue={sp.get("stage") ?? ""} wrapClassName="flex-1 sm:w-44 sm:flex-none" options={[{ value: "", label: "Mọi giai đoạn" }, ...STAGES]} />
            <button className="btn">Lọc</button>
          </Form>
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>Tên</th><th>Liên lạc</th><th>Giai đoạn</th><th>Nguồn</th><th>Deal mở</th><th>Phụ trách</th><th>Cập nhật</th></tr></thead>
              <tbody>
                {contacts.map((c) => (
                  <tr key={c.id}>
                    <td><Link to={`/admin/crm/${c.id}`} className="font-bold hover:underline">{c.name}</Link>{c.company && <div className="text-xs text-muted">{c.company}</div>}</td>
                    <td data-label="Liên lạc" className="text-sm">{c.email}<div>{c.phone}</div></td>
                    <td data-label="Giai đoạn"><Status s={c.stage} /></td>
                    <td data-label="Nguồn" className="text-sm">{c.source}</td>
                    <td data-label="Deal mở" className="text-sm font-bold">{c.open_value ? fmtVnd(c.open_value) : "—"}</td>
                    <td data-label="Phụ trách" className="text-sm">{c.owner ?? "—"}</td>
                    <td data-label="Cập nhật" className="text-sm text-muted">{fmtDate(c.updated_at)}</td>
                  </tr>
                ))}
                {!contacts.length && <tr><td colSpan={7} className="text-center text-muted font-bold py-6 sm:py-10">Chưa có khách nào. Form liên hệ trên trang chủ sẽ tự tạo lead ở đây.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
