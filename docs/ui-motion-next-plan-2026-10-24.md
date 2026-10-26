# Kế hoạch nâng cấp UI và chuyển động VietLineage

Ngày lập: 24/10/2026. Trạng thái: Duy đã duyệt; hoàn thành đợt mẫu ở danh sách thành viên, đợt 2 và đợt 3 ngày 25/10; chốt đợt 4 ngày 26/10 trong phạm vi đã kiểm. Chi tiết tại [biên bản đợt mẫu](member-list-motion-audit-2026-10-24.md), [kiểm tra đợt 2](phase2-motion-audit-2026-10-25.md), [kiểm tra lịch/timeline đợt 3](phase3-motion-audit-2026-10-25.md) và [kiểm tra UI desktop đợt 4](phase4-ui-audit-2026-10-26.md). Các thay đổi Codex/Claude ngày 25/10 được giữ nguyên và kiểm lại trên máy; không coi đây là nghiệm thu mobile hoặc mọi endpoint production.

## Mục tiêu và phạm vi

Làm giao diện có chiều sâu, phản hồi rõ ràng và chuyển trạng thái mượt trong quá trình sử dụng thật. Giữ bố cục Stitch, màu kem–xanh rừng–vàng, logo, ảnh gia đình, Be Vietnam Pro, điều hướng và luồng nghiệp vụ. Ưu tiên desktop. API vẫn là nguồn dữ liệu mặc định; không thêm quyền, hành vi BE hoặc kết quả dịch vụ giả để minh họa hiệu ứng.

Kế hoạch dựa trên source và AI_HANDOFF.md hiện tại. Chưa mở toàn bộ màn hình để chứng nhận lỗi UI cụ thể, chưa chạy lại kiểm thử trong lượt lập kế hoạch này. Những thay đổi về khoảng cách, độ tương phản hay vị trí lỗi phải có ảnh trước/sau làm căn cứ.

## Những phần đã có

- Chuyển trang và chuyển ảnh/tiêu đề giữa danh sách và màn chi tiết bằng View Transitions; có tải trước theo ý định.
- Cây gia phả đã có chuyển động bố trí, làm nổi cha mẹ/vợ chồng/con, đường quan hệ vẽ theo bước và căn giữa người tìm thấy. Nhãn xưng hô lấy từ BE.
- Skeleton chuyển sang nội dung, trạng thái tải/lỗi/rỗng/quyền truy cập, dấu xác nhận đã lưu.
- Hộp thoại đã có hiệu ứng mở và đóng khoảng 180 ms.
- Tab và bộ lọc có nền trượt; nút có phản hồi nhấn; checkbox vẽ dấu tích; công tắc có quán tính; một số thẻ có ánh vàng nhẹ theo con trỏ.

Giữ và kiểm tra các phần này. Không triển khai lại như tính năng mới hoặc chồng thêm một bộ hiệu ứng khác.

## Đợt 0 — Chốt bản trước khi nâng cấp

1. Kiểm tra trạng thái code và bàn giao mới nhất để tránh sửa đè phần Claude hoặc thành viên khác đang làm.
2. Chạy các kiểm tra nền thích hợp; phân biệt lỗi có sẵn với lỗi phát sinh. Đặc biệt chú ý các bài đo thời gian animation mà bàn giao đã ghi nhận chập chờn.
3. Mở các màn API đang hoạt động bằng dữ liệu thử được phép; chụp các kích thước desktop 1366, 1440 và 1920 px. Kiểm tra khả năng chứa nội dung ở 1024 px; việc này chưa phải nghiệm thu mobile.
4. Ghi lại bố cục khi đứng yên: thanh bên, tiêu đề, nút chính, bảng, cây và hộp thoại. Dùng làm mốc so sánh.

## Đợt 1 — Thử chuyển động danh sách trên trang thành viên

Đây là phần mới ưu tiên cao nhất, tương ứng phần danh sách còn lại trong bàn giao Claude.

### Người dùng sẽ thấy

- Khi lọc hoặc tìm trong cùng cây, giữ kết quả hiện tại trong lúc chờ dữ liệu mới, cùng phản hồi tải gọn. Trang đã dùng keepPreviousData; chỉ hoàn thiện trải nghiệm quanh cơ chế hiện có.
- Khi kết quả mới về, các hàng còn lại di chuyển nhẹ tới vị trí mới; kết quả mới xuất hiện ngắn; phần bị loại khỏi bộ lọc rời đi rõ ràng.
- Giữ ô tìm kiếm đang focus, vị trí cuộn và chế độ bảng/lưới. Không chạy lại hiệu ứng toàn danh sách khi có một lần tải lại nền không đổi dữ liệu.
- Nhịp chuyển dự kiến 180–300 ms; chỉ mục mới cần xuất hiện lệch nhịp, giới hạn tổng thời gian. Điều chỉnh theo video thật.

