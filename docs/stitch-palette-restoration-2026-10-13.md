# Khôi phục hình gia đình và bảng màu Stitch

Ngày nghiệm thu: 13/10/2026. Phạm vi: yêu cầu giữ hình gia đình trước đó ở Home và khôi phục các điểm nhấn vàng bị thiếu; ưu tiên desktop, giữ các sửa lỗi nghiệp vụ và tương tác đã có.

Skill `app-builder` được dùng để lập kế hoạch, chia phạm vi rà soát và tích hợp theo module. Các quyết định màu dựa trên thành phần trong bản Stitch xuất cục bộ, không thay toàn bộ nút xanh bằng nút vàng.

## Nguồn đối chiếu

Thư mục: `C:/Users/USER/Documents/CAP/_stitch_fe_reference_20261002/stitch_vietlineage_conceptual_ui`.

- `trang_ch_vietlineage_phong_c_ch_b_o_t_ng_s/code.html`: CTA vàng dưới phần so sánh ảnh và ở phần kết; các hành động chính phía đầu trang vẫn xanh.
- `trang_d_ng_h_c_ng_khai_d_ng_h_nguy_n_nh_vietlineage_1/code.html`: dải đỏ sơn son, header kem, tiêu đề/viền vàng và CTA lịch sử vàng với chữ tối.
- Các màn dashboard, gia phả và sự kiện: vạch vàng ở menu đang chọn, thẻ gia phả đang chọn xanh/viền vàng, số liệu chờ phản hồi màu vàng đậm và xác nhận màu xanh.
- `heritage_root/DESIGN.md` và `vietlineage/DESIGN.md`: có khác biệt ở một số token bề mặt; giữ hệ xanh rừng/kem ấm chung và đối chiếu vai trò màu từ từng thành phần HTML.

Không có phép so sánh pixel với dự án Stitch live trong lượt này. Phần lớn PNG của export tham chiếu không dùng được; HTML và các ảnh đính kèm là bằng chứng đối chiếu. Không tuyên bố mọi màn giống Stitch từng pixel.

## Những gì đã sửa

- Home dùng lại `public/assets/stitch-family-memory.jpg` cho cả hai lớp so sánh. Cắt khung bằng CSS để không hiển thị phần browser/header nằm trong ảnh nguồn; hai lớp có cùng vị trí và tỷ lệ. Ảnh nghi lễ vẫn dùng đúng khu vực thư viện di sản.
- Khôi phục CTA vàng “Khám phá phục hồi ảnh”, viền và thanh kéo vàng, các điểm nhấn vàng ở lịch, các bước hướng dẫn và phần kết Home. Khách chưa đăng nhập vẫn đi qua luồng đăng nhập có `returnTo`.
- Bổ sung token vàng trang trí `#C6922E`, vàng sáng `#F4D58D`, nền/viền vàng dịu và đỏ sơn son `#741417`. Giữ xanh rừng `#012D1D`, nền kem `#F5F0E6`, bề mặt `#FBF8F1`; chữ vàng nhỏ dùng `#885B25` để dễ đọc hơn trên nền sáng.
- Trang dòng họ công khai khôi phục dải đỏ, header kem, tiêu đề/CTA vàng và chữ tối trên nền vàng. Cấu hình màu riêng đã lưu không bị reset; chỉ cập nhật màu mặc định của preset truyền thống.
- Menu workspace có vạch vàng bên trái mục đang chọn. Dashboard, hồ sơ thành viên, quản trị và thông báo khôi phục các điểm nhấn vàng có chủ đích.
- Thẻ gia phả đang chọn có nền xanh, viền vàng và chữ trắng; mốc thế hệ có viền vàng. Không đổi kích thước thẻ, port, tọa độ đường nối hay chuyển động canvas.
- Số liệu sự kiện phân biệt xác nhận xanh, chờ phản hồi/tổng vàng đậm, không tham dự trung tính. Nút chính của đăng nhập và thư viện vẫn xanh theo nguồn Stitch.
- Khi kiểm tra liên kết trực tiếp `/#photo-restoration`, phát hiện vị trí cuộn sai ở lần mở đầu do trang lazy-load/font chưa sẵn sàng. Đã sửa để cuộn đến đúng phần sau khi font sẵn sàng, có cleanup; ca cold-load mới đã qua trên production.

