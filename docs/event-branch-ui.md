# Sự kiện theo chi — UI 17/12/2026

## Thao tác demo

Chủ dòng họ hoặc quản lý có quyền sự kiện mở Sự kiện → Tạo sự kiện. “Phạm vi sự kiện” mặc định Toàn dòng họ; có thể chọn một chi ACTIVE trong các cây được phép đọc. Nút “Giao trưởng chi phụ trách” điền tài khoản trưởng chi vào người phụ trách, không đổi chức danh hoặc cấp quyền. Backend kiểm tra người phụ trách phải đang hoạt động và là trưởng chi hoặc tài khoản thuộc chi. Đổi chi trước khi lưu xóa lựa chọn hồ sơ/người phụ trách để tránh gửi nhầm tham chiếu.

Chi cố định sau lần lưu đầu. Màn sửa khóa ô phạm vi; PATCH không gửi branchId. Thẻ danh sách và chi tiết hiện tên chi; dữ liệu cũ không có branchId hiện Toàn dòng họ. Bản nháp chỉ người có quyền quản lý xem được; sau công bố người được phép trong đúng chi xem được. Chi con là phạm vi riêng, không tự nhận sự kiện của chi cha. Sự kiện riêng chi không đưa lên website công khai.

Trưởng chi có headUserId khớp tài khoản, managementEnabled=true, chi ACTIVE và gốc khả dụng được mở form, được chọn sẵn chi mình quản lý. Nếu chỉ có một chi, ô phạm vi bị khóa. Nếu quản lý nhiều chi, mặc định là chi đầu tiên thuộc cây đang chọn hoặc chi đầu tiên được cấp quyền khi cây hiện tại không có chi phù hợp. Chỉ có thể đổi giữa các chi được cấp quyền. Backend kiểm tra lại khi lưu. Không mở thêm quyền media/tài chính/địa điểm/chuỗi định kỳ. Chọn người phụ trách chỉ dành cho quyền sự kiện cấp dòng họ vì endpoint responsible-candidates hiện yêu cầu quyền đó.

## Thông báo xuất hiện thế nào

Công bố không tự gửi. Sau công bố, trang chi tiết có “Gửi thông báo”, hoặc tạo lời nhắc trước giờ trong khối Nhắc lịch. Gửi ngay dùng announcements với expectedEventVersion và idempotencyKey; thử lại do mất mạng giữ cùng key/version. UI chỉ xác nhận “Đã xếp hàng thông báo”.

Người nhận là tài khoản và membership ACTIVE, liên kết CONFIRMED tới hồ sơ còn hiệu lực thuộc đúng chi, và đã bật thông báo cho loại sự kiện. Chủ dòng họ, trưởng chi hay người tổ chức không tự trở thành người nhận nếu thiếu các điều kiện này. Không phát toàn dòng họ hoặc tự gửi sang chi con.

Worker kiểm lại quyền, tùy chọn và phiên bản trước phát; sự kiện đổi phiên bản hoặc bị hủy có thể làm job đang chờ bị bỏ. Người mới gia nhập không nhận lại thông báo gửi ngay đã xếp hàng trước đó. Khi phát, thông báo ở mục Thông báo và mở tới sự kiện; không phải email/SMS. Dịch vụ nhắc lịch phải được bật bằng app.event-reminders.enabled=true để xử lý hàng đợi, trong cửa sổ 24 giờ cho gửi ngay. Phiên này không bật worker trên môi trường đang dùng.

## Kiểm chứng

- Sau khi đồng bộ main tới e9654bd, cả 1.589 unit test đều đạt. Typecheck, lint, build, build:mock và check:api-build đều đạt.
- Cả 5 ca Playwright cho sự kiện theo chi đều đạt. Các ca bao gồm chọn chi, giao trưởng chi, khóa phạm vi sau lưu, gửi lại thông báo khi lỗi mạng, bật hoặc tắt quyền và quản lý nhiều chi.
- Maven clean install trên H2 chạy 30 ca thuộc BranchEventIntegrationTest và NotificationReminderIntegrationTest, tất cả đều đạt. Lần chạy này bỏ qua JaCoCo và chưa kiểm tra PostgreSQL.
- Trình duyệt kết nối backend qua HTTP với H2 riêng. Chủ dòng họ và trưởng chi đều tạo sự kiện, tải lại đúng chi và thấy phạm vi bị khóa khi sửa.
- Prettier đạt trên bản LF trong Git. Bản Windows dùng CRLF nên format:check mặc định báo lỗi xuống dòng.

Harness: tests/support/BranchUiLive.java chạy với classpath test BE đã compile và nhận đường dẫn FE làm argument; nó khởi tạo H2 riêng, truyền tài khoản giả qua stdin cho tests/support/event-branch-live.mjs. Browser script chỉ nhận backend loopback, mở Vite riêng 5228 và đóng khi xong. Đây là harness test, không chạy trên DB đang dùng.

Chưa kiểm tra worker gửi thông báo trên môi trường triển khai hoặc mọi kích thước màn hình.
