# Nghiên cứu yêu cầu leader — thao tác trên cây gia phả

Ngày: **27/10/2026**. Chủ phần FE: **Trịnh Nguyễn Bảo Duy — CE180461**.

Đối chiếu source tại FE `0ddf12e`, BE `a0d90c4`; cả hai sạch trước lượt nghiên cứu. Các mục hiện trạng/đề xuất bên dưới ghi lại **lượt nghiên cứu ban đầu**. Sau khi Duy đồng ý, các bước triển khai đã được thực hiện trong working tree; xem [kết quả triển khai và kiểm tra](leader-tree-editor-verification-2026-10-27.md) cập nhật ngày 28/10/2026. Chưa commit/push đợt này. Số dòng và mô tả “chưa có” trong phần khảo sát là của bản trước thay đổi.

## 1. Yêu cầu được hiểu như thế nào

Từ ba ảnh Duy gửi, leader đề nghị:

1. Giữ email đã đăng ký khi chuyển sang xác minh, tránh bắt nhập lại.
2. Bấm một thành viên trên cây để hiện menu thao tác cạnh người đó, tham khảo cách MyTree làm trong ảnh.
3. Kéo thả để sắp xếp vị trí hiển thị giống công cụ thiết kế.
4. Chỉnh ảnh nền, màu nền, font và cỡ chữ của sơ đồ.
5. Xuất cây thành ảnh và PDF.

Ảnh MyTree được dùng làm tham khảo tương tác. Chưa kiểm trực tiếp sản phẩm/video gốc nên không kết luận mọi mục trong ảnh hoạt động hoặc phù hợp với nghiệp vụ VietLineage. Excel có trong ảnh tham khảo, nhưng leader yêu cầu rõ ảnh/PDF; Excel để ngoài đợt đầu.

Giữ giao diện Stitch kem / xanh rừng / vàng, logo và font mặc định hiện có. Ưu tiên desktop. Các thay đổi này không thay thế luồng nhiều hôn phối, đúng cha–mẹ, đề xuất → duyệt → lịch sử đã nối BE.

## 2. Hiện trạng đã xác định từ source

| Mục                       | Hiện trạng                                                                                  | Bằng chứng                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Email đăng ký → xác minh  | Có lỗi chuyển dữ liệu: link không mang email; trang xác minh khởi tạo email rỗng            | `src/features/auth/RegisterPage.tsx:58`; `src/features/auth/ApiRecoveryPages.tsx:149`            |
| Click thẻ thành viên      | Chọn người và cập nhật bảng bên phải; chưa mở menu tại thẻ                                  | `src/features/backend-genealogy/ApiFamilyCanvas.tsx:299`                                         |
| Hồ sơ / tìm quan hệ / sửa | Đã có trên bảng chi tiết của cây                                                            | `src/features/backend-genealogy/ApiTreePage.tsx:912`                                             |
| Thêm con / hôn phối       | Form đã nhận thông tin điền sẵn từ `parent`, `role`, `spouse`; chưa nối thành menu trên cây | `src/features/backend-members/ApiMemberFormPage.tsx:374`                                         |
| Lọc nhánh                 | Đã gọi graph có focus, hướng tổ tiên/hậu duệ/gia đình và số đời                             | `src/features/backend-genealogy/ApiTreePage.tsx:520`; `queries.ts:33`                            |
| Kéo thả                   | Chỉ kéo nền để cuộn sơ đồ; chưa di chuyển từng thẻ                                          | `src/features/backend-genealogy/ApiTreePage.tsx:696`                                             |
| Tùy chỉnh nền/chữ         | Chưa có công cụ UI hoặc hợp đồng BE cho trình bày cây                                       | `ApiTreePage.tsx`, `FamilyGraphResponse.java`, `TreeSettingsRequest.java`                        |
| Xuất cây PNG/PDF          | Chưa có trên cây API; xuất tóm tắt quan hệ TXT ở màn khác không phải xuất cây               | `ApiTreePage.tsx`; `src/features/backend-members/ApiRelationshipPage.tsx:539`                    |
| Bỏ một hồ sơ              | Đã có Lưu trữ / Khôi phục; không nên đổi tên thành Xóa để sao chép ảnh                      | `src/features/backend-members/ApiMemberDetailPage.tsx:733`; `backend-genealogy/repository.ts:94` |

