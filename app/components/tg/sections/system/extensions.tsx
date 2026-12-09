// Mô-đun & tiện ích ← app/routes/admin/extensions.tsx
import { useCallback, useState } from "react";
import { ChevronRight, Download, Info, Puzzle, RefreshCw, Settings2, Trash2 } from "lucide-react";
import type { Field } from "~/blocks/defs";
import { fmtDateTime } from "~/lib/time";
import { ErrorState, Head, Primary, Sheet, SkRows, confirmTg, haptic, useApp, useLoad, useMainButton } from "../../kit";
import { Css, FieldRow, Switch, useRun } from "./shared";

type Ext = {
  key: string; name: string; version: string; description: string; author: string; requires: string[]; locked: boolean; blocks: string[]; settings: Field[];
  installed: boolean; enabled: boolean; installedVersion: string | null; update: boolean; values: Record<string, unknown>; updated_at: number | null;
};
type Data = {
  core: string; libs: { name: string; range: string }[]; migrations: { name: string; applied_at: string }[];
  log: { key: string; action: string; from_version: string | null; to_version: string | null; at: number; user: string | null }[]; extensions: Ext[];
};
const ACTION: Record<string, string> = { install: "Cài đặt", update: "Cập nhật", enable: "Bật", disable: "Tắt", uninstall: "Gỡ", settings: "Đổi cài đặt" };

export function ExtensionsSection({ close }: { close: () => void }) {
  const { adm } = useApp();
  const { busy, run } = useRun();
  const [sel, setSel] = useState<string | null>(null);
  const [sys, setSys] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const fn = useCallback(async () => (await adm<Data>("extensions")).data, [adm]);
  const l = useLoad(fn);
  const act = async (key: string, intent: string, ok: string, extra: Record<string, unknown> = {}) => {
    setPending(key);
    const r = await run(() => adm("extensions", { json: { intent, key, ...extra } }), ok);
    setPending(null);
    if (r) l.reload();
    return !!r;
  };
  const name = (k: string) => l.data?.extensions.find((e) => e.key === k)?.name ?? k;
  const cur = l.data?.extensions.find((e) => e.key === sel);
  return (
    <>
      <Css />
      <Head title="Mô-đun & tiện ích" back={close} right={<button className="icon" aria-label="Thông tin hệ thống" onClick={() => setSys(true)}><Info size={18} /></button>} />
      <p className="hint small pad0">Bật/tắt tính năng và loại khối giao diện. Hệ thống kiểm tra phụ thuộc, phiên bản và khối đang dùng trước mọi thay đổi.</p>
      {l.loading && !l.data ? <SkRows n={6} /> : l.error && !l.data ? <ErrorState text={l.error} retry={l.reload} /> : l.data && (
        <div className="list">
          {l.data.extensions.map((e) => (
            <div key={e.key} className="row" style={{ minHeight: 68, opacity: pending === e.key ? 0.6 : 1 }}>
              <button className="grow" style={{ minHeight: 44, justifyContent: "center" }} onClick={() => { haptic("tap"); setSel(e.key); }}>
                <b style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>{e.name}<em className="px-tag">v{e.installedVersion ?? e.version}</em>{e.update && <em className="px-tag warn">có bản {e.version}</em>}{!e.installed && <em className="px-tag">Chưa cài</em>}</b>
                <small className="hint" style={{ display: "block", whiteSpace: "normal" }}>{e.description}</small>
              </button>
              {e.installed
                ? <Switch on={e.enabled} label={`Bật/tắt ${e.name}`} disabled={!!pending || e.update || (e.locked && e.enabled)} onChange={() => void act(e.key, "toggle", e.enabled ? `Đã tắt ${e.name}` : `Đã bật ${e.name}`)} />
                : <ChevronRight size={18} className="hint" />}
            </div>
          ))}
        </div>
      )}
      {cur && <ExtSheet e={cur} name={name} busy={busy} close={() => setSel(null)}
        act={async (intent, ok, extra) => { const done = await act(cur.key, intent, ok, extra); if (done && (intent === "uninstall" || intent === "settings")) setSel(null); }} />}
      {sys && l.data && (
        <Sheet close={() => setSys(false)}>
          <h3>Thông tin hệ thống</h3>
          <h2 style={{ margin: "6px 0 0" }}>Phiên bản</h2>
          <div className="list">
            <div className="row"><span className="grow">Lõi CMS</span><span className="px-mono">{l.data.core}</span></div>
            {l.data.libs.map((x) => <div key={x.name} className="row" style={{ minHeight: 44 }}><span className="grow">{x.name}</span><span className="px-mono hint">{x.range}</span></div>)}
          </div>
          <h2 style={{ margin: "6px 0 0" }}>Migration D1 đã áp</h2>
          <div className="list">
            {l.data.migrations.map((m) => <div key={m.name} className="row block" style={{ minHeight: 44, gap: 0 }}><span className="px-mono">{m.name}</span><small className="hint">{m.applied_at?.slice(0, 16)}</small></div>)}
            {!l.data.migrations.length && <p className="hint pad">Không đọc được bảng migration.</p>}
          </div>
          <h2 style={{ margin: "6px 0 0" }}>Nhật ký tiện ích</h2>
          <div className="list">
            {l.data.log.map((g, i) => (
              <div key={i} className="row block" style={{ gap: 2 }}>
                <span><b>{name(g.key)}</b> · {ACTION[g.action] ?? g.action}{g.to_version ? ` → v${g.to_version}` : ""}</span>
                <small className="hint">{fmtDateTime(g.at)} · {g.user ?? "hệ thống"}</small>
              </div>
            ))}
            {!l.data.log.length && <p className="hint pad">Chưa có thay đổi.</p>}
          </div>
        </Sheet>
      )}
    </>
  );
}

