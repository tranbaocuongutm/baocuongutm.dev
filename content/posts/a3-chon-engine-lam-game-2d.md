title: Chọn engine làm game 2D: Godot, Unity hay làm game web?
slug: chon-engine-lam-game-2d-godot-unity-web
seo_title: Chọn engine làm game 2D: Godot, Unity hay game web?
seo_desc: So sánh Godot, Unity và làm game web (Phaser, PixiJS) cho game 2D: chi phí, độ khó, nền tảng phát hành, máy yếu. Kèm cách chọn theo mục tiêu của bạn.
excerpt: Không có engine "tốt nhất", chỉ có engine hợp mục tiêu. Bảng so sánh Godot, Unity và game web theo chi phí, độ khó, nền tảng phát hành — và câu hỏi giúp bạn quyết trong 5 phút.
category: game
tags: godot, unity, game engine, phaser, game 2d
order: 3
cover: Flat vector editorial illustration, wide banner. Three doors side by side in a bright hallway, each door opening to a different small 2D game world (a forest platformer, a space shooter, a puzzle board), a tiny developer character standing in front choosing, pastel palette. Absolutely no text, no letters, no logos.
img1: Flat vector illustration of a balance scale weighing a small game controller against a stack of books and a laptop, soft blue and orange palette, clean minimal style. Absolutely no text, no letters.
---
**Nếu bạn làm game 2D đầu tay và muốn miễn phí, nhẹ, dễ học: chọn Godot. Nếu bạn nhắm tới việc đi làm ở studio hoặc cần kho tài nguyên khổng lồ: chọn Unity. Nếu bạn đã biết JavaScript và muốn người chơi bấm link là chơi: làm game web với Phaser hoặc PixiJS.** Phần còn lại của bài giúp bạn kiểm tra lựa chọn đó với hoàn cảnh của mình.

## Bảng so sánh nhanh

| Tiêu chí | Godot 4 | Unity | Game web (Phaser / PixiJS) |
|---|---|---|---|
| Chi phí | Miễn phí, mã nguồn mở (MIT) | Có gói miễn phí, điều kiện theo doanh thu — xem điều khoản hiện hành | Miễn phí, mã nguồn mở |
| Ngôn ngữ | GDScript (giống Python), C# | C# | JavaScript / TypeScript |
| Dung lượng cài đặt | Rất nhẹ (vài trăm MB) | Nặng (vài GB) | Chỉ cần trình duyệt + trình soạn code |
| Mạnh nhất ở | Game 2D, máy cấu hình thấp | Hệ sinh thái, tài liệu, việc làm | Chia sẻ tức thì, tích hợp website |
| Xuất bản | PC, Android, iOS, web | Gần như mọi nền tảng | Web; bọc thành app nếu cần |
| Máy yếu | Rất hợp | Hơi nặng | Hợp |

![Cân nhắc lựa chọn engine giữa chi phí học và mục tiêu dự án](IMG1 "Chọn theo mục tiêu, không theo trào lưu")

## Năm câu hỏi giúp bạn quyết trong 5 phút

1. **Mục tiêu là gì?** Làm cho vui/học → Godot hoặc web. Xin việc studio → Unity đang phổ biến hơn trong tin tuyển dụng.
2. **Bạn đã biết ngôn ngữ nào?** Biết JavaScript → game web đi nhanh nhất. Biết C# → Unity hoặc Godot (C#). Chưa biết gì → GDScript dễ đọc.
3. **Người chơi ở đâu?** Muốn chia sẻ qua Facebook/Zalo và chơi ngay → web. Muốn lên kho ứng dụng → Godot/Unity.
4. **Máy bạn mạnh đến đâu?** Laptop văn phòng, không card rời → Godot hoặc web.
5. **Game 2D hay 3D?** Bài này nói về 2D; với 3D phức tạp, cân nhắc kỹ hơn.

## Khi nào nên chọn Godot

- Game 2D, đặc biệt là pixel art (hệ thống node rõ ràng, chế độ hiển thị điểm ảnh tốt).
- Bạn muốn **không phụ thuộc điều khoản thương mại** của công ty nào.
- Bạn thích công cụ khởi động nhanh, dự án nhỏ gọn.

Điểm cần biết: kho tài nguyên và hướng dẫn ít hơn Unity, một số dịch vụ (quảng cáo, thanh toán trong ứng dụng) cần plugin cộng đồng. Tham khảo [tài liệu chính thức của Godot](https://docs.godotengine.org/).

## Khi nào nên chọn Unity

- Bạn nhắm tới việc đi làm trong ngành; nhiều studio vẫn dùng Unity.
- Cần **Asset Store** và nhiều SDK có sẵn (quảng cáo, phân tích, mạng xã hội).
- Dự án có thể mở rộng sang 3D.

Điểm cần biết: công cụ nặng hơn, và nên đọc kỹ điều khoản cấp phép hiện hành trước khi thương mại hoá.

## Khi nào nên làm game web

- Bạn là lập trình viên web; tận dụng ngay kiến thức sẵn có.
- Muốn game **nằm ngay trong website** (như các trang mini-game, game quảng bá cho quán cà phê…).
- Game nhẹ, phiên chơi ngắn.

Điểm cần biết: hiệu năng phụ thuộc trình duyệt; cần tối ưu kỹ cho điện thoại yếu — xem [tối ưu đồ hoạ game 2D cho điện thoại](/blog/toi-uu-do-hoa-game-2d-dien-thoai-yeu).

## Đừng mắc kẹt ở bước chọn công cụ

Kỹ năng cốt lõi — vòng lặp game, cảm giác điều khiển, thiết kế màn chơi — **chuyển được giữa các engine**. Chọn một cái, làm xong một game nhỏ theo [lộ trình 90 ngày](/blog/lam-game-indie-mot-minh-lo-trinh-90-ngay), rồi hẵng đánh giá lại.

## Câu hỏi thường gặp

### Godot có thật sự miễn phí khi bán game không?
Có. Godot dùng giấy phép MIT: bạn dùng miễn phí, kể cả cho game thương mại, không trả phí bản quyền. Chỉ cần giữ thông báo giấy phép theo yêu cầu.

### Người mới nên học Godot hay Unity?
Nếu mục tiêu là làm ra game 2D đầu tiên nhanh và nhẹ, Godot thường dễ bắt đầu hơn. Nếu mục tiêu là xin việc ở studio, học Unity có lợi thế về tuyển dụng.

### Game web có chơi được trên điện thoại không?
Có, nếu bạn thiết kế điều khiển cảm ứng và tối ưu đồ hoạ. Game web nhẹ chạy tốt trên trình duyệt di động hiện đại.

### Có nên tự viết engine riêng?
Không nên cho game đầu tiên. Tự viết engine là một dự án lớn riêng biệt và thường làm game chính bị dừng lại.
