import { Form, useLoaderData, data } from "react-router";
import { useState } from "react";
import { z } from "zod";
import type { Route } from "./+types/themes";
import { requirePerm } from "~/lib/auth.server";
import { audit, db, now, run, uid, json } from "~/lib/db.server";
import { listThemes, DEFAULT_THEME, type ThemeTokens } from "~/lib/site.server";
import { PageHead, useActionToast } from "~/components/admin/ui";
import { RoughBox, RoughProvider, RoughMark } from "~/components/rough/rough";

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

function Preview({ t, mode }: { t: ThemeTokens; mode: "light" | "dark" }) {
  const c = t[mode];
  const style = Object.fromEntries(Object.entries(c).map(([k, v]) => [`--${k}`, v])) as React.CSSProperties;
  return (
    <RoughProvider value={t.rough}>
      <div style={{ ...style, background: c.bg, color: c.ink, borderRadius: t.radius, ["--radius" as string]: `${t.radius}px` }} className="p-4 border-2" >
        <RoughBox seed="pv" className="p-4" fill={c.paper} opts={{ fillStyle: "solid", stroke: c.ink }} stroke={c.ink}>
          <div className="font-extrabold text-lg"><RoughMark color={c.accent}>Xin chào</RoughMark></div>
          <p style={{ color: c.muted }} className="text-sm font-semibold">Chữ phụ · {mode}</p>
          <div className="flex gap-2 mt-2">
            <span className="px-3 py-0.5 rounded-full text-white text-sm font-bold" style={{ background: c.accent }}>Nút chính</span>
            <span className="px-3 py-0.5 rounded-full text-white text-sm font-bold" style={{ background: c.accent2 }}>Phụ</span>
          </div>
        </RoughBox>
      </div>
    </RoughProvider>
  );
}

function ThemeCard({ t }: { t: { id: string; name: string; is_active: number; tokens: ThemeTokens } }) {
  const [raw, setRaw] = useState(JSON.stringify(t.tokens, null, 2));
  let parsed: ThemeTokens | null = null;
  try { const p = TokensSchema.safeParse(JSON.parse(raw)); parsed = p.success ? (p.data as ThemeTokens) : null; } catch { /* sai JSON */ }
  const setColor = (mode: "light" | "dark", k: string, v: string) => {
    if (!parsed) return;
    setRaw(JSON.stringify({ ...parsed, [mode]: { ...parsed[mode], [k]: v } }, null, 2));
  };
  return (
    <Form method="post" className="card p-4 grid gap-4 lg:grid-cols-[1fr_1fr]">
      <input type="hidden" name="id" value={t.id} />
      <div className="grid gap-3 content-start">
        <div className="flex gap-2 items-center">
          <input className="input !font-extrabold" name="name" defaultValue={t.name} />
          {t.is_active ? <span className="badge text-emerald-600 shrink-0">đang dùng</span> : null}
        </div>
        {parsed && (["light", "dark"] as const).map((m) => (
          <div key={m} className="flex flex-wrap gap-2 items-center text-xs font-bold">
            <span className="w-10">{m}</span>
            {Object.entries(parsed![m]).map(([k, v]) => (
              <label key={k} className="grid justify-items-center gap-0.5" title={k}>
                <input type="color" value={v.length === 7 ? v : "#000000"} onChange={(e) => setColor(m, k, e.target.value)} className="w-8 h-8 rounded-lg border-2 border-ink cursor-pointer" />{k}
              </label>
            ))}
          </div>
        ))}
        <details><summary className="font-bold text-sm cursor-pointer">JSON (font, bo góc, thông số rough.js)</summary>
          <textarea className="input font-mono text-xs !min-h-64 mt-2" value={raw} onChange={(e) => setRaw(e.target.value)} spellCheck={false} />
        </details>
        {!parsed && <p className="text-red-600 font-bold text-sm">Token không hợp lệ</p>}
        <input type="hidden" name="tokens" value={raw} />
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary btn-sm" name="intent" value="save" disabled={!parsed}>Lưu</button>
          {!t.is_active && <button className="btn btn-sm" name="intent" value="activate">Dùng theme này</button>}
          <button className="btn btn-sm" name="intent" value="duplicate" disabled={!parsed}>Nhân bản</button>
          {!t.is_active && <button className="btn btn-sm btn-danger ml-auto" name="intent" value="delete" onClick={(e) => { if (!confirm("Xoá theme?")) e.preventDefault(); }}>Xoá</button>}
        </div>
      </div>
      {parsed && <div className="grid gap-3 content-start"><Preview t={parsed} mode="light" /><Preview t={parsed} mode="dark" /></div>}
    </Form>
  );
}

export default function Themes() {
  const { themes } = useLoaderData<typeof loader>();
  useActionToast();
  return (
    <>
      <PageHead title="Giao diện" />
      <p className="text-muted font-semibold mb-5 -mt-3">Màu, phông, bo góc và độ “run tay” của nét vẽ rough.js áp cho cả trang công khai lẫn quản trị. Theme được chèn phía máy chủ nên không nháy màu.</p>
      <div className="grid gap-5">{themes.map((t) => <ThemeCard key={t.id + t.is_active} t={t} />)}</div>
    </>
  );
}
