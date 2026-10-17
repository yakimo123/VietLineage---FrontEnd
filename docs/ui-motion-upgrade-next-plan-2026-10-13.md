# VietLineage — kế hoạch hoàn thiện UI, chuyển động và trải nghiệm desktop

Ngày: **13/10/2026**. Người phụ trách FE: **Trịnh Nguyễn Bảo Duy**.

Trạng thái: **DUY ĐÃ DUYỆT KẾ HOẠCH — ĐỢT 1–2 ĐÃ KIỂM CHỨNG NGÀY 14/10; CHỜ DUY XEM MẪU TRƯỚC ROLLOUT RỘNG**.

Tài liệu này tiếp nối kế hoạch và mã nguồn hiện tại. Duy đã duyệt bằng phản hồi “oke” sau khi xem bản kế hoạch. Đợt thực thi bắt đầu với kiểm chứng hiện trạng, lỗi ưu tiên và mẫu đại diện; giữ điểm xem mẫu trước khi áp dụng rộng. Kết quả thực thi được ghi riêng với các bằng chứng khảo sát lịch sử bên dưới.

Checkpoint 14/10/2026: [báo cáo đợt 1–2](ui-motion-next-pilot-verification-2026-10-14.md), **337 unit / 53 file**, **237 Chromium đạt / 1 mobile-only skip**, production build/typecheck/lint/format đạt. Đối chiếu mẫu: `http://127.0.0.1:5182/`; website: `http://127.0.0.1:5176/`. Đợt 3–9 vẫn là phần tiếp theo sau điểm xem mẫu.

Checkpoint trước push tiếp theo ngày 14/10: [báo cáo pre-push](pre-push-verification-2026-10-14.md), **351 unit / 55 file**, **256 Chrome production đạt / 4 skip có lý do**, **9/9 API-session response giả không retry**. Bổ sung sửa account race, concurrent form save, quyền RSVP mới nhất, QR pending và contrast; CI desktop/API-session đã chuẩn bị. Không đổi thành đã hoàn tất rollout rộng hoặc dịch vụ BE thật.

Checkpoint tiếp nối sau khi Duy duyệt ngày 14/10: [đợt mẫu role/readability](role-readability-pilot-verification-2026-10-14.md), **354 unit / 56 file**, **280 Chrome production đạt / 4 skip**, retries=0; [ma trận quyền từ source](role-capability-matrix-2026-10-14.md) và [baseline laptop mới](desktop-visual-baseline-2026-10-14.md). Bổ sung nhận diện account/role, mẫu profile/form, sửa reflow CSS zoom 200% và focus menu. Mẫu mới tại `http://127.0.0.1:5183/`; tiếp tục giữ điểm duyệt mẫu trước rollout rộng/console nền tảng.

## 1. Kết quả cần đạt

Hoàn thiện VietLineage thành một website có hành trình liền mạch: mở vào Home, đăng ký/đăng nhập, tham gia dòng họ, xem gia phả và hồ sơ, gửi/duyệt đề xuất theo quyền, tham dự sự kiện, quản lý tư liệu và xem nội dung công khai. Mọi thao tác có trạng thái rõ, giữ đúng dữ liệu và ngữ cảnh người dùng.

Nâng chất lượng bằng phân cấp nội dung, độ dễ đọc, khoảng cách, bố cục, hình ảnh và phản hồi tương tác. Chuyển động hỗ trợ thao tác và cảm giác liền mạch; nhận diện và bố cục Stitch đã chốt là nền tảng.

**Phạm vi:** toàn bộ 36 ID màn hình nguồn, các biến thể theo tài khoản/quyền, popup, form, trạng thái lỗi/loading/empty/pending và hành trình liên module. Tập trung desktop; giữ responsive đang có, tối ưu mobile riêng ở đợt sau. FE tiếp tục dùng adapter local/mock để phát triển khi BE chưa cung cấp hợp đồng.

## 2. Căn cứ và trạng thái thực tế

