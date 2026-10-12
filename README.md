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
3. Theo quyền tài khoản, thử thêm thành viên, sửa hồ sơ và gửi đề xuất; tài khoản quản trị khác mở `/administration/approvals` để duyệt đề xuất trong dữ liệu cục bộ. Form chỉnh sửa có chọn/tìm vợ hoặc chồng; thay đổi hôn phối luôn qua đề xuất, chưa sửa ngay gia phả khi gửi. Có thể tạo/sửa sự kiện ở `/events/new` và `/events/:eventId/edit`, xem người tham dự, RSVP, thư viện và thông báo.
4. Xem trang dòng họ công khai `/families/nguyen-dinh`, mẫu tham gia theo dòng họ và hồ sơ công khai từ QR. Trang công khai dùng dữ liệu chọn riêng, không chiếu toàn bộ hồ sơ riêng tư.
5. Google/Facebook, xác minh/khôi phục mật khẩu qua email và phục hồi ảnh AI chưa có dịch vụ thật. Luồng FE và điểm tích hợp được chuẩn bị; giao diện không giả báo email đã gửi, OAuth đã thành công hoặc ảnh đã phục hồi.

| Email thử                  | Mật khẩu thử       | Vai trò / hồ sơ liên kết            |
| -------------------------- | ------------------ | ----------------------------------- |
| `admin@example.test`       | `VietLineage2026!` | Quản trị / Nguyễn Đình An           |
| `manager@example.test`     | `VietLineage2026!` | Quản lý nội dung / Nguyễn Đình Linh |
| `member@example.test`      | `VietLineage2026!` | Thành viên / Nguyễn Đình Hùng       |
| `contributor@example.test` | `VietLineage2026!` | Cộng tác viên / Nguyễn Thị Hà       |

Đây là tài khoản hư cấu công khai dành cho kiểm thử FE. **Không sử dụng mật khẩu thật hoặc thông tin cá nhân.** Mật khẩu tài khoản tự đăng ký được băm kèm salt bằng Web Crypto, không lưu plaintext. Dữ liệu vẫn chỉ ở trình duyệt và có thể bị sửa bởi người dùng máy; đây không phải cơ chế bảo mật production.

`manager` là quản lý nội dung/sự kiện và tùy chỉnh trang dòng họ công khai, không phải quản trị gia phả. Duyệt đề xuất, ban liên lạc/phân quyền và nhật ký quản trị dành cho `clan-admin`/`platform-admin`. Cộng tác viên có thể thêm hồ sơ/gửi đề xuất theo quyền; thành viên chỉ đề xuất sửa hồ sơ được liên kết với chính tài khoản. Người gửi không được tự duyệt đề xuất của mình. Các kiểm tra này có ở điều hướng và lớp ghi dữ liệu cục bộ; BE vẫn phải kiểm tra độc lập.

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

| Đường dẫn                                                                                                 | Ý nghĩa                                        | Truy cập                                           |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------------- |
| `/`                                                                                                       | Giới thiệu công khai                           | Mọi người                                          |
| `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`                             | Tài khoản và khôi phục                         | Mọi người; dịch vụ thật cần BE                     |
| `/login/:provider`, `/register/:provider`, `/auth/callback`                                               | Luồng chuyển tiếp Google/Facebook              | Mọi người; OAuth thật cần BE                       |
| `/families/:familySlug`, `/public/members/:publicId`                                                      | Dữ liệu công khai mẫu                          | Mọi người                                          |
| `/join`, `/families/:familySlug/join`                                                                     | Tham gia dòng họ                               | Tài khoản đang đăng nhập                           |
| `/legal/privacy`, `/legal/terms`                                                                          | Thông tin pháp lý của bản frontend             | Mọi người                                          |
| `/screens`                                                                                                | Công cụ đối chiếu 36 màn hình nguồn            | Chỉ dev và bật cờ riêng                            |
| `/dashboard`                                                                                              | Tổng quan                                      | Đăng nhập và tham gia dòng họ                      |
| `/members`, `/members/new`, `/members/:memberId`, `/members/:memberId/edit`, `/members/:memberId/qr`      | Hồ sơ, đề xuất chỉnh sửa và QR                 | Theo quyền và hồ sơ liên kết                       |
| `/tree`, `/relationships`                                                                                 | Cây gia phả và tra cứu quan hệ hai người       | Đăng nhập và tham gia dòng họ                      |
| `/relationships?view=generations`                                                                         | Tìm tên/mã, lọc Đời và Thế hệ theo mốc đã chọn | Đăng nhập và tham gia dòng họ                      |
| `/events`, `/events/new`, `/events/:eventId`, `/events/:eventId/edit`, `/events/:eventId/participants`    | Danh sách, tạo/sửa, chi tiết và người tham dự  | Theo quyền tài khoản                               |
| `/heritage`, `/heritage/restore`                                                                          | Thư viện và giao diện yêu cầu phục hồi ảnh     | Đăng nhập và tham gia dòng họ                      |
| `/notifications`, `/settings/privacy`                                                                     | Thông báo và tùy chọn riêng tư                 | Tài khoản đang đăng nhập                           |
| `/administration`, `/administration/permissions`, `/administration/approvals`, `/administration/activity` | Quản trị, duyệt và nhật ký cục bộ              | `clan-admin` / `platform-admin`; quyền thật cần BE |
| `/administration/public-page`                                                                             | Tùy chỉnh và áp dụng trang công khai cục bộ    | `manager` / `clan-admin` / `platform-admin`        |