Ảnh gia đình nguồn chỉ có kích thước **512 × 279**, phần chân dung nằm bên trong khung nhỏ hơn. Lượt này giữ đúng ảnh cũ, không tạo ảnh mới hay nâng độ phân giải; ảnh phóng lớn vẫn có giới hạn độ nét. Phần so sánh ghi rõ đây là hiệu ứng màu trên cùng một ảnh minh họa, không phải kết quả AI thật.

## Kiểm chứng mới nhất

- Unit: **284 đạt, 45 file**.
- Build production có typecheck: đạt. ESLint, Prettier và `git diff --check`: đạt; chỉ có cảnh báo chuyển LF/CRLF của Git trên Windows.
- **Chromium production: 156 đạt, 1 bỏ qua, 0 lỗi, 4,0 phút**, không retry. Ca bỏ qua dành riêng menu mobile khi chạy project desktop. `test-results/stitch-palette-production-2026-10-13/.last-run.json` ghi `status: passed`, `failedTests: []`.
- Bộ tích hợp bao gồm smoke 36 đường dẫn, kiểm tra asset/overflow, tương phản các cặp token, quyền truy cập, luồng đăng nhập/đề xuất, lưu/lỗi/retry, keyboard/reduced-motion, cây gia phả và sự kiện/thư viện. Smoke không đồng nghĩa mọi nhánh nghiệp vụ hoặc mọi trình duyệt đã được nghiệm thu.
- Thêm 5 ca ở `tests/e2e/stitch-palette-restoration.spec.ts` và 3 ca ở `tests/e2e/palette-events-genealogy.spec.ts`; cập nhật kỳ vọng ảnh Home theo yêu cầu khôi phục. Các ca này đều nằm trong lượt production trọn bộ ở trên.
- Lịch sử chẩn đoán: lượt focused đầu có 10 đạt và 2 lỗi; một lỗi cold fragment thật đã sửa, một lỗi do selector menu khớp cả drawer ẩn đã giới hạn vào sidebar desktop. Lượt chạy lại 5 ca khôi phục palette đạt hết; không xóa ca hay dùng lượt lỗi làm nghiệm thu.

Lệnh tái kiểm tra, sau khi mở production preview tại cổng 5176:

```powershell
npm.cmd run lint
npm.cmd run format:check
npm.cmd run test -- --pool=threads --maxWorkers=1
npm.cmd run build
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5176'
npx.cmd playwright test --project=chromium --workers=2 --output=test-results/stitch-palette-production-2026-10-13
```

## Ảnh bằng chứng

Trong `test-results/stitch-palette-production-2026-10-13/` (ignored, không commit):

- `stitch-palette-restoration-3d02e-ing-framing-and-gold-action-chromium/family-comparison-1440.png` và `family-comparison-1920.png`.
- `stitch-palette-restoration-3b887-without-white-on-light-gold-chromium/clan-palette-1440.png` và `clan-palette-1920.png`.
- `stitch-palette-restoration-32ed9-orest-green-primary-actions-chromium/`: dashboard, hồ sơ thành viên, quản trị, thông báo ở 1440.
- Các ca `palette-events-genealogy` và `desktop-tree-geometry`: màu thẻ gia phả, sự kiện và đường nối ở các độ rộng desktop.

Root đã trực tiếp xem ảnh Home so sánh 1920, trang dòng họ 1920, cây gia phả 1440 trên production; cũng xem dashboard, hồ sơ và thông báo 1440 ở lượt focused. Nhóm sự kiện/gia phả đã xem ảnh module riêng. Không coi kiểm tra computed CSS là thay thế cho xem bố cục thật.

## Ranh giới giữ nguyên

- Backend API, OAuth Google/Facebook thật, email, thanh toán và AI chưa có tích hợp để nghiệm thu end-to-end; FE không giả báo thành công các dịch vụ đó.
- Không bổ sung chi/nhánh hoặc suy diễn quan hệ từ tuổi/hôn phối. Đời đã lưu và Thế hệ tương đối vẫn độc lập. Quyền manager và quy tắc người duyệt độc lập vẫn giữ nguyên.
- Không xóa dữ liệu/cấu hình đã lưu; không commit, push hay deploy trong lượt này.

Bản xem thử: `http://127.0.0.1:5176/#photo-restoration`.
