title: Làm game indie một mình: lộ trình 90 ngày ra bản chơi thử
slug: lam-game-indie-mot-minh-lo-trinh-90-ngay
seo_title: Làm game indie một mình: lộ trình 90 ngày cho người mới
seo_desc: Làm game indie một mình bắt đầu từ đâu? Lộ trình 90 ngày chia theo tuần: chọn phạm vi, vòng lặp cốt lõi, đồ hoạ tạm, chơi thử và phát hành bản đầu.
excerpt: Muốn làm game một mình mà không bỏ dở giữa chừng? Bí quyết không phải học thêm, mà là thu nhỏ phạm vi và có hạn chót. Đây là lộ trình 90 ngày chia theo tuần.
category: game
tags: làm game indie, game dev, godot, người mới, lộ trình
order: 1
cover: Flat vector editorial illustration, wide banner. A young solo game developer at a desk at night, laptop showing a colorful 2D platformer level with a tiny pixel character, sticky notes and a paper calendar on the wall, warm lamp light, purple and teal palette. Absolutely no text, no letters, no logos.
img1: Flat vector illustration of a winding road made of game milestones: a sketchbook, a small pixel character, a controller and a flag at the finish, seen from above, soft pastel colors, clean shapes. Absolutely no text, no letters.
---
**Làm game indie một mình hoàn toàn khả thi nếu bạn làm một game *rất nhỏ* trong một khung thời gian cố định.** Phần lớn game đầu tay bị bỏ dở không phải vì thiếu kỹ năng mà vì phạm vi quá lớn. Lộ trình dưới đây giới hạn trong 90 ngày, mỗi tuần có một kết quả cụ thể bạn chạy thử được.

Mình viết bài này từ chính quá trình làm các game nhỏ (trong đó có [bộ poster Ma Sói](/posters/ma-soi) trên trang này): thứ giúp mình đi đến cuối không phải là công cụ xịn, mà là danh sách việc đủ ngắn để làm hết.

## Trước khi bắt đầu: chọn phạm vi "nhỏ đến mức hơi xấu hổ"

Hãy viết mô tả game của bạn trong **một câu dưới 20 từ**. Nếu không viết được, game đang quá to. Một số quy tắc cắt phạm vi:

1. **Một cơ chế chính** (nhảy, bắn, ghép, kéo thả…). Mọi tính năng khác phải phục vụ cơ chế đó.
2. **Một màn hình chơi**, sau đó mới tính đến nhiều màn.
3. **Không cốt truyện dài, không hệ thống lưu game phức tạp, không chơi mạng** ở game đầu tiên.
4. Thời lượng chơi mục tiêu: **5–10 phút**.

> Mẹo: liệt kê 10 thứ bạn muốn có, rồi gạch 7 thứ. 3 thứ còn lại là game của bạn.

## Lộ trình 90 ngày chia theo tuần

![Lộ trình làm game indie 90 ngày từ ý tưởng tới bản phát hành](IMG1 "Mỗi chặng kết thúc bằng một bản chạy được")

| Tuần | Mục tiêu | Kết quả phải có |
|---|---|---|
| 1–2 | Cài engine, làm theo 1 hướng dẫn chính thức từ đầu đến cuối | Một dự án mẫu chạy được |
| 3–4 | Dựng **vòng lặp cốt lõi** bằng hình khối (ô vuông, hình tròn) | Chơi được 30 giây, có thắng/thua |
| 5–6 | Thêm cảm giác: âm thanh tạm, rung màn hình, hiệu ứng trúng đòn | Bấm nút thấy "đã tay" |
| 7–8 | Đồ hoạ thật: sprite nhân vật, nền, giao diện | Ảnh chụp màn hình đủ đẹp để khoe |
| 9–10 | Cho 5 người chơi thử, ghi lại chỗ họ bối rối | Danh sách 10 lỗi/điểm cần sửa |
| 11–12 | Sửa lỗi, cân bằng độ khó, màn hình bắt đầu/kết thúc | Bản hoàn chỉnh từ đầu đến cuối |
| 13 | Xuất bản web/Android, đăng trang giới thiệu | Đường link người khác chơi được |

Chi tiết cách chọn công cụ ở bài [Chọn engine làm game 2D: Godot, Unity hay web](/blog/chon-engine-lam-game-2d-godot-unity-web).

## Vòng lặp cốt lõi là gì và vì sao phải làm trước đồ hoạ?

Vòng lặp cốt lõi (core loop) là chuỗi hành động người chơi lặp đi lặp lại: *quan sát → quyết định → hành động → nhận phản hồi*. Nếu vòng lặp này không vui khi chỉ là các ô vuông, đồ hoạ đẹp cũng không cứu được.

Cách kiểm tra nhanh: đưa bản chỉ có hình khối cho một người bạn, **không giải thích gì**. Nếu sau 1 phút họ vẫn muốn chơi thêm, bạn đang đi đúng hướng.

## Đồ hoạ khi bạn không phải hoạ sĩ

Bạn không cần vẽ giỏi, bạn cần **nhất quán**:

- Chọn một bảng màu giới hạn (8–16 màu) và dùng cho toàn bộ game.
- Chọn một kích thước ô (16×16 hoặc 32×32 px) và không đổi giữa chừng.
- Ưu tiên hình bóng (silhouette) dễ nhận ra hơn chi tiết.

Bài [Pixel art cho người mới](/blog/pixel-art-cho-nguoi-moi) đi sâu vào bảng màu, kích thước sprite và các lỗi thường gặp.

## Những cái bẫy làm game dừng giữa chừng

- **Viết lại từ đầu** vì "code xấu quá". Code xấu mà chạy được vẫn tốt hơn code đẹp chưa xong.
- **Tự viết engine** cho game đầu tiên. Hãy dùng engine có sẵn; tự viết engine là một dự án khác.
- **Học thêm khoá mới** thay vì làm tiếp. Chỉ học đúng thứ bạn đang bị kẹt.
- **Không có hạn chót**. Viết ngày phát hành lên lịch và nói với ai đó.

## Phát hành bản đầu tiên ở đâu?

Với game nhỏ, đơn giản nhất là bản **chơi trên trình duyệt**: người chơi bấm link là chơi, không cần cài. Các nền tảng cho phép đăng game miễn phí như [itch.io](https://itch.io) rất hợp để nhận góp ý sớm. Sau đó, nếu game có người chơi lại, mới tính tới Android/iOS hoặc Steam.

## Câu hỏi thường gặp

### Làm game đầu tiên một mình mất bao lâu?
Với phạm vi nhỏ (một cơ chế, một màn, 5–10 phút chơi), khoảng 2–3 tháng làm buổi tối là hợp lý. Game càng to thì thời gian tăng nhanh hơn nhiều so với cảm giác ban đầu.

### Có cần giỏi vẽ mới làm game được không?
Không. Bạn có thể dùng hình khối để làm gameplay trước, sau đó dùng pixel art đơn giản với bảng màu giới hạn, hoặc tài nguyên miễn phí có giấy phép rõ ràng.

### Nên học lập trình hay học engine trước?
Học engine bằng cách làm một dự án mẫu hoàn chỉnh, và học lập trình ngay trong quá trình đó. Học lý thuyết tách rời quá lâu dễ làm mất động lực.

### Làm game một mình có kiếm được tiền không?
Có thể, nhưng game đầu tiên nên được xem là bài học hoàn thành sản phẩm. Thu nhập thường đến từ các game sau, khi bạn đã có kinh nghiệm phát hành và một nhóm người chơi theo dõi.
