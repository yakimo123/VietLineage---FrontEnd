# Kế hoạch nâng cấp tổng thể UI và animation VietLineage

Trạng thái: **ĐÃ NGHIỆM THU ĐỢT P1 + FOUNDATION; MẪU 4 MÀN SẴN SÀNG, CHỜ DUY DUYỆT TRƯỚC ROLLOUT**.

## Yêu cầu và giới hạn

- Lập kế hoạch chi tiết để Duy xem trước khi sửa code.
- Nâng cấp tổng thể chất lượng UI, animation, hiển thị và tính hợp lý của luồng FE; desktop trước.
- Giữ nhận diện và bố cục chủ đạo của Stitch, bảng màu xanh–vàng–kem, logo/font đã thống nhất và ảnh gia đình vừa khôi phục.
- Giữ React + TypeScript + Vite, cấu trúc feature-based và lớp API/mock tách riêng.
- Không coi dữ liệu mẫu, quyền FE, OAuth handoff hay giao diện AI là dịch vụ backend thật.
- Lượt lập kế hoạch chỉ khảo sát đọc. Sau phản hồi “oke”, Duy đã duyệt triển khai theo các đợt bên dưới; vẫn giữ điểm dừng duyệt mẫu trước rollout.

## 1. Cơ sở hiện tại và phạm vi khảo sát

Đã đọc route tree, registry/bản đồ 36 nguồn Stitch, kiến trúc, hợp đồng FE–BE dự kiến, token/CSS/motion dùng chung, mã các module và báo cáo kiểm chứng mới nhất. Ba nhóm khảo sát độc lập chỉ đọc tài khoản/quản trị, thành viên/gia phả, sự kiện/thư viện/thông báo; root tích hợp Home/công khai/nền tảng và kế hoạch.

- Baseline của lượt nghiệm thu trước: **284 unit test / 45 file; 156 Chromium đạt, 1 ca mobile-only bỏ qua; build/typecheck/lint/format đạt**. Đã đọc lại báo cáo và `.last-run.json`; lượt lập kế hoạch này không chạy lại toàn bộ kiểm thử và không gọi các số trên là kết quả mới.
- Đã có nhiều sửa lỗi thật: đường nối cây/port/zoom/pan, màu xanh–vàng, validation auth và pending freeze, focus popup, reduced-motion, lỗi upload/retry, quyền manager và duyệt độc lập. Giữ và hồi quy các phần này, không ghi lại như lỗi chưa sửa.
- Có 36 thiết kế nguồn được map vào route hoặc trạng thái/biến thể; không đồng nghĩa 36 trang độc lập, mỗi nghiệp vụ đã có BE hoặc mọi trạng thái đã được nghiệm thu.
- Nguồn Stitch live không dùng được trong lượt đối chiếu trước; phần lớn PNG export hỏng. Nguồn kiểm soát là HTML export cục bộ và ảnh Duy đã cung cấp. Nếu Duy có export mới, cập nhật bản tham chiếu trước khi sửa, không tự đoán giao diện online đã đổi.
- Ảnh gia đình hiện dùng đúng ảnh cũ nhưng nguồn nhỏ và có browser chrome được cắt khung bằng CSS. Giữ ảnh này; nguồn độ phân giải cao hơn là lựa chọn riêng cần Duy cung cấp/duyệt, không tự thay bằng ảnh khác hoặc ảnh có mặt Duy.

Tài liệu cơ sở: `docs/stitch-screen-map.md`, `docs/frontend-architecture.md`, `docs/backend-handoff.md`, `docs/project-ui-upgrade-verification-2026-10-12.md`, `docs/stitch-palette-restoration-2026-10-13.md`.

## 2. Hướng thiết kế đề xuất

**Bảo tàng số Việt Nam hiện đại**: trang công khai có cảm xúc và chiều sâu vừa phải; workspace rõ ràng, dễ thao tác, phù hợp cả thành viên lớn tuổi. Nâng chất lượng hoàn thiện, không biến thành một bộ giao diện khác Stitch.

### Những gì khóa lại

