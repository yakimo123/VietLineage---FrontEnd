# Cây gia phả — triển khai yêu cầu leader

Cập nhật **28/10/2026**. FE dựa trên `0ddf12e`, BE đối chiếu `a0d90c4`. Đây là đợt đã được Duy đồng ý sau [kế hoạch ngày 27/10](leader-tree-editor-research-2026-10-27.md). Sau nghiệm thu, Duy yêu cầu commit/push lên Git; xem commit chứa báo cáo này và `git log` để xác định bản bàn giao. Không sửa BE, dữ liệu dùng chung hoặc chính sách phân quyền của nhóm.

## Chức năng đã triển khai

| Yêu cầu                 | Kết quả                                                                                                                                                                                                                                          |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Giữ email đăng ký       | Email chuẩn hóa đi qua route state tới xác minh và đăng nhập. Giữ safe returnTo, có Đổi email, link trực tiếp vẫn nhập tay; mật khẩu đăng nhập trống. Không tự đăng nhập hay cấp quyền dòng họ.                                                  |
| Menu tại người trên cây | Click thẻ, ba chấm hoặc bàn phím mở menu cạnh thẻ. Xem hồ sơ/tiểu sử/thân nhân, nhánh/tổ tiên, tìm quan hệ và các shortcut thêm/sửa/đề xuất/lưu trữ theo quyền. Menu cuộn trong viewport, Escape trả focus.                                      |
| Sắp xếp vị trí          | Bật Sắp xếp bố cục, kéo tay nắm hoặc dùng phím mũi tên; Shift đi nhanh. Có snap 8px, hoàn tác/làm lại tối đa 40 bước và tự sắp xếp. Trong lúc kéo chỉ có bóng vị trí, tính lại đường khi thả.                                                    |
| Đường nối               | Cùng geometry cho màn hình và file xuất. Giữ đúng cha–mẹ theo từng con, hôn phối hiện tại/kết thúc, nuôi dưỡng/pháp lý và thẻ tham chiếu. Chặn thẻ đè nhau, con đặt phía trên cha mẹ hoặc đường các gia đình độc lập chạm/đè nhau gây hiểu nhầm. |
| Giao diện riêng cho cây | Giữ mặc định kem–xanh rừng–vàng. Chọn nền, màu, ảnh raster từ máy, độ mờ, Be Vietnam Pro hoặc Noto Serif, cỡ 14/16/18. Đổi chữ tăng cả thẻ/khoảng cách/đường; không đổi font và màu toàn website.                                                |
| Xuất PNG/PDF            | Có xem trước, dữ liệu/nhánh đang tải hoặc khung nhìn; nhãn phạm vi thiếu, tiêu đề và chú giải. PNG 1×/2×; PDF vector tiếng Việt A4/A3, thu một trang hoặc poster nhiều trang. Không xuất sidebar/menu/nút thao tác.                              |

Kéo vị trí **chỉ đổi trình bày**, không đổi quan hệ, đời, thứ tự anh chị em, quyền hay ghi graph lên BE. Mỗi lần mở menu phải đọc profile mới; không dùng graph node thiếu version làm body sửa hồ sơ. Thêm con không tự chọn người phối ngẫu hiện tại làm cha/mẹ còn lại. Shortcut lưu trữ đi tới bước xác nhận hiện có.

## Giới hạn và cách lưu

