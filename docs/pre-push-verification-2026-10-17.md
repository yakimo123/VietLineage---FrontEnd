# Rà soát FE trước push — 17/10/2026

## Phạm vi

Rà soát và sửa lỗi FE trong working tree hiện có, ưu tiên desktop và giữ nhận diện Stitch kem–xanh đậm–vàng, font Be Vietnam Pro và logo cục bộ. Giữ dữ liệu người dùng và chính sách nghiệp vụ đã thống nhất. Sau đợt rà soát, ngày 17/10/2026 Duy cho phép đưa bản code mới lên nhánh riêng `dbao3175/feat/frontend-team-review` để team xem trước. Đây không phải nghiệm thu production hoặc xác nhận đối chiếu live Stitch từng pixel.

## Lỗi đã xử lý

- **Đóng góp dòng họ:** bảo vệ số tiền, chiến dịch, cách ghi nhận, quyền riêng tư, lời nhắn, mã tham chiếu, xác nhận và lý do xử lý chưa lưu. Escape, nút đóng và Back có xác nhận phù hợp; biểu mẫu chưa sửa không cảnh báo thừa. Chỉ bỏ chặn sau khi lưu thành công; lỗi lưu giữ nội dung để thử lại. Kiểm tra cả focus khi mở hộp xác nhận lồng nhau.
- **Gói dịch vụ:** chi tiết đơn lấy trạng thái mới theo ID thay vì giữ snapshot cũ; thay đổi ở tab khác cập nhật cửa sổ đang mở. Xung đột kích hoạt tải lại; không khôi phục cache của tài khoản cũ. Số tiền lịch sử lấy từ đơn đã lưu, không tính lại bằng bảng giá hiện tại.
- **Hết hạn gói:** badge và CTA dùng chung đồng hồ đến đúng hạn, cập nhật khi quay lại tab và dọn timer cũ. Không áp chính sách hạn mức mẫu vào các module khác.
- **Yêu cầu/phản ánh:** số liệu chưa tải đủ hiện “—”, không giả thành số 0. Có trạng thái tải, thông báo và thử lại các nguồn bị lỗi, bao gồm nguồn hồ sơ cần cho nút gửi phản ánh. Tách rõ phản ánh và đề xuất có cấu trúc; tiếp nhận phản ánh không tự sửa gia phả.
- **Bảo toàn bản lưu thành viên:** đọc và kiểm tra snapshot chuẩn trước; chỉ đọc legacy khi snapshot chuẩn thật sự không tồn tại. JSON hỏng/rỗng/null, sai schema hoặc quyền đọc bị chặn không bị biến thành dữ liệu trống và ghi đè. Bản thêm thành viên dùng cùng nguyên tắc; legacy hỏng không cản bản chuẩn hợp lệ.
- **Quản trị nền tảng:** phân biệt chưa có bản lưu với bản lưu hỏng hoặc không đọc được. Không tự thay dữ liệu vận hành bằng fixture khi đọc lỗi. Từ chối ID không gian rỗng hoặc trùng, tránh đổi nhiều bản ghi bằng một thao tác mơ hồ.
- **Trang dòng họ công khai:** tách màu chữ theo nền trang và thẻ sáng, giữ màu fill đã cấu hình và palette mặc định. Không để primary quá nhạt làm tiêu đề mất tương phản; hero và các vùng màu thương hiệu được xử lý riêng.
- **Tài liệu:** sửa mô tả quyền trong README để Platform Administrator không bị mô tả như Clan Administrator.

## Kiểm chứng

