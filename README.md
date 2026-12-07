# TFT Coach Set 19 — Đấu Trường Chân Lý Meta & Flex Advisor

Ứng dụng web tư vấn đội hình **Đấu Trường Chân Lý (TFT) Mùa 19** theo phong cách giao diện tối chuẩn OP.GG, hỗ trợ chọn nhiều Tướng / nhiều Tộc-Hệ / Mảnh trang bị / Ấn & Lõi nâng cấp để gợi ý đội hình Meta lẫn **Flex Tự Ghép**, kèm bản đồ xếp bài **4×7 (`H1-C1` → `H4-C7`)**.

## Tính năng chính

- **Tìm kiếm đa chọn trực quan**: Chọn đồng thời nhiều Tướng, Tộc/Hệ, Mảnh/Trang bị và Ấn/Lõi nâng cấp (hỗ trợ gõ tiếng Việt không dấu, hiển thị icon + tên).
- **Động cơ gợi ý 2 tầng**:
  - **Tầng 1 (Meta & Thách Đấu)**: Chấm điểm và xếp hạng từ bộ đội hình Meta & Thách Đấu theo độ khớp tướng, tộc/hệ kích hoạt, trang bị BiS, lối chơi (`Reroll` / `Fast 8` / `Fast 9`) và bậc (`S`/`A`/`B`).
  - **Tầng 2 (`FLEX TỰ GHÉP`)**: Tự động tổng hợp đội hình xoay bài cân bằng **1st Chủ lực Tấn Công** + **2nd Chủ lực Phòng Thủ** + **Mục tiêu lên 3★** khi tổ hợp tướng/tộc chưa khớp hẳn bài Meta cứng.
- **Đầy đủ 6 Tab phân tích đội hình**:
  1. **Tổng quát**: Biến thể đội hình cuối, Tùy tình huống, **Bàn cờ 4×7 tương tác kéo thả** (`H1-C1` → `H4-C7`) kiểm tra trực tiếp luật xếp bài Set 19, Ấn đội hình, Trang bị thành phần chủ chốt, Tạo tác.
  2. **Lộ trình xây dựng**: Nhịp lên cấp, đội hình Early / Mid / Final, Tướng giữ đồ, Điều kiện mở khóa, Lối xoay bài.
  3. **Độ ưu tiên trang bị**: Chi tiết **1st Chủ lực Công**, **2nd Chủ lực Thủ**, **Mục tiêu 3★**, Ma trận ghép đồ từ mảnh đang có, Ưu tiên Vòng đi chợ & Slam.
  4. **Đội hình Thắng Gần đây**: Các biến thể Thách Đấu cùng khung bài.
  5. **Biểu đồ sức mạnh**: Biểu đồ SVG tương tác qua các Stage 2 → 6+.
  6. **Tướng và trang bị (Beta)**: Bảng chỉ số tướng & top trang bị BiS.

## Chạy trên máy (Local)

```bash
pip install -r requirements.txt uvicorn
python run_local.py
```

Mở trình duyệt tại `http://127.0.0.1:8765`.

## Deploy lên Vercel

Repo đã cấu hình sẵn `vercel.json` (`outputDirectory: "public"`, `api/index.py` kèm `data/**`) và `requirements.txt` gọn nhẹ:

1. Import repo `tft-coach` vào Vercel (Framework Preset: **Other**, Root Directory: `./`).
2. Nhấn **Deploy** — API `/api/*` chạy qua FastAPI Serverless và giao diện tĩnh phục vụ từ `public/`.

### Tùy chọn CDN ảnh (`ASSET_BASE_URL`)

Mặc định ứng dụng sử dụng URL icon trực tiếp từ manifest trong `data/assets_manifest.json`. Nếu muốn trỏ ảnh sang bucket CDN riêng (ví dụ Cloudflare R2), cấu hình biến môi trường trên Vercel:

```text
ASSET_BASE_URL=https://your-public-cdn-domain.example.com
```
