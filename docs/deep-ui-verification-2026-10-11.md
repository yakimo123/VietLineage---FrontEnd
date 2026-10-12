# Rà soát sâu giao diện và nghiệp vụ — 11/10/2026

## Kết luận và phạm vi bằng chứng

Frontend đã được đối chiếu theo **36 HTML nguồn Stitch**, không chỉ kiểm tra có route. Đợt này khôi phục những phần bố cục bị thiếu, sửa lỗi ngày/giờ sự kiện chồng nhau, tách quyền Manager khỏi quản trị gia phả và bổ sung kiểm tra hiển thị/bàn phím. Website vẫn mở ở Home, dùng đăng ký/đăng nhập thông thường với dữ liệu hư cấu cục bộ.

**Ưu tiên mới nhất: chốt desktop trước; tối ưu mobile ở giai đoạn sau.** Đợt kiểm chứng desktop cục bộ này đã hoàn thành trên bản tích hợp cuối. Các bài mobile/tablet được giữ làm bằng chứng hồi quy, không đồng nghĩa mobile, production hoặc đối chiếu live Stitch từng pixel đã được nghiệm thu.

Nguồn đầy đủ: `../_stitch_fe_reference_20261002/stitch_vietlineage_conceptual_ui`. Trong 36 ảnh màn hình nguồn, **35 ảnh là tệp lỗi 28 byte**, chỉ nguồn 7 có ảnh màn hình đầy đủ. HTML là bằng chứng chính, không phải các tệp PNG lỗi.

Đã truy cập một phần dự án Stitch `6034398844746350822`: xem bố cục Home/trang dòng họ công khai và xác nhận Heritage Root dùng xanh `#012D1D`, vàng `#9A6A2F`, Be Vietnam Pro. Lần xuất ZIP mới không hoàn thành; thao tác xem trình duyệt sau đó bị chặn bởi kiểm tra bảo mật giao thức của công cụ. Không có bản export mới để thay thế nguồn cục bộ. Vì vậy, **không tuyên bố đã đối chiếu trực quan mọi màn hình live, giống 100% từng pixel, đạt WCAG đầy đủ hoặc hoàn tất backend**.

Chi tiết từng nguồn:

- [20 màn hình public/auth/quản trị](audit-public-admin.md).
- [10 màn hình hồ sơ/gia phả](audit-members-genealogy.md).
- [5 màn hình sự kiện/di sản](audit-events-heritage.md).
- Dashboard (nguồn 2) và phần dùng chung được ghi bên dưới, hoàn thành phạm vi 36 nguồn.

## Những thay đổi đáng chú ý

