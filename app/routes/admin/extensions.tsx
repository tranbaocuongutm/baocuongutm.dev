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
  if (!m) return data({ ok: false, error: "Mô-đun không tồn tại" }, { status: 404 });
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
        if (m.locked) return data({ ok: false, error: "Mô-đun lõi, không tắt được" }, { status: 400 });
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

export const meta = () => [{ title: "Mô-đun — CMS" }];

type Ext = Awaited<ReturnType<typeof loader>>["extensions"][number];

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
const ACTION_LABEL: Record<string, string> = { install: "Đã cài", update: "Đã cập nhật", enable: "Đã bật", disable: "Đã tắt", uninstall: "Đã gỡ", settings: "Đã đổi cài đặt" };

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
          <div className="flex items-center gap-x-2 flex-wrap">
            <span className="font-semibold break-words">{e.name}</span>
            {e.update && <span className="badge !text-warning">Có bản mới</span>}
            {!e.installed && <span className="badge">Chưa cài</span>}
          </div>
          <p className="text-sm text-muted mt-0.5">{SHORT[e.key] ?? e.description.split(/[.;:]/)[0] + "."}</p>
          {e.requires.length > 0 && <div className="text-xs text-muted mt-1">Cần bật trước: {e.requires.map((r) => EXT_MAP[r]?.name ?? r).join(", ")}</div>}
        </div>
        {e.installed && (
          <button type="button" role="switch" aria-checked={e.enabled} aria-label={`${e.enabled ? "Tắt" : "Bật"} ${e.name}`} title={e.enabled ? "Đang bật" : "Đang tắt"} disabled={busy || e.update} className="grid size-11 shrink-0 place-items-center" onClick={() => go("toggle")}>
            <span className={`switch block ${e.enabled ? "on" : ""}`}><span /></span>
          </button>
        )}
      </div>
      {f.data?.error && <p className="text-sm text-danger">{f.data.error}</p>}
      <div className="flex flex-wrap gap-2">
        {!e.installed && <button className="btn btn-primary btn-sm min-h-11" disabled={busy} onClick={() => go("install")}>Cài</button>}
        {e.update && <button className="btn btn-primary btn-sm min-h-11" disabled={busy} onClick={() => go("update")}>Cập nhật</button>}
        {e.installed && e.settings.length > 0 && <button className="btn btn-sm min-h-11" aria-expanded={showSettings} onClick={() => setShowSettings(!showSettings)}>Tuỳ chỉnh</button>}
        {e.installed && !e.locked && <button className="btn btn-sm btn-danger min-h-11 ml-auto" disabled={busy} onClick={() => confirm(`Gỡ ${e.name}? Dữ liệu cũ vẫn được giữ lại.`) && go("uninstall")}>Gỡ</button>}
      </div>
      {showSettings && (
        <div className="grid gap-3 sm:gap-4 pt-3 border-t border-line">
          {e.settings.map((fd) => <FieldRow key={fd.key} f={fd} value={vals[fd.key]} onChange={(v) => setVals({ ...vals, [fd.key]: v })} />)}
          <button className="btn btn-primary btn-sm justify-self-start" disabled={busy} onClick={() => go("settings", { settings: vals })}>Lưu</button>
        </div>
      )}
    </div>
  );
}

export default function Extensions() {
  const { extensions, core, libs, migrations, log } = useLoaderData<typeof loader>();
  return (
    <>
      <PageHead title="Mô-đun" />
      <p className="text-sm sm:text-base text-muted -mt-1 sm:-mt-3 mb-3 sm:mb-5">Bật hoặc tắt từng tính năng của trang web.</p>
      <div className="grid gap-3 sm:gap-4 md:grid-cols-2">{extensions.map((e) => <ExtCard key={e.key + e.installedVersion + e.enabled} e={e} />)}</div>
      <div className="card p-3.5 sm:p-5 mt-5 sm:mt-8">
        <h2 className="font-semibold mb-2">Thay đổi gần đây</h2>
        {log.map((l, i) => <div key={i} className="text-sm py-2 border-t first:border-t-0 border-line"><b>{EXT_MAP[l.key]?.name ?? l.key}</b> · {ACTION_LABEL[l.action] ?? l.action}<div className="text-xs text-muted">{fmtDate(l.at)} · {l.user ?? "hệ thống"}</div></div>)}
        {!log.length && <p className="text-sm text-muted">Chưa có thay đổi.</p>}
      </div>
      <details className="mt-3 sm:mt-4 rounded-xl border border-line px-3">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Nâng cao: thông tin hệ thống</summary>
      <div className="grid gap-3 sm:gap-4 lg:grid-cols-2 pb-3">
        <div className="card p-3.5 sm:p-5">
          <h2 className="font-semibold mb-3">Phiên bản các thành phần</h2>
          <div className="flex justify-between text-sm py-1"><span>Lõi CMS</span><span className="font-mono">{core}</span></div>
          {libs.map((l) => <div key={l.name} className="flex justify-between text-sm py-1 border-t border-line"><span>{l.name}</span><span className="font-mono text-muted">{l.range}</span></div>)}
        </div>
        <div className="card p-3.5 sm:p-5">
          <h2 className="font-semibold mb-3">Các lần cập nhật dữ liệu</h2>
          {migrations.map((m) => <div key={m.name} className="grid gap-0.5 text-sm py-1.5 border-t first:border-t-0 border-line"><span className="font-mono text-xs break-all">{m.name}</span><span className="text-muted text-xs">{m.applied_at?.slice(0, 16)}</span></div>)}
          {!migrations.length && <p className="text-sm text-muted">Chưa đọc được.</p>}
        </div>
      </div>
      </details>
    </>
  );
}