- Tọa độ, lịch sử hoàn tác và giao diện giữ trong RAM của phiên trang hiện tại. F5/rời trang/đổi cây hoặc graph nền thay đổi có thể trở lại bố cục tự động. UI ghi rõ “trong phiên này”; không phải cấu hình đã lưu trên server hoặc dùng chung cho dòng họ.
- BE chưa có endpoint lưu view preferences. Không nhét tọa độ vào TreeSettings, không tạo API giả. Nếu cần đồng bộ qua máy khác, phải thống nhất hợp đồng/version/quyền với BE trước.
- Ảnh chỉ nhận PNG/JPEG/WebP hợp lệ, tối đa 8 MB, 24 triệu pixel và mỗi chiều 8192 px. Object URL chỉ trong bộ nhớ, được giải phóng; ảnh không tự upload hay đưa vào localStorage.
- PNG giới hạn 32 triệu pixel và mỗi chiều 16384 px; poster PDF tối đa 48 trang. Vượt ngân sách sẽ hướng dẫn giảm phạm vi. Tên quá dài xuống tối đa ba dòng rồi rút gọn; hồ sơ đầy đủ vẫn xem trong ứng dụng.
- Xuất file đọc lại graph/quyền trước tạo và trước tải. Đổi scope/tài khoản, graph bị từ chối hoặc nội dung thay đổi sẽ hủy. Thu hồi quyền từ server chỉ được phát hiện khi có phản hồi đọc mới; không có kênh đẩy ACL tức thời. File người dùng đã tải về không thể bị thu hồi từ FE.
- Đọc/ghi gia phả tiếp tục theo quyền owner/membership mà BE thực thi. Không nâng quyền Manager hoặc Platform Administrator chỉ theo tên role. Kiểm thử chặn mạng chứng minh hành vi FE, không chứng minh mọi cấu hình phân quyền production.
- Đợt này ưu tiên desktop Chrome, không nghiệm thu lại toàn bộ mobile, mọi máy in, mọi hình nền hay khả năng phục vụ người dùng thị trường. Các giới hạn BE/provider trong báo cáo release 26/10 vẫn cần xử lý riêng.

## Kết quả kiểm tra

| Phạm vi               | Kết quả và bằng chứng                                                                                                                                                                                                                                                                              |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source cuối đợt       | TypeScript, ESLint, Prettier; **1081/1081 unit trong 119 file**; build API và mock; kiểm tra API bundle không lẫn fixture/mock đều qua.                                                                                                                                                            |
| Geometry              | Trong bộ unit có 18 ca sắp xếp, bao gồm 500 hồ sơ, nhiều hôn phối, liên kết con, các điểm nối gây hiểu nhầm và đường hôn phối độc lập.                                                                                                                                                             |
| Desktop hồi quy       | Lượt tổng hợp **66 passed, 1 capture opt-in skipped** tại `desktop-final/`: auth/OTP/menu/cây phức tạp/chuyển động, màn Stitch owner/member và cách ly phiên. Sau sửa routing/màu/drag scope, chạy lại **9/9** ca editor tại `editor-late-fixes/`. Không cộng các lượt lặp thành số test duy nhất. |
| Bộ xuất file          | Lượt cuối **6/6 Chromium** encoder và race dialog tại `export-contrast-verified/`; hai font tiếng Việt, PNG/JPEG/WebP, PDF vector, poster 9 trang, đổi nội dung và abort. Đã mở PNG và ảnh raster hóa từ PDF, trích chữ PDF kiểm dấu tiếng Việt.                                                   |
| Giao diện dữ liệu mẫu | **19/19** ca home/auth/safety/admin desktop tại `mock-auth-regression/`. Đây là hồi quy mock, không thay bằng chứng BE thật.                                                                                                                                                                       |
| BE thật thử riêng     | **2/2 live H2 qua**, không chặn API: đăng ký → SMTP sink → OTP → đăng nhập giữ email; cây hai hôn phối, mẹ đúng từng con, menu/kéo/hoàn tác/nền/font/PNG/PDF. Không request ghi trình bày, graph BE trước/sau giống nhau; không lỗi JavaScript.                                                    |

**Cây lớn trên desktop: 1/1 Chromium qua** với 500 thẻ và 499 đường con tại `large-final/`: di chuyển/hoàn tác ở zoom 30% và 150%, endpoint đúng thẻ; không request ghi, lỗi trang hoặc tràn ngang. Full PNG vượt ngân sách bị chặn, khung nhìn vẫn xuất được. Mẫu cục bộ quan sát khoảng 1,13 giây từ trả graph đến sẵn 500 thẻ, 0,58–0,73 giây cho bước phím di chuyển; gồm độ trễ test driver, không phải cam kết FPS/mọi máy.

Thư mục bằng chứng ngoài repo: `C:/Users/USER/Documents/CAP/VietLineage-Tree-Editor-2026-10-27/`. Lưu cả lượt thử trước bị lỗi để truy vết; các file `test-failed-*` trong thư mục cũ không phải kết quả cuối. `export-qc.md` ghi rõ kiểm module/font/PDF, `editor-late-fixes/` là lượt UI editor cuối đã qua. `live-final-result.md` và `live-browser-final/` là lượt BE thật cuối ngày 28/10: đã mở ảnh xuất và PDF một trang, đủ 5 tên tiếng Việt, hai hôn phối và chú giải. `live-tree-editor-final.mp4` dài 4,8 giây là video kiểm thử trình duyệt tự động, không phải video hướng dẫn từng bước hoặc bản quay native đầy đủ mọi actor trước đó.

