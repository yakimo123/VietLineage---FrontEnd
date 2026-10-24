# Đợt 2 — phản hồi thao tác đã được BE xác nhận

Ngày 25/10/2026. Duy yêu cầu làm tiếp ngay trên source hiện có sau bước kiểm tra đồng bộ. Đây là phần Codex triển khai độc lập; chưa có gói 8 tệp đợt 2 của Claude để so sánh. Không cần chờ gói đó để tiếp tục. Khi nhận gói cũ, so diff trước khi áp dụng, tránh ghi đè phần này và đợt mẫu thành viên.

## Thay đổi

- **Helper danh sách:** giữ cơ chế translate/opacity của đợt mẫu; thêm `confirmed: {key, revision}` để viền vàng nhẹ 640 ms trên đúng hàng đã được xác nhận. Revision là số thứ tự sự kiện thành công, không phải số thứ tự hàng. Chờ fetch hoàn tất; mục bị ẩn/không còn trong kết quả không được phát lại khi quay về. Không clone DOM, giữ exit snapshot hoặc lưu hồ sơ đã mất quyền để animate.
- **Danh sách dài:** bỏ giới hạn 24 phần tử DOM của đợt mẫu. Tối đa 24 mục đang nhìn thấy được animate, quét tối đa 400 phần tử. Danh sách lớn hơn vẫn hoạt động nhưng bỏ chuyển động. Không đo liên tục khi cuộn, không thêm thư viện hoặc `will-change` cố định.
- **Phê duyệt:** giữ card theo ID, chi tiết vẫn query theo version; kiểm tra đúng cây/ID/trạng thái BE trả về. Khi xử lý xong, hàng rời tab chờ, các hàng còn lại chuyển vị trí; nếu đang xem hàng được xử lý, viền xác nhận chỉ chạy sau khi danh sách cập nhật đúng version/trạng thái. Lỗi/409 giữ lý do và lựa chọn; focus về tab đang mở sau thành công. Đổi tài khoản/dòng họ/cây hoặc mất quyền không giữ nội dung cũ.
- **Bài viết:** lưu nháp/đăng/ẩn truyền ID đã được repository xác thực về danh sách để nhấn đúng hàng sau refetch. Giữ nhãn nháp và đăng, lời xác nhận, SavedMark và quyền hiện có. Tắt CSS entry cũ riêng ở danh sách dùng helper để tránh hai hiệu ứng chạy chồng nhau. Container đo ổn định kể cả bộ lọc trả rỗng.
- **Yêu cầu/phản ánh:** gửi hoặc xử lý thành công chuyển đúng ID về tab tương ứng, nhấn hàng sau tải lại. Giữ nội dung khi lỗi/409 và chính sách BE đang khóa. Không mở intake, kết luận hoặc quyền chưa hỗ trợ để minh họa animation.
- **Thông báo:** danh sách vẫn là inbox của tài khoản trên mọi dòng họ. Mỗi lệnh đọc chỉ cập nhật cache và hiệu ứng sau BE xác nhận. Batch lỗi giữa chừng giữ các mục đã đọc, nói rõ số thành công/tổng yêu cầu, tải lại inbox cả khi lỗi và thử lại các mục còn chưa đọc. Kiểm epoch trước/sau mỗi lệnh để batch cũ không dùng tài khoản mới. Khi chưa tải hết inbox, nút ghi đúng “Đánh dấu các mục đã tải”. Giữ focus hữu ích khi đọc làm hàng biến mất khỏi tab chưa đọc; lỗi inbox xóa hàng/số liệu cũ khỏi UI và khóa thao tác không còn dữ liệu.

Giữ palette kem–xanh rừng–vàng, font Be Vietnam Pro, điều hướng và bố cục Stitch. Chưa sửa shell, lịch, timeline hoặc các phần đợt 3–4. Không thay BE, policy, dependency hoặc dữ liệu dùng chung. Sau nghiệm thu, ngày 25/10 Duy đã duyệt đưa bản này cùng đợt mẫu lên `main`; không triển khai hosting trong yêu cầu push.

## Kết quả kiểm tra

