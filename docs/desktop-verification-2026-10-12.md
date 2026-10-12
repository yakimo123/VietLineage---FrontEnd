# Rà soát desktop tiếp nối — 12/10/2026

## Phạm vi và nguồn đối chiếu

Giữ React/TypeScript feature-first, logo gốc và font Be Vietnam Pro cục bộ, bảng màu xanh/vàng/kem. Ưu tiên desktop 1280/1440/1920px; không triển khai lại mobile trong đợt này. Kế hoạch `desktop-polish-audit-2026-10-12.md` tổ chức ba nhóm feature và phần dùng chung theo skill `app-builder`; skill accessibility định hướng kiểm tra tên control, mô tả lỗi, bàn phím/focus và giảm chuyển động. Đây là kiểm tra có mục tiêu, không phải chứng nhận WCAG.

Nguồn: 36 HTML Stitch trong `../_stitch_fe_reference_20261002/stitch_vietlineage_conceptual_ui`. 35/36 ảnh màn hình nguồn là tệp lỗi tải, chỉ source 7 có screenshot đầy đủ; source 7 còn phải xem đúng trạng thái hồ sơ của chính tài khoản. Không truy cập lại live Stitch qua cách khác sau giới hạn bảo mật của công cụ. **Không xác nhận giống 100% từng pixel với bản live.**

Chi tiết review theo nhóm:

- [Hồ sơ/gia phả](desktop-members-audit-2026-10-12.md).
- [Sự kiện/di sản](desktop-events-audit-2026-10-12.md).
- [Public/tài khoản/quản trị](desktop-public-admin-audit-2026-10-12.md).

Các ảnh baseline được xem thủ công trong các báo cáo nhóm là ảnh của đợt trước; ảnh kiểm chứng cuối mới thuộc `test-results/desktop-polish-final-verified`. Không coi route mở được hoặc kiểm tra không tràn trang là đủ chứng minh mọi chi tiết thiết kế giống nguồn.

## Những sửa đổi mới đã tích hợp

1. **Dashboard nguồn 2:** khôi phục bố cục Việc cần chú ý hai thẻ trên/một thẻ toàn hàng dưới. Admin có số đề xuất chờ và timeline lấy từ dữ liệu cục bộ hiện có; Member không truy vấn/nhận hai panel quản trị này. Không bịa mức hoàn thiện, số liệu máy chủ hoặc gắn ảnh nghi lễ minh họa với các nhật ký thật. Chữ vàng nhỏ dùng token tương phản, phản hồi focus đổi nền nhẹ và tôn trọng reduced motion.
2. **Quan hệ/hồ sơ:** Back/Forward và chuyển mode giữ đúng người chọn theo URL; reset không tự điền lại khi reload. Chặn duyệt đề xuất cũ ghi đè hồ sơ đã thay đổi. Nút thử lại cây không còn phụ thuộc quyền tạo; nút thêm ở cây rỗng vẫn yêu cầu quyền. Tạo thành viên có lựa chọn riêng tư sẵn có trong domain, với mô tả rõ giới hạn lưu cục bộ/chưa thực thi BE.
3. **Sự kiện:** lưu event và danh sách mời trong một snapshot thay vì hai lần ghi rời. Lỗi bộ nhớ không để lại sự kiện đã lưu nhưng báo thất bại. Giữ phản hồi người còn được mời, bỏ người đã gỡ cùng số người tham dự/quyền xem private cục bộ. Đọc tương thích các khóa cũ, không xóa dữ liệu người dùng. Lỗi agenda lồng được xóa đúng khi chỉnh/xóa hàng và control liên kết mô tả lỗi.
4. **Editor công khai:** giải mã ảnh trước khi nhận, giữ ảnh cũ nếu tệp hỏng/rỗng; chặn lưu khi đang đọc. Hủy/chọn thư viện/đổi lựa chọn không bị kết quả đọc cũ ghi đè. Không tuyên bố xuất bản Internet.
5. **Quản trị/onboarding:** CSV nhật ký trung hòa công thức ẩn sau khoảng trắng; nút đăng xuất ở trang Tham gia trở lại kiểu text vàng theo nguồn, không còn nút native xám.
6. **Điều hướng/focus/chuyển động:** sidebar chỉ thông báo một mục hiện tại khi xem hồ sơ riêng. Hộp hỗ trợ giữ focus ở ranh giới Tab/Shift+Tab, Escape đóng và trả focus về nút mở. Cuộn tới lỗi editor và thao tác cây dùng chung lựa chọn `prefers-reduced-motion`; không ép smooth scroll khi người dùng yêu cầu giảm chuyển động. Có ba unit test cho helper này. Không thay thiết kế bằng bộ UI mới.

