# VietLineage frontend

Giao diện VietLineage viết bằng React, TypeScript và Vite. Cả **36 màn hình nguồn Stitch** đã có route hoặc biến thể/trạng thái tương ứng trong frontend. Đây là bản chạy với dữ liệu mẫu và lưu trữ cục bộ; các dịch vụ tài khoản, phân quyền, thông báo, công bố và AI vẫn cần backend.

## Chạy trên máy

Yêu cầu Node.js **22.12 trở lên** và npm. Từ thư mục dự án:

```bash
npm ci
npm run dev
```

Mở địa chỉ Vite in ra ở terminal (mặc định `http://127.0.0.1:5173`). `.env.example` đã chọn `VITE_DATA_MODE=mock`; không cần sao chép tệp môi trường để xem demo. Khi cấu hình riêng, dùng `.env.local` và nhớ rằng mọi biến `VITE_*` đều công khai trong trình duyệt.

Trên máy Windows hiện tại, lệnh `npm` trong PowerShell đang trỏ tới một bản cài toàn cục bị thiếu tệp. Nếu gặp lỗi `Cannot find module ... npm-cli.js`, dùng `npm.cmd ci` và `npm.cmd run dev` thay cho `npm`.

| Lệnh                                      | Mục đích                                                                      |
| ----------------------------------------- | ----------------------------------------------------------------------------- |
| `npm run typecheck`                       | Kiểm tra TypeScript ở chế độ strict.                                          |
| `npm run lint`                            | Kiểm tra ESLint.                                                              |
| `npm run format` / `npm run format:check` | Định dạng mã/tài liệu bằng Prettier hoặc kiểm tra định dạng mà không sửa tệp. |
| `npm run test`                            | Chạy unit tests một lần bằng Vitest.                                          |
| `npm run check`                           | Chạy typecheck, lint và unit tests.                                           |
| `npm run build`                           | Kiểm tra TypeScript và tạo bản phát hành trong `dist/`.                       |
| `npm run preview`                         | Xem thử bản đã build trên máy.                                                |
| `npm run test:e2e`                        | Chạy Playwright với Chrome đã cài; mở `npm run dev` ở terminal khác trước.    |

Pull request chạy `typecheck`, `lint`, `format:check`, `test` và `build` qua [CI](.github/workflows/ci.yml). Khi triển khai, máy chủ web cần chuyển các đường dẫn ứng dụng về `index.html` để React Router xử lý khi tải lại trang.

## Chạy thử như một website

1. Mở `/` để vào Home. Đăng ký tài khoản mới hoặc đăng nhập bằng tài khoản thử bên dưới; đăng nhập kiểm tra mật khẩu, không còn nút bỏ qua để vào thẳng quản trị.
2. Tài khoản mới đi đến `/join`. Mã mời `NGUYENDINH-2026` cho phép tham gia dòng họ hư cấu với vai trò **thành viên**, không tự mượn hồ sơ gia phả hay được cấp quyền quản trị. Yêu cầu tìm dòng họ hoặc khởi tạo dòng họ mới được lưu chờ xử lý, không giả tạo một workspace hoàn chỉnh.
3. Theo quyền tài khoản, thử thêm thành viên, sửa hồ sơ và gửi đề xuất; tài khoản quản trị mở `/administration/approvals` để duyệt đề xuất trong dữ liệu cục bộ. Có thể tạo/sửa sự kiện ở `/events/new` và `/events/:eventId/edit`, xem người tham dự, RSVP, thư viện và thông báo.
4. Xem trang dòng họ công khai `/families/nguyen-dinh`, mẫu tham gia theo dòng họ và hồ sơ công khai từ QR. Trang công khai dùng dữ liệu chọn riêng, không chiếu toàn bộ hồ sơ riêng tư.
5. Google/Facebook, xác minh/khôi phục mật khẩu qua email và phục hồi ảnh AI chưa có dịch vụ thật. Luồng FE và điểm tích hợp được chuẩn bị; giao diện không giả báo email đã gửi, OAuth đã thành công hoặc ảnh đã phục hồi.

