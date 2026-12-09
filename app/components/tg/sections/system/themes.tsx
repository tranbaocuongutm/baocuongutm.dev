// Giao diện ← app/routes/admin/themes.tsx
import { useCallback, useState } from "react";
import { Check, ChevronRight, Copy, Palette, Trash2 } from "lucide-react";
import { ErrorState, Head, Primary, SkRows, confirmTg, haptic, useApp, useLoad, useMainButton } from "../../kit";
import { Css, Lbl, Pick, useRun } from "./shared";

type Pal = Record<"bg" | "ink" | "muted" | "paper" | "accent" | "accent2", string>;
type Tokens = { light: Pal; dark: Pal; font: string; radius: number; rough: { roughness: number; bowing: number; strokeWidth: number; fillStyle: string } };
type Theme = { id: string; name: string; is_active: number; tokens: Tokens };
const LABEL: Record<string, string> = { bg: "Nền", ink: "Chữ", muted: "Chữ phụ", paper: "Thẻ", accent: "Màu nhấn", accent2: "Màu phụ" };
const FONTS = ["Inter", "Baloo 2", "system-ui"].map((v) => ({ value: v, label: v }));
const FILLS = [["hachure", "Gạch chéo"], ["solid", "Đặc"], ["zigzag", "Zích zắc"], ["cross-hatch", "Gạch chéo đôi"], ["dots", "Chấm"], ["dashed", "Nét đứt"], ["zigzag-line", "Đường zích zắc"]].map(([value, label]) => ({ value, label }));
const HEX = /^#[0-9a-fA-F]{3,8}$/;

function Dots({ t }: { t: Tokens }) {
  return <span className="px-dots" aria-hidden>{[t.light.bg, t.light.paper, t.light.accent, t.light.accent2, t.dark.bg].map((c, i) => <i key={i} style={{ background: c }} />)}</span>;
}