- Xanh rừng `#012D1D`, kem `#F5F0E6`, bề mặt `#FBF8F1`, vàng trang trí `#C6922E`, vàng sáng `#F4D58D`. Chữ vàng nhỏ dùng tông đậm dễ đọc; không đổi tất cả nút sang vàng. Đỏ sơn son chỉ ở vùng di sản/công khai phù hợp.
- Logo gốc, tên “VietLineage”, tagline “Gìn giữ cội nguồn” và font Be Vietnam Pro cục bộ. Không mỗi màn một logo/font.
- Giữ bố cục chủ đạo của từng nguồn Stitch, cấu trúc điều hướng, ảnh gia đình và dữ liệu/cấu hình đã lưu. Chỉ thay đổi bố cục lớn sau khi có bằng chứng lỗi và Duy duyệt mẫu.
- Đẹp hơn bằng hệ thống khoảng cách, độ rộng đọc, hierarchy, viền/đổ bóng nhẹ, trạng thái tương tác nhất quán và hình ảnh đúng tỷ lệ. Không dùng kính mờ/gradient/hiệu ứng 3D tràn lan.

### Nền tảng UI dùng chung

- Chuẩn hóa token spacing, typography, radius, elevation, z-index và motion; hiện token motion chung chủ yếu mới có `--motion-feedback` (`src/shared/styles/tokens.css:60`), còn nhiều duration/easing nằm ở từng module.
- Chuẩn hóa button/link/icon-button; field/label/helper/error; badge/status; tabs; skeleton; inline feedback; confirm dialog và combobox có tìm kiếm. Chỉ tách component đã có nhu cầu lặp, không dựng một framework UI riêng.
- Rà bảng và chữ phụ: nội dung chính mục tiêu 14–16px, nhãn/control thường 13–14px; tăng chữ 10–11px ở nơi phải đọc/ra quyết định. Chốt từng ngữ cảnh bằng screenshot, không phóng to đồng loạt làm vỡ Stitch.
- Thông báo kết quả ở cạnh thao tác; lỗi nhập không chỉ dùng màu, lỗi hệ thống có cách thử lại. Toast chỉ cho phản hồi ngắn phù hợp, không thay lỗi trường hoặc che nút lưu.

## 3. Rủi ro cần xác minh/sửa trước khi đánh bóng

P1 là nguy cơ mất/ghi sai dữ liệu nhập; P2 là chất lượng UX/hiển thị; P3 là tối ưu có điều kiện. Không có lỗi P0 được xác nhận ở lượt đọc này.