- Nguồn tham chiếu cục bộ: `C:/Users/USER/Documents/CAP/_stitch_fe_reference_20261002/stitch_vietlineage_conceptual_ui`, gắn với dự án Stitch `6034398844746350822`.
- [Ma trận 36 màn hình](ui-upgrade-screen-matrix-2026-10-13.md) đã có route/state tương ứng. Có route không đồng nghĩa đã nghiệm thu mọi trạng thái hoặc khớp từng pixel.
- Export có 36 HTML và 37 tệp tên `screen.png`; 35 tệp PNG là placeholder 28 byte. Đối chiếu composition từ HTML và ảnh hợp lệ/ảnh Duy cung cấp; cần ghi rõ phiên bản nguồn của mỗi màn. Lượt này chưa đối chiếu dự án Stitch live mới.
- Đã đọc kiến trúc, handoff, các báo cáo pilot; khảo sát token/shared UI, điều hướng, Home/công khai/gia phả, tài khoản, thành viên, sự kiện, tư liệu và quản trị.
- Đã xem ảnh pilot lịch sử Home, dòng họ công khai và cây gia phả ở 1440 px. Các ảnh đó có điểm nhấn vàng và đường nối cha/mẹ–con nhất quán trong trạng thái được chụp; không dùng chúng để kết luận toàn bộ ứng dụng hiện tại hết lỗi.
- Baseline lịch sử trong tài liệu bàn giao tài khoản cục bộ (không đưa lên Git vì có link cuộc chat): **325 unit tests / 51 file**, **221 Chromium đạt / 1 ca mobile-only bỏ qua**, typecheck/lint/format/build đạt. Đã đọc `.last-run.json` của đợt production với trạng thái passed. **Chưa chạy lại tests trong lượt lập kế hoạch này.** Các kết quả kỹ thuật tiếp nối được lưu ở [báo cáo 14/10](ui-motion-next-pilot-verification-2026-10-14.md).
- Độ tin cậy form, chống gửi lặp, bảo vệ ghi chú phê duyệt, trạng thái query phụ, thông báo và profile tabs đã được sửa ở đợt trước. Tiếp tục kiểm hồi quy, không ghi lại là lỗi mới.

## 3. Những quyết định thiết kế giữ xuyên suốt

| Thành phần          | Hướng hoàn thiện                                                                                                                                                       |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nhận diện           | Logo gốc, chữ VietLineage và tagline dùng chung; Be Vietnam Pro phục vụ cục bộ.                                                                                        |
| Màu                 | Xanh rừng `#012D1D`, vàng di sản `#C6922E`, vàng sáng `#F4D58D`, nền kem `#F5F0E6`, surface `#FBF8F1`; chữ vàng nhỏ dùng tone đậm dễ đọc.                              |
| Vai trò màu         | Xanh cho hành động chính; vàng cho điểm nhấn di sản, mốc và trạng thái cần chú ý; màu thành công/lỗi độc lập. Trang công khai giữ dải đỏ sơn son phù hợp nguồn.        |
| Hình ảnh            | Giữ hình gia đình đã chọn. Ảnh nghi lễ nằm trong thư viện hoặc sự kiện có tư liệu tương ứng; không thay chân dung cá nhân bằng ảnh nghi lễ, không dùng ảnh có mặt Duy. |
| Bố cục              | Giữ cấu trúc Stitch, nâng phân cấp tiêu đề/CTA, nhịp khoảng trắng, độ thẳng hàng của toolbar/form/table, tỷ lệ ảnh. Thay đổi bố cục lớn phải có mẫu trước–sau.         |
| Chữ và mật độ       | Nội dung chính khoảng 14–16 px; metadata có ý nghĩa dễ đọc; xét riêng caption trang trí. Tên dài có cách xem đủ và các giá trị số/ngày căn ổn định.                    |
| Control             | Chuẩn hóa kích thước, radius, border, shadow, icon, focus và trạng thái hover/pressed/disabled/pending/error theo token.                                               |
| Cấu hình người dùng | Màu, section, ảnh và nội dung đã áp dụng ở trang dòng họ không bị mẫu mặc định ghi đè.                                                                                 |

