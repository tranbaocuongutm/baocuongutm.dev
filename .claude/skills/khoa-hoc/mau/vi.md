Một nút đo nhiệt độ dùng ESP32 gửi số liệu mỗi 10 phút, chạy pin 2000 mAh, theo tính toán ở đây trụ được khoảng 222 ngày nếu ngủ sâu giữa hai lần đo, và khoảng 61 ngày nếu chỉ ngủ nhẹ. Phần lớn điện dùng vào lúc nối Wi-Fi, không phải lúc ngủ. Bài này trình bày cách tính, mạch dùng để kiểm và những chỗ con số có thể sai.

## Câu hỏi

Người làm thiết bị chạy pin thường nhìn vào dòng ngủ sâu 10 µA và chia dung lượng pin cho con số đó. Với pin 2000 mAh, phép chia ấy cho ra hơn 20 năm, một kết quả không ai đạt được. Bài này trả lời hai câu hỏi:

1. Với chu kỳ đo cho trước, dòng trung bình thật sự là bao nhiêu?
2. Nên giảm phần nào trước để pin trụ lâu hơn?

## Phương pháp

### Dòng tiêu thụ lấy từ tài liệu của hãng

[@tbl:dong] là các mức dòng dùng trong bài. Đây là giá trị điển hình hãng công bố, không phải số tôi đo.