Form tạo hồ sơ rồi nối quan hệ hiện gửi **nhiều request riêng** (`ApiMemberFormPage.tsx:502`). Có thể tạo người thành công nhưng một liên kết thất bại; menu nhanh phải giữ thông báo này và đường dẫn xử lý tiếp, tránh tạo lại hồ sơ trùng.

Graph có thể chưa đầy đủ. Màn cây API đang yêu cầu **500 hồ sơ / 1.500 cạnh**, BE giới hạn tối đa 1.000 / 4.000 cho một lần đọc. Đây là giới hạn truy vấn, không phải giới hạn gói dịch vụ. Phải kiểm `limitReached`, `hasMore`, `completeness`, không ghi “toàn bộ cây” nếu phản hồi chưa đủ.

## 3. Thiết kế tương tác đề xuất

### Menu tại thành viên

Click thẻ sẽ chọn người, giữ bảng bên phải và mở menu gọn cạnh thẻ. Nút ba chấm và bàn phím cũng mở được. Nhấn ra ngoài hoặc Escape thì đóng, focus trở về đúng thẻ/nút. Menu tự đổi hướng ở mép canvas và không bị cắt bởi khung cuộn. Sau khi kéo thả không được tự mở menu do sự kiện click còn lại.

| Nhóm      | Mục menu                                    | Hành vi                                                                |
| --------- | ------------------------------------------- | ---------------------------------------------------------------------- |
| Xem       | Xem hồ sơ / tiểu sử                         | Mở hồ sơ thật đã có                                                    |
| Khám phá  | Xem nhánh hậu duệ; Xem tổ tiên; Tìm quan hệ | Tái sử dụng truy vấn/phạm vi hiện tại; có nút trở lại phạm vi trước    |
| Thân nhân | Xem cha mẹ, vợ/chồng, con                   | Mở thông tin quan hệ hiện có; có thể thiếu nếu phạm vi đọc bị giới hạn |
| Bổ sung   | Thêm con; Thêm hôn phối; Bổ sung cha/mẹ     | Form điền sẵn người được chọn; phải xác nhận đúng vai và đúng cây      |
| Chỉnh sửa | Sửa hồ sơ hoặc Đề xuất chỉnh sửa            | Theo quyền BE hiện tại, giữ luồng duyệt                                |
| Vòng đời  | Lưu trữ hồ sơ / Khôi phục khi phù hợp       | Hộp xác nhận và `expectedVersion`; không xóa dây chuyền                |

Không gom mù mọi mục trong ảnh vào một danh sách dài. Các mục ghi dữ liệu chỉ xuất hiện khi có quyền tương ứng; người đọc có đường gửi đề xuất nếu BE cho phép. Vai trò Manager hiện chưa tự được quyền ghi gia phả chỉ vì tên gọi. BE đang cho owner theo `clan.owner_id` ghi; owner hoặc membership ACTIVE đọc theo điều kiện của hồ sơ.

Graph node không có đủ hồ sơ/version để sửa. Khi chọn thao tác ghi phải lấy profile hiện hành, kiểm scope rồi dùng repository hiện tại. Link điền sẵn không tạo quyền truy cập.

### Luồng thêm người

```mermaid
flowchart LR
    A[Chọn thành viên] --> B[Chọn thao tác]
    B --> C[Form điền sẵn đúng người và cây]
    C --> D[Xác nhận vai cha mẹ hoặc hôn phối]
    D --> E[Lưu qua BE]
    E --> F[Đọc lại dữ liệu và cập nhật cây]
```

