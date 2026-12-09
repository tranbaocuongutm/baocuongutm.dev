// /admin/tg/audit — Nhật ký ← app/routes/admin/audit.tsx (loader ?page, 100 dòng/trang)
// Trang, ô tìm và nhóm lọc nằm trên URL: ?page=2&q=...&g=post
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, History } from "lucide-react";
import { useSearchParams } from "react-router";
import { fmtDateTime } from "~/lib/time";
import { useAdmQuery } from "~/components/tg/core";
import { Btn, Group, List, QueryView, Row, Screen, SearchBox, Seg, Sheet, SkRows } from "~/components/tg/ui";

type AuditRow = { id: number; action: string; entity: string | null; entity_id: string | null; meta: string | null; ip: string | null; at: number; user: string | null };
type Data = { rows: AuditRow[]; page: number };

const ACTION: Record<string, string> = {
  "login.ok": "Đăng nhập", logout: "Đăng xuất",
  "settings.site": "Sửa thông tin trang", "settings.seo": "Lưu mã xác minh", "seo.indexnow": "Báo công cụ tìm kiếm",
  "telegram.setup": "Cài bot Telegram", "telegram.reply": "Sửa tin tự trả lời", "telegram.unlink": "Ngắt Telegram",
  "token.create": "Tạo khoá kết nối", "token.revoke": "Thu hồi khoá kết nối",
  "user.create": "Tạo người dùng", "user.update": "Sửa người dùng", "user.toggle": "Khoá hoặc mở người dùng", "user.reset": "Đổi mật khẩu người dùng",
  "user.password_change": "Đổi mật khẩu", "user.password_reset": "Đổi mật khẩu người dùng", "user.password_link": "Gửi đường dẫn đổi mật khẩu",
  "task.create": "Thêm việc", "task.delete": "Xoá việc", "task.done": "Hoàn thành việc", "task.undo": "Mở lại việc", "task.rename": "Đổi tên việc",
  "task.when": "Đổi hạn việc", "task.clearDone": "Xoá việc đã xong", "task.noRepeat": "Bỏ lặp lại việc",
  "page.set_home": "Đặt làm trang chủ", "page.publish": "Đăng trang", "page.unpublish": "Gỡ trang", "page.rollback": "Quay về bản cũ của trang",
  "crm.send-email": "Gửi email cho khách", "crm.deal.stage": "Chuyển giai đoạn thương vụ",
  "email.bulk_delete": "Xoá nhiều thư", "email.reply": "Trả lời thư",
  "newsletter.campaign_create": "Tạo chiến dịch email", "newsletter.campaign_update": "Sửa chiến dịch email", "newsletter.campaign_schedule": "Hẹn giờ gửi email",
  "newsletter.campaign_unschedule": "Bỏ hẹn giờ gửi email", "newsletter.campaign_test": "Gửi email thử", "newsletter.unsubscribe": "Khách huỷ nhận email", "newsletter.erase": "Xoá người nhận email",
  "media.ai_name": "AI đặt tên ảnh", "media.alt": "Sửa mô tả ảnh", "post.bulk": "Sửa nhiều bài",
};
const NOUN: Record<string, string> = { page: "trang", post: "bài viết", posters: "poster", media: "ảnh", library: "khối mẫu", theme: "giao diện", extension: "mô-đun", user: "người dùng", task: "việc", email: "thư", "crm.contact": "khách hàng", "crm.deal": "thương vụ" };
const VERB: Record<string, string> = { create: "Tạo", update: "Sửa", delete: "Xoá", duplicate: "Nhân đôi", upload: "Tải lên", save: "Lưu", activate: "Dùng", install: "Cài", uninstall: "Gỡ", enable: "Bật", disable: "Tắt", toggle: "Khoá hoặc mở", settings: "Đổi cài đặt" };
const GROUP: Record<string, string> = {
  user: "Người dùng", post: "Bài viết", page: "Trang", posters: "Poster", media: "Ảnh", theme: "Giao diện", extension: "Tiện ích", settings: "Cài đặt",
  telegram: "Telegram", token: "Kết nối ngoài", library: "Kho nội dung", crm: "Khách hàng", auth: "Đăng nhập", login: "Đăng nhập", logout: "Đăng nhập", seo: "Google", newsletter: "Email", task: "Việc", email: "Thư",
};
const grp = (a: string) => a.split(".")[0];
const grpLabel = (g: string) => GROUP[g] ?? g;
function actionLabel(a: string) {
  if (ACTION[a]) return ACTION[a];
  const i = a.lastIndexOf(".");
  if (i > 0 && NOUN[a.slice(0, i)] && VERB[a.slice(i + 1)]) return VERB[a.slice(i + 1)] + " " + NOUN[a.slice(0, i)];
  return a;
}
const pretty = (m: string | null) => { if (!m) return ""; try { return JSON.stringify(JSON.parse(m), null, 2); } catch { return m; } };
const day = (ts: number) => fmtDateTime(ts).slice(0, 10);

