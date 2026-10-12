# Kiểm tra trạng thái và nghiệp vụ desktop — 12/10/2026

## Phạm vi

Tiếp nối [đợt rà soát bố cục](desktop-verification-2026-10-12.md), lần này kiểm tra trạng thái nhập sai, hủy/lưu, chờ đọc ảnh, dữ liệu thay đổi ở tab khác, lỗi bộ nhớ và thao tác bàn phím. Giữ cấu trúc React/TypeScript feature-first, font Be Vietnam Pro cục bộ, logo và màu xanh/vàng/kem. Desktop 1280/1440/1920px trước; không thiết kế lại mobile.

Skill app-builder tổ chức kế hoạch và chia phạm vi feature; skill accessibility hướng dẫn liên kết lỗi với trường nhập, focus modal, phản hồi trạng thái và giảm chuyển động. Không phải chứng nhận WCAG hay xác nhận mọi chi tiết của toàn dự án đã hoàn tất.

## Những sửa đổi đã tích hợp

- **Cài đặt riêng tư/thông báo:** dùng một snapshot theo tài khoản cho các tùy chọn trùng nhau, đọc tương thích dữ liệu cũ. Một lần ghi tránh hai trang lệch lựa chọn khi bộ nhớ đầy; không xóa dữ liệu cũ hay thay phạm vi chia sẻ ngoài ý muốn. Hủy thao tác bật rồi tắt về giá trị ban đầu không còn làm nút Lưu sáng sai. Dữ liệu cục bộ không được đưa vào cache thông báo ở chế độ API.
- **Ảnh và tài liệu:** helper dùng chung kiểm tra ảnh có giải mã được, không chỉ tin đuôi/MIME. Các feature giữ giới hạn kích thước riêng. Chặn ảnh rỗng/hỏng, kết quả đọc cũ ghi đè lựa chọn mới hoặc bản nháp đã khôi phục. Không tự upload hay chạy AI.
- **Hồ sơ/gia phả:** Member/Manager không được ghi thẳng hồ sơ mới chỉ vì đó là bản ghi cục bộ; hồ sơ liên kết của họ vẫn phải gửi đề xuất. Bổ sung kiểm tra metadata cha/mẹ theo quy tắc picker đang có. Lỗi nhập/lý do thiếu liên kết đúng trường và nhận focus. Ngày sinh tối đa theo ngày địa phương, tránh lỗi sau nửa đêm UTC+7.
- **Sự kiện/thư viện:** form người tham dự cũ không ghi đè phản hồi/lời mời mới; giữ phần sửa chưa lưu và có tải lại dữ liệu rõ ràng. Upload đang chờ không làm hiện lại tệp đã xóa. Lỗi đọc IndexedDB kết thúc trạng thái tải và hiện cách khôi phục, không đưa link tải giả.
- **Tham gia dòng họ/editor:** thay mã mời hoặc từ khóa thì bỏ kết quả cũ, xác nhận lại phải đồng ý lại. Copy/QR dùng slug đã áp dụng, không dùng đường dẫn bản nháp chưa tồn tại. Lỗi form có mô tả liên kết và không trùng ID. Dialog quản trị giữ vòng Tab/Shift+Tab và trả focus về nút mở khi đóng.
- **UI dùng chung:** chữ vàng nhỏ ở thông báo dùng token tương phản; hover/nền/focus chuyển nhẹ khi cho phép chuyển động. Nút disabled không nhận hiệu ứng hover của nút thường. Chế độ reduced motion không còn spinner lặp vô hạn siêu nhanh.

Chi tiết theo nhóm:

- [Hồ sơ và gia phả](desktop-state-members-2026-10-12.md).
- [Sự kiện và di sản](desktop-state-events-2026-10-12.md).
- [Tài khoản, public và quản trị](desktop-state-admin-2026-10-12.md).

## Kiểm chứng