## Kiểm chứng trên bản tích hợp

| Kiểm tra                                     | Kết quả                                       |
| -------------------------------------------- | --------------------------------------------- |
| Typecheck + build                            | Đạt, 2186 modules                             |
| ESLint, Prettier toàn dự án, diff whitespace | Đạt                                           |
| Unit                                         | 224 tests / 37 files đạt                      |
| Chromium toàn bộ trên bản cuối               | 65 đạt, 1 bỏ qua / 66 bài, thời gian 2,4 phút |

Không cộng kết quả focused/historical vào tổng tích hợp. Những bài viewport nhỏ có sẵn được giữ để bắt hồi quy, không đồng nghĩa mobile được nghiệm thu.

Lượt focused đầu có 9 đạt/2 lỗi: test thư viện ảnh dùng tên exact không tính cả alt ảnh trong nút; đã sửa locator theo tile thực, chạy riêng đạt. Test Tab phát hiện focus tới ranh giới document trong hộp hỗ trợ; đã thêm xử lý vòng ở đầu/cuối, kiểm tra cả Shift+Tab và trả focus. Lượt kiểm tra focused tiếp theo gồm form sự kiện/shared đạt 7/7. Một lần chạy ban đầu không kết nối được vì preview đã dừng; mở lại localhost rồi chạy, không tính lần lỗi hạ tầng là đạt.

Lượt toàn bộ đầu đạt 64/66, một lỗi và một bỏ qua: bài Manager dùng locator `role=status` chung, nhưng editor nay có cả thông báo lưu và thanh trạng thái chờ đọc ảnh. Đã giới hạn đúng nội dung thông báo; không phải lỗi cấp quyền Manager. Sau khi tích hợp helper giảm chuyển động và build lại, chạy lại toàn bộ đạt **65 bài, 1 bỏ qua, không lỗi**. Bài bỏ qua là bài menu mobile trong project desktop; các kiểm tra viewport nhỏ có sẵn khác vẫn chạy.

Ảnh đã xem thủ công: dashboard 1280/1440px, form sự kiện nguồn 3 ở 1920px, trang tham gia nguồn 28 ở 1920px, editor nguồn 36 ở 1920px. Ảnh dashboard 1440px và editor 1920px được xem lại từ lượt cuối. Các tệp tương ứng:

- `test-results/desktop-polish-final-verified/desktop-shared-polish-desk-91680-ayout-with-real-review-data-chromium/dashboard-polish-1440.png`
- `test-results/desktop-polish-final-verified/deep-ui-audit-36-Stitch-ro-02431-ts-and-top-of-page-evidence-chromium/stitch-36-1920.png`

Bộ kiểm tra route tạo bằng chứng top-of-page cho 36 màn hình, kiểm tra asset, không tràn ngang; bộ shared kiểm tra tên control tại 1440px. Đây không phải rà mắt mọi trạng thái cuộn/modal của cả 36 màn hình. Preview kiểm chứng: `http://127.0.0.1:5176/`.

## Ranh giới còn lại

Không khôi phục chi/nhánh đã bỏ, không đồng nhất Đời với Thế hệ, không cấp quyền gia phả cho Manager và không cho tự duyệt. Các control quan hệ cha/mẹ còn là native select thay vì rich-search dropdown của nguồn; evidence/file-association, lịch sử nhiều hôn nhân và liên kết nhân vật tưởng niệm cần thống nhất domain, không tự bịa.

Google/Facebook thật, email, quyền máy chủ, xử lý đồng thời nhiều người, file upload/cloud, thanh toán, AI và công bố Internet cần Swagger/OpenAPI/cấu hình dịch vụ từ BE. Mã hiện tại không giả dịch vụ đã chạy thành công. Cần export Stitch có ảnh hợp lệ để chốt đối chiếu trực quan từng màn hình cùng viewport; giữ font/nhận diện thống nhất và những khác biệt nghiệp vụ có chủ đích đã nêu.
