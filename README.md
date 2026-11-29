# VietLineage — giao diện người dùng

Giao diện VietLineage viết bằng React, TypeScript và Vite, giữ bố cục Stitch (kem – xanh rừng – vàng, font Be Vietnam Pro, logo gốc), ưu tiên màn hình máy tính. Ứng dụng **mặc định đọc và ghi dữ liệu thật qua backend VietLineage** (`phonglvn21204/VietLineage`). Dữ liệu mẫu cục bộ chỉ còn phục vụ bộ kiểm thử giao diện tự động và không bao giờ tự thay thế khi backend lỗi. Tính năng backend chưa hỗ trợ hiện nhãn “Đang hoàn thiện”, không giả lập kết quả.

Các lượt kiểm tra mới nhất: [demo và sẵn sàng public](docs/release-demo-audit-2026-10-26.md), [kịch bản hội đồng](docs/mentor-demo-2026-10-26.md), [UI desktop và cây phức tạp](docs/phase4-ui-audit-2026-10-26.md), [tra cứu quan hệ, chuyển động và tách build API](docs/desktop-continuation-2026-10-26.md). Kết quả FE không thay cho nghiệm thu BE/provider hoặc phát hành production.

Đợt yêu cầu leader ngày 27/10: đã thêm giữ email đăng ký → xác minh → đăng nhập, menu tại thành viên, sắp xếp vị trí có hoàn tác, giao diện riêng cho cây và xuất PNG/PDF tiếng Việt. Xem [hướng dẫn và kết quả kiểm tra cây](docs/leader-tree-editor-verification-2026-10-27.md). Bố cục/nền/chữ hiện chỉ giữ trong phiên trang; chưa có API đồng bộ cấu hình lên tài khoản hoặc cho cả dòng họ.

## Chạy với backend (Docker)

1. Trong repo backend, bật Docker Desktop rồi chạy (chi tiết ở `docs/local-development.md` của backend):

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\Start-LocalDev.ps1
   ```

   Stack gồm API `http://localhost:18080`, PostgreSQL, MinIO `http://localhost:19000` và dữ liệu giả lập “Họ Trần” (ba cây Demo Bắc, Demo Trung, Demo Nam).

2. Trong repo này (Node.js **22.12** trở lên):

   ```powershell
   npm.cmd ci
   npm.cmd run dev
   ```

   Mở `http://127.0.0.1:5173`. Vite chuyển `/api/v1` tới `http://127.0.0.1:18080`. Nếu backend chạy cổng khác, đặt `API_PROXY_TARGET=http://127.0.0.1:<cổng>` trong `.env.local` (chỉ origin, không thêm `/api/v1`) rồi khởi động lại.

3. Đăng nhập bằng tài khoản seed của backend: `owner@vietlineage.test` (chủ dòng họ), `reader@vietlineage.test` (thành viên), `outsider@vietlineage.test` (chưa thuộc dòng họ). Mật khẩu chung là giá trị `LOCAL_DEMO_PASSWORD` trong `.env.docker` của backend; không chép mật khẩu vào repo này.

Lưu ý khi chạy:

- Stack Docker không cấu hình gửi email nên các bước cần mã gửi qua email (đăng ký tài khoản mới, xác minh email, quên mật khẩu) không hoàn tất được trên stack này; hãy dùng tài khoản seed.
- Ảnh, tư liệu và minh chứng được tải thẳng từ trình duyệt tới kho tệp bằng đường dẫn ký sẵn, không kèm phiên đăng nhập. Khi chạy cục bộ, trang đã cho phép MinIO `http://localhost:19000`; khi triển khai, đặt `VITE_STORAGE_ALLOWED_ORIGINS` là origin HTTPS của kho tệp.
- Khi `/api/v1` cùng origin, tải lại trang khôi phục phiên qua cookie HttpOnly của backend. Token không được lưu vào Web Storage.
- Để bật đăng nhập Google, đặt `VITE_GOOGLE_CLIENT_ID` ở frontend trùng `GOOGLE_CLIENT_ID` ở backend. FE cũng đọc tên cũ `VITE_GOOGLE_OAUTH_CLIENT_ID` khi biến mới để trống. Trong Google Cloud, thêm origin frontend vào Authorized JavaScript origins.
- `npm run build` tạo bản phát hành dùng backend trong `dist/`; `npm run preview` xem thử bản này qua cùng proxy. Khi triển khai thật cần reverse proxy `/api/v1` tới backend và chuyển các đường dẫn ứng dụng về `index.html`; Vite không phải máy chủ production.
- Trên Windows, nếu `npm` báo `Cannot find module ... npm-cli.js`, dùng `npm.cmd` như các lệnh trên.