| Kiểm tra                      | Kết quả bản tích hợp                           |
| ----------------------------- | ---------------------------------------------- |
| TypeScript + production build | Đạt, 2190 modules                              |
| ESLint                        | Đạt                                            |
| Unit                          | 253 tests / 41 files đạt                       |
| Prettier + diff whitespace    | Đạt, gồm báo cáo cuối                          |
| Chromium desktop toàn bộ      | 82 đạt, 1 bỏ qua / 83 bài; không lỗi, 3,1 phút |

Không cộng các focused run vào tổng cuối. Lượt focused đầu 17 bài không kết nối được preview; đó là lỗi hạ tầng, không tính là đạt. Sau khi mở preview: 14 đạt/3 lỗi. Ba lỗi được tách riêng: locator status quá rộng, test ngày sinh chưa đăng nhập vào route bảo vệ, và lỗi thật trả focus khi dialog unmount. Đã sửa setup/locator và cleanup focus trước khi build/chạy lại. Lint và unit bản cuối chạy sau các sửa này.

Lượt toàn bộ đầu trong `test-results/desktop-state-final` đạt 81 bài, 1 lỗi, 1 bỏ qua. Bài cũ lưu tùy chọn dùng `getByRole('status')` chung, nay gặp cả badge trạng thái và thông báo lưu thành công; đã giới hạn theo nội dung thông báo. Đây là lỗi locator, không phải lỗi lưu dữ liệu. Không sửa app sau production build cuối; lượt xác nhận mới ở `test-results/desktop-state-final-verified`.

Lượt xác nhận toàn bộ đạt **82 bài, 1 bỏ qua, không lỗi**. Bài bỏ qua là menu mobile trong project desktop. Một số bài viewport nhỏ đã có vẫn chạy để bắt hồi quy; không đồng nghĩa mobile được nghiệm thu. 17 bài trạng thái mới đều đạt trong lượt cuối.

Đã xem trực tiếp ảnh toàn trang cài đặt/thông báo 1280/1920px; các nhóm đã xem ảnh lỗi hồ sơ, người tham dự, ảnh hỏng, lỗi đọc tài liệu và form tham gia 1440px. Không thấy tràn ngang/chồng lấn ở các ảnh và trạng thái được kiểm tra. Bộ route hiện có kiểm tra 36 màn hình nhưng không thay thế việc rà mắt mọi trạng thái của từng màn hình.

Root xem lại ảnh từ bản production build cuối: thông báo 1920px, lỗi hồ sơ 1440px, lỗi đọc tài liệu sự kiện 1440px và dialog editor 1440px. Ảnh kiểm chứng lượt xác nhận ở `test-results/desktop-state-final-verified`; ảnh lượt trước ở `test-results/desktop-state-final` dùng cùng app build, chỉ khác locator kiểm thử đã nêu.

## Ranh giới còn lại

- Nguồn đối chiếu là 36 HTML Stitch cục bộ; 35/36 screenshot nguồn bị lỗi tải. Không truy cập vòng qua giới hạn bảo mật live Stitch; không khẳng định giống 100% pixel bản live.
- Chi/nhánh không được đưa lại vào domain. Đời lưu trong gia phả khác Thế hệ huyết thống tương đối; không suy từ tuổi hoặc hôn phối. Manager không có quyền duyệt gia phả/nhân sự; Guest chỉ nhận dữ liệu public đã chọn.
- Đồng bộ lựa chọn ở đây là cùng tài khoản trên trình duyệt; bảo vệ form cũ là kiểm tra local snapshot, không phải bảo đảm giao dịch máy chủ hay đồng bộ đa thiết bị.
- OAuth Google/Facebook thật, email, BE authorization, upload/cloud, kiểm tra tệp độc hại, thanh toán, AI và công bố Internet vẫn cần hợp đồng API/cấu hình BE. Không giả các dịch vụ đã chạy.
- Select cha/mẹ vẫn là control native; mô hình nhiều hôn nhân, liên kết tư liệu/chứng cứ và nhân vật tưởng niệm còn cần thống nhất domain. Không tự bịa nghiệp vụ mới.

Preview kiểm chứng: `http://127.0.0.1:5176/`. Thay đổi chỉ ở máy cục bộ; không commit, push hay deploy trong lượt này.
