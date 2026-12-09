title: Pixel art cho người mới: bảng màu, kích thước sprite và 7 lỗi hay gặp
slug: pixel-art-cho-nguoi-moi
seo_title: Pixel art cho người mới: bảng màu, sprite và 7 lỗi hay gặp
seo_desc: Hướng dẫn pixel art cho người mới làm game: chọn kích thước sprite, bảng màu giới hạn, cài đặt để ảnh không bị mờ và 7 lỗi khiến game trông nghiệp dư.
excerpt: Pixel art đẹp không cần vẽ giỏi, cần đúng vài quy tắc: kích thước cố định, bảng màu giới hạn, và hiển thị không bị mờ. Bài này đi từng bước, kèm 7 lỗi người mới hay mắc.
category: game
tags: pixel art, đồ hoạ game, sprite, bảng màu, người mới
order: 2
cover: Flat vector editorial illustration, wide banner. A drawing tablet and a monitor showing a large pixel art character sprite on a grid canvas, color swatches floating around like small squares, cozy studio desk, soft teal and coral palette. Absolutely no text, no letters, no logos.
img1: Clean illustration comparing a tiny pixel art knight sprite on a visible square grid next to a limited color palette of eight swatches, flat design, light background. Absolutely no text, no letters, no numbers.
---
**Để bắt đầu pixel art cho game, bạn chỉ cần ba quyết định: một kích thước sprite cố định (thường 16×16 hoặc 32×32 px), một bảng màu 8–16 màu, và cài đặt hiển thị "nearest" để ảnh không bị mờ.** Giữ đúng ba điều này, game của bạn sẽ trông gọn gàng ngay cả khi nét vẽ còn đơn giản.

## Chọn kích thước sprite: 16, 32 hay 64 px?

| Kích thước | Hợp với | Ưu điểm | Nhược điểm |
|---|---|---|---|
| 16×16 | Game nhiều ô, nhân vật nhỏ | Vẽ nhanh, ít lỗi | Khó thể hiện biểu cảm |
| 32×32 | Hầu hết game 2D đầu tay | Cân bằng chi tiết và tốc độ | Hoạt hình tốn công hơn |
| 64×64 | Nhân vật lớn, game đối kháng | Chi tiết, biểu cảm rõ | Rất tốn thời gian, dễ lệch phong cách |

Lời khuyên: chọn **32×32** cho nhân vật chính, nền dùng ô (tile) cùng kích thước. Quan trọng nhất là *mọi thứ cùng một tỉ lệ điểm ảnh*: đừng phóng một sprite 16 px lên gấp đôi rồi đặt cạnh sprite 32 px gốc.

![Sprite pixel art trên lưới ô vuông cạnh bảng màu 8 màu](IMG1 "Một sprite, một lưới, một bảng màu")

## Bảng màu giới hạn: vì sao ít màu lại đẹp hơn?

Giới hạn màu buộc bạn dùng màu có chủ đích, nên cả game trông thống nhất. Cách làm đơn giản:

1. Lấy một bảng màu có sẵn (ví dụ trên [Lospec Palette List](https://lospec.com/palette-list)), 8–16 màu.
2. Mỗi vật thể dùng **3 sắc độ**: tối – trung – sáng, cộng thêm viền.
3. Bóng đổ nên **ngả sang màu lạnh hơn** (xanh/tím) thay vì chỉ tối đi; vùng sáng ngả ấm hơn. Đây gọi là *hue shifting*, giúp màu sống động.

## Công cụ vẽ

- **Aseprite** (trả phí, rất phổ biến): có lớp, hoạt hình theo khung, xuất sprite sheet.
- **LibreSprite** hoặc **Pixelorama**: miễn phí, đủ cho người mới.
- Trên máy tính bảng: Pixquare, Resprite.

Công cụ không quan trọng bằng thói quen: luôn vẽ ở **kích thước thật**, phóng to khung nhìn chứ không phóng to ảnh.

## Cài đặt để pixel art không bị mờ trong game

Đây là lỗi phổ biến nhất: ảnh nét căng trong phần mềm vẽ nhưng vào game lại mờ nhoè. Nguyên nhân là engine làm mượt ảnh (lọc tuyến tính) khi phóng to.

- **Godot 4**: Project Settings → Rendering → Textures → *Default Texture Filter* = **Nearest**. Nên bật thêm chế độ co giãn theo số nguyên (integer scaling) để điểm ảnh không bị méo.
- **Web (canvas/CSS)**: dùng `image-rendering: pixelated;` và tắt làm mượt ảnh của canvas.
- Chọn độ phân giải gốc nhỏ (ví dụ 320×180 hoặc 640×360) rồi phóng lên màn hình theo bội số nguyên.

## 7 lỗi khiến pixel art trông nghiệp dư

1. **Trộn nhiều tỉ lệ điểm ảnh** trong cùng một khung hình.
2. **Quá nhiều màu**, nhất là màu chuyển sắc tự động (gradient).
3. **Viền đen dày quanh mọi thứ** — thử viền tối cùng tông màu của vật.
4. **"Pillow shading"**: tô bóng đều từ ngoài vào trong như cái gối, không theo hướng sáng.
5. **Đường "răng cưa" lộn xộn**: đường chéo nên đi theo nhịp đều (1-1, 2-1, 3-1…).
6. **Ảnh bị mờ** do lọc texture (xem phần cài đặt ở trên).
7. **Nhân vật hoà vào nền**: nền nên ít tương phản hơn nhân vật; kiểm tra bằng cách nhìn ảnh ở dạng đen trắng.

## Luyện tập 30 phút mỗi ngày

Mỗi ngày vẽ **một vật nhỏ 16×16** (cái cốc, quả táo, chìa khoá) bằng đúng một bảng màu. Sau 30 ngày bạn có 30 tài nguyên dùng được cho game, và tay đã quen nhịp điểm ảnh. Khi đã có tài nguyên, xem tiếp cách ghép chúng vào [lộ trình làm game 90 ngày](/blog/lam-game-indie-mot-minh-lo-trinh-90-ngay).

## Câu hỏi thường gặp

### Kích thước sprite chuẩn cho game 2D là bao nhiêu?
Không có chuẩn duy nhất. 32×32 px là lựa chọn cân bằng cho nhân vật; 16×16 phù hợp game nhiều ô nhỏ. Điều quan trọng là giữ cùng một tỉ lệ điểm ảnh cho toàn bộ game.

### Pixel art nên dùng bao nhiêu màu?
Người mới nên bắt đầu với 8–16 màu cho cả game. Ít màu giúp phong cách thống nhất và vẽ nhanh hơn.

### Vì sao pixel art bị mờ khi đưa vào game?
Do engine làm mượt texture khi phóng to. Hãy đặt bộ lọc texture về Nearest (Godot) hoặc dùng image-rendering: pixelated (web) và phóng theo bội số nguyên.

### Không biết vẽ có học pixel art được không?
Được. Pixel art dựa nhiều vào quy tắc và sự kiên nhẫn hơn là năng khiếu. Vẽ vật nhỏ mỗi ngày với bảng màu giới hạn là cách tiến bộ nhanh nhất.
