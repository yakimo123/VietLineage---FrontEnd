# Đợt 3 — Lịch và dòng thời gian cuộc đời

Ngày kiểm tra: 25/10/2026. Thực hiện theo yêu cầu “Tiếp tục công việc” trên bản `main` sạch, mốc `c363ff6`. Chưa commit/push/deploy. Bố cục hai cột, nhận diện Stitch kem–xanh rừng–vàng và font hiện tại giữ nguyên; không thêm dependency hoặc sửa BE.

## Lịch sự kiện API

- Tách `MonthCalendar.tsx` khỏi trang để quản lý tương tác của lịch. Chuyển tháng dịch nhẹ 18 px theo hướng trước/sau trong 240 ms; hủy animation trước khi xử lý tháng tiếp theo. Không giữ hình ảnh hay bản sao DOM của tháng cũ.
- Lịch dùng sáu tuần, mỗi hàng cao 108 px, để khung không co giãn giữa tháng bốn/năm/sáu tuần hoặc khi dữ liệu về. Đây là thay đổi chiều cao có chủ đích; không khẳng định ảnh đứng yên giống từng pixel với bản trước.
- Mỗi ngày hiện một sự kiện xem nhanh. Ngày có nhiều sự kiện có nút “+n sự kiện”, mở đủ danh sách bên cạnh mà không kéo giãn ô lịch.
- Bấm ngày để lọc danh sách, trạng thái chọn màu vàng và `aria-pressed`; “Xem cả tháng” bỏ chọn. Phím mũi tên/Home/End di chuyển focus trong tháng, Enter/Space chọn. Không tự chọn ngày chỉ vì di chuyển focus.
- Không hiển thị placeholder của tháng/bộ lọc trước dưới tiêu đề mới. Có thông báo đang tải và skeleton, không báo số 0 hoặc rỗng trước khi nhận kết quả. Tải lại cùng truy vấn giữ dữ liệu được phép đọc và không phát lại hiệu ứng đổi tháng.
- Reset theo user/clan/tree; đổi phạm vi xóa lựa chọn, tìm kiếm và chuyển động cũ. Lỗi đọc không giữ lịch/danh sách riêng tư. Focus quay về tiêu đề nhìn thấy nếu phần tử kết quả đang focus bị gỡ, kể cả khi bỏ chọn ngày mà tập ID kết quả không đổi.
- Giữ sự kiện nhiều ngày, quy tắc kết thúc đúng nửa đêm, giờ Việt Nam, trạng thái nháp/đã hủy và phân trang do BE trả về. Sửa định dạng bốn chữ số cho năm lịch sử trong khoảng truy vấn; không đổi ngày nghiệp vụ.

## Timeline hồ sơ API

- Reveal opacity nhẹ, tối đa ba mốc cùng lúc, 300 ms và lệch nhịp 32 ms. Không dịch chuyển từng hàng nên đường trục và mốc luôn thẳng hàng.
- Chỉ giữ khóa mốc đã xem trong phạm vi user/clan/tree/person; không lưu dữ liệu hồ sơ hoặc snapshot. Không chạy lại khi quay về tab/đọc lại cùng mốc. Tối đa quét 400 phần tử; phần còn lại vẫn hiện tĩnh.
- Hủy observer/animation khi rời tab, đổi phạm vi, lỗi, ẩn cửa sổ hoặc bật giảm chuyển động. Tương tác với hàng đang animate dừng hiệu ứng tại hàng đó. Thiếu IntersectionObserver/WAAPI vẫn đọc và thao tác được, không CSS ẩn nội dung.
- Hồ sơ lỗi hiện thông báo và thử lại, thay vì dựng timeline từ dữ liệu cũ/chưa đủ. Không sửa `timelineOf`, model ngày, năm không chắc chắn, âm lịch hoặc quan hệ BE.

## Kiểm chứng

| Phạm vi                                     | Kết quả                                                         |
| ------------------------------------------- | --------------------------------------------------------------- |
| TypeScript / ESLint / Prettier / whitespace | Qua                                                             |
| Vitest toàn repo                            | 1020/1020, 113 tệp                                              |
| Chromium mới, intercepted API               | 16/16: lịch 12 + timeline 4; hai ca capture chỉ chạy khi opt-in |
| Chromium hồi quy cũ                         | 24/24: sự kiện 7, micro-interactions 9, View Transitions 8      |
| Build API và mock                           | Qua, output riêng ngoài repo                                    |
| Capture trước/sau                           | Lịch và timeline, mỗi bản hai kịch bản đều qua                  |

Kiểm thử mới có API chậm/lỗi/403, phản hồi tháng cũ về muộn, nhiều lần bấm, ngày nhiều sự kiện, focus, reduced motion và thiếu browser API. Fixture là dữ liệu giả qua HTTP interception, **không phải nghiệm thu ghi dữ liệu với BE thật**. Lỗi chạy đầu do dev server nằm trong sandbox không tới được từ trình duyệt, và một test giả định `selectOption` tự focus; đã chỉnh môi trường/test, không hạ ACL hoặc thay logic sản phẩm để chiều test.

Đã đăng nhập và đọc hai màn trên BE Docker cổng 18080 bằng tài khoản thử cục bộ đang có; không seed, tạo/sửa/xóa bản ghi hoặc đổi policy. Dòng họ đang chọn không có sự kiện, nên phần lịch có dữ liệu và thao tác ghi cũ được kiểm bằng intercepted contracts. Timeline live thể hiện năm sinh/mất, các con, giỗ âm lịch và hôn phối chưa rõ thời điểm theo dữ liệu BE. Kiểm tra desktop 1440 và chứa nội dung 1024 không tràn ngang toàn trang; chưa nghiệm thu mobile hay đo FPS nhiều thiết bị.

## Bằng chứng và chạy lại

Thư mục cục bộ ngoài repo: `C:/Users/USER/Documents/CAP/VietLineage-Phase3-Motion-2026-10-25/`.

- `calendar-before.webm`, `calendar-after.webm`, `calendar-selected-day.png`.
- `timeline-before.webm`, `timeline-after.webm`; ảnh trong `capture-timeline-{before,after}/`.
- `live-calendar-1440.jpg`, `live-timeline-1440.jpg`, `live-timeline-1024.jpg`: đọc BE thật với dữ liệu giả lập hiện có.
- `e2e-final/`, `e2e-regression/`, `before-api/`, `after-api/`, `after-mock/`.

Chạy hai file `backend-calendar-motion.spec.ts` và `backend-timeline-motion.spec.ts` với `PLAYWRIGHT_AUTH_API_AUDIT=true`, API FE đang chạy và `--project=chromium`. Đặt `PHASE3_CAPTURE=true` rồi chọn tên ca `demo calendar` hoặc `capture life timeline` để quay cùng kịch bản trên build trước/sau. Không đặt capture mặc định trong CI. CI đã bổ sung hai file mới, chưa có kết quả CI remote cho thay đổi chưa push.

Còn đợt 4: rà UI chung, sidebar ở 1024, hộp thoại/focus và các trường hợp cây gia phả lớn/phức tạp. Không coi đợt này là hoàn tất toàn bộ dự án hoặc toàn bộ hợp đồng BE.
