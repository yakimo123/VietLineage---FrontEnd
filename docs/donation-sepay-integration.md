# Đóng góp qua SePay Bank Hub

Màn `/donations` dùng API donation của BE `E:\SEP_490`. Giữ chế độ dữ liệu thật mặc định, không chuyển sang dữ liệu mẫu khi API lỗi.

## Luồng sử dụng

1. Owner mở **Ngân hàng nhận đóng góp → Liên kết ngân hàng**. FE lấy link từ BE và mở giao diện SePay trong cửa sổ iframe giống [Bank Hub demo](https://developer.sepay.vn/vi/bankhub-demo): chọn ngân hàng, nhập thông tin, xác thực rồi hoàn tất. Có lựa chọn mở tab mới nếu cần.
2. FE kiểm tra kết quả từ BE trong khi cửa sổ mở. Chỉ nhận sự kiện đúng origin Sandbox/LIVE và đúng iframe; sự kiện chỉ yêu cầu tải lại BE, không tự xác nhận tài khoản. Khi BE trả tài khoản đã xác minh, cửa sổ đóng và tài khoản quỹ được đồng bộ để chọn khi tạo/sửa chiến dịch. Đóng cửa sổ thủ công có thể mở lại bằng **Tiếp tục phiên liên kết** khi phiên còn hiệu lực.
3. Chọn tài khoản đã liên kết, bổ sung thông tin chiến dịch và mở tiếp nhận. Tài khoản khai báo thủ công không thay thế quyền liên kết SePay.
4. Thành viên đăng ký số tiền. FE gửi một lệnh tạo donation có `Idempotency-Key`, sau đó lấy hướng dẫn chuyển khoản riêng. Lỗi lấy hướng dẫn chỉ được thử lại bằng GET, không tạo thêm donation.
5. QR, tài khoản thường hoặc tài khoản định danh, số tiền, nội dung và hạn thanh toán đều lấy từ BE. Giữ nguyên tiền tố nội dung như `SEVQR`. Có nút sao chép và mở lại hướng dẫn từ **Xem mã chuyển khoản** trong sổ cá nhân.
6. FE kiểm tra trạng thái mỗi 4 giây khi cửa sổ đang mở, dừng khi hết hạn, có lỗi quyền, có trạng thái cuối hoặc sau tối đa 35 phút. Có thể kiểm tra lại thủ công. Chỉ trạng thái BE trả về mới xác nhận tiền đã ghi nhận; FE không gọi IPN hay tự đánh dấu thanh toán.
7. Owner xem các giao dịch cần đối chiếu, chọn khoản chờ có cùng số tiền hoặc bỏ qua, bắt buộc ghi lý do. BE tiếp tục kiểm tra tài khoản, thời hạn và trạng thái. Lỗi/xung đột buộc tải lại và chọn lại, không tự gửi lại lệnh tài chính. Bỏ qua không hoàn tiền.

Owner có thể đồng bộ, ngắt liên kết hoặc cấp quyền lại. Ngắt liên kết tạm dừng nhận mới theo kết quả BE. Owner mới phải cấp quyền lại; quyền không được suy ra từ tên role trên FE.

Khi BE trả `PENDING`, nút tạo liên kết mới tạm khóa để tránh phiên trùng. Nếu link còn trong trang, chọn **Tiếp tục phiên liên kết**. Nếu đã tải lại hoặc rời trang, link tạm không còn trong RAM: hoàn tất ở cửa sổ SePay còn mở hoặc chờ đến hạn hiển thị (giờ Việt Nam). FE kiểm tra lại với BE một lần khi đến hạn, kể cả sau khi cửa sổ polling 10 phút đã dừng; chỉ BE trả trạng thái hết chờ mới mở lại nút. **Kiểm tra kết nối** cho phép tải lại thủ công nếu chưa cập nhật; đồng hồ FE không tự cấp quyền hoặc xóa phiên BE.

Nếu một lần đăng ký bị từ chối vì ngân hàng chưa sẵn sàng, thành viên có thể chọn **Thử đăng ký lại** sau khi Owner hoàn tất cấu hình. Thao tác này mở lại form, chỉ gửi lệnh mới khi người dùng bấm **Gửi đăng ký**; BE tiếp tục kiểm tra điều kiện nhận tiền.

## Cấu hình

- `API_PROXY_TARGET` trỏ tới BE có các API Bank Hub mới. Cấu hình `.env.local` được ưu tiên hơn mặc định của `dev:h2`; không nhầm với BE H2 thử nghiệm.
- SePay hiện mặc định tắt. Khi `enabled=false`, màn hình hiển thị **Kết nối SePay chưa được bật** và không cho tạo yêu cầu liên kết giả.
- Cấu hình **trên BE**: `DONATION_SEPAY_ENABLED`, `DONATION_SEPAY_BASE_URL`, `DONATION_SEPAY_CLIENT_ID`, `DONATION_SEPAY_CLIENT_SECRET`, `DONATION_SEPAY_IPN_API_KEY`, `DONATION_SEPAY_EVENTS_SECRET_KEY`, `DONATION_SEPAY_COMPLETION_REDIRECT_URI`. Xem `E:\SEP_490\docs\sepay-bank-hub-backend.md` để cấu hình provider/worker/callback đúng môi trường.
- Callback BE: `/api/v1/integrations/sepay/ipn` và `/api/v1/integrations/sepay/bank-events`. FE không chứa khóa callback hay client secret trong bất kỳ biến `VITE_*` nào.
- Link tạm phải khớp đúng môi trường: Sandbox dùng HTTPS `bankhub-sandbox.sepay.vn`, LIVE dùng HTTPS `bankhub.sepay.vn`; từ chối lẫn môi trường, credential trong URL hoặc cổng khác mặc định. QR chỉ tới HTTPS `vietqr.app/img` hoặc các đường dẫn con. Nhánh `/img?acc=...&bank=...&amount=...&des=...` khớp URL thực tế do BE sinh. Link không được lưu vào Web Storage hoặc kết quả mutation cache. Token đăng nhập vẫn chỉ ở RAM.

## Kiểm thử

### Hoàn tiền thử nghiệm

Trong lịch sử khoản đã nhận tiền, thành viên chọn **Yêu cầu hoàn tiền**, nhập số tiền, lý do và ngân hàng/số tài khoản/tên người nhận. Người nhận không cần liên kết SePay; đây là thông tin tự khai. Chỉ người đóng góp và Owner hiện tại được đọc thông tin hoàn tiền.

Owner chọn **Quản lý hoàn tiền**, duyệt toàn bộ hoặc một phần và nhập lý do. Duyệt mới giữ tiền cần hoàn. Khi BE xác nhận môi trường Sandbox, Owner đánh dấu xác nhận thử nghiệm rồi chọn **Mô phỏng hoàn tiền**. UI chỉ báo hoàn thành sau khi BE đối soát giao dịch debit từ SePay; lỗi mạng hoặc đang chờ đối soát không được coi là đã hoàn. Có thể chọn **Kiểm tra kết quả** để tải lại.

Đây là mô phỏng tiền ra từ tài khoản nguồn trong Sandbox, không chuyển tiền thật tới tài khoản nhận đã nhập. Không có nút mô phỏng ở môi trường LIVE. Backend giữ nguyên tổng đã nhận và tách số đã hoàn, số đang giữ để hoàn. Một yêu cầu có giao dịch chưa rõ kết quả sẽ chặn gửi giao dịch mới để tránh trùng.

API bổ sung: `GET/POST /donations/{donationId}/refund-requests/{requestId}/sandbox-transfers`. Request hoàn tiền hiện có thêm `destinationBankCode`, `destinationAccountNumber`, `destinationHolderName`; response có thêm lý do đề nghị và quyết định. Xem hợp đồng đầy đủ ở BE `docs/donation-sandbox-refunds.md`.

Kiểm thử: `refund-forms.test.ts` kiểm số tiền/thông tin nhận; `backend-donation-refund.spec.ts` kiểm hai vai trò, quyền thao tác, gửi một lần và chờ BE xác nhận. Browser contracts dùng API chặn có chủ đích, không phải bằng chứng đã chuyển tiền hoặc đã gọi provider thật.

- `src/features/backend-donations/sepay-repository.test.ts`: hợp đồng payload/URL, mã và nội dung, tài khoản định danh, quyền transport, version và không gửi lặp lệnh review.
- `tests/e2e/backend-donation-sepay.spec.ts`: API-mode với phản hồi chặn trong trình duyệt, bật bằng `PLAYWRIGHT_AUTH_API_AUDIT=true`; đã đưa vào CI API contracts. Đây là kiểm thử giả lập SePay, không chứng minh chuyển khoản thật.
- `tests/e2e/backend-donation-sepay-live.spec.ts`: opt-in `PLAYWRIGHT_SEPAY_LIVE=true`, chỉ nhận FE `127.0.0.1:5176`, BE H2 riêng `18081`, hộp thư SMTP thử riêng `18082`/`1026`. Tài khoản hư cấu `fe-*@example.test`; không dùng dữ liệu hay thư thật. Kiểm quyền Owner/outsider, trạng thái tắt provider và tạo bản nháp qua FE rồi đọc lại từ BE thật, không chặn mạng trình duyệt.
- Hướng dẫn mở BE H2 và hộp thư thử nằm trong mục “Runtime kiểm thử của đợt này” của [tài liệu tích hợp local](backend-integration-2026-10-19.md). Dùng JAR BE đã build có Bank Hub; đặt `spring.mail.username` thành địa chỉ gửi hư cấu, không để rỗng. Giữ `app.donation.sepay.enabled=false` khi chưa có quyền Sandbox.
- Khi chạy live, khởi động Vite bằng cấu hình tiến trình để không sửa cấu hình hiện có:

```powershell
$env:API_PROXY_TARGET = 'http://127.0.0.1:18081'
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5176 --strictPort --mode h2
```

## Chạy local với SePay Sandbox và ngrok

Ngày 12/11 đã xác thực API Sandbox thật (token 201, company list 200), đăng ký và đọc lại webhook lifecycle thành công. Chưa nghiệm thu liên kết tài khoản/giao dịch ngân hàng qua SePay hoặc môi trường LIVE.

**Nếu đang dùng FE5173 → BE8080**, chạy chế độ attach để webhook về cùng BE chứa dữ liệu đang xem:

```powershell
node tests/support/start-sepay-sandbox.mjs --attach --start
```

Chế độ này chỉ dựng proxy/ngrok và đăng ký lifecycle webhook, không khởi động/thay BE8080, không tạo DB hay fixture mới. BE8080 cần bật SePay Sandbox và nạp cùng hai callback key trong `.env`; script kiểm bằng payload rỗng trước khi mở tunnel. Không dùng đồng thời với runner isolated. Dừng runner đang chạy bằng `--stop` trước khi đổi chế độ. Metadata `runtime.json` có `mode: ATTACH`, `backend: http://127.0.0.1:8080`. Tiếp tục dùng FE5173, bấm **Kiểm tra kết nối** sau khi SePay liên kết xong.

**Nếu cần môi trường kiểm thử cách ly hoàn toàn**, dùng chế độ mặc định dưới đây, rồi chỉ thao tác trên FE5176 → BE18081:

```powershell
node tests/support/start-sepay-sandbox.mjs --start
# Khi muốn dừng các helper do lệnh trên tạo:
node tests/support/start-sepay-sandbox.mjs --stop
```

- Đọc các biến `DONATION_SEPAY_*` từ `.env` được Git bỏ qua ở BE. Chỉ chấp nhận origin Sandbox và Client ID Sandbox. Không chép secret sang biến `VITE_*`, CLI argument, log hoặc tài liệu.
- BE riêng `127.0.0.1:18081`, H2 file riêng `E:\SEP_490\target\sepay-sandbox\data`, chỉ dữ liệu hư cấu. Dùng JAR đã build `target/sepay-build/project-0.0.1-SNAPSHOT.jar`. Không dùng datasource của `.env` để kết nối DB nhóm.
- FE riêng `http://127.0.0.1:5176`; SMTP/mailbox thử `1026`/`18082`. Tài khoản thử: `fe-sepay-sandbox@example.test`, mật khẩu công khai của fixture `TestVietLineage2026!`. Đây không phải tài khoản ngân hàng.
- Proxy callback `18086`, ngrok chỉ trỏ vào proxy này. Chỉ nhận POST đúng hai route IPN/bank-events, bắt buộc khóa, JSON và giới hạn body. Mọi API khác trả 404. Tắt request inspection của ngrok để không ghi header/payload vào inspector.
- Helper isolated tạo khóa events khi thiếu; attach bắt buộc dùng khóa đã được BE8080 nạp. Cấu hình `/v1/webhook` với `X-Secret-Key`, đọc lại URL để kiểm chứng và không ghi đè webhook của dự án khác. Các callback lifecycle hiện đăng ký: BANK_ACCOUNT_LINKED, BANK_ACCOUNT_REACTIVATED, BANK_ACCOUNT_UNLINKED, BANK_ACCOUNT_INACTIVATED.
- Trên trang Sandbox SePay, **Notify URL** là giá trị `ipnUrl` trong `E:\SEP_490\target\sepay-sandbox\runtime.json`. **Notify API Key** là cùng giá trị biến `DONATION_SEPAY_IPN_API_KEY` trong `.env` BE; đó là khóa riêng, không phải Client Secret. Bấm Lưu cấu hình. Helper không tự lưu trường IPN này trên trang quản trị SePay.
- Muốn đổi khóa/cấu hình, dừng rồi chạy lại helper để BE nạp môi trường mới. Dữ liệu H2 test giữ qua lần khởi động lại. Nếu hostname ngrok đổi, cập nhật lại Notify URL. Stop control chỉ lắng nghe loopback `18087`, có khóa riêng trong target, không expose qua ngrok.
- `tests/e2e/backend-donation-sepay-sandbox.spec.ts`, bật `PLAYWRIGHT_SEPAY_SANDBOX=true`, kiểm BE thật `enabled=true/environment=SANDBOX`, UI liên kết và lưu DRAFT trên H2; không chặn mạng trình duyệt và không tự liên kết ngân hàng hay chuyển tiền. Bật thêm `PLAYWRIGHT_SEPAY_HOSTED_UI=true` để tạo clan test riêng và kiểm trang hosted thật trong iframe; dừng trước đồng ý điều khoản/nhập tài khoản. Chạy với `--trace=off` để không lưu URL chứa token của phiên liên kết vào trace.

Đã kiểm qua ngrok: route khác 404, thiếu khóa IPN 401, đúng khóa với payload rỗng 400 ở cả IPN và bank-events. Đây là bằng chứng định tuyến/xác thực/validation, không phải bằng chứng SePay đã gửi giao dịch.