Thêm con cho người có nhiều hôn phối phải cho chọn cha/mẹ còn lại hoặc để chưa rõ. Không mặc định người phối ngẫu hiện tại là cha/mẹ của mọi người con. Người chưa rõ giới tính phải chọn vai quan hệ rõ ràng. Thêm cha/mẹ cho một người là liên kết **cha/mẹ mới → người đang chọn**, không dùng nhầm form Thêm con ngược chiều.

### Kéo thả vị trí

Có hai chế độ rõ: **Xem cây** và **Sắp xếp bố cục**. Kéo nền luôn là di chuyển khung nhìn. Trong chế độ sắp xếp, kéo tay nắm của thẻ để đổi vị trí, có căn lưới/căn hàng, Hoàn tác, Làm lại và Khôi phục bố cục tự động. Có thao tác bàn phím hoặc ô chỉnh vị trí tương đương, không bắt buộc dùng chuột.

**Kéo vị trí không thay cha/mẹ, vợ/chồng, đời, thứ tự anh chị em hoặc quyền xem.** Các liên kết nghiệp vụ tiếp tục qua form, version và kiểm tra BE.

Triển khai theo hai bước:

1. Tách geometry và thử kéo thẻ/nhóm gia đình có giới hạn cùng hàng đời, giữ các đường nối đúng điểm neo. Giao diện phải ghi rõ giới hạn này.
2. Mở kéo từng thẻ tự do theo hai trục sau khi routing vượt qua ca nhiều hôn phối, thẻ tham chiếu, chồng lấn và nhánh lớn. Đây mới là mức gần thao tác Figma mà leader mong muốn; bước 1 chưa được gọi là đã đủ kéo tự do.

Mỗi lần di chuyển phải tính lại đường cha–mẹ–con, đường hôn phối, biểu tượng và bounds. Chỉ đổi CSS `left/top` của thẻ sẽ làm đường nối đứng yên. Tắt hiệu ứng bay/chuyển bố cục khi đang kéo, tránh giằng với con trỏ; lưu trạng thái khi kết thúc thao tác thay vì ghi storage mỗi pointermove.

Không hứa cây phức tạp hoàn toàn không giao cắt. Mục tiêu kiểm tra: không nhầm người, không nối xuyên thẻ, không chồng đoạn dài gây hiểu nhầm; nếu hai đường độc lập phải cắt thì phân biệt được và không vẽ như điểm nối.

### Tùy chỉnh giao diện cây

Nút **Giao diện cây** mở bảng cài đặt gọn: mẫu nền, màu nền, ảnh nền từ máy, độ mờ ảnh, font được hỗ trợ và cỡ chữ. Có xem trước / áp dụng / khôi phục mặc định. Chỉ đổi sơ đồ, không đổi màu và font toàn website.

Mặc định vẫn là Stitch. Các font bổ sung phải có đủ dấu tiếng Việt, giấy phép phù hợp và dùng được khi xuất file. Cỡ chữ lớn phải tăng/đo lại thẻ, xuống dòng, khoảng cách và tính lại đường; không chỉ phóng chữ trong thẻ cố định 204×104.

Ảnh nền đầu tiên chỉ nhận JPEG/PNG/WebP có giới hạn kích thước kiểm chứng, có hủy và giải phóng object URL. Không nhận HTML/SVG hoặc URL tùy ý làm nền. Ảnh không tự upload lên BE hay công khai cho dòng họ.

### Xuất ảnh / PDF

Nút **Xuất sơ đồ** mở xem trước, chọn phạm vi, nền, tiêu đề, chú giải và định dạng:

- **PNG**: xuất theo bounds nội dung của phạm vi chọn, không chỉ ảnh chụp phần đang thấy; có độ phân giải được giới hạn theo ngân sách bộ nhớ.
- **PDF**: xuất vector từ cùng dữ liệu vẽ, có font TTF tiếng Việt; chọn một tờ vừa khổ hoặc nhiều trang có lề và vùng chồng nối. Tên dài, ngày sinh/mất, trạng thái hôn phối và chú giải phải đọc được.
- Phạm vi: khung nhìn hiện tại / nhánh đang xem / dữ liệu cây đã tải. Khi bị giới hạn, ghi rõ số hồ sơ/phạm vi và trạng thái thiếu; không tự vượt ACL để lấy phần ẩn.
- Bản xuất loại menu, nút kéo, hover, trạng thái chọn và animation tạm. Chờ font/ảnh sẵn sàng, hiển thị tiến độ, lỗi và cho thử lại. Ảnh lỗi phải được báo và xử lý rõ, không âm thầm xuất bản thiếu.
- Trước xuất kiểm lại phạm vi/quyền; đổi tài khoản, cây hoặc nhận 403/404 phải hủy tác vụ. Không trộn dữ liệu nhiều cây vào một tệp.

## 4. Lựa chọn kỹ thuật

| Phương án                            | Lợi ích                                                          | Chi phí / quyết định                                                                                                           |
| ------------------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Giữ DOM cards + SVG của dự án        | Giữ Stitch, layout nhiều hôn phối và thẻ tham chiếu đã có        | **Chọn cho đợt này**; tách routing để hỗ trợ tọa độ chỉnh tay                                                                  |
| Chuyển toàn bộ sang React Flow       | Có primitive cho context menu, drag handle, lưu/khôi phục vị trí | Chỉ cân nhắc nếu dự án mở rộng thành trình biên tập sơ đồ; vẫn phải tự giữ nghiệp vụ, routing gia đình và kiểm toàn bộ hồi quy |
| Chụp DOM bằng html-to-image          | Dễ thử nhanh với HTML cards                                      | Không chọn làm nền tảng xuất chính; tài liệu React Flow đang ghi nhận vấn đề tương thích phiên bản của công cụ này             |
| Tạo scene xuất riêng → SVG → PNG/PDF | Chủ động font, đường, bounds và nội dung; không chụp sidebar     | **Đề xuất**. Phải dùng chung geometry/theme và kiểm parity với màn hình                                                        |