| Ưu tiên                         | Bằng chứng từ mã hiện tại                                                                                                                                  | Việc đề xuất và tiêu chí đạt                                                                                                                                                                                                 |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1                              | `EventFormPage.tsx:137–166`: submit chỉ chặn upload, không chặn mutation pending; input còn sửa được khi đang lưu                                          | Viết test lưu chậm/offline/submit lặp trước. Sau đó khóa đúng snapshot và các trường/tệp liên quan; chỉ một record, lỗi giữ dữ liệu để thử lại. Không thêm delay giả cho animation.                                          |
| P1                              | `PublicPageEditorPage.tsx:214–241`: update vẫn mở, save trả về rồi thay config; input tên ở `:369–374` không khóa pending                                  | Tái hiện khả năng kết quả lưu chậm ghi đè chỉnh sửa mới. Chọn một chiến lược rõ: khóa draft khi lưu hoặc revision/merge có kiểm soát; không nửa khóa/nửa cho sửa.                                                            |
| P1                              | Form thành viên/sự kiện/cài đặt/phân quyền có dirty state nhưng chưa có guard chuyển route thống nhất; public editor có before-unload, chưa có guard route | “Ở lại / Bỏ thay đổi” khi rời form hoặc đổi nhân sự đang sửa. Dirty phải tính cả ảnh, lý do, quyền riêng tư và agenda; sau lưu không hỏi thừa. Guard phù hợp BrowserRouter hiện tại, không monkey-patch history.             |
| P2                              | `MembersPage.tsx:14–18`, `EventsPage.tsx:225`, `HeritagePage.tsx:56`: nhiều bộ lọc/view/tháng chỉ là state cục bộ                                          | Đi xem chi tiết rồi Back giữ đúng bộ lọc/view/tháng và vị trí cuộn. Chỉ đưa tham số không nhạy cảm vào URL; dữ liệu tìm người, mã mời/tệp riêng tư không tự xuất lên URL. Không lưu mật khẩu hay bản nháp nhạy cảm tùy tiện. |
| P2                              | `PublicPageEditorPage.tsx:230–234`: validation summary chưa nối lỗi đến từng field                                                                         | Lỗi trường có mô tả/link/focus rõ như auth đang có; không mất preview hoặc draft khi sửa lỗi.                                                                                                                                |
| P2                              | `MemberDetailPage.tsx:167–185`: nhóm chuyển nội dung chưa có tab/panel và keyboard đầy đủ                                                                  | Chuẩn hóa semantic tabs, Home/End/←/→, trạng thái chọn và indicator. Không animate chiều cao làm nhảy bố cục.                                                                                                                |
| P2 — cần stress test            | `EventsPage.tsx:187`: render mọi event trong ô ngày; `MembersPage.tsx:252,296` và cây render nhiều record                                                  | Kiểm tra ngày đông sự kiện và dữ liệu lớn trước; không gọi seed hiện tại là đang lỗi/tràn/chậm. Áp dụng “+N sự kiện”, phân trang/giảm render chỉ khi bằng chứng và luồng cần thiết.                                          |
| P2 — cần kiểm chứng liên module | Thông báo `needsAction` trong fixture chưa đồng nghĩa trạng thái xử lý thực tế                                                                             | Đọc không đồng nghĩa đã xử lý. Sau RSVP/duyệt cần đối chiếu nguồn dữ liệu có thẩm quyền; tránh giữ nhãn “Cần xử lý” cho việc đã hoàn tất.                                                                                    |

Các dòng trên là khoảng trống/rủi ro thấy từ source, không phải lỗi runtime đã tái hiện trong lượt lập kế hoạch. Từng lỗi cần test tái hiện và tiêu chí sửa trước khi đổi hành vi.

## 4. Kế hoạch chi tiết theo toàn bộ module

### A. Home và không gian dòng họ công khai

- Rà hero, lề trang, nhịp section, tỷ lệ ảnh, contrast tiêu đề, CTA và footer ở laptop/full HD.
- Giữ ảnh gia đình trong vùng so sánh; tối ưu framing không lệch hai lớp; giữ ghi chú minh họa, không gọi là output AI.
- Nâng choreography section: xuất hiện một lần, artwork có chiều sâu nhẹ, CTA và navigation ổn định. Không scroll-jacking, không parallax nặng, không counter số liệu giả.
- Trang dòng họ: header/hero/họa tiết vàng, lịch sử, sự kiện, trích lục cây, thư viện và news có card hierarchy thống nhất. Header không che anchor khi tên dòng họ dài hoặc zoom.
- Giữ tên/ảnh/style đã cấu hình, thứ tự/visibility section và public projection. Ẩn section phải đồng thời bỏ điều hướng/CTA liên quan.
- Nghiệm thu: tên/slogan dài, thiếu/hỏng ảnh, hidden sections, hash cold-load, keyboard, custom accent và trạng thái chưa đăng nhập.

### B. Tài khoản và tham gia dòng họ

- Đồng bộ login/register/recovery/OAuth/verify/join về logo, lề, hình minh họa, hierarchy, control và status card.
- Dùng checklist mật khẩu chung phản ánh schema hiện có; không thêm chính sách mật khẩu mới chỉ vì hiệu ứng.
- State card rõ: thiếu cấu hình, đang chuyển nhà cung cấp, hủy, lỗi, chờ xác minh/chờ duyệt. Giữ `returnTo`; không vẽ picker Google/Facebook giả hoặc báo đã gửi email khi chưa có dịch vụ.
- Rà case email/tên dài, lỗi field, network/offline/pending, session hết hạn và account đổi.
- Nghiệm thu: đăng ký → tham gia; mã mời hợp lệ/không hợp lệ; yêu cầu chờ không tự cấp quyền hoặc gắn nhầm hồ sơ; đăng nhập/logout giữ ranh giới tài khoản.

