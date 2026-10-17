# Kế hoạch rà soát và nâng cấp toàn bộ FE — bản tiếp nối để Duy duyệt

Ngày: **13/10/2026**. Trạng thái: **DUY ĐÃ DUYỆT — ĐANG TRIỂN KHAI ĐỢT A; MẪU VISUAL CÓ ĐIỂM DUYỆT RIÊNG**.

Lượt lập kế hoạch chỉ đọc và tạo tài liệu. Sau phản hồi “oke thực thi”, Duy đã duyệt triển khai các đợt dưới đây; vẫn giữ điểm dừng duyệt mẫu trước rollout. Kết quả mới sẽ được ghi riêng, không thay baseline lịch sử.

## 1. Mục tiêu và căn cứ

Hoàn thiện một frontend đồ án có thể dùng theo hành trình sản phẩm, mở vào Home, mọi chức năng có trạng thái rõ, không phải bộ trang demo rời rạc. Ưu tiên desktop. Nâng chất lượng hoàn thiện theo Stitch, không tự đổi nhận diện hoặc mở rộng nghiệp vụ.

Đã đọc kế hoạch/báo cáo pilot, route registry, kiến trúc và handoff BE; khảo sát source theo ba nhóm: thành viên/gia phả, sự kiện/thư viện, tài khoản/quản trị/thông báo. Root đối chiếu shared UI, Home/công khai/dashboard, token, CI và tổng hợp. `app-builder` giữ bước khảo sát → kế hoạch → duyệt → triển khai → kiểm thử → xem kết quả.

Nguồn kiểm soát: HTML Stitch export cục bộ và ảnh Duy cung cấp. Registry có **36 ID nguồn**, một số dùng chung component với state khác. Phần lớn PNG export là placeholder; không có đối chiếu Stitch live mới ở lượt này. Vì vậy không tuyên bố “đã giống 100% từng pixel” hoặc “mọi màn đã không còn lỗi”. Nếu có export mới, đối chiếu và khóa phiên bản trước rollout.

Baseline gần nhất từ báo cáo đã có: **296 unit / 47 file; 188 Chromium đạt, 1 mobile-only skip**, build/typecheck/lint/format đạt. Đã đọc lại `.last-run.json` production có `status: passed`. Đây là kết quả đợt trước, **không phải chạy mới trong lượt lập kế hoạch**.

Tài liệu liên quan: `docs/ui-upgrade-screen-matrix-2026-10-13.md`, `docs/ui-upgrade-pilot-verification-2026-10-13.md`, `docs/frontend-architecture.md`, `docs/backend-handoff.md`.

## 2. Phần đã làm phải giữ, không làm lại như lỗi tồn đọng

- Hình gia đình cũ, logo gốc và local Be Vietnam Pro; màu xanh–vàng–kem đã khôi phục.
- Đường nối gia phả đo theo port/union, fit/zoom/pan, hồi quy resize/tên dài/cha mẹ đơn/Back–Forward.
- Khóa transaction sự kiện và editor công khai, chống submit lặp đã tái hiện; guard chung cho các form đã tích hợp.
- Guard phân quyền khi đổi người/bộ lọc; riêng tư và form thành viên; đăng xuất hỏi trước khi xóa phiên, scope theo danh tính.
- Validation/focus, image decode/cancel/race, retry, draft/apply/public tách biệt.
- Motion token, skeleton mẫu, reduced-motion, vùng click đứng yên và reveal một lần.
- Manager không có quyền quản trị gia phả; reviewer độc lập; projection public không chứa DTO riêng tư.

Bộ mẫu Home/công khai/dashboard/gia phả **chưa được coi là Duy đã duyệt visual** chỉ vì tiếp tục yêu cầu khảo sát. Có thể chỉnh mẫu theo hướng ở mục 3 rồi trình lại; chưa lan UI mới toàn dự án.

## 3. Hướng thẩm mỹ để duyệt

**Di sản Việt hiện đại, trang trọng nhưng dễ dùng**. Trang công khai có cảm xúc; workspace sạch, phân cấp rõ và phù hợp thành viên lớn tuổi.

### Khóa nhận diện

