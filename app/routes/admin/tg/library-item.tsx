// /admin/tg/library/:id — Sửa khối trong kho, lịch sử bản, quay về bản cũ, xoá
import { useState, useEffect } from "react";
import { useBlocker, useNavigate, useParams } from "react-router";
import { History, Trash2 } from "lucide-react";
import { BLOCK_MAP } from "~/blocks/defs";
import { fmtDateTime } from "~/lib/time";
import { confirmTg, to, useAdmAction, useAdmQuery } from "~/components/tg/core";
import { Badge, Btn, Card, MainAction, Note, QueryView, Screen, Sk, SkForm } from "~/components/tg/ui";
import { FieldRow, type Opt } from "~/components/tg/parts/library-fields";
import { LibraryHistory, type Version } from "~/components/tg/parts/library-history";

type Item = {
  b: { id: string; name: string; type: string; data: Record<string, unknown>; version: number };
  versions: Version[];
  collections: Opt[];
};

export default function LibraryItemScreen() {
  const { id = "" } = useParams();
  const q = useAdmQuery<Item>("libraryItem", { params: { id } });
  return (
    <QueryView q={q} skeleton={<Screen title="Sửa khối" back><Sk h={24} w={140} className="mb-3" /><SkForm n={4} /></Screen>}>
      {(d) => <Form key={d.b.id + "-" + d.b.version} item={d} />}
    </QueryView>
  );
}

function Form({ item }: { item: Item }) {
  const nav = useNavigate();
  const { b, versions, collections } = item;
  const def = BLOCK_MAP[b.type];
  const [name, setName] = useState(b.name);
  const [val, setVal] = useState(b.data);
  const [hist, setHist] = useState(false);
  const dirty = name.trim() !== b.name || JSON.stringify(val) !== JSON.stringify(b.data);
  // Hỏi trước khi rời màn khi còn thay đổi chưa lưu
  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    void confirmTg("Bỏ các thay đổi chưa lưu?").then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker]);

  const refresh = ["library", "libraryItem", "pages", "page"];
  const save = useAdmAction("libraryItem", { refresh, ok: "Đã lưu. Mọi trang dùng khối này đã đổi theo." });
  const restore = useAdmAction("libraryItem", { refresh, ok: "Đã quay về bản cũ" });
  const del = useAdmAction("libraryItem", { refresh: ["library"], ok: "Đã xoá khỏi kho" });
  const busy = save.isPending || restore.isPending || del.isPending;
  const params = { id: b.id };

  const doSave = () => {
    if (dirty && name.trim() && !busy) save.mutate({ params, json: { intent: "save", name: name.trim(), data: val, version: b.version } });
  };
  const doRestore = async (v: number) => {
    if (!(await confirmTg("Quay về nội dung của bản " + v + "? Mọi trang dùng khối này sẽ đổi theo."))) return;
    restore.mutate({ params, json: { intent: "restore", version: v } }, { onSuccess: () => setHist(false) });
  };
  const doDelete = async () => {
    if (!(await confirmTg("Xoá “" + b.name + "” khỏi kho? Không thể hoàn tác."))) return;
    del.mutate({ params, json: { intent: "delete" } }, { onSuccess: () => nav(to("library"), { replace: true }) });
  };

  return (
    <Screen title={b.name} back right={<button type="button" aria-label="Lịch sử các bản" onClick={() => setHist(true)} className="grid size-11 place-items-center rounded-full text-[var(--link)] active:bg-fill"><History size={22} /></button>}>
      <div className="mb-3 flex flex-wrap items-center gap-2 px-1">
        <Badge tone="ok">Bản {b.version}</Badge>
        <Badge>{def?.name ?? b.type}</Badge>
        {versions[0] && <span className="min-w-0 truncate text-[12px] text-muted">Sửa lúc {fmtDateTime(versions[0].created_at)}</span>}
      </div>
      <Note>Lưu xong, mọi trang dùng khối này đổi theo.</Note>
      <Card className="mb-4 grid gap-4">
        <label className="grid gap-1.5">
          <span className="px-1 text-[13px] font-semibold text-muted">Tên khối</span>
          <input className="input w-full" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </label>
        {def?.fields.map((fd) => <FieldRow key={fd.key} f={fd} value={val[fd.key]} opts={{ collections }} onChange={(v) => setVal((o) => ({ ...o, [fd.key]: v }))} />)}
        {!def && <p className="text-[13px] text-muted">Loại khối này không còn dùng được nên không sửa nội dung được.</p>}
      </Card>
      <Btn kind="danger" full icon={Trash2} disabled={busy} loading={del.isPending} onClick={() => void doDelete()}>Xoá khỏi kho</Btn>
      <MainAction text="Lưu thay đổi" onClick={doSave} enabled={dirty && !!name.trim()} loading={save.isPending} visible={dirty && !hist} />
      <LibraryHistory open={hist} onClose={() => setHist(false)} versions={versions} current={b.version} dirty={dirty} busy={busy} onRestore={(v) => void doRestore(v)} />
    </Screen>
  );
}
