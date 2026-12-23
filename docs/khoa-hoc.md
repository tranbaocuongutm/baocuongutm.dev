# Cú pháp bài khoa học

Bài do bot Telegram viết tự có hình (`app/lib/auto-figures.server.ts`) và tự xếp chuyên ngành (`paper.discipline`); bài đó hiện ở mục "Bài giải thích" của `/khoa-hoc`, không qua bộ kiểm chuẩn của đặc san.

Bài viết bằng Markdown. Phần dưới liệt kê những gì bài khoa học có thêm. Bài mẫu đủ mọi phần: `.claude/skills/khoa-hoc/mau/`.

## Công thức

Trong dòng: `$E = mc^2$` → $E = mc^2$. Tiền như $5 và $6 không bị hiểu nhầm. Đứng riêng và được đánh số khi có nhãn:

$$
\nabla \times \mathbf{E} = -\pdv{\mathbf{B}}{t}, \qquad \oint \mathbf{B}\cdot \dd\mathbf{l} = \mu_0 I
$$ {#eq:maxwell}

Nhắc lại bằng `[@eq:maxwell]` → [@eq:maxwell]. Lệnh LaTeX thông dụng đều dùng được (KaTeX), thêm các lệnh tắt `\qty{3{,}3}{V}`, `\unit{}`, `\dv{}{}`, `\pdv{}{}`, `\grad`, `\curl`, `\divg`, `\laplacian`, `\abs{}`, `\norm{}`, `\avg{}`, `\E`, `\Var`, `\Cov`, `\ohm`, `\degC`. Viết `R_{\min}`, không viết `R_\min`.

Ma trận và thống kê: $\begin{pmatrix} a & b \\ c & d \end{pmatrix}$, $\E[X] = \sum_i x_i p_i$.

## Hoá học

Phản ứng dùng `\ce{}`: $\ce{CO2 + H2O <=> H2CO3 <=> H+ + HCO3-}$. Hạt nhân: $\ce{^{235}_{92}U + ^1_0n -> ^{141}_{56}Ba + ^{92}_{36}Kr + 3 ^1_0n}$.

```molecule
{ "id": "fig:caffeine", "caption": "Cấu trúc phân tử caffeine", "smiles": "CN1C=NC2=C1C(=O)N(C(=O)N2C)C" }
```

## Biểu đồ

`type` là `line`, `scatter` hoặc `bar`. Điểm viết `[x, y]` hoặc `[x, y, sai số]`. Trục nhận `label`, `min`, `max`, `log`. Bắt buộc có `source`. Người đọc bấm "Số liệu" để xem bảng số.

```chart
{ "id": "fig:cot", "type": "bar", "caption": "Biểu đồ cột có sai số (số minh hoạ cú pháp)", "source": "số minh hoạ, không phải kết quả đo",
  "categories": ["Mẫu A", "Mẫu B", "Mẫu C"], "y": { "label": "Giá trị (đơn vị)" },
  "series": [ { "name": "Lần 1", "data": [[4.1, 0.3], [5.6, 0.4], [3.2, 0.2]] }, { "name": "Lần 2", "data": [[4.4, 0.2], [5.1, 0.5], [3.6, 0.3]] } ] }
```

```chart
{ "id": "fig:log", "type": "line", "caption": "Đáp ứng bộ lọc thông thấp RC bậc một, tần số cắt 1 kHz", "source": "tính theo |H| = 1/√(1 + (f/fc)²)",
  "x": { "label": "Tần số (Hz)", "log": true }, "y": { "label": "Độ lợi" },
  "series": [ { "data": [[10, 1], [100, 0.995], [300, 0.958], [1000, 0.707], [3000, 0.316], [10000, 0.0995], [100000, 0.01]] } ] }
```

## Sơ đồ mạch điện

Toạ độ theo ô lưới, x sang phải, y xuống dưới. Dây nối vẽ ở `wires`; chỗ ba đầu gặp nhau tự có chấm.

Đầu dây hay chân linh kiện nằm trên giữa một dây khác được hiểu là NỐI. Muốn hai dây chỉ bắt chéo, kéo thẳng qua, đừng ngắt đoạn tại điểm giao. Vẽ xong dò lại từng chấm.

- Hai chân (`at`, `to`, cách nhau 2–4 ô): `R C CP L D LED ZD SW BTN BAT V I AC F XTAL LDR NTC POT M LAMP SPK`. Với `D`, `LED`: `at` là anode.
- Một chân: `GND`, `VCC`, `NET` (thêm `"flip": true` để chữ sang phải).
- Transistor `NPN PNP NMOS PMOS`: `at` là chân B/G, hai chân kia ở (+1, −2) và (+1, +2).
- `OPAMP`: `at` là đầu vào −, đầu vào + ở (0, +2), đầu ra ở (+4, +1).
- `IC`: `size` [rộng, cao], `pins` có `left right top bottom`; chân thứ k cách góc k ô và thò ra 1 ô; `""` là bỏ trống.

```circuit
{ "id": "fig:khuech", "caption": "Khuếch đại đảo và tầng đóng cắt", "parts": [
  { "t": "NET", "at": [1, 4], "name": "Vin" }, { "t": "R", "at": [1, 4], "to": [5, 4], "name": "R1", "value": "10 kΩ" },
  { "t": "OPAMP", "at": [6, 4], "name": "U1" }, { "t": "GND", "at": [6, 7] }, { "t": "R", "at": [6, 1], "to": [10, 1], "name": "R2", "value": "100 kΩ" },
  { "t": "R", "at": [10, 5], "to": [14, 5], "name": "R3", "value": "1 kΩ" }, { "t": "NPN", "at": [14, 5], "name": "Q1", "value": "2N3904" }, { "t": "GND", "at": [15, 8] },
  { "t": "LED", "at": [15, -1], "to": [15, 2], "name": "D1" }, { "t": "VCC", "at": [15, -1], "name": "5 V" } ],
  "wires": [ [[5, 4], [6, 4]], [[6, 4], [6, 1]], [[10, 1], [10, 5]], [[6, 6], [6, 7]], [[15, 2], [15, 3]], [[15, 7], [15, 8]] ] }
```

## Sơ đồ nối dây

```wiring
{ "id": "fig:noi", "caption": "ESP32 nối màn hình OLED và cảm biến", "modules": [
  { "id": "oled", "name": "OLED SSD1306", "sub": "I²C 0x3C", "col": 0, "right": ["VCC", "GND", "SCL", "SDA"] },
  { "id": "esp", "name": "ESP32 DevKit", "col": 1, "left": ["3V3", "GND", "GPIO22", "GPIO21"], "right": ["3V3", "GND", "GPIO4"] },
  { "id": "dht", "name": "DS18B20", "sub": "cần trở kéo lên 4,7 kΩ", "col": 2, "left": ["VDD", "GND", "DQ"] } ],
  "links": [["esp.3V3", "oled.VCC"], ["esp.GND", "oled.GND"], ["esp.GPIO22", "oled.SCL"], ["esp.GPIO21", "oled.SDA"], ["esp.GPIO4", "dht.DQ"]] }
```

Tên chân trùng ở hai bên thì lấy bên trái. Muốn dùng cả hai, đặt tên khác nhau (`3V3`, `3V3b`).

## Bo mạch in

Đơn vị mm, gốc ở góc trên trái. `layer` là `top` (mặc định) hoặc `bottom`. Hình này để minh hoạ bố trí, không thay cho tệp Gerber.

```pcb
{ "id": "fig:bo", "caption": "Bố trí bo cảm biến 30 × 20 mm", "size": [30, 20], "radius": 1.5,
  "zones": [ { "points": [[1, 12], [29, 12], [29, 19], [1, 19]], "layer": "bottom" } ],
  "traces": [ { "path": [[4, 5], [9, 5], [12, 8], [17, 8]], "w": 0.4 }, { "path": [[4, 7.54], [8, 7.54], [11, 10.5], [17, 10.5]], "w": 0.4 }, { "path": [[4, 10.08], [4, 15], [20, 15]], "w": 0.8, "layer": "bottom" } ],
  "pads": [ { "at": [4, 5], "d": 1.8, "hole": 1, "label": "3V3" }, { "at": [4, 7.54], "d": 1.8, "hole": 1 }, { "at": [4, 10.08], "d": 1.8, "hole": 1 }, { "at": [17, 8], "size": [1.6, 1] }, { "at": [17, 10.5], "size": [1.6, 1] }, { "at": [23, 8], "size": [1.6, 1] }, { "at": [23, 10.5], "size": [1.6, 1] } ],
  "vias": [ { "at": [20, 15] } ], "holes": [ { "at": [27.5, 2.5], "d": 2.2 }, { "at": [27.5, 17.5], "d": 2.2 } ],
  "silk": [ { "rect": [18.2, 6, 3.6, 6.5], "label": "U1" } ] }
```

## Giản đồ xung

`wave`: `0` `1` mức, `p` xung nhịp, `=` khối dữ liệu, `x` không xác định, `z` trở kháng cao, `.` giữ nguyên.

```timing
{ "id": "fig:xung", "caption": "Ghi một byte qua SPI, chế độ 0", "unit": "chu kỳ xung nhịp",
  "signals": [ { "name": "CS", "wave": "10........1" }, { "name": "SCK", "wave": "0.pppppppp0" }, { "name": "MOSI", "wave": "x.========x", "data": ["7", "6", "5", "4", "3", "2", "1", "0"] }, { "name": "MISO", "wave": "z.x.......z" } ] }
```

## Lưu đồ, sơ đồ khối, con đường sinh hoá

`dir` là `LR` hoặc `TB`; `shape` là `round`, `diamond` hoặc bỏ trống; `\n` để xuống dòng.

```flow
{ "id": "fig:dieukhien", "caption": "Vòng điều khiển nhiệt độ", "dir": "LR",
  "nodes": [ { "id": "sp", "text": "Nhiệt độ đặt", "shape": "round" }, { "id": "pid", "text": "Bộ điều khiển\nPID" }, { "id": "ssr", "text": "Rơ-le SSR" }, { "id": "boiler", "text": "Nồi hơi" } ],
  "edges": [ ["sp", "pid", "sai số"], ["pid", "ssr", "PWM"], ["ssr", "boiler"], ["boiler", "pid", "cảm biến"] ] }
```

## Trình tự ADN, ARN, protein

```sequence
{ "id": "fig:adn", "caption": "Đánh dấu vùng trên một trình tự ví dụ", "type": "dna", "seq": "ATGGCTAGCTAGGATCCGATCGATTACGATCGGCTAAGCTTGCATGCCTGCAGGTCGACTCTAGAGGATCC", "marks": [ { "from": 1, "to": 3, "label": "Mã mở đầu" }, { "from": 36, "to": 41, "label": "HindIII" } ] }
```

## Bảng và ảnh có số

Bảng: Bảng có chú thích {#tbl:vidu}

| Đại lượng | Ký hiệu | Đơn vị |
|---|---|---|
| Điện trở | $R$ | $\ohm$ |

Dòng `Bảng: chú thích {#tbl:ten}` đặt ngay trên bảng. Ảnh: `![mô tả](/media/anh.jpg "Chú thích {#fig:ten}")`. Nhắc lại bằng `[@tbl:vidu]`, `[@fig:ten]` → [@tbl:vidu], [@fig:bo].

## Trích dẫn và chú thích

- Trích dẫn: `[@shannon]`, kèm vị trí `[@shannon, tr. 379]`, nhiều nguồn `[@a; @b]` → [@shannon, tr. 379].
- Chú thích cuối bài: `chữ[^ghi]` và một dòng `[^ghi]: nội dung` → như thế này[^ghi].
- Danh mục nằm trong một khối `refs` ở cuối bài. Số thứ tự theo lần trích đầu tiên.

[^ghi]: Chú thích dùng cho điều phụ, không dùng thay trích dẫn.

```refs
[ { "id": "shannon", "authors": ["C. E. Shannon"], "year": 1948, "title": "A Mathematical Theory of Communication", "container": "Bell System Technical Journal", "volume": "27", "issue": "3", "pages": "379-423", "doi": "10.1002/j.1538-7305.1948.tb01338.x" } ]
```

Trường của một nguồn: `id`, `title` (bắt buộc), `authors`, `publisher`, `year`, `container`, `volume`, `issue`, `pages`, `doi`, hoặc `url` kèm `accessed` (ngày truy cập).
