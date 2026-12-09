// Mini App: Bộ poster (danh sách, sửa thông tin bộ, sửa từng poster bản gọn cho điện thoại)
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronRight, Download, ExternalLink, Image as ImageIcon, Layers, MoreHorizontal, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { Poster } from "~/components/site/Poster";
import { LayersSchema, assetUrl, type Layer, type PosterData } from "~/lib/poster";
import { Empty, ErrorState, Head, Primary, STATUS, Sheet, Sk, SkRows, confirmTg, haptic, tg, useApp, useLoad, useMainButton } from "../kit";

type Coll = { id: string; slug: string; title: Record<string, string>; link_url: string | null; link_label: Record<string, string>; is_featured: number; status: string };
type Raw = { id: string; bg_color: string | null; bg_media: string | null; href: string | null; layers: string; status: string };
type Row = { id: string; slug: string; title: string; status: string; is_featured: number; n: number };
type MediaItem = { id: string; key: string; filename: string; mime: string; alt: string | null; url: string };
type Lang = "vi" | "en";

const idOf = (redirect?: string) => redirect?.split("/").filter(Boolean).pop() ?? "";
const parseLayers = (s: string): Layer[] => { try { const p = LayersSchema.safeParse(JSON.parse(s)); return p.success ? p.data : []; } catch { return []; } };
const posterData = (p: { id: string; bg_color: string | null; bg_media: string | null; layers: Layer[] }): PosterData =>
  ({ id: p.id, bg_color: p.bg_color || null, bg_url: p.bg_media ? assetUrl(p.bg_media) : null, href: null, layers: p.layers });

const CSS = `
.px-thumb{flex:none;position:relative;overflow:hidden;border-radius:10px;background:var(--bg2);pointer-events:none}
.px-thumb>.px-in{position:absolute;left:0;top:0;transform-origin:0 0;width:240px;height:300px}
.px-thumb .poster{--h:300px;width:240px;height:300px;max-width:none;border-radius:0;box-shadow:none}
.px-thumb .poster *{animation:none!important}
.tga .px-f{display:flex;flex-direction:column;align-items:stretch;gap:4px;font-size:13px;color:var(--hint)}
.px-2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.px-prev{display:flex;flex-direction:column;align-items:center;gap:10px}
.px-lang{display:flex;gap:6px}.px-lang button{padding:8px 16px;border-radius:999px;background:var(--sec);font-weight:600;min-height:44px}.px-lang button.on{background:var(--acc);color:var(--acctx)}
.px-layer{background:var(--sec);border-radius:14px;padding:12px;margin-bottom:10px;display:flex;flex-direction:column;gap:10px}
.px-lh{display:flex;align-items:center;gap:6px}.px-lh b{flex:1}
.px-ib{width:44px;height:44px;display:grid;place-items:center;border-radius:12px;background:var(--bg2);flex:none}.px-ib:disabled{opacity:.35}.px-ib.red{color:var(--red)}
.px-det summary{min-height:44px;display:flex;align-items:center;color:var(--link);font-weight:600;cursor:pointer}
.tga .px-color{width:52px;height:44px;padding:2px;flex:none}
.px-mg{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.px-mg button{aspect-ratio:1;border-radius:10px;overflow:hidden;background:var(--bg2);position:relative;border:2px solid transparent}.px-mg button.on{border-color:var(--acc)}.px-mg img{width:100%;height:100%;object-fit:cover}
.tga .px-json{font:12px/1.4 ui-monospace,Menlo,monospace;min-height:300px}
.px-tp{display:flex;gap:6px;flex-wrap:wrap}.px-tp button{padding:10px 14px;border-radius:999px;background:var(--bg2);min-height:44px;font-weight:600}.px-tp button.on{background:var(--acc);color:var(--acctx)}
`;

