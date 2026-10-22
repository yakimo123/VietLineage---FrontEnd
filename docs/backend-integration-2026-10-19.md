# Tích hợp FE–BE đợt 1 — 19/10/2026

> Tài liệu lịch sử. Từ 22/10 lệnh chạy đã đổi: `npm run dev`/`build`/`preview` dùng BE (stack Docker cổng 18080), `npm run dev:h2` dùng BE H2 riêng 18081 của bộ live, `dev:mock`/`build:mock` chỉ cho kiểm thử giao diện; `build:api`/`preview:api` và `dist-api/` không còn. Xem README và `AI_HANDOFF.md`.

## Phạm vi đã làm

Duy cung cấp repo BE và yêu cầu bắt đầu tích hợp. Checkout tham chiếu riêng: `../VietLineage-Backend`, SHA `9548d34ca370a46eaeef867c9c7e5840ffaa3ca7`. Không sửa source, migration, policy, dữ liệu dùng chung hoặc remote BE; không commit/push trong đợt này. Bản demo cũ ở checkout riêng vẫn được giữ nguyên.

- Adapter tài khoản dùng đúng `/api/v1/auth/*` và `/api/v1/users/me`, giải bọc Spring `ApiResponse<T>`, ID số an toàn, body đăng nhập `{email,password}`.
- Đăng ký → OTP xác minh email; quên mật khẩu → OTP → reset token có hạn → mật khẩu mới. Không dùng hợp đồng liên kết email giả định cũ. Lỗi SMTP/503 không được biến thành đã gửi/xác minh thành công.
- JWT/refresh rotation, gộp refresh đồng thời, tối đa một retry sau 401, kiểm tra epoch trước retry và trước áp dụng phản hồi. Request của A không được mượn token B. Hủy query và timeout 15 giây cùng có hiệu lực.
- Token chỉ ở RAM, không URL, localStorage, sessionStorage hoặc query cache. Đăng nhập chỉ kích hoạt token khi UI attempt vẫn hiện hành. Đăng xuất xóa phiên local ngay cả khi server không thể thu hồi refresh token; lỗi mạng không phải bằng chứng thu hồi server thành công. Không bật ghi nhớ dài hạn trước hợp đồng cookie/BFF an toàn.
- `/workspace`: danh mục dòng họ phân trang → BE kiểm quyền mở cây → graph/hồ sơ và tra quan hệ từ server. Giữ nhiều hôn phối, từng cạnh cha/mẹ/con, trạng thái hôn phối, structured date, ngày chưa rõ, archive/life status và giới hạn truy vấn. Không ép dữ liệu sang model cũ chỉ có một `spouseId` hoặc bịa ngày 01/01.
- Kiểm tra ID cây/dòng họ/hồ sơ và phạm vi phản hồi; đổi cây/dòng họ/tài khoản không tiếp tục hiển thị dữ liệu scope cũ. Từ chối 403/404 không có fixture thay thế. SVG đường gấp vuông góc, bố trí riêng các loại cạnh và bảng quan hệ để đọc chính xác lịch sử/cha mẹ.
- Giữ font/logo/palette Stitch kem–xanh–vàng và desktop-first. Mock vẫn là chế độ mặc định; các flow cũ không bị thay bằng trang API thử quyền.

## Những gì chưa được nối hoặc chưa được nghiệm thu

`/users/me` không trả memberships/capabilities. `/clans` là danh mục toàn hệ thống, **không phải** danh sách đã tham gia. FE không suy chủ sở hữu từ role `LEADER`, không gán Manager/Platform quyền đọc cây riêng. Vì vậy API mode chưa bật các màn quản trị/ghi/duyệt cũ; tài khoản server đi vào `/workspace` chỉ đọc. Trường `role: member` nội bộ là giá trị điều hướng tối thiểu, không phải khẳng định vai trò BE.

Các API ghi gia phả, proposals/reviews, events/media, website, notification, donation và moderation cần các adapter tiếp theo. API workspace không chứng minh toàn bộ dự án đã nối BE. Xem [đối chiếu controller/DTO/ACL và việc cần team chốt](backend-contract-audit-2026-10-19.md).

Google BE nhận ID token nhưng FE chưa tích hợp GIS đã kiểm chứng hoặc có Client ID. Facebook chưa có controller. AI/subscription/payment/album/RSVP/public member QR chưa có API tương ứng; một số sharing/report/bank/proof policy mặc định đóng. Không tự mở policy, giả provider hay thêm endpoint suy đoán.