Ảnh gia đình nguồn cũ chỉ 512 × 279 px, nên phóng lớn có giới hạn độ nét. Giữ ảnh đúng yêu cầu; chỉ thay nguồn chất lượng hơn khi có ảnh phù hợp được Duy chọn.

## 4. Backlog đã xác định từ source

**Xác nhận từ source** là hành vi/khoảng trống đã đọc được; bug cần có ca tái hiện runtime trước khi sửa và nghiệm thu. **Cần kiểm chứng** là ứng viên khảo sát, không phải kết luận màn đang lỗi.

| Ưu tiên           | Vấn đề hoặc nâng cấp                                                         | Căn cứ                                                                                                         | Kết quả cần đạt                                                                                                                                                     |
| ----------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1                | Tư liệu sự kiện đang gắn mặc định không theo dữ liệu của sự kiện             | `EventDetailPage.tsx` tạo gallery từ bất kỳ `event.image` rồi thêm `ceremony-02/03` và nhãn nghi lễ.           | Cuộc họp/sự kiện mới không tự có ảnh tế lễ; gallery đọc đúng record/attachment; ảnh minh họa chỉ ở fixture tương ứng.                                               |
| P1                | Bản nhập yêu cầu tham gia chưa tích hợp guard chung                          | `JoinPage.tsx`, `ClanJoinPage.tsx` chưa dùng `useUnsavedChanges`.                                              | Back/sidebar/đóng dialog/reload được bảo vệ đúng phần dirty; Stay giữ dữ liệu; pending/error/account change có hành vi rõ. Không chặn chỉ vì nhập từ khóa tìm kiếm. |
| P2                | Quay từ detail về list mất bộ lọc và vị trí                                  | `MembersPage.tsx`, `EventsPage.tsx` giữ view/filter/month bằng state mặc định; nút Back về route list cố định. | Giữ bộ lọc, tháng/view, scroll và focus khi quay lại; direct link có fallback an toàn.                                                                              |
| P2                | Chọn thành viên trong danh sách lớn còn khó                                  | Native select ở gia phả/tra cứu/người tham dự.                                                                 | Tìm tên/mã/có–không dấu, phân biệt tên trùng bằng ID và metadata; dùng bàn phím và không có kết quả rõ.                                                             |
| P2                | Lịch ngày nhiều sự kiện có thể kéo chiều cao quá mức                         | `EventsPage.tsx` render mọi chip trong ngày.                                                                   | Hiện 2–3 chip và `+N` mở danh sách đầy đủ; kiểm sự kiện nhiều ngày và tên dài.                                                                                      |
| P2                | Viewer tư liệu còn cơ bản                                                    | Thư viện hiển thị một ảnh; PDF có tải để xem, event viewer một ảnh.                                            | Fit/zoom/reset, trước–sau theo tập kết quả đang xem; PDF preview/open/download fallback; ảnh lỗi có phản hồi.                                                       |
| P2                | Batch upload phản hồi gộp, retry chưa theo từng tệp                          | `HeritagePage.tsx` gộp tệp bỏ qua và dừng khi storage lỗi; file thành công trước đó đã được giữ.               | Từng tệp có tên/trạng thái/lỗi; retry tệp lỗi/chưa xử lý, giữ thành công, không tạo bản trùng khi retry.                                                            |
| P2 cần kiểm chứng | Chữ nhỏ, nội dung dài, palette tùy chỉnh ở shell và animation chưa đồng nhất | Nhiều rule metadata 9–11 px; CSS Home/công khai có lớp override và shell màu riêng.                            | Rà computed styles và ảnh thật ở zoom; hợp nhất selector đang chạm; custom palette theo chủ ý và motion theo token.                                                 |
| P3 theo số đo     | Khả năng dùng khi dữ liệu nhiều                                              | Cây/tra cứu/list cần đo với 100/500/1.000 record.                                                              | Có số đo trước–sau; chọn paging/index/memo/virtualization theo kết quả, không làm lệch quan hệ/focus.                                                               |
| Quality gate      | CI chưa có kiểm tra trình duyệt/visual                                       | `.github/workflows/ci.yml` đang chạy static/unit/build.                                                        | Browser smoke phù hợp và ảnh/trace khi lỗi; visual baseline được duyệt trước khi khóa.                                                                              |

