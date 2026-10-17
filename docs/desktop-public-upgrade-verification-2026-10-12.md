# Kiểm chứng nâng cấp Home và dòng họ công khai — 12/10/2026

## Phạm vi

Ưu tiên desktop 1280/1440/1920 px; giữ cấu trúc và phong cách xanh–kem–đồng của HTML Stitch đã xuất, font Be Vietnam Pro và logo cục bộ. Không truy cập lại phiên Stitch trực tiếp đã bị chặn. Không tuyên bố khớp pixel với screenshot export lỗi, không xác nhận hoàn tất toàn bộ đồ án hoặc audit mobile toàn diện.

Các thay đổi cây gia phả có sẵn trong working tree được giữ nguyên. Không commit, push, deploy, thay quyền nghiệp vụ hay thêm dependency animation.

## Các lỗi đã sửa

- Home: đoạn thân trong cả hai minh họa gia phả không chạm thanh hôn phối; ảnh thư viện/so sánh chứa screenshot một website khác; chữ hỗ trợ footer thiếu tương phản; calendar minh họa ghi “Sắp tới” dù ngày đã qua; anchor dễ nằm dưới header sticky.
- Dòng họ công khai: header không sticky; đổi thứ tự mục bằng CSS không đổi DOM/thứ tự đọc; hash đến trước dữ liệu route nên không cuộn/focus đúng; accessible name của ảnh gallery bị lặp; một ảnh câu chuyện là screenshot website; slogan rỗng vẫn có dấu ngoặc kép.
- Hồ sơ công khai: tên/slug dòng họ đã áp dụng không đồng bộ; phản ánh chưa gửi của một người bị giữ lại khi chuyển người thân; phần gia phả bị ẩn nhưng còn CTA. Thêm liên kết lỗi biểu mẫu, phục hồi focus và thông báo lưu phản ánh cục bộ trung thực.
- Kiểm thử tổng phát hiện thêm lỗi thật: focus hủy animation dịch chuyển cả nhóm có link giữa pointer-down và pointer-up, có thể làm mất lần bấm đầu. Nhóm tương tác nay chỉ fade tại chỗ; artwork không tương tác mới dịch chuyển. Có regression giữ native animation giữa chừng, đo tọa độ hit target trước/sau pointer-down và xác nhận điều hướng ngay lần bấm đầu.

## Giao diện và chuyển động

Home được cân hierarchy/khoảng cách/tiêu đề, thêm khung gateway, ảnh nghi lễ 3840×2160 và phản hồi hover của stack tư liệu. Trang dòng họ có khung hero/crest, thanh thống kê, card sự kiện/câu chuyện và gallery dialog rõ ràng hơn. Header được đo chiều cao để anchor không bị che khi tên dài.

Shared `useScrollReveal` dùng IntersectionObserver + Web Animations API: 560 ms, delay hữu hạn 0–240 ms, mỗi block một lần; chỉ opacity/transform, không vòng lặp hoặc parallax. `fill: backwards` ngăn flash trong delay, không giữ style sau khi kết thúc. Nội dung mặc định vẫn hiện nếu API không có/animation lỗi. Focus, chuyển tab ẩn và thay đổi reduced-motion hủy animation; reduced-motion ban đầu không chạy animation. Link/nút/input không bị dịch chuyển bởi reveal.

Skill app-builder hướng dẫn phân công, kế hoạch và tích hợp; accessibility audit ảnh hưởng trực tiếp đến focus/bàn phím, tương phản footer và reduced motion. Đây không phải chứng nhận WCAG toàn bộ.

## Kiểm thử

- Production build + TypeScript: đạt, 2196 modules; build cuối phục vụ tại `http://127.0.0.1:5176/`.
- Unit: **278/278**, 44 file. ESLint, Prettier, `tsc --noEmit`, `git diff --check`: đạt.
- Kiểm thử sửa lỗi có mục tiêu: **20 đạt, 1 bỏ qua** (case chỉ dành cho mobile không chạy ở desktop Chromium), 29.5 giây.
- Toàn bộ Chromium trên bản đóng băng cuối: **123 đạt, 1 bỏ qua**, **3.7 phút**, không retry. Case bỏ qua chỉ dành cho mobile. Bao gồm kiểm tra mở đủ 36 route Stitch, ảnh/overflow, luồng nghiệp vụ, phân quyền, dữ liệu công khai và hình học đường nối gia phả.

Lượt tổng trước đó bắt được một lỗi tương tác animation thật (đã sửa ở trên), một expectation heading đăng nhập sai (đã sửa test) và một test đợi ảnh lazy trước khi cuộn (đã cho cuộn tới ảnh, vẫn bắt buộc `complete` và `naturalWidth > 0`). Không tăng retry hoặc bỏ assertion để che lỗi.

Regression mới bao phủ geometry minh họa, desktop overflow/ảnh/font, hover hữu hạn, gallery/Escape/focus return, long/empty identity và fallback ảnh lỗi, public section visibility/order/hash, đổi tên/slug, cách ly phản ánh, reduced motion/mất observer và hit-target ổn định giữa lần bấm.

## Bằng chứng và tài liệu

- `test-results/desktop-public-upgrade-final-stable/`: suite tổng cuối và screenshot tại các bề rộng.
- `test-results/desktop-public-upgrade-recovery/`: xác nhận sửa lỗi animation/lazy image và gallery, hero, gia phả minh họa/footer.
- Đã xem trực tiếp ảnh Home hero 1440/1920, minh họa gia phả/footer 1440, clan hero/events 1440, long identity 1920, gallery dialog và hidden sections.
- Chi tiết: `docs/desktop-home-upgrade-2026-10-12.md`, `docs/desktop-clan-upgrade-2026-10-12.md`, `docs/desktop-public-logic-review-2026-10-12.md`.

## Giới hạn còn lại

Ảnh temple Stitch gốc chỉ 512×279 nên vẫn giới hạn độ nét khi phóng lớn. Ảnh nghi lễ độ phân giải cao đã thay các vị trí dùng nhầm screenshot, không thêm ảnh có mặt Duy. So sánh ảnh vẫn là hiệu ứng màu minh họa, chưa phải xử lý AI thật.

BE, OAuth Google/Facebook, email, thanh toán và AI chưa có hợp đồng/cấu hình thật: không giả báo thành công. Public chỉ dùng projection được chọn công khai, không lộ ngày sinh chính xác hay liên hệ cá nhân. Đời và Thế hệ giữ nghĩa độc lập; Manager không nhận quyền duyệt gia phả; Member chỉ đề xuất hồ sơ liên kết. Mobile chưa được nâng cấp chuyên sâu ở lượt này.