- TypeScript, ESLint, production build và kiểm tra định dạng toàn repo: đạt sau các sửa đổi mã cuối.
- Unit: **470 đạt / 65 file**, chạy serial với TEMP trong workspace để tránh lỗi cache tạm của sandbox Windows.
- API-session: **3/3 đạt** trên Vite API-mode riêng với mọi phản hồi xác thực được giả lập. Không phải xác nhận đã tích hợp BE thật.
- Toàn bộ Chromium production: **309 đạt + 4 bỏ qua / 313 bài được chọn**, hai worker, không retry, 7,1 phút, mã thoát 0. Ba bài API-session chỉ chạy ở cấu hình API-mode riêng và đã đạt 3/3; một bài menu mobile chỉ dành cho project thiết bị mobile. Không gộp các lượt chạy lại thành một tổng mới.
- Đầu ra Chromium: `test-results/pre-push-full-desktop-2026-10-17`; API-session: `test-results/pre-push-api-session-final-2026-10-17`. Bản ghi `.last-run.json` của bộ Chromium xác nhận `passed`, không có bài lỗi. Các ảnh, trace và báo cáo được giữ cục bộ và không đưa lên Git.
- Đã xem ảnh lỗi tải số liệu yêu cầu ở 1440px, hero trang dòng họ ở 1920px và toàn trang với nền xanh đậm/tông tùy chỉnh: các vùng giữ bố cục và điểm nhấn vàng; số liệu chưa tải đủ hiện dấu gạch và có nút thử lại. Các kiểm tra tương phản chữ/nền và CTA thường/hover được đo riêng bởi bài palette, không chỉ dựa vào nhìn ảnh.
- Các lượt chạy phát triển được giữ để đối chiếu: một locator nhãn textarea trong test donation được đổi sang textbox theo accessible name sau khi ảnh/DOM xác nhận nội dung vẫn còn; lần API-mode đầu thiếu base URL `/api` được sửa ở cấu hình máy chủ kiểm thử, không phải bằng cách bỏ qua kiểm tra sản phẩm.

## Kiểm tra Git và dependency

- `npm audit --omit=dev --audit-level=high` và `npm audit --audit-level=high`: đều báo **0 lỗ hổng đã biết** tại thời điểm chạy. Không nâng cấp hoặc cài thêm dependency trong đợt này; kết quả không thay thế kiểm toán bảo mật.
- Quét heuristic các mẫu khóa/token phổ biến trong source/tài liệu không nhận diện credential thật. Một đường dẫn ảnh kiểm thử lịch sử khớp nhầm mẫu `sk-` đã được đối chiếu; không in hoặc đưa giá trị bí mật vào báo cáo.
- Không có tệp ứng viên Git lớn hơn 10 MiB; không có tệp đã tracked khớp danh sách ignore tại thời điểm kiểm tra.
- Giữ nguyên `dist/`, `node_modules/`, kết quả kiểm thử và tài liệu chuyển tài khoản trên máy, nhưng các thư mục/tệp này đã có quy tắc ignore phù hợp. Không xóa bằng chứng kiểm thử của Duy.
- Bản review bao gồm đủ source, test, tài liệu và cấu hình từ các đợt làm trước, kể cả tệp mới; không dùng riêng `git commit -am` vì lệnh đó bỏ sót tệp chưa theo dõi. Bản demo `Demo-OldGit` và snapshot WIP được giữ trong thư mục riêng, không thuộc phạm vi commit này. Chỉ nhánh review được đưa lên theo ủy quyền của Duy; `main` không được thay đổi trong thao tác này.

## Giới hạn phải giữ rõ khi bàn giao

- FE vẫn dùng dữ liệu hư cấu/cục bộ. OAuth, email, phân quyền máy chủ, đồng bộ đa thiết bị, thanh toán, donation và phục hồi AI thật chưa được nghiệm thu.
- Hồ sơ gia phả mở rộng chưa hợp nhất vào cây và tra cứu cũ; quyền nhiều dòng họ/cây và mapping Contributor còn cần hoàn thiện, không chỉ là việc nối endpoint.
- Giá/quota/expiry/donation hiện là phương án minh họa; không được trình bày như chính sách đã được hội đồng chốt. Không mặc định giới hạn 10 tầng hay yêu cầu làm thêm mobile app.
- Các ràng buộc và phần FE còn lại được ghi ở [biên bản FE-first](fe-first-verification-2026-10-17.md) và [project context](PROJECT_CONTEXT.md). GitHub Actions cần được xem sau khi push; các kiểm tra cục bộ không chứng minh CI đã chạy.

Skill kiểm tra trước push và review code định hướng việc bảo toàn bản lưu, bổ sung regression và kiểm tra tệp Git/dependency. Nhận diện Stitch và yêu cầu FE-first của dự án được giữ nguyên, không áp một thiết kế mới không liên quan.
