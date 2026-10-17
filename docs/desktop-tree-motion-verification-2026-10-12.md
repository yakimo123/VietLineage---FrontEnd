# VietLineage — sửa đường nối và nâng cấp desktop, 12/10/2026

## Phạm vi và cách kiểm tra

Đợt này ưu tiên lỗi đường nối cây gia phả người dùng báo, sau đó các trạng thái nội dung dài, ảnh, dialog và chuyển cảnh desktop. Giữ cấu trúc React/TypeScript feature-first, thương hiệu xanh/kem/vàng và font Be Vietnam Pro local. Không thay stack hoặc thêm thư viện animation.

Đối chiếu HTML Stitch đã xuất cục bộ, tái hiện lỗi bằng Chromium localhost, xem ảnh trước/sau và kiểm tra tọa độ đường nối thay vì chỉ kiểm tra trang không tràn ngang. Không truy cập lại live Stitch: phần lớn screenshot nguồn là file failed-fetch, vì vậy không xác nhận giống 100% pixel. Chưa nghiệm thu mobile.

Skill app-builder định hướng chia phạm vi và kiểm chứng trước/sau; accessibility audit định hướng keyboard, focus, tên điều khiển, lỗi form và reduced-motion. Đây không phải chứng nhận WCAG hay kiểm thử đầy đủ trên mọi công nghệ hỗ trợ.

## Thay đổi chính

### Cây gia phả nội bộ

- Bỏ đường nối pseudo-element cố định. SVG đo vị trí/kích thước thẻ thật, cập nhật khi resize, font hoàn tất, nội dung thay đổi hoặc zoom.
- Nhánh con đi vào tâm cạnh trên **thẻ người con**, không phải giữa thẻ của người con và phối ngẫu. Quan hệ một cha/mẹ lấy cổng dưới của chính người đã ghi nhận; chỉ dùng cổng hôn phối khi cả hai người là cha/mẹ được ghi nhận. Không tự xem phối ngẫu là cha/mẹ.
- Giữ đường hôn phối đôi màu vàng tách với huyết thống; làm nổi nhánh liên quan thành viên đang chọn. Thẻ không dịch chuyển khi hover/animation nên không tách đường nối.
- Đồng bộ chiều cao từng hàng để tên nhiều dòng không phá vị trí nhánh. Canvas có nền chấm nhẹ, kéo nền và di chuyển bằng phím mũi tên; không chiếm thao tác bấm thẻ.
- “Vừa màn hình” tính theo kích thước cây thật và khoảng đệm canvas, không lấy min-width của wrapper; bấm lại không làm cây nhỏ dần. Bỏ chọn thành viên và Back/Forward giữ đúng trạng thái URL.
- Với liên kết không thể đặt trong cây phân tầng (ví dụ dữ liệu nhập có chu kỳ), hiện thông báo đối chiếu hồ sơ/Tìm quan hệ, không vẽ đường xuyên thẻ gây hiểu sai. Chưa tuyên bố hỗ trợ mọi đồ thị phả hệ tùy ý.

### Trích lục công khai và nội dung

- Sửa đường hôn phối, cổng cha/con và thanh nối anh/chị/em trong trích lục công khai. An nằm dưới Hùng đúng fixture đã chọn; không suy quan hệ từ hàng hiển thị. Chỉ dùng projection công khai, không lộ DTO riêng tư.
- Tên dòng họ, khẩu hiệu, quê quán tối đa hợp lệ không bị cắt trong preview/trang công khai. Nút/chữ tiêu đề chung có thể ngắt từ dài đúng vùng chứa.
- Hồ sơ, sự kiện và di sản không còn nở ngang do chuỗi dài hợp lệ; giữ xuống dòng nội dung, không che lỗi bằng overflow-x:hidden toàn trang. Ảnh đại diện đã lưu hiện trong list/grid, có fallback nếu ảnh lỗi.
- Sửa vòng Tab, đóng native dialog và trả focus cho ảnh sự kiện/tư liệu/câu chuyện công khai; gắn lỗi nhập liệu với đúng trường, focus vào trường cần sửa.