React Flow có ví dụ chính thức về [context menu](https://reactflow.dev/examples/interaction/context-menu), [drag handle](https://reactflow.dev/examples/nodes/drag-handle) và [save/restore](https://reactflow.dev/examples/interaction/save-and-restore). Các primitive đó không tự giải quyết đúng cặp cha mẹ hoặc lịch sử hôn phối của VietLineage. Quyết định giữ renderer là đánh giá từ code hiện tại, không phải kết luận thư viện kia không đáp ứng được.

Xuất PNG dự kiến dùng SVG đã tạo từ dữ liệu cho phép → canvas → Blob, không chèn dữ liệu người dùng thành HTML. MDN nêu ảnh khác origin thiếu CORS làm canvas không đọc/xuất được; phải xử lý ngay nguồn ảnh. Xem [CORS và canvas](https://developer.mozilla.org/en-US/docs/Web/HTML/How_to/CORS_enabled_image) và [toBlob](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob).

PDF dự kiến lazy-load `jspdf` + `svg2pdf.js` sau thử nghiệm nhỏ. [jsPDF](https://github.com/parallax/jsPDF#use-of-unicode-characters--utf-8) yêu cầu font tùy chỉnh cho Unicode; dự án đã có Be Vietnam Pro TTF. [svg2pdf.js](https://github.com/yWorks/svg2pdf.js/) chỉ hỗ trợ một phần SVG nên scene xuất phải được kiểm thực tế. Chưa chọn/pin phiên bản dependency hoặc tuyên bố xuất tiếng Việt đã hoạt động.

Menu theo [W3C Menu Button](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/): nút có trạng thái mở, Enter/Space mở và chuyển focus, điều hướng mục và Escape đóng trả focus theo [Menu Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/menubar/). Animation dùng token sẵn có, tắt theo reduced-motion.

## 5. FE làm được gì, cần BE thêm gì

**FE với API hiện có**: sửa chuyển email; menu; shortcut mở form; lọc nhánh; bố cục trình bày cá nhân; mẫu nền/chữ; xuất ảnh/PDF từ dữ liệu được đọc. Không cần API riêng chỉ để người dùng tải file xuống máy.

**BE chưa có**: lưu tọa độ/nền/chữ trên tài khoản để mở ở máy khác, hoặc lưu bố cục chung cho dòng họ. `TreeSettingsRequest` hiện dành cho chính sách xưng hô/lịch, không dùng ké để nhét tọa độ.

Trước mắt lưu cấu hình cá nhân trên máy, ghi rõ **“Trên thiết bị này”**, hoặc chỉ giữ trong phiên. Chỉ lưu cấu hình trình bày allowlist, không sao chép tên/ngày sinh/tiểu sử/graph, mật khẩu, OTP, JWT hay URL media ký sẵn vào storage. Khóa theo user + clan + tree + layout schema; dùng ID riêng cho thẻ chính và thẻ tham chiếu. Ảnh nền local cần lưu riêng có chủ ý, không base64 vào localStorage. Có Xóa cài đặt đã lưu; mất quyền/đăng xuất phải bỏ dữ liệu đang hiển thị và cấu hình gắn scope theo chính sách đã chọn.

Nếu leader muốn cả nhóm cùng thấy bố cục sau F5/đổi máy, cần chốt với BE **hợp đồng mới, chưa tồn tại**, ví dụ view-preferences cá nhân hoặc named-layout owner-only. Hợp đồng cần version chống ghi đè, xác thực scope/ID, giới hạn kích thước và xử lý graph thay đổi. Không gửi request tới endpoint giả định này.

## 6. Thứ tự triển khai và đầu ra

- [x] **Bước 1 — sửa luồng email.** Truyền email chuẩn hóa bằng route state có kiểm schema; giữ safe returnTo, không đưa email vào URL. Trang xác minh điền sẵn, focus OTP, có Đổi email; không lưu password/OTP/token. Giữ nhập tay khi mở link trực tiếp. Xác minh xong về đăng nhập có email, password trống.
- [x] **Bước 2 — thêm menu thành viên.** Tách component/action registry, gắn vào selection hiện có; thử keyboard, popup mép màn hình và scope change. Nối xem/tra cứu trước.
- [x] **Bước 3 — nối các thao tác ghi.** Tái sử dụng form/repository; thêm con, hôn phối, cha mẹ, sửa/đề xuất, lưu trữ. Giữ version409, quyền403/404 và lỗi nối một phần.
- [x] **Bước 4 — tách hình học của cây.** Graph/nhóm gia đình → vị trí → routing → scene. Đầu ra mặc định phải giữ các regression nhiều hôn phối/thẻ tham chiếu hiện có.
- [x] **Bước 5 — thêm sắp xếp có kiểm soát.** Tay nắm, snap, tránh đè thẻ, undo/redo/reset, tọa độ theo zoom. Cho kéo hai trục trong vùng hợp lệ; từ chối vị trí làm sai thứ tự cha mẹ–con hoặc khiến các gia đình độc lập trông như nối chung.
- [x] **Bước 6 — thêm giao diện cây.** Nền/màu/ảnh/font/cỡ chữ, xem trước và mặc định Stitch; xử lý font lớn. Chọn chỉ giữ trong phiên trang có scope, chưa lưu qua F5/đổi thiết bị.
- [x] **Bước 7 — thêm xuất file.** Scene chung → PNG/PDF, font tiếng Việt, preview/phạm vi/phân trang, giới hạn tài nguyên, trạng thái tải thiếu và ảnh lỗi.
- [x] **Bước 8 — nghiệm thu phạm vi đợt này.** Source, browser desktop, BE H2 thử riêng, file PNG/PDF thật và video kiểm thử luồng mới đã được kiểm. Chi tiết và giới hạn tại tài liệu verification; chưa nghiệm thu production/mobile hoặc toàn bộ demo native mọi actor. Chưa commit/push.

File mới dự kiến đặt dưới feature `backend-genealogy/tree-editor/` và `tree-export/`, tách `TreeMemberMenu`, model cấu hình, controller kéo, routing và scene xuất. Auth giữ trong feature auth. `ApiTreePage` điều phối, không dồn toàn bộ code chỉnh sửa/xuất vào một component lớn. Tên file là đề xuất, chưa tồn tại.

## 7. Các ca bắt buộc kiểm trước khi báo hoàn thành

| Nhóm      | Tiêu chí                                                                                                                                                                                                          |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Đăng ký   | Đăng ký thành công → OTP không nhập lại email; link trực tiếp vẫn dùng được; Back/F5 có hành vi rõ; lỗi SMTP không báo gửi thành công; đổi email xóa OTP cũ; cooldown giữ đúng; không tự đăng nhập/cấp membership |
| Quyền     | Owner, Manager, Member, outsider; thu hồi quyền lúc menu đang mở/lúc xuất; không dựa tên role để cấp quyền                                                                                                        |
| Dữ liệu   | Nhiều hôn phối cũ/mới, đúng mẹ của mỗi con, người không rõ cha/mẹ, con nuôi/pháp lý, cùng người có thẻ tham chiếu; ngày chỉ biết năm vẫn đúng                                                                     |
| Lưu       | Version409, scope403/404, thêm hồ sơ thành công nhưng nối quan hệ lỗi; retry không tạo thêm người trùng                                                                                                           |
| Menu      | 1024 desktop, 1366×640, 1440 và 1920; góc canvas/zoom/cuộn; Tab/Enter/Space/mũi tên/Escape, focus return                                                                                                          |
| Kéo       | Zoom30%/100%/150%, pointercancel, bắt đầu gần nút, không click nhầm sau drag; hủy/undo/reset; đường theo đúng người, không tự đổi quan hệ                                                                         |
| Cây lớn   | 500 hồ sơ/1.500 cạnh đang tải; graph bị cắt; không gán số đời toàn cây khi dữ liệu không đủ; không giật/treo UI trong ca đo thực tế                                                                               |
| Hình thức | Tên tiếng Việt dài, font lớn, nền sáng/tối/ảnh; đọc được chữ và phân biệt các kiểu liên kết; reduced-motion                                                                                                       |
| File      | Mở PNG/PDF thật; không cắt thẻ/chú giải/mất dấu; đúng phạm vi, không sidebar/menu; nhiều trang đọc được; ảnh/font lỗi và canvas quá lớn có phản hồi                                                               |
| Cách ly   | Đổi user/clan/tree không giữ menu, offsets, ảnh hoặc tác vụ xuất của scope trước; không đưa thông tin hồ sơ vào prefs/log                                                                                         |

Lệnh kiểm dự kiến: `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run test`, `npm.cmd run build`, `npm.cmd run check:api-build`, bộ browser liên quan và live H2 riêng. Chưa chạy lại trong lượt chỉ nghiên cứu này. Không lấy số test lịch sử làm kết quả của tính năng mới.

## 8. Nội dung Duy có thể gửi leader

> Tui xem rồi, cây hiện đã nối API và có hồ sơ, quan hệ, lọc nhánh. Tui sẽ sửa chỗ xác minh để giữ email vừa đăng ký, rồi thêm menu khi bấm vào từng người để xem/sửa, thêm con, thêm hôn phối và bổ sung cha mẹ cho tiện. Phần kéo thả chỉ đổi cách bố trí, quan hệ gia đình vẫn lưu theo nghiệp vụ hiện tại. Tui cũng lên phần chỉnh nền, chữ và xuất PNG/PDF. Nếu muốn bố cục chỉnh xong mở trên máy khác hoặc cả nhóm đều thấy thì BE cần thêm chỗ lưu cấu hình cây; bản đầu FE có thể lưu riêng trên máy, ghi rõ cho người dùng.
