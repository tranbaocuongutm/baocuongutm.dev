// /admin/tg/extensions — Tính năng
import { useState, type ReactNode } from "react";
import { ChevronRight, Download, History, Puzzle, RefreshCw, Trash2 } from "lucide-react";
import type { Field } from "~/blocks/defs";
import { fmtDateTime } from "~/lib/time";
import { confirmTg, haptic, useAdmAction, useAdmQuery, useTg } from "~/components/tg/core";
import { Badge, Btn, List, Note, QueryView, Screen, Seg, Sheet, SkRows } from "~/components/tg/ui";
import { SettingRow } from "~/components/tg/parts/sys-shared";

type Ext = {
  key: string; name: string; version: string; description: string; author: string; requires: string[]; locked: boolean; blocks: string[]; settings: Field[];
  installed: boolean; enabled: boolean; installedVersion: string | null; update: boolean; values: Record<string, unknown>; updated_at: number | null;
};
type Data = {
  core: string; libs: { name: string; range: string }[]; migrations: { name: string; applied_at: string }[];
  log: { key: string; action: string; from_version: string | null; to_version: string | null; at: number; user: string | null }[]; extensions: Ext[];
};
const ACTION: Record<string, string> = { install: "Đã cài", update: "Đã cập nhật", enable: "Đã bật", disable: "Đã tắt", uninstall: "Đã gỡ", settings: "Đã đổi cài đặt" };
const SHORT: Record<string, string> = {
  blog: "Viết và đăng bài blog.",
  posters: "Poster dạng truyện tranh cuộn ngang.",
  crm: "Quản lý khách hàng và việc cần làm.",
  contact: "Form liên hệ trên trang web.",
  ai: "Trợ lý AI viết nháp và dịch.",
  api: "Cho phép công cụ khác kết nối vào web.",
  email: "Nhận thư và trả lời khách ngay tại đây.",
  embed: "Chèn video và bản đồ vào trang.",
  gallery: "Hiển thị ảnh dạng lưới, bấm để phóng to.",
};
const short = (e: Ext) => SHORT[e.key] ?? `${e.description.split(/[.;:]/)[0]}.`;

export default function ExtensionsScreen() {
  const { say } = useTg();
  const q = useAdmQuery<Data>("extensions");
  const act = useAdmAction("extensions", { refresh: ["extensions", "api:boot"] });
  const [sel, setSel] = useState<string | null>(null);
  const [hist, setHist] = useState(false);
  const pending = act.isPending ? (act.variables?.json as { key?: string } | undefined)?.key : undefined;
  const name = (k: string) => q.data?.extensions.find((e) => e.key === k)?.name ?? k;
  const run = (key: string, intent: string, ok: string, extra: Record<string, unknown> = {}, after?: () => void) =>
    act.mutate({ json: { intent, key, ...extra } }, { onSuccess: () => { say(ok); after?.(); } });
  const toggle = (e: Ext) => run(e.key, "toggle", e.enabled ? `Đã tắt ${e.name}` : `Đã bật ${e.name}`);
  const cur = q.data?.extensions.find((e) => e.key === sel);

  return (
    <Screen title="Tính năng" back right={q.data && (
      <button type="button" aria-label="Thay đổi gần đây" onClick={() => { haptic("tap"); setHist(true); }} className="grid size-11 place-items-center rounded-full text-[var(--link)] active:bg-fill"><History size={22} /></button>
    )}>
      <p className="-mt-1 mb-3 px-1 text-[13px] text-muted">Bật hoặc tắt từng tính năng của website.</p>
      <QueryView q={q} skeleton={<SkRows n={7} />}>
        {(d) => (
          <List>
            {d.extensions.map((e) => (
              <div key={e.key} className={`flex items-center transition-opacity ${pending === e.key ? "opacity-60" : ""}`}>
                <button type="button" onClick={() => { haptic("tap"); setSel(e.key); }} className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 py-2.5 pl-3.5 pr-1 text-left active:bg-fill">
                  <Puzzle size={20} className={`shrink-0 ${e.enabled ? "text-accent" : "text-muted"}`} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[15px] font-medium"><span className="min-w-0 break-words">{e.name}</span>
                      {e.update && <Badge tone="accent">Có bản mới</Badge>}{!e.installed && <Badge>Chưa cài</Badge>}</span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-muted">{short(e)}</span>
                  </span>
                </button>
                {e.installed ? (
                  <button type="button" role="switch" aria-checked={e.enabled} aria-label={`${e.enabled ? "Tắt" : "Bật"} ${e.name}`}
                    disabled={!!pending || e.update || (e.locked && e.enabled)} onClick={() => { haptic("tap"); toggle(e); }} className="grid h-[60px] w-16 shrink-0 place-items-center disabled:opacity-40">
                    <span className={`switch block ${e.enabled ? "on" : ""}`}><span /></span>
                  </button>
                ) : (
                  <ChevronRight size={17} className="mr-3.5 shrink-0 text-muted/70" />
                )}
              </div>
            ))}
          </List>
        )}
      </QueryView>
      {cur && <ExtSheet key={cur.key} e={cur} name={name} busy={act.isPending} onClose={() => setSel(null)} run={run} toggle={() => toggle(cur)} />}
      {q.data && <HistorySheet open={hist} d={q.data} name={name} onClose={() => setHist(false)} />}
    </Screen>
  );
}

const Info = ({ k, children }: { k: string; children: ReactNode }) => (
  <div className="flex min-h-11 items-start justify-between gap-4 px-3.5 py-2.5 text-[14px]"><span className="shrink-0 text-muted">{k}</span><span className="min-w-0 break-words text-right">{children}</span></div>
);