- Xanh rừng `#012D1D`, vàng trang trí `#C6922E`, vàng sáng `#F4D58D`, nền kem `#F5F0E6`, surface `#FBF8F1`; chữ vàng nhỏ `#885B25`. Đỏ sơn son chỉ tại vùng di sản đang phù hợp.
- Vàng có vai trò: mốc gia phả, ngày tưởng niệm, lựa chọn/điểm nhấn di sản; xanh cho hành động chính. Không biến mọi nút thành vàng hoặc phủ gradient/glass toàn bộ web.
- Logo, chữ VietLineage, tagline và font thống nhất. Không thay ảnh gia đình, dùng ảnh có mặt Duy, hoặc kéo giãn nguồn nhỏ rồi gọi là ảnh chất lượng cao.
- Giữ bố cục nguồn Stitch. Thay đổi đáng kể vị trí/chức năng/kích thước khối phải có mẫu trước–sau để duyệt.

### Nâng độ hoàn thiện, không chỉ thêm hiệu ứng

- Chuẩn hóa spacing, chiều cao control, radius, mức shadow, z-index và typography bằng token; không global override làm đổi hàng loạt màn ngoài ý muốn.
- Chữ nội dung chính mục tiêu 14–16px; trường nhập/nhãn phù hợp mật độ. Rà chữ 9–11px ở bảng/quyền/metadata để tăng có chọn lọc; caption trang trí không bị phóng to đồng loạt.
- Căn toolbar, hàng bảng, icon và CTA; dùng số tabular cho số liệu. Tên dài có cách xem đủ, không chỉ cắt mất thông tin.
- Shared control có default/hover/focus/pressed/disabled/pending/error rõ. Lỗi cạnh trường/thao tác; empty state có hướng khôi phục; spinner không thay mọi loại loading.
- Giảm blur vùng lớn nếu đo thấy nặng; không animate blur/backdrop-filter hoặc thêm will-change thường trực.

## 4. Backlog từ khảo sát hiện tại

**S** = khoảng trống xác nhận từ source, chưa đồng nghĩa đã tái hiện lỗi runtime. **R** = rủi ro cần test trước khi sửa. **U** = nâng cấp trải nghiệm/hiển thị, không gọi màn hiện tại bị hỏng.