export default function AuditScreen() {
  const [sp, setSp] = useSearchParams();
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const q = sp.get("q") ?? "";
  const g = sp.get("g") ?? "";
  const [sel, setSel] = useState<AuditRow | null>(null);
  const query = useAdmQuery<Data>("audit", { query: { page } });
  const patch = (o: Record<string, string | null>) => setSp((p) => {
    const n = new URLSearchParams(p);
    for (const [k, v] of Object.entries(o)) { if (v) n.set(k, v); else n.delete(k); }
    return n;
  }, { replace: true });
  const rows = query.data?.rows;
  const groups = useMemo(() => [...new Set((rows ?? []).map((r) => grp(r.action)))], [rows]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => (!g || grp(r.action) === g) && (!s || [actionLabel(r.action), r.action, r.user, r.entity, r.entity_id, r.ip, r.meta].join(" ").toLowerCase().includes(s)));
  }, [rows, q, g]);
  const days = useMemo(() => {
    const m = new Map<string, AuditRow[]>();
    for (const r of shown) { const k = day(r.at); m.set(k, [...(m.get(k) ?? []), r]); }
    return [...m];
  }, [shown]);

  return (
    <Screen title="Nhật ký" back>
      <p className="-mt-1 mb-3 px-1 text-[13px] text-muted">Ai đã làm gì trên trang quản trị. Giờ Việt Nam.</p>
      <SearchBox value={q} onChange={(v) => patch({ q: v })} placeholder="Tìm người hoặc việc đã làm…" />
      {groups.length > 1 && <Seg value={g} onChange={(v) => patch({ g: v })} options={[{ value: "", label: "Tất cả" }, ...groups.map((x) => ({ value: x, label: grpLabel(x) }))]} />}
      <QueryView q={query} skeleton={<SkRows n={8} />} empty={{ when: (d) => !d.rows.length, icon: History, text: "Chưa có hoạt động nào." }}>
        {(d) => (
          <>
            {!shown.length ? <p className="px-1 py-8 text-center text-[14px] text-muted">Không tìm thấy dòng nào.</p> : days.map(([k, list]) => (
              <Group key={k} title={k}>
                <List>{list.map((r) => <Row key={r.id} title={actionLabel(r.action)} sub={r.user ?? "Hệ thống"} right={fmtDateTime(r.at).slice(11)} onClick={() => setSel(r)} />)}</List>
              </Group>
            ))}
            {(page > 1 || d.rows.length === 100) && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Btn icon={ChevronLeft} disabled={page <= 1} onClick={() => patch({ page: page > 2 ? String(page - 1) : null, g: null, q: null })}>Mới hơn</Btn>
                <Btn disabled={d.rows.length < 100} onClick={() => patch({ page: String(page + 1), g: null, q: null })}>Cũ hơn<ChevronRight size={17} /></Btn>
              </div>
            )}
            <p className="mt-3 text-center text-[12px] text-muted">Trang {page}</p>
          </>
        )}
      </QueryView>
      <Sheet open={!!sel} onClose={() => setSel(null)} title={sel ? actionLabel(sel.action) : undefined}>
        {sel && (
          <div className="grid gap-3 p-3.5">
            <dl className="grid gap-2 text-[14px]">
              <Line k="Lúc" v={fmtDateTime(sel.at)} />
              <Line k="Người thực hiện" v={sel.user ?? "Hệ thống"} />
              {sel.entity_id && <Line k="Mã mục" v={(sel.entity ? sel.entity + " · " : "") + sel.entity_id} />}
              {sel.ip && <Line k="Địa chỉ mạng" v={sel.ip} />}
            </dl>
            {sel.meta && (
              <div>
                <div className="mb-1 px-1 text-[13px] font-semibold text-muted">Chi tiết thêm</div>
                <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-fill p-3 text-[12px]">{pretty(sel.meta)}</pre>
              </div>
            )}
          </div>
        )}
      </Sheet>
    </Screen>
  );
}

function Line({ k, v }: { k: string; v: string }) {
  return <div className="flex items-start justify-between gap-3"><dt className="shrink-0 text-muted">{k}</dt><dd className="min-w-0 break-all text-right">{v}</dd></div>;
}
