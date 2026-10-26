# Kịch bản demo hội đồng — cập nhật 26/10/2026

Đã chạy chín ca live FE–BE tổng hợp và bộ hồi quy API/UI, xem [kết quả](release-demo-audit-2026-10-26.md). Thời lượng trình bày gợi ý 12–15 phút. Dùng Chrome/Edge desktop, máy chiếu 1366×768 hoặc kiểm trước đúng độ phân giải thực tế.

## Chuẩn bị

1. Bật Docker Desktop. Trong repo BE, chạy `scripts/Start-LocalDev.ps1` khi cần khởi động; kiểm `http://127.0.0.1:18080/actuator/health` trả `UP`.
2. Trong repo FE: `npm.cmd ci` nếu dependency thay đổi; `npm.cmd run build` rồi `npm.cmd run preview -- --port 4173 --strictPort`. Không để dev/HMR tải lại giữa buổi.
3. Mở `http://127.0.0.1:4173/`. Tài khoản thử có sẵn: `owner@vietlineage.test`, `reader@vietlineage.test`, `outsider@vietlineage.test`; mật khẩu ở `LOCAL_DEMO_PASSWORD` của BE, không chép vào slide hoặc Git.
4. Chuẩn bị bằng UI trong không gian thử được nhóm cho phép: một sự kiện tháng hiện tại, một địa điểm, website nội bộ có bài đăng, một đề xuất chờ duyệt. Không dùng dữ liệu người thật để minh họa tự do.
5. Mở tab owner và reader riêng, đăng nhập trước. Giữ zoom trình duyệt100%; thử fit cây và tìm người ngay trước giờ trình bày. Tránh đổi file source/cấu hình trong lúc demo.

## Thứ tự trình bày

| Bước | Thao tác                                                      | Điều cần giải thích                                                                      |
| ---- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 1    | Home → đăng nhập owner → bảng điều khiển                      | Nền tảng quản lý gia phả/dòng họ; phân biệt tài khoản nền tảng và quyền của một dòng họ  |
| 2    | Chọn dòng họ, chọn cây, đổi sang cây khác                     | Chỉ xem không gian BE cho phép; một tài khoản có thể tham gia nhiều dòng họ/cây          |
| 3    | Cây: vừa màn hình → tìm người → chọn thẻ/parent/spouse/child  | Đường nối và panel đúng người; tìm/phóng/kéo để đọc cây lớn                              |
| 4    | Người có hai hôn phối → chọn từng người con                   | Hôn phối lịch sử và cha–mẹ cụ thể của từng con; không gộp mọi con vào một mẹ             |
| 5    | Xem hồ sơ → dòng thời gian                                    | Năm sinh/năm mất, ngày chỉ biết năm và sự kiện cuộc đời được giữ đúng dữ liệu            |
| 6    | Tìm quan hệ: chọn hai người → tìm → đổi chiều                 | Kết quả/xưng hô và đường nối từ BE; không tự đoán khi dữ liệu chưa đủ                    |
| 7    | Thêm/sửa hồ sơ thử bằng owner                                 | Lưu thành công mới thông báo; dữ liệu xuất hiện lại ở hồ sơ/cây                          |
| 8    | Tab reader gửi đề xuất → tab owner duyệt → reader xem kết quả | Gửi → kiểm tra → kết quả → cập nhật và lịch sử; thành viên không tự sửa ngay             |
| 9    | Sự kiện: tạo nháp → công bố → xem lịch/địa điểm               | Nháp khác công bố; kiểm sự kiện đúng tháng và múi giờ                                    |
| 10   | Website nội bộ → viết/lưu nháp/đăng bài → reader xem          | Chủ quản lý nội dung, thành viên đọc; chia sẻ công khai là luồng riêng                   |
| 11   | Đóng góp và gói dịch vụ                                       | Trình bày workflow/trạng thái thật; không bấm để giả nhận tiền hay thanh toán thành công |
| 12   | Tài khoản/thông báo → đăng xuất; tùy chọn outsider            | Thể hiện quyền khác nhau và các phần đang hoàn thiện                                     |

## Trường hợp dự phòng

- F5 làm mất phiên: đăng nhập lại; đây là giới hạn phiên hiện tại, không cố bỏ qua xác thực.
- Cây nhìn nhỏ sau fit: dùng tìm theo tên hoặc chọn người rồi đưa về người đang chọn; không phóng trình duyệt để thay zoom cây.
- Lịch trống: chọn đúng tháng có sự kiện đã công bố. Đừng tạo vội sự kiện ngoài tháng rồi kết luận lịch lỗi.
- BE ngừng: kiểm Docker/health trước. Không gọi dữ liệu mẫu tự động thay cho BE như thể lưu server thành công.
- Email/OAuth/AI/sharing/payment báo chưa sẵn sàng: nói rõ trạng thái hiện tại; chỉ trình bày luồng tích cực khi dịch vụ và policy đã được nhóm duyệt/cấu hình.
- Có lỗi mạng/409: đọc thông báo, dùng Thử lại hoặc lựa chọn gộp được cung cấp; không bấm liên tục để tạo bản ghi trùng.

Trước buổi kiểm lại cả owner/reader, các bước2–10 và health trên đúng máy chiếu. Không hứa “không bao giờ lỗi”; dùng kịch bản đã thử và báo đúng phạm vi hoàn thành.