| ID / ưu tiên          | Loại / căn cứ source                                                                                                                    | Phạm vi đề xuất                                                                                        | Tiêu chí đạt                                                                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| B01 / P1              | S — `NotificationsPage.tsx:28–30` có dirty nhưng chưa đăng ký guard                                                                     | Tích hợp guard cho cài đặt thông báo; clean sau lưu, pending giữ snapshot                              | Stay giữ toggle; Discard mới rời; lưu lỗi giữ nhập; mở notification/Privacy không bỏ nháp âm thầm; account đổi không lộ lựa chọn cũ           |
| B02 / P1              | S — `ApprovalsPage.tsx:56,451,533` giữ reason cục bộ và đóng trực tiếp                                                                  | Xác nhận trước bỏ ghi chú/quyết định chưa gửi khi Cancel/Escape/backdrop/route                         | Ở lại giữ note và focus; duyệt thành công đóng sạch; pending không gửi lặp; không tự duyệt                                                    |
| B03 / P1              | S — `AdministrationPage.tsx:54,66`, `ActivityPage.tsx:183` dùng array rỗng/0 khi query phụ chưa xong                                    | Widget có loading/unavailable/retry riêng, không đánh đồng thiếu dữ liệu với 0                         | Delay/error query thành viên/đề xuất không hiện số 0 như kết quả đầy đủ; phần có dữ liệu vẫn dùng được; export cần dữ liệu thì chờ/giải thích |
| B04 / P1 cần tái hiện | R — create/edit dựa pending state (`MemberCreatePage.tsx:68`, `MemberEditPage.tsx:151`); personal submit `:66` chưa early pending check | Test submit nhiều lần trong cùng tick/offline; chỉ thêm synchronous lock nếu chứng minh thiếu          | Ba dispatch chỉ một create/decision; lỗi giữ ảnh/lý do và retry; không dùng bug sự kiện đã sửa để khẳng định member đang lỗi                  |
| B05 / P2              | S — `MembersPage.tsx:14–18`, `MemberDetailPage.tsx:73`; `EventsPage.tsx:224–228`, `EventDetailPage.tsx:338`                             | Giữ view/bộ lọc/tháng/scroll/focus khi list → detail → Back; áp dụng tiếp cho album/restore và tra cứu | Nút Back và browser Back trả đúng context; direct link có fallback; query không hợp lệ được chuẩn hóa; return URL chỉ nội bộ                  |
| B06 / P2              | S — `MemberDetailPage.tsx:167–184` là nav/buttons cho nội dung thay tại chỗ                                                             | Tablist/tab/tabpanel, IDs, roving focus, Arrow/Home/End; tab được giữ hợp lý                           | Bàn phím/screen reader đúng panel; đổi người không giữ tab sai; reduced-motion không animation                                                |
| B07 / P2              | U — native selects ở `GenealogyPage.tsx:122–135`, `RelationshipPage.tsx:41–54`, participants `:296–310`                                 | Picker tên/mã/có–không dấu, avatar/ID/đời phân biệt tên trùng                                          | Arrow/Enter/Escape, no-results/reset, chọn đúng ID trong 100/500/1.000 hồ sơ; không lấy quy tắc hôn phối áp vào picker tra cứu                |
| B08 / P2              | S/U — `EventsPage.tsx:187` render toàn bộ chip; min-height ở `events.css:285`                                                           | 2–3 chip/ngày và +N mở danh sách; nhãn bắt đầu/tiếp diễn/kết thúc                                      | 10 event/ngày mở được hết, tên dài/zoom không che CTA; giữ overlap end-exclusive đã đúng ở `event-utils.ts:83–87`                             |
| B09 / P2              | S/U — viewer ở `HeritagePage.tsx:623–637`, `EventDetailPage.tsx:84,589–593`                                                             | Viewer ảnh fit/zoom/reset/trước–sau theo kết quả lọc; PDF mở/native preview + tải fallback             | Ảnh ngang/dọc/hỏng, file không đọc được; keyboard/Escape/focus return; không gửi file riêng sang dịch vụ ngoài                                |
| B10 / P2              | S — `HeritagePage.tsx:166–240,367` batch feedback gộp                                                                                   | Trạng thái và lỗi từng tệp, N/M xử lý thật; retry chỉ tệp lỗi                                          | Batch tốt/hỏng/quá cỡ/quota giữa chừng giữ file thành công, không trùng khi retry, cleanup URL; giữ giới hạn hiện có                          |
| B11 / P2              | S/U — `JoinPage.tsx:47–48` request chưa có guard; kết quả dưới form                                                                     | Bảo vệ request đã nhập; dẫn focus/scroll tới kết quả sau submit có chủ ý                               | Không giật focus khi gõ; biết mã sai/không có kết quả/chờ; Stay giữ form; không tự gắn hồ sơ/cấp admin                                        |
| B12 / P2 cần tái hiện | R — `NotificationsPage.tsx:126–130` chờ mark-read rồi mới điều hướng                                                                    | Test offline/paused mark-read; cân nhắc tách mở đích có quyền khỏi lưu read-state                      | Vẫn mở được nội dung nếu ghi read bị treo, báo lỗi thật; dirty prefs vẫn xác nhận; mutation không chạy cho account khác                       |
| B13 / P2              | U — chữ nhỏ ở `genealogy.css:326–337,447–452,800–808`, `administration.css:508,541,556`, metadata Home/public/dashboard                 | Readability, bảng/toolbar dài, focus và loading theo module; rollout token                             | 1280–1920 và zoom125/150/200%; không mất nhãn/CTA; cuộn nội bộ có chủ ý và dùng bàn phím được; không mặc định là mọi chữ nhỏ đều lỗi          |
| B14 / P3 có điều kiện | R — quét danh sách trong `family-tree.ts:45,54`; đo nhiều DOM card ở `FamilyTree.tsx`; list render toàn bộ                              | Benchmark trước khi index/memo/paging/virtualization; kiểm bundle/ảnh/font/layout shift                | Có số đo và cấu hình máy/browser; không rơi node/quan hệ/focus; geometry không lệch. Chưa tự đặt limit tầng hoặc thay thư viện                |
| B15 / quality gate    | S — `.github/workflows/ci.yml` chưa có E2E/visual job                                                                                   | Sau mẫu duyệt mới tạo golden; thêm browser CI chọn lọc rồi full phù hợp tài nguyên                     | CI lưu screenshot/trace; không auto-update baseline che lỗi; snapshot ổn định và test motion riêng                                            |

