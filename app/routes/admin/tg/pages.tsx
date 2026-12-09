// /admin/tg/pages — Trang: cây trang, lọc, thao tác nhanh, tạo trang mới
import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ArrowDown, ArrowUp, Copy, FileStack, Home, Menu, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { confirmTg, haptic, to, useAdmAction, useAdmQuery, useTg } from "~/components/tg/core";
import { Badge, Btn, Empty, Group, List, QueryView, Screen, SearchBox, Seg, Sheet, SkRows, StatusBadge } from "~/components/tg/ui";
import { CreateSheet, buildTree, pageName, type PageRow, type PagesData, type TreeItem } from "~/components/tg/parts/page-list";

type Filter = "all" | "published" | "draft" | "changed";
const FILTERS: Filter[] = ["all", "published", "draft", "changed"];

export default function PagesScreen() {
  const nav = useNavigate();
  const { say } = useTg();
  const [sp, setSp] = useSearchParams();
  const q = sp.get("q") ?? "";
  const f = (FILTERS as string[]).includes(sp.get("s") ?? "") ? (sp.get("s") as Filter) : "all";
  const patch = (k: string, v: string) => setSp((p) => { const n = new URLSearchParams(p); if (v && v !== "all") n.set(k, v); else n.delete(k); return n; }, { replace: true });

  const list = useAdmQuery<PagesData>("pages");
  const [menu, setMenu] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const act = useAdmAction("pages", { refresh: ["pages", "page", "api:boot"], ok: () => null });

  const tree = useMemo(() => (list.data ? buildTree(list.data) : []), [list.data]);
  const filtering = !!q.trim() || f !== "all";
  const shown = useMemo<TreeItem[]>(() => {
    if (!filtering) return tree;
    const k = q.trim().toLowerCase();
    return tree.filter(({ p }) =>
      (f === "all" || (f === "published" && p.status === "published") || (f === "draft" && p.status !== "published") || (f === "changed" && p.changed))
      && (!k || `${p.title.vi ?? ""} ${p.title.en ?? ""} ${p.path}`.toLowerCase().includes(k)));
  }, [tree, q, f, filtering]);
  const count = (x: Filter) => tree.filter(({ p }) => x === "all" || (x === "published" && p.status === "published") || (x === "draft" && p.status !== "published") || (x === "changed" && p.changed)).length;

  const run = (p: PageRow, intent: string, ok: string, extra: Record<string, string | number> = {}) => {
    setMenu(null);
    act.mutate({ form: { intent, id: p.id, ...extra } }, {
      onSuccess: (r) => {
        haptic("ok");
        const id = r.redirect ? r.redirect.split("?")[0].split("/").filter(Boolean).pop() : "";
        say(typeof r.data?.message === "string" ? r.data.message : ok, "ok");
        if (id) nav(to("pages", id));
      },
    });
  };

  const home = list.data?.home ?? null;
  const cur = menu ? tree.find((t) => t.p.id === menu) : undefined;

  return (
    <Screen title="Trang" back right={<button type="button" aria-label="Tạo trang mới" onClick={() => { haptic("tap"); setCreating(true); }} className="grid size-11 place-items-center rounded-full text-[var(--link)] active:bg-fill"><Plus size={24} /></button>}>
      <QueryView q={list} skeleton={<SkRows n={6} />}
        empty={{ when: (d) => !d.pages.length, icon: FileStack, text: "Chưa có trang nào.", action: "Tạo trang đầu tiên", onAction: () => setCreating(true) }}>
        {() => (
          <>
            <SearchBox value={q} onChange={(v) => patch("q", v)} placeholder="Tìm theo tên hoặc đường dẫn" />
            <Seg<Filter> value={f} onChange={(v) => patch("s", v)} options={[
              { value: "all", label: "Tất cả", count: count("all") },
              { value: "published", label: "Đang hiện", count: count("published") },
              { value: "draft", label: "Bản nháp", count: count("draft") },
              { value: "changed", label: "Sửa chưa đăng", count: count("changed") },
            ]} />
            {!shown.length ? (
              <Empty icon={FileStack} text="Không có trang nào khớp." action="Xoá bộ lọc" onAction={() => setSp({}, { replace: true })} />
            ) : (
              <Group>
                <List>
                  {shown.map(({ p, depth }) => {
                    const name = pageName(p.title);
                    return (
                      <div key={p.id} className="flex items-center pr-1" style={{ paddingLeft: filtering ? 0 : Math.min(depth, 4) * 16 }}>
                        <Link to={to("pages", p.id)} onClick={() => haptic("tap")} className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 py-2.5 pl-3.5 pr-1 active:bg-fill">
                          {p.id === home ? <Home size={20} className="shrink-0 text-accent" /> : <FileStack size={20} className="shrink-0 text-muted" />}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] font-medium">{name}</span>
                            <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                              <StatusBadge s={p.status === "published" ? "published" : "draft"} />
                              {p.id === home && <Badge tone="accent">Trang chủ</Badge>}
                              {p.changed && <Badge tone="danger">Sửa chưa đăng</Badge>}
                              {!p.show_in_nav && <Badge>Ẩn khỏi menu</Badge>}
                            </span>
                            <span className="mt-0.5 block truncate text-[12px] text-muted">{p.path}</span>
                          </span>
                        </Link>
                        <button type="button" aria-label={`Thao tác cho trang ${name}`} onClick={() => { haptic("tap"); setMenu(p.id); }}
                          className="grid size-11 shrink-0 place-items-center rounded-full text-muted active:bg-fill"><MoreHorizontal size={20} /></button>
                      </div>
                    );
                  })}
                </List>
                <p className="mt-2 px-1 text-[12px] text-muted">Bấm vào trang để sửa. Biểu tượng ngôi nhà là trang chủ.</p>
              </Group>
            )}
          </>
        )}
      </QueryView>

      <Sheet open={!!cur} onClose={() => setMenu(null)} title={cur ? pageName(cur.p.title) : ""}>
        {cur && (
          <div className="pb-2">
            <MenuItem icon={Pencil} text="Sửa trang" onClick={() => { setMenu(null); nav(to("pages", cur.p.id)); }} />
            <MenuItem icon={Menu} text={cur.p.show_in_nav ? "Ẩn khỏi menu" : "Hiện trên menu"} onClick={() => run(cur.p, "nav", cur.p.show_in_nav ? "Đã ẩn khỏi menu" : "Đã hiện trên menu")} />
            {!filtering && !cur.first && <MenuItem icon={ArrowUp} text="Đưa lên" onClick={() => run(cur.p, "move", "Đã dời lên", { dir: -1 })} />}
            {!filtering && !cur.last && <MenuItem icon={ArrowDown} text="Đưa xuống" onClick={() => run(cur.p, "move", "Đã dời xuống", { dir: 1 })} />}
            {cur.p.id !== home && cur.p.status === "published" && <MenuItem icon={Home} text="Đặt làm trang chủ" onClick={() => run(cur.p, "set-home", "Đã đặt làm trang chủ")} />}
            {cur.p.id !== home && cur.p.status !== "published" && <p className="px-4 py-2 text-[12px] text-muted">Đăng trang trước thì mới đặt làm trang chủ được.</p>}
            <MenuItem icon={Copy} text="Tạo bản sao" onClick={() => run(cur.p, "duplicate", "Đã tạo bản sao")} />
            {cur.p.id !== home && (
              <MenuItem danger icon={Trash2} text="Xoá trang" onClick={async () => { if (await confirmTg("Xoá trang này cùng toàn bộ lịch sử? Không thể khôi phục.")) run(cur.p, "delete", "Đã xoá trang"); }} />
            )}
            <div className="px-3.5 pt-2"><Btn full onClick={() => setMenu(null)}>Đóng</Btn></div>
          </div>
        )}
      </Sheet>

      <CreateSheet open={creating} onClose={() => setCreating(false)} tree={tree} onCreated={(id) => nav(to("pages", id), { replace: true })} />
    </Screen>
  );
}

function MenuItem({ icon: I, text, onClick, danger }: { icon: typeof Pencil; text: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" onClick={() => { haptic("tap"); onClick(); }} className={`flex min-h-12 w-full items-center gap-3 px-4 text-left text-[15px] active:bg-fill ${danger ? "text-danger" : ""}`}>
      <I size={19} className={danger ? "text-danger" : "text-accent"} /><span className="min-w-0 flex-1 truncate font-medium">{text}</span>
    </button>
  );
}
