# baocuongutm.dev — CMS

Trang cá nhân + CMS của Trần Bảo Cường, chạy toàn bộ trên Cloudflare Workers.

| Lớp | Công nghệ |
|---|---|
| Router & SSR | React Router 8 (framework mode, middleware), chạy trong Worker |
| Dữ liệu | D1 `baocuongutm_cms` (SQL, `migrations/`), R2 `baocuongutm-media` (ảnh/tệp, phục vụ tại `/media/*`) |
| State | Redux Toolkit (UI, trình soạn, toast) · TanStack Query (dữ liệu tương tác ở admin) |
| Giao diện | Tailwind 4 (token màu theo theme lưu trong D1, chèn từ server) · rough.js **chỉ** cho khối minh hoạ vẽ tay |
| Email | Cloudflare Email Service: Email Routing → `email()` handler (thư đến vào CRM) · `send_email` binding (báo lead, trả lời khách) |
| AI | Workers AI (`AI` binding): viết nháp, dịch, SEO, tóm tắt/soạn tin CRM · API token + `llms.txt` cho AI agent |

## Tính năng

- **Trang công khai song ngữ**: `/` (vi), `/en` (en); blog, trang tĩnh `/p/:slug`, bộ poster `/posters/:slug`, form liên hệ → CRM. SEO: canonical, hreflang, JSON-LD, `sitemap.xml`, `rss.xml?lang=`, `llms.txt`.
- **Quản trị `/admin`** (bảo vệ bằng middleware phía server): bài viết đa ngôn ngữ (nháp → duyệt → hẹn giờ → đăng, lịch sử sửa, tag, chuyên mục, ảnh bìa), poster (soạn lớp JSON có xem trước), thư viện media R2 (kéo thả), CRM (danh bạ, pipeline kéo thả, hoạt động/nhắc việc, deal, AI tóm tắt), theme, bật/tắt module, người dùng & vai trò, cài đặt hồ sơ, API token, nhật ký.
- **Bảo mật**: mật khẩu PBKDF2-SHA256 100k vòng, phiên lưu băm trong D1 (cookie HttpOnly/SameSite), khoá sau 8 lần sai/15 phút, chặn CSRF theo Origin, phân quyền 6 vai trò (`app/lib/perms.ts`), audit log, header bảo mật, `noindex` cho admin/API.
- **API `/api/v1`** cho AI agent/tích hợp: đọc bài công khai không cần khoá; ghi bằng `Authorization: Bearer bc_…` theo phạm vi (`content:*`, `crm:*`, `media:write`, `ai:use`). Mô tả: `GET /api/v1`.

- **Trang dựng bằng khối**: trang chủ + trang con lồng nhau, chọn trang chủ, phiên bản xuất bản/khôi phục, thư viện khối dùng chung, extension có phiên bản.
- **Email Worker** (`/admin/inbox`): thư gửi tới tên miền vào Hộp thư + tự tạo/ghép khách CRM, chống trùng, lọc thư tự động/rác, chuyển tiếp, tự trả lời; báo lead mới; trả lời khách từ Hộp thư hoặc trang khách CRM (giữ luồng `In-Reply-To`).

## Chạy ở máy

```bash
npm install
cp .dev.vars.example .dev.vars          # đặt SESSION_SECRET ngẫu nhiên
npm run db:migrate:local
npm run admin:create                    # tạo owner cục bộ (hỏi email + mật khẩu)
npm run seed:posters                    # nạp 10 poster Ma Sói (ảnh → R2 cục bộ)
npm run dev                             # http://localhost:5173  ·  /admin
```

## Lên Cloudflare (lần đầu)

```bash
npx wrangler secret put SESSION_SECRET  # dán chuỗi ngẫu nhiên dài (openssl rand -hex 32)
npm run db:migrate:remote
npm run admin:create -- --remote        # tài khoản owner thật
npm run seed:posters -- --remote
npm run deploy
```

Sau đó: `npm run setup` một lần để bật hook — mỗi `git push` lên `main` sẽ áp migration D1 rồi build + deploy. Bỏ qua: `SKIP_DEPLOY=1 git push`.

### Bật Email Worker

```bash
npx wrangler email sending enable baocuongutm.dev     # cho phép gửi từ @baocuongutm.dev (thêm bản ghi DNS SPF/DKIM)
npx wrangler email routing enable baocuongutm.dev     # nhận thư
# Dashboard → Email Routing → Routing rules: hello@baocuongutm.dev → Send to Worker "baocuongutm"
# (tuỳ chọn) xác minh địa chỉ chuyển tiếp: npx wrangler email routing addresses create ban@gmail.com
```

Rồi vào `/admin/extensions` → **Email Worker** → bật và điền địa chỉ gửi, email nhận thông báo.
Thử nhận thư ở máy: `curl -X POST 'http://localhost:5173/cdn-cgi/handler/email?from=a@example.com&to=hello@baocuongutm.dev' --data-binary @thu.eml`.

Trang tĩnh cũ được giữ ở `legacy-assets/` để tham khảo.

## Quy ước giao diện (bắt buộc)

- **Mobile-first, nhẹ**: thiết kế cho màn 375px trước; vùng chạm ≥ 44px; chữ ô nhập 16px trên điện thoại (iOS không tự phóng to); tôn trọng `safe-area-inset`.
- **Không dùng `<select>` gốc.** Luôn dùng `Select` từ `~/components/ui`:
  - Điện thoại / màn hình nhỏ → **bottom sheet**; máy tính → danh sách thả xuống, điều khiển bằng phím.
  - **Hơn 5 lựa chọn → có ô tìm kiếm** (bỏ dấu tiếng Việt).
  - Dùng trong `<Form>` như select thường: `name`, `defaultValue`, `required`; hoặc điều khiển bằng `value` + `onChange`.
- Bảng dữ liệu dùng class `.table`; thêm `data-label` cho từng ô để trên điện thoại bảng thành thẻ.
- Trang công khai không tải zod, marked, React Query; Markdown được dựng sẵn trên máy chủ; rough.js chỉ tải khi trang có khối minh hoạ.
