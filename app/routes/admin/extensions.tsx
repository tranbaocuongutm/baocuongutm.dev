import { useFetcher, useLoaderData, data } from "react-router";
import { useState } from "react";
import type { Route } from "./+types/extensions";
import { requirePerm } from "~/lib/auth.server";
import { all, audit, db, json, now, one, run } from "~/lib/db.server";
import { CORE_VERSION, EXTENSIONS, EXT_MAP, cmpVersion } from "~/extensions/registry";
import { BLOCK_MAP, defaultData } from "~/blocks/defs";
import { FieldRow } from "~/components/admin/Fields";
import { PageHead, fmtDate } from "~/components/admin/ui";
import { Icon } from "~/components/admin/icons";
import pkg from "../../../package.json";

export async function loader({ context }: Route.LoaderArgs) {
  requirePerm(context, "modules.write");
  const d = db(context);
  const [rows, log, migrations] = await Promise.all([
    all<{ key: string; enabled: number; installed_version: string; settings: string; installed_at: number; updated_at: number }>(d, "SELECT * FROM extensions"),
    all<{ key: string; action: string; from_version: string | null; to_version: string | null; at: number; user: string | null }>(d, "SELECT l.*, u.name user FROM extension_log l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 20"),
    all<{ name: string; applied_at: string }>(d, "SELECT name, applied_at FROM d1_migrations ORDER BY id").catch(() => []),
  ]);
  const state = new Map(rows.map((r) => [r.key, r]));
  const deps = { ...pkg.dependencies, ...pkg.devDependencies } as Record<string, string>;
  return {
    core: CORE_VERSION,
    libs: ["react", "react-router", "@reduxjs/toolkit", "@tanstack/react-query", "roughjs", "zod", "marked", "tailwindcss", "vite", "wrangler", "@cloudflare/vite-plugin"].map((n) => ({ name: n, range: deps[n] ?? "—" })),
    migrations, log,
    extensions: EXTENSIONS.map((e) => {
      const s = state.get(e.key);
      return {
        key: e.key, name: e.name, version: e.version, description: e.description, author: e.author, requires: e.requires ?? [], locked: !!e.locked,
        blocks: (e.blocks ?? []).map((b) => BLOCK_MAP[b]?.name ?? b), settings: e.settings ?? [],
        installed: !!s, enabled: !!s?.enabled, installedVersion: s?.installed_version ?? null,
        update: s ? cmpVersion(s.installed_version, e.version) < 0 : false,
        values: { ...defaultData(e.settings ?? []), ...json<Record<string, unknown>>(s?.settings, {}) },
        updated_at: s?.updated_at ?? null,
      };
    }),
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "modules.write");
  const d = db(context);
  const body = (await request.json().catch(() => ({}))) as { intent?: string; key?: string; settings?: Record<string, unknown> };
  const m = EXT_MAP[String(body.key)];
  if (!m) return data({ ok: false, error: "Extension không tồn tại" }, { status: 404 });
  const cur = await one<{ enabled: number; installed_version: string }>(d, "SELECT enabled, installed_version FROM extensions WHERE key = ?", m.key);
  const enabledKeys = new Set((await all<{ key: string }>(d, "SELECT key FROM extensions WHERE enabled = 1")).map((r) => r.key));
  const log = (action: string, from: string | null, to: string | null) =>
    run(d, "INSERT INTO extension_log (key, action, from_version, to_version, user_id) VALUES (?,?,?,?,?)", m.key, action, from, to, u.id);
  const missing = (m.requires ?? []).filter((r) => !enabledKeys.has(r));
  const dependents = EXTENSIONS.filter((e) => e.requires?.includes(m.key) && enabledKeys.has(e.key)).map((e) => e.name);
  const usedBlocks = async () => {
    for (const b of m.blocks ?? []) {
      const n = await one<{ n: number }>(d, "SELECT COUNT(*) n FROM pages p LEFT JOIN page_versions v ON v.page_id = p.id AND v.version = p.published_version WHERE p.draft LIKE ? OR v.content LIKE ?", `%"type":"${b}"%`, `%"type":"${b}"%`);
      if (n?.n) return `${BLOCK_MAP[b]?.name ?? b} (${n.n} trang)`;
    }
    return null;
  };

  switch (body.intent) {
    case "install": {
      if (cur) return data({ ok: false, error: "Đã cài" }, { status: 400 });
      if (missing.length) return data({ ok: false, error: `Cần cài & bật trước: ${missing.map((k) => EXT_MAP[k]?.name ?? k).join(", ")}` }, { status: 400 });
      await run(d, "INSERT INTO extensions (key, enabled, installed_version, settings) VALUES (?, 1, ?, ?)", m.key, m.version, JSON.stringify(defaultData(m.settings ?? [])));
      await log("install", null, m.version);
      break;
    }
    case "update": {
      if (!cur || cmpVersion(cur.installed_version, m.version) >= 0) return data({ ok: false, error: "Không có bản cập nhật" }, { status: 400 });
      const sql = m.migrate?.(cur.installed_version) ?? [];
      await d.batch([...sql.map((q) => d.prepare(q)), d.prepare("UPDATE extensions SET installed_version = ?, updated_at = ? WHERE key = ?").bind(m.version, now(), m.key)]);
      await log("update", cur.installed_version, m.version);
      break;
    }
    case "toggle": {
      if (!cur) return data({ ok: false, error: "Chưa cài" }, { status: 400 });
      if (cur.enabled) {
        if (m.locked) return data({ ok: false, error: "Extension lõi, không tắt được" }, { status: 400 });
        if (dependents.length) return data({ ok: false, error: `Đang được dùng bởi: ${dependents.join(", ")}. Tắt chúng trước.` }, { status: 400 });
      } else {
        if (cmpVersion(cur.installed_version, m.version) < 0) return data({ ok: false, error: "Cập nhật lên phiên bản mới trước khi bật" }, { status: 400 });
        if (missing.length) return data({ ok: false, error: `Cần bật trước: ${missing.map((k) => EXT_MAP[k]?.name ?? k).join(", ")}` }, { status: 400 });
      }
      await run(d, "UPDATE extensions SET enabled = ?, updated_at = ? WHERE key = ?", cur.enabled ? 0 : 1, now(), m.key);
      await log(cur.enabled ? "disable" : "enable", cur.installed_version, cur.installed_version);
      break;
    }
    case "uninstall": {
      if (!cur || m.locked) return data({ ok: false, error: "Không gỡ được" }, { status: 400 });
      if (dependents.length) return data({ ok: false, error: `Đang được dùng bởi: ${dependents.join(", ")}` }, { status: 400 });
      const used = await usedBlocks();
      if (used) return data({ ok: false, error: `Khối ${used} còn trên trang. Xoá khối khỏi trang trước khi gỡ.` }, { status: 400 });
      await run(d, "DELETE FROM extensions WHERE key = ?", m.key);
      await log("uninstall", cur.installed_version, null);
      break;
    }
    case "settings": {
      if (!cur) return data({ ok: false, error: "Chưa cài" }, { status: 400 });
      const clean: Record<string, unknown> = {};
      for (const f of m.settings ?? []) {
        const v = body.settings?.[f.key];
        if (f.type === "number") { const n = Number(v); if (!Number.isFinite(n) || (f.min != null && n < f.min) || (f.max != null && n > f.max)) return data({ ok: false, error: `${f.label}: ngoài giới hạn ${f.min}–${f.max}` }, { status: 400 }); clean[f.key] = n; }
        else if (f.type === "select") { if (!f.options?.some((o) => o.value === v)) return data({ ok: false, error: `${f.label}: giá trị không hợp lệ` }, { status: 400 }); clean[f.key] = v; }
        else if (f.type === "toggle") clean[f.key] = !!v;
        else {
          const str = String(v ?? "").trim().slice(0, 500);
          if (/(Address|To)$/.test(f.key) && str && !/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(str)) return data({ ok: false, error: `${f.label}: không phải địa chỉ email` }, { status: 400 });
          clean[f.key] = str;
        }
      }
      await run(d, "UPDATE extensions SET settings = ?, updated_at = ? WHERE key = ?", JSON.stringify(clean), now(), m.key);
      await log("settings", cur.installed_version, cur.installed_version);
      break;
    }
    default: return data({ ok: false, error: "?" }, { status: 400 });
  }
  await audit(context, request, u.id, `extension.${body.intent}`, "extension", m.key);
  return { ok: true };
}

