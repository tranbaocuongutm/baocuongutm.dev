# Phương pháp nội dung SEO & AI-SEO — baocuongutm.dev

Tài liệu này giải thích *vì sao* 10 bài đầu tiên được viết như vậy, để các bài sau làm theo cùng một quy trình.

## 1. Hai nhóm người đọc (persona)

| | **A. Người làm game & đồ hoạ** | **B. Người bán cà phê** |
|---|---|---|
| Họ là ai | Sinh viên IT/mỹ thuật, dev web muốn làm game, người làm game indie một mình | Người sắp mở hoặc mới mở quán nhỏ, xe cà phê mang đi, chủ quán muốn tăng doanh thu |
| Việc cần làm (JTBD) | "Làm ra một game *chạy được* mà không bỏ dở giữa chừng" | "Bỏ tiền ra mà không lỗ, có khách quay lại" |
| Nỗi sợ chính | Học mãi không ra sản phẩm; chọn sai công cụ; đồ hoạ trông nghiệp dư; game giật trên máy yếu | Mất vốn; định giá sai (bán đông vẫn lỗ); quán vắng; thủ tục rắc rối |
| Lúc tìm kiếm | Tối muộn, sau giờ học/làm; trên điện thoại hoặc laptop | Lúc đang tính toán (Excel/giấy), lúc đi xem mặt bằng — chủ yếu trên điện thoại |
| Cách họ gõ | "bắt đầu từ đâu", "cho người mới", "có nên… hay…", "tại sao game bị…", "cách làm hiệu ứng…" | "cần bao nhiêu vốn", "cách tính giá vốn", "bao nhiêu ly/ngày thì hoà vốn", "có cần giấy phép không", "làm sao để lên Google Maps" |
| Họ tin ai | Người *đã làm ra* game, có code chạy được, có ảnh trước/sau | Người *đang đứng quầy*, có bảng tính, dám nói con số và rủi ro |

## 2. Nguyên tắc đánh vào tâm lý & hành vi (không câu khách rẻ tiền)

1. **Trả lời ngay trong 2–3 câu đầu** (BLUF). Người tìm kiếm muốn biết "có đáng đọc tiếp không"; Google và trợ lý AI cũng ưu tiên trích đoạn trả lời thẳng.
2. **Giảm nỗi sợ bằng con số & công thức** người đọc tự tính lại được (giá vốn, điểm hoà vốn, ngân sách draw call). Mọi ví dụ số đều ghi rõ là *giả định*.
3. **Phạm vi nhỏ, thắng nhanh**: mỗi bài kết thúc bằng một việc làm được ngay trong 1 buổi (checklist, đoạn code, bảng tính). Hiệu ứng "tiến bộ nhìn thấy được" giữ chân người đọc và tạo lý do quay lại.
4. **Nói thật về giới hạn**: khi nào *không nên* làm (không nên mở quán nếu…, không nên tự viết engine nếu…). Sự thẳng thắn tăng niềm tin (E-E-A-T: Experience, Expertise, Authoritativeness, Trust).
5. **Ngôn ngữ của người đọc**: dùng đúng từ họ gõ ("hoà vốn", "ly", "giật lag", "sprite bị mờ"), tránh thuật ngữ khi chưa giải thích.
6. **Cầu nối hai nhóm**: tác giả vừa làm game vừa vận hành quán → bài có góc nhìn riêng (ví dụ áp dụng tư duy "vòng lặp game" vào trải nghiệm khách ở quán) — thứ mà bài tổng hợp không có.

## 3. Bản đồ từ khoá theo ý định tìm kiếm

