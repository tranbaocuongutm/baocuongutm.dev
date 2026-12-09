title: Tối ưu đồ hoạ game 2D cho điện thoại yếu: hết giật, giữ 60 FPS
slug: toi-uu-do-hoa-game-2d-dien-thoai-yeu
seo_title: Game 2D bị giật trên điện thoại? 8 cách tối ưu đồ hoạ
seo_desc: Vì sao game 2D bị giật trên điện thoại yếu và cách sửa: đo trước khi sửa, gộp texture atlas, giảm draw call, overdraw, độ phân giải, hạt và shader — áp dụng cho Godot và game web.
excerpt: Game chạy mượt trên máy tính nhưng giật trên điện thoại rẻ tiền? Thường do ba thủ phạm: quá nhiều lệnh vẽ, vẽ chồng lớp và độ phân giải quá cao. Đây là cách tìm và sửa từng cái.
category: game
tags: tối ưu game, hiệu năng, draw call, game mobile, godot
order: 5
cover: Flat vector editorial illustration, wide banner. A budget smartphone standing on a wooden desk running a smooth colorful 2D platformer game, soft motion lines and a small rocket suggesting speed, a few gears in the background, lime green and dark blue palette. Absolutely no text, no letters, no numbers, no logos.
img1: Flat vector diagram-like illustration of many small sprite images being packed neatly into one large square sheet, arrows showing them merging, clean pastel style. Absolutely no text, no letters, no numbers.
---
**Game 2D bị giật trên điện thoại yếu thường do một trong ba nguyên nhân: quá nhiều lệnh vẽ (draw call), vẽ chồng nhiều lớp trong suốt (overdraw), hoặc độ phân giải hiển thị quá cao so với GPU.** Đừng đoán — đo trước, sửa đúng chỗ, rồi đo lại. Dưới đây là quy trình và 8 cách sửa hiệu quả nhất.

## Bước 0: đo trước khi sửa

- **Godot**: bảng *Debugger → Monitors* cho biết FPS, thời gian khung hình, số lệnh vẽ. Chạy trực tiếp trên điện thoại thật qua *Remote Debug*.
- **Game web**: Chrome DevTools → tab *Performance*, kết nối điện thoại Android qua USB để đo trên máy thật.
- Ghi lại số liệu ở **cảnh nặng nhất** (nhiều quái, nhiều hiệu ứng) trên **máy yếu nhất** bạn muốn hỗ trợ.

Ở 60 FPS, mỗi khung hình chỉ có khoảng **16,7 ms**. Nếu CPU hoặc GPU vượt mức đó, game sẽ khựng.

## 8 cách tối ưu theo thứ tự đáng làm

### 1. Gộp ảnh thành texture atlas

![Nhiều sprite nhỏ được gộp vào một tấm atlas lớn](IMG1 "Ít tấm ảnh hơn → ít lần đổi texture → ít lệnh vẽ")

Mỗi lần GPU đổi sang texture khác thường phải tách lệnh vẽ. Gộp sprite cùng cảnh vào một tấm (sprite sheet/atlas) giúp engine **vẽ nhiều thứ trong một lần**.

### 2. Dùng chung material

Sprite có material/shader khác nhau không gộp được. Dùng chung một material, khác biệt thì truyền qua tham số hoặc màu modulate.

### 3. Giảm overdraw

Mỗi lớp trong suốt đè lên nhau buộc GPU tô lại cùng một điểm ảnh. Kiểm tra: nền nhiều lớp parallax full màn hình, sương mù, ánh sáng phủ. Cắt bớt lớp, hoặc **gộp các lớp nền tĩnh thành một ảnh**.

### 4. Giảm độ phân giải render

Điện thoại rẻ có thể có màn hình độ phân giải rất cao nhưng GPU yếu. Với pixel art, render ở độ phân giải thấp (ví dụ 640×360) rồi phóng lên — vừa nét vừa nhẹ. Với game web, giới hạn `devicePixelRatio` tối đa khoảng 2.

### 5. Giới hạn hạt (particles)

Hạt đẹp nhưng tốn: giảm số lượng, giảm thời gian sống, dùng texture nhỏ. Tắt bớt hiệu ứng ở thiết lập "đồ hoạ thấp".

### 6. Shader vừa phải

Shader đọc texture nhiều lần (làm mờ, phát sáng toàn màn hình) là thủ phạm hay gặp. Hiệu ứng chớp trắng, viền sáng trong bài [shader 2D cơ bản](/blog/shader-2d-co-ban-godot-hieu-ung) thì rất nhẹ.

### 7. Không tạo/xoá đối tượng liên tục

Đạn, hạt, quái sinh ra rồi xoá mỗi giây gây khựng do dọn bộ nhớ. Dùng **object pool**: tạo sẵn, ẩn đi, dùng lại.

### 8. Ẩn thứ nằm ngoài màn hình

Tắt xử lý và vẽ cho đối tượng ngoài khung nhìn (Godot có `VisibleOnScreenEnabler2D`). Với bản đồ lớn, dùng TileMap thay vì hàng nghìn sprite rời.

## Bảng chẩn đoán nhanh

| Triệu chứng | Nghi phạm | Thử ngay |
|---|---|---|
| Giật khi nhiều quái | Draw call, logic mỗi khung hình | Atlas, chung material, object pool |
| Giật đều ở mọi cảnh | Độ phân giải, overdraw nền | Hạ độ phân giải render, gộp lớp nền |
| Khựng từng nhịp | Tạo/xoá đối tượng, tải tài nguyên giữa chừng | Pool, tải trước khi vào màn |
| Nóng máy, tụt pin | Chạy FPS không giới hạn | Khoá 60 FPS (hoặc 30 với game chậm) |

## Câu hỏi thường gặp

### Draw call bao nhiêu là nhiều trên điện thoại?
Không có con số cố định vì còn tuỳ máy và engine. Cách đúng là đo trên máy yếu nhất bạn hỗ trợ: nếu giảm draw call mà thời gian khung hình giảm rõ, đó là nút thắt cần xử lý.

### Game 2D nên chạy 30 hay 60 FPS?
Game hành động, cần phản xạ nên nhắm 60 FPS. Game giải đố, nhịp chậm có thể khoá 30 FPS để mát máy và tiết kiệm pin.

### Vì sao game web chạy mượt trên máy tính nhưng giật trên điện thoại?
Điện thoại có GPU yếu hơn nhưng màn hình độ phân giải cao, nên phải tô nhiều điểm ảnh hơn với ít sức mạnh hơn. Giới hạn độ phân giải render và giảm lớp trong suốt thường cải thiện ngay.

### Texture atlas là gì?
Là một tấm ảnh lớn chứa nhiều sprite nhỏ. Engine có thể vẽ nhiều sprite từ cùng một atlas trong ít lệnh vẽ hơn, nên nhẹ hơn cho GPU.