B01–B04 là ưu tiên kiểm chứng/độ tin cậy, không phải thêm nghiệp vụ. Không sửa trong lượt lập kế hoạch. Các số dòng là vị trí khảo sát và có thể dịch sau refactor.

## 5. Phạm vi hoàn thiện từng nhóm màn

### Home, dòng họ công khai, dashboard

- Tinh chỉnh nhịp đọc, CTA, khoảng trắng, hình khối và điểm vàng trên mẫu hiện có. Giữ Home là entry, không màn chọn demo.
- Kiểm đầu/giữa/cuối trang, sticky header/anchor, hero text dài, section ẩn/đổi thứ tự, ảnh tải chậm/hỏng và footer.
- Dashboard: phân cấp card theo vai trò; số liệu loaded/empty/unavailable đúng; không dùng count-up để làm số liệu có vẻ realtime.
- Public: giữ style đã cấu hình và public projection; tên/ảnh/slug đang lưu không bị palette mặc định ghi đè.
- Ảnh gia đình nguồn nhỏ là giới hạn asset, không lỗi đường dẫn; chỉ nâng nguồn nếu Duy cung cấp/duyệt ảnh thay thế đúng hình.

### Tài khoản và tham gia

- Đồng bộ logo/font/control/layout auth. Đọc đầy đủ nội dung lỗi, checkbox/điều khoản, tên/email dài và trạng thái pending.
- Giữ OAuth là handoff nhà cung cấp thật; thiết kế unavailable/hủy/lỗi/returnTo rõ, không vẽ Google/Facebook account picker giả.
- Join phân biệt mã mời, yêu cầu tham gia, request tạo dòng họ và chờ xử lý; nâng khả năng tìm kết quả bằng bàn phím, bảo vệ form.

### Thành viên, gia phả, tra cứu, QR

- B05–B07, readability form/profile/table/timeline; ảnh cá nhân không bị thay bằng ảnh nghi lễ.
- Geometry cây là regression bắt buộc sau mọi đổi font/card/spacing. Không scale/translate card hay container chứa port để trang trí.
- Đời đã ghi và Thế hệ tương đối tách biệt; luôn có chuyển hai chế độ tra cứu, mốc và bên nội/ngoại rõ; thiếu liên kết báo thiếu.
- QR/copy/export theo public URL/projection đang áp dụng và quyền hiện có; không mở trường riêng tư để làm giao diện đầy đủ hơn.

### Sự kiện và người tham dự

- B05/B07/B08, card thời gian/loại/trạng thái/quyền rõ; thống kê tham dự phân biệt xanh/chờ vàng/trung tính.
- Giữ transaction, draft/publish, conflict và discard guard đã có. Không thêm undo ghi dữ liệu thật nếu nghiệp vụ chưa hỗ trợ.
- Danh sách lớn: số kết quả, tìm không dấu/ID, paging nếu đo cần; filter không mất các sửa đang chờ.
- Không tự thêm âm lịch/recurrence/tài trợ/chuyển tiền/chức năng gửi email từ hình minh họa.

### Thư viện, tài liệu, AI UI

- B09/B10: tỷ lệ grid ổn định, metadata/tên dài rõ, viewer dùng chung, lỗi từng tệp, private/local được diễn đạt chính xác.
- AI: chuẩn bị UI/state contract cần thiết nhưng chỉ render state thật có dịch vụ trả về. “Lưu tùy chọn” không là “đã bắt đầu phục hồi”.
- Đồng ý xử lý, quyền dùng ảnh và visibility kết quả phải chốt với BE; không tự gửi ảnh ra ngoài hoặc dựng ảnh phục hồi giả.

### Thông báo, riêng tư, quản trị