### Giới hạn kỹ thuật

- Giữ thứ tự, số lượng và phân trang do BE trả về. Không tự sắp xếp hoặc thêm kết quả để tạo chuyển động.
- Dùng ID ổn định trong đúng phạm vi cây; giữ các cơ chế reset theo tài khoản/dòng họ/cây.
- Chỉ đo và animate các hàng nhìn thấy trong trang hiện tại. Gom bước đọc kích thước rồi chạy transform/opacity bằng CSS hoặc Web Animations API.
- Hủy chuyển động cũ khi người dùng tiếp tục lọc, chuyển trang, chuyển phạm vi hoặc bật giảm chuyển động. Người dùng luôn được bấm tiếp.
- Đổi tài khoản, dòng họ, cây hoặc mất quyền phải xóa nội dung riêng ngay. Không giữ bản sao hoặc ảnh chuyển tiếp của dữ liệu mất quyền để chạy hiệu ứng rời đi.

### Nghiệm thu mẫu

Lọc liên tục, đổi bảng/lưới, chuyển trang, API chậm/lỗi, quay lại trang, dùng bàn phím và bật giảm chuyển động. Bố cục đứng yên giống bản gốc, nút nhận lần bấm đầu, không đổi dữ liệu hay quyền. Gửi Duy video trước/sau để duyệt trước khi mở rộng.

## Đợt 2 — Áp dụng mẫu đã duyệt cho các thao tác có kết quả BE

Mở rộng lần lượt sang phê duyệt, bài viết, yêu cầu và thông báo. Không sửa đồng loạt trước khi mẫu ở trang thành viên đạt nghiệm thu.

| Màn hình            | Phản hồi đề xuất                                                                             | Điều kiện                                                                       |
| ------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Phê duyệt đề xuất   | Sau khi duyệt thành công, mục rời hàng chờ; số lượng cập nhật; mục đã xử lý có trạng thái rõ | Chỉ chạy sau xác nhận BE; lỗi giữ nguyên nội dung và lý do người dùng đang nhập |
| Bài viết dòng họ    | Nhãn nháp/đã đăng đổi nhẹ; bài vừa lưu được làm nổi ngắn tại đúng hàng                       | Không mô tả lưu nháp là xuất bản; không hiện thành công khi BE từ chối          |
| Yêu cầu và phản ánh | Mục vừa gửi/cập nhật xuất hiện ở đúng tab; phần thay đổi được nhấn rõ                        | Tính năng BE đang khóa vẫn giữ trạng thái chưa khả dụng                         |
| Thông báo           | Dấu chưa đọc và số lượng chuyển trạng thái thống nhất; danh sách ổn định                     | Kế thừa read-feedback hiện có, không tạo cơ chế báo thành công cạnh tranh       |

Rà lại identity của hàng phê duyệt đang phụ thuộc id-version: chỉ điều chỉnh sau khi xác định đâu là reset cần thiết, đâu là remount gây nháy. Dùng lại SavedMark, pending labels và thông báo lỗi đang có; không thêm một hệ thống toast mới.

## Đợt 3 — Lịch sự kiện và dòng thời gian

- Chuyển tháng trước/sau bằng dịch chuyển ngắn đúng hướng trong khung lịch hiện tại, giữ kích thước khung ổn định khi tải.
- Ngày đang chọn và sự kiện liên quan có trạng thái chọn rõ. Nhấp liên tục phải hủy hoặc cập nhật hiệu ứng trước, không xếp hàng dài.
- Timeline cuộc đời xuất hiện theo nhóm nhỏ khi lần đầu vào vùng nhìn, không chạy lại mỗi lần cuộn hoặc tải lại nền.
- Giữ nguyên cách biểu diễn ngày không chắc chắn, chỉ có năm, âm/dương lịch và ngày điều chỉnh từ BE. Không suy ra ngày tháng để đủ mốc minh họa.
- Kiểm tra tác động khi lọc khiến mục đang focus biến mất; chuyển focus tới vị trí hợp lý.

## Đợt 4 — Đồng bộ chi tiết UI và rà trải nghiệm demo