Danh mục này cập nhật phần còn lại của B05–B15 trong [kế hoạch trước](../ui-upgrade-rollout-plan-2026-10-13.md), bổ sung gallery đúng sự kiện và guard cho form tham gia công khai. B01–B04, B06 và B12 đã có cải tiến trước đó: giữ regression thay vì làm lại.

## 5. Thứ tự thực hiện sau khi Duy duyệt

### Đợt 1 — Khóa nguồn đối chiếu và tái kiểm tra hiện trạng

- Dùng ma trận 36 màn có sẵn; thêm trạng thái áp dụng và nguồn tham chiếu cho từng màn.
- Chụp hiện trạng Home/công khai/dashboard/tree và mẫu form/table/dialog/profile tại 1280, 1366, 1440, 1920 px; kiểm đầu/giữa/cuối và popup.
- Phân loại: lỗi chức năng/hiển thị đã tái hiện; khác thiết kế nguồn; nâng cấp trải nghiệm; phần cần BE. Ghi ưu tiên và ca kiểm chứng.
- Tái hiện gallery sai loại sự kiện và bản nhập Join bị bỏ khi rời trước khi sửa. Chạy baseline phù hợp để biết lỗi hiện có.

**Bàn giao:** bảng vấn đề có ảnh/steps và trạng thái chính xác; baseline hiện tại riêng với báo cáo lịch sử.

### Đợt 2 — Hoàn thiện bộ mẫu UI và motion để Duy xem

- Chuẩn hóa token spacing, typography, control, border/shadow và layer khi cần; cập nhật thành phần dùng chung có test hồi quy.
- Hoàn thiện mẫu Home, dòng họ công khai, dashboard, tree, profile tabs, form, bảng dài và review dialog.
- Tăng cảm giác cao cấp bằng nhịp đọc, điểm vàng đúng vị trí, ảnh có tỷ lệ ổn định, trạng thái chọn rõ và chuyển động nhất quán.
- Xem trước–sau ở 1440/1920 và laptop 1280/1366; xem chuyển động trực tiếp, focus/keyboard và reduced-motion.

**Điểm duyệt visual:** Duy xem mẫu trước khi phong cách mới được áp dụng rộng. Duy duyệt kế hoạch không tự động đồng nghĩa đã duyệt mọi mẫu UI.

### Đợt 3 — Hoàn thiện Home, dòng họ công khai và dashboard

- Home: header/hero/CTA, ảnh gia đình, feature sections, hướng dẫn, slider so sánh và footer thống nhất; ảnh chậm/hỏng có fallback; anchor không bị header che.
- Công khai: typography hero, lịch sử, sơ đồ công khai, sự kiện và gallery; section ẩn/đổi thứ tự không tạo nav chết; custom palette và ảnh được áp dụng đúng.
- Dashboard: số liệu theo nguồn và vai trò; loading/empty/error/cache rõ; CTA dẫn đúng quyền và đúng record.

**Đạt khi:** xem toàn trang không có chữ/ảnh/nút bị che; cold-load/hash/Back đúng; dữ liệu công khai không lấy private DTO.

### Đợt 4 — Hoàn thiện tài khoản và tham gia dòng họ

- Đồng bộ auth logo/font/form, checklist mật khẩu, validation và focus lỗi đầu; giữ `returnTo` đúng.
- Đăng ký → Join, đăng nhập/đăng xuất/hết phiên theo identity; Google/Facebook có handoff/cancel/error/unavailable đúng trạng thái.
- Guard phần yêu cầu tham gia/tạo dòng họ chưa gửi; kết quả mã mời/tìm kiếm dẫn focus/scroll có chủ ý.
- Phân biệt mã hợp lệ, yêu cầu đang chờ và membership đã có; tài khoản mới không tự mượn hồ sơ hoặc có quyền admin.

**Đạt khi:** không mất yêu cầu đang nhập, không ghi nhầm account, lỗi giữ dữ liệu; trường hợp chưa có dịch vụ thể hiện đúng. Luồng duyệt/liên kết membership thật chốt với BE.

