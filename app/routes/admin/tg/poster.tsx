// /admin/tg/posters/:id — Sửa bộ poster (thông tin bộ, danh sách poster)
// /admin/tg/posters/:id?p=<mã poster> — Sửa một poster trong bộ
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { ArrowDown, ArrowUp, ExternalLink, Layers, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { confirmTg, haptic, tg, to, useAdmAction, useAdmQuery, useTg } from "~/components/tg/core";
import { Badge, Btn, Group, List, QueryView, Row, Screen, Sheet, Sk, SkForm, StatusBadge } from "~/components/tg/ui";
import { CollectionForm } from "~/components/tg/parts/poster-collection-form";
import { PosterEditor } from "~/components/tg/parts/poster-editor";
import { Thumb, parseLayers, posterData, type CollData } from "~/components/tg/parts/poster-shared";

function Skeleton() {
  return (
    <>
      <div className="mb-3 grid gap-3 rounded-[14px] bg-paper p-3.5"><SkForm n={2} /></div>
      <div className="overflow-hidden rounded-[14px] bg-paper divide-y divide-line" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 px-3.5 py-2.5"><Sk h={120} w={96} r={10} /><div className="grid flex-1 gap-2"><Sk h={14} w="40%" /><Sk h={11} w="30%" /></div></div>
        ))}
      </div>
    </>
  );
}

export default function PosterScreen() {
  const { id = "" } = useParams();
  const [sp] = useSearchParams();
  const editId = sp.get("p");
  const q = useAdmQuery<CollData>("poster", { params: { id } });
  const posters = q.data?.posters;
  const i = editId && posters ? posters.findIndex((x) => x.id === editId) : -1;
  if (i >= 0 && posters) return <PosterEditor key={posters[i].id} cid={id} p={posters[i]} index={i} />;
  return <Collection id={id} q={q} />;
}

function Collection({ id, q }: { id: string; q: ReturnType<typeof useAdmQuery<CollData>> }) {
  const { say, boot } = useTg();
  const nav = useNavigate();
  const [menu, setMenu] = useState<number | null>(null);
  const edit = useAdmAction("poster", { refresh: ["poster", "posters"] });
  const del = useAdmAction("poster", { refresh: ["posters"] });
  const c = q.data?.collection;
  const posters = q.data?.posters ?? [];
  const busy = edit.isPending || del.isPending;

  const run = (form: Record<string, string>, ok?: string) => edit.mutate({ params: { id }, form }, { onSuccess: () => { if (ok) say(ok, "ok"); } });
  const removeColl = async () => {
    if (!c || !(await confirmTg("Xoá cả bộ “" + (c.title.vi || c.slug) + "” và " + posters.length + " poster? Không thể hoàn tác."))) return;
    del.mutate({ params: { id }, form: { intent: "delete" } }, { onSuccess: () => { say("Đã xoá bộ poster", "ok"); nav(to("posters"), { replace: true }); } });
  };
  const openPublic = () => {
    const u = boot.site.replace(/\/$/, "") + "/posters/" + c?.slug;
    const t = tg();
    if (t?.openLink) t.openLink(u); else window.open(u, "_blank");
  };
  const m = menu !== null ? posters[menu] : undefined;

  return (
    <Screen title={c ? c.title.vi || c.slug : "Bộ poster"} back>
      <QueryView q={q} skeleton={<Skeleton />}>
        {({ collection }) => (
          <>
            <CollectionForm key={collection.id} c={collection} saving={edit.isPending} hidden={menu !== null}
              onSave={(form) => run(form, "Đã lưu")} />

            <Group title={"Poster (" + posters.length + ")"}>
              {!posters.length ? (
                <div className="rounded-[14px] bg-paper px-4 py-8 text-center text-[14px] text-muted"><Layers className="mx-auto mb-2" size={26} />Bộ này chưa có poster nào.</div>
              ) : (
                <List>
                  {posters.map((p, k) => (
                    <div key={p.id} className="flex items-center">
                      <div className="min-w-0 flex-1">
                        <Row to={to("posters", id) + "?p=" + encodeURIComponent(p.id)} className="min-h-[132px]"
                          media={<Thumb w={80} data={posterData({ id: p.id, bg_color: p.bg_color, bg_media: p.bg_media, layers: parseLayers(p.layers) })} />}
                          title={"Poster " + (k + 1)} sub={<StatusBadge s={p.status === "draft" ? "draft" : "published"} />} />
                      </div>
                      <button type="button" aria-label={"Thêm thao tác cho poster " + (k + 1)} disabled={busy} onClick={() => setMenu(k)}
                        className="mr-1 grid size-11 shrink-0 place-items-center rounded-full text-muted active:bg-fill disabled:opacity-50"><MoreHorizontal size={20} /></button>
                    </div>
                  ))}
                </List>
              )}
              <div className="mt-3"><Btn full icon={Plus} loading={edit.isPending && edit.variables?.form && (edit.variables.form as Record<string, string>).intent === "add"} onClick={() => run({ intent: "add" }, "Đã thêm poster")}>Thêm poster</Btn></div>
            </Group>

            <Group title="Khác">
              <List>
                {collection.status === "published" && <Row icon={ExternalLink} title="Xem trên website" sub={"/posters/" + collection.slug} onClick={openPublic} />}
                {collection.is_featured ? <Row title="Đang hiện ở trang chủ" right={<Badge tone="accent">Trang chủ</Badge>} /> : null}
                <Row icon={Trash2} danger title="Xoá cả bộ" onClick={() => void removeColl()} />
              </List>
            </Group>
          </>
        )}
      </QueryView>

      <Sheet open={!!m} onClose={() => setMenu(null)} title={menu !== null ? "Poster " + (menu + 1) : ""}>
        {m && menu !== null && (
          <List>
            {menu > 0 && <Row icon={ArrowUp} title="Đưa lên trước" onClick={() => { setMenu(null); run({ intent: "move", id: m.id, dir: "-1" }); }} />}
            {menu < posters.length - 1 && <Row icon={ArrowDown} title="Đưa xuống sau" onClick={() => { setMenu(null); run({ intent: "move", id: m.id, dir: "1" }); }} />}
            <Row icon={Trash2} danger title="Xoá poster" onClick={async () => {
              const n = menu + 1; const pid = m.id;
              setMenu(null);
              if (await confirmTg("Xoá poster " + n + "?")) { haptic("tap"); run({ intent: "delete-poster", id: pid }, "Đã xoá poster"); }
            }} />
          </List>
        )}
      </Sheet>
    </Screen>
  );
}