### C. Dashboard

- Giữ bố cục Stitch và card nghiệp vụ đang đúng; chỉnh khoảng cách/hierarchy, số liệu tabular, CTA và empty/error/loading.
- Skeleton theo khối thực tế, không nhấp nháy/spinner trống toàn trang hoặc fake số liệu.
- Chỉ highlight việc cần chú ý thật; card riêng theo quyền. Không cho member thấy review/admin panel.
- Giữ logic bên nội/bên ngoại và dữ liệu chung với cây. Motion không đếm số chạy lại mỗi lần render.

### D. Thành viên, hồ sơ, tạo/sửa, QR

- Đồng bộ list/grid/filter/toolbar, lựa chọn đang áp dụng và khả năng xem tên dài đầy đủ.
- Bảo vệ nháp trước khi rời trang; dùng cơ chế draft hiện có đúng account, không tự gửi đề xuất hoặc tự lưu dữ liệu nhạy cảm mới.
- Tabs profile có semantic/keyboard, status sống/đã mất rõ; timeline dễ đọc; ảnh cá nhân không bị thay bằng ảnh nghi lễ chung.
- Form rõ required/helper/error, pending đúng, đối chiếu thay đổi khi gửi đề xuất. QR dùng public URL đã áp dụng, không draft URL.
- Nghiệm thu: create/edit/cancel/draft/submit/retry, nhập riêng ảnh/lý do/visibility, không tự duyệt, member chỉ sửa hồ sơ liên kết; QR public không rò dữ liệu private.

### E. Cây gia phả, quan hệ, Đời & Thế hệ

- Đường nối/port/union cha mẹ là hạng mục hồi quy bắt buộc, không viết lại thuật toán chỉ để có animation.
- Đề xuất picker tìm tên/mã/không dấu có avatar và ID rõ để thay select dài; tách phần combobox UI, không tái dùng nhầm logic chọn vợ/chồng.
- Khi đổi người: nhấn mạnh border/màu node và fade nội dung panel ngắn; đường liên quan đổi màu/opacity. Không translate/scale node hay ancestor chứa tọa độ SVG.
- Skeleton tĩnh vùng toolbar/canvas/panel; không vẽ cây giả như dữ liệu thật.
- Luôn giữ nút chuyển hai chế độ tra cứu, mốc thế hệ rõ, thiếu dữ liệu phải báo thiếu; phân biệt Đời đã ghi và Thế hệ tương đối.
- Nghiệm thu: pan/fit/zoom/chọn liên tục, tên dài/trùng, resize/font tải muộn, single-parent, người rời đồ thị, liên kết chu kỳ/lỗi dữ liệu, Back/Forward. Không tự đặt giới hạn 10 tầng.

### F. Sự kiện, lịch, chi tiết, tạo/sửa và tham dự

- Bảo vệ transaction và form dirty ở P1 trước.
- Lịch giữ chiều cao hợp lý; ngày có nhiều sự kiện giới hạn chip và mở “+N sự kiện” có tên đầy đủ. Chuyển tháng fade tại chỗ, toolbar không nhảy.
- Thẻ sự kiện rõ loại, thời gian, công khai/nội bộ, trạng thái, hành động chính; số liệu xác nhận xanh/chờ vàng/không tham dự trung tính.
- Danh sách người tham dự có focus/filter/bulk action rõ; xác nhận trước khi tải lại và bỏ thay đổi chưa lưu. Không undo một mutation đã ghi thành công nếu chưa có nghiệp vụ hỗ trợ.
- Nghiệm thu: 0/1/10 event cùng ngày; tên/địa điểm dài; nhiều ngày/cross-month; RSVP số người đi cùng; bản ghi mới hơn/xung đột; draft khác published. Không tự suy lịch âm từ ngày mẫu.

### G. Thư viện và phục hồi ảnh

