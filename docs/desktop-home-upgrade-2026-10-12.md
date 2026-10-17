# Desktop Home upgrade — 2026-10-12

## Phạm vi và nguồn đối chiếu

Trang `/`, desktop 1280, 1440 và 1920 px. Đọc HTML Stitch cục bộ `trang_ch_vietlineage_phong_c_ch_b_o_t_ng_s/code.html`, giữ bố cục cổng ký ức/ba chương/thư viện/so sánh ảnh/quy trình/quyền riêng tư, màu xanh–kem–đồng và font Be Vietnam Pro cục bộ. Không truy cập lại Stitch trực tiếp hoặc tuyên bố khớp pixel từ các screenshot export không hợp lệ.

## Lỗi tái hiện và sửa

- Minh họa gia phả lớn và nhỏ: thân huyết thống trước đây bắt đầu ở đáy hàng cha mẹ, cách thanh hôn phối nửa chiều cao thẻ. Bổ sung đoạn nối chính xác từ tâm thanh hôn phối, dùng chung biến kích thước cho thân/nhánh/đầu thẻ thay vì tọa độ rời rạc. Kiểm tra các cổng lớn/nhỏ tại ba bề rộng, sai lệch dưới 2 px.
- `stitch-family-memory.jpg` thực tế là screenshot một trang web: thanh trình duyệt, menu và nút chat lọt vào ảnh thư viện và vùng so sánh. Thay cả ba vị trí Home bằng ảnh nghi lễ cục bộ `ceremony-03.jpg` 3840×2160; không chỉnh hoặc xóa file gốc.
- Ghi chú phiên bản/hỗ trợ ở footer dùng xám tối trên nền xanh tối. Đổi sang màu sáng cùng hệ footer, kiểm tra tương phản văn bản đạt ít nhất 4.5:1.
- Calendar tháng 9/2026 là hình minh họa nhưng ghi “Sắp tới”, tạo thông tin sai sau tháng 9. Đổi thành “Lịch minh họa · Dương lịch” và “Dịp sum họp”; bỏ hai chevron không thực sự điều hướng.
- Các anchor trước đây có thể nằm dưới header sticky và không đưa focus có ích đến phần nội dung. Thêm target focusable, nhãn section và scroll-margin 96 px; thêm skip link đến main.

## Chỉnh chu giao diện và chuyển động

- Khung gateway viền đồng lệch lớp nhẹ, bóng ảnh tiết chế, cân dòng tiêu đề, thêm thông điệp riêng tư và mũi tên CTA.
- Nhịp khoảng cách các chương thoáng hơn; grid `minmax(0, …)`, minh họa có nhãn rõ ràng, ảnh tư liệu không còn giao diện lồng vào giao diện.
- Header phản hồi underline; nút và mũi tên có phản hồi hover/focus, stack tư liệu chuyển dịch/xoay vài pixel theo hover 320 ms, không có vòng lặp.
- Áp dụng hook shared `useScrollReveal` do root quản lý: block hiện một lần khi cuộn, giữ nội dung hiện bình thường khi JS/observer không hỗ trợ. Không tự thêm controller Home thứ hai.
- `prefers-reduced-motion` không dịch chuyển nút/stack, không chạy scroll reveal. Range so sánh dùng bàn phím, có focus và `aria-valuetext`/hướng dẫn.
- Footer có navigation landmarks, link quyền riêng tư được trình bày có chủ đích và chỉ dẫn focus rõ.

## Kiểm chứng Home

Build tích hợp 1: 7/7 Chromium regressions đạt trong 15.2 s. Scoped ESLint và TypeScript đạt. Test chỉ chụp hero bổ sung: 1/1 đạt trong 6.7 s.

`tests/e2e/desktop-home-upgrade.spec.ts` bao phủ:

1. Không tràn ngang tại 1280/1440/1920, full-page và viewport screenshot.
2. Cổng/đường nối của cả hai minh họa gia phả liền mạch theo hình học.
3. Ảnh cục bộ tải thành công, không dùng screenshot web làm ảnh Home, nhãn minh họa trung thực, tương phản footer và font cục bộ.
4. Skip link, anchor keyboard, focus và khoảng cách header sticky; direct URL fragment.
5. Arrow/Home/End của so sánh ảnh, thông báo giá trị và reduced-motion không làm art dịch chuyển.
6. Hover stack có phản hồi hữu hạn, không thay đổi bounding box của layout và kết thúc animation.
7. Guest đi qua auth guard; tài khoản đã có dòng họ được đưa về workspace.

Đã trực tiếp xem screenshot trước/sau: full1440, family1440, footer1440 và hero1440/1920; các ảnh cuối đã đợi animation hoàn tất. Suite tổng trên build đóng băng cuối cùng: 123 Chromium đạt, 1 case chỉ dành cho mobile bỏ qua (3.7 phút); 278 unit test đạt. Cả 7 regression Home đều đạt. Root bổ sung regression pointer-down/focus/pointer-up: nhóm chứa nút/link chỉ fade tại chỗ, tránh animation hủy khi focus làm mất lần bấm đầu. Chi tiết trong `docs/desktop-public-upgrade-verification-2026-10-12.md`.

Evidence cục bộ:

- Trước: `test-results/desktop-home-before/desktop-home-upgrade-home--82f39-contained-at-desktop-widths-chromium/`.
- Sau: `test-results/desktop-home-final/desktop-home-upgrade-home--82f39-contained-at-desktop-widths-chromium/`.
- Hero viewport: `test-results/desktop-home-hero-review/desktop-home-upgrade-home--82f39-contained-at-desktop-widths-chromium/home-hero-1440.png` và `home-hero-1920.png`.
- So sánh ảnh và hover stack: các folder test tương ứng bên trong `test-results/desktop-home-final/`.

## Giới hạn được giữ trung thực

Ảnh temple nguồn Stitch chỉ 512×279; vẫn giữ làm reference art thay vì tự thay bố cục bằng một ảnh khác. Thư viện/so sánh đã dùng ảnh nghi lễ độ phân giải cao. So sánh là hiệu ứng màu trên cùng một ảnh, không giả lập kết quả AI thật; footer vẫn nêu rõ dữ liệu trên trình duyệt và dịch vụ BE/OAuth/email/AI chưa được nối. Không thêm dữ liệu cá nhân hay thay đổi quyền của Guest/Member/Manager. Không công bố chứng nhận WCAG toàn bộ; ưu tiên desktop, không nhận là đã audit mobile toàn diện.