function Thumb({ data, lang = "vi", w = 72 }: { data: PosterData | null; lang?: Lang; w?: number }) {
  const k = w / 240;
  return (
    <div className="px-thumb" style={{ width: w, height: 300 * k }}>
      {data ? <div className="px-in" style={{ transform: `scale(${k})` }}><Poster poster={data} lang={lang} index={0} total={1} mini /></div>
        : <div style={{ display: "grid", placeItems: "center", height: "100%", color: "var(--hint)" }}><ImageIcon size={20} /></div>}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) { return <label className="px-f"><span>{label}</span>{children}</label>; }

function Switch({ on, label, sub, onChange }: { on: boolean; label: string; sub?: string; onChange: (v: boolean) => void }) {
  return (
    <button type="button" className="row" role="switch" aria-checked={on} onClick={() => { haptic("tap"); onChange(!on); }} style={{ borderRadius: 12, background: "var(--bg2)" }}>
      <div className="grow"><b>{label}</b>{sub && <small className="hint">{sub}</small>}</div>
      <span className={`sw ${on ? "on" : ""}`} />
    </button>
  );
}

// ───────── Chọn / tải ảnh từ thư viện ─────────
function MediaSheet({ close, onPick, current }: { close: () => void; onPick: (key: string) => void; current?: string }) {
  const { adm, say } = useApp();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [up, setUp] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { const h = setTimeout(() => setDq(q.trim()), 300); return () => clearTimeout(h); }, [q]);
  const fn = useCallback(() => adm<{ items: MediaItem[] }>("uploadMedia", { query: { q: dq } }), [adm, dq]);
  const l = useLoad(fn);
  const items = (l.data?.data.items ?? []).filter((m) => m.mime.startsWith("image/"));
  const upload = async (f: File) => {
    setUp(true);
    try {
      const fd = new FormData(); fd.set("file", f);
      const r = await adm<{ key: string }>("uploadMedia", { form: fd, ms: 120000 });
      haptic("ok"); onPick(r.data.key);
    } catch (e) { say((e as Error).message, "error"); } finally { setUp(false); }
  };
  return (
    <Sheet close={close}>
      <b style={{ fontSize: 17 }}>Chọn ảnh</b>
      <div className="inrow nowrap">
        <div className="search grow" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><Search size={16} className="hint" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm ảnh…" aria-label="Tìm ảnh" /></div>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
        <button className="btn sm" disabled={up} onClick={() => file.current?.click()}>{up ? <span className="spin sm" /> : <Upload size={16} />}Tải lên</button>
      </div>
      {l.loading && !l.data ? <div className="px-mg">{Array.from({ length: 6 }, (_, i) => <Sk key={i} h={100} r={10} />)}</div>
        : l.error && !l.data ? <ErrorState text={l.error} retry={l.reload} />
          : !items.length ? <Empty icon={ImageIcon} text="Không tìm thấy ảnh." />
            : <div className="px-mg">{items.map((m) => (
              <button key={m.id} className={m.key === current ? "on" : ""} onClick={() => onPick(m.key)} aria-label={m.alt || m.filename}><img src={m.url} alt="" loading="lazy" /></button>
            ))}</div>}
    </Sheet>
  );
}

// ───────── Danh sách bộ poster ─────────
const thumbCache = new Map<string, PosterData | null>();
function RowThumb({ id }: { id: string }) {
  const { adm } = useApp();
  const [d, setD] = useState<PosterData | null | undefined>(thumbCache.get(id));
  useEffect(() => {
    if (thumbCache.has(id)) return;
    let live = true;
    adm<{ posters: Raw[] }>("poster", { params: { id } }).then((r) => {
      const p = r.data.posters[0];
      const v = p ? posterData({ id: p.id, bg_color: p.bg_color, bg_media: p.bg_media, layers: parseLayers(p.layers) }) : null;
      thumbCache.set(id, v); if (live) setD(v);
    }).catch(() => { if (live) setD(null); });
    return () => { live = false; };
  }, [id, adm]);
  return d === undefined ? <Sk h={90} w={72} r={10} /> : <Thumb data={d} w={72} />;
}