- Grid ảnh có tỷ lệ/placeholder ổn định, ảnh decode xong mới fade; tên dài, ảnh ngang/dọc, metadata và quyền truy cập rõ.
- Đề xuất viewer trước/sau theo tập kết quả đang lọc, bàn phím trái/phải, fit/zoom giới hạn và số thứ tự. PDF preview khi trình duyệt hỗ trợ, luôn có mở/tải fallback; không gửi tài liệu riêng tư sang dịch vụ bên thứ ba.
- Upload batch có kết quả từng tệp và tiến trình đếm có thật, nguyên nhân lỗi/quota/định dạng rõ. Không phần trăm giả; “lưu trên thiết bị” không gọi là “đã tải lên dòng họ”.
- AI: checklist ảnh/quyền sử dụng/đồng ý xử lý/dịch vụ; phân biệt lưu tùy chọn với xử lý. Chỉ chuẩn bị state contract queued/processing/result/retry/cancel, kích hoạt khi BE có thật và đã chốt.
- Nghiệm thu: ảnh lớn/hỏng, batch lẫn lỗi, quota IndexedDB, cleanup object URL, chuyển màn khi decode, không tự gửi/công khai ảnh. Chưa kết nối AI không có kết quả thành công giả.

### H. Thông báo và riêng tư

- Giữ lọc/đếm/nhóm ngày rõ; khi mục unread biến mất sau đánh dấu đọc, focus tới vị trí hợp lý và có status ngắn.
- Phân biệt đã đọc/đã xử lý; link đúng record và quyền. Hạn chế animation hàng loạt làm người dùng mất vị trí.
- Cài đặt có dirty/saving/saved/error rõ, xác nhận rời nháp, lựa chọn phản ánh cùng dữ liệu với màn thông báo. Không giả đã bật gửi email thật.
- Nghiệm thu: no-results/reset, thời điểm khác múi giờ, read/unread, RSVP/review đã xong, account đổi, lưu lỗi giữ trạng thái cũ.

### I. Quản trị, phê duyệt, phân quyền, nhật ký và editor công khai

- Tăng khả năng đọc bảng/quyền và thông tin nhân sự; toolbar và panel không clipping ở zoom desktop.
- Loading theo module; lỗi/retry đã có được giữ. Người/phiên đổi không lộ nháp hoặc dữ liệu account cũ.
- Bảo vệ nháp khi chọn người khác, đổi vai trò hoặc rời màn. Lỗi field editor có focus/link; pending lưu draft và publish có revision rõ.
- Giữ draft/published tách biệt, share/copy/QR trỏ trang đã áp dụng, preview không tự công bố ra Internet.
- Nghiệm thu: reviewer độc lập, không vượt quyền manager, grant/revoke/lưu lỗi, đổi người khi dirty, tên/mô tả dài, 30+ nhân sự, audit không tự giả thành log server.

## 5. Quy tắc animation đề xuất để Duy duyệt

Ưu tiên CSS và Web Animations API đang có. Chưa cài thư viện animation mới; chỉ cân nhắc nếu mẫu duyệt có nhu cầu mà nền tảng hiện tại không đáp ứng.

| Thành phần                 | Chuyển động đề xuất                                            | Giới hạn bắt buộc                                                                                                          |
| -------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Button, link, icon, switch | 120–180ms đổi màu/viền/shadow; icon dịch rất nhẹ khi phù hợp   | Không co/nhảy vùng click; click đầu phải hoạt động.                                                                        |
| Tabs, filter, selection    | 160–220ms indicator hoặc trạng thái màu; nội dung fade tại chỗ | Không slide toàn bảng; giữ focus, scroll và dữ liệu lọc.                                                                   |
| Chuyển trang workspace     | 180–240ms opacity; skeleton cùng hình khối nội dung            | Giữ sidebar, không blank flash, không trì hoãn route để chờ animation.                                                     |
| Dialog/popover             | 160–220ms opacity/backdrop                                     | Không scale/translate ancestor làm sai phép đo, giữ focus trap/Escape/focus return. Không kéo dài đóng popup để biểu diễn. |
| Section công khai          | 420–560ms xuất hiện một lần, stagger nhỏ và có trần            | Control đứng yên; chỉ artwork không tương tác có thể dịch 8–16px. Không giấu nội dung khi JS/observer lỗi.                 |
| Gia phả                    | Màu/opacity đường và nội dung panel 120–180ms                  | Không animate kích thước/padding/border width/transform node hoặc port; pan/zoom theo input thật.                          |
| Upload/lưu/AI              | Phản hồi theo trạng thái có thật                               | Không success giả, không % tiến trình giả, không spinner vô hạn khi đã lỗi.                                                |

