// /admin/tg/themes — Giao diện
import { useEffect, useRef, useState } from "react";
import { useBlocker, useSearchParams } from "react-router";
import { Copy, Palette, Trash2 } from "lucide-react";
import { confirmTg, useAdmAction, useAdmQuery, useTg } from "~/components/tg/core";
import { Badge, Btn, Card, Empty, Field, Group, List, MainAction, QueryView, Row, Screen, Select, SkForm, SkRows } from "~/components/tg/ui";

type Pal = Record<"bg" | "ink" | "muted" | "paper" | "accent" | "accent2", string>;
type Tokens = { light: Pal; dark: Pal; font: string; radius: number; rough: { roughness: number; bowing: number; strokeWidth: number; fillStyle: string } };
type Theme = { id: string; name: string; is_active: number; tokens: Tokens };
type Data = { themes: Theme[] };

const LABEL: Record<string, string> = { bg: "Nền", ink: "Chữ", muted: "Chữ phụ", paper: "Thẻ", accent: "Màu nhấn", accent2: "Màu phụ" };
const FONTS = ["Inter", "Baloo 2"];
const FILLS = [["hachure", "Gạch chéo"], ["solid", "Tô đặc"], ["zigzag", "Zích zắc"], ["cross-hatch", "Gạch chéo đan"], ["dots", "Chấm"], ["dashed", "Nét đứt"], ["zigzag-line", "Đường zích zắc"]].map(([value, label]) => ({ value, label }));
const HEX = /^#[0-9a-fA-F]{3,8}$/;
const HEX6 = /^#[0-9a-fA-F]{6}$/;

function Dots({ t }: { t: Tokens }) {
  return (
    <span className="mt-1 flex gap-1" aria-hidden>
      {[t.light.bg, t.light.paper, t.light.accent, t.light.accent2, t.dark.bg].map((c, i) => <i key={i} className="size-3.5 rounded-full border border-ink/20" style={{ background: c }} />)}
    </span>
  );
}

export default function ThemesScreen() {
  const [sp] = useSearchParams();
  const id = sp.get("t");
  const q = useAdmQuery<Data>("themes");
  if (id) {
    return (
      <Screen title="Chỉnh giao diện" back>
        <QueryView q={q} skeleton={<SkForm n={5} />}>
          {(d) => {
            const t = d.themes.find((x) => x.id === id);
            return t ? <Editor key={t.id} t={t} /> : <Empty icon={Palette} text="Không tìm thấy giao diện này." />;
          }}
        </QueryView>
      </Screen>
    );
  }
  return (
    <Screen title="Giao diện" back>
      <p className="-mt-1 mb-3 px-1 text-[13px] text-muted">Màu sắc và kiểu chữ của website. Chạm vào một mẫu để chỉnh.</p>
      <QueryView q={q} skeleton={<SkRows n={3} />} empty={{ when: (d) => !d.themes.length, icon: Palette, text: "Chưa có giao diện nào." }}>
        {(d) => (
          <List>
            {d.themes.map((t) => (
              <Row key={t.id} to={`/admin/tg/themes?t=${encodeURIComponent(t.id)}`} title={t.name} sub={<Dots t={t.tokens} />} right={t.is_active ? <Badge tone="ok">Đang dùng</Badge> : undefined} className="min-h-[64px]" />
            ))}
          </List>
        )}
      </QueryView>
    </Screen>
  );
}

function Preview({ t, mode }: { t: Tokens; mode: "light" | "dark" }) {
  const c = t[mode];
  return (
    <div className="rounded-2xl border border-ink/10 p-3" style={{ background: c.bg, color: c.ink, fontFamily: `"${t.font}", system-ui, sans-serif` }}>
      <div className="flex items-center justify-between text-[11px]" style={{ color: c.muted }}>
        <span>{mode === "light" ? "Sáng" : "Tối"}</span>
        <span className="flex gap-1"><i className="size-2 rounded-full" style={{ background: c.accent }} /><i className="size-2 rounded-full" style={{ background: c.accent2 }} /></span>
      </div>
      <div className="mt-2 p-3" style={{ background: c.paper, borderRadius: t.radius, border: `1px solid ${c.muted}33` }}>
        <div className="text-[18px] font-bold">Xin chào</div>
        <div className="text-[13px]" style={{ color: c.muted }}>Chữ phụ trên thẻ</div>
        <div className="mt-2.5 flex gap-2">
          <span className="rounded-full px-3 py-1 text-[12px] font-semibold text-white" style={{ background: c.accent }}>Nút chính</span>
          <span className="rounded-full px-3 py-1 text-[12px]" style={{ background: `${c.ink}12` }}>Phụ</span>
        </div>
      </div>
    </div>
  );
}

function Slider({ label, v, min, max, step, set }: { label: string; v: number; min: number; max: number; step: number; set: (n: number) => void }) {
  return (
    <Field label={`${label}: ${v}`}>
      <input type="range" className="h-11 w-full accent-[var(--accent)]" min={min} max={max} step={step} value={v} onChange={(e) => set(Number(e.target.value))} aria-label={label} />
    </Field>
  );
}