function ExtSheet({ e, name, busy, close, act }: { e: Ext; name: (k: string) => string; busy: boolean; close: () => void; act: (intent: string, ok: string, extra?: Record<string, unknown>) => Promise<void> }) {
  const [vals, setVals] = useState(e.values);
  const [tab, setTab] = useState<"info" | "cfg">("info");
  const hasCfg = e.installed && e.settings.length > 0;
  const native = useMainButton({ text: "Lưu cài đặt", loading: busy, onClick: () => void act("settings", "Đã lưu cài đặt", { settings: vals }), visible: tab === "cfg" });
  const uninstall = async () => {
    if (await confirmTg(`Gỡ ${e.name}? Dữ liệu (bài, khách…) vẫn giữ trong cơ sở dữ liệu.`)) void act("uninstall", `Đã gỡ ${e.name}`);
  };
  return (
    <Sheet close={close}>
      <div className="inrow nowrap"><Puzzle size={22} className="accent" /><h3 style={{ margin: 0 }}>{e.name}</h3><em className="px-tag">v{e.installedVersion ?? e.version}</em></div>
      {hasCfg && <div className="seg" style={{ marginBottom: 0 }}><button className={tab === "info" ? "on" : ""} onClick={() => setTab("info")}>Thông tin</button><button className={tab === "cfg" ? "on" : ""} onClick={() => setTab("cfg")}><Settings2 size={15} /> Cài đặt</button></div>}
      {tab === "info" ? (
        <>
          <p style={{ margin: 0 }}>{e.description}</p>
          <div className="list">
            <div className="row"><span className="grow hint">Trạng thái</span><span>{!e.installed ? "Chưa cài" : e.enabled ? "Đang bật" : "Đang tắt"}</span></div>
            <div className="row"><span className="grow hint">Tác giả</span><span>{e.author}</span></div>
            {e.requires.length > 0 && <div className="row"><span className="grow hint">Cần có</span><span style={{ textAlign: "right" }}>{e.requires.map(name).join(", ")}</span></div>}
            {e.blocks.length > 0 && <div className="row"><span className="grow hint">Khối</span><span style={{ textAlign: "right" }}>{e.blocks.join(", ")}</span></div>}
            {e.updated_at && <div className="row"><span className="grow hint">Cập nhật</span><span>{fmtDateTime(e.updated_at)}</span></div>}
          </div>
          {e.update && <div className="note">Có bản mới {e.version} (đang cài {e.installedVersion}). Cập nhật trước khi bật.</div>}
          {!e.installed && <button className="btn px-btn" disabled={busy} onClick={() => void act("install", `Đã cài ${e.name}`)}><Download size={16} /> Cài đặt</button>}
          {e.update && <button className="btn px-btn" disabled={busy} onClick={() => void act("update", `Đã cập nhật ${e.name}`)}><RefreshCw size={16} /> Cập nhật lên {e.version}</button>}
          {e.installed && !e.locked && <button className="ghost danger px-btn" disabled={busy} onClick={() => void uninstall()}><Trash2 size={16} /> Gỡ tiện ích</button>}
          {e.locked && <p className="hint small" style={{ margin: 0 }}>Tiện ích lõi, không tắt hoặc gỡ được.</p>}
        </>
      ) : (
        <>
          {e.settings.map((fd) => <FieldRow key={fd.key} f={fd} value={vals[fd.key]} onChange={(v) => setVals({ ...vals, [fd.key]: v })} />)}
          <Primary native={native} text="Lưu cài đặt" loading={busy} onClick={() => void act("settings", "Đã lưu cài đặt", { settings: vals })} />
        </>
      )}
    </Sheet>
  );
}