| Kiểm tra                                                                         | Kết quả                     |
| -------------------------------------------------------------------------------- | --------------------------- |
| TypeScript, ESLint toàn repo                                                     | Qua                         |
| Prettier toàn repo và diff whitespace                                            | Qua                         |
| Unit Vitest                                                                      | 1009/1009, 111 tệp          |
| E2E phê duyệt mới                                                                | 8/8 Chromium                |
| E2E bài viết/phản ánh mới                                                        | 6/6 Chromium                |
| E2E thông báo mới                                                                | 6/6 Chromium                |
| Hồi quy thành viên, sự kiện/thông báo, trang dòng họ, phản ánh, View Transitions | 29/29 Chromium              |
| Video trước/sau                                                                  | 2 kịch bản × 2 bản, đều qua |
| Build API và mock vào thư mục riêng                                              | Qua                         |

20 bài mới và 29 hồi quy là kiểm tra hợp đồng với phản hồi API bị chặn, không ghi lên BE. Có các tình huống trả chậm, thất bại, 409, phản hồi sai ID, giảm chuyển động, đổi phạm vi/mất quyền, danh sách dài và thành công một phần. Ba tệp E2E mới được thêm vào CI; chưa có lượt CI từ xa cho các thay đổi chưa push.

Lượt phê duyệt đầu có 4 test lỗi do giả định số lần đọc (dashboard cũng đọc thống kê) và fixture thành viên không được quyền chủ dòng họ. Đã sửa test so số đọc tăng thêm và dùng fixture owner có xác nhận BE; không nới ACL sản phẩm. Chạy lại 8/8 qua.

Đã mở trực tiếp 4 trang với BE Docker 18080, tài khoản dữ liệu giả lập hiện có. Dòng họ được chọn chưa có đề xuất, phản ánh, thông báo hoặc trang bài viết; các trạng thái rỗng/tạo mới hiển thị bình thường. Không tạo dữ liệu trên Docker để lấy ảnh. Ảnh thật ở 1440 px, thêm kiểm tra thông báo 1024 px không tràn ngang toàn trang. Video dùng fixture để thể hiện thao tác ghi, không được mô tả là video ghi BE thật hoặc nghiệm thu mọi endpoint. Chưa kiểm mobile đầy đủ, Firefox/Safari hoặc FPS trên nhiều máy.

## Bằng chứng và chạy lại

Thư mục cục bộ `C:/Users/USER/Documents/CAP/VietLineage-Phase2-Motion-2026-10-25/`:

- `approvals-before.webm`, `approvals-after.webm` và `notifications-before.webm`, `notifications-after.webm`.
- `approvals-after.png`, `notifications-after.png`; `capture-before/`, `capture-after/` giữ ảnh các bước.
- `live-approvals-1440.jpg`, `live-website-1440.jpg`, `live-requests-1440.jpg`, `live-notifications-1440.jpg`, `live-notifications-1024.jpg`: BE thật với dữ liệu giả lập hiện có.
- `e2e-content/`, `e2e-final/`, `e2e-notifications/`, `e2e-regression/`: bằng chứng kiểm thử. Thư mục đầu giữ cả lỗi test ban đầu để đối chiếu; không coi đó là kết quả cuối.
- `after-api/`, `after-mock/`: hai bản build. Baseline trước đợt 2 là build đợt mẫu trong `../VietLineage-Member-Motion-2026-10-24/after-api/`.

Chạy dev API rồi dùng địa chỉ Vite thực tế:

```powershell
$env:PLAYWRIGHT_AUTH_API_AUDIT='true'
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5230'
npx playwright test tests/e2e/backend-approval-feedback.spec.ts tests/e2e/backend-content-feedback.spec.ts tests/e2e/backend-notification-feedback.spec.ts --project=chromium --workers=1
```

Quay trước/sau: thêm `PHASE2_CAPTURE=true`, lọc `--grep 'demo '`, cần ffmpeg chính thức của Playwright. Baseline tương ứng chạy cùng bộ test capture qua preview ở cổng riêng. Không thêm mật khẩu/token vào log hoặc video.

Đợt 3 (lịch/timeline) và đợt 4 (rà UI tổng thể, gồm cuộn ngang nội bộ thanh bên đã ghi ở đợt mẫu) tiếp tục sau khi Duy xem đợt 2.