Đọc nhiều cây được BE cấp quyền đã kiểm được trong local. Điều đó **không chứng minh** một người có định danh xuyên cây, ACL theo nhánh/chi hoặc full life-event timeline đã hoàn tất. Không lấy giới hạn `depth=20`/100 nodes của lần đọc làm quy tắc gói dịch vụ.

## Chạy FE

```powershell
# Chế độ mô phỏng cũ, không cần BE
npm.cmd run dev

# Chế độ BE: cùng origin /api/v1, proxy mặc định 127.0.0.1:18081
npm.cmd run dev:api -- --port 5210

# Build tách biệt
npm.cmd run build
npm.cmd run build:api
npm.cmd run preview:api -- --port 5211
```

Mock xuất `dist/`, API xuất `dist-api/`. Vite là dev/preview server, không phải phương án production hosting. Deploy cần reverse proxy `/api/v1` hoặc CORS đã kiểm chứng. Nếu BE local khác cổng, đặt **server-only** `API_PROXY_TARGET=http://127.0.0.1:18080` trong `.env.backend.local`, khởi động lại Vite. Target chỉ là origin, không thêm `/api/v1`; mọi `VITE_*` là công khai, tuyệt đối không đặt secret BE vào FE.

## Runtime kiểm thử của đợt này

- Maven 3.9.12 tải từ Apache, kiểm SHA512; compile/package BE bằng JBR Java 21 với target 17 theo POM, `-DskipTests`. Build thành công; đây **không phải** chạy toàn bộ regression backend.
- BE bind `127.0.0.1:18081`, datasource **H2 in-memory riêng**, `create-drop`, Flyway tắt, DDL halt-on-error, H2 console tắt. Không kết nối PostgreSQL hoặc DB của nhóm.
- SMTP fixture bind `127.0.0.1:1026`; mailbox reader `127.0.0.1:18082`. Chỉ nhận `fe-*@example.test`, không relay/không email ra ngoài/không lưu thư hoặc OTP ra disk. Đây là mô phỏng hạ tầng email, **không phải nghiệm thu Gmail/SMTP production**.
- Khởi động đầu tiên bị sandbox chặn loopback; đã chạy lại với quyền socket local và kiểm health `UP`. Không sửa security BE để vượt lỗi đó.

Hộp thư chỉ khởi động khi opt-in rõ:

```powershell
$env:VIETLINEAGE_LOCAL_TEST_MAILBOX='true'
node tests/support/local-mailbox.mjs
```

Cho **instance H2 dùng riêng này**, khởi động JAR BE với các tham số sau (JAR đã build từ repo BE). Không sao chép cấu hình test này sang shared DB/production:

```powershell
java -jar target/project-0.0.1-SNAPSHOT.jar --spring.profiles.active=default --server.address=127.0.0.1 --server.port=18081 '--spring.datasource.url=jdbc:h2:mem:vl_fe_integration_20261019;DB_CLOSE_DELAY=-1;DB_CLOSE_ON_EXIT=FALSE;MODE=PostgreSQL' --spring.jpa.hibernate.ddl-auto=create-drop --spring.jpa.properties.hibernate.hbm2ddl.halt_on_error=true --spring.h2.console.enabled=false --spring.flyway.enabled=false --management.health.mail.enabled=false --logging.level.root=WARN --logging.level.com.company.project=WARN --logging.level.org.springframework.boot.autoconfigure.security=ERROR --spring.mail.host=127.0.0.1 --spring.mail.port=1026 --spring.mail.username=no-reply@example.test --spring.mail.properties.mail.smtp.auth=false --spring.mail.properties.mail.smtp.starttls.enable=false --spring.mail.properties.mail.smtp.starttls.required=false
```

Trong phiên này dùng Java tại `C:\Program Files\Android\Android Studio\jbr\bin\java.exe` vì Java/Maven chưa ở PATH. Java 17 của nhóm có thể dùng theo POM nhưng không coi runtime Java 17 là đã thử trong đợt này. Auth/TLS của SMTP chỉ tắt vì đây là test sink loopback, không áp dụng cho SMTP thật.

### Tài khoản preview công khai, dữ liệu hoàn toàn giả

Trang: `http://127.0.0.1:5210/` → Đăng nhập.

| Email                           | Mật khẩu thử           |
| ------------------------------- | ---------------------- |
| `fe-preview-owner@example.test` | `TestVietLineage2026!` |

