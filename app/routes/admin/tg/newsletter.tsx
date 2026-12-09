// /admin/tg/newsletter — Email marketing
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Download, Mail, MailX, Plus, Trash2, Users } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { confirmTg, to, useAdmAction, useAdmQuery, useTg } from "~/components/tg/core";
import { Badge, Btn, Card, List, Note, QueryView, Row, Screen, SearchBox, Seg, Sheet, Sk, SkRows, useSearch } from "~/components/tg/ui";
import { CAMP_STATUS, EVENT_LABEL, SEG_LABEL, SUB_STATUS, segsOf, type EventRow, type NL } from "~/components/tg/parts/newsletter";

const ROUTE = "newsletter";
const REFRESH = ["newsletter", "crm", "dashboard", "api:boot"];

export default function NewsletterScreen() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") === "campaigns" ? "campaigns" : "subs";
  const st = sp.get("st") ?? "";
  const seg = sp.get("seg") ?? "";
  const q = sp.get("q") ?? "";
  const set = (k: string, v: string) => setSp((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });

  const l = useAdmQuery<NL>(ROUTE, { query: tab === "subs" ? { tab, st, seg, q } : { tab } });
  const stats = l.data?.stats;
  const nav = useNavigate();
  const [sub, setSub] = useState<string | null>(null);

  const cards: [string, string | number][] = stats
    ? [["Đang nhận", stats.active], ["Chờ xác nhận", stats.pending], ["Đã huỷ", stats.unsub], ["Chủ quán", stats.owner], ["Cộng đồng game", stats.gamer], ["Tỉ lệ huỷ", `${stats.rate}%`]]
    : [];

  return (
    <Screen title="Email marketing" back right={tab === "campaigns" && l.data?.canWrite ? <Btn icon={Plus} onClick={() => nav(to("newsletter", "new"))}>Soạn thư</Btn> : undefined}>
      {l.data && !l.data.ready && <Note tone="warn">Chưa bật dịch vụ gửi thư hàng loạt. Nhờ quản trị kỹ thuật bật giúp; bạn vẫn soạn và gửi thử được.</Note>}
      <div className="mb-3 grid grid-cols-3 gap-2">
        {stats ? cards.map(([t, v]) => (
          <div key={t} className="min-w-0 rounded-[14px] bg-paper px-3 py-2.5">
            <div className="text-xl font-bold leading-tight tabular-nums">{v}</div>
            <div className="truncate text-[12px] text-muted">{t}</div>
          </div>
        )) : Array.from({ length: 6 }, (_, i) => <Sk key={i} h={58} r={14} />)}
      </div>
      <Seg value={tab} onChange={(v) => set("tab", v === "subs" ? "" : v)} options={[{ value: "subs", label: "Người đăng ký" }, { value: "campaigns", label: "Chiến dịch" }]} />

      {tab === "subs" ? (
        <SubsView data={l} st={st} seg={seg} q={q} set={set} onOpen={setSub} />
      ) : (
        <QueryView q={l} skeleton={<SkRows n={4} />} empty={{ when: (d) => !d.camps.length, icon: Mail, text: "Chưa có chiến dịch nào.", action: l.data?.canWrite ? "Soạn thư mới" : undefined, onAction: () => nav(to("newsletter", "new")) }}>
          {(d) => (
            <List>
              {d.camps.map((c) => {
                const [lab, tone] = CAMP_STATUS[c.status] ?? [c.status, undefined];
                const when = c.sent_at ? `xong ${fmtDateTime(c.sent_at)}` : c.scheduled_at ? `hẹn ${fmtDateTime(c.scheduled_at)}` : `tạo ${fmtDateTime(c.created_at)}`;
                return (
                  <Row key={c.id} to={to("newsletter", c.id)} title={c.name} className="min-h-[64px]"
                    sub={`${SEG_LABEL[c.segment] ?? c.segment} · đã gửi ${c.sent ?? 0}${c.bad ? ` · lỗi ${c.bad}` : ""} · ${when}`}
                    right={<Badge tone={tone}>{lab}</Badge>} />
                );
              })}
            </List>
          )}
        </QueryView>
      )}

      <SubSheet id={sub} subs={l.data?.subs ?? []} canWrite={!!l.data?.canWrite} onClose={() => setSub(null)} />
    </Screen>
  );
}