export function ThemesSection({ close }: { close: () => void }) {
  const { adm } = useApp();
  const [id, setId] = useState<string | null>(null);
  const fn = useCallback(async () => (await adm<{ themes: Theme[] }>("themes")).data, [adm]);
  const l = useLoad(fn);
  const cur = l.data?.themes.find((t) => t.id === id);
  if (cur) return <Editor key={cur.id} t={cur} back={() => setId(null)} reload={l.reload} />;
  return (
    <>
      <Css />
      <Head title="Giao diện" back={close} />
      <p className="hint small pad0">Màu sắc và kiểu chữ của website. Chạm vào một mẫu để chỉnh.</p>
      {l.loading && !l.data ? <SkRows n={3} /> : l.error && !l.data ? <ErrorState text={l.error} retry={l.reload} /> : l.data && (
        <div className="list">
          {l.data.themes.map((t) => (
            <button key={t.id} className="row" style={{ minHeight: 64 }} onClick={() => { haptic("tap"); setId(t.id); }}>
              <span className="grow"><b>{t.name}</b><Dots t={t.tokens} /></span>
              {t.is_active ? <em className="px-tag ok"><Check size={11} /> Đang dùng</em> : null}
              <ChevronRight size={18} className="hint" />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function Preview({ t, mode }: { t: Tokens; mode: "light" | "dark" }) {
  const c = t[mode];
  return (
    <div className="px-prev" style={{ background: c.bg, color: c.ink, fontFamily: `"${t.font}", system-ui, sans-serif` }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: c.muted }}><span>{mode === "light" ? "Sáng" : "Tối"}</span><span className="px-dots"><i style={{ background: c.accent }} /><i style={{ background: c.accent2 }} /></span></div>
      <div style={{ background: c.paper, borderRadius: t.radius, padding: 12, marginTop: 8, border: `1px solid ${c.muted}33` }}>
        <div style={{ fontSize: 18, fontWeight: 700 }}>Xin chào</div>
        <div style={{ fontSize: 13, color: c.muted }}>Chữ phụ trên thẻ</div>
        <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
          <span style={{ background: c.accent, color: "#fff", borderRadius: 999, padding: "4px 12px", fontSize: 12, fontWeight: 600 }}>Nút chính</span>
          <span style={{ background: `${c.ink}12`, borderRadius: 999, padding: "4px 12px", fontSize: 12 }}>Phụ</span>
        </div>
      </div>
    </div>
  );
}

function Slider({ label, v, min, max, step, set }: { label: string; v: number; min: number; max: number; step: number; set: (n: number) => void }) {
  return <Lbl label={`${label}: ${v}`}><div className="px-range"><input type="range" min={min} max={max} step={step} value={v} onChange={(e) => set(Number(e.target.value))} aria-label={label} style={{ accentColor: "var(--acc)" }} /></div></Lbl>;
}

function Editor({ t, back, reload }: { t: Theme; back: () => void; reload: () => void }) {
  const { adm } = useApp();
  const { busy, run } = useRun();
  const [tk, setTk] = useState<Tokens>(t.tokens);
  const [name, setName] = useState(t.name);
  const [mode, setMode] = useState<"light" | "dark">("light");
  const dirty = JSON.stringify(tk) !== JSON.stringify(t.tokens) || name.trim() !== t.name;
  const valid = !!name.trim() && (["light", "dark"] as const).every((m) => Object.values(tk[m]).every((v) => HEX.test(v)));
  const form = (intent: string) => ({ intent, id: t.id, name: name.trim() || t.name, tokens: JSON.stringify(tk) });
  const save = async () => { if (dirty && valid && !busy && await run(() => adm("themes", { form: form("save") }), "Đã lưu chủ đề")) reload(); };
  const native = useMainButton({ text: "Lưu chủ đề", enabled: dirty && valid, loading: busy, onClick: () => void save(), visible: dirty });
  const activate = async () => {
    if (dirty && !(await confirmTg("Thay đổi chưa lưu sẽ không được dùng. Tiếp tục?"))) return;
    if (await run(() => adm("themes", { form: { intent: "activate", id: t.id } }), "Đã áp dụng cho website")) reload();
  };
  const dup = async () => { if (valid && await run(() => adm("themes", { form: form("duplicate") }), "Đã tạo bản sao")) { reload(); back(); } };
  const del = async () => {
    if (!(await confirmTg(`Xoá chủ đề “${t.name}”? Không thể hoàn tác.`))) return;
    if (await run(() => adm("themes", { form: { intent: "delete", id: t.id } }), "Đã xoá chủ đề")) { reload(); back(); }
  };
  const setColor = (k: string, v: string) => setTk({ ...tk, [mode]: { ...tk[mode], [k]: v } });
  const setRough = (k: string, v: number | string) => setTk({ ...tk, rough: { ...tk.rough, [k]: v } });
  return (
    <>
      <Css />
      <Head title="Chỉnh chủ đề" back={() => { if (!dirty) back(); else void confirmTg("Thoát và bỏ các thay đổi chưa lưu?").then((ok) => ok && back()); }} />
      <div className="card">
        <Lbl label="Tên chủ đề"><input value={name} onChange={(e) => setName(e.target.value)} /></Lbl>
        {t.is_active ? <em className="px-tag ok" style={{ alignSelf: "flex-start" }}><Check size={11} /> Đang dùng cho website</em> : null}
      </div>
      <h2>Xem trước</h2>
      <div className="seg"><button className={mode === "light" ? "on" : ""} onClick={() => setMode("light")}>Sáng</button><button className={mode === "dark" ? "on" : ""} onClick={() => setMode("dark")}>Tối</button></div>
      <Preview t={tk} mode={mode} />
      <h2>Màu chế độ {mode === "light" ? "sáng" : "tối"}</h2>
      <div className="card">
        <div className="px-colors">
          {Object.entries(tk[mode]).map(([k, v]) => (
            <label key={k} className="px-color"><input type="color" value={/^#[0-9a-fA-F]{6}$/.test(v) ? v : "#000000"} onChange={(e) => setColor(k, e.target.value)} aria-label={LABEL[k] ?? k} />{LABEL[k] ?? k}</label>
          ))}
        </div>
      </div>
      <h2>Kiểu chữ & góc</h2>
      <div className="card">
        <Lbl label="Phông chữ"><Pick title="Chọn phông chữ" value={tk.font} options={FONTS} onChange={(v) => setTk({ ...tk, font: v })} /></Lbl>
        <Slider label="Bo góc (px)" v={tk.radius} min={0} max={32} step={1} set={(n) => setTk({ ...tk, radius: n })} />
      </div>
      <details className="card">
        <summary style={{ minHeight: 44, display: "flex", alignItems: "center", fontWeight: 600 }}>Nâng cao: nét vẽ minh hoạ</summary>
        <Slider label="Độ run tay" v={tk.rough.roughness} min={0} max={4} step={0.1} set={(n) => setRough("roughness", n)} />
        <Slider label="Độ cong" v={tk.rough.bowing} min={0} max={6} step={0.1} set={(n) => setRough("bowing", n)} />
        <Slider label="Độ dày nét" v={tk.rough.strokeWidth} min={0.5} max={5} step={0.1} set={(n) => setRough("strokeWidth", n)} />
        <Lbl label="Kiểu tô"><Pick title="Chọn kiểu tô" value={tk.rough.fillStyle} options={FILLS} onChange={(v) => setRough("fillStyle", v)} /></Lbl>
      </details>
      <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
        <Primary native={native} text="Lưu chủ đề" disabled={!dirty || !valid} loading={busy} onClick={() => void save()} />
        <div className="actions">
          {!t.is_active && <button className="ghost px-btn" disabled={busy} onClick={() => void activate()}><Palette size={16} /> Dùng chủ đề này</button>}
          <button className="ghost px-btn" disabled={busy || !valid} onClick={() => void dup()}><Copy size={16} /> Tạo bản sao</button>
          {!t.is_active && <button className="ghost danger px-btn" disabled={busy} onClick={() => void del()}><Trash2 size={16} /> Xoá</button>}
        </div>
      </div>
    </>
  );
}
