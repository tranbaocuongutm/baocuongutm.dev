import { useLoaderData, useSearchParams } from "react-router";
import type { Route } from "./+types/audit";
import { requirePerm } from "~/lib/auth.server";
import { all, db } from "~/lib/db.server";
import { PageHead, fmtDate } from "~/components/admin/ui";
import { Icon } from "~/components/admin/icons";

export async function loader({ request, context }: Route.LoaderArgs) {
  requirePerm(context, "audit.read");
  const page = Math.max(1, Number(new URL(request.url).searchParams.get("page")) || 1);
  const rows = await all<{ id: number; action: string; entity: string | null; entity_id: string | null; meta: string | null; ip: string | null; at: number; user: string | null }>(db(context),
    "SELECT a.*, u.name user FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 100 OFFSET ?", (page - 1) * 100);
  return { rows, page };
}
export const meta = () => [{ title: "Nhật ký — CMS" }];
// Tên hành động kỹ thuật thành câu tiếng Việt. Không có trong bảng thì dựng từ "đối tượng + động từ", không dựng được thì giữ nguyên.
const ACTION_LABEL: Record<string, string> = {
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
function actionLabel(a: string) {
  if (ACTION_LABEL[a]) return ACTION_LABEL[a];
  const i = a.lastIndexOf(".");
  if (i > 0 && NOUN[a.slice(0, i)] && VERB[a.slice(i + 1)]) return `${VERB[a.slice(i + 1)]} ${NOUN[a.slice(0, i)]}`;
  return a;
}

export default function Audit() {
  const { rows, page } = useLoaderData<typeof loader>();
  const [, setSp] = useSearchParams();
  return (
    <>
      <PageHead title="Nhật ký" />
      <p className="-mt-3 mb-3 text-sm text-muted">Ai đã làm gì trên trang quản trị.</p>
      <ul className="card divide-y divide-dashed">
        {rows.map((r) => (
          <li key={r.id} className="p-3 sm:px-4">
            <div className="min-w-0 break-words font-semibold">{actionLabel(r.action)}</div>
            <div className="min-w-0 truncate text-xs text-muted">{r.user ?? "Hệ thống"} · {fmtDate(r.at)}</div>
            {(r.ip || r.meta || r.entity_id) && (
              <details className="text-xs text-muted">
                <summary className="flex min-h-11 cursor-pointer items-center sm:min-h-8">Xem thêm</summary>
                <div className="grid gap-1 pb-1 break-all">
                  {r.entity_id && <div>Mã mục: {r.entity_id}</div>}
                  {r.ip && <div>Địa chỉ mạng: {r.ip}</div>}
                  {r.meta && <div>{r.meta}</div>}
                </div>
              </details>
            )}
          </li>
        ))}
        {!rows.length && <li className="p-4 text-sm text-muted">Chưa có gì.</li>}
      </ul>
      <div className="flex flex-wrap gap-2 mt-3 sm:mt-4">
        {page > 1 && <button className="btn min-h-11" onClick={() => setSp({ page: String(page - 1) })}><Icon name="back" size={15} /> Mới hơn</button>}
        {rows.length === 100 && <button className="btn min-h-11" onClick={() => setSp({ page: String(page + 1) })}>Cũ hơn <Icon name="next" size={15} /></button>}
      </div>
    </>
  );
}