Đường dẫn không tồn tại hiển thị trang thông báo. `:memberId` và `:eventId` là định danh bản ghi. [Bản đồ Stitch](docs/stitch-screen-map.md) đối chiếu từng nguồn với route hoặc trạng thái cụ thể; các URL đó không phải hợp đồng API.

## Kiểm tra giao diện

Đợt rà soát sâu đọc cả 36 HTML nguồn, khôi phục bố cục hồ sơ cá nhân/tưởng niệm, tra cứu Đời & Thế hệ, các phần sự kiện, phân quyền và trang công khai. Kết quả tích hợp mới nhất và giới hạn đối chiếu nằm ở [biên bản rà soát sâu 11/10/2026](docs/deep-ui-verification-2026-10-11.md); các [biên bản luồng website](docs/product-flow-verification-2026-10-11.md) và [kiểm tra trước đó](docs/verification-2026-10-11.md) được giữ làm lịch sử, không phải số liệu hiện tại.

Ưu tiên hiện tại là chốt giao diện desktop; tối ưu mobile ở bước sau. Các bài mobile/tablet đã chạy được giữ làm bằng chứng hồi quy, không phải xác nhận nghiệm thu mobile.

Đợt desktop tiếp nối đã bổ sung breadcrumb/tiêu đề theo đúng màn và chế độ tra cứu, căn cùng lề với form ở laptop/full HD, giữ trang đích khi đổi đăng nhập/đăng ký/OAuth/khôi phục và mở tài liệu pháp lý ở tab riêng để không mất form. Tra cứu Đời & Thế hệ có bộ lọc nhập nháp rồi áp dụng, mốc huyết thống rõ ràng, danh sách kết quả, chọn xem và trạng thái không tìm thấy. Quan hệ vợ/chồng trong form sửa có kiểm tra liên kết và cập nhật đối ứng khi người có quyền khác duyệt; dropdown giữ avatar tròn và tự mở lên/xuống trong viewport. Kiểm chứng bản tích hợp đạt **199 unit tests / 33 files** và **52 E2E đạt + 1 skip có chủ đích / 53 selected** ở project Chromium; build/typecheck, lint và định dạng đạt. Đây là kết quả đợt FE cục bộ, không phải nghiệm thu production, mobile hoặc đối chiếu live Stitch từng pixel.

Kiểm tra tự động gồm route, ảnh/phông chữ cục bộ, tràn ngang, luồng tương tác và kiểm tra riêng vùng ngày/giờ sự kiện để bắt lỗi chồng nội dung bên trong thẻ. Menu ứng dụng trên mobile dùng dialog, hỗ trợ bàn phím/Escape và trả lại focus; hiệu ứng tôn trọng giảm chuyển động. Đây không phải chứng nhận WCAG đầy đủ hoặc khớp từng pixel. Chạy lại `npm run check`, `npm run format:check`, `npm run build` và `npm run test:e2e` sau khi sửa mã.

## Giới hạn và tích hợp

Bản demo **không có xác thực thật, thực thi quyền máy chủ, đồng bộ dữ liệu, gửi thông báo/email, OAuth, công bố hoặc phục hồi AI thật**. Vai trò và phê duyệt trong giao diện chỉ là mô phỏng cục bộ. `VITE_DATA_MODE=api` hiện chỉ có adapter xác thực theo hợp đồng đề xuất; các miền nghiệp vụ chưa có adapter BE đầy đủ và không tự chuyển sang fixture khi thiếu kết nối. Không xem chế độ đó là bản sẵn sàng production.

Xem [hướng dẫn tích hợp API](docs/api-integration.md), [bàn giao frontend/backend](docs/backend-handoff.md) và [ghi chú đối chiếu Stitch](stitch-fidelity.md). Các tài liệu này phân biệt giao diện đã hiện thực với các dịch vụ BE chưa có hợp đồng.
