# Kiểm tra luồng website — 11/10/2026

Bản React/TypeScript/Vite mở Home ở `/`, dùng biểu mẫu đăng nhập/đăng ký bình thường và tài khoản hư cấu để kiểm thử frontend. Kết quả dưới đây thay thế số liệu baseline trong [biên bản trước](verification-2026-10-11.md), không xác nhận hệ thống đã sẵn sàng production.

## Kết quả

| Kiểm tra                       | Kết quả                                                            |
| ------------------------------ | ------------------------------------------------------------------ |
| TypeScript strict              | Đạt                                                                |
| ESLint                         | Đạt                                                                |
| Prettier                       | Đạt                                                                |
| Vitest                         | 110 tests đạt trong 22 files                                       |
| Production build               | Đạt                                                                |
| Playwright trên bản production | 61 đạt, 1 bỏ qua có chủ đích; 62 cases, desktop và mobile Chromium |

Browser tests chạy với bản build tại `http://127.0.0.1:5176/`. Bài bỏ qua là trường hợp menu chỉ dành cho mobile khi chạy trên desktop. Các bài kiểm tra mở được toàn bộ 36 ID nguồn Stitch, kiểm tra ảnh tải thực sự, lỗi render và tràn ngang.

## Luồng đã kiểm tra

- Home, điều hướng, menu mobile, các route nguồn Stitch và route không tồn tại; không có nút bỏ qua đăng nhập hay danh mục màn hình trong bản phát hành.
- Đăng ký, lỗi đầu vào, trùng email, mật khẩu sai, đăng xuất/đăng nhập lại; không lưu mật khẩu plaintext.
- Phiên thông thường 12 giờ và phiên ghi nhớ 30 ngày; ghi nhớ qua tab mới, đổi danh tính giữa các tab và xóa dữ liệu form/cache của người trước.
- Tài khoản mới chưa thuộc dòng họ, kiểm tra mã mời, tham gia với vai trò thành viên; yêu cầu tạo dòng họ mới lưu chờ xử lý, không giả cấp quyền quản trị.
- Quyền giao diện theo tài khoản: thành viên không quản trị sự kiện hoặc truy cập trang quản trị, chỉ đề xuất sửa hồ sơ liên kết; quản trị có luồng duyệt và tạo/sửa sự kiện cục bộ.
- Tư liệu sự kiện mở lại được sau tải lại; ảnh/tài liệu cá nhân lưu bằng IndexedDB, tách tài khoản và xóa được. Lỗi lưu trữ không giả báo thành công.
- Phản hồi tham dự gắn đúng tài khoản, giữ số người đi cùng sau tải lại; thông báo đã đọc và tùy chọn cá nhân được lưu.
- QR/trích lục công khai không hiển thị ngày sinh chính xác hoặc thông tin liên hệ từ hồ sơ riêng tư.
- OAuth không giả màn chọn tài khoản hoặc xác thực thành công; khôi phục mật khẩu khi thiếu dịch vụ không giả gửi email hay đổi mật khẩu.

Các bài kiểm tra nằm trong `src/**/*.test.ts` và `tests/e2e/`. Tài khoản thử và cách chạy được ghi trong [README](../README.md).

## Phạm vi và phần cần backend

- Đây là dữ liệu của một dòng họ hư cấu trên trình duyệt, không đồng bộ giữa thiết bị. Tạo dòng họ mới chưa tạo được một workspace độc lập. Quyền ở FE không thay thế quyền truy cập do BE thực thi.
- Google/Facebook thật, xác minh/khôi phục email, lưu trữ máy chủ, gửi thông báo và phục hồi AI cần endpoint và cấu hình dịch vụ. Chỉ adapter xác thực HTTP hiện được chuẩn bị theo hợp đồng đề xuất; các miền nghiệp vụ chưa có adapter BE đầy đủ.
- Tùy chọn riêng tư chưa phải bộ lọc đọc dữ liệu do máy chủ áp dụng. Quy trình cộng tác/phê duyệt cục bộ còn cần nhóm chốt quy tắc tạo mới, tự duyệt và xử lý các bản ghi fixture cũ khi tích hợp BE.
- Đối chiếu thiết kế dựa trên export Stitch đã cung cấp, không phải phiên bản online hiện tại. Kiểm tra route, ảnh và bố cục không chứng minh độ khớp từng pixel.

Xem [kiến trúc FE](frontend-architecture.md), [tích hợp API](api-integration.md) và [bàn giao BE](backend-handoff.md) để tiếp tục kết nối dịch vụ thật.