export function PostersSection({ close }: { close: () => void }) {
  const { adm, say } = useApp();
  const [openId, setOpenId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const fn = useCallback(() => adm<{ rows: Row[] }>("posters"), [adm]);
  const list = useLoad(fn);
  const rows = list.data?.data.rows;

  const create = async (): Promise<void> => {
    if (adding) return;
    setAdding(true);
    try {
      const r = await adm("posters", { form: { title: name.trim() } });
      const id = idOf(r.redirect);
      if (!id) throw new Error("Không tạo được bộ poster");
      haptic("ok"); setName(""); list.reload(); setOpenId(id);
    } catch (e) { say((e as Error).message, "error", () => void create()); } finally { setAdding(false); }
  };
  const native = useMainButton({ text: "Tạo bộ poster", enabled: !!name.trim(), loading: adding, onClick: () => void create(), visible: !openId && !!name.trim() });

  if (openId) return <><style>{CSS}</style><Collection id={openId} back={() => { thumbCache.delete(openId); setOpenId(null); list.reload(); }} /></>;
  return (
    <>
      <style>{CSS}</style>
      <Head title="Bộ poster" back={close} />
      <div className="card">
        <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && void create()} placeholder="Ví dụ: Khuyến mãi tháng 12" aria-label="Tên bộ poster mới" maxLength={100} />
        {name.trim()
          ? <Primary native={native} text="Tạo bộ poster" icon={<Plus size={16} />} loading={adding} onClick={() => void create()} />
          : <button className="ghost" disabled={adding} onClick={() => void create()}><Plus size={16} /> Tạo bộ mới, đặt tên sau</button>}
      </div>
      {list.loading && !rows ? <SkRows n={4} img /> : list.error && !rows ? <ErrorState text={list.error} retry={list.reload} />
        : rows && !rows.length ? <Empty icon={Layers} text="Chưa có bộ poster nào." />
          : rows && (
            <div className="list">
              {rows.map((r) => (
                <button key={r.id} className="row" style={{ minHeight: 100 }} onClick={() => { haptic("tap"); setOpenId(r.id); }}>
                  <RowThumb id={r.id} />
                  <div className="grow">
                    <b className="clamp">{r.title}</b>
                    <small className="hint">{r.n} poster</small>
                    <small style={{ flexWrap: "wrap" }}><i style={{ background: STATUS[r.status === "published" ? "published" : "draft"][1] }} />{r.status === "published" ? "Đang hiện" : "Bản nháp"}{r.is_featured ? " · Ở trang chủ" : ""}</small>
                  </div>
                  <ChevronRight size={18} className="hint" />
                </button>
              ))}
            </div>
          )}
    </>
  );
}

