# baocuongutm.dev

Trang của Trần Bảo Cường: 10 poster 4:5 cuộn ngang quảng bá Ma Sói (Đế Chế Vỉa Hè Online) — rừng mới và boss. Hình lấy từ dự án ~/ma-soi.

- Nội dung: thư mục `public/` (HTML/CSS thuần, không cần build)
- Hosting: Cloudflare Workers (static assets), worker `baocuongutm`, tên miền https://baocuongutm.dev

## Deploy

Chạy cục bộ trên máy đã đăng nhập `wrangler`:

```bash
npm run setup     # một lần: bật hook, từ giờ git push lên main sẽ tự deploy
git push          # deploy rồi mới đẩy lên GitHub
npm run deploy    # deploy tay, không cần push
npm run dev       # xem thử ở máy
```

Bỏ qua deploy một lần: `SKIP_DEPLOY=1 git push`.
