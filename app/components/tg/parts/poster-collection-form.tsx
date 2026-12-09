// Thông tin của một bộ poster: tên, hiện/nháp, hiện ở trang chủ, đường dẫn, nút bấm.
import { useState } from "react";
import { Card, Field, List, MainAction, Seg, Switch } from "~/components/tg/ui";
import { LANGS, L10Fields, type Coll, type L10 } from "./poster-shared";

type V = { title: L10; link_label: L10; slug: string; link_url: string; status: string; feat: boolean };
const pick = (o: L10) => Object.fromEntries(LANGS.map((g) => [g, o[g] ?? ""]));
const fromColl = (c: Coll): V => ({
  title: pick(c.title), link_label: pick(c.link_label),
  slug: c.slug, link_url: c.link_url ?? "", status: c.status === "published" ? "published" : "draft", feat: !!c.is_featured,
});

function toForm(v: V): Record<string, string> {
  const f: Record<string, string> = { intent: "collection", slug: v.slug, link_url: v.link_url, status: v.status };
  for (const g of LANGS) { f["title." + g] = v.title[g] ?? ""; f["link_label." + g] = v.link_label[g] ?? ""; }
  if (v.feat) f.is_featured = "on";
  return f;
}

export function CollectionForm({ c, saving, hidden, onSave }: { c: Coll; saving: boolean; hidden?: boolean; onSave: (f: Record<string, string>) => void }) {
  const base = JSON.stringify(fromColl(c));
  const [v, setV] = useState<V>(() => fromColl(c));
  const dirty = JSON.stringify(v) !== base;
  return (
    <>
      <Card className="mb-3">
        <L10Fields label="Tên bộ" v={v.title} onChange={(title) => setV({ ...v, title })} placeholder="Ví dụ: Khuyến mãi tháng 12" />
        <Seg className="!mb-0" value={v.status} onChange={(status) => setV({ ...v, status })} options={[{ value: "published", label: "Công khai" }, { value: "draft", label: "Bản nháp" }]} />
      </Card>
      <List className="mb-3">
        <Switch on={v.feat} onChange={(feat) => setV({ ...v, feat })} label="Hiện ở trang chủ" sub="Chỉ một bộ được hiện ở trang chủ" />
      </List>
      <details className="mb-3 rounded-[14px] bg-paper px-3.5">
        <summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-semibold text-[var(--link)]">Nâng cao: đường dẫn và nút bấm</summary>
        <div className="pt-1">
          <Field label="Đường dẫn của bộ"><input className="input" value={v.slug} autoCapitalize="none" placeholder="Ví dụ: khuyen-mai-t12" onChange={(e) => setV({ ...v, slug: e.target.value })} /></Field>
          <Field label="Liên kết của nút (không bắt buộc)"><input className="input" value={v.link_url} inputMode="url" autoCapitalize="none" placeholder="Ví dụ: /bang-gia" onChange={(e) => setV({ ...v, link_url: e.target.value })} /></Field>
          <L10Fields label="Chữ trên nút" v={v.link_label} onChange={(link_label) => setV({ ...v, link_label })} placeholder="Ví dụ: Xem ngay" />
        </div>
      </details>
      <MainAction text="Lưu thông tin bộ" visible={dirty && !hidden} loading={saving} onClick={() => onSave(toForm(v))} />
    </>
  );
}