function SubsView({ data, st, seg, q, set, onOpen }: { data: ReturnType<typeof useAdmQuery<NL>>; st: string; seg: string; q: string; set: (k: string, v: string) => void; onOpen: (id: string) => void }) {
  const { adm, say } = useTg();
  const [box, dq, setBox] = useSearch(q);
  useEffect(() => { if (dq !== q) set("q", dq); }, [dq]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState(false);

  const exportCsv = async () => {
    setBusy(true);
    try {
      const r = await adm("newsletter", { query: { export: "csv" } });
      const text = r.text ?? "";
      if (!text) { say("Chưa có ai đang nhận thư.", "info"); return; }
      const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url; a.download = "nguoi-dang-ky-active.csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      say("Đã tạo tệp danh sách người đang nhận.", "ok");
    } catch (e) { say((e as Error).message, "error"); } finally { setBusy(false); }
  };

  return (
    <>
      <SearchBox value={box} onChange={setBox} placeholder="Tìm theo email hoặc tên" />
      <Seg value={st} onChange={(v) => set("st", v)} options={[{ value: "", label: "Mọi tình trạng" }, ...Object.entries(SUB_STATUS).map(([value, v]) => ({ value, label: v[0] }))]} />
      <Seg value={seg} onChange={(v) => set("seg", v)} options={[{ value: "", label: "Mọi nhóm" }, { value: "owner", label: "Chủ quán" }, { value: "gamer", label: "Cộng đồng game" }]} />
      <QueryView q={data} skeleton={<SkRows n={6} />} empty={{ when: (d) => !d.subs.length, icon: Users, text: "Không có người đăng ký phù hợp." }}>
        {(d) => (
          <>
            <List>
              {d.subs.map((r) => {
                const [lab, tone] = SUB_STATUS[r.status];
                return <Row key={r.id} onClick={() => onOpen(r.id)} chevron title={r.email} className="min-h-[60px]"
                  sub={`${r.name ? r.name + " · " : ""}${segsOf(r.segments).map((g) => SEG_LABEL[g]).join(", ") || "Chưa chọn chủ đề"}`} right={<Badge tone={tone}>{lab}</Badge>} />;
              })}
            </List>
            {d.subs.length >= 200 && <p className="mt-2 px-1 text-center text-[12px] text-muted">Hiện 200 người mới nhất. Dùng ô tìm để thu hẹp.</p>}
          </>
        )}
      </QueryView>
      <p className="mt-3 px-1 text-[12px] text-muted">Người đăng ký tự điền form trên web và xác nhận qua email.</p>
      <div className="mt-2"><Btn icon={Download} full loading={busy} onClick={() => void exportCsv()}>Tải danh sách người đang nhận</Btn></div>
    </>
  );
}

function SubSheet({ id, subs, canWrite, onClose }: { id: string | null; subs: NL["subs"]; canWrite: boolean; onClose: () => void }) {
  const r = subs.find((x) => x.id === id) ?? null;
  const ev = useAdmQuery<NL>(ROUTE, { query: { tab: "subs", events: id ?? "" } }, { enabled: !!id });
  const act = useAdmAction<{ message?: string }>(ROUTE, { refresh: REFRESH, ok: (x) => x.data.message ?? "Đã xong" });
  const run = async (intent: "unsub" | "erase", msg: string) => {
    if (!r || !(await confirmTg(msg))) return;
    act.mutate({ form: { intent, id: r.id } }, { onSuccess: onClose });
  };
  const [lab, tone] = r ? SUB_STATUS[r.status] : ["", undefined];
  const events: EventRow[] = ev.data?.events ?? [];
  return (
    <Sheet open={!!r} onClose={onClose} title={r?.email ?? ""}>
      {r && (
        <div className="grid gap-3 p-4 text-[14px]">
          <div className="flex flex-wrap items-center gap-2"><Badge tone={tone}>{lab}</Badge>{r.name && <span className="min-w-0 truncate">{r.name}</span>}</div>
          <p className="text-[13px] text-muted">
            Nguồn: {r.source || "—"} · Đăng ký {fmtDateTime(r.created_at)}{r.confirmed_at ? ` · Xác nhận ${fmtDateTime(r.confirmed_at)}` : ""}
          </p>
          <p className="text-[13px] text-muted">Chủ đề: {segsOf(r.segments).map((g) => SEG_LABEL[g]).join(", ") || "Chưa chọn"}</p>
          {canWrite && (
            <div className="grid gap-2">
              {(r.status === "active" || r.status === "pending") && <Btn icon={MailX} full loading={act.isPending} onClick={() => void run("unsub", `Huỷ đăng ký ${r.email}? Người này sẽ không nhận thư nữa.`)}>Huỷ đăng ký</Btn>}
              <Btn kind="danger" icon={Trash2} full loading={act.isPending} onClick={() => void run("erase", `Xoá vĩnh viễn mọi thông tin của ${r.email}? Không thể hoàn tác.`)}>Xoá hẳn dữ liệu</Btn>
            </div>
          )}
          <h3 className="mt-1 text-[13px] font-semibold uppercase tracking-wide text-muted">Lịch sử</h3>
          {ev.data === undefined || ev.isPlaceholderData ? <SkRows n={2} /> : !events.length ? <p className="text-muted">Chưa có gì.</p> : (
            <div className="grid gap-2">
              {events.map((e) => (
                <Card key={e.id} className="border border-line">
                  <div className="flex justify-between gap-2"><b className="min-w-0 truncate font-medium">{EVENT_LABEL[e.type] ?? e.type}</b><span className="shrink-0 text-[12px] text-muted">{fmtDateTime(e.at)}</span></div>
                  {e.detail && <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-[12px] text-muted">{e.detail}</pre>}
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