| Email thử                  | Mật khẩu thử       | Vai trò / hồ sơ liên kết      |
| -------------------------- | ------------------ | ----------------------------- |
| `admin@example.test`       | `VietLineage2026!` | Quản trị / Nguyễn Đình An     |
| `member@example.test`      | `VietLineage2026!` | Thành viên / Nguyễn Đình Hùng |
| `contributor@example.test` | `VietLineage2026!` | Cộng tác viên / Nguyễn Thị Hà |

Đây là tài khoản hư cấu công khai dành cho kiểm thử FE. **Không sử dụng mật khẩu thật hoặc thông tin cá nhân.** Mật khẩu tài khoản tự đăng ký được băm kèm salt bằng Web Crypto, không lưu plaintext. Dữ liệu vẫn chỉ ở trình duyệt và có thể bị sửa bởi người dùng máy; đây không phải cơ chế bảo mật production.

Phiên thông thường lưu trong `sessionStorage` trong 12 giờ; chọn ghi nhớ đăng nhập dùng `localStorage` trong 30 ngày. Hồ sơ và sự kiện cùng chia sẻ dữ liệu của một dòng họ hư cấu; bản nháp cá nhân, phản hồi và tùy chọn được gắn với tài khoản. Ảnh/tài liệu cá nhân và tư liệu đính kèm sự kiện được lưu bằng IndexedDB, mở lại được sau khi tải lại trang. Album và tư liệu cá nhân tách riêng từng tài khoản. Xóa dữ liệu trang sẽ xóa thay đổi cục bộ. Không có đồng bộ giữa thiết bị hay tải tệp lên máy chủ.

Danh mục nguồn Stitch không xuất hiện trong điều hướng người dùng. Khi cần đối chiếu trong môi trường phát triển, bật `VITE_ENABLE_SCREEN_CATALOG=true` và mở `/screens`; bản build phát hành không mở route này.

Logo dùng chung là ảnh gốc từ trang chủ Stitch, được lưu tại `public/assets/stitch-logo.png`. Các ảnh `stitch-login-house.jpg`, `stitch-hero-temple.jpg` và `stitch-family-memory.jpg` đã được lưu cục bộ từ URL trong export. Ba ảnh `ceremony-{01,02,03}.jpg` là tư liệu nghi lễ minh họa từ bộ giao diện đã cung cấp, không phải ảnh của sự kiện demo. Font Be Vietnam Pro cũng được phục vụ cục bộ.

## Cấu trúc dự án

```text
src/
  app/                 Provider, layout, route tree và registry 36 màn hình
  features/
    auth/              Phiên, đăng ký, khôi phục và OAuth handoff
    administration/    Ban liên lạc, phân quyền mẫu, duyệt, nhật ký, trang công khai
    members/           Hồ sơ, biểu mẫu, đề xuất và QR
    genealogy/         Cây gia phả và tra cứu quan hệ
    events/            Lịch, biểu mẫu tạo/sửa, người tham dự và RSVP
    heritage/          Thư viện và giao diện phục hồi ảnh
    notifications/     Trung tâm thông báo và tùy chọn
    public/            Trang chủ, dòng họ, tham gia và hồ sơ công khai
    settings/          Tùy chọn riêng tư
  shared/
    api/               HTTP transport có kiểm tra phản hồi
    config/            Chế độ dữ liệu và cấu hình công khai
    lib/ styles/ ui/   Tiện ích, token, kiểu và UI dùng chung
  mocks/                Fixture và adapter phát triển được gắn nhãn rõ
tests/e2e/             Kiểm tra luồng và kích thước màn hình
```

Mỗi tính năng sở hữu trang, kiểu dữ liệu, kiểm tra đầu vào và repository/adapter của mình. `app/` ghép route, layout và provider; `shared/` chỉ chứa phần dùng chung. `@/` trỏ tới `src/`. Thêm route tại `src/app/routes/AppRoutes.tsx` và giữ [registry màn hình](src/app/routes/stitch-screens.ts) đúng với nguồn. Quy ước chi tiết ở [kiến trúc frontend](docs/frontend-architecture.md).

### Đường dẫn hiện tại