### Motion và shared UI

- Nội dung workspace xuất hiện bằng opacity trong 180ms; dialog vào bằng opacity/translateY 6px trong 180ms. Một lần mỗi lần mở, không lặp trang trí, không transform cây/thẻ gia phả.
- Chế độ giảm chuyển động bỏ entrance animation và hover zoom/dịch chuyển ở các mục đã kiểm tra; vẫn giữ phản hồi màu/focus và khả năng thao tác.
- Suspense bên trong workspace giữ sidebar/breadcrumb khi tải feature chunk mới. Skeleton tĩnh được ẩn khỏi accessibility tree; một thông báo trạng thái đọc được vẫn hiện rõ.
- Thêm utility sr-only còn thiếu, để mô tả hỗ trợ đọc màn hình không hiện thành chữ trong thẻ hoặc trang OAuth. Giữ màu mục menu đang chọn khi hover; nút vô hiệu không nhận hover feedback như nút dùng được. Thêm viền lỗi cho trường có aria-invalid.

## Kiểm chứng

- Build cuối: TypeScript + Vite đạt, 2.194 modules; chạy lại typecheck và lint sau thay đổi test cuối đều đạt.
- Unit: **264 tests / 43 files đạt**.
- Chromium tích hợp trên bản build cuối tại localhost: **101 đạt, 1 bỏ qua có chủ đích, 0 lỗi** trong 3,2 phút. Trường hợp bỏ qua là menu mobile riêng của project mobile; không tính lượt này là nghiệm thu/tối ưu mobile.
- Thêm 19 browser regressions: geometry cây (5), paint đường nối (1), feature display (5), public/auth display (5), shared motion/loading (3). Toàn bộ nằm trong lượt tích hợp cuối, không chỉ dựa vào chạy scoped.
- Format toàn project và `git diff --check` đạt. Cảnh báo chuyển đổi CRLF của Git không phải lỗi whitespace.
- Đã xem ảnh desktop mới trước/sau; geometry kiểm tra tại 1280/1440/1920px, zoom 10–150%, fit lặp lại, 18 hồ sơ stress với tên dài/cây không đều/một cha hoặc mẹ/nhánh rời, thay đổi kích thước nội dung và tương tác pan/chọn. Kiểm tra paint riêng xác nhận đường không chọn vẫn hiện liền ở 100% và fit, không chỉ đúng tọa độ.

Artifact Chromium tích hợp: `test-results/desktop-tree-motion-final`. Ảnh geometry cuối: `test-results/desktop-tree-geometry-final`; ảnh paint độc lập: `test-results/desktop-tree-paint-review`. Các thư mục này là artifact local, không được công bố bên ngoài.

Các lỗi ở lượt kiểm thử trung gian đã được phân biệt với lỗi sản phẩm: runner unit trong sandbox không tạo được SSR temporary directory (lượt chạy được cấp quyền sau đó đạt); test ảnh cần guard `HTMLImageElement`; hai assert shared motion cần chờ đúng nội dung tải xong và dùng đúng heading. Kết quả ở trên là lượt cuối sau sửa, không cộng dồn lượt lỗi/thử nghiệm trước.

## Nghiệp vụ và giới hạn

Không khôi phục chi/nhánh vào domain. Đời lấy từ record, Thế hệ là vị trí huyết thống tương đối; không suy bằng tuổi/hôn phối. Không đổi quyền Manager thành quyền duyệt gia phả, không cho Member tự ghi trực tiếp thay đổi hồ sơ cần đề xuất, không mở dữ liệu nội bộ cho Guest.

FE vẫn dùng dữ liệu/tài khoản hư cấu local để kiểm thử; Google/Facebook, email, thanh toán, AI và quyền trên máy chủ cần API/cấu hình thật từ BE. Không commit, push, deploy hoặc công bố dữ liệu bên ngoài.

Báo cáo thành phần: `desktop-feature-display-2026-10-12.md`, `desktop-public-display-2026-10-12.md`; các kết quả đợt trước giữ riêng tại `desktop-state-verification-2026-10-12.md`.