// ───────── Một bộ poster ─────────
function Collection({ id, back }: { id: string; back: () => void }) {
  const { adm, say, boot } = useApp();
  const [editId, setEditId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [menuP, setMenuP] = useState<number | null>(null);
  const fn = useCallback(() => adm<{ collection: Coll; posters: Raw[] }>("poster", { params: { id } }), [adm, id]);
  const l = useLoad(fn);
  const c = l.data?.data.collection;
  const posters = l.data?.data.posters;

  const act = async (form: Record<string, string>, ok?: string): Promise<boolean> => {
    setBusy(true);
    try { await adm("poster", { params: { id }, form }); if (ok) say(ok); return true; }
    catch (e) { say((e as Error).message, "error"); return false; } finally { setBusy(false); }
  };
  const del = async () => {
    if (!(await confirmTg(`Xoá cả bộ “${c?.title.vi || c?.slug}” và ${posters?.length ?? 0} poster? Không thể hoàn tác.`))) return;
    if (await act({ intent: "delete" }, "Đã xoá bộ poster")) back();
  };
  const site = boot.site.replace(/\/$/, "");
  const openPublic = () => { const u = `${site}/posters/${c?.slug}`; const t = tg(); if (t?.openLink) t.openLink(u); else window.open(u, "_blank"); };

  if (editId && posters) {
    const i = posters.findIndex((p) => p.id === editId);
    if (i >= 0) return <PosterEdit cid={id} p={posters[i]} index={i} total={posters.length} back={() => { setEditId(null); l.reload(); }} />;
  }
  return (
    <>
      <Head title={c?.title.vi || c?.slug || "Bộ poster"} back={back} />
      {l.loading && !l.data ? <><div className="card"><Sk h={44} r={12} /><Sk h={44} r={12} /><Sk h={44} r={12} /></div><SkRows n={3} img /></>
        : l.error && !l.data ? <ErrorState text={l.error} retry={l.reload} />
          : c && posters && (
            <>
              <CollForm key={c.id + c.slug + c.status + c.title.vi} c={c} busy={busy} onSave={async (f) => { if (await act({ intent: "collection", ...f }, "Đã lưu")) l.reload(); }} />
              <h2>Poster ({posters.length})</h2>
              {!posters.length && <Empty icon={Layers} text="Bộ này chưa có poster nào." />}
              {posters.map((p, i) => {
                const data = posterData({ id: p.id, bg_color: p.bg_color, bg_media: p.bg_media, layers: parseLayers(p.layers) });
                return (
                  <div key={p.id} className="card" style={{ flexDirection: "row", alignItems: "center" }}>
                    <button onClick={() => setEditId(p.id)} aria-label={`Sửa poster ${i + 1}`}><Thumb data={data} w={96} /></button>
                    <div className="grow" style={{ gap: 8 }}>
                      <b>Poster {i + 1}</b>
                      <small className="hint">{p.status === "draft" ? "Đang ẩn" : "Đang hiện"}</small>
                      <div className="inrow" style={{ gap: 6 }}>
                        <button className="ghost fit" style={{ minHeight: 44 }} onClick={() => setEditId(p.id)}><Pencil size={16} /> Sửa</button>
                        <button className="ghost fit" style={{ minHeight: 44 }} disabled={busy} title="Thêm thao tác" aria-label={`Thêm thao tác cho poster ${i + 1}`} onClick={() => setMenuP(i)}><MoreHorizontal size={18} /></button>
                      </div>
                    </div>
                  </div>
                );
              })}
              {menuP !== null && posters[menuP] && (
                <Sheet close={() => setMenuP(null)}>
                  <h3>Poster {menuP + 1}</h3>
                  <div className="list">
                    {menuP > 0 && <button className="row" onClick={async () => { const p = posters[menuP]; setMenuP(null); if (await act({ intent: "move", id: p.id, dir: "-1" })) l.reload(); }}><ArrowUp size={18} /><b className="grow">Đưa lên</b></button>}
                    {menuP < posters.length - 1 && <button className="row" onClick={async () => { const p = posters[menuP]; setMenuP(null); if (await act({ intent: "move", id: p.id, dir: "1" })) l.reload(); }}><ArrowDown size={18} /><b className="grow">Đưa xuống</b></button>}
                    <button className="row" style={{ color: "var(--red)" }} onClick={async () => {
                      const p = posters[menuP], n = menuP + 1;
                      setMenuP(null);
                      if (!(await confirmTg(`Xoá poster ${n}?`))) return;
                      if (await act({ intent: "delete-poster", id: p.id }, "Đã xoá poster")) l.reload();
                    }}><Trash2 size={18} /><b className="grow">Xoá poster</b></button>
                  </div>
                </Sheet>
              )}
              <button className="btn" disabled={busy} onClick={async () => { if (await act({ intent: "add" }, "Đã thêm poster")) l.reload(); }}><Plus size={16} /> Thêm poster</button>
              <div className="actions" style={{ marginTop: 12 }}>
                {c.status === "published" && <button className="ghost" onClick={openPublic}><ExternalLink size={16} /> Xem trên website</button>}
                <button className="ghost danger" disabled={busy} onClick={() => void del()}><Trash2 size={16} /> Xoá bộ</button>
              </div>
            </>
          )}
    </>
  );
}

function CollForm({ c, busy, onSave }: { c: Coll; busy: boolean; onSave: (f: Record<string, string>) => void }) {
  const [v, setV] = useState({ "title.vi": c.title.vi ?? "", "title.en": c.title.en ?? "", slug: c.slug, link_url: c.link_url ?? "", "link_label.vi": c.link_label.vi ?? "", "link_label.en": c.link_label.en ?? "" });
  const [status, setStatus] = useState(c.status === "published" ? "published" : "draft");
  const [feat, setFeat] = useState(!!c.is_featured);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  const save = () => onSave({ ...v, status, ...(feat ? { is_featured: "on" } : {}) });
  const native = useMainButton({ text: "Lưu", loading: busy, onClick: save });
  return (
    <div className="card">
      <Field label="Tên (tiếng Việt)"><input value={v["title.vi"]} onChange={set("title.vi")} placeholder="Ví dụ: Khuyến mãi tháng 12" /></Field>
      <Field label="Tên tiếng Anh (không bắt buộc)"><input value={v["title.en"]} onChange={set("title.en")} placeholder="Ví dụ: December deals" /></Field>
      <div className="seg" style={{ marginBottom: 0 }}>
        {([["published", "Đang hiện"], ["draft", "Bản nháp"]] as const).map(([k, t]) => <button key={k} className={status === k ? "on" : ""} onClick={() => setStatus(k)}>{t}</button>)}
      </div>
      <Switch on={feat} label="Hiện ở trang chủ" sub="Chỉ một bộ được hiện ở trang chủ" onChange={setFeat} />
      <details className="px-det">
        <summary>Nâng cao: đường dẫn và nút bấm</summary>
        <Field label="Đường dẫn"><input value={v.slug} onChange={set("slug")} autoCapitalize="none" placeholder="Ví dụ: khuyen-mai-t12" /></Field>
        <Field label="Liên kết của nút (không bắt buộc)"><input value={v.link_url} onChange={set("link_url")} inputMode="url" placeholder="Ví dụ: https://quancafe.vn/dat-ban" /></Field>
        <div className="px-2">
          <Field label="Chữ trên nút (tiếng Việt)"><input value={v["link_label.vi"]} onChange={set("link_label.vi")} placeholder="Ví dụ: Đặt bàn" /></Field>
          <Field label="Chữ trên nút (tiếng Anh)"><input value={v["link_label.en"]} onChange={set("link_label.en")} placeholder="Ví dụ: Book now" /></Field>
        </div>
      </details>
      <Primary native={native} text="Lưu" loading={busy} onClick={save} />
    </div>
  );
}

// ───────── Sửa một poster ─────────
const LAYER_NAME: Record<Layer["type"], string> = { bubble: "Bong bóng chữ", image: "Ảnh / nhân vật", sticker: "Nhãn dán", cta: "Nút bấm", num: "Số trang", burst: "Tia nền", ground: "Mặt đất" };
const NEW_LAYER: Record<Layer["type"], Layer> = {
  bubble: { type: "bubble", size: "mid", tail: "bl", text: { vi: "Chữ mới", en: "New text" }, style: { left: "6cqw", top: "8cqw" } },
  image: { type: "image", src: "", style: { left: "20cqw", bottom: "0cqw", width: "60cqw" } },
  sticker: { type: "sticker", text: { vi: "Mới", en: "New" }, style: { right: "6cqw", top: "6cqw" } },
  cta: { type: "cta", text: { vi: "Chơi thử", en: "Play now" }, style: { left: "20cqw", bottom: "6cqw" } },
  num: { type: "num" }, burst: { type: "burst" }, ground: { type: "ground" },
};
const STYLE_KEYS: [string, string][] = [["left", "Trái"], ["right", "Phải"], ["top", "Trên"], ["bottom", "Dưới"], ["width", "Rộng"], ["rotate", "Xoay (ví dụ: -4deg)"]];

function L10({ label, v, onChange, multi }: { label: string; v: Record<string, string>; onChange: (v: Record<string, string>) => void; multi?: boolean }) {
  return (
    <>
      {(["vi", "en"] as const).map((g) => (
        <Field key={g} label={g === "vi" ? `${label} (tiếng Việt)` : `${label} (tiếng Anh, không bắt buộc)`}>
          {multi ? <textarea rows={2} value={v[g] ?? ""} onChange={(e) => onChange({ ...v, [g]: e.target.value })} /> : <input value={v[g] ?? ""} onChange={(e) => onChange({ ...v, [g]: e.target.value })} />}
        </Field>
      ))}
    </>
  );
}

function PosterEdit({ cid, p, index, back }: { cid: string; p: Raw; index: number; total: number; back: () => void }) {
  const { adm, say } = useApp();
  const [layers, setLayers] = useState<Layer[]>(() => parseLayers(p.layers));
  const [bg, setBg] = useState(p.bg_color ?? "");
  const [media, setMedia] = useState(p.bg_media ?? "");
  const [href, setHref] = useState(p.href ?? "");
  const [status, setStatus] = useState(p.status === "draft" ? "draft" : "published");
  const [lang, setLang] = useState<Lang>("vi");
  const [saving, setSaving] = useState(false);
  const [pick, setPick] = useState<null | "bg" | number>(null);
  const [adding, setAdding] = useState(false);
  const [lm, setLm] = useState<number | null>(null);
  const [json, setJson] = useState<string | null>(null);
  const [jsonErr, setJsonErr] = useState("");
  const sig = JSON.stringify(layers) + "|" + bg + "|" + media + "|" + href + "|" + status;
  const initSig = useMemo(() => JSON.stringify(parseLayers(p.layers)) + "|" + (p.bg_color ?? "") + "|" + (p.bg_media ?? "") + "|" + (p.href ?? "") + "|" + (p.status === "draft" ? "draft" : "published"), [p]);
  const [saved, setSaved] = useState(initSig);
  const dirty = sig !== saved;

  const upd = (i: number, f: (l: Layer) => Layer) => setLayers((a) => a.map((x, k) => (k === i ? f(x) : x)));
  const patch = (i: number, o: Record<string, unknown>) => upd(i, (l) => ({ ...l, ...o }) as Layer);
  const setStyle = (i: number, k: string, val: string) => upd(i, (l) => {
    const st = { ...("style" in l ? l.style : {}) } as Record<string, string>;
    if (val.trim()) st[k] = val; else delete st[k];
    return { ...l, style: st } as Layer;
  });
  const move = (i: number, d: number) => setLayers((a) => { const b = [...a]; const j = i + d; if (j < 0 || j >= b.length) return a; [b[i], b[j]] = [b[j], b[i]]; return b; });

  const save = async (): Promise<void> => {
    if (saving) return;
    setSaving(true);
    const now = sig;
    try {
      await adm("poster", { params: { id: cid }, form: { intent: "poster", id: p.id, bg_color: bg.trim(), bg_media: media.trim(), href: href.trim(), layers: JSON.stringify(layers), status } });
      haptic("ok"); say("Đã lưu"); setSaved(now);
    } catch (e) { say((e as Error).message, "error", () => void save()); } finally { setSaving(false); }
  };
  const native = useMainButton({ text: "Lưu", enabled: dirty, loading: saving, onClick: () => void save(), visible: pick === null && !adding && json === null });
  const goBack = async () => { if (!dirty || (await confirmTg("Bỏ các thay đổi chưa lưu?"))) back(); };
  const data = posterData({ id: p.id, bg_color: bg, bg_media: media, layers });
  const bgUrl = media ? assetUrl(media) : "";
  const bgHex = /^#[0-9a-f]{6}$/i.test(bg) ? bg : "#f6c445";

  const openJson = () => { setJson(JSON.stringify(layers, null, 2)); setJsonErr(""); };
  const applyJson = () => {
    try {
      const r = LayersSchema.safeParse(JSON.parse(json ?? ""));
      if (!r.success) { setJsonErr(`Chưa đúng ở: ${r.error.issues[0]?.path.join(".")}`); return; }
      setLayers(r.data); setJson(null);
    } catch { setJsonErr("Nội dung chưa hợp lệ"); }
  };

  return (
    <>
      <Head title={`Poster ${index + 1}`} back={() => void goBack()} />
      <div className="px-prev">
        <Thumb data={data} lang={lang} w={240} />
        <div className="px-lang">{(["vi", "en"] as const).map((g) => <button key={g} className={lang === g ? "on" : ""} onClick={() => setLang(g)}>{g === "vi" ? "Tiếng Việt" : "English"}</button>)}</div>
      </div>

      <h2>Nền và nút bấm</h2>
      <div className="card">
        <Field label="Màu nền">
          <div className="inrow nowrap">
            <input type="color" className="px-color" value={bgHex} onChange={(e) => setBg(e.target.value)} aria-label="Chọn màu nền" />
            <input value={bg} onChange={(e) => setBg(e.target.value)} placeholder="#f6c445" autoCapitalize="none" />
          </div>
        </Field>
        <Field label="Ảnh nền"><input value={media} onChange={(e) => setMedia(e.target.value)} placeholder="Chưa chọn ảnh" autoCapitalize="none" /></Field>
        <div className="actions">
          <button className="ghost" onClick={() => setPick("bg")}><ImageIcon size={16} /> {media ? "Đổi ảnh nền" : "Chọn ảnh nền"}</button>
          {media && <button className="ghost danger" onClick={() => setMedia("")}><Trash2 size={16} /> Bỏ ảnh nền</button>}
        </div>
        <Field label="Liên kết khi bấm vào poster (không bắt buộc)"><input value={href} onChange={(e) => setHref(e.target.value)} inputMode="url" placeholder="Ví dụ: https://quancafe.vn/dat-ban" /></Field>
        <div className="seg" style={{ marginBottom: 0 }}>
          {([["published", "Hiện"], ["draft", "Ẩn"]] as const).map(([k, t]) => <button key={k} className={status === k ? "on" : ""} onClick={() => setStatus(k)}>{t}</button>)}
        </div>
      </div>

      <h2>Các phần trên poster ({layers.length})</h2>
      {!layers.length && <Empty icon={Layers} text="Poster còn trống. Hãy thêm một phần." />}
      {layers.map((l, i) => (
        <div key={i} className="px-layer">
          <div className="px-lh">
            <b style={{ minWidth: 0 }}>{i + 1}. {LAYER_NAME[l.type]}</b>
            <button className="px-ib" title="Thêm thao tác" aria-label={`Thêm thao tác cho phần ${i + 1}`} onClick={() => setLm(i)}><MoreHorizontal size={18} /></button>
          </div>
          {l.type === "bubble" && (
            <>
              <L10 label="Chữ" v={l.text} multi onChange={(t) => patch(i, { text: t })} />
              <small className="hint">Đặt *chữ* trong dấu sao để tô đỏ.</small>
              <div className="px-tp">{(["big", "mid", "sm"] as const).map((s) => <button key={s} className={l.size === s ? "on" : ""} onClick={() => patch(i, { size: s })}>{s === "big" ? "To" : s === "mid" ? "Vừa" : "Nhỏ"}</button>)}</div>
              <div className="px-tp">{([["bl", "Đuôi trái dưới"], ["br", "Đuôi phải dưới"], ["bc", "Đuôi giữa"], ["tl", "Trái trên"], ["tr", "Phải trên"], ["none", "Không đuôi"]] as const).map(([k, t]) => <button key={k} className={l.tail === k ? "on" : ""} onClick={() => patch(i, { tail: k })}>{t}</button>)}</div>
              <Switch on={!!l.think} label="Kiểu nghĩ thầm" sub="Viền nét đứt" onChange={(v) => patch(i, { think: v || undefined })} />
            </>
          )}
          {(l.type === "sticker" || l.type === "cta") && <L10 label="Chữ" v={l.text} onChange={(t) => patch(i, { text: t })} />}
          {l.type === "image" && (
            <>
              <Field label="Ảnh"><input value={l.src} placeholder="Chưa chọn ảnh" onChange={(e) => patch(i, { src: e.target.value })} autoCapitalize="none" /></Field>
              <button className="ghost" onClick={() => setPick(i)}><ImageIcon size={16} /> Chọn ảnh</button>
              <L10 label="Mô tả ảnh" v={l.alt ?? {}} onChange={(t) => patch(i, { alt: t })} />
              <Switch on={!!l.wobble} label="Lắc nhẹ" onChange={(v) => patch(i, { wobble: v || undefined })} />
            </>
          )}
          {l.type === "num" && <Switch on={!!l.light} label="Số trang kiểu sáng" onChange={(v) => patch(i, { light: v || undefined })} />}
          {l.type === "ground" && (
            <Field label="Màu mặt đất (không bắt buộc)">
              <input value={l.color ?? ""} onChange={(e) => patch(i, { color: e.target.value || undefined })} placeholder="#8bc34a" autoCapitalize="none" />
            </Field>
          )}
          {l.type === "burst" && <small className="hint">Phần này không có gì để chỉnh.</small>}
          {"style" in l && (
            <details className="px-det">
              <summary>Nâng cao: vị trí và kích thước</summary>
              <div className="px-2" style={{ marginTop: 6 }}>
                {STYLE_KEYS.map(([k, t]) => (
                  <Field key={k} label={t}><input value={(l.style as Record<string, string> | undefined)?.[k] ?? ""} onChange={(e) => setStyle(i, k, e.target.value)} placeholder="Ví dụ: 6cqw" autoCapitalize="none" /></Field>
                ))}
              </div>
              <small className="hint">6cqw nghĩa là 6% bề rộng poster.</small>
            </details>
          )}
        </div>
      ))}
      <div className="actions">
        <button className="ghost" onClick={() => setAdding(true)}><Plus size={16} /> Thêm phần</button>
      </div>
      <details className="px-det">
        <summary>Nâng cao: sửa chi tiết</summary>
        <button className="ghost" style={{ width: "100%" }} onClick={openJson}>Mở chi tiết các phần</button>
      </details>

      <h2>Xem và tải ảnh</h2>
      <div className="actions">
        {bgUrl ? (
          <>
            <a className="ghost" href={bgUrl} target="_blank" rel="noopener"><ExternalLink size={16} /> Mở ảnh nền</a>
            <a className="ghost" href={bgUrl} download target="_blank" rel="noopener"><Download size={16} /> Tải ảnh nền</a>
          </>
        ) : <small className="hint pad0">Poster dùng màu nền nên chưa có ảnh để tải.</small>}
      </div>
      <div style={{ marginTop: 14 }}><Primary native={native} text="Lưu" disabled={!dirty} loading={saving} onClick={() => void save()} /></div>

      {pick !== null && (
        <MediaSheet close={() => setPick(null)} current={pick === "bg" ? media : (layers[pick] as { src?: string } | undefined)?.src}
          onPick={(key) => { if (pick === "bg") setMedia(key); else patch(pick, { src: key }); setPick(null); }} />
      )}
      {adding && (
        <Sheet close={() => setAdding(false)}>
          <b style={{ fontSize: 17 }}>Thêm phần</b>
          <div className="list">
            {(Object.keys(NEW_LAYER) as Layer["type"][]).map((t) => (
              <button key={t} className="row" onClick={() => { setLayers((a) => [...a, structuredClone(NEW_LAYER[t])]); setAdding(false); haptic("tap"); }}><div className="grow"><b>{LAYER_NAME[t]}</b></div><Plus size={18} className="accent" /></button>
            ))}
          </div>
        </Sheet>
      )}
      {lm !== null && layers[lm] && (
        <Sheet close={() => setLm(null)}>
          <h3>{lm + 1}. {LAYER_NAME[layers[lm].type]}</h3>
          <div className="list">
            {lm > 0 && <button className="row" onClick={() => { move(lm, -1); setLm(null); }}><ArrowUp size={18} /><b className="grow">Đưa lên</b></button>}
            {lm < layers.length - 1 && <button className="row" onClick={() => { move(lm, 1); setLm(null); }}><ArrowDown size={18} /><b className="grow">Đưa xuống</b></button>}
            <button className="row" style={{ color: "var(--red)" }} onClick={async () => { const k = lm; const nm = LAYER_NAME[layers[k].type]; setLm(null); if (await confirmTg(`Xoá phần “${nm}”?`)) setLayers((a) => a.filter((_, j) => j !== k)); }}><Trash2 size={18} /><b className="grow">Xoá phần này</b></button>
          </div>
        </Sheet>
      )}
      {json !== null && (
        <Sheet close={() => setJson(null)}>
          <b style={{ fontSize: 17 }}>Chi tiết các phần</b>
          <textarea className="px-json" value={json} onChange={(e) => { setJson(e.target.value); setJsonErr(""); }} spellCheck={false} autoCapitalize="none" aria-label="Chi tiết các phần" />
          {jsonErr && <p className="late small" style={{ margin: 0 }}>{jsonErr}</p>}
          <button className="btn" onClick={applyJson}>Áp dụng</button>
        </Sheet>
      )}
    </>
  );
}