function ExtSheet({ e, name, busy, onClose, run, toggle }: {
  e: Ext; name: (k: string) => string; busy: boolean; onClose: () => void; toggle: () => void;
  run: (key: string, intent: string, ok: string, extra?: Record<string, unknown>, after?: () => void) => void;
}) {
  const [vals, setVals] = useState(e.values);
  const [tab, setTab] = useState<"info" | "cfg">("info");
  const hasCfg = e.installed && e.settings.length > 0;
  const saveCfg = () => run(e.key, "settings", "Đã lưu cài đặt", { settings: vals }, onClose);
  const uninstall = async () => {
    if (await confirmTg(`Gỡ ${e.name}? Dữ liệu cũ vẫn được giữ lại.`)) run(e.key, "uninstall", `Đã gỡ ${e.name}`, {}, onClose);
  };
  return (
    <Sheet open onClose={onClose} title={e.name} tall={hasCfg}
      footer={tab === "cfg" ? <Btn kind="primary" full loading={busy} onClick={saveCfg}>Lưu cài đặt</Btn> : undefined}>
      <div className="p-4">
        {hasCfg && <Seg value={tab} onChange={setTab} options={[{ value: "info", label: "Thông tin" }, { value: "cfg", label: "Cài đặt" }]} />}
        {tab === "info" ? (
          <div className="grid gap-3">
            <p className="text-[14px] leading-snug">{e.description}</p>
            <List className="!bg-fill">
              <Info k="Trạng thái">{!e.installed ? "Chưa cài" : e.enabled ? "Đang bật" : "Đang tắt"}</Info>
              <Info k="Phiên bản">{e.installed && e.installedVersion !== e.version ? `${e.installedVersion} → ${e.version}` : e.version}</Info>
              <Info k="Tác giả">{e.author}</Info>
              {e.requires.length > 0 && <Info k="Cần bật trước">{e.requires.map(name).join(", ")}</Info>}
              {e.blocks.length > 0 && <Info k="Gồm các phần">{e.blocks.join(", ")}</Info>}
              {e.updated_at && <Info k="Cập nhật">{fmtDateTime(e.updated_at)}</Info>}
            </List>
            {e.update && <Note tone="warn">Có bản mới. Hãy cập nhật trước khi bật.</Note>}
            {e.installed && (
              <List>
                <button type="button" role="switch" aria-checked={e.enabled} disabled={busy || e.update || (e.locked && e.enabled)} onClick={() => { haptic("tap"); toggle(); }}
                  className="flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2.5 text-left disabled:opacity-50">
                  <span className="flex-1 text-[15px] font-medium">{e.enabled ? "Đang bật" : "Đang tắt"}</span>
                  <span className={`switch ${e.enabled ? "on" : ""}`}><span /></span>
                </button>
              </List>
            )}
            {!e.installed && <Btn kind="primary" full icon={Download} loading={busy} onClick={() => run(e.key, "install", `Đã cài ${e.name}`)}>Cài đặt</Btn>}
            {e.update && <Btn kind="primary" full icon={RefreshCw} loading={busy} onClick={() => run(e.key, "update", `Đã cập nhật ${e.name}`)}>Cập nhật</Btn>}
            {e.installed && !e.locked && <Btn kind="danger" full icon={Trash2} disabled={busy} onClick={() => void uninstall()}>Gỡ tính năng</Btn>}
            {e.locked && <p className="text-[13px] text-muted">Tính năng chính, không tắt được.</p>}
          </div>
        ) : (
          <List>{e.settings.map((fd) => <SettingRow key={fd.key} f={fd} value={vals[fd.key]} onChange={(v) => setVals({ ...vals, [fd.key]: v })} />)}</List>
        )}
      </div>
    </Sheet>
  );
}

function HistorySheet({ open, d, name, onClose }: { open: boolean; d: Data; name: (k: string) => string; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Thay đổi gần đây">
      <div className="p-4">
        {d.log.length ? (
          <List>
            {d.log.map((g, i) => (
              <div key={i} className="px-3.5 py-2.5">
                <div className="text-[14px]"><b>{name(g.key)}</b> · {ACTION[g.action] ?? g.action}</div>
                <div className="text-[12px] text-muted">{fmtDateTime(g.at)} · {g.user ?? "Hệ thống"}</div>
              </div>
            ))}
          </List>
        ) : <p className="py-6 text-center text-[14px] text-muted">Chưa có thay đổi.</p>}
        <details className="mt-4 rounded-xl bg-fill px-3.5">
          <summary className="flex min-h-11 cursor-pointer items-center text-[14px] font-semibold">Nâng cao: thông tin hệ thống</summary>
          <div className="pb-3">
            <div className="flex justify-between gap-3 py-1.5 text-[13px]"><span>Lõi CMS</span><span className="font-mono">{d.core}</span></div>
            {d.libs.map((x) => <div key={x.name} className="flex justify-between gap-3 border-t border-line py-1.5 text-[13px]"><span className="min-w-0 truncate">{x.name}</span><span className="shrink-0 font-mono text-muted">{x.range}</span></div>)}
            <div className="mt-3 text-[13px] font-semibold">Các lần cập nhật dữ liệu</div>
            {d.migrations.map((m) => <div key={m.name} className="border-t border-line py-1.5"><div className="break-all font-mono text-[12px]">{m.name}</div><div className="text-[12px] text-muted">{m.applied_at?.slice(0, 16)}</div></div>)}
            {!d.migrations.length && <p className="text-[13px] text-muted">Chưa đọc được.</p>}
          </div>
        </details>
      </div>
    </Sheet>
  );
}
