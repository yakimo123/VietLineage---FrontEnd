# Đợt 4 — Rà UI desktop, cây gia phả và hộp thoại

Ngày chốt: 26/10/2026, tiếp nối Codex ngày 25/10 và các thay đổi Claude c26/c28/c29 đã có trên máy. Giữ nguyên source đang sửa trên `main` từ mốc `c363ff6`, gồm đợt 3; không áp gói c25 cũ, reset, commit, push hoặc deploy.

## Những phần đã hoàn thiện

- **Cây gia phả:** zoom mới thay animation cũ, bật giảm chuyển động dừng hiệu ứng đang chạy; đường nối chỉ hiện lại khi thẻ đã tới vị trí. Giữ kết quả bố trí, quan hệ và ngày BE. Vừa màn hình/đưa về người chọn đưa cây vào tầm nhìn trên màn máy chiếu thấp, giữ nút zoom trong vùng nhìn.
- **Thanh bên:** hủy hiệu ứng trượt khi đổi trang tiếp, resize, unmount hoặc bật giảm chuyển động. Lưới giới hạn một cột và nhãn phụ xuống dòng không đẩy mục ra ngoài thanh cuộn Windows. Kiểm 1024/1366/1440/1920 px, chữ dài và bàn phím.
- **Hộp thoại:** giữ cơ chế đóng sẵn có; khi nút bị khóa để gửi yêu cầu, focus ở lại dialog. Kiểm Tab/Shift+Tab, Escape/backdrop, trả focus, nội dung dài và hủy bản nháp. Listbox tìm người/địa điểm không trở thành điểm dừng Tab rồi biến mất.
- **Ảnh sự kiện:** bấm khoảng đệm trong viewer không đóng nhầm; bấm ngoài khung mới đóng. Cache giữ Blob, từng thumbnail tự tạo/thu hồi object URL để quay lại sự kiện không dùng URL đã bị thu hồi.
- **Bổ sung ngày 26/10:** ảnh đang mở gắn với user/clan/event/asset. Gallery tải lại bị từ chối hoặc asset đã bị gỡ thì bỏ ảnh khỏi DOM và đóng viewer; focus về tiêu đề hình ảnh nếu nút mở đã mất. Lần đọc thành công sau đó không tự mở ảnh cũ. Hai ca được tái hiện bằng reconnect trình duyệt, không can thiệp query cache hoặc BE.
- **Trang công khai:** bài viết lỗi tạm thời có thử lại; 403/404 vẫn báo không khả dụng. Câu giới thiệu RSVP/upload/quyền xem phù hợp chức năng hiện có. Trang điều khoản/chính sách mở riêng có stylesheet riêng, phân biệt API/mẫu; đây là kiểm tra UI, không phải nghiệm thu pháp lý.
- **Phản hồi công bố:** công bố sự kiện thành công hiện đúng thông báo công bố, bỏ dấu `saved` của bước lưu nháp trước.

Giữ màu kem–xanh rừng–vàng, Be Vietnam Pro, ảnh gia đình gốc và điều hướng. Không sửa BE, mở policy, seed hay ghi dữ liệu nhóm.

## Cây phức tạp: bằng chứng mới

`backend-tree-complex-phase4.spec.ts` có bốn ca hoạt động:

- Ba ca tại 1366/1440/1920 px kiểm hai hôn phối, hôn phối đã kết thúc, đúng cha/mẹ của từng con, nét đứt con nuôi, thẻ tham chiếu và tên dài. Đường xuống SVG tới đúng tâm cạnh trên thẻ con, sai số tối đa 1,5 px; thẻ không chồng nhau. Thẻ tham chiếu dẫn về thẻ đầy đủ, tên dài đọc đủ trong bảng thông tin.
- Một ca cây 230 hồ sơ, chuyển phạm vi còn 229: không chạy animation theo từng thẻ/đường nối; vẫn tìm người, kéo bằng bàn phím và thao tác được, không tràn ngang trang.

Đồ thị giả qua HTTP interception, không phải dữ liệu người thật hoặc bằng chứng ACL production. Zoom nhỏ nhất hiện là 15%; cây rất rộng có thể cần kéo/tìm kiếm. Không khẳng định mọi cây đều vừa khung, chữ luôn đọc được khi thu nhỏ tối đa hoặc đạt FPS cố định trên mọi máy. Chưa nghiệm thu điện thoại.

## Kiểm chứng trên máy Duy

Đã chạy `npm ci` theo lockfile hiện có: Zod 4.6.7, Vite 8.3.4; không thay lựa chọn phiên bản của Claude.

| Phạm vi                                        | Kết quả                                                 |
| ---------------------------------------------- | ------------------------------------------------------- |
| TypeScript, ESLint, Prettier và whitespace     | Qua                                                     |
| Vitest toàn repo                               | 1025/1025, 114 tệp                                      |
| Hồi quy Chromium trên build API                | 75/75; ba ca capture opt-in bỏ qua                      |
| Modal + cây phức tạp + sự kiện trên build cuối | 19/19; một ca capture opt-in bỏ qua                     |
| Tổng ca Chromium khác nhau trong hai lượt      | 87/87; bảy ca sự kiện được chạy lại, không tính hai lần |
| Build API và mock cuối                         | Qua, output tách bên ngoài repo                         |
| Quay cây trước/sau                             | Mỗi bản một kịch bản qua, cùng dữ liệu thử              |

Lượt 75 ca có hai journey mở các màn Stitch theo quyền owner/member cùng các hồi quy ghi/409, khả dụng, cây, lịch, timeline, nội dung và thông báo. Tám ca modal kiểm ảnh, mất quyền/gỡ ảnh, pending, bản nháp và tám dialog chính. Không dùng số ca intercepted để tuyên bố toàn bộ endpoint đã nghiệm thu live.

Rà trực tiếp bản build với BE Docker 18080: đăng nhập tài khoản thử có sẵn, cây 27 hồ sơ, zoom/vừa màn hình và sidebar Windows tại 1366×768/1024×900. Sidebar đo `clientWidth=264`, `scrollWidth=264`; không tràn ngang trang. Không tạo/sửa/xóa bản ghi hoặc đổi cấu hình BE. Kết quả cloud của Claude giữ nguồn riêng, không tính thành kiểm thử local mới.

## Xem thử và bàn giao

- Preview: `http://127.0.0.1:4173/`, build API, proxy BE 18080. Phiên vẫn giữ trong RAM; tải lại cần đăng nhập lại theo hợp đồng hiện tại.
- Bằng chứng: `C:/Users/USER/Documents/CAP/VietLineage-Phase4-Audit-2026-10-26/`.
- `tree-before.webm`, `tree-after.webm`, `complex-tree.png`: UI thật với API giả kiểm thử. `live-tree-1366.jpg`, `live-sidebar-1024.jpg`: đọc BE đang có.
- `e2e-integration/`, `e2e-final/`, `gallery-revocation-{before,after}/`, `dialog-final/`, `tree-complex-final/` và các thư mục capture lưu chi tiết. Các lượt đỏ trước sửa được giữ làm bằng chứng, không phải kết quả cuối.
- `after-api/`, `after-mock/`: hai build; baseline trước đợt 4 giữ ở thư mục bằng chứng ngày 25/10.
- CI đã thêm cây phức tạp vào desktop audit; chưa có kết quả remote cho thay đổi chưa push.

Đợt 4 chốt trong phạm vi trên. Các quyết định BE/provider, phiên bền vững, hosting production và mobile tiếp tục theo tài liệu dự án; không tự mở tính năng đang khóa để demo.
