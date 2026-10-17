# VietLineage — kiểm tra tích hợp UI/animation desktop, 12/10/2026

## Phạm vi và cách làm

Thực hiện theo `project-ui-upgrade-2026-10-12.md`, được lập trước khi sửa mã. Giữ React/TypeScript/Vite, cấu trúc theo feature và nhận diện kem/xanh rừng/vàng của VietLineage. Ưu tiên desktop 1440/1920; không thiết kế lại mobile trong đợt này. Các thay đổi Home, trang dòng họ công khai và cây gia phả từ các lượt trước được giữ nguyên và kiểm tra hồi quy lại.

Hướng dẫn app-builder được dùng để chia phạm vi các module và tích hợp kiểm thử. Hướng dẫn accessibility audit ảnh hưởng trực tiếp đến focus bàn phím, mô tả lỗi, tương phản của control, phục hồi focus popup và chế độ giảm chuyển động. Đây không phải chứng nhận tuân thủ toàn bộ WCAG.

## Những thay đổi đã tích hợp

| Nhóm                        | Thay đổi và lỗi đã xử lý                                                                                                                                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nền tảng chung              | Đồng bộ viền ô nhập, placeholder, focus vàng, trạng thái lỗi và phản hồi nút. Loại bỏ dịch chuyển khi nhấn nút; click đầu tiên vẫn đúng hit target. Liên kết bỏ qua điều hướng không còn ló ra khi cuộn.                                   |
| Animation                   | Phản hồi 160–180 ms, hữu hạn; popup và kết quả tra cứu chỉ đổi opacity, không dịch chuyển vị trí. Giữ scroll-reveal công khai đã kiểm tra ở lượt trước; chế độ reduced-motion và focus không để nội dung bị ẩn.                            |
| Đăng nhập/đăng ký/khôi phục | Focus trường lỗi đầu tiên, liên kết thông báo lỗi và checkbox điều khoản, trạng thái nút hiện mật khẩu. Khóa thông tin định danh trong lúc gửi. Không giả báo đã gửi email hay xác thực OAuth thành công.                                  |
| Quản trị/cài đặt            | Tabs phê duyệt hỗ trợ phím mũi tên/Home/End; khôi phục khi lọc rỗng, retry dữ liệu lỗi. Sửa nhận diện form phân quyền đã quay về trạng thái gốc. Popup giữ quyết định khi lưu lỗi, chặn đóng trong lúc gửi và trả focus khi đóng.          |
| Dashboard                   | Chọn rõ bên nội/bên ngoại; dùng cùng hàm tuyến huyết thống với tra cứu. Thiếu dữ liệu cha không tự đổi sang mẹ. Báo vòng lặp và mở cây đúng hồ sơ cá nhân.                                                                                 |
| Thành viên/hồ sơ/QR         | Không báo số liệu 0 khi còn tải/lỗi; phân biệt chưa có dữ liệu và không có kết quả lọc. Tăng độ dễ đọc bảng/thông tin, nhãn và lỗi biểu mẫu ổn định. Xóa phản hồi gửi cũ khi sửa tiếp; khóa trường trong lúc gửi để tránh ghi đè bản nhập. |
| Gia phả/quan hệ             | Trạng thái tải/lỗi không giả số lượng; thông báo người đang chọn được cập nhật cho công nghệ hỗ trợ. Icon thống nhất, trạng thái dòng chọn đúng ngữ nghĩa bảng. Hồi quy đường nối, port, phóng/thu và điều hướng hồ sơ.                    |
| Sự kiện/người tham dự       | Khôi phục từ kết quả lọc rỗng mà không mất các lời mời chưa lưu; làm rõ số hiển thị/tổng và dữ liệu cục bộ. Khóa chọn/xuất khi dữ liệu thành viên chưa sẵn sàng.                                                                           |
| Thư viện/phục hồi           | Upload không bị bộ lọc loại tệp cũ che mất. Xóa lỗi giữ popup với nút thử lại; click padding không đóng viewer. Thông báo lỗi/lưu cài đặt nằm cạnh thao tác tương ứng. AI chưa kết nối không sinh kết quả giả.                             |
| Thông báo                   | Sắp xếp theo thời điểm thực, kể cả khác múi giờ. Thẻ tổng quan xóa các điều kiện ẩn gây lọc rỗng; trạng thái đã/chưa đọc có chữ, đếm kết quả rõ ràng và switch tôn trọng reduced-motion.                                                   |
| Đường dẫn không tồn tại     | Trang 404 có nhận diện thương hiệu, tiêu đề/focus đúng và hành động phục hồi; không mở workspace cho khách chưa đăng nhập.                                                                                                                 |

Không thêm domain chi/nhánh. Đời đã lưu và Thế hệ tương đối vẫn độc lập; không tính từ tuổi hoặc hôn phối. Manager không được nâng thành quản trị gia phả; đề xuất vẫn cần người duyệt độc lập. Dữ liệu công khai vẫn dùng projection được phép, không xuất ngày sinh chính xác/thông tin liên hệ riêng.

## Kiểm tra tích hợp

