// Sửa một phần (lớp) trên poster: bong bóng chữ, ảnh, nhãn dán, nút bấm, số trang, tia nền, mặt đất.
import { Image as ImageIcon, MoreHorizontal } from "lucide-react";
import { Btn, Card, Field, List, Seg, Switch } from "~/components/tg/ui";
import { L10Fields, assetUrl, type Layer } from "./poster-shared";

export const LAYER_NAME: Record<Layer["type"], string> = {
  bubble: "Bong bóng chữ", image: "Ảnh / nhân vật", sticker: "Nhãn dán", cta: "Nút bấm", num: "Số trang", burst: "Tia nền", ground: "Mặt đất",
};
export const NEW_LAYER: Record<Layer["type"], Layer> = {
  bubble: { type: "bubble", size: "mid", tail: "bl", text: { vi: "Chữ mới", en: "New text" }, style: { left: "6cqw", top: "8cqw" } },
  image: { type: "image", src: "", style: { left: "20cqw", bottom: "0cqw", width: "60cqw" } },
  sticker: { type: "sticker", text: { vi: "Mới", en: "New" }, style: { right: "6cqw", top: "6cqw" } },
  cta: { type: "cta", text: { vi: "Chơi thử", en: "Play now" }, style: { left: "20cqw", bottom: "6cqw" } },
  num: { type: "num" }, burst: { type: "burst" }, ground: { type: "ground" },
};
const STYLE_KEYS: [string, string][] = [["left", "Cách trái"], ["right", "Cách phải"], ["top", "Cách trên"], ["bottom", "Cách dưới"], ["width", "Bề rộng"], ["rotate", "Xoay (ví dụ: -4deg)"]];
const SIZES = [{ value: "big", label: "To" }, { value: "mid", label: "Vừa" }, { value: "sm", label: "Nhỏ" }];
const TAILS = [
  { value: "bl", label: "Đuôi trái dưới" }, { value: "br", label: "Đuôi phải dưới" }, { value: "bc", label: "Đuôi giữa" },
  { value: "tl", label: "Đuôi trái trên" }, { value: "tr", label: "Đuôi phải trên" }, { value: "none", label: "Không đuôi" },
];

export function LayerCard({ layer: l, index, onChange, onMenu, onPickImage }: {
  layer: Layer; index: number; onChange: (l: Layer) => void; onMenu: () => void; onPickImage: () => void;
}) {
  const patch = (o: Record<string, unknown>) => onChange({ ...l, ...o } as Layer);
  const setStyle = (k: string, val: string) => {
    const st = { ...("style" in l ? l.style : {}) } as Record<string, string>;
    if (val.trim()) st[k] = val; else delete st[k];
    patch({ style: st });
  };
  return (
    <Card className="mb-2.5">
      <div className="mb-2 flex items-center gap-1">
        <b className="min-w-0 flex-1 truncate text-[15px]">{index + 1}. {LAYER_NAME[l.type]}</b>
        <button type="button" onClick={onMenu} aria-label={"Thêm thao tác cho phần " + (index + 1)} className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted active:bg-fill">
          <MoreHorizontal size={20} />
        </button>
      </div>
      {l.type === "bubble" && (
        <>
          <L10Fields label="Chữ" v={l.text} multi onChange={(text) => patch({ text })} />
          <p className="-mt-1 mb-3 px-1 text-[12px] text-muted">Đặt *chữ* trong dấu sao để tô đỏ.</p>
          <Seg className="!mb-2" value={l.size} onChange={(size) => patch({ size })} options={SIZES} />
          <Seg className="!mb-3" value={l.tail} onChange={(tail) => patch({ tail })} options={TAILS} />
          <List className="bg-fill/60"><Switch on={!!l.think} onChange={(v) => patch({ think: v || undefined })} label="Kiểu nghĩ thầm" sub="Viền nét đứt" /></List>
        </>
      )}
      {(l.type === "sticker" || l.type === "cta") && <L10Fields label="Chữ" v={l.text} onChange={(text) => patch({ text })} />}
      {l.type === "image" && (
        <>
          <div className="mb-3 flex items-center gap-3">
            <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-fill text-muted">
              {l.src ? <img src={assetUrl(l.src)} alt="" className="size-full object-contain" /> : <ImageIcon size={22} />}
            </div>
            <Btn icon={ImageIcon} onClick={onPickImage}>{l.src ? "Đổi ảnh" : "Chọn ảnh"}</Btn>
          </div>
          <L10Fields label="Mô tả ảnh" v={l.alt ?? {}} onChange={(alt) => patch({ alt })} />
          <List className="bg-fill/60"><Switch on={!!l.wobble} onChange={(v) => patch({ wobble: v || undefined })} label="Lắc nhẹ" /></List>
        </>
      )}
      {l.type === "num" && <List className="bg-fill/60"><Switch on={!!l.light} onChange={(v) => patch({ light: v || undefined })} label="Số trang kiểu sáng" /></List>}
      {l.type === "ground" && (
        <Field label="Màu mặt đất (không bắt buộc)">
          <input className="input" value={l.color ?? ""} autoCapitalize="none" placeholder="Ví dụ: #8bc34a" onChange={(e) => patch({ color: e.target.value || undefined })} />
        </Field>
      )}
      {l.type === "burst" && <p className="px-1 text-[13px] text-muted">Phần này không có gì để chỉnh.</p>}
      {"style" in l && (
        <details className="mt-2">
          <summary className="flex min-h-11 cursor-pointer items-center text-[14px] font-semibold text-[var(--link)]">Nâng cao: vị trí và kích thước</summary>
          <div className="grid grid-cols-2 gap-x-2.5 pt-1">
            {STYLE_KEYS.map(([k, t]) => (
              <Field key={k} label={t}>
                <input className="input" value={(l.style as Record<string, string> | undefined)?.[k] ?? ""} autoCapitalize="none" placeholder="Ví dụ: 6cqw" onChange={(e) => setStyle(k, e.target.value)} />
              </Field>
            ))}
          </div>
          <p className="px-1 text-[12px] text-muted">6cqw nghĩa là 6% bề rộng poster.</p>
        </details>
      )}
    </Card>
  );
}