### Đợt 5 — Hoàn thiện thành viên, gia phả, tra cứu và QR

- Giữ context list → detail → Back; table/grid, tên dài, timeline và form rõ; tiếp tục bảo vệ draft/ảnh/lý do/minh chứng.
- Làm picker tìm tên/mã/không dấu; hiển thị đủ thông tin phân biệt trùng tên, keyboard/no-results/reset.
- Cây: kiểm đường huyết thống/hôn phối, cha/mẹ đơn, gia đình không cân, record thiếu liên kết, focus/fit/zoom/pan và detail panel.
- Tra cứu: giữ nút đổi giữa quan hệ hai người và Đời & Thế hệ; mốc, bên nội/ngoại, đảo hai người và dữ liệu thiếu rõ.
- QR/public: copy/tải/in, tắt/tạo lại liên kết và trường công khai đúng quyền.

**Đạt khi:** geometry regression sau mọi thay đổi font/card/spacing; đề xuất chưa duyệt không thay cây; Back/Forward/reload đúng; public không lộ dữ liệu riêng.

### Đợt 6 — Hoàn thiện sự kiện và người tham dự

- Sửa gallery lấy đúng tư liệu sự kiện, metadata và nguồn ảnh; giữ hình lễ đẹp ở sự kiện lễ tương ứng.
- Giữ tháng/filter/view khi trở về lịch; thêm `+N` cho ngày đông sự kiện với danh sách dùng được bằng bàn phím.
- Đồng bộ date hero, card và lịch theo cùng ngày/giờ/trạng thái; all-day/multi-day đúng quy tắc hiện có.
- Form, agenda, tài liệu, RSVP và bảng người tham dự có pending/saved/error/conflict rõ; số chờ phản hồi vàng, xác nhận xanh.

**Đạt khi:** 10 sự kiện/ngày, tên dài, sự kiện qua tháng, lưu lặp, reload/back, chỉnh đồng thời và RSVP không gây sai dữ liệu; form vẫn giữ snapshot khi lỗi.

### Đợt 7 — Hoàn thiện thư viện, tài liệu và UI phục hồi ảnh

- Grid ảnh ổn định, tên file/metadata đọc đủ, loading/error ảnh rõ; sự kiện và thư viện dùng viewer chung ở phần phù hợp.
- Viewer fit/zoom/reset/trước–sau, keyboard/Escape và trả focus; PDF native preview hoặc mở/tải fallback.
- Batch upload có trạng thái từng tệp và tiến độ theo số tệp thực sự xử lý; retry chỉ phần còn lại, chống trùng; quota/decode/reload và cleanup URL.
- AI giữ cài đặt, consent và trạng thái thật; lựa chọn lưu kết quả/visibility đúng contract và quyền khi có service.

**Đạt khi:** batch lẫn file tốt/hỏng/quá cỡ/quota giữ được file đã thành công; lỗi có cách thử lại; file cá nhân không bị tự công khai.

### Đợt 8 — Hoàn thiện quản trị, thông báo và riêng tư

- Bảng quyền/phê duyệt/hoạt động có mật độ dễ đọc, tên/ghi chú dài, tìm/lọc/sắp xếp và scroll nội bộ rõ.
- Review drawer/dialog giữ note, focus và trạng thái quyết định; independent reviewer và stale-version regression.
- Editor công khai giữ draft/apply/public, ảnh/style/section và lỗi validation đúng; số liệu phụ không giả thành 0 khi chưa tải.
- Thông báo giữ read-state/feedback/retry, lọc và điều hướng record theo quyền; cài đặt dirty/saving/failed/saved rõ.
- Chức vụ ban liên lạc, quyền hệ thống, đã đọc thông báo và hoàn tất công việc được diễn đạt riêng.

**Đạt khi:** reviewer không tự duyệt, manager không quản trị gia phả, lỗi lưu không mất nhập, đổi phiên/quyền không lộ dữ liệu cũ; export nói đúng nguồn dữ liệu.

### Đợt 9 — Nghiệm thu chéo, quy mô và CI desktop

