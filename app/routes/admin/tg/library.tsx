// /admin/tg/library — Kho khối (danh sách; tìm kiếm lưu trên URL)
import { useSearchParams } from "react-router";
import { LayoutGrid } from "lucide-react";
import { BLOCK_MAP } from "~/blocks/defs";
import { to, useAdmQuery } from "~/components/tg/core";
import { Badge, List, QueryView, Row, Screen, SearchBox, Sk, SkRows } from "~/components/tg/ui";

type Block = { id: string; name: string; type: string; version: number; updated_at: number; uses: number };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase();

export default function LibraryScreen() {
  const [sp, setSp] = useSearchParams();
  const q = sp.get("q") ?? "";
  const res = useAdmQuery<{ blocks: Block[] }>("library");
  const setQ = (v: string) => setSp((p) => {
    const n = new URLSearchParams(p);
    if (v) n.set("q", v); else n.delete("q");
    return n;
  }, { replace: true });
  const s = norm(q.trim());
  return (
    <Screen title="Kho khối" back>
      <p className="mb-3 px-1 text-[13px] text-muted">Khối dùng chung cho nhiều trang. Sửa một chỗ, mọi trang đổi theo.</p>
      <QueryView q={res} skeleton={<><Sk h={44} r={12} className="mb-3" /><SkRows n={6} media /></>}
        empty={{ when: (d) => !d.blocks.length, icon: LayoutGrid, text: "Chưa có khối nào. Mở một trang, chọn khối rồi bấm “Lưu vào kho khối”." }}>
        {(d) => {
          const list = d.blocks.filter((b) => !s || norm(b.name + " " + (BLOCK_MAP[b.type]?.name ?? b.type)).includes(s));
          return (
            <>
              {d.blocks.length > 5 && <SearchBox value={q} onChange={setQ} placeholder="Tìm theo tên khối" />}
              {!list.length ? <p className="py-10 text-center text-[14px] text-muted">Không tìm thấy khối nào.</p> : (
                <List>
                  {list.map((b) => (
                    <Row key={b.id} to={to("library", b.id)} title={b.name}
                      media={<span className="grid size-11 shrink-0 place-items-center rounded-[10px] bg-fill text-warning"><LayoutGrid size={20} /></span>}
                      sub={(BLOCK_MAP[b.type]?.name ?? b.type) + " · " + (b.uses ? b.uses + " trang đang dùng" : "Chưa trang nào dùng")}
                      right={<Badge>Bản {b.version}</Badge>} />
                  ))}
                </List>
              )}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}
