# VietLineage Mobile (Flutter)

Thư mục này dành riêng cho ứng dụng di động **VietLineage Mobile** viết bằng **Flutter**, nằm chung trong repository `VietLineage---FrontEnd` để đồng bộ với bản Web và Backend.

## 1. Bắt đầu nhanh cho thành viên phụ trách Mobile

Nếu chưa khởi tạo project Flutter trong thư mục này, đứng tại `mobile/` và chạy:

```bash
cd mobile
flutter create --org com.vietlineage --project-name vietlineage_mobile .
```

Nếu đã có sẵn source Flutter ở máy cá nhân, bạn có thể chép thẳng vào thư mục `mobile/` (giữ lại file `README.md` này hoặc cập nhật thêm hướng dẫn chạy).

> **Quy ước Git:**
> - Tạo nhánh riêng khi phát triển (ví dụ: `git checkout -b feat/flutter-mobile`).
> - Mọi code Mobile nằm gọn trong `mobile/`; không sửa code Web ở `src/` trừ khi có thoả thuận trước.
> - Thư mục `mobile/` đã được loại trừ khỏi ESLint (`eslint.config.js`), Prettier (`.prettierignore`) và đã khai báo ignore các file build Flutter/Android/iOS trong `.gitignore` ở thư mục gốc.

## 2. Kiến trúc 8 package theo Report 4

Cấu trúc thư mục `lib/` nên bám theo sơ đồ kiến trúc Mobile đã duyệt trong Report 4:

- `lib/app/` — Entry point, cấu hình router (`go_router`), dependency injection, khung web preview (nếu build Flutter Web).
- `lib/presentation/` — Các màn hình và UI state (Đăng nhập, Chọn dòng họ, Cây gia phả, Hồ sơ thành viên, Sự kiện, Website dòng họ...).
- `lib/application/` — Controller / Use cases điều phối session, ngữ cảnh dòng họ và nghiệp vụ (chỉ phụ thuộc `domain`).
- `lib/domain/` — Model thuần Dart (`Account`, `Clan`, `FamilyTree`, `FamilyMember`, `Relationship`...), rules và interface repository.
- `lib/data/` — Triển khai repository và ánh xạ DTO ↔ Domain model.
- `lib/api_client/` — HTTP client (`dio`), interceptor tự động gắn `Bearer` token / refresh token và map lỗi từ Backend.
- `lib/session_store/` — Lưu `accessToken`, `refreshToken`, `activeClanId` bằng storage bảo mật (`flutter_secure_storage`).
- `lib/shared_ui/` — Design tokens, theme, font và widget dùng chung.

## 3. Kết nối Backend & Đồng bộ giao diện với Web

- **Backend REST API (local):** `http://127.0.0.1:18080/api/v1`
  - Khi chạy trên **Android Emulator**, dùng `adb reverse` để gọi thẳng `127.0.0.1`:
    ```bash
    adb reverse tcp:18080 tcp:18080
    adb reverse tcp:19000 tcp:19000
    flutter run --dart-define=API_BASE_URL=http://127.0.0.1:18080
    ```
  - **Auth JWT cho Mobile:** `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh` và `POST /api/v1/auth/logout` đều hỗ trợ truyền `refreshToken` trực tiếp trong JSON body (không phụ thuộc cookie trình duyệt).
- **Đồng bộ giao diện với Web:**
  - Bảng màu chuẩn tham khảo tại `../src/shared/styles/tokens.css` (Emerald `#012D1D`, Paper `#F5F0E6`, Surface `#FBF8F1`, Heritage Gold `#C6922E` / `#885B25`, Heritage Red `#741417`, Border `#D8CEBC`).
  - Font chữ `Be Vietnam Pro` có sẵn tại `../public/assets/be-vietnam-pro-*.ttf`.
  - Bảng dịch mã lỗi tiếng Việt từ Backend tham khảo tại `../src/shared/api/client.ts`.