- B01–B03/B11/B12/B13: dirty, state phụ và focus có nghĩa; đã đọc không đồng nghĩa đã xử lý.
- Bảng/phân quyền/duyệt/journal/editor: density có chủ ý; tên/ghi chú dài đọc được; drawer/dialog không che hành động.
- Chức vụ ban liên lạc khác role hệ thống; draft/apply, nhật ký local/server, đề xuất/được duyệt phải rõ.

## 6. Animation cụ thể

Giữ token và CSS/Web Animations API hiện có, không cài thêm thư viện chỉ để có animation. Duy duyệt bằng chuyển động trực tiếp, không chỉ ảnh tĩnh.

| Vùng                    | Hướng hoàn thiện                                                 | Giới hạn                                                                 |
| ----------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Button/link/icon/switch | Feedback khoảng160ms, viền/màu/shadow và icon nhẹ                | Không dịch vùng click, không làm click đầu bị nuốt                       |
| Tabs/filter/selection   | Indicator và opacity khoảng180ms                                 | Giữ focus/scroll, không slide cả bảng hoặc đổi chiều cao để diễn         |
| Workspace               | Opacity220ms, giữ shell và loading theo khối                     | Không blank flash hoặc delay route chờ animation                         |
| Dialog/popover          | Opacity180ms/backdrop nhẹ                                        | Escape/Tab/focus return hoạt động; không kéo dài đóng để biểu diễn       |
| Public section          | Reveal520ms một lần, stagger tối đa240ms đã có; artwork nhẹ      | CTA đứng yên, visible-by-default, không scroll-jacking/parallax nặng     |
| Gia phả                 | Màu/opacity đường và trạng thái card, panel fade tại chỗ nếu cần | Không animate tọa độ/kích thước/transform node; pan/zoom theo input thật |
| Ảnh/viewer              | Placeholder đúng tỷ lệ; fade ngắn khi decode xong                | Không giữ ảnh ẩn khi lỗi; không phóng to động khi reduced-motion         |
| Lưu/upload/AI           | State thật và phản hồi cạnh thao tác                             | Không fake progress, số liệu/AI output/success giả                       |

Reduced-motion tắt chuyển động không thiết yếu và vẫn hiện đủ nội dung. Không custom cursor, hiệu ứng3D/glow/glass tràn lan, carousel tự chạy hoặc animation lặp trang trí.

## 7. Kiến trúc và dữ liệu

- Giữ React + TypeScript + Vite, feature-first, typed repositories, React Query, React Hook Form/Zod; không thêm global store trùng dữ liệu.
- Root sở hữu token/shared control/router; module sở hữu domain. Generic Tabs/picker/viewer/feedback chỉ tách khi có nhu cầu thật, domain selection/permission không đưa vào shared.
- Tệp editor/gallery dài được tách theo trách nhiệm khi chạm đúng module, giữ tests trước; không refactor toàn cây thư mục trong cùng đợt visual.
- Bộ lọc/view/tháng không nhạy cảm có thể dùng query whitelist. Từ khóa có họ tên và return context tạm giữ theo history/tab/account; không đưa ảnh, minh chứng hoặc draft nhạy cảm vào URL/localStorage tự động. Account đổi phải bỏ context cũ.
- Return destination chỉ cho route nội bộ đã validate. API state lỗi/pending/version/conflict/idempotency là hợp đồng cần BE xác nhận.
- Không sửa dữ liệu thật, reset cấu hình, xóa assets cũ, commit/push/deploy hoặc nhắn thành viên khác trong phạm vi kế hoạch này.

## 8. Thứ tự và điểm duyệt