| Phần                         | Sửa đổi đã tích hợp                                                                                                                                                                                                                                                                                                                                                  | Ranh giới còn lại                                                                                                                                                                                                    |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nhận diện và khung ứng dụng  | Logo gốc Home dùng chung; Be Vietnam Pro phục vụ cục bộ; giữ xanh/vàng/kem. Menu mobile dùng native dialog, đóng bằng Escape, giữ focus trong menu và trả focus khi đóng. Đóng menu khi đổi sang desktop; focus nội dung khi chuyển route.                                                                                                                           | Không thay thiết kế bằng một bộ UI khác. Kiểm tra tự động không thay thế duyệt từng chi tiết trực quan.                                                                                                              |
| Tương phản và chuyển động    | Chữ vàng nhỏ dùng `--gold-text: #885B25`; màu thương hiệu `--gold: #9A6A2F` giữ nguyên cho trang trí. Hai unit tests kiểm tra tương phản token trên các nền dùng chung. Nút có phản hồi nhấn nhẹ; menu/drawer và zoom tôn trọng giảm chuyển động.                                                                                                                    | Chỉ bảo đảm các cặp token được kiểm tra, không chứng nhận tương phản hay khả năng tiếp cận toàn ứng dụng.                                                                                                            |
| Dashboard                    | Sự kiện sắp tới loại bản nháp, dùng dữ liệu actor được phép xem, sắp theo thời gian và làm mới trạng thái. Thống kê ghi đúng **số Đời**, không gọi nhầm Thế hệ. Ảnh nghi lễ ghi rõ tư liệu minh họa. Thời gian cả ngày hiển thị đúng.                                                                                                                                | Không giả số thành viên, thống kê máy chủ hoặc tư liệu cá nhân đã tải lên.                                                                                                                                           |
| Hồ sơ và gia phả             | Hồ sơ của chính tài khoản có tóm tắt gia phả/độ hoàn thiện và form cá nhân; hồ sơ tưởng niệm có tiểu sử/timeline/người thân. Khôi phục draft; kiểm tra lý do, quan hệ và quyền ghi. Form sửa có tìm/chọn vợ hoặc chồng, đề xuất chờ duyệt và cập nhật đối ứng khi duyệt độc lập. Cây có fit/center; sơ đồ quan hệ xuất SVG có escape.                                | Timeline chỉ theo bản ghi; không tạo minh chứng/lịch sử. Chỉ hỗ trợ một liên kết hôn phối hiện tại, chưa phải lịch sử nhiều cuộc hôn nhân hoặc editor con độc lập. Phân trang BE và tải minh chứng chưa có hợp đồng. |
| Tra cứu Đời & Thế hệ         | Khôi phục hồ sơ, tab bên nội/bên ngoại, ba thẻ, tuyến huyết thống/cách hiểu và bảng cùng thế hệ. Có tìm tên/mã không dấu, lọc Đời và Thế hệ riêng, mốc tính rõ ràng, áp dụng/đặt lại, danh sách kết quả và trạng thái rỗng. “Theo mốc tra cứu” giữ đúng mốc khi chọn kết quả.                                                                                        | Đời là thứ tự lưu; Thế hệ suy từ liên kết cha/mẹ theo mốc, không từ tuổi hoặc vợ/chồng. Thiếu cha không âm thầm đổi sang mẹ; không bịa gia phả dòng họ khác.                                                         |
| Sự kiện                      | Bốn thống kê, lịch/danh sách và chi tiết dùng dữ liệu nhất quán. Manager xem bốn bộ đếm/người tham dự; thành viên chỉ xem phản hồi của mình. Ngày/giờ đổi theo độ rộng thực của cột form, agenda có chỗ cho input giờ và nút xóa, tránh chồng nội dung bên trong thẻ. Sửa biên kết thúc cả ngày/multi-day, yêu cầu người nhận cho sự kiện riêng tư, kiểm tra agenda. | RSVP, lưu sự kiện/tệp và áp dụng trạng thái chỉ ở trình duyệt; không gửi lời mời, email hoặc xuất bản lên máy chủ.                                                                                                   |
| Di sản                       | Ảnh/tệp cá nhân qua IndexedDB và tách tài khoản. Ảnh đính kèm có thumbnail/viewer; xóa có xác nhận, không xóa tệp gốc thiết bị. Album cá nhân không lọt vào metadata minh họa dùng chung. Chọn ảnh phục hồi hoạt động, loại PDF, kiểm tra riêng các sự đồng ý.                                                                                                       | Ảnh nghi lễ là minh họa. Không giả kết quả phục hồi hoặc gửi ảnh ra nhà cung cấp AI.                                                                                                                                 |
| Public, tham gia và quản trị | Tên/slug/QR/liên kết tham gia đồng bộ; ẩn section thì ẩn cả anchor điều hướng. Hồ sơ public dùng projection riêng. Yêu cầu tham gia ghi một bản pending duy nhất, không giả lưu giấy tờ đã chọn. Duyệt chặn tự duyệt bằng ID; hiển thị đủ trường thay đổi. Lọc phân quyền nằm ở cột danh sách; lịch sử mở drawer bên phải.                                           | Không cấp quyền máy chủ từ chức danh ban liên lạc, không công bố công khai, thu tiền hoặc xác minh danh tính thật.                                                                                                   |

### Phân vai theo nghiệp vụ trong cuộc trò chuyện