- Chạy hành trình liên module trong mục 7, test source/asset/overflow và kiểm trực quan mọi màn/trạng thái áp dụng.
- Đo 100/500/1.000 hồ sơ, bảng lớn, lịch đông sự kiện, upload hỗn hợp và ảnh nặng; ghi máy/browser/fixture và thời gian/render trước–sau.
- Tối ưu đoạn gây chậm theo số đo; kiểm chunk/ảnh/font/layout shift và transition dưới tải.
- Chạy typecheck/lint/format/unit/build và Chromium trên production preview; giữ regression hiện có.
- Khóa screenshot đã Duy duyệt, thêm browser/visual CI phù hợp; lưu screenshot/trace khi lỗi. Baseline không tự cập nhật để che sai khác.

**Bàn giao:** báo cáo desktop, ảnh trước–sau, ca kiểm thử đã chạy, lỗi còn lại, dependency BE và hướng dẫn chạy. Không cộng số test lịch sử thành kết quả mới.

## 6. Chuyển động cụ thể

| Vùng                  | Hiệu ứng dự kiến                                               | Kiểm soát                                                                                       |
| --------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Button/link/switch    | Màu/viền/shadow phản hồi khoảng 160 ms; icon nhẹ khi phù hợp   | Vùng click không dịch, click đầu hoạt động, focus rõ.                                           |
| Tab/filter/picker     | Indicator và chuyển trạng thái khoảng 180 ms                   | Giữ focus/scroll; danh sách ổn định; selected không chỉ phân biệt bằng màu.                     |
| Workspace             | Fade nội dung khoảng 220 ms, shell giữ ổn định                 | Route không chờ animation; loading theo khối dữ liệu thật.                                      |
| Dialog/popover/viewer | Fade khoảng 180 ms; backdrop vừa đủ                            | Escape/Tab/trả focus và transaction/pending hoạt động đúng.                                     |
| Home/công khai        | Reveal một lần khoảng 520 ms, stagger có giới hạn; artwork nhẹ | CTA đứng yên; nội dung hiện được nếu effect không chạy; anchor không lệch.                      |
| Gallery               | Ảnh decode xong fade ngắn, hover ảnh nhẹ trong khung cố định   | Không che nhãn/tạo layout shift, reduced-motion tắt phần không thiết yếu.                       |
| Gia phả               | Tô sáng card/đường và panel, đổi màu/opacity nhẹ               | Không animate vị trí/kích thước/transform node hoặc container port; pan/zoom chỉ theo thao tác. |
| Lưu/tải tệp           | Feedback cạnh thao tác và trạng thái theo dữ liệu thật         | Không dựng tiến độ, kết quả AI hoặc success dịch vụ giả.                                        |

Ưu tiên CSS và cơ chế motion đang có. Chỉ thêm thư viện nếu có nhu cầu cụ thể và chứng minh lợi ích. Kiểm cả lúc animation đang chạy; ảnh tĩnh không chứng minh chuyển động mượt.

## 7. Nghiệp vụ và hành trình phải kiểm hồi quy

- Guest → Home/công khai → đăng ký/đăng nhập → Join → workspace đúng quyền. Pending request không tự trở thành membership được duyệt.
- Member sửa hồ sơ liên kết → đề xuất → admin khác duyệt → profile/tree cập nhật đồng nhất. Contributor/manager/admin giữ đúng phạm vi.
- Đời thứ là ordinal đã lưu; Thế hệ là tương đối theo mốc và liên kết huyết thống. Hôn phối không đổi cấp huyết thống; dữ liệu thiếu phải báo thiếu, không suy từ tên/tuổi.
- Sự kiện → tư liệu đúng sự kiện → RSVP → bảng người tham dự; response/draft/publication và state lỗi đúng.
- Library → xem/upload/retry → reload; scope account và privacy giữ đúng.
- Editor → lưu draft → apply → trang công khai; QR/public projection/visibility theo model hiện có.
- Notification → nội dung có quyền → read feedback/retry; đọc không đồng nghĩa xử lý đề xuất.
- Đổi account/hết phiên/Back/Forward/refresh/tab khác/offline không làm lộ nhập cũ hoặc ghi đè snapshot mới.