| Lệnh                                          | Mục đích                                                                                 |
| --------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `npm run dev`                                 | Chạy ứng dụng với backend (mặc định Docker cổng 18080).                                  |
| `npm run build` / `npm run preview`           | Bản phát hành dùng backend trong `dist/` và xem thử bản đó.                              |
| `npm run dev:mock`                            | Giao diện với dữ liệu mẫu cục bộ, chỉ để kiểm thử hoặc so sánh giao diện.                |
| `npm run build:mock` / `npm run preview:mock` | Bản dữ liệu mẫu trong `dist-mock/` cho bộ kiểm thử Playwright.                           |
| `npm run dev:h2`                              | Chạy với backend H2 riêng của bộ kiểm thử live (cổng 18081).                             |
| `npm run typecheck`                           | Kiểm tra TypeScript ở chế độ strict.                                                     |
| `npm run lint`                                | Kiểm tra ESLint.                                                                         |
| `npm run format` / `npm run format:check`     | Định dạng mã/tài liệu bằng Prettier hoặc kiểm tra định dạng mà không sửa tệp.            |
| `npm run test`                                | Chạy unit tests một lần bằng Vitest.                                                     |
| `npm run check`                               | Chạy typecheck, lint và unit tests.                                                      |
| `npm run check:api-build`                     | Build trong RAM và kiểm mọi chunk API không chứa tài khoản, fixture hay repository mock. |
| `npm run test:e2e:desktop`                    | Chạy Playwright trên Chrome desktop; đặt `PLAYWRIGHT_BASE_URL` tới server cần thử.       |

Kiểm thử trình duyệt:

- **Giao diện (dữ liệu mẫu):** `npm run build:mock`, mở `npm run preview:mock -- --port 5173 --strictPort` ở terminal khác, rồi `npm run test:e2e:desktop`.
- **Hợp đồng API với phản hồi chặn mạng** (không cần backend hay tài khoản): mở `npm run dev -- --port 5210 --strictPort`, đặt `PLAYWRIGHT_AUTH_API_AUDIT=true` và `PLAYWRIGHT_BASE_URL=http://127.0.0.1:5210`.
- **Live:** chỉ với backend H2 riêng `127.0.0.1:18081` và hộp thư thử `18082` (`npm run dev:h2 -- --port 5210`); xem `AI_HANDOFF.md`. Không chạy bộ live vào database của nhóm.

CI trên `main` và pull request chạy `typecheck`, `lint`, `format:check`, `test`, cả hai bản build, bộ giao diện trên bản dữ liệu mẫu và bộ hợp đồng API chặn mạng ([CI](.github/workflows/ci.yml)).

## Dữ liệu mẫu (chỉ dùng kiểm thử giao diện)

Phần này mô tả bản `npm run dev:mock` từ giai đoạn FE-first trước khi nối backend. Tài khoản, mã mời và dữ liệu dưới đây chỉ tồn tại trong trình duyệt, không có trên backend.

### FE-first bổ sung ngày 17/10/2026

Duy phụ trách FE; BE sẽ tích hợp sau. Yêu cầu dài hạn được lưu trong [project context](docs/PROJECT_CONTEXT.md), [kế hoạch hoàn thiện FE](docs/fe-completion-plan-2026-10-17.md) và `AGENTS.md`. Tiếp tục giữ giao diện Stitch kem–xanh đậm–vàng, font/logo dùng chung và desktop-first. Các màn dưới đây bổ sung ngoài danh mục 36 màn nguồn, không phải xác nhận đã hoàn thành mọi yêu cầu Review 1.

