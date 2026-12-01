# 🎮 PlayBox — Mini-Game Multiplayer Hub

Nền tảng web chơi nhiều **Mini-Game Multiplayer** thời gian thực phong cách **Neo-Brutalism**, thiết kế **Mobile-First** mượt mà trên cả điện thoại và PC.

## ✨ Tính năng đã triển khai

### 1. Kiến trúc Đa Game mở rộng (Multi-Game Hub)
- `src/app/core/`: Supabase client, Identity (Khách & Tài khoản SHA-256), Sound (Web Audio API), Toast, và `GAMES_REGISTRY`.
- `src/app/shared/`: Header, Identity Modal, Toast Container.
- `src/app/pages/home/`: Sảnh chọn game tự động đọc từ `GAMES_REGISTRY` (hiện mở **Cờ Vua**, kèm 3 thẻ *Sắp ra mắt*: Cờ Caro, Cờ Tướng, Nối Từ).
- `src/app/games/chess/`: Module Cờ Vua độc lập hoàn chỉnh.

### 2. Cờ Vua Multiplayer Realtime (`games/chess/`)
- Tạo phòng chọn màu quân (**Trắng / Đen / Ngẫu nhiên**), tự gọi RPC `cleanup_old_chess_rooms()`, tạo mã 6 ký tự và link mời copy 1 chạm.
- Hỗ trợ **Khán giả** (`👁️`) đếm trực tiếp qua **Supabase Realtime Presence**, có nút **Xoay bàn cờ**.
- **Tap-to-Move** tối ưu cho điện thoại, gợi ý nước đi hợp lệ, highlight nước vừa đi, cảnh báo chiếu tướng, popup phong cấp Tốt.
- Đồng hồ 10 phút đồng bộ real-time, tự xử thua hết giờ (`timeout`), nút **+5p cho đối thủ**, **Cầu hòa**, **Đầu hàng**.
- Phát hiện đối thủ rời phòng qua Presence: popup **Chờ tiếp / Nhận thắng luôn** + nút nổi giữ nguyên nếu chọn chờ tiếp (tự ẩn khi đối thủ quay lại).
- **Chơi lại (Rematch)** tự động reset bàn cờ, đồng hồ và **đổi bên Trắng/Đen**.
- Hiệu ứng âm thanh Web Audio API & thanh thả cảm xúc (`😂 🔥 😭 👏 🤯`) qua **Supabase Realtime Broadcast**.

## 🚀 Chạy local

```bash
npm install
npm start
```

## 📦 Build production

```bash
npm run build
```

## 🗄️ Lưu ý quyền Supabase

Nếu ứng dụng báo lỗi `permission denied for table accounts / chess_rooms` (mã `42501`), hãy chạy nội dung file [`supabase/schema.sql`](./supabase/schema.sql) trong **Supabase SQL Editor** để cấp quyền `GRANT` cho role `anon`.

## 🌐 GitHub Pages Deploy

Workflow [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) tự động build và deploy lên GitHub Pages mỗi khi push lên nhánh `main`.
Trong **GitHub Repo → Settings → Pages**, chọn **Source: GitHub Actions**.
