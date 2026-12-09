// Sửa một poster: xem trước, màu/ảnh nền, liên kết, hiện/ẩn, các phần trên poster, chi tiết nâng cao.
import { useEffect, useState } from "react";
import { useBlocker } from "react-router";
import { ArrowDown, ArrowUp, Download, ExternalLink, Image as ImageIcon, Layers, Plus, Trash2 } from "lucide-react";
import { confirmTg, haptic, useAdmAction } from "~/components/tg/core";
import { MediaPick } from "~/components/tg/MediaPick";
import { Btn, Card, Empty, Field, Group, List, MainAction, Note, Row, Screen, Seg, Sheet } from "~/components/tg/ui";
import { LayerCard, LAYER_NAME, NEW_LAYER } from "./poster-layer";
import { LANGS, LANG_NAMES, LayersSchema, Thumb, assetUrl, layersOk, parseLayers, posterData, type Lang, type Layer, type Raw } from "./poster-shared";

const stateOf = (p: Raw) => ({ layers: parseLayers(p.layers), bg: p.bg_color ?? "", media: p.bg_media ?? "", href: p.href ?? "", status: p.status === "draft" ? "draft" : "published" });

export function PosterEditor({ cid, p, index }: { cid: string; p: Raw; index: number }) {
  const init = stateOf(p);
  const [layers, setLayers] = useState<Layer[]>(init.layers);
  const [bg, setBg] = useState(init.bg);
  const [media, setMedia] = useState(init.media);
  const [href, setHref] = useState(init.href);
  const [status, setStatus] = useState(init.status);
  const [lang, setLang] = useState<Lang>("vi");
  const [pick, setPick] = useState<null | "bg" | number>(null);
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState<number | null>(null);
  const [json, setJson] = useState<string | null>(null);
  const [jsonErr, setJsonErr] = useState("");
  const save = useAdmAction("poster", { refresh: ["poster", "posters"], ok: "Đã lưu" });

  const sig = JSON.stringify({ layers, bg, media, href, status });
  const dirty = sig !== JSON.stringify(init);

  // Chặn rời màn khi còn thay đổi chưa lưu
  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    void confirmTg("Bỏ các thay đổi chưa lưu?").then((ok) => (ok ? blocker.proceed() : blocker.reset()));
  }, [blocker]);

  const doSave = () => save.mutate({
    params: { id: cid },
    form: { intent: "poster", id: p.id, bg_color: bg.trim(), bg_media: media.trim(), href: href.trim(), layers: JSON.stringify(layers), status },
  });
  const move = (i: number, d: number) => setLayers((a) => { const b = [...a]; const j = i + d; if (j < 0 || j >= b.length) return a; [b[i], b[j]] = [b[j], b[i]]; return b; });
  const busyUi = pick !== null || adding || menu !== null || json !== null;
  const bgUrl = media ? assetUrl(media) : "";
  const bgHex = /^#[0-9a-f]{6}$/i.test(bg) ? bg : "#f6c445";
  const data = posterData({ id: p.id, bg_color: bg, bg_media: media, layers });

  const applyJson = () => {
    try {
      const r = LayersSchema.safeParse(JSON.parse(json ?? ""));
      if (!r.success) { setJsonErr("Chưa đúng ở: " + r.error.issues[0]?.path.join(".")); return; }
      setLayers(r.data); setJson(null);
    } catch { setJsonErr("Nội dung chưa hợp lệ"); }
  };

  return (
    <Screen title={"Poster " + (index + 1)} back>
      {!layersOk(p.layers) && <Note tone="warn">Nội dung cũ của poster này không đọc được. Nếu lưu, các phần trên poster sẽ được làm lại từ đầu.</Note>}
      <div className="mb-4 grid justify-items-center gap-2.5">
        <Thumb data={data} w={240} lang={lang} />
        <Seg className="!mb-0 justify-center" value={lang} onChange={setLang} options={LANGS.map((g) => ({ value: g, label: LANG_NAMES[g] }))} />
      </div>

      <Group title="Nền và hiển thị">
        <Card>
          <Field label="Màu nền">
            <div className="flex items-center gap-2">
              <input type="color" aria-label="Chọn màu nền" value={bgHex} onChange={(e) => setBg(e.target.value)} className="h-11 w-14 shrink-0 cursor-pointer rounded-xl border border-line bg-paper p-0.5" />
              <input className="input min-w-0 flex-1" value={bg} autoCapitalize="none" placeholder="Ví dụ: #f6c445" onChange={(e) => setBg(e.target.value)} />
            </div>
          </Field>
          <div className="mb-3 flex flex-wrap gap-2">
            <Btn icon={ImageIcon} onClick={() => setPick("bg")}>{media ? "Đổi ảnh nền" : "Chọn ảnh nền"}</Btn>
            {media && <Btn kind="danger" icon={Trash2} onClick={() => setMedia("")}>Bỏ ảnh nền</Btn>}
          </div>
          <Field label="Bấm vào poster thì mở (không bắt buộc)">
            <input className="input" value={href} inputMode="url" autoCapitalize="none" placeholder="Ví dụ: https://zalo.me/..." onChange={(e) => setHref(e.target.value)} />
          </Field>
          <Seg className="!mb-0" value={status} onChange={setStatus} options={[{ value: "published", label: "Đang hiện" }, { value: "draft", label: "Đang ẩn" }]} />
        </Card>
      </Group>

      <Group title={"Các phần trên poster (" + layers.length + ")"}>
        {!layers.length && <Empty icon={Layers} text="Poster còn trống. Hãy thêm một phần." />}
        {layers.map((l, i) => (
          <LayerCard key={i} layer={l} index={i} onChange={(n) => setLayers((a) => a.map((x, k) => (k === i ? n : x)))} onMenu={() => setMenu(i)} onPickImage={() => setPick(i)} />
        ))}
        <Btn full icon={Plus} onClick={() => setAdding(true)}>Thêm phần</Btn>
      </Group>

      <Group title="Nâng cao" className="mt-5">
        <List>
          <Row title="Sửa chi tiết các phần" sub="Chỉ dùng khi bạn đã quen" chevron onClick={() => { setJson(JSON.stringify(layers, null, 2)); setJsonErr(""); }} />
          {bgUrl ? (
            <>
              <a href={bgUrl} target="_blank" rel="noopener" className="flex min-h-[52px] items-center gap-3 px-3.5 text-[15px] font-medium active:bg-fill"><ExternalLink size={20} className="text-accent" />Mở ảnh nền</a>
              <a href={bgUrl} download target="_blank" rel="noopener" className="flex min-h-[52px] items-center gap-3 px-3.5 text-[15px] font-medium active:bg-fill"><Download size={20} className="text-accent" />Tải ảnh nền</a>
            </>
          ) : <Row title="Tải ảnh nền" sub="Poster đang dùng màu nền nên chưa có ảnh để tải" />}
        </List>
      </Group>

      <MainAction text="Lưu poster" visible={dirty && !busyUi} loading={save.isPending} onClick={doSave} />

      <MediaPick open={pick !== null} onClose={() => setPick(null)}
        current={pick === "bg" ? media : pick !== null ? (layers[pick] as { src?: string } | undefined)?.src : undefined}
        onPick={(m) => {
          if (pick === "bg") setMedia(m.key);
          else if (pick !== null) setLayers((a) => a.map((x, k) => (k === pick ? ({ ...x, src: m.key } as Layer) : x)));
        }} />

      <Sheet open={adding} onClose={() => setAdding(false)} title="Thêm phần">
        <List>
          {(Object.keys(NEW_LAYER) as Layer["type"][]).map((t) => (
            <Row key={t} icon={Plus} title={LAYER_NAME[t]} onClick={() => { setLayers((a) => [...a, structuredClone(NEW_LAYER[t])]); setAdding(false); }} />
          ))}
        </List>
      </Sheet>

      <Sheet open={menu !== null && !!layers[menu]} onClose={() => setMenu(null)} title={menu !== null && layers[menu] ? menu + 1 + ". " + LAYER_NAME[layers[menu].type] : ""}>
        {menu !== null && layers[menu] && (
          <List>
            {menu > 0 && <Row icon={ArrowUp} title="Đưa lên trên" onClick={() => { move(menu, -1); setMenu(null); }} />}
            {menu < layers.length - 1 && <Row icon={ArrowDown} title="Đưa xuống dưới" onClick={() => { move(menu, 1); setMenu(null); }} />}
            <Row icon={Trash2} danger title="Xoá phần này" onClick={async () => {
              const k = menu; const nm = LAYER_NAME[layers[k].type];
              setMenu(null);
              if (await confirmTg("Xoá phần “" + nm + "”?")) { haptic("tap"); setLayers((a) => a.filter((_, j) => j !== k)); }
            }} />
          </List>
        )}
      </Sheet>

      <Sheet open={json !== null} onClose={() => setJson(null)} title="Chi tiết các phần" tall
        footer={<Btn kind="primary" full onClick={applyJson}>Áp dụng</Btn>}>
        <textarea className="input min-h-[45dvh] font-mono text-[12px] leading-snug" value={json ?? ""} spellCheck={false} autoCapitalize="none" aria-label="Chi tiết các phần"
          onChange={(e) => { setJson(e.target.value); setJsonErr(""); }} />
        {jsonErr && <p className="mt-2 text-[13px] font-medium text-danger">{jsonErr}</p>}
      </Sheet>
    </Screen>
  );
}
