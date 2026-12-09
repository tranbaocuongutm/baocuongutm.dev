// Các tab "Thông tin", "Lịch sử" và bảng "Đăng trang" của trình sửa trang
import { useState } from "react";
import { Globe, Rocket, Undo2 } from "lucide-react";
import { fmtDateTime } from "~/lib/time";
import { Badge, Btn, Card, Empty, List, Select, Switch } from "~/components/tg/ui";
import { LangInputs } from "./page-fields";
import { Sheet } from "~/components/tg/ui";
import type { Content, PageData } from "./page-blocks";

export type Meta = { slug: string; parent_id: string | null; show_in_nav: boolean };

const Label = ({ children, right }: { children: string; right?: string }) => (
  <div className="mb-1.5 flex items-baseline justify-between gap-2 px-0.5"><span className="text-[13px] font-semibold text-muted">{children}</span>{right && <span className="text-[12px] text-muted">{right}</span>}</div>
);

export function InfoPanel({ data, doc, meta, onDoc, onMeta }: { data: PageData; doc: Content; meta: Meta; onDoc: (f: (d: Content) => Content) => void; onMeta: (p: Partial<Meta>) => void }) {
  const parents = [{ value: "", label: "Không, là trang chính" }, ...data.parents.map((p) => ({ value: p.id, label: p.label }))];
  return (
    <>
      <Card className="mb-4">
        <Label>Tên trang</Label>
        <LangInputs label="Tên trang" max={200} value={doc.title} onChange={(v) => onDoc((d) => ({ ...d, title: v }))} />
      </Card>

      {!data.isHome && (
        <Card className="mb-4 grid gap-3.5">
          <div>
            <Label>Đường dẫn</Label>
            <input className="input" value={meta.slug} maxLength={100} autoCapitalize="none" autoCorrect="off" placeholder="Ví dụ: gioi-thieu" onChange={(e) => onMeta({ slug: e.target.value })} />
            <p className="mt-1.5 break-all px-0.5 text-[12px] text-muted">Địa chỉ hiện tại: {data.path}</p>
          </div>
          <div>
            <Label>Nằm trong trang</Label>
            <Select label="Nằm trong trang" value={meta.parent_id ?? ""} options={parents} onChange={(v) => onMeta({ parent_id: v || null })} />
          </div>
          <div className="-mx-3.5"><Switch on={meta.show_in_nav} onChange={(v) => onMeta({ show_in_nav: v })} label="Hiện trên menu" sub="Khách thấy trang này trong menu của website." /></div>
        </Card>
      )}

      <Card className="mb-4 grid gap-4">
        <div className="text-[15px] font-semibold">Hiển thị trên Google</div>
        <div>
          <Label right={`${(doc.seo.title.vi ?? "").length}/60`}>Tiêu đề</Label>
          <LangInputs label="Tiêu đề trên Google" max={120} value={doc.seo.title} onChange={(v) => onDoc((d) => ({ ...d, seo: { ...d.seo, title: v } }))} />
        </div>
        <div>
          <Label right={`${(doc.seo.description.vi ?? "").length}/160`}>Mô tả ngắn</Label>
          <LangInputs label="Mô tả trên Google" long max={300} value={doc.seo.description} onChange={(v) => onDoc((d) => ({ ...d, seo: { ...d.seo, description: v } }))} />
          <p className="mt-1.5 px-0.5 text-[12px] text-muted">Một hai câu nói trang này có gì.</p>
        </div>
      </Card>
    </>
  );
}

export function VersionsPanel({ data, busy, onOpen, onUse }: { data: PageData; busy: boolean; onOpen: (v: number) => void; onUse: (v: number) => void }) {
  if (!data.versions.length) return <Empty icon={Rocket} text="Chưa có lịch sử. Đăng trang để tạo bản đầu tiên." />;
  return (
    <List>
      {data.versions.map((v) => {
        const live = v.version === data.page.published_version;
        return (
          <div key={v.version} className="grid gap-2 px-3.5 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <b className="shrink-0 text-[15px]">Bản {v.version}</b>
              {live && <Badge tone="ok">Đang hiện</Badge>}
              <span className="min-w-0 flex-1 truncate text-right text-[12px] text-muted">{fmtDateTime(v.created_at)}</span>
            </div>
            <div className="truncate text-[13px] text-muted">{v.note ? `${v.note} · ` : ""}{v.user ?? "Hệ thống"}</div>
            <div className="flex gap-2">
              <Btn disabled={busy} onClick={() => onOpen(v.version)}>Mở để sửa</Btn>
              {data.canPublish && !live && <Btn disabled={busy} onClick={() => onUse(v.version)}>Dùng bản này</Btn>}
            </div>
          </div>
        );
      })}
    </List>
  );
}

/** Thẻ đăng/gỡ trang + bảng ghi chú khi đăng */
export function PublishCard({ data, dirty, busy, onPublish, onUnpublish, onView }: {
  data: PageData; dirty: boolean; busy: boolean; onPublish: (note: string) => void; onUnpublish: () => void; onView: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const live = data.page.status === "published";
  if (!data.canPublish && !live) return null;
  return (
    <Card className="mt-4 grid gap-3">
      <div className="text-[15px] font-semibold">Đăng lên website</div>
      <p className="text-[13px] text-muted">{live ? "Trang đang hiện với khách. Sửa xong bấm đăng để cập nhật." : "Trang chưa hiện với khách."} Hệ thống tự lưu trước khi đăng.</p>
      <div className="flex flex-wrap gap-2">
        {data.canPublish && <Btn kind="primary" icon={Rocket} loading={busy} onClick={() => { setNote(""); setOpen(true); }}>{live ? "Đăng nội dung mới" : "Đăng trang"}</Btn>}
        {live && <Btn icon={Globe} onClick={onView}>Xem trên website</Btn>}
        {live && !data.isHome && data.canPublish && <Btn kind="danger" icon={Undo2} disabled={busy} onClick={onUnpublish}>Gỡ khỏi website</Btn>}
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title={live ? "Đăng nội dung mới" : "Đăng trang"}
        footer={<Btn kind="primary" full icon={Rocket} loading={busy} onClick={() => { setOpen(false); onPublish(note.trim()); }}>Đăng ngay</Btn>}>
        <div className="grid gap-1.5 px-3.5 pb-3 pt-2">
          <span className="px-0.5 text-[13px] font-semibold text-muted">Ghi chú cho lần đăng này (không bắt buộc)</span>
          <input className="input" value={note} maxLength={200} placeholder="Ví dụ: Đổi giá mới" onChange={(e) => setNote(e.target.value)} />
          <span className="px-0.5 text-[12px] text-muted">{dirty ? "Các thay đổi chưa lưu sẽ được lưu cùng lúc." : "Ghi chú giúp tìm lại bản này trong lịch sử."}</span>
        </div>
      </Sheet>
    </Card>
  );
}