Tất cả tôn trọng `prefers-reduced-motion`; không hiệu ứng lặp trang trí, không scroll-jacking, không tự phát carousel. Thông tin và hành động vẫn đầy đủ khi bỏ chuyển động. Duration là hướng duyệt, được tinh chỉnh theo kiểm chứng, không phải yêu cầu thêm animation vào mọi element.

## 6. Thứ tự triển khai và điểm Duy duyệt

### Đợt 0 — Chốt baseline và danh sách lỗi

- Chụp trước/sau và lập ma trận 36 nguồn → route/state → role → trạng thái cần kiểm tra.
- Rà trực quan đầu/giữa/cuối trang, dialog/dropdown, content dài, empty/loading/error/pending và browser zoom; không chỉ kiểm tra document không tràn.
- Tái hiện P1 bằng ca delayed mutation/navigation. Phân loại confirmed bug, design enhancement, risk chưa tái hiện và việc phụ thuộc BE.
- Đầu ra: danh sách ưu tiên có đường dẫn, bước tái hiện, screenshot và tiêu chí sửa. Không sửa đồng loạt trước khi biết baseline.

### Đợt 1 — P1 và nền tảng chung

- Sửa bảo vệ transaction/nháp sau khi có ca kiểm chứng.
- Chuẩn hóa token/control/status/skeleton/motion primitives; chuyển từng nơi có nhu cầu, không global CSS override làm đổi hết màn ngoài ý muốn.
- Giữ feature-based, repository boundary, lazy routes, React Query; không đổi framework, không thêm store song song hoặc domain logic vào `shared`.
- Đầu ra: foundation và các ca hồi quy xanh; chưa rollout visual mới trên toàn bộ trang.

### Đợt 2 — Mẫu duyệt phong cách

- Làm bộ mẫu từ **Home + trang dòng họ công khai + dashboard + cây gia phả** và một bộ form/dialog/tabs dùng chung.
- Duy xem trước/sau và motion trực tiếp ở 1440/1920, thêm laptop 1280/1366 để kiểm containment.
- **Điểm dừng bắt buộc:** Duy duyệt mức độ vàng, khoảng cách, độ nổi khối, ảnh và chuyển động trước khi lan phong cách sang các module còn lại. Không coi im lặng là đồng ý thiết kế mới.

### Đợt 3 — Hoàn thiện từng nhóm màn

1. Tài khoản/tham gia.
2. Thành viên/QR/gia phả/tra cứu.
3. Sự kiện/lịch/người tham dự.
4. Thư viện/AI UI.
5. Thông báo/cài đặt.
6. Quản trị/editor công khai/nhật ký.

Mỗi nhóm có screenshot trước/sau, happy path + edge/error tests, và kiểm tra không đổi quyền/nghiệp vụ ngoài kế hoạch. Có thể chia module song song sau khi foundation được duyệt; một đầu mối sở hữu shared tokens/motion để tránh xung đột. Nếu phát sinh domain mới hoặc hành vi chưa chốt, đưa lại Duy xem thay vì tự quyết.

### Đợt 4 — Kiểm tra chéo nghiệp vụ và hiệu năng