Chọn “Dòng họ Nguyễn — dữ liệu thử API” → “Gia phả Nguyễn — hôn phối và cha mẹ”: 5 hồ sơ, 6 cạnh (hai hôn phối, đúng mẹ của Quân/Bảo, năm sinh/mất). Chọn “Dòng họ Trần — dữ liệu thử API” để thử chuyển cây/dòng họ. Đây là tài khoản test tạo bằng register → email OTP → verify → login thật trên H2, không bypass DB hoặc sửa quyền bằng SQL.

```powershell
$env:VIETLINEAGE_LOCAL_PREVIEW_SEED='true'
node tests/support/seed-backend-preview.mjs
```

Script chỉ dùng cổng loopback cố định; **chỉ chạy khi biết chắc 18081 là instance H2 riêng**, không phải port-forward đến DB chung. Chạy lại giữ dữ liệu hiện có, không đổi mật khẩu hoặc tự sửa seed bị thay đổi. Đã thử tạo và chạy lại không nhân bản. Tắt/restart BE H2 làm mất dữ liệu này; phải seed lại. Không dùng tài khoản/mật khẩu này cho môi trường triển khai thật.

## Kiểm chứng

Phân biệt rõ các tầng bằng chứng:

| Tầng                               | Kết quả                                             | Phạm vi                                                                                                                                                                                                                                  |
| ---------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit Vitest                        | 553/553 pass, 69 files                              | Transport, session races, native schemas/layout và regression FE hiện có                                                                                                                                                                 |
| Contract browser, intercepted API  | 12/12 pass                                          | 3 session safety, 4 OTP, 5 workspace; không phải bằng chứng BE live                                                                                                                                                                      |
| Browser → BE thật + SMTP test sink | 2/2 pass trên dev, chạy lại 2/2 pass trên build API | Signup/OTP/login, 2 clans/2 trees/6 people/6 edges, profile dates, hôn phối/cha mẹ, kinship `RESOLVED/HALF_SIBLINGS`, outsider denied; reset mật khẩu, refresh rotation/logout. Hai lượt cùng kịch bản, không cộng thành 4 ca khác nhau. |
| Mock build regression              | 23/23 pass                                          | Auth/session/account-switch, Manager boundary, SVG geometry và Stitch palette; không phải chạy lại toàn bộ desktop suite                                                                                                                 |
| Static/build                       | TypeScript, ESLint, Prettier và cả hai build pass   | `build`/`build:api` thành công; không có push/CI remote mới                                                                                                                                                                              |

Live suite không intercept HTTP, không SQL, token/password/OTP không ghi ra log; trace/video/screenshot của file live tắt. Seed dữ liệu giả bằng API sau khi xác thực đúng principal. Các kiểm thử contract có ảnh geometry/desktop dùng dữ liệu giả và không được gọi là production ACL evidence. Build/kiểm thử FE không chứng minh PostgreSQL migration, concurrency/load, shared deployment, real mail/SMS, AI hoặc thanh toán đã nghiệm thu.

Evidence local (ignored, chưa upload CI):

- `test-results/backend-jwt-session-safety-2026-10-19`
- `test-results/backend-otp-2026-10-19`
- `test-results/backend-workspace-verified-2026-10-19`
- `test-results/backend-live-final-2026-10-19`
- `test-results/backend-mock-regression-2026-10-19`
- `test-results/backend-contract-final-2026-10-19`: lượt cuối 12/12 contract, không retry.
- `test-results/backend-live-production-2026-10-19`: build API tại 5211 → BE thật, 2/2, không retry.

Các lượt đỏ ban đầu được giữ riêng: loopback timeout; test expectation `FOUND` sai với BE thực tế `RESOLVED`; label control và đường cạnh phụ đã sửa rồi chạy lại. Không tính lượt lỗi là pass. Workflow CI được bổ sung contract tests; **chưa có lần chạy GitHub Actions mới** vì chưa commit/push.

## Ưu tiên tiếp theo

1. Team chốt `/me` memberships/capabilities, owner/Manager/Platform mapping và auth persistence/deployment origin.
2. Chuyển member editor/review/history sang native structured-date/relationship/version contracts; không ghi mất dữ liệu bằng form cũ.
3. Nối events/notifications/storage theo DTO thật, giữ expectedVersion/upload-finalize và timezone; các field chưa có BE phải thống nhất trước.
4. Nối website/donation khi chính sách BE được chủ sở hữu phê duyệt; thực hiện provider/AI/gói dịch vụ sau khi có endpoint và cấu hình thật.