Các lỗi thực tế đã sửa trong lượt này: endpoint polyline bị rút mất khi đơn giản hóa; hai gia đình độc lập trông như nối chung; nét tối chìm trên nền tối; refetch dữ liệu tương đương hủy nhầm export; phản hồi profile mới bị 403 nhưng cache cũ vẫn được dùng; đổi scope khi đang giữ tay nắm; PDF nền phần trăm không phủ hết scene. Kiểm bàn phím/form label cũng đã được sửa.

## Thứ tự demo cho leader

1. Mở Home → đăng nhập tài khoản đã có quyền. Nếu demo đăng ký mới, dùng SMTP thử riêng để xác minh; stack Docker hiện không gửi OTP.
2. Vào Cây gia phả → chọn đúng dòng họ/cây. Click người con trong hai hôn phối, chỉ cha và mẹ của từng người; xem hồ sơ/tiểu sử/thân nhân từ menu.
3. Chọn Thêm con hoặc Thêm vợ/chồng để xem form điền sẵn. Giải thích cha/mẹ còn lại phải chọn theo dữ liệu thực tế; không bấm lưu nếu chỉ đang giới thiệu UI.
4. Bật Sắp xếp bố cục → kéo thẻ hoặc dùng mũi tên → Hoàn tác/Làm lại → Tự sắp xếp. Thử vị trí chồng thẻ để thấy thông báo từ chối; dữ liệu quan hệ không thay đổi.
5. Giao diện cây → chọn font/cỡ/nền → Áp dụng; kiểm chữ và đường, rồi Khôi phục mặc định nếu muốn. Chỉ sơ đồ thay đổi.
6. Xuất sơ đồ → xem phạm vi/số hồ sơ/chú giải → tải PNG và PDF → mở file thật. Với cây lớn chọn nhánh hoặc poster để đọc dễ hơn.
7. Đổi dòng họ/cây: menu, kéo đang dở và export của cây cũ phải đóng. Nhắc rõ bố cục cá nhân hiện chỉ trong phiên; F5 cần đăng nhập lại theo cơ chế token RAM hiện tại.

## Bản đồ code và chạy lại

- Auth: `src/features/auth/email-handoff.ts` và ba trang đăng ký/xác minh/đăng nhập.
- Menu, sắp xếp, giao diện: `src/features/backend-genealogy/tree-editor/`; tích hợp tại `ApiTreePage.tsx`, `ApiFamilyCanvas.tsx`, `family-layout.ts` và phần highlight `kin.ts`, `bloodline.ts`.
- Scene/file: `src/features/backend-genealogy/tree-export/`. Lazy-load `jspdf@4.2.1` và `svg2pdf.js@2.8.1`; font Noto Serif kèm giấy phép OFL tại `public/assets/tree-fonts/`.
- Shortcut form: `src/features/backend-members/ApiMemberFormPage.tsx`, lifecycle focus tại `ApiMemberDetailPage.tsx`.
- CI đã thêm nhóm auth handoff/editor/export. Live H2 là opt-in, không tự chạy vào database của nhóm.

Chạy hợp đồng trên API dev server (không cần BE; phản hồi được chặn trong test):

```powershell
npm.cmd run dev -- --port 5258 --strictPort
# Terminal khác:
$env:PLAYWRIGHT_AUTH_API_AUDIT='true'
$env:PLAYWRIGHT_TREE_EXPORT_ENCODER='true'
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5258'
npm.cmd run test:e2e:desktop -- tests/e2e/backend-auth-email-handoff.spec.ts tests/e2e/backend-tree-member-menu.spec.ts tests/e2e/backend-tree-arrangement.spec.ts tests/e2e/backend-tree-editor-large.spec.ts tests/e2e/backend-tree-export-encoder.spec.ts tests/e2e/backend-tree-export-dialog.spec.ts --workers=1
```

Live dùng JAR BE `a0d90c4`, H2 riêng cổng 18081, SMTP sink 1026/hộp thư 18082 và API preview chế độ H2 cổng 5260. Runtime/seed/log nằm ngoài repo, chỉ dữ liệu hư cấu; không đưa token/OTP hoặc thông tin môi trường thật vào Git. Xem `AI_HANDOFF.md` để tiếp quản trạng thái mới nhất.