Chi/nhánh deprecated, giới hạn 10 tầng, payment/donation/subscription và mobile app không tự thêm từ slide/export cũ. Nghiệp vụ mới được ghi riêng để Duy/nhóm chốt trước.

## 8. Kiến trúc triển khai

- Giữ React + TypeScript + Vite; `app` ghép route/provider/layout, `features` sở hữu nghiệp vụ, `shared` chứa UI/token/tiện ích dùng chung, repository tách adapter local/API.
- React Query quản lý dữ liệu async; React Hook Form/Zod quản lý form/validation; state tạm giữ trong feature. Không tạo store toàn cục trùng dữ liệu hiện có.
- Context filter/view/month không nhạy cảm dùng URL whitelist khi phù hợp; tìm kiếm/scroll tạm theo history/tab/account. Không tự đưa nội dung form, minh chứng hoặc file vào URL.
- Combobox/viewer/feedback chỉ tách dùng chung phần thực sự chung; quyền và quan hệ gia đình ở feature.
- Tách component/page/CSS dài theo trách nhiệm khi chạm module. Hợp nhất override và fixed colors có kiểm chứng; không đổi toàn bộ cấu trúc dự án trong đợt UI.
- Giữ worktree đang có thay đổi; sửa theo scope, format tệp chạm tới. Không reset dữ liệu hay giải nén snapshot đè lên repo.

## 9. Tiêu chí nghiệm thu

1. Mỗi ID nguồn được kiểm đúng vai trò/biến thể và các trạng thái áp dụng: normal, long, empty, loading, error, pending, saved, permission denied.
2. Desktop **1280×800, 1366×768, 1440×900, 1920×1080**; zoom **125/150%**, **200%** ở form/bảng cần đọc. Có thể reflow/cuộn nội bộ có chủ ý nhưng không mất thao tác/thông tin.
3. Kiểm đầu/giữa/cuối, popup, dropdown và sidebar; không lỗi ảnh/font, che CTA, cắt nhãn, tràn document; kiểm contrast ở cặp màu thực dùng.
4. Keyboard/focus/Tab/Arrow/Enter/Escape dùng được và trả focus hợp lý; reduced-motion vẫn hiện đủ nội dung.
5. Tree geometry không lệch sau font/resize/zoom/pan/card changes; fixture cha mẹ đơn, gia đình không cân/tên dài được kiểm.
6. Lỗi reliability có ca tái hiện thất bại trước sửa và đạt sau sửa; kiểm anti-duplicate, snapshot/retry/quota/conflict/account scope.
7. Tests theo phạm vi thay đổi đạt; cuối đợt production Chromium toàn bộ đạt với skip có lý do. UI thực và motion được xem thêm, không chỉ chạy build.
8. Duy đã duyệt mẫu/ảnh baseline và nhận báo cáo theo đợt. Kết quả local/mock được ghi đúng phạm vi.

## 10. Phần cần BE và cách tiếp tục ngay

Theo thông tin hiện có, nhóm chưa cung cấp Swagger/OpenAPI và cấu hình OAuth. FE vẫn hoàn thiện đầy đủ layout, state, validation, interaction và adapter boundary trong các đợt trên.

Để nghiệm thu dịch vụ thật, cần chốt với BE: session/auth và lỗi trường, membership/link profile, permission/audit/version/idempotency, public DTO/QR revocation, event/attendance, upload/signed URL, OAuth ID/redirect/callback, email/notification và AI consent/job/result. Chi tiết trong [backend-handoff.md](backend-handoff.md). Đây là dependency tích hợp, không cản việc hoàn thiện UI desktop.

**Thứ tự sau khi duyệt:** Đợt 1 khảo sát runtime → sửa lỗi ưu tiên đã chứng minh → Đợt 2 mẫu visual/motion → Duy xem mẫu → Đợt 3–8 theo module → Đợt 9 nghiệm thu. Mỗi đợt có kết quả riêng để Duy xem và chỉnh hướng khi cần.
