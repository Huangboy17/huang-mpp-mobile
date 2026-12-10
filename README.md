# Huang MPP Reader – Đọc tiến độ (Android & iOS)

Ứng dụng di động đọc và xem tệp **Microsoft Project (`.mpp` / `.xml`)** hoàn toàn ngoại tuyến, sử dụng chung một mã nguồn Mobile (**React 19 + Vite + Tailwind v4 + Capacitor 7**) cho cả **Android** và **iOS**, tái sử dụng trọn vẹn bộ máy lập lịch CPM, dự báo 3 tầng và quy chuẩn giao diện/màu sắc của **Huang Build**.

> **Độc lập hoàn toàn với bản Web:** Thư mục này tách biệt hoàn toàn với `Quan_ly_CP_DA` (Huang Build Web trên Vercel) và giữ nguyên vẹn `Huang MPP Parser`.

## Tính năng chính
- **100% Ngoại tuyến (Android Native):** Nhúng trực tiếp `MPXJ 16.11.0` + bộ trích xuất `HuangMppMobileExtractor.java` trong Capacitor Native Plugin (`MppParserPlugin.java`), đọc trực tiếp từ bộ nhớ máy qua Storage Access Framework (`content://` URI) không cần Internet hay máy chủ ngoài.
- **Mở trực tiếp từ app khác:** Hỗ trợ `Open with` / `Share` tệp `.mpp` từ Trình quản lý tệp, Zalo, Gmail, Google Drive.
- **Biểu đồ Gantt 3 tầng tối ưu cảm ứng:**
  - Giữ nguyên quy chuẩn màu bản Web: Kế hoạch (`#2F855A`), Thực tế (`#3B82B6`), Dự báo (`#D4A037`), Đường găng (`#C0565B`), Hôm nay (`#DC6B4A`).
  - Virtualization (`@tanstack/react-virtual`) chỉ render các hàng và đường phụ thuộc trong khung nhìn, hỗ trợ mượt hàng nghìn công việc.
  - Vuốt ngang/dọc mượt, phóng to/thu nhỏ 2 ngón (pinch-to-zoom) + nút Zoom nhanh + nhảy tới Hôm nay.
- **Chi tiết công việc:** Bottom sheet đầy đủ ngày Kế hoạch/Thực tế/Dự báo/Baseline, % hoàn thành, Float, Đường găng, giải thích dự báo và danh sách Tiền nhiệm/Kế nhiệm bấm nhảy nhanh.
- **AdMob thử nghiệm an toàn:** Tích hợp cấu trúc `@capacitor-community/admob` với Test Unit IDs, tuyệt đối không hiển thị trên Gantt hay lúc đang đọc file, tự bỏ qua khi offline.

## Chạy & Kiểm thử cục bộ (Windows / macOS)
```bash
npm install
npm test          # Chạy kiểm thử tự động (Vitest)
npm run dev       # Xem trước giao diện Mobile trên trình duyệt (http://localhost:5175)
npm run cap:sync:android
```

## Build APK / AAB Android
1. **Cách 1 — Android Studio trên máy:**
   - Mở thư mục `android/` trong Android Studio (`npm run cap:open:android`).
   - Chọn **Build → Build Bundle(s) / APK(s) → Build APK(s)** (thử nghiệm) hoặc **Build App Bundle (.aab)** (Google Play).
2. **Cách 2 — Tự động trên GitHub Actions:**
   - Push repo này lên GitHub; workflow [`.github/workflows/build-android.yml`](.github/workflows/build-android.yml) tự động chạy test, sync Capacitor và build sẵn cả **Debug APK** và **Release AAB** tải về trực tiếp.

## Lộ trình iOS (Giai đoạn 4)
```bash
npx cap add ios
npm run cap:sync:ios
```
Thực hiện POC biên dịch AOT `Gluon Substrate` (`.xcframework`) trên macOS/Xcode hoặc kích hoạt phương án dự phòng trong lớp Swift `MppParserPlugin` mà không cần sửa giao diện React/Gantt.