| Vai trò                                     | Có thể thử trong FE cục bộ                                                                        | Không được mặc định cấp                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Guest                                       | Home, nội dung dòng họ/hồ sơ public được chọn; đăng ký/đăng nhập                                  | Dữ liệu nội bộ, quyền ghi hoặc phê duyệt                                       |
| Member                                      | Nội dung theo tư cách thành viên, RSVP; gửi đề xuất cho hồ sơ liên kết của mình                   | Sửa người khác hoặc tự duyệt                                                   |
| Contributor                                 | Thêm hồ sơ/gửi đề xuất theo quyền, tư liệu theo tính năng                                         | Phê duyệt, phân quyền quản trị                                                 |
| Manager                                     | Nội dung, sự kiện/người tham dự, tùy chỉnh website công khai; quyền hồ sơ riêng nếu được liên kết | Quản trị gia phả, duyệt đề xuất, ban liên lạc/phân quyền hoặc nhật ký quản trị |
| Clan Administrator / Platform Administrator | Các màn quản trị và duyệt được phép                                                               | Tự duyệt đề xuất của chính tài khoản; bỏ qua quyền máy chủ                     |

Tài khoản hư cấu mới `manager@example.test` / `VietLineage2026!` liên kết **Nguyễn Đình Linh** để kiểm tra riêng vai trò này. Các tài khoản Admin/Member/Contributor và cách chạy có ở [README](../README.md). Không nhập dữ liệu/mật khẩu thật. Việc liên kết một hồ sơ riêng không đồng nghĩa quyền sửa mọi hồ sơ.

## Kiểm chứng tích hợp

### Kết quả đợt trước khi bổ sung desktop

Các kết quả dưới đây đã hoàn thành trước khi bổ sung tra cứu, hôn phối và điều hướng desktop mới nhất. Đây là **bằng chứng lịch sử của đợt trước**, không phải kết quả chạy lại toàn bộ mã hiện tại. Không cộng chúng với các lần chạy riêng lẻ tiếp theo để tạo tổng mới.

| Kiểm tra                                                                         | Kết quả đã ghi nhận ở đợt trước                                                                                                             |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript strict + build (`npm.cmd run build`)                                  | Đạt; build bao gồm `tsc --noEmit`, 2177 modules                                                                                             |
| ESLint (`npm.cmd run lint`)                                                      | Đạt                                                                                                                                         |
| Unit (`npm.cmd run test`)                                                        | **157 tests / 31 files đạt**                                                                                                                |
| Prettier toàn dự án (`npm.cmd run format:check`)                                 | Đạt                                                                                                                                         |
| E2E luồng nền, desktop/mobile                                                    | **61 đạt / 62 selected**, 1 skip có chủ đích: bài menu mobile khi chạy desktop; suite quyền Manager/ma trận mở rộng chạy riêng bên dưới     |
| E2E phân quyền Manager                                                           | **2/2 đạt**, desktop và mobile; chạy riêng với luồng nền                                                                                    |
| Deep audit: 36 nguồn ở 320/768/1024/1440px, menu và form sự kiện                 | **8 đạt / 16 selected**, 8 skip có chủ đích ở project Pixel 7 để không lặp ma trận viewport đã khai báo; đạt sau khi sửa lỗi Activity 320px |
| Ngày/giờ và agenda ở 320/768/1024/1280/1440/1920px; menu bàn phím/reduced motion | Đạt trong 8 deep tests trên, **không cộng thêm vào tổng**                                                                                   |

### Desktop tiếp nối — kết quả tích hợp cuối

Các thay đổi đã có trong mã nguồn:

- Breadcrumb và tiêu đề trình duyệt lấy theo route thực, không theo prefix điều hướng: thêm/sửa/QR, chi tiết/sửa/người tham dự sự kiện, trang riêng tư và hai chế độ tìm quan hệ. Form thành viên giữ chiều đọc 1200px và breadcrumb dùng chung bề rộng để cùng lề ở laptop/full HD. Đổi bộ lọc không tự đặt lại focus như đổi màn.
- Giữ `returnTo` an toàn khi đổi đăng nhập/đăng ký/Google/Facebook, hủy OAuth hoặc đi qua khôi phục/xác minh email. Tài liệu pháp lý mở ở tab riêng để không mất form đăng ký và dòng họ đang định tham gia. Tiêu đề provider/callback có xử lý riêng; không biến trang chuyển tiếp thành bộ chọn tài khoản OAuth giả.
- Form Đời & Thế hệ có trạng thái nhập nháp/áp dụng, tìm tên không dấu hoặc mã `VL-…`, hai bộ lọc độc lập, mốc huyết thống rõ ràng, chọn kết quả, đặt lại và không tìm thấy. Chi tiết “Theo mốc tra cứu” không âm thầm đổi cấp của kết quả khi tuyến bên nội/bên ngoại có mốc khác.
- Form sửa thành viên có bộ chọn hôn phối tìm được. Gửi đề xuất chưa thay đổi cây; duyệt kiểm tra lại quyền, người duyệt khác người gửi, liên kết còn hiện hành và xung đột. Bản ghi được sửa, người phối ngẫu cũ/mới và trạng thái đề xuất lưu trong cùng lần ghi `member-state`; thay đổi hôn phối của hồ sơ mới thêm cũng phải qua duyệt. Tạo thành viên chưa mở selector hôn phối, đúng trạng thái nguồn.
- Kiểm tra ảnh lazy có thể cuộn cả preview lồng bên trong: test đã đặt lại các vùng cuộn trước khi chụp phần đầu trang, tránh coi ảnh bằng chứng bị cuộn là lỗi giao diện.

| Kiểm tra bản tích hợp cuối                      | Kết quả                                                                                                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript strict + build                       | **Đạt**, 2180 modules.                                                                                                                                              |
| ESLint, Prettier toàn dự án, `git diff --check` | **Đạt**.                                                                                                                                                            |
| Unit tests                                      | **199 tests / 33 files đạt**, gồm tra cứu, hôn phối, draft cũ và lỗi lưu cục bộ.                                                                                    |
| E2E project Chromium                            | **52 đạt + 1 skip có chủ đích / 53 selected**, lần cuối 2,3 phút; skip là bài menu mobile trong suite điều hướng desktop. Bằng chứng: `test-results/desktop-final`. |

Các bài điều hướng desktop (4), tra cứu (3), hôn phối (4), Activity date filters và ma trận 36 route ở 320/768/1024/1440/1920px **đã nằm trong tổng E2E trên**, không cộng thêm các lần chạy tập trung hoặc lịch sử. Bài hôn phối cuối đo avatar và giới hạn popup trong viewport; các bài tra cứu kiểm tra tên/mã, Đời/Thế hệ/mốc độc lập, reset/không kết quả và đổi tuyến. Các bài viewport/bàn phím nhỏ hơn được giữ để phát hiện hồi quy, không mở rộng tối ưu mobile trong đợt này.

Một lần Vitest trong sandbox gặp lỗi `ENOENT` ở cache tạm Windows, không phải assertion nghiệp vụ. Lần chạy lại bằng môi trường được cho phép đã đạt số unit tests nêu trên. Không coi lần lỗi hạ tầng là một lần chạy đạt.

### Lỗi phát hiện trong kiểm chứng và xử lý

