# Chia sẻ QR hồ sơ người trên website công khai

Khách mở trang `/families/{slug}?tab=tree`, chọn một người trong phả đồ rồi bấm **Chia sẻ QR người này**. Hộp thoại cho xem QR, sao chép liên kết, tải PNG và chia sẻ qua ứng dụng nếu trình duyệt hỗ trợ.

Liên kết có dạng `/families/{slug}?tab=tree&tree={treeId}&member={memberId}`. Tải lại hoặc quét QR mở đúng cây và hồ sơ. Chọn người khác cập nhật URL. Chọn cây khác xóa người đang chọn.

QR chỉ hiện khi trang khách đọc được không cần mã truy cập. URL không chứa mã, token hay dữ liệu hồ sơ. API website công khai hiện có vẫn kiểm tra trang, cây được chia sẻ và người còn được phép xem. Nếu cây hoặc người không còn được chia sẻ, trang hiện thông báo và không tự chuyển sang hồ sơ khác.

Thay đổi chỉ ở FE. Backend đã có `GET /api/v1/public/clan-websites/{slug}/trees/{treeId}/members/{memberId}` và bộ lọc hiển thị. Bộ tạo QR hiện có được tái sử dụng. Browser contract trong `tests/e2e/backend-clan-website.spec.ts` kiểm tra URL, QR, tải PNG, reload, thu hồi quyền và màn hình 390 px.
