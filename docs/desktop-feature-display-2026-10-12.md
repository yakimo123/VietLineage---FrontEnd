# Rà soát hiển thị hồ sơ, sự kiện và di sản — 12/10/2026

## Phạm vi

Tiếp nối đợt kiểm tra trạng thái trước: nội dung người dùng nhập dài nhưng hợp lệ, ảnh đại diện đã lưu, dialog ảnh sự kiện và phản hồi lỗi tư liệu. Desktop trước, không sửa cây gia phả/shared/app trong nhóm công việc này; không thiết kế lại mobile hay bịa chức năng BE.

Đọc skill app-builder và accessibility audit để chia phạm vi, kiểm tra trước/sau, vòng bàn phím, focus và liên kết lỗi với trường nhập. Đối chiếu HTML Stitch cục bộ cho cấu trúc profile, thư viện, chi tiết sự kiện và tông xanh/kem/vàng; không truy cập live Stitch, không xác nhận giống 100% pixel vì screenshot nguồn bị lỗi tải.

## Lỗi tái hiện và sửa

- **Nội dung dài phá bố cục:** tên sự kiện, địa điểm, đơn vị tổ chức, tên thành viên, tiểu sử, tiêu đề/mô tả tư liệu chưa ngắt từ dài. Trước sửa, hero sự kiện có `scrollWidth=2257` trên cột `clientWidth=782`; ảnh toàn trang bị nở đến **13183px**. Caption tư liệu `10730/1640px`; tiêu đề profile `1629/494px`. Đã thêm `overflow-wrap: anywhere` đúng vùng nội dung, thu nhỏ flex/grid track bằng `min-width: 0`/`minmax(0,1fr)`, giữ xuống dòng có chủ ý trong mô tả/tiểu sử. Không che lỗi bằng `overflow-x:hidden` toàn trang hay cắt mất nội dung.
- **Ảnh tư liệu làm nở dialog:** track grid tự động dựa kích thước ảnh/chuỗi dài. Chuyển track viewer sang `minmax(0,1fr)` và giữ ảnh nằm trong vùng xem.
- **Ảnh đại diện không theo danh sách:** profile có ảnh vừa lưu nhưng list/grid chỉ hiện chữ cái. Thêm component portrait của feature, dùng ảnh đã lưu ở cả hai kiểu xem, fallback chữ cái khi ảnh lỗi; không thay nguồn ảnh hay tải lên máy chủ.
- **Dialog ảnh sự kiện:** Tab rơi khỏi nút đóng duy nhất; nút đóng unmount dialog trước native close. Dùng vòng focus đã có, native close và cleanup trả focus đúng nút mở. Không thay ảnh hay logic sự kiện.
- **Lỗi tiêu đề tư liệu:** báo lỗi chung không chỉ trường nhập. Thêm `aria-invalid`, `aria-describedby`, focus title khi không hợp lệ; album có liên kết lỗi và focus. Dialog tư liệu/album/xóa có vòng Tab. Không giả công bố ảnh/quyền server.
- **Reduced motion:** ảnh sự kiện trước đây tắt transition nhưng hover vẫn phóng to; nay chế độ giảm chuyển động bỏ cả transform hover. Motion dùng chung do nhóm root phụ trách riêng.

## Bằng chứng trước sửa

`tests/e2e/desktop-feature-display.spec.ts` thao tác qua form thật với dữ liệu hư cấu và ảnh local; không chèn session. Baseline đầu 4 lỗi: 2 lỗi sản phẩm (sự kiện tràn, Tab dialog ảnh), 2 lỗi setup locator của bài mới. Sửa locator tên textarea và prefix ID thành viên, chạy lại 2 bài còn lại: tái hiện tràn tư liệu và profile. Không tính những lượt lỗi là đạt.

Ảnh baseline ở:

- `test-results/desktop-feature-display-before/.../event-long-detail-1280.png`.
- `test-results/desktop-feature-display-before-corrected/.../heritage-long-caption-1280.png`.
- `test-results/desktop-feature-display-before-corrected/.../member-long-profile-1280.png`.

## Kiểm chứng sau sửa

- ESLint các file TS/TSX đã sửa: đạt.
- TypeScript `tsc --noEmit`: đạt.
- Unit của members/events/heritage: **89 tests / 14 files đạt**.
- Production build tích hợp do root thực hiện: đạt, 2194 modules. Preview `http://127.0.0.1:5176` dùng dist mới.
- Bộ mới **5 bài Chromium desktop đạt (12,3 giây)**: `PLAYWRIGHT_BASE_URL=http://127.0.0.1:5176 npx playwright test tests/e2e/desktop-feature-display.spec.ts --project=chromium --workers=2 --output=test-results/desktop-feature-display-after`. Các bài kiểm tra long text 1280/1440/1920px, album/dialog, ảnh list/grid và bàn phím/error associations. Không chạy lại toàn bộ browser suite trong phạm vi này.
- Đã mở và xem cả 5 ảnh sau sửa ở `test-results/desktop-feature-display-after`: hero/mô tả/địa điểm sự kiện, caption tư liệu, tên album, profile và card thành viên. Nội dung dài ngắt dòng trong vùng chứa, ảnh vừa lưu xuất hiện trên card, không còn nở ngang toàn trang. Screenshot đặt `animations: 'disabled'` để kết thúc animation hữu hạn trước khi chụp, tránh ảnh trúng thời điểm fade-in; không thay hành vi animation của sản phẩm.

Ảnh sau sửa:

- `test-results/desktop-feature-display-after/desktop-feature-display-de-f3457--locations-and-descriptions-chromium/event-long-detail-1280.png`.
- `test-results/desktop-feature-display-after/desktop-feature-display-de-1916d--inside-the-card-and-dialog-chromium/heritage-long-caption-1280.png`.
- `test-results/desktop-feature-display-after/desktop-feature-display-de-1916d--inside-the-card-and-dialog-chromium/heritage-long-album-1280.png`.
- `test-results/desktop-feature-display-after/desktop-feature-display-de-53af1-d-retain-the-saved-portrait-chromium/member-long-profile-1280.png`.
- `test-results/desktop-feature-display-after/desktop-feature-display-de-53af1-d-retain-the-saved-portrait-chromium/member-long-card-1280.png`.

Giới hạn: đây là kiểm tra các trạng thái cụ thể, không phải chứng nhận WCAG, nghiệm thu mobile, xác nhận toàn bộ domain hay dịch vụ thật. Không commit/push/deploy.
