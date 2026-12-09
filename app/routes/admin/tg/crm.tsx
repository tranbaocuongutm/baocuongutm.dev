// /admin/tg/crm — Khách hàng: danh sách (lọc, tìm), đơn hàng theo giai đoạn, thêm khách
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Briefcase, Plus, Users } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { idFromRedirect, to, useAdmAction, useAdmQuery } from "~/components/tg/core";
import { Badge, Empty, Field, List, QueryView, Row, Screen, SearchBox, Seg, SkRows, useSearch } from "~/components/tg/ui";
import { Avatar, DEAL_STAGES, FormSheet, PickField, PickSheet, SOURCE_LABEL, STAGES, opts, vnd, type CrmList, type DealRow } from "~/components/tg/parts/crm";

const REFRESH = ["crm", "contact", "inbox", "api:boot"];

export default function CrmScreen() {
  const [sp, setSp] = useSearchParams();
  const view = sp.get("view") === "pipeline" ? "pipeline" : "contacts";
  const stage = sp.get("stage") ?? "";
  const dsRaw = sp.get("ds") ?? "";
  const ds = DEAL_STAGES[dsRaw] ? dsRaw : "new";
  const put = (k: string, v: string) => setSp((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });

  const [qRaw, q, setQ] = useSearch(sp.get("q") ?? "");
  useEffect(() => { if (q !== (sp.get("q") ?? "")) put("q", q); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const query = useAdmQuery<CrmList>("crm", { query: view === "contacts" ? { q, stage } : {} });
  const [adding, setAdding] = useState(false);
  const canWrite = query.data?.canWrite;

  return (
    <Screen title="Khách hàng" back right={canWrite ? <button type="button" aria-label="Thêm khách" onClick={() => setAdding(true)} className="grid size-11 place-items-center rounded-full text-[var(--link)] active:bg-fill"><Plus size={24} /></button> : undefined}>
      <Seg value={view} onChange={(v) => put("view", v === "contacts" ? "" : v)} options={[{ value: "contacts", label: "Danh sách" }, { value: "pipeline", label: "Đơn hàng" }]} />
      {view === "contacts" ? (
        <>
          <SearchBox value={qRaw} onChange={setQ} placeholder="Tìm tên, số điện thoại, email…" />
          <Seg value={stage} onChange={(v) => put("stage", v)} options={[{ value: "", label: "Tất cả" }, ...opts(STAGES)]} />
          <QueryView q={query} skeleton={<SkRows n={6} media />}
            empty={{ when: (d) => !d.contacts.length, icon: Users, text: q || stage ? "Không tìm thấy khách nào." : "Chưa có khách nào. Khách điền form trên trang web sẽ hiện ở đây.", action: canWrite && !q && !stage ? "Thêm khách" : undefined, onAction: () => setAdding(true) }}>
            {(d) => (
              <List>
                {d.contacts.map((c) => (
                  <Row key={c.id} to={to("crm", c.id)} media={<Avatar name={c.name} />} title={c.name}
                    sub={[c.company, c.phone, c.email].filter(Boolean).join(" · ") || "Chưa có thông tin liên lạc"}
                    right={<span className="grid justify-items-end gap-1"><Badge tone="accent">{STAGES[c.stage] ?? c.stage}</Badge><span className="text-[12px]">{c.open_value > 0 ? vnd(c.open_value) : fmtDateTime(c.updated_at)}</span></span>} />
                ))}
              </List>
            )}
          </QueryView>
        </>
      ) : (
        <Pipeline q={query} ds={ds} setDs={(v) => put("ds", v)} canWrite={!!canWrite} />
      )}
      {adding && <AddSheet onClose={() => setAdding(false)} />}
    </Screen>
  );
}

function Pipeline({ q, ds, setDs, canWrite }: { q: ReturnType<typeof useAdmQuery<CrmList>>; ds: string; setDs: (v: string) => void; canWrite: boolean }) {
  const [pick, setPick] = useState<DealRow | null>(null);
  const move = useAdmAction("crm", { refresh: REFRESH, ok: "Đã đổi giai đoạn" });
  return (
    <QueryView q={q} skeleton={<SkRows n={5} />}>
      {(d) => {
        const col = d.deals.filter((x) => x.stage === ds);
        const total = col.reduce((a, b) => a + b.value, 0);
        return (
          <>
            <Seg value={ds} onChange={setDs} options={Object.entries(DEAL_STAGES).map(([value, label]) => ({ value, label, count: d.deals.filter((x) => x.stage === value).length }))} />
            {col.length > 0 && <p className="mb-2 px-1 text-[13px] text-muted">Tổng giá trị: <b className="text-ink">{vnd(total)}</b></p>}
            {!col.length ? <Empty icon={Briefcase} text="Chưa có đơn hàng nào ở giai đoạn này." /> : (
              <List>
                {col.map((x) => (
                  <Row key={x.id} icon={Briefcase} title={x.title} sub={x.contact + " · " + vnd(x.value)} to={to("crm", x.contact_id)}
                    right={canWrite ? <button type="button" className="min-h-11 rounded-lg px-2 text-[13px] font-semibold text-[var(--link)]" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setPick(x); }}>Chuyển</button> : undefined} />
                ))}
              </List>
            )}
            {pick && <PickSheet title={"Chuyển sang giai đoạn"} value={pick.stage} options={opts(DEAL_STAGES)} onClose={() => setPick(null)}
              onPick={(v) => { const x = pick; setPick(null); if (v !== x.stage) move.mutate({ form: { intent: "deal-stage", id: x.id, stage: v } }); }} />}
          </>
        );
      }}
    </QueryView>
  );
}

function AddSheet({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const [f, setF] = useState({ name: "", phone: "", email: "", company: "", source: "manual" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [k]: e.target.value }));
  const create = useAdmAction("crm", { refresh: REFRESH, ok: "Đã thêm khách" });
  const save = async () => {
    if (!f.name.trim() || create.isPending) return;
    const r = await create.mutateAsync({ form: { intent: "create", ...f } }).catch(() => null);
    if (!r) return;
    onClose();
    const id = idFromRedirect(r.redirect);
    if (id) nav(to("crm", id), { replace: true });
  };
  return (
    <FormSheet title="Khách mới" text="Tạo khách" enabled={!!f.name.trim()} loading={create.isPending} onSubmit={() => void save()} onClose={onClose}>
      <Field label="Tên khách"><input className="input" value={f.name} onChange={set("name")} autoComplete="off" placeholder="Chị Lan" /></Field>
      <Field label="Số điện thoại (không bắt buộc)"><input className="input" value={f.phone} onChange={set("phone")} type="tel" inputMode="tel" placeholder="0901 234 567" /></Field>
      <Field label="Email (không bắt buộc)"><input className="input" value={f.email} onChange={set("email")} type="email" inputMode="email" autoCapitalize="none" placeholder="lan@gmail.com" /></Field>
      <Field label="Công ty hoặc quán (không bắt buộc)"><input className="input" value={f.company} onChange={set("company")} placeholder="Quán Cà Phê Xanh" /></Field>
      <PickField label="Khách biết đến từ đâu" value={f.source} options={opts(SOURCE_LABEL)} onChange={(v) => setF((p) => ({ ...p, source: v }))} />
    </FormSheet>
  );
}