export const meta = () => [{ title: "Extensions — CMS" }];

type Ext = Awaited<ReturnType<typeof loader>>["extensions"][number];

function ExtCard({ e }: { e: Ext }) {
  const f = useFetcher<{ ok: boolean; error?: string }>();
  const [vals, setVals] = useState(e.values);
  const [showSettings, setShowSettings] = useState(false);
  const go = (intent: string, extra: object = {}) => f.submit({ intent, key: e.key, ...extra } as never, { method: "post", encType: "application/json" });
  const busy = f.state !== "idle";
  return (
    <div className="card p-3.5 sm:p-5 grid gap-3">
      <div className="flex items-start gap-3">
        <span className={`w-11 h-11 rounded-xl grid place-items-center ${e.enabled ? "bg-accent text-white" : "bg-fill text-muted"}`}><Icon name="ext" /></span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold">{e.name}</span>
            <span className="badge">v{e.installedVersion ?? e.version}</span>
            {e.update && <span className="badge !text-warning">có bản {e.version}</span>}
          </div>
          <p className="text-sm text-muted mt-0.5">{e.description}</p>
          <div className="text-xs text-muted mt-1">
            {e.blocks.length > 0 && <>Khối: {e.blocks.join(", ")} · </>}
            {e.requires.length > 0 && <>Cần: {e.requires.map((r) => EXT_MAP[r]?.name ?? r).join(", ")} · </>}
            {e.author}
          </div>
        </div>
        {e.installed && <button type="button" role="switch" aria-checked={e.enabled} aria-label="Bật/tắt" disabled={busy || e.update} className={`switch ${e.enabled ? "on" : ""}`} onClick={() => go("toggle")}><span /></button>}
      </div>
      {f.data?.error && <p className="text-sm text-danger">{f.data.error}</p>}
      <div className="flex flex-wrap gap-2">
        {!e.installed && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => go("install")}>Cài đặt</button>}
        {e.update && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => go("update")}>Cập nhật lên {e.version}</button>}
        {e.installed && e.settings.length > 0 && <button className="btn btn-sm" onClick={() => setShowSettings(!showSettings)}>Cài đặt</button>}
        {e.installed && !e.locked && <button className="btn btn-sm btn-danger ml-auto" disabled={busy} onClick={() => confirm(`Gỡ ${e.name}? Dữ liệu (bài, khách…) vẫn giữ trong D1.`) && go("uninstall")}>Gỡ</button>}
      </div>
      {showSettings && (
        <div className="grid gap-3 sm:gap-4 pt-3 border-t border-line">
          {e.settings.map((fd) => <FieldRow key={fd.key} f={fd} value={vals[fd.key]} onChange={(v) => setVals({ ...vals, [fd.key]: v })} />)}
          <button className="btn btn-primary btn-sm justify-self-start" disabled={busy} onClick={() => go("settings", { settings: vals })}>Lưu cài đặt</button>
        </div>
      )}
    </div>
  );
}