- Kiểm tra kích thước icon, độ tương phản chữ phụ, vàng ở trạng thái chọn, khoảng cách nhãn/lỗi và vị trí hành động chính trong khung hiện có. Chỉ chỉnh các chỗ lệch có bằng chứng qua giao diện thật.
- Kiểm tra toàn bộ hộp thoại API có dùng đúng cơ chế đóng hiện có, focus quay về đúng nút, nội dung dài không che nút. Không thay hệ thống modal đã hoạt động.
- Cây gia phả: giữ hiệu ứng đã có, rà người nhiều hôn phối, thẻ tham chiếu, tên dài, cây lớn, kéo/zoom/tìm và đường nối khi đang chuyển động. Hiệu ứng không được khiến thẻ và đường nối tách nhau hoặc làm mất thông tin được phép xem.
- Trang chủ và trang dòng họ: chỉnh nhịp hiệu ứng hiện có cho đồng nhất, giữ ảnh gia đình và nhận diện. Nội dung vẫn đọc và liên kết vẫn bấm được khi hiệu ứng đang diễn ra.
- Thư viện/AI, thanh toán và donation chỉ phản hồi theo hợp đồng và trạng thái khả dụng hiện tại; không làm hiệu ứng giả quá trình xử lý hoặc giao dịch.

## Quy tắc chuyển động

- Phản hồi điều khiển ngắn; thay đổi danh sách vừa đủ nhìn thấy; giới thiệu nội dung dài hơn chỉ dùng tại điểm nhấn. Tái sử dụng token hiện tại trước khi thêm token mới.
- Một thao tác có một chuyển động chính; tránh chuyển trang, thay danh sách và reveal toàn màn chạy chồng nhau.
- Ưu tiên transform và opacity; chỉ thêm will-change sau khi đo cho thấy cần thiết, thu hồi khi xong.
- Giảm chuyển động phải áp dụng cả CSS và JS; vẫn giữ thông tin trạng thái, focus và khả năng thao tác.
- Không tự thêm cuộn cưỡng bức, con trỏ riêng, hiệu ứng 3D toàn trang, ánh sáng lặp liên tục hoặc đổi font/màu/bố cục.
- Dùng CSS và WAAPI hiện có. Chưa có lý do cài thêm Anime.js, GSAP hay Motion cho phạm vi này.

## Kiểm tra và bàn giao mỗi đợt

1. Typecheck, lint, unit, build và các bài trình duyệt liên quan; chỉ mở rộng kiểm thử khi thay đổi hoặc lỗi mới yêu cầu.
2. Chạy với dữ liệu API thử được phép và trạng thái đang tải/lỗi/409/không có quyền. Bản phát lại chỉ hỗ trợ hồi quy; ghi rõ nguồn dữ liệu trong bằng chứng.
3. Kiểm tra bàn phím, focus, giảm chuyển động và tương phản cao; trình duyệt thiếu API animation vẫn thao tác bình thường.
4. Đo độ mượt trên máy kiểm tra, bao gồm danh sách và cây lớn; ghi rõ thiết bị và phạm vi, không cam kết 60 fps cho mọi máy.
5. Gửi ảnh/video trước–sau và danh sách thay đổi cho Duy. Cập nhật AI_HANDOFF.md sau triển khai để Codex/Claude tiếp nhận được.
6. Duy xem đợt mẫu trước khi nhân rộng. Không push hoặc deploy khi chưa có yêu cầu.

## Nguồn kỹ thuật

- Source hiện tại: AI_HANDOFF.md, shared/styles/tokens.css, shared/lib/glide.tsx, shared/lib/shared-transition.tsx, shared/lib/motion.ts và các trang API tương ứng.
- View Transitions: https://developer.chrome.com/docs/web-platform/view-transitions/same-document
- Hiệu năng CSS animation: https://web.dev/articles/animations-guide
- Chuyển động do tương tác và giảm chuyển động: https://www.w3.org/WAI/WCAG21/Understanding/animation-from-interactions

Phạm vi đã thực hiện: chốt mốc và kiểm tra nền (đợt 0) tại trang thành viên, đợt 1 ở `/members`, đợt 2 ở phê duyệt/bài viết/yêu cầu/thông báo, đợt 3 lịch/timeline và đợt 4 cây phức tạp/modal/sidebar/nội dung công khai. Chi tiết các ca và giới hạn ở từng biên bản. Mục bị loại rời DOM ngay, không giữ bản sao riêng tư để làm hiệu ứng thoát.
