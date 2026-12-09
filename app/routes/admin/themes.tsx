import { Form, useLoaderData, data } from "react-router";
import { useState } from "react";
import { z } from "zod";
import type { Route } from "./+types/themes";
import { requirePerm } from "~/lib/auth.server";
import { audit, db, now, run, uid, json } from "~/lib/db.server";
import { listThemes, DEFAULT_THEME, type ThemeTokens } from "~/lib/site.server";
import { PageHead, useActionToast } from "~/components/admin/ui";
import { Illustration, RoughProvider } from "~/components/rough/rough";
import { Select } from "~/components/ui";

const color = z.string().regex(/^#[0-9a-fA-F]{3,8}$/);
const palette = z.object({ bg: color, ink: color, muted: color, paper: color, accent: color, accent2: color });
const TokensSchema = z.object({
  light: palette, dark: palette, font: z.string().regex(/^[\w ]{2,40}$/), radius: z.number().min(0).max(40),
  rough: z.object({ roughness: z.number().min(0).max(5), bowing: z.number().min(0).max(10), strokeWidth: z.number().min(0.5).max(6), fillStyle: z.enum(["hachure", "solid", "zigzag", "cross-hatch", "dots", "dashed", "zigzag-line"]) }),
});

export async function loader({ context }: Route.LoaderArgs) {
  requirePerm(context, "themes.write");
  return { themes: (await listThemes(context)).map((t) => ({ ...t, tokens: json<ThemeTokens>(t.tokens, DEFAULT_THEME) })) };
}

export async function action({ request, context }: Route.ActionArgs) {
  const u = requirePerm(context, "themes.write");
  const f = await request.formData();
  const intent = String(f.get("intent"));
  const d = db(context);
  const id = String(f.get("id") ?? "");
  if (intent === "activate") {
    await d.batch([d.prepare("UPDATE themes SET is_active = 0"), d.prepare("UPDATE themes SET is_active = 1 WHERE id = ?").bind(id)]);
  } else if (intent === "save" || intent === "duplicate") {
    let tokens: unknown;
    try { tokens = JSON.parse(String(f.get("tokens"))); } catch { return data({ error: "JSON không hợp lệ" }, { status: 400 }); }
    const p = TokensSchema.safeParse(tokens);
    if (!p.success) return data({ error: `Sai: ${p.error.issues[0]?.path.join(".")}` }, { status: 400 });
    const name = String(f.get("name") ?? "Theme").slice(0, 60);
    if (intent === "save") await run(d, "UPDATE themes SET name = ?, tokens = ?, updated_at = ? WHERE id = ?", name, JSON.stringify(p.data), now(), id);
    else await run(d, "INSERT INTO themes (id, name, tokens) VALUES (?,?,?)", uid("th_"), `${name} (bản sao)`, JSON.stringify(p.data));
  } else if (intent === "delete") {
    await run(d, "DELETE FROM themes WHERE id = ? AND is_active = 0", id);
  }
  await audit(context, request, u.id, `theme.${intent}`, "theme", id);
  return { ok: true };
}

export const meta = () => [{ title: "Giao diện — CMS" }];

const FONTS = ["Inter", "Baloo 2", "system-ui"];
const FILLS = ["hachure", "solid", "zigzag", "cross-hatch", "dots", "dashed", "zigzag-line"] as const;
const FILL_LABEL: Record<string, string> = { hachure: "Gạch chéo", solid: "Tô đặc", zigzag: "Zíc zắc", "cross-hatch": "Gạch chéo đan", dots: "Chấm", dashed: "Nét đứt", "zigzag-line": "Đường zíc zắc" };
const COLOR_LABEL: Record<string, string> = { bg: "Nền", ink: "Chữ", muted: "Chữ phụ", paper: "Thẻ", accent: "Màu nhấn", accent2: "Màu phụ" };

function Preview({ t, mode }: { t: ThemeTokens; mode: "light" | "dark" }) {
  const c = t[mode];
  const style = {
    ...Object.fromEntries(Object.entries(c).map(([k, v]) => [`--${k}`, v])),
    "--line": `color-mix(in srgb, ${c.ink} 10%, transparent)`, "--fill": `color-mix(in srgb, ${c.ink} 6%, transparent)`,
    "--radius": `${t.radius}px`, "--font": `"${t.font}"`,
  } as React.CSSProperties;
  return (
    <RoughProvider value={t.rough}>
      <div style={style} className="rounded-2xl border border-line bg-bg p-3 sm:p-4 font-sans text-ink">
        <div className="flex items-center justify-between text-xs text-muted"><span>{mode === "light" ? "Sáng" : "Tối"}</span><span className="flex gap-1"><i className="size-2 rounded-full bg-accent" /><i className="size-2 rounded-full bg-accent2" /></span></div>
        <div className="mt-3 grid grid-cols-[1fr_120px] items-center gap-3">
          <div className="border border-line bg-paper p-3 sm:p-4" style={{ borderRadius: t.radius }}>
            <div className="text-lg font-semibold tracking-tight">Xin chào</div>
            <p className="text-sm text-muted">Chữ phụ trên thẻ</p>
            <div className="mt-3 flex gap-2">
              <span className="rounded-full bg-accent px-3 py-1 text-xs font-medium text-white">Nút chính</span>
              <span className="rounded-full bg-fill px-3 py-1 text-xs font-medium">Phụ</span>
            </div>
          </div>
          <Illustration preset="rocket" className="w-full" />
        </div>
      </div>
    </RoughProvider>
  );
}

function ThemeCard({ t }: { t: { id: string; name: string; is_active: number; tokens: ThemeTokens } }) {
  const [tk, setTk] = useState<ThemeTokens>(t.tokens);
  const parsed = TokensSchema.safeParse(tk).success;
  const setColor = (mode: "light" | "dark", k: string, v: string) => setTk({ ...tk, [mode]: { ...tk[mode], [k]: v } });
  const setRough = (k: string, v: number | string) => setTk({ ...tk, rough: { ...tk.rough, [k]: v } });
  return (
    <Form method="post" className="card grid gap-4 sm:gap-6 p-3.5 sm:p-5 lg:grid-cols-[1fr_1fr]">
      <input type="hidden" name="id" value={t.id} />
      <input type="hidden" name="tokens" value={JSON.stringify(tk)} />
      <div className="grid content-start gap-3.5 sm:gap-5">
        <div className="flex items-center gap-2">
          <input className="input !font-semibold" name="name" defaultValue={t.name} aria-label="Tên giao diện" placeholder="Ví dụ: Giao diện mùa hè" />
          {t.is_active ? <span className="badge shrink-0 !text-success">Đang dùng</span> : null}
        </div>
        {(["light", "dark"] as const).map((m) => (
          <div key={m}>
            <div className="mb-2 text-[13px] font-semibold">{m === "light" ? "Màu chế độ sáng" : "Màu chế độ tối"}</div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {Object.entries(tk[m]).map(([k, v]) => (
                <label key={k} className="grid justify-items-center gap-1 text-[11px] text-muted">
                  <input type="color" value={v.length === 7 ? v : "#000000"} onChange={(e) => setColor(m, k, e.target.value)} className="size-11 cursor-pointer rounded-xl border border-line bg-transparent" />
                  {COLOR_LABEL[k] ?? k}
                </label>
              ))}
            </div>
          </div>
        ))}
        <div className="grid gap-3 sm:gap-4 sm:grid-cols-2">
          <label className="field">Phông chữ
            <Select label="Phông chữ" value={tk.font} onChange={(v) => setTk({ ...tk, font: v })} options={FONTS} />
          </label>
          <label className="field">Bo góc: {tk.radius}px
            <input type="range" min={0} max={32} value={tk.radius} onChange={(e) => setTk({ ...tk, radius: Number(e.target.value) })} className="accent-accent" />
          </label>
        </div>
        <details className="rounded-xl bg-fill/60 px-3 sm:px-4">
          <summary className="flex min-h-11 cursor-pointer items-center text-[13px] font-semibold">Nâng cao: nét vẽ tay của hình minh hoạ</summary>
          <div className="grid gap-3 pb-3 sm:gap-4 sm:grid-cols-2">
            <label className="field">Độ run tay: {tk.rough.roughness}<input type="range" min={0} max={4} step={0.1} value={tk.rough.roughness} onChange={(e) => setRough("roughness", Number(e.target.value))} className="accent-accent" /></label>
            <label className="field">Độ cong: {tk.rough.bowing}<input type="range" min={0} max={6} step={0.1} value={tk.rough.bowing} onChange={(e) => setRough("bowing", Number(e.target.value))} className="accent-accent" /></label>
            <label className="field">Độ dày nét: {tk.rough.strokeWidth}<input type="range" min={0.5} max={5} step={0.1} value={tk.rough.strokeWidth} onChange={(e) => setRough("strokeWidth", Number(e.target.value))} className="accent-accent" /></label>
            <label className="field">Kiểu tô
              <Select label="Kiểu tô" value={tk.rough.fillStyle} onChange={(v) => setRough("fillStyle", v)} options={FILLS.map((v) => ({ value: v, label: FILL_LABEL[v] ?? v }))} />
            </label>
          </div>
        </details>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary btn-sm min-h-11" name="intent" value="save" disabled={!parsed}>Lưu</button>
          {!t.is_active && <button className="btn btn-sm min-h-11" name="intent" value="activate">Dùng giao diện này</button>}
          <button className="btn btn-sm min-h-11" name="intent" value="duplicate" disabled={!parsed}>Tạo bản sao</button>
          {!t.is_active && <button className="btn btn-sm btn-danger min-h-11 ml-auto" name="intent" value="delete" onClick={(e) => { if (!confirm("Xoá giao diện này?")) e.preventDefault(); }}>Xoá</button>}
        </div>
      </div>
      <div className="grid content-start gap-3"><Preview t={tk} mode="light" /><Preview t={tk} mode="dark" /></div>
    </Form>
  );
}

export default function Themes() {
  const { themes } = useLoaderData<typeof loader>();
  useActionToast();
  return (
    <>
      <PageHead title="Giao diện" />
      <p className="-mt-3 mb-3.5 sm:mb-5 text-muted">Chọn màu, chữ và bo góc cho trang web.</p>
      <div className="grid gap-3.5 sm:gap-5">{themes.map((t) => <ThemeCard key={t.id + t.is_active} t={t} />)}</div>
    </>
  );
}