function Editor({ t }: { t: Theme }) {
  const { say, back } = useTg();
  const act = useAdmAction("themes", { refresh: ["themes"] });
  const [tk, setTk] = useState<Tokens>(t.tokens);
  const [name, setName] = useState(t.name);
  const [mode, setMode] = useState<"light" | "dark">("light");
  const bypass = useRef(false);
  const dirty = JSON.stringify(tk) !== JSON.stringify(t.tokens) || name.trim() !== t.name;
  const valid = !!name.trim() && (["light", "dark"] as const).every((m) => Object.values(tk[m]).every((v) => HEX.test(v)));
  const busy = act.isPending;

  // Rời màn khi còn thay đổi chưa lưu → hỏi lại
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !bypass.current && currentLocation.pathname + currentLocation.search !== nextLocation.pathname + nextLocation.search);
  useEffect(() => {
    if (blocker.state === "blocked") void confirmTg("Thoát và bỏ các thay đổi chưa lưu?").then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker.state]); // eslint-disable-line react-hooks/exhaustive-deps
  const leave = () => { bypass.current = true; back(); };

  const form = (intent: string) => ({ intent, id: t.id, name: name.trim() || t.name, tokens: JSON.stringify(tk) });
  const save = () => { if (dirty && valid && !busy) act.mutate({ form: form("save") }, { onSuccess: () => say("Đã lưu giao diện") }); };
  const activate = async () => {
    if (dirty && !(await confirmTg("Thay đổi chưa lưu sẽ không được dùng. Tiếp tục?"))) return;
    act.mutate({ form: { intent: "activate", id: t.id } }, { onSuccess: () => say("Đã áp dụng cho website") });
  };
  const dup = () => { if (valid) act.mutate({ form: form("duplicate") }, { onSuccess: () => { say("Đã tạo bản sao"); leave(); } }); };
  const del = async () => {
    if (!(await confirmTg(`Xoá giao diện “${t.name}”? Không thể hoàn tác.`))) return;
    act.mutate({ form: { intent: "delete", id: t.id } }, { onSuccess: () => { say("Đã xoá giao diện"); leave(); } });
  };
  const setColor = (k: string, v: string) => setTk({ ...tk, [mode]: { ...tk[mode], [k]: v } });
  const setRough = (k: string, v: number | string) => setTk({ ...tk, rough: { ...tk.rough, [k]: v } });

  return (
    <>
      <Card className="mb-5">
        <Field label="Tên giao diện" className="!mb-0"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ví dụ: Giao diện mùa hè" /></Field>
        {!!t.is_active && <div className="mt-2"><Badge tone="ok">Đang dùng cho website</Badge></div>}
      </Card>

      <Group title="Xem trước">
        <div className="grid gap-2.5"><Preview t={tk} mode="light" /><Preview t={tk} mode="dark" /></div>
      </Group>

      <Group title="Màu" right={
        <div className="seg" role="tablist">
          {(["light", "dark"] as const).map((m) => <button key={m} type="button" role="tab" aria-selected={mode === m} className={`!min-h-9 ${mode === m ? "on" : ""}`} onClick={() => setMode(m)}>{m === "light" ? "Sáng" : "Tối"}</button>)}
        </div>}>
        <Card>
          <div className="grid grid-cols-3 gap-3">
            {Object.entries(tk[mode]).map(([k, v]) => (
              <label key={k} className="grid justify-items-center gap-1 text-[12px] text-muted">
                <input type="color" value={HEX6.test(v) ? v : "#000000"} onChange={(e) => setColor(k, e.target.value)} aria-label={LABEL[k] ?? k} className="h-11 w-full cursor-pointer rounded-xl border border-line bg-transparent p-0.5" />
                {LABEL[k] ?? k}
              </label>
            ))}
          </div>
        </Card>
      </Group>

      <Group title="Kiểu chữ và góc">
        <Card>
          <Field label="Phông chữ"><Select label="Chọn phông chữ" value={tk.font} onChange={(v) => setTk({ ...tk, font: v })} options={FONTS} /></Field>
          <Slider label="Bo góc (px)" v={tk.radius} min={0} max={32} step={1} set={(n) => setTk({ ...tk, radius: n })} />
        </Card>
      </Group>

      <details className="mb-5 rounded-[14px] bg-paper px-3.5">
        <summary className="flex min-h-11 cursor-pointer items-center text-[14px] font-semibold">Nâng cao: nét vẽ tay của hình minh hoạ</summary>
        <div className="pt-1">
          <Slider label="Độ run tay" v={tk.rough.roughness} min={0} max={4} step={0.1} set={(n) => setRough("roughness", n)} />
          <Slider label="Độ cong" v={tk.rough.bowing} min={0} max={6} step={0.1} set={(n) => setRough("bowing", n)} />
          <Slider label="Độ dày nét" v={tk.rough.strokeWidth} min={0.5} max={5} step={0.1} set={(n) => setRough("strokeWidth", n)} />
          <Field label="Kiểu tô"><Select label="Chọn kiểu tô" value={tk.rough.fillStyle} onChange={(v) => setRough("fillStyle", v)} options={FILLS} /></Field>
        </div>
      </details>

      <div className="grid gap-2">
        {!t.is_active && <Btn full icon={Palette} disabled={busy} onClick={() => void activate()}>Dùng giao diện này</Btn>}
        <Btn full icon={Copy} disabled={busy || !valid} onClick={dup}>Tạo bản sao</Btn>
        {!t.is_active && <Btn kind="danger" full icon={Trash2} disabled={busy} onClick={() => void del()}>Xoá giao diện</Btn>}
      </div>
      <MainAction text="Lưu giao diện" visible={dirty} enabled={valid} loading={busy} onClick={save} />
    </>
  );
}