- Kiểm tra toàn hành trình: guest → register/login → join → workspace; member → đề xuất → người có quyền khác duyệt → cây/profile cập nhật; event → RSVP → người tham dự/notification; draft → apply → public/QR.
- Stress dữ liệu hư cấu 100/500/1.000 hồ sơ; lịch 10 sự kiện/ngày; bảng 30+ nhân sự; chuỗi dài. Đo lọc/render/pan/zoom/bộ nhớ trên máy và phiên bản browser được ghi lại.
- Chỉ chọn phân trang/giảm render/virtualization sau số đo và khả năng API. Không thay thư viện cây hoặc đặt giới hạn tầng tùy ý; virtualization không được làm mất DOM port/focus.
- Đo bundle, tải ảnh/font, layout shift và responsiveness trước/sau trong cùng điều kiện. Tối ưu không tăng chất lượng ảnh bằng kéo giãn nguồn nhỏ hoặc thêm dependency không cần thiết.

### Đợt 5 — Nghiệm thu desktop và bàn giao

- Chạy typecheck/lint/format/unit/build và Chromium E2E trên bản production preview.
- Bổ sung visual regression cho các trạng thái ổn định đã được Duy duyệt, với ảnh baseline từ app trong môi trường cố định; không dùng PNG Stitch hỏng. Không tự cập nhật snapshot để che thay đổi ngoài ý muốn.
- CI hiện chưa chạy browser/visual regression (`.github/workflows/ci.yml`); đề xuất thêm job E2E chọn lọc rồi full theo ngân sách, lưu screenshot/trace khi lỗi. Chưa thay workflow trong lượt này.
- Báo cáo từng module: đã làm/đã test/đề xuất chưa làm/BE đang chờ; không gộp số test cũ với số mới.
- Handoff FE–BE cập nhật schema/state/errors/permissions/upload/privacy; chưa có Swagger thì vẫn gọi là hợp đồng đề xuất.
- Mobile tối ưu là đợt sau desktop; không làm hỏng responsive/keyboard/reduced-motion đang có trong lúc làm desktop.

## 7. Tiêu chí nghiệm thu

- 36 nguồn đều được map đúng route/state; không chỉ mở được heading mà còn kiểm phần giữa/cuối, popup và các trạng thái quan trọng.
- Desktop tại 1280×800, 1366×768, 1440×900 và 1920×1080; kiểm zoom 125%/150% cho form/bảng, thêm 200% ở màn cần khả năng đọc. Không document tràn, chữ/nút bị che, ô nhập rớt nhãn hoặc popup ra ngoài khung. Kiểm cả overflow bên trong component.
- Logo/font/bảng màu/spacing/status đồng nhất; ảnh không vỡ link, không sai tỷ lệ, có fallback. Chữ đủ đọc và contrast được kiểm cho các cặp màu dùng thực tế.
- Mọi CTA có đích/hành vi đúng hoặc trạng thái chưa khả dụng rõ; không dead button, không `href="#"` trá hình chức năng.
- Bàn phím dùng được; focus nhìn thấy, dialog trả focus, tabs/combobox có ngữ nghĩa; thao tác không mất focus khi record bị ẩn/xóa khỏi kết quả.
- Motion không làm mất click, lệch đường nối, nhảy layout hoặc che nội dung; reduced-motion bỏ chuyển động nhưng giữ đầy đủ trạng thái.
- Không mất draft âm thầm, không ghi nhầm snapshot/record/account, không gửi trùng khi pending; retry không xóa bản nhập.
- Các test cũ phải còn qua trừ test có yêu cầu đã được Duy duyệt thay đổi; không nới assertion/xóa test chỉ để xanh. Thêm test cho mỗi lỗi và mỗi hành vi mới.
- Không reset dữ liệu/cấu hình hiện tại. Không commit/push/deploy hay gửi nội dung cho thành viên khác nếu Duy chưa yêu cầu.

## 8. Ranh giới nghiệp vụ không được đánh đổi để làm đẹp

