title: Shader 2D cơ bản trong Godot: 3 hiệu ứng làm game "có hồn"
slug: shader-2d-co-ban-godot-hieu-ung
seo_title: Shader 2D Godot cho người mới: chớp trúng đòn, nước, viền sáng
seo_desc: Shader là gì và viết shader 2D đầu tiên trong Godot 4 thế nào? Hướng dẫn 3 hiệu ứng: chớp trắng khi trúng đòn, nước gợn sóng, viền phát sáng — có code chạy được.
excerpt: Shader nghe đáng sợ nhưng hiệu ứng 2D cơ bản chỉ cần 5–15 dòng. Ba hiệu ứng nhỏ dưới đây — chớp trúng đòn, nước gợn, viền sáng — làm game cảm giác "đã tay" hơn hẳn.
category: game
tags: shader, godot, hiệu ứng game, đồ hoạ máy tính, gdscript
order: 4
cover: Flat vector editorial illustration, wide banner. A cute 2D game landscape split in two halves, left half plain and flat, right half the same landscape with shimmering blue water, soft glowing outlines on a little round mascot and sparkling light, deep navy background with cyan and pink accents. Absolutely no text, no letters, no logos.
img1: Minimal flat illustration of a cute round pixel art mascot shown three times side by side: normal colors, all white, and with a soft yellow glowing outline, dark blue background. Absolutely no text, no letters.
---
**Shader là một chương trình nhỏ chạy trên card đồ hoạ, quyết định màu của từng điểm ảnh khi vẽ.** Trong game 2D, bạn dùng shader để tạo hiệu ứng mà vẽ tay sẽ rất tốn công: nhân vật chớp trắng khi trúng đòn, mặt nước gợn sóng, viền phát sáng khi được chọn. Bài này dùng Godot 4, mỗi hiệu ứng chỉ 5–15 dòng.

## Shader 2D trong Godot hoạt động thế nào?

Trong Godot, shader cho đối tượng 2D có dạng `shader_type canvas_item;`. Hàm quan trọng nhất là `fragment()`, chạy **một lần cho mỗi điểm ảnh** của sprite:

- `UV`: toạ độ điểm ảnh trên texture, từ (0,0) đến (1,1).
- `TEXTURE`: ảnh của sprite.
- `COLOR`: màu đầu ra; trong Godot 4, giá trị ban đầu đã là màu texture nhân với màu *modulate* của node.
- `TIME`: thời gian (giây), dùng để tạo chuyển động.

