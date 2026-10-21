# Kế hoạch nối toàn bộ API hiện hữu — 19/10/2026

Yêu cầu của Duy: nối toàn bộ BE–FE hiện có, kiểm tra nghiệp vụ/quyền/hiển thị và nâng độ hoàn thiện UI/animation. Không thay thương hiệu Stitch, không phá bản mock/bản demo cũ, không push khi chưa yêu cầu.

## Nguyên tắc

- Hợp đồng là controller/DTO/service tại BE SHA `9548d34ca370a46eaeef867c9c7e5840ffaa3ca7`, không phải tên field trong fixture FE.
- Mỗi tính năng có native model/repository/forms/tests. Không bỏ field chưa tương thích, không chuyển lỗi thành thành công giả.
- Máy chủ quyết định quyền từng request; role sản phẩm không được tự đổi thành owner. Owner-only actions ghi rõ, 403/404 được hiển thị; không mở policy BE chưa duyệt.
- Kiểm thử runtime chỉ ghi dữ liệu giả vào H2 riêng và SMTP loopback, không database/provider/tài chính thật.
- Giữ typed dates/version và idempotency cho tài chính. Request mơ hồ phải cho thử lại cùng key, không tự gửi thành giao dịch mới.
- UI dùng palette/font/logo hiện có. Hiệu ứng phục vụ feedback, loading và chuyển phần; không làm trôi card khỏi đường nối; tôn trọng reduced-motion.

## Các nhóm thực thi

1. **Workspace chung**: navigation đầy đủ, chọn scope rõ, xác nhận rời bản nháp, phân biệt phần chưa có BE, truy cập các module qua thao tác bình thường.
2. **Gia phả**: member/aliases/structured dates, relationships nhiều hôn phối/parentage, settings/search/kinship, proposals/review/history, lifecycle/account-link/duplicate/privacy/evidence theo API có sẵn.
3. **Sự kiện**: list/detail/create/update/publish/cancel/delete, địa điểm, lịch giỗ, reminder rules, media upload-finalize/download. Thông báo/preferences theo hợp đồng thật, không RSVP giả.
4. **Dòng họ và website**: clan/member account/role/invitation, hồ sơ cá nhân/password/phone, website/post/audience/version/explicit disclosure, access codes và guest reader. Sharing đóng phải được trình bày đúng.
5. **Đóng góp và báo cáo**: account/campaign/ledger/instructions/receipts/reviews/refunds/consents/issues/history/notices; report submission/own/queue/review/conclusion/history. Không có chuyển tiền tự động.
6. **Provider và API thiếu**: chuẩn bị rõ nơi cấu hình/điểm nối, không tự tạo backend Facebook/AI/payment/album/RSVP/Platform hoặc giả kết quả. Lập danh sách còn thiếu và quyết định cần BE chốt.
7. **Nghiệm thu**: unit/schema/contracts → live H2 browser theo chủ/thành viên/ngoài scope → screenshot desktop/overflow/ảnh/font/focus/reduced-motion → mock regression và builds riêng. Ghi kết quả từng tầng; không gọi hoàn hảo/production-ready từ vài test pass.

## Ràng buộc chưa thể tự giải quyết bằng FE

- BE chưa có current-user memberships/capabilities hoặc actor mapping 5 role đầy đủ.
- Google cần cấu hình/SDK thật; Facebook, AI, subscription/payment, generic album và RSVP thiếu API tương ứng.
- Sharing/report/bank/proof và storage có policy/configuration gate; không được tự đổi giá trị đó để tuyên bố đã hoàn thành.
- Kiểm thử PostgreSQL, tải lớn, bucket/SMS/mail production và triển khai chung không nằm trong instance H2 local hiện tại.

Tài liệu này là kế hoạch thực thi, không phải biên bản đã hoàn thành. Kết quả sẽ được ghi theo module và kiểm thử thực chạy.
