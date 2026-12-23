# baocuongutm.dev — CMS trên Cloudflare Workers

React Router 8 (SSR) + Cloudflare Workers (worker `baocuongutm`), D1 `baocuongutm_cms`, R2 `MEDIA`, Workers AI, Email.

## Lệnh
- `npm run dev` — chạy local (D1/R2 giả lập trong `.wrangler/`)
- `npx react-router typegen && npx tsc -b` — kiểm kiểu (bắt buộc trước khi commit; `tsc --noEmit` không kiểm tệp nào vì tsconfig gốc chỉ có references)
- `npm run build` — build
- Migration mới: thêm `migrations/00NN_ten.sql`, chạy `npm run db:migrate:local`

## Phát hành
- Chỉ một nhánh `main`. Push lên `main` → GitHub Actions (`.github/workflows/ci.yml`) typecheck, build, áp migration D1 remote rồi `wrangler deploy`.
- Trên máy local, hook `.githooks/pre-push` cũng tự migrate + deploy (bỏ qua: `SKIP_DEPLOY=1 git push`).
- Phiên Claude Code trên cloud: `scripts/cloud-setup.sh` tự cài phụ thuộc, tạo `.dev.vars`, typegen, migrate local. Cloud không có quyền Cloudflare — deploy đi qua GitHub Actions khi push.

## Quy tắc
- Giao diện tiếng Việt, mobile-first; select trên điện thoại là bottom sheet, có ô tìm khi > 5 dòng.
- Thời gian hiển thị theo giờ Việt Nam (UTC+7), xem `app/lib/time.ts`, `app/lib/vn-when.ts`.
- Không in/ghi token, mật khẩu, `.dev.vars`. Không xoá dữ liệu thật trên D1 remote khi chưa hỏi.
- Không thêm dòng attribution vào commit.

## Bản đồ nhanh
- `workers/app.ts` — fetch (CSRF, header bảo mật, cache trang), `scheduled` cron 5 phút
- `app/lib/telegram.server.ts` — API Telegram, cấu hình bot (`mutateTg` ghi nguyên tử)
- `app/lib/telegram-bot.server.ts` — logic bot (lệnh, nút, AI trợ lý, luồng trả lời)
- `app/routes/admin/tg-app.tsx` + `app/routes/api/tg-app.ts` — Mini App quản trị (xác thực initData)
- `app/lib/ai.server.ts`, `app/lib/ai-models.ts` — Workers AI, danh mục mô hình