Cách gắn: chọn Sprite2D → Material → New ShaderMaterial → Shader → New Shader. Chi tiết các biến có trong [tài liệu CanvasItem shader của Godot](https://docs.godotengine.org/en/stable/tutorials/shaders/shader_reference/canvas_item_shader.html).

![Cùng một sprite ở trạng thái thường, chớp trắng và có viền sáng](IMG1 "Ba hiệu ứng trong bài, áp lên cùng một nhân vật")

## Hiệu ứng 1: chớp trắng khi trúng đòn

Đây là hiệu ứng "đáng tiền" nhất: người chơi biết ngay đòn đã trúng.

```glsl
shader_type canvas_item;

uniform float flash : hint_range(0.0, 1.0) = 0.0;
uniform vec4 flash_color : source_color = vec4(1.0);

void fragment() {
    // COLOR đã là màu sprite; trộn dần sang màu chớp, giữ nguyên độ trong suốt
    COLOR.rgb = mix(COLOR.rgb, flash_color.rgb, flash);
}
```

Điều khiển bằng GDScript, cho chớp lên rồi tắt trong 0,15 giây:

```gdscript
func hit() -> void:
    var mat := $Sprite2D.material as ShaderMaterial
    var tw := create_tween()
    tw.tween_method(func(v: float): mat.set_shader_parameter("flash", v), 1.0, 0.0, 0.15)
```

Lưu ý: nếu nhiều quái dùng chung một material, bật **Local to Scene** cho material để mỗi con chớp riêng.

## Hiệu ứng 2: nước gợn sóng

Dịch toạ độ đọc ảnh theo hàm sin của thời gian, ảnh sẽ "lượn" như dưới nước:

```glsl
shader_type canvas_item;

uniform float amplitude = 0.01;  // độ lệch, càng lớn càng gợn mạnh
uniform float frequency = 20.0;  // số con sóng
uniform float speed = 2.0;

void fragment() {
    vec2 uv = UV;
    uv.x += sin(uv.y * frequency + TIME * speed) * amplitude;
    COLOR = texture(TEXTURE, uv) * vec4(0.8, 0.9, 1.0, 1.0); // ngả xanh nhẹ
}
```

Mẹo: giữ `amplitude` nhỏ (0.005–0.02). Với pixel art, gợn quá mạnh làm vỡ điểm ảnh; nếu sprite nằm trong atlas, có thể bị lẫn điểm ảnh của sprite bên cạnh.

## Hiệu ứng 3: viền phát sáng khi được chọn

Kiểm tra 4 điểm ảnh lân cận: nếu điểm hiện tại trong suốt nhưng hàng xóm có màu, đó là mép → tô màu viền.

```glsl
shader_type canvas_item;

uniform vec4 outline_color : source_color = vec4(1.0, 0.85, 0.3, 1.0);
uniform float width = 1.0;

void fragment() {
    vec4 c = texture(TEXTURE, UV);
    vec2 px = TEXTURE_PIXEL_SIZE * width;
    float a = texture(TEXTURE, UV + vec2(px.x, 0.0)).a
            + texture(TEXTURE, UV - vec2(px.x, 0.0)).a
            + texture(TEXTURE, UV + vec2(0.0, px.y)).a
            + texture(TEXTURE, UV - vec2(0.0, px.y)).a;
    float edge = clamp(a, 0.0, 1.0) * (1.0 - c.a);
    COLOR = mix(c, outline_color, edge);
}
```

Sprite cần **ít nhất 1 px trống** quanh viền ảnh, nếu không viền sẽ bị cắt.

## Shader có làm game chậm không?

Ba hiệu ứng trên rất nhẹ. Shader chỉ gây chậm khi: đọc texture rất nhiều lần trong mỗi điểm ảnh (làm mờ chất lượng cao), áp lên vùng lớn toàn màn hình trên điện thoại yếu, hoặc mỗi sprite một material riêng khiến engine không gộp được lệnh vẽ. Xem thêm [tối ưu đồ hoạ game 2D cho điện thoại yếu](/blog/toi-uu-do-hoa-game-2d-dien-thoai-yeu).

## Bước tiếp theo

Kết hợp chớp trắng với rung màn hình nhẹ và một âm thanh ngắn — đây là bộ ba "cảm giác trúng đòn" (game feel) nên làm ở tuần 5–6 trong [lộ trình làm game 90 ngày](/blog/lam-game-indie-mot-minh-lo-trinh-90-ngay).

## Câu hỏi thường gặp

### Shader là gì nói một cách đơn giản?
Là đoạn mã chạy trên GPU để quyết định màu từng điểm ảnh khi vẽ. Nhờ chạy song song, shader tạo hiệu ứng nhanh hơn nhiều so với xử lý ảnh bằng CPU.

### Học shader có cần giỏi toán không?
Không cần cho hiệu ứng 2D cơ bản. Bạn chỉ cần hiểu toạ độ UV, phép trộn màu (mix) và hàm sin. Toán phức tạp hơn chỉ cần khi làm ánh sáng hoặc 3D.

### Shader Godot có dùng được ở engine khác không?
Ngôn ngữ shader của Godot gần giống GLSL, nên ý tưởng và phần lớn công thức chuyển được sang Unity (HLSL) hay WebGL, chỉ khác tên biến và cú pháp khai báo.

### Vì sao shader của tôi làm sprite bị mất màu modulate?
Khi gán thẳng COLOR = texture(TEXTURE, UV), bạn bỏ qua màu modulate. Hãy chỉnh trực tiếp trên COLOR hoặc nhân lại với màu modulate nếu cần giữ.