Bảng: Dòng tiêu thụ dùng để tính {#tbl:dong}

| Trạng thái | Dòng | Nguồn |
|---|---:|---|
| CPU chạy 80 MHz, tắt sóng (chip hai nhân) | 20–31 mA | [@esp32, Table 4-2] |
| Nhận Wi-Fi 802.11b/g/n | 95–100 mA | [@esp32, Table 5-4] |
| Phát Wi-Fi 802.11b, +19,5 dBm | 240 mA | [@esp32, Table 5-4] |
| Ngủ nhẹ | 0,8 mA | [@esp32, Table 4-2] |
| Ngủ sâu, giữ bộ định thời và bộ nhớ RTC | 10 µA | [@esp32, Table 4-2] |
| Cảm biến BME280 khi ngủ | 0,1 µA | [@bme280] |

### Mô hình

Điện lượng của một chu kỳ là tổng dòng nhân thời gian ở từng trạng thái. Dòng trung bình bằng điện lượng đó chia cho độ dài chu kỳ $T$:

$$
\bar I = \frac{1}{T}\left( \sum_{k} I_k t_k + I_\text{ngủ}\Big(T - \sum_{k} t_k\Big) \right)
$$ {#eq:dongtb}

Thời lượng pin tính từ dung lượng danh định $C$ và hệ số sử dụng được $\eta$:

$$
t_\text{pin} = \frac{\eta\, C}{\bar I}
$$ {#eq:pin}

Tôi giả định mỗi lần thức gồm 0,3 s khởi động và đo ở 31 mA, 1,5 s nối Wi-Fi ở 100 mA và 0,05 s phát ở 240 mA. Các mốc thời gian này là giả định, vì chúng phụ thuộc vào bộ phát Wi-Fi và phần mềm[^thoigian]. Mạch ổn áp được giả định tiêu thụ thêm 5 µA, và $\eta = 0{,}8$.

[^thoigian]: Cách kiểm là đo dòng theo thời gian bằng máy phân tích công suất, rồi thay ba mốc thời gian này bằng số đo được.

### Mạch

[@fig:mach] là mạch tối thiểu. Chân EN cần mạch trễ RC, hãng khuyên dùng 10 kΩ và 1 µF [@wroom]. Chân CSB của BME280 phải nối lên VDDIO để chọn giao tiếp I²C, còn SDO nối đất cho địa chỉ 0x76 [@bme280].

```circuit
{
  "id": "fig:mach",
  "caption": "Mạch nút đo: ESP32-WROOM-32E đọc BME280 qua I²C",
  "source": "tác giả vẽ, theo khuyến nghị trong [@wroom] và [@bme280]",
  "parts": [
    { "t": "VCC", "at": [7, 1], "name": "3,3 V" },
    { "t": "R", "at": [3, 1], "to": [3, 6], "name": "R1", "value": "10 kΩ" },
    { "t": "C", "at": [3, 6], "to": [3, 10], "name": "C1", "value": "1 µF" },
    { "t": "GND", "at": [3, 10] },
    { "t": "IC", "at": [8, 4], "size": [8, 6], "name": "U1", "value": "ESP32-WROOM-32E", "pins": { "left": ["3V3", "EN"], "right": ["IO21", "", "IO22"], "bottom": ["", "", "GND"] } },
    { "t": "GND", "at": [11, 11] },
    { "t": "R", "at": [18, 1], "to": [18, 5], "name": "R2", "value": "3,3 kΩ" },
    { "t": "R", "at": [22, 1], "to": [22, 7], "name": "R3", "value": "3,3 kΩ" },
    { "t": "IC", "at": [26, 4], "size": [6, 6], "name": "U2", "value": "BME280", "pins": { "left": ["SDI", "", "SCK"], "top": ["VDD", "", "VIO", "", "CSB"], "bottom": ["GND", "", "SDO"] } },
    { "t": "GND", "at": [27, 11] },
    { "t": "GND", "at": [29, 11] },
    { "t": "C", "at": [35, 1], "to": [35, 5], "name": "C2", "value": "100 nF" },
    { "t": "GND", "at": [35, 5] }
  ],
  "wires": [
    [[3, 1], [35, 1]], [[7, 1], [7, 5]], [[3, 6], [7, 6]],
    [[17, 5], [25, 5]], [[17, 7], [25, 7]],
    [[27, 3], [27, 1]], [[29, 3], [29, 1]], [[31, 3], [31, 1]]
  ]
}
```

### Điện trở kéo lên của I²C

Điện trở quá nhỏ thì chân không kéo nổi xuống mức thấp, quá lớn thì sườn lên chậm. Hai giới hạn là [@ti]:

$$
R_{\min} = \frac{V_{CC} - V_{OL}}{I_{OL}}, \qquad R_{\max} = \frac{t_r}{0{,}8473\, C_b}
$$ {#eq:keolen}

Với $V_{CC} = \qty{3{,}3}{V}$, $V_{OL} = \qty{0{,}4}{V}$, $I_{OL} = \qty{3}{mA}$, sườn lên 300 ns ở 400 kHz và điện dung bus giả định 100 pF, [@eq:keolen] cho khoảng 0,97 kΩ đến 3,54 kΩ. Mạch dùng 3,3 kΩ.

### Trình tự hoạt động

```flow
{
  "id": "fig:luong", "dir": "TB",
  "caption": "Một chu kỳ đo và gửi",
  "source": "tác giả",
  "nodes": [
    { "id": "a", "text": "Bộ định thời RTC đánh thức", "shape": "round" },
    { "id": "b", "text": "Đọc BME280 qua I²C" },
    { "id": "c", "text": "Nối Wi-Fi được?", "shape": "diamond" },
    { "id": "d", "text": "Gửi số liệu" },
    { "id": "e", "text": "Lưu vào bộ nhớ RTC" },
    { "id": "f", "text": "Ngủ sâu tới chu kỳ sau", "shape": "round" }
  ],
  "edges": [["a", "b"], ["b", "c"], ["c", "d", "có"], ["c", "e", "không"], ["d", "f"], ["e", "f"]]
}
```

## Kết quả

Với chu kỳ 10 phút, mỗi lần thức tốn 171,3 mA·s. Thay vào [@eq:dongtb] được dòng trung bình 0,30 mA, và [@eq:pin] cho khoảng 222 ngày. Phần ngủ sâu chỉ chiếm 5% điện lượng của chu kỳ.

```chart
{
  "id": "fig:pin", "type": "line",
  "caption": "Thời lượng pin 2000 mAh theo chu kỳ đo",
  "source": "tính theo [@eq:dongtb] và [@eq:pin], không phải số đo",
  "x": { "label": "Chu kỳ đo (phút)", "min": 0, "max": 60 },
  "y": { "label": "Thời lượng pin (ngày)", "min": 0 },
  "series": [
    { "name": "Ngủ sâu (10 µA)", "data": [[1, 23.2], [2, 46.2], [5, 113.8], [10, 221.8], [15, 324.6], [30, 604.7], [60, 1063.7]] },
    { "name": "Ngủ nhẹ (0,8 mA)", "data": [[1, 18.3], [2, 30.0], [5, 48.6], [10, 61.3], [15, 67.1], [30, 74.1], [60, 78.2]] }
  ]
}
```

[@fig:pin] cho thấy hai điều. Khi đo mỗi phút, ngủ sâu chỉ lâu hơn ngủ nhẹ khoảng một phần tư, vì Wi-Fi chiếm gần hết điện lượng. Chu kỳ càng dài thì ngủ sâu càng có lợi, còn ngủ nhẹ sớm chạm trần do dòng nền 0,8 mA.

## Bàn luận

Vì phần thức chiếm gần hết điện lượng, việc nên làm trước là rút ngắn thời gian nối Wi-Fi hoặc gom nhiều lần đo vào một lần gửi. Thay cảm biến có dòng ngủ thấp hơn gần như không đổi kết quả, do BME280 chỉ dùng 0,1 µA khi ngủ.

## Hạn chế

- Mọi thời lượng pin trong bài là kết quả tính, chưa có phép đo trên mạch thật.
- Ba mốc thời gian thức, dòng tĩnh của ổn áp, điện dung bus và hệ số $\eta$ là giả định.
- Mô hình bỏ qua tự xả của pin, ảnh hưởng của nhiệt độ và các lần nối Wi-Fi thất bại. Cả ba đều làm pin hết sớm hơn.
- Bo phát triển có đèn báo và mạch USB sẽ tốn hơn nhiều so với mô-đun trần.

## Kết luận

Ngủ sâu là điều kiện cần để nút đo chạy pin nhiều tháng, nhưng thời gian bật Wi-Fi mới quyết định pin trụ bao lâu. Bước tiếp theo là đo dòng thật theo thời gian để thay các giả định ở trên.

```refs
[
  { "id": "esp32", "type": "datasheet", "publisher": "Espressif Systems", "year": 2026, "title": "ESP32 Series Datasheet, v5.3", "url": "https://www.espressif.com/sites/default/files/documentation/esp32_datasheet_en.pdf", "accessed": "23/12/2026" },
  { "id": "wroom", "type": "datasheet", "publisher": "Espressif Systems", "year": 2026, "title": "ESP32-WROOM-32E and ESP32-WROOM-32UE Datasheet, v2.1", "url": "https://www.espressif.com/sites/default/files/documentation/esp32-wroom-32e_esp32-wroom-32ue_datasheet_en.pdf", "accessed": "23/12/2026" },
  { "id": "bme280", "type": "datasheet", "publisher": "Bosch Sensortec", "year": 2024, "title": "BME280: Combined humidity and pressure sensor, data sheet, revision 1.24", "url": "https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bme280-ds002.pdf", "accessed": "23/12/2026" },
  { "id": "ti", "type": "application-note", "publisher": "Texas Instruments", "year": 2026, "title": "I2C Bus Pullup Resistor Calculation, SLVA689A", "url": "https://www.ti.com/lit/an/slva689/slva689.pdf", "accessed": "23/12/2026" }
]
```
