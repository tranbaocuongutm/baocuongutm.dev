// /admin/tg/posters — Danh sách bộ poster + tạo bộ mới
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { Layers, Plus } from "lucide-react";
import { haptic, idFromRedirect, to, useAdmAction, useAdmQuery, useTg } from "~/components/tg/core";
import { Badge, Btn, Card, List, MainAction, QueryView, Row, Screen, SearchBox, Seg, Sk, StatusBadge } from "~/components/tg/ui";
import { CollThumb, type CollRow } from "~/components/tg/parts/poster-shared";

const FILTERS = [{ value: "all", label: "Tất cả" }, { value: "published", label: "Đang hiện" }, { value: "draft", label: "Bản nháp" }];

function Skeleton() {
  return (
    <div className="overflow-hidden rounded-[14px] bg-paper divide-y divide-line" aria-busy="true" aria-label="Đang tải">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex min-h-[100px] items-center gap-3 px-3.5 py-2.5">
          <Sk h={80} w={64} r={10} />
          <div className="grid flex-1 gap-2"><Sk h={14} w={`${70 - i * 8}%`} /><Sk h={11} w="30%" /><Sk h={11} w="25%" /></div>
        </div>
      ))}
    </div>
  );
}

export default function PostersScreen() {
  const { say } = useTg();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const f = sp.get("f") ?? "all";
  const term = sp.get("q") ?? "";
  const setParam = (k: string, v: string) => setSp((o) => { const n = new URLSearchParams(o); if (v && v !== "all") n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const [name, setName] = useState("");
  const q = useAdmQuery<{ rows: CollRow[] }>("posters");
  const create = useAdmAction("posters", { refresh: ["posters"] });

  const submit = () => {
    if (create.isPending) return;
    create.mutate({ form: { title: name.trim() } }, {
      onSuccess: (r) => {
        const id = idFromRedirect(r.redirect);
        if (!id) { say("Không tạo được bộ poster", "error"); return; }
        haptic("ok"); setName("");
        nav(to("posters", id), { replace: false });
      },
    });
  };

  const rowsOf = (all: CollRow[]) => all.filter((r) => (f === "all" || r.status === f) && (!term || r.title.toLowerCase().includes(term.toLowerCase())));

  return (
    <Screen title="Poster" back>
      <Card className="mb-4">
        <input className="input" value={name} maxLength={100} aria-label="Tên bộ poster mới" placeholder="Tên bộ mới, ví dụ: Khuyến mãi tháng 12"
          onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && name.trim()) submit(); }} />
        {!name.trim() && <div className="mt-2.5"><Btn full icon={Plus} loading={create.isPending} onClick={submit}>Tạo bộ mới, đặt tên sau</Btn></div>}
      </Card>
      <MainAction text="Tạo bộ poster" visible={!!name.trim()} loading={create.isPending} onClick={submit} />

      <SearchBox value={term} onChange={(v) => setParam("q", v)} placeholder="Tìm bộ poster" />
      <Seg value={f} onChange={(v) => setParam("f", v)} options={FILTERS} />

      <QueryView q={q} skeleton={<Skeleton />}
        empty={{ when: (d) => !d.rows.length, icon: Layers, text: "Chưa có bộ poster nào. Gõ tên rồi bấm tạo bộ." }}>
        {(d) => {
          const rows = rowsOf(d.rows);
          if (!rows.length) return <div className="px-4 py-10 text-center text-[14px] text-muted">Không có bộ nào khớp.</div>;
          return (
            <List>
              {rows.map((r) => (
                <Row key={r.id} to={to("posters", r.id)} className="min-h-[100px]" media={<CollThumb id={r.id} w={64} />}
                  title={r.title} sub={r.n + " poster"}
                  right={<span className="flex flex-col items-end gap-1"><StatusBadge s={r.status === "published" ? "published" : "draft"} />{r.is_featured ? <Badge tone="accent">Trang chủ</Badge> : null}</span>} />
              ))}
            </List>
          );
        }}
      </QueryView>
    </Screen>
  );
}
