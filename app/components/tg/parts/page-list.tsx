// Kiểu dữ liệu + hàm phụ + bảng tạo trang mới (danh sách trang Telegram)
import { useState } from "react";
import { FilePlus } from "lucide-react";
import { idFromRedirect, useAdmAction } from "~/components/tg/core";
import { Btn, Select, Sheet } from "~/components/tg/ui";

export type L10n = Record<string, string>;
export type PageRow = {
  id: string; parent_id: string | null; sort: number; status: string; show_in_nav: boolean; slug: string;
  title: L10n; path: string; updated_at: number; published_version: number | null; changed: boolean;
};
export type PagesData = { home: string | null; pages: PageRow[] };
export type TreeItem = { p: PageRow; depth: number; first: boolean; last: boolean };

export const pageName = (t: L10n | undefined, fallback = "(chưa đặt tên)") => t?.vi || t?.en || fallback;

/** Cây trang: trang chủ luôn đứng đầu, còn lại theo thứ tự đã xếp */
export function buildTree(d: PagesData): TreeItem[] {
  const out: TreeItem[] = [];
  const walk = (parent: string | null, depth: number) => {
    const kids = d.pages.filter((p) => p.parent_id === parent).sort((a, b) => (a.id === d.home ? -1 : b.id === d.home ? 1 : a.sort - b.sort));
    kids.forEach((p, i) => { out.push({ p, depth, first: i === 0, last: i === kids.length - 1 }); walk(p.id, depth + 1); });
  };
  walk(null, 0);
  return out;
}

export function CreateSheet({ open, onClose, tree, onCreated }: { open: boolean; onClose: () => void; tree: TreeItem[]; onCreated: (id: string) => void }) {
  const [title, setTitle] = useState("");
  const [parent, setParent] = useState("");
  const create = useAdmAction("pages", { refresh: ["pages", "api:boot"], ok: "Đã tạo trang" });
  const submit = () => {
    const t = title.trim();
    if (!t || create.isPending) return;
    create.mutate({ form: { intent: "create", title: t, parent_id: parent } }, {
      onSuccess: (r) => { const id = idFromRedirect(r.redirect); setTitle(""); setParent(""); onClose(); if (id) onCreated(id); },
    });
  };
  const options = [{ value: "", label: "Không, là trang chính" }, ...tree.map(({ p, depth }) => ({ value: p.id, label: `${"— ".repeat(depth)}${pageName(p.title, p.slug)}`, hint: p.path }))];
  return (
    <Sheet open={open} onClose={onClose} title="Trang mới"
      footer={<Btn kind="primary" full icon={FilePlus} loading={create.isPending} disabled={!title.trim()} onClick={submit}>Tạo và sửa trang</Btn>}>
      <div className="grid gap-3.5 px-3.5 pb-3 pt-2">
        <label className="grid gap-1.5">
          <span className="px-0.5 text-[13px] font-semibold text-muted">Tên trang</span>
          <input className="input" value={title} maxLength={120} placeholder="Ví dụ: Giới thiệu" onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} />
        </label>
        <div className="grid gap-1.5">
          <span className="px-0.5 text-[13px] font-semibold text-muted">Nằm trong trang (không bắt buộc)</span>
          <Select label="Nằm trong trang" value={parent} options={options} onChange={setParent} />
        </div>
      </div>
    </Sheet>
  );
}