| Đường dẫn           | FE chạy thử                                                                                                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/subscription`     | So sánh gói, chu kỳ, tạo/hủy/kích hoạt đơn mô phỏng, gia hạn và lịch sử. Giá/quota là đề xuất, không thanh toán hay tự áp quyền vào cây/AI.                                             |
| `/donations`        | Chiến dịch hư cấu, đăng ký/đối chiếu, quản trị xác nhận/yêu cầu bổ sung/mở lại; tổng chỉ tính bản ghi đã xác nhận mô phỏng. Không chuyển tiền.                                          |
| `/family-records`   | Hồ sơ mở rộng với nhiều hôn phối, đúng cha–mẹ của con, ngày chính xác/chỉ năm/chưa rõ, timeline và đề xuất/duyệt có snapshot. Chưa thay dữ liệu/đường nối cây cũ.                       |
| `/requests`         | Phản ánh hồ sơ, kết quả/lịch sử, rút yêu cầu, đề xuất chỉnh sửa của mình và hàng đợi Clan Admin. Tiếp nhận phản ánh không tự sửa gia phả.                                               |
| `/platform`         | Console riêng cho Platform Admin: trạng thái không gian và cờ dịch vụ mô phỏng, lý do và nhật ký. Không cấp quyền đọc cây riêng hay thay trạng thái dịch vụ thực.                       |
| `/heritage/restore` | Giữ request AI thật ở trạng thái chưa kết nối. Nút riêng **Xem mẫu giao diện kết quả** cho phép so sánh/đánh giá/tải/lưu ảnh mẫu có nhãn và quyền riêng tư. Không xử lý ảnh người dùng. |

Tài khoản `platform@example.test`, mật khẩu thử `VietLineage2026!`, đăng nhập vào `/platform` thay vì onboarding dòng họ. Platform Administrator không còn được mặc nhiên quản trị dòng họ. Đây vẫn là phiên hư cấu cục bộ, không phải bảo mật production. Tài khoản Contributor cũ được giữ nguyên để tránh phá dữ liệu; nhóm cần chốt mapping với bộ actor chính thức.

1. Mở `/` để vào Home. Đăng ký tài khoản mới hoặc đăng nhập bằng tài khoản thử bên dưới; đăng nhập kiểm tra mật khẩu, không còn nút bỏ qua để vào thẳng quản trị.
2. Tài khoản mới đi đến `/join`. Mã mời `NGUYENDINH-2026` cho phép tham gia dòng họ hư cấu với vai trò **thành viên**, không tự mượn hồ sơ gia phả hay được cấp quyền quản trị. Yêu cầu tìm dòng họ hoặc khởi tạo dòng họ mới được lưu chờ xử lý, không giả tạo một workspace hoàn chỉnh.
3. Theo quyền tài khoản, thử thêm thành viên, sửa hồ sơ và gửi đề xuất; tài khoản quản trị khác mở `/administration/approvals` để duyệt đề xuất trong dữ liệu cục bộ. Form chỉnh sửa có chọn/tìm vợ hoặc chồng; thay đổi hôn phối luôn qua đề xuất, chưa sửa ngay gia phả khi gửi. Có thể tạo/sửa sự kiện ở `/events/new` và `/events/:eventId/edit`, xem người tham dự, RSVP, thư viện và thông báo.
4. Xem trang dòng họ công khai `/families/nguyen-dinh`, mẫu tham gia theo dòng họ và hồ sơ công khai từ QR. Trang công khai dùng dữ liệu chọn riêng, không chiếu toàn bộ hồ sơ riêng tư.
5. Đăng nhập Google, xác minh/khôi phục mật khẩu qua email và phục hồi ảnh AI cần các dịch vụ thật. Bản mẫu chỉ hiển thị trạng thái của từng luồng.

| Email thử                  | Mật khẩu thử       | Vai trò / hồ sơ liên kết            |
| -------------------------- | ------------------ | ----------------------------------- |
| `admin@example.test`       | `VietLineage2026!` | Quản trị / Nguyễn Đình An           |
| `manager@example.test`     | `VietLineage2026!` | Quản lý nội dung / Nguyễn Đình Linh |
| `member@example.test`      | `VietLineage2026!` | Thành viên / Nguyễn Đình Hùng       |
| `contributor@example.test` | `VietLineage2026!` | Cộng tác viên / Nguyễn Thị Hà       |
| `platform@example.test`    | `VietLineage2026!` | Quản trị nền tảng / console riêng   |

Đây là tài khoản hư cấu công khai dành cho kiểm thử FE. **Không sử dụng mật khẩu thật hoặc thông tin cá nhân.** Mật khẩu tài khoản tự đăng ký được băm kèm salt bằng Web Crypto, không lưu plaintext. Dữ liệu vẫn chỉ ở trình duyệt và có thể bị sửa bởi người dùng máy; đây không phải cơ chế bảo mật production.

`manager` là quản lý nội dung/sự kiện và tùy chỉnh trang dòng họ công khai, không phải quản trị gia phả. Duyệt đề xuất, ban liên lạc/phân quyền và nhật ký quản trị dòng họ dành cho `clan-admin`; `platform-admin` dùng console nền tảng riêng, không mặc nhiên có quyền Clan Admin. Cộng tác viên có thể thêm hồ sơ/gửi đề xuất theo quyền; thành viên chỉ đề xuất sửa hồ sơ được liên kết với chính tài khoản. Người gửi không được tự duyệt đề xuất của mình. Các kiểm tra này có ở điều hướng và lớp ghi dữ liệu cục bộ; BE vẫn phải kiểm tra độc lập.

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

| Đường dẫn                                                                                                 | Ý nghĩa                                        | Truy cập                        |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------- |
| `/`                                                                                                       | Giới thiệu công khai                           | Mọi người                       |
| `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`                             | Tài khoản và khôi phục                         | Mọi người; dịch vụ thật cần BE  |
| `/login/google`, `/register/google`                                                                       | Đăng nhập và đăng ký bằng Google               | Mọi người, cần cấu hình Google  |
| `/families/:familySlug`, `/public/members/:publicId`                                                      | Dữ liệu công khai mẫu                          | Mọi người                       |
| `/join`, `/families/:familySlug/join`                                                                     | Tham gia dòng họ                               | Tài khoản đang đăng nhập        |
| `/legal/privacy`, `/legal/terms`                                                                          | Thông tin pháp lý của bản frontend             | Mọi người                       |
| `/screens`                                                                                                | Công cụ đối chiếu 36 màn hình nguồn            | Chỉ dev và bật cờ riêng         |
| `/dashboard`                                                                                              | Tổng quan                                      | Đăng nhập và tham gia dòng họ   |
| `/members`, `/members/new`, `/members/:memberId`, `/members/:memberId/edit`, `/members/:memberId/qr`      | Hồ sơ, đề xuất chỉnh sửa và QR                 | Theo quyền và hồ sơ liên kết    |
| `/tree`, `/relationships`                                                                                 | Cây gia phả và tra cứu quan hệ hai người       | Đăng nhập và tham gia dòng họ   |
| `/relationships?view=generations`                                                                         | Tìm tên/mã, lọc Đời và Thế hệ theo mốc đã chọn | Đăng nhập và tham gia dòng họ   |
| `/events`, `/events/new`, `/events/:eventId`, `/events/:eventId/edit`, `/events/:eventId/participants`    | Danh sách, tạo/sửa, chi tiết và người tham dự  | Theo quyền tài khoản            |
| `/heritage`, `/heritage/restore`                                                                          | Thư viện và giao diện yêu cầu phục hồi ảnh     | Đăng nhập và tham gia dòng họ   |
| `/notifications`, `/settings/privacy`                                                                     | Thông báo và tùy chọn riêng tư                 | Tài khoản đang đăng nhập        |
| `/administration`, `/administration/permissions`, `/administration/approvals`, `/administration/activity` | Quản trị, duyệt và nhật ký cục bộ              | `clan-admin`; quyền thật cần BE |
| `/administration/public-page`                                                                             | Tùy chỉnh và áp dụng trang công khai cục bộ    | `manager` / `clan-admin`        |

Đường dẫn không tồn tại hiển thị trang thông báo. `:memberId` và `:eventId` là định danh bản ghi. [Bản đồ Stitch](docs/stitch-screen-map.md) đối chiếu từng nguồn với route hoặc trạng thái cụ thể; các URL đó không phải hợp đồng API.

## Kiểm tra giao diện

Kiểm chứng mới nhất ngày **17/10/2026**: **470 unit / 65 file đạt**, **309 Chrome production đạt / 4 skip có lý do**, **3/3 API-session với phản hồi giả đạt**. TypeScript, build, lint và định dạng đạt. Xem [biên bản pre-push](docs/pre-push-verification-2026-10-17.md) để biết phạm vi và bằng chứng. Đây không phải nghiệm thu BE hoặc khẳng định khớp live Stitch từng pixel.

Đợt FE-first trước đó cùng ngày: **430 unit / 63 file**, **297 Chrome production đạt / 4 skip có lý do**; các module mới có ảnh kiểm tra 1440/1920px. [Biên bản FE-first](docs/fe-first-verification-2026-10-17.md) phân biệt phần chạy được, dữ liệu giả, chính sách đề xuất và phần FE còn phải tích hợp tiếp. Không cộng hai lượt kiểm thử thành một tổng.

Đợt lịch sử ngày 14/10/2026: [role/readability](docs/role-readability-pilot-verification-2026-10-14.md), **354 unit / 56 file**, **280 Chrome production đạt / 4 skip**. [Ma trận quyền thời điểm đó](docs/role-capability-matrix-2026-10-14.md) chưa có console nền tảng; hành vi mới ngày 17/10 tách Platform Admin khỏi Clan Admin và được mô tả ở phần FE-first phía trên.

Đợt kiểm trước push trước đó: [báo cáo pre-push](docs/pre-push-verification-2026-10-14.md), **351 unit / 55 file**, **256 Chrome production đạt / 4 skip**, **9/9 API-session với response giả không retry**. Không cộng các lượt này vào số mới. Những dịch vụ BE thật vẫn chưa được nghiệm thu.

Đợt mẫu desktop trước đó: [kết quả đợt 1–2](docs/ui-motion-next-pilot-verification-2026-10-14.md), **337 unit / 53 file**, **237 Chromium đạt / 1 mobile-only skip**. Không cộng các số liệu lịch sử vào kết quả mới.

Đợt rà soát sâu trước đó đọc cả 36 HTML nguồn, khôi phục bố cục hồ sơ cá nhân/tưởng niệm, tra cứu Đời & Thế hệ, các phần sự kiện, phân quyền và trang công khai. Chi tiết và giới hạn đối chiếu nằm ở [biên bản rà soát sâu 11/10/2026](docs/deep-ui-verification-2026-10-11.md); các [biên bản luồng website](docs/product-flow-verification-2026-10-11.md) và [kiểm tra trước đó](docs/verification-2026-10-11.md) được giữ làm lịch sử, không phải số liệu hiện tại.

Ưu tiên hiện tại là chốt giao diện desktop; tối ưu mobile ở bước sau. Các bài mobile/tablet đã chạy được giữ làm bằng chứng hồi quy, không phải xác nhận nghiệm thu mobile.

Đợt desktop tiếp nối đã bổ sung breadcrumb/tiêu đề theo đúng màn và chế độ tra cứu, căn cùng lề với form ở laptop/full HD, giữ trang đích khi đổi đăng nhập/đăng ký/OAuth/khôi phục và mở tài liệu pháp lý ở tab riêng để không mất form. Tra cứu Đời & Thế hệ có bộ lọc nhập nháp rồi áp dụng, mốc huyết thống rõ ràng, danh sách kết quả, chọn xem và trạng thái không tìm thấy. Quan hệ vợ/chồng trong form sửa có kiểm tra liên kết và cập nhật đối ứng khi người có quyền khác duyệt; dropdown giữ avatar tròn và tự mở lên/xuống trong viewport. Kiểm chứng bản tích hợp đạt **199 unit tests / 33 files** và **52 E2E đạt + 1 skip có chủ đích / 53 selected** ở project Chromium; build/typecheck, lint và định dạng đạt. Đây là kết quả đợt FE cục bộ, không phải nghiệm thu production, mobile hoặc đối chiếu live Stitch từng pixel.

Kiểm tra tự động gồm route, ảnh/phông chữ cục bộ, tràn ngang, luồng tương tác và kiểm tra riêng vùng ngày/giờ sự kiện để bắt lỗi chồng nội dung bên trong thẻ. Menu ứng dụng trên mobile dùng dialog, hỗ trợ bàn phím/Escape và trả lại focus; hiệu ứng tôn trọng giảm chuyển động. Đây không phải chứng nhận WCAG đầy đủ hoặc khớp từng pixel. Chạy lại `npm run check`, `npm run format:check`, `npm run build` và `npm run test:e2e` sau khi sửa mã.

## Giới hạn và tích hợp

Bản mặc định dùng backend cho tài khoản/OTP, dòng họ, cây gia phả, hồ sơ và quan hệ, tra cứu xưng hô, sự kiện, website dòng họ, đóng góp, thông báo, phản ánh, quản trị và gói dịch vụ (hạn mức cây/hồ sơ, mua gói qua VNPay sandbox — gói chỉ kích hoạt khi VNPay xác nhận với backend; trang VNPay trả về không được coi là đã thanh toán); quyền luôn do backend kiểm tra ở từng yêu cầu, giao diện không tự suy quyền từ tên vai trò. Phần backend chưa có (phục hồi ảnh AI, đăng nhập Facebook, thư viện di sản chung) hiển thị “Đang hoàn thiện”; đăng nhập Google cần cấu hình Google Identity Services đã kiểm chứng. Bản dữ liệu mẫu (`dev:mock`) không có xác thực hay thực thi quyền máy chủ; vai trò/phê duyệt trong đó chỉ mô phỏng cục bộ. Cả hai bản chưa phải bản sẵn sàng production.

Xem [hướng dẫn tích hợp API](docs/api-integration.md), [bàn giao frontend/backend](docs/backend-handoff.md) và [ghi chú đối chiếu Stitch](stitch-fidelity.md). Các tài liệu này phân biệt giao diện đã hiện thực với các dịch vụ BE chưa có hợp đồng.