1. **Duy duyệt bản kế hoạch này.** Chưa mặc định đồng ý mẫu visual cũ. Nếu muốn đổi phong cách lớn hơn Stitch, chốt hướng đó riêng trước.
2. **Đợt A — Xác minh và sửa độ tin cậy.** Reproduce B01–B04/B12 phù hợp; lỗi có RED test rồi fix. Nghiệm thu guard/query-state, không trộn redesign lớn.
3. **Đợt B — Hoàn thiện mẫu đủ đại diện.** Home/công khai/dashboard/gia phả hiện có + form/dialog/tabs và một bảng dài. Duy xem trước–sau ở1440/1920, thêm1280/1366 và zoom. **Dừng duyệt mẫu trước lan rộng.**
4. **Đợt C — Rollout theo module.** Tài khoản/join → members/tree/relationships/QR → events/participants → heritage/AI UI → notifications/privacy → admin/editor/activity. B05–B13 xử lý đúng scope; có screenshot/tests/handoff mỗi nhóm. Có thể song song sau khi hợp đồng shared đã chốt.
5. **Đợt D — Chéo nghiệp vụ và quy mô.** Hành trình liên module, B14 với100/500/1.000 hồ sơ, nhiều event/ngày, bảng lớn; chỉ tối ưu theo số đo.
6. **Đợt E — Nghiệm thu desktop.** Full production suite, baseline visual đã duyệt, browser CI B15, báo cáo đã làm/còn chờ. Mobile là đợt sau, nhưng không phá responsive hiện có.

Không hứa hoàn thành toàn bộ trong một lượt hoặc đưa thời gian ước lượng giả. Mỗi đợt bàn giao phần cụ thể có bằng chứng, không dùng “đã chạy build” thay cho kiểm tra trải nghiệm.

## 9. Tiêu chí nghiệm thu

- Ma trận36 ID nguồn × vai trò × trạng thái: default/long/empty/loading/error/pending/saved/permission-denied khi áp dụng. Mỗi màn kiểm đầu/giữa/cuối, popup/dropdown và CTA.
- Desktop1280×800,1366×768,1440×900,1920×1080; zoom125/150%,200% ở form/bảng cần đọc. Kiểm cả overflow bên trong, không chỉ document.
- Màu/logo/font/ảnh/spacing đúng mẫu; không vỡ ảnh hoặc cắt nhãn/nút. Kiểm contrast từng cặp đang dùng và tải font muộn.
- Bàn phím: focus nhìn thấy; tabs/picker/dialog dùng được; mở–đóng trả focus; record biến mất/chuyển trang không mất vị trí bất ngờ.
- Mọi CTA thực hiện đúng, hoặc unavailable có lý do; không dead button, fake success hoặc `href="#"` thay hành động.
- Không mất nháp, không duplicate write, không ghi nhầm account; snapshot/retry/quota/offline/conflict/expiry được kiểm.
- Cây vẫn đúng port/union sau font/spacing/zoom/pan/resize; không rơi người/quan hệ khi tối ưu.
- Journey: guest→register/login→join; member đề xuất→người khác duyệt→profile/tree; event→RSVP→participants/notification; draft→apply→public/QR.
- Typecheck/lint/format/unit/build và Chrome production đều đạt; giữ regression hiện có. Không xóa test/nới assertion để xanh.
- Visual snapshot chỉ lập sau duyệt, môi trường/viewport/font/date/fixture cố định. Motion kiểm riêng với bật/tắt reduced-motion; không lấy screenshot đã tắt animation làm bằng chứng animation mượt.

## 10. Ranh giới và nội dung cần Duy duyệt

BE chưa có hợp đồng đã chốt trong thông tin hiện tại. OAuth thật, email, AI, upload-server, membership verification, permission/audit và publish Internet phải nối và kiểm chứng với BE; FE không thể biến mock thành dịch vụ thật bằng nâng UI.

Không tự thêm chi/nhánh đã deprecated, giới hạn10 tầng, mobile app, subscription/payment/donation/realtime từ slide/hình cũ. Quan hệ dựa liên kết, không suy từ tuổi/tên; hôn phối không làm thay Đời/Thế hệ huyết thống. Public DTO riêng; member/contributor/manager/admin giữ đúng phạm vi, người gửi không tự duyệt.

Duy duyệt ba điểm: **(1)** giữ phong cách Stitch xanh–vàng–kem và ảnh gia đình; **(2)** ưu tiên B01–B04 trước visual; **(3)** mức hoàn thiện UI/motion phải được xem mẫu trước rollout. Các nâng cấp tìm kiếm/Back/lịch+N/viewer/upload là đề xuất FE trong phạm vi hiện có, không tự cấp dịch vụ hay quyền BE mới.