- Typecheck, ESLint, Prettier và `git diff --check`: đạt. Git chỉ báo chính sách chuyển LF/CRLF trên Windows, không có lỗi whitespace.
- Unit: **283/283 đạt, 45 file**, với `npm run test -- --pool=threads --maxWorkers=1`.
- Build production: đạt, sau sửa guard trường hồ sơ trong lúc gửi. Bundle entry khoảng 426 kB (131 kB gzip), các feature vẫn tách chunk; đây không phải phép đo Core Web Vitals.
- **Chromium production: 148 đạt, 1 bỏ qua, 0 lỗi, 4,1 phút** trong lượt nghiệm thu trọn bộ 149 ca, không retry. Ca bỏ qua chỉ dành riêng menu mobile khi chạy project desktop. File `test-results/project-ui-upgrade-accepted/.last-run.json` ghi `status: passed`, `failedTests: []`.
- Smoke tất cả 36 đường dẫn kiểm tra đúng heading/URL, font cục bộ, ảnh đã tải và không tràn document; ma trận có 1440/1920 cùng các độ rộng hồi quy cũ. Có kiểm tra luồng quyền, đề xuất/duyệt độc lập, dữ liệu công khai, lưu/lỗi/retry, bàn phím, reduced-motion, đường nối và tương tác cây. Không suy ra mọi nhánh nghiệp vụ đã được nghiệm thu chỉ từ smoke.
- Lịch sử xử lý: một lượt đã được dừng chủ động để tích hợp guard hồ sơ cuối, không dùng lượt dở dang làm kết quả đạt. Lượt tiếp theo có 146 đạt, 1 bỏ qua và 1 không đạt do test vẫn tìm tiêu đề 404 cũ. Đã xem snapshot xác nhận trang 404 mới đúng; cập nhật positive assertion theo tiêu đề mới, đồng thời mở rộng negative assertions ở smoke tests để vẫn bắt được cả fallback cũ/mới. Không bỏ ca kiểm tra hoặc nới điều kiện về quyền truy cập. Lượt cuối ở trên đã chạy lại toàn bộ thành công.
- Ca kiểm tra hồ sơ khi mất kết nối trong lúc gửi: **1/1 đạt trên production**, trước lượt nghiệm thu toàn bộ. Trình duyệt offline khiến mutation tạm dừng thật; cả 7 trường nhập và nút gửi/hủy đều khóa. Kết nối lại giữ bản đã gửi, còn hồ sơ đã lưu không thay đổi khi chưa duyệt. Ca này cũng có trong lượt nghiệm thu 149 ca.

Bản kiểm tra production: `http://127.0.0.1:5176/`. Môi trường live-source phục vụ phát triển: `http://127.0.0.1:5177/`. Browser được chạy ngoài sandbox với phê duyệt; các lần preflight bị hạn chế mạng/SSR temp không được tính là lỗi ứng dụng. Không bật retry để che lỗi.

Lệnh tái kiểm tra (PowerShell, sau khi chạy production preview tại cổng 5176):

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
npm.cmd run test -- --pool=threads --maxWorkers=1
npm.cmd run build
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5176'
npx.cmd playwright test --project=chromium --workers=2 --output=test-results/project-ui-upgrade-accepted
```

## Bằng chứng module và ảnh kiểm tra

- `docs/desktop-auth-admin-upgrade-2026-10-12.md`
- `docs/desktop-members-dashboard-notifications-upgrade-2026-10-12.md`
- `docs/events-heritage-ui-evidence-2026-10-12.md`
- `docs/desktop-public-upgrade-verification-2026-10-12.md` — lịch sử lượt công khai trước, không thay thế kết quả tích hợp mới.
- Ảnh/trace của lượt nghiệm thu production mới: `test-results/project-ui-upgrade-accepted/` (ignored, không commit). Lượt có kỳ vọng 404 cũ được giữ tại `test-results/project-ui-upgrade-final/`, không dùng làm kết quả nghiệm thu.

Root đã trực tiếp xem ảnh dashboard 1440, bảng thành viên 1920, thông báo 1440, lịch sự kiện 1440, chi tiết sự kiện 1920, form đăng nhập lỗi 1440, cài đặt quyền riêng tư/focus 1440, Home 1440, trang công khai 1440 và cây gia phả 1920; các nhóm cũng xem bộ ảnh module 1440/1920. Phân biệt kiểm tra bố cục thật với so sánh pixel: không có nguồn Stitch live dùng được cho phép đối chiếu hiện tại; phần lớn PNG trong export cũ không đọc được. Không tuyên bố giống Stitch từng pixel.

## Giới hạn còn lại

- Đây là FE với adapter dữ liệu cục bộ. Backend API, bảo mật phía server, OAuth Google/Facebook thật, email, thanh toán và AI cần hợp đồng/cấu hình và kiểm thử tích hợp riêng.
- Guard UI và kiểm thử dữ liệu cục bộ không thay thế phân quyền/kiểm tra dữ liệu ở backend.
- Không tuyên bố mọi trạng thái và mọi trình duyệt đã được nghiệm thu. Smoke tất cả đường dẫn không đồng nghĩa mỗi tính năng có backend thật hoặc được kiểm thử mọi nhánh.
- Không commit, push, deploy, gửi thông báo ra ngoài hoặc thay ảnh bằng khuôn mặt của Duy.
