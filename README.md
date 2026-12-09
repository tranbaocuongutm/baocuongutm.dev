# baocuongutm.dev — CMS

Trang cá nhân + CMS của Trần Bảo Cường, chạy toàn bộ trên Cloudflare Workers.

| Lớp | Công nghệ |
|---|---|
| Router & SSR | React Router 8 (framework mode, middleware), chạy trong Worker |
| Dữ liệu | D1 `baocuongutm_cms` (SQL, `migrations/`), R2 `baocuongutm-media` (ảnh/tệp, phục vụ tại `/media/*`) |
| State | Redux Toolkit (UI, trình soạn, toast) · TanStack Query (dữ liệu tương tác ở admin) |
| Giao diện | Tailwind 4 + theme lưu trong D1 (CSS vars chèn từ server) · rough.js cho nét vẽ tay |
| AI | Workers AI (`AI` binding): viết nháp, dịch, SEO, tóm tắt/soạn tin CRM · API token + `llms.txt` cho AI agent |

## Tính năng

- **Trang công khai song ngữ**: `/` (vi), `/en` (en); blog, trang tĩnh `/p/:slug`, bộ poster `/posters/:slug`, form liên hệ → CRM. SEO: canonical, hreflang, JSON-LD, `sitemap.xml`, `rss.xml?lang=`, `llms.txt`.
- **Quản trị `/admin`** (bảo vệ bằng middleware phía server): bài viết đa ngôn ngữ (nháp → duyệt → hẹn giờ → đăng, lịch sử sửa, tag, chuyên mục, ảnh bìa), poster (soạn lớp JSON có xem trước), thư viện media R2 (kéo thả), CRM (danh bạ, pipeline kéo thả, hoạt động/nhắc việc, deal, AI tóm tắt), theme, bật/tắt module, người dùng & vai trò, cài đặt hồ sơ, API token, nhật ký.
- **Bảo mật**: mật khẩu PBKDF2-SHA256 100k vòng, phiên lưu băm trong D1 (cookie HttpOnly/SameSite), khoá sau 8 lần sai/15 phút, chặn CSRF theo Origin, phân quyền 6 vai trò (`app/lib/perms.ts`), audit log, header bảo mật, `noindex` cho admin/API.
- **API `/api/v1`** cho AI agent/tích hợp: đọc bài công khai không cần khoá; ghi bằng `Authorization: Bearer bc_…` theo phạm vi (`content:*`, `crm:*`, `media:write`, `ai:use`). Mô tả: `GET /api/v1`.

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

Trang tĩnh cũ được giữ ở `legacy-assets/` để tham khảo.