export default function Extensions() {
  const { extensions, core, libs, migrations, log } = useLoaderData<typeof loader>();
  return (
    <>
      <PageHead title="Extensions" />
      <p className="text-sm sm:text-base text-muted -mt-1 sm:-mt-3 mb-3 sm:mb-5">Bật/tắt tính năng và loại khối giao diện. Hệ thống kiểm tra phụ thuộc, phiên bản và khối đang dùng trước mọi thay đổi; mọi thao tác đều ghi nhật ký.</p>
      <div className="grid gap-3 sm:gap-4 md:grid-cols-2">{extensions.map((e) => <ExtCard key={e.key + e.installedVersion + e.enabled} e={e} />)}</div>
      <div className="grid gap-3 sm:gap-4 lg:grid-cols-3 mt-5 sm:mt-8">
        <div className="card p-3.5 sm:p-5">
          <h2 className="font-semibold mb-3">Phiên bản hệ thống</h2>
          <div className="flex justify-between text-sm py-1"><span>Lõi CMS</span><span className="font-mono">{core}</span></div>
          {libs.map((l) => <div key={l.name} className="flex justify-between text-sm py-1 border-t border-line"><span>{l.name}</span><span className="font-mono text-muted">{l.range}</span></div>)}
        </div>
        <div className="card p-3.5 sm:p-5">
          <h2 className="font-semibold mb-3">Migration D1 đã áp</h2>
          {migrations.map((m) => <div key={m.name} className="flex justify-between text-sm py-1 border-t first:border-t-0 border-line"><span className="font-mono">{m.name}</span><span className="text-muted">{m.applied_at?.slice(0, 16)}</span></div>)}
          {!migrations.length && <p className="text-sm text-muted">Không đọc được bảng migration.</p>}
        </div>
        <div className="card p-3.5 sm:p-5">
          <h2 className="font-semibold mb-3">Nhật ký extension</h2>
          {log.map((l, i) => <div key={i} className="text-sm py-1 border-t first:border-t-0 border-line"><b>{EXT_MAP[l.key]?.name ?? l.key}</b> · {l.action}{l.to_version && <> <Icon name="next" size={13} className="inline -mt-0.5" /> v{l.to_version}</>}<div className="text-xs text-muted">{fmtDate(l.at)} · {l.user ?? "hệ thống"}</div></div>)}
          {!log.length && <p className="text-sm text-muted">Chưa có thay đổi.</p>}
        </div>
      </div>
    </>
  );
}
