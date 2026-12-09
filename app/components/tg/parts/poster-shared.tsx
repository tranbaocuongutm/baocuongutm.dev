// Dùng chung cho màn Poster: kiểu dữ liệu, hàm phụ, ảnh thu nhỏ, ô nhập đa ngôn ngữ.
import { Image as ImageIcon } from "lucide-react";
import { Poster } from "~/components/site/Poster";
import { LayersSchema, assetUrl, type Layer, type PosterData } from "~/lib/poster";
import { LANGS, LANG_NAMES, type Lang } from "~/lib/i18n";
import { useAdmQuery } from "~/components/tg/core";
import { Field, Sk } from "~/components/tg/ui";

export type L10 = Record<string, string>;
export type Coll = { id: string; slug: string; title: L10; link_url: string | null; link_label: L10; is_featured: number; status: string };
export type Raw = { id: string; bg_color: string | null; bg_media: string | null; href: string | null; layers: string; status: string };
export type CollData = { collection: Coll; posters: Raw[] };
export type CollRow = { id: string; slug: string; title: string; status: string; is_featured: number; n: number };

export const parseLayers = (s: string): Layer[] => {
  try { const p = LayersSchema.safeParse(JSON.parse(s)); return p.success ? p.data : []; } catch { return []; }
};
export const layersOk = (s: string) => { try { return LayersSchema.safeParse(JSON.parse(s)).success; } catch { return false; } };
export const posterData = (p: { id: string; bg_color: string | null; bg_media: string | null; layers: Layer[] }): PosterData =>
  ({ id: p.id, bg_color: p.bg_color || null, bg_url: p.bg_media ? assetUrl(p.bg_media) : null, href: null, layers: p.layers });
export { assetUrl, LANGS, LANG_NAMES, LayersSchema };
export type { Lang, Layer };

/** Ảnh poster thu nhỏ (poster gốc 240x300, thu theo bề rộng w) */
export function Thumb({ data, w, lang = "vi" }: { data: PosterData | null; w: number; lang?: Lang }) {
  const k = w / 240;
  return (
    <div className="pointer-events-none relative shrink-0 overflow-hidden rounded-[10px] bg-fill" style={{ width: w, height: 300 * k }}>
      {data ? (
        <div className="absolute left-0 top-0 h-[300px] w-[240px] origin-top-left [&_.poster]:max-w-none [&_.poster]:rounded-none [&_.poster]:shadow-none [&_.poster_*]:animate-none!" style={{ transform: `scale(${k})` }}>
          <Poster poster={data} lang={lang} index={0} total={1} mini />
        </div>
      ) : <div className="grid size-full place-items-center text-muted"><ImageIcon size={20} /></div>}
    </div>
  );
}

/** Ảnh thu nhỏ poster đầu của một bộ (dùng chung bộ nhớ đệm với màn chi tiết) */
export function CollThumb({ id, w = 64 }: { id: string; w?: number }) {
  const q = useAdmQuery<CollData>("poster", { params: { id } });
  if (q.data === undefined && !q.isError) return <Sk h={300 * (w / 240)} w={w} r={10} />;
  const p = q.data?.posters[0];
  return <Thumb w={w} data={p ? posterData({ id: p.id, bg_color: p.bg_color, bg_media: p.bg_media, layers: parseLayers(p.layers) }) : null} />;
}

/** Ô nhập chữ theo từng ngôn ngữ */
export function L10Fields({ label, v, onChange, multi, placeholder }: {
  label: string; v: L10; onChange: (v: L10) => void; multi?: boolean; placeholder?: string;
}) {
  return (
    <>
      {LANGS.map((g) => (
        <Field key={g} label={label + " (" + LANG_NAMES[g] + (g !== "vi" ? ", không bắt buộc" : "") + ")"}>
          {multi
            ? <textarea className="input" rows={2} value={v[g] ?? ""} placeholder={placeholder} onChange={(e) => onChange({ ...v, [g]: e.target.value })} />
            : <input className="input" value={v[g] ?? ""} placeholder={placeholder} onChange={(e) => onChange({ ...v, [g]: e.target.value })} />}
        </Field>
      ))}
    </>
  );
}
