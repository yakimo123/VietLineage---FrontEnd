# Tiếp nhận Claude và kiểm chứng FE–BE — 21/10/2026

## Phạm vi và nguồn thực tế

Duy yêu cầu kiểm tra phần Claude đã làm rồi tiếp tục phần dang dở. Bản mới làm ở checkout FE chính, nhánh `dbao3175/feat/frontend-team-review`, HEAD vẫn `c6c1cc8`. Không sửa checkout demo cũ, snapshot WIP, source/policy BE, branch, commit hoặc remote.

Trước khi sửa, đối chiếu SHA256 cho thấy gói c4 có đủ 45/45 tệp; 101/101 đường dẫn mới nhất qua các gói c1/c1b/c2/c3/c4 khớp checkout. Payload tar c4 cũng khớp đủ 45 tệp, không có đường dẫn bất thường. Không có c5. Vì vậy thông báo trong ảnh về công việc sau c4 chưa được coi là mã đã đồng bộ. Link chat không thay thế source.

BE tham chiếu giữ SHA `d5f118c9de4a200c1fd99013c3e791aa03537f2d`. Chạy JAR có sẵn đã build ở lượt 20/10, không rebuild hay kiểm thử toàn bộ BE trong lượt này.

## Sửa tiếp sau khi kiểm tra

| Phần            | Thay đổi                                                                                                                                        | Điều không được giả định                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Trang khách     | Khung dùng chung `ApiGuestLayout`, giữ kem–xanh–vàng/logo/font; lỗi mạng có thử lại, danh sách bài có tải tiếp và giữ bài cũ nếu trang tiếp lỗi | Không mở sharing policy BE hoặc hiển thị bài mẫu thay response                                      |
| Hồ sơ chia sẻ   | Route API dùng `ApiGuestMemberPage` với trạng thái chưa sẵn sàng và hướng dẫn đăng nhập/tìm trong đúng dòng họ                                  | Không có public-member API nên không dựng endpoint, không dùng ID công khai gọi private-member CRUD |
| Chống gửi lặp   | Giữ slot ngay trước băm bất đồng bộ; cùng nội dung chia sẻ tác vụ, nội dung/phiên khác bị chặn; cleanup theo chủ sở hữu slot                    | Không thay quy trình chuyển tiền/đối soát BE hoặc coi retry không rõ kết quả là thất bại chắc chắn  |
| Cây lớn         | Cảnh báo phần cây chưa tải đủ theo cả ba tín hiệu BE; thêm dấu `+` ở số hồ sơ đang hiển thị                                                     | Không đổi giới hạn đọc thành quy tắc gói/số đời                                                     |
| Chú thích hồ sơ | Phân biệt trạng thái hôn phối trước, đang ly thân, chưa rõ; con nuôi/pháp lý được ghi rõ                                                        | Không suy góa từ năm mất, không đổi quan hệ máy chủ hoặc suy quyền từ cách xưng hô                  |
| Browser tests   | Dùng route Stitch, chooser/context thật của FE; kiểm tra scope, phản hồi muộn, native graph, quyền và DTO; OTP theo copy mới                    | API intercept chỉ là contract test, không chứng minh auth/DB/policy production                      |

Race tài chính được tái hiện bằng cách điều khiển thứ tự hoàn tất SHA256: trước sửa gửi 2 lần thay vì 1. Bổ sung 6 ca idempotency và 17 ca chú thích quan hệ. Không sửa test để bỏ qua lỗi thật.

## Kết quả kiểm chứng

| Tầng                 | Kết quả cuối             | Phạm vi                                                                   |
| -------------------- | ------------------------ | ------------------------------------------------------------------------- |
| Unit                 | 889/889, 94 files        | Bộ hiện tại, gồm adapter, storage, phiên, gia phả và regression mới       |
| Static               | TypeScript + ESLint pass | Source hiện tại, không chỉ source trong ảnh Claude                        |
| Build                | Mock và API đều pass     | `dist/` và `dist-api/` riêng; không publish                               |
| Intercepted browser  | 23/23                    | 11 Stitch route/role; 7 OTP/session; 5 guest/public                       |
| Mock browser         | 18/18                    | Home, hình gia đình, màu Stitch, tài khoản, QR cũ, quyền Manager          |
| Browser → BE H2 thật | 1/1 journey              | Không intercept; đọc các màn và tra quan hệ, scope switching, F5 khóa lại |

Lượt unit đầu trong sandbox Windows lỗi `ENOENT` ở tệp SSR tạm. Chạy lại ngoài sandbox xác nhận baseline Claude 866/866 pass; sau thay đổi là 889/889. Các lượt browser đỏ do selector/copy cũ và expectation danh xưng cụ thể hơn BE được giữ trong thư mục evidence cũ; không tính chúng là pass. Bản test cuối giữ xác nhận dữ liệu/biên quyền thay vì chỉ chờ loading biến mất.

Đã xem ảnh desktop thực tế: cây có hai hôn phối và hai nhánh con đúng cặp cha–mẹ; hình học contract kiểm điểm neo tới thẻ con sai lệch dưới 1px, không NaN/chồng thẻ; khung khách và phân quyền giữ nhận diện Stitch. Không tuyên bố pixel-perfect toàn dự án hoặc mobile đã nghiệm thu.