- **Activity, nguồn 24, viewport 320px:** lần chạy deep đầu đo `scrollWidth=330px`, vượt viewport 320px. Hai bộ lọc ngày chiếm `50%` cộng khoảng cách và độ rộng tối thiểu của native date input. Đã đổi sang flex wrap, nhãn có cơ sở 180px và input `min-width: 0`; lần chạy lại toàn bộ deep suite đạt. Đây là lỗi thật được giữ trong lịch sử kiểm chứng, không xóa khỏi báo cáo chỉ vì đã sửa.
- **Ngày/giờ tạo sự kiện:** ảnh chụp desktop 1280px trước đó cho thấy native inputs chồng nhau bên trong thẻ dù toàn trang không tràn ngang. Container-aware layout và cột agenda đủ chỗ đã thay bố cục quá hẹp; assertions đo bounding box, kích thước và giao nhau đã đạt ở sáu độ rộng nêu trên.
- **E2E Manager:** lần chạy đầu dùng selector không đúng cho textarea. Đã sửa selector theo accessible role, không thay nghiệp vụ để làm test đạt; desktop/mobile chạy lại đều đạt.
- **Breadcrumb ở 1920px:** form thành viên có chiều đọc riêng nên breadcrumb từng lệch 108px so với tiêu đề. Bề rộng dùng chung theo loại trang đã sửa lệch; file điều hướng desktop mới nhất đạt 4/4, có kiểm tra cùng lề ở 1280/1440/1920px.
- **E2E hôn phối, lần desktop tích hợp đầu:** 3 bài dùng locator nhãn chưa chọn đúng native select; lần đó ghi nhận 49 đạt, 1 skip và 3 lỗi trên 53 bài. Đã sửa locator theo role `combobox`, không thay nghiệp vụ để làm test đạt. Lần cuối toàn bộ suite đạt số liệu trong bảng, thay thế kết quả lỗi này; không cộng hai lần chạy.
- **Avatar dropdown hôn phối:** ảnh bằng chứng phát hiện avatar bị dãn thành ellipse dù các luồng đã đạt. Đã thu hẹp selector flex về phần chữ và thêm assertion chiều rộng/cao avatar. Lần cuối đã đạt assertion; ảnh 1440px được xem lại có avatar tròn.
- **Dropdown hôn phối ngoài viewport:** ảnh chụp khi input gần đáy màn hình phát hiện popup mở xuống bị khuất. Đã chọn hướng mở lên/xuống theo khoảng trống và giới hạn chiều cao; thêm assertion biên popup nằm trong viewport. Lần cuối đã đạt, ảnh bằng chứng 1440px cho thấy popup mở lên đúng chỗ.

Đợt kiểm chứng desktop hiện tại được khép lại với các giới hạn dưới đây. Các kết quả mobile ở đợt trước và bài hồi quy viewport nhỏ được giữ lại; tối ưu mobile vẫn là công việc giai đoạn sau.

Ma trận nguồn kiểm tra route đúng trạng thái/tài khoản, tiêu đề, ảnh tải được, font sẵn sàng, tràn ngang và chụp ảnh. Kiểm tra form sự kiện đo bounding box để bắt **lỗi chồng input mà kiểm tra tràn ngang toàn trang có thể bỏ sót**. Đăng nhập/đăng ký trong E2E đi qua form bình thường, không chèn phiên để vượt qua luồng người dùng. Các assertions bàn phím kiểm tra hành vi cụ thể của menu; không thay thế một cuộc audit accessibility toàn diện.

Ảnh bằng chứng 1920px của nguồn 34 (tra cứu), 1 (ban liên lạc/phân quyền), 36 (editor trang công khai) và 3 (tạo sự kiện) đã được xem trực tiếp. Không thấy tràn trang/cắt nội dung ở những ảnh này; preview editor về đầu, bốn cột ngày/giờ không chồng và breadcrumb cùng lề. Dropdown hôn phối được xem riêng ở 1440px như lịch sử sửa lỗi trên. Đây là kiểm tra những ảnh render đã nêu, không phải tuyên bố xem thủ công cả 36 màn ở lượt cuối hoặc so khớp từng pixel với toàn bộ live Stitch.

Khi chạy lại, mở dev hoặc preview trước, rồi đặt `PLAYWRIGHT_BASE_URL` theo cổng đang dùng. `/screens` chỉ bật khi `import.meta.env.DEV` và `VITE_ENABLE_SCREEN_CATALOG=true`; route này không được mở trong bản build phát hành.

## Công việc cần BE và đối chiếu tiếp

Chưa có Swagger/OpenAPI, Google Client ID hoặc Facebook App ID. Cần hợp đồng BE cho xác thực/phiên, membership và vai trò, phê duyệt/audit, disclosure public/QR, lưu tệp, RSVP/lời mời, thông báo, công bố nội dung, thanh toán và AI. FE không tự chuyển sang dữ liệu giả khi chế độ API thiếu dịch vụ.

Cần một export Stitch có ảnh hợp lệ hoặc quyền xem live ổn định để chốt đối chiếu trực quan từng màn hình ở cùng viewport. Giữ các khác biệt có chủ đích: bỏ chi/nhánh theo yêu cầu mới, dữ liệu hư cấu nhất quán, tách Đời/Thế hệ, giao diện provider chỉ chuyển tiếp OAuth, không mô phỏng dịch vụ thành công.