- Đời đã ghi khác Thế hệ tương đối; quan hệ dựa liên kết cha/mẹ/vợ/chồng, không suy từ tuổi/tên/hôn nhân. Bên nội/bên ngoại không tự fallback sai khi thiếu thông tin.
- Chi/nhánh trong export đã deprecated trong mô hình hiện tại; không tự thêm entity/filter/quyền chi nhánh.
- Manager quản lý nội dung/sự kiện/trang công khai, không được duyệt gia phả hoặc quản trị phân quyền. Contributor/member giữ đúng phạm vi; người gửi không tự duyệt.
- Public DTO riêng, không đưa toàn hồ sơ riêng vào DOM rồi ẩn CSS. QR và ảnh/tài liệu phải giữ đúng disclosure.
- Tài khoản mới không tự có hồ sơ, clan-admin hay workspace của dòng họ khác. Giữ sự thật về yêu cầu tham gia/chờ xử lý.
- Không tự bổ sung subscription/payment/donation, mobile app, realtime, giới hạn 10 tầng hoặc dịch vụ mới chỉ từ hình minh họa cũ. Nếu cần, chốt nghiệp vụ/thiết kế/hợp đồng BE riêng.
- OAuth/email/AI/upload-server/permission/audit/publish Internet chỉ được báo thành công khi dịch vụ thật xác nhận. FE guard không thay bảo mật server.

## 9. Nội dung Duy cần duyệt

1. Hướng “giữ Stitch, hoàn thiện cao cấp hơn”, không redesign sang màu/phong cách khác.
2. Ưu tiên P1 transaction/nháp trước phần motion trang trí.
3. Mẫu 4 màn và control dùng chung có điểm duyệt trước rollout toàn bộ.
4. Các bổ sung UX trong phạm vi hiện tại: giữ ngữ cảnh Back, searchable picker, viewer ảnh, lịch +N, upload từng tệp và trạng thái xử lý thông báo.

Ảnh gia đình cũ được giữ mặc định; bản nguồn chất lượng cao hơn chỉ thay nếu Duy chọn. Các tối ưu dữ liệu lớn và tính năng cần BE là hạng mục có điều kiện, không cam kết giả đã có dịch vụ.

## Hoàn thành lượt lập kế hoạch

- [x] Rà registry/route và các báo cáo kiểm chứng mới nhất.
- [x] Rà nền tảng UI/motion, Home/công khai và giới hạn ảnh.
- [x] Khảo sát read-only từng nhóm module, phân biệt phần đã sửa với ứng viên mới.
- [x] Phân biệt source-confirmed risk, enhancement, stress-test hypothesis và BE dependency.
- [x] Lập thứ tự triển khai, ranh giới nghiệp vụ, kiểm thử và điểm duyệt mẫu.
- [x] Duy duyệt kế hoạch.
- [x] Bắt đầu triển khai sau duyệt.

**Lượt lập kế hoạch không sửa code/UI/runtime/dữ liệu. Đợt triển khai tiếp theo bắt đầu sau phản hồi “oke” của Duy; kết quả nghiệm thu sẽ ghi riêng, không thay số liệu baseline ở trên.**

## Checkpoint triển khai sau duyệt — 13/10/2026

- [x] Lập ma trận 36 nguồn → route/state/role và giới hạn tham chiếu cục bộ.
- [x] Tái hiện và sửa submit lặp sự kiện, editor ghi đè bản nhập khi lưu chậm.
- [x] Bảo vệ nháp dùng chung: Back/điều hướng/reload/đổi nhân sự/đăng xuất; clear sau lưu và theo danh tính.
- [x] Foundation motion token, skeleton dashboard/công khai/gia phả và control giữ nguyên vùng click.
- [x] Mẫu Home/công khai/dashboard/gia phả tại 1280/1366/1440/1920, giữ bảng màu, font, logo và ảnh gia đình.
- [x] Nghiệm thu tích hợp production: 296 unit / 47 file; 188 Chromium đạt, 1 mobile-only skip; typecheck/lint/format/build đạt.
- [ ] Duy duyệt mẫu visual/motion trực tiếp.
- [ ] Rollout nâng cấp UX theo module, stress dữ liệu lớn, baseline visual regression/CI và tối ưu mobile ở các đợt sau.

Chi tiết bằng chứng và phạm vi còn lại: `docs/ui-upgrade-pilot-verification-2026-10-13.md`. Không coi checkpoint này là hoàn thành toàn bộ kế hoạch hoặc kết nối dịch vụ BE.