| Bài | Từ khoá chính | Ý định | Câu hỏi phụ (đưa vào FAQ) |
|---|---|---|---|
| A1 | làm game indie một mình | Thông tin → kế hoạch | bao lâu thì xong game đầu tiên, có cần giỏi vẽ không |
| A2 | pixel art cho người mới | Học kỹ năng | kích thước sprite chuẩn, bảng màu bao nhiêu màu |
| A3 | chọn engine làm game 2D (Godot/Unity/web) | So sánh → quyết định | Godot có miễn phí không, web game có chạy điện thoại không |
| A4 | shader 2D Godot | Làm theo hướng dẫn | shader là gì, có làm chậm game không |
| A5 | tối ưu game 2D điện thoại | Giải quyết lỗi | vì sao game bị giật, draw call bao nhiêu là nhiều |
| B1 | mở quán cà phê nhỏ cần bao nhiêu vốn | Thông tin → tính toán | bao nhiêu ly/ngày hoà vốn, vốn lưu động bao lâu |
| B2 | cách tính giá vốn ly cà phê | Công cụ | food cost bao nhiêu % là hợp lý |
| B3 | thiết kế menu quán cà phê | Tối ưu doanh thu | menu nên có bao nhiêu món |
| B4 | marketing quán cà phê Google Maps | Tăng khách | làm sao lên top Google Maps, đánh giá giả có sao không |
| B5 | mở xe cà phê mang đi | Thông tin → kế hoạch | cần giấy phép gì, đặt xe ở đâu |

Mỗi cụm có một **bài trụ** (A1, B1) và các bài vệ tinh liên kết qua lại → Google hiểu website có chiều sâu chủ đề (topical authority).

## 4. Khuôn bài chuẩn (CMS chấm điểm tự động trong trình soạn — mục "SEO & AI")

- Tiêu đề 30–65 ký tự, có từ khoá ở đầu; mô tả 70–160 ký tự, có lợi ích cụ thể.
- Slug không dấu, ngắn.
- Đoạn mở đầu trả lời ngay câu hỏi chính.
- ≥ 3 mục `##` (tạo mục lục + neo # để Google/AI trích đúng đoạn).
- Bảng / danh sách đánh số cho dữ liệu so sánh (dễ lên đoạn trích nổi bật).
- Ảnh bìa 1200×630 (hiển thị đẹp khi chia sẻ Facebook/Zalo) + ảnh minh hoạ có alt mô tả.
- Liên kết nội bộ tới bài cùng cụm + ít nhất 1 nguồn chính thức bên ngoài.
- Kết bài bằng mục `## Câu hỏi thường gặp` với các câu `###` → tự sinh FAQPage JSON-LD.

## 5. Hạ tầng kỹ thuật đã bật

- JSON-LD `@graph`: BlogPosting (wordCount, hasPart theo mục lục, speakable), BreadcrumbList, FAQPage, Person (tác giả + mạng xã hội), WebSite, CollectionPage cho /blog.
- Meta: canonical, hreflang vi/en/x-default, Open Graph + article:*, Twitter card, `max-image-preview:large`.
- `sitemap.xml` có hreflang + sitemap ảnh; `robots.txt` mở cho Googlebot, Bingbot, Cốc Cốc, GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot…; `llms.txt` + `llms-full.txt` (toàn văn Markdown cho AI); RSS toàn văn.
- IndexNow: tự báo Bing/Yandex/Naver/Seznam mỗi khi đăng/sửa bài; nút "Gửi toàn bộ URL" trong Cài đặt.
- Google: cần xác minh trong Search Console (dán mã vào Cài đặt → SEO) rồi gửi `https://baocuongutm.dev/sitemap.xml`.

## 6. Đo lường & lặp lại (sau 4–8 tuần)

1. Search Console → Hiệu suất: lọc theo trang, xem truy vấn thật người dùng gõ.
2. Truy vấn có hiển thị cao nhưng CTR thấp → viết lại tiêu đề/mô tả.
3. Truy vấn mới chưa có bài → thêm mục vào bài cũ (cập nhật `updated_at`) hoặc viết bài vệ tinh mới.
4. Bài ở vị trí 8–20 → bổ sung ví dụ, bảng, FAQ; thêm liên kết nội bộ từ bài mạnh.

> Lưu ý trung thực: chưa có công cụ đo lưu lượng từ khoá trả phí trong dự án; bản đồ từ khoá ở trên dựa trên phân tích ý định tìm kiếm và các trang đang xếp hạng (tháng 12/2026). Dữ liệu Search Console sau khi xác minh sẽ là nguồn chính xác nhất để chỉnh tiếp.
