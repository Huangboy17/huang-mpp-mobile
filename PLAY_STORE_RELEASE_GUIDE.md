# Hướng dẫn Phát hành lên Google Play Console — Huang MPP Reader

## 1. Tệp tải lên Google Play Console
- **Upload file:** `app-release.aab` (Android App Bundle **đã ký số**).
- **Package ID cố định:** `com.huangbuild.mppreader`
- **Tên ứng dụng:** `Huang MPP Reader – Đọc tiến độ`
- **Phiên bản đầu tiên:** `versionCode = 1`, `versionName = 1.0.0` (mỗi lần cập nhật mới trên Play Console, tăng `versionCode` trong `android/app/build.gradle`).

## 2. Tài nguyên đồ họa & Chính sách đã tạo sẵn
- **App Icon (512×512 PNG):** `store-assets/play-store-icon-512.png`
- **Feature Graphic (1024×500 PNG):** `store-assets/play-store-feature-graphic-1024x500.png`
- **Privacy Policy URL (bắt buộc trên Play Console):** `https://huang-mpp-mobile.vercel.app/privacy.html`
- **Data Safety (An toàn dữ liệu):** Bản v1.0 không thu thập dữ liệu người dùng, không yêu cầu đăng nhập, không có Advertising ID → chọn **"No, my app does not collect or share any of the required user data types"**.

## 3. Sao lưu Khóa ký số (RẤT QUAN TRỌNG)
Khóa ký số đã được tạo cục bộ trên máy của bạn và **đã loại trừ khỏi Git** (`.gitignore`):
- File khóa: `android/app/release/huang-mpp-release.jks`
- Mật khẩu & Alias: `android/keystore.properties`
- Bản mã hóa Base64 cho GitHub Secrets: `android/app/release/huang-mpp-release.jks.b64.txt`

> **Lưu ý:** Hãy sao lưu 2 file `huang-mpp-release.jks` và `keystore.properties` vào Google Drive hoặc USB cá nhân. Mất khóa này sẽ không thể ký các bản cập nhật sau cho cùng Package ID (nếu chưa bật Play App Signing reset).

## 4. Build tự động file `app-release.aab` đã ký số bằng GitHub Actions
1. Tạo 1 repo trống mới trên GitHub (ví dụ `huang-mpp-mobile`) và push dự án này lên.
2. Vào **GitHub Repo → Settings → Secrets and variables → Actions → New repository secret**, thêm đúng 4 secret (lấy giá trị từ `android/keystore.properties` và `android/app/release/huang-mpp-release.jks.b64.txt`):
   - `ANDROID_KEYSTORE_BASE64`: toàn bộ nội dung file `huang-mpp-release.jks.b64.txt`
   - `ANDROID_KEYSTORE_PASSWORD`: giá trị `storePassword`
   - `ANDROID_KEY_ALIAS`: `huangmppreader`
   - `ANDROID_KEY_PASSWORD`: giá trị `keyPassword`
3. Vào tab **Actions → Build Signed Android AAB & Debug APK → Run workflow**.
4. Tải artifact **`huang-mpp-reader-release-aab`** (`app-release.aab`) để tải thẳng lên Google Play Console và **`huang-mpp-reader-debug-apk`** (`app-debug.apk`) để cài test trực tiếp trên điện thoại Android.

## 5. Bật lại Google AdMob ở phiên bản v1.1 (khi cần)
1. Chạy `npm install @capacitor-community/admob` và `npx cap sync android`.
2. Thêm `<meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="ca-app-pub-XXXX~YYYY" />` vào `android/app/src/main/AndroidManifest.xml` bằng Production App ID thật từ tài khoản AdMob.
3. Gắn Production Banner/Interstitial Unit ID trong `src/services/adMobService.js` (giữ nguyên quy tắc không hiện trên màn hình Gantt).