## Live H2: những gì thực sự đã chạy

Chỉ loopback: FE API `http://127.0.0.1:5220`, mock `http://127.0.0.1:5221`, BE `18081`; H2 mới `vl_codex_takeover_20261021`, Flyway/H2 console tắt, `create-drop`, timezone `Asia/Ho_Chi_Minh`. Hộp thư thử 1026/18082 chỉ nhận `fe-*@example.test`, không relay/mail thật. Dữ liệu mất khi dừng BE; không áp cấu hình vào DB nhóm/production.

Seed qua register → OTP → verify → login và API nghiệp vụ bằng `tests/support/seed-backend-preview.mjs`, không SQL/bypass ACL. Hai clan Nguyễn/Trần, hai cây, sáu hồ sơ, sáu cạnh; clan Nguyễn có hai hôn phối, con đúng từng mẹ, ngày chỉ biết năm và năm mất. Đây không phải toàn bộ dataset cloud trước của Claude.

Live journey dùng đăng nhập bình thường, xem cây/cha mẹ; tra quan hệ; danh sách hồ sơ có nhãn ly hôn; hồ sơ mở rộng; đóng góp; yêu cầu/phản ánh; sự kiện; thông báo; cài đặt; tài khoản; thư viện/gói dịch vụ ở trạng thái chưa hỗ trợ. Sau đó chuyển clan sang Trần, chỉ còn hồ sơ của clan Trần, tải lại phải đăng nhập lại do token chỉ giữ RAM.

Trong phép tra hai con, BE hiện trả danh xưng tổng quát “anh/em cùng một cha hoặc mẹ”, không phải chuỗi cụ thể hơn trong fixture contract. FE không bịa kết luận; phần đối chiếu vẫn chỉ rõ Trần Thị Ngọc và Lê Thị Lan là hai người mẹ khác nhau. Đây là việc cần team cân nhắc khi nghiệm thu vocabulary BE.

Live lần này không kiểm lại đầy đủ tạo/sửa/xóa/duyệt, concurrency, role revoke, signed upload, SMS, real OAuth hoặc production permissions. Không dùng một journey để kết luận cả 190 endpoint đã nối hoàn hảo.

## Evidence cục bộ

- `test-results/takeover-contract-final`: chạy gộp lần cuối **23/23 pass**, không retry (44,4 giây); các bộ riêng bên dưới được giữ để truy vết.
- `test-results/stitch-route-contract-verified-2026-10-21`: 11 route/role, ảnh tree và permissions.
- `test-results/stitch-auth-contract-verified-2026-10-21`: 7 OTP/session.
- `test-results/takeover-guest-browser-final`: 5 guest contracts.
- `test-results/takeover-mock-regression`: 18 mock regressions.
- `test-results/takeover-stitch-live-accepted`: live journey cuối, trace/video/automatic failure screenshot tắt; ảnh thủ công chỉ chứa hồ sơ hư cấu sau login.

## Lệnh chạy lại

Đứng ở thư mục FE; dùng Node/npm đang hoạt động trên máy. Hai server dev đã chạy cổng trên thì không khởi động chồng.

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build
npm.cmd run build:api

$env:PLAYWRIGHT_AUTH_API_AUDIT='true'
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5220'
npm.cmd exec -- playwright test tests/e2e/backend-workspace.spec.ts tests/e2e/backend-role-contract.spec.ts tests/e2e/backend-otp.spec.ts tests/e2e/desktop-auth-api-session-safety.spec.ts tests/e2e/backend-guest.spec.ts --project=chromium --workers=1
```

Live chỉ opt-in sau khi xác nhận 18081 là instance H2 RIÊNG đã seed, không phải port-forward/shared DB:

```powershell
$env:PLAYWRIGHT_STITCH_LIVE='true'
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5220'
npm.cmd exec -- playwright test tests/e2e/backend-stitch-live.spec.ts --project=chromium --workers=1
```

## Việc còn lại, không tick hoàn thành thay nhóm

1. Port các browser suites events/website/reports và live suites cũ vẫn kiểm panel `/workspace`; chạy lại success/validation/403/409/503 và mutation/version theo màn Stitch mới. Không xóa assertions vì UI đổi.
2. Nghiệm thu tạo/sửa/duyệt/đổi quyền với nhiều principal trên H2/test deployment; kiểm tra xóa dữ liệu/cache khi quyền bị thu hồi.
3. Giữ RAM-only auth đến khi nhóm chốt cookie HttpOnly/BFF hoặc phương án khác có đánh giá rủi ro. Chưa đổi sang local/sessionStorage token.
4. BE sharing/report/banking/proof policy và storage/SMS/OAuth thật vẫn cần teammate cấu hình/phê duyệt; AI/gói dịch vụ/album thiếu endpoint vẫn “Đang hoàn thiện”. Không bypass hay fallback mẫu trong API mode.
5. Panel cũ được giữ nguyên; chỉ xóa khi Duy đồng ý. Desktop trước, mobile kiểm riêng sau. Không tự commit/push/public repo.