| Đường dẫn                                                                                                                                | Ý nghĩa                                         | Truy cập                            |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------- |
| `/`                                                                                                                                      | Giới thiệu công khai                            | Mọi người                           |
| `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`                                                            | Tài khoản và khôi phục                          | Mọi người; dịch vụ thật cần BE      |
| `/login/:provider`, `/register/:provider`, `/auth/callback`                                                                              | Luồng chuyển tiếp Google/Facebook               | Mọi người; OAuth thật cần BE        |
| `/families/:familySlug`, `/public/members/:publicId`                                                                                     | Dữ liệu công khai mẫu                           | Mọi người                           |
| `/join`, `/families/:familySlug/join`                                                                                                    | Tham gia dòng họ                                | Tài khoản đang đăng nhập            |
| `/legal/privacy`, `/legal/terms`                                                                                                         | Thông tin pháp lý của bản frontend              | Mọi người                           |
| `/screens`                                                                                                                               | Công cụ đối chiếu 36 màn hình nguồn             | Chỉ dev và bật cờ riêng             |
| `/dashboard`                                                                                                                             | Tổng quan                                       | Đăng nhập và tham gia dòng họ       |
| `/members`, `/members/new`, `/members/:memberId`, `/members/:memberId/edit`, `/members/:memberId/qr`                                     | Hồ sơ, đề xuất chỉnh sửa và QR                  | Theo quyền và hồ sơ liên kết        |
| `/tree`, `/relationships`                                                                                                                | Cây gia phả và tra cứu quan hệ hai người        | Đăng nhập và tham gia dòng họ       |
| `/relationships?view=generations`                                                                                                        | Tra cứu đời/thế hệ và tuyến cha mẹ từ hồ sơ mẫu | Đăng nhập và tham gia dòng họ       |
| `/events`, `/events/new`, `/events/:eventId`, `/events/:eventId/edit`, `/events/:eventId/participants`                                   | Danh sách, tạo/sửa, chi tiết và người tham dự   | Theo quyền tài khoản                |
| `/heritage`, `/heritage/restore`                                                                                                         | Thư viện và giao diện yêu cầu phục hồi ảnh      | Đăng nhập và tham gia dòng họ       |
| `/notifications`, `/settings/privacy`                                                                                                    | Thông báo và tùy chọn riêng tư                  | Tài khoản đang đăng nhập            |
| `/administration`, `/administration/permissions`, `/administration/approvals`, `/administration/activity`, `/administration/public-page` | Quản trị và công bố cục bộ                      | Vai trò quản trị; quyền thật cần BE |

Đường dẫn không tồn tại hiển thị trang thông báo. `:memberId` và `:eventId` là định danh bản ghi. [Bản đồ Stitch](docs/stitch-screen-map.md) đối chiếu từng nguồn với route hoặc trạng thái cụ thể; các URL đó không phải hợp đồng API.

## Kiểm tra giao diện

Các bài kiểm tra bao gồm route tương ứng với 36 ID nguồn trên desktop/mobile, ảnh, tràn ngang và các luồng tương tác quan trọng. [Biên bản kiểm tra luồng website 11/10/2026](docs/product-flow-verification-2026-10-11.md) ghi kết quả hiện tại: 110 unit tests và 61 browser tests đạt, một bài menu mobile được bỏ qua có chủ đích trên desktop. [Biên bản trước đó](docs/verification-2026-10-11.md) được giữ làm lịch sử. Chạy lại `npm run check`, `npm run format:check`, `npm run build` và `npm run test:e2e` sau khi sửa mã. Kiểm tra route và bố cục không chứng minh độ khớp từng pixel hoặc dịch vụ backend.

## Giới hạn và tích hợp

Bản demo **không có xác thực thật, thực thi quyền máy chủ, đồng bộ dữ liệu, gửi thông báo/email, OAuth, công bố hoặc phục hồi AI thật**. Vai trò và phê duyệt trong giao diện chỉ là mô phỏng cục bộ. `VITE_DATA_MODE=api` hiện chỉ có adapter xác thực theo hợp đồng đề xuất; các miền nghiệp vụ chưa có adapter BE đầy đủ và không tự chuyển sang fixture khi thiếu kết nối. Không xem chế độ đó là bản sẵn sàng production.

Xem [hướng dẫn tích hợp API](docs/api-integration.md), [bàn giao frontend/backend](docs/backend-handoff.md) và [ghi chú đối chiếu Stitch](stitch-fidelity.md). Các tài liệu này phân biệt giao diện đã hiện thực với các dịch vụ BE chưa có hợp đồng.
