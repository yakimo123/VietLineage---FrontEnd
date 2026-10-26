# Tiếp nối desktop — tra cứu, chuyển động và build API

Ngày: 26/10/2026. Tiếp nối đợt 4 theo yêu cầu “Tiếp tục công việc” của Duy. Giữ source đang sửa trên `main` từ `c363ff6`, toàn bộ phần Codex/Claude trước, bố cục Stitch, màu kem–xanh rừng–vàng, Be Vietnam Pro và ảnh gốc. Không commit/push/deploy hoặc sửa BE.

## Sửa thao tác tra cứu

- **Chọn người:** sau khi chọn một kết quả hoặc nhấn Escape, focus vẫn ở input. Trước sửa, bấm lại input không phát sinh focus event nên ô dạng thẻ đóng và chỉ đọc. `MemberPicker` mở được bằng click lẫn focus, giữ lựa chọn khi Escape, không xóa từ tìm đang nhập khi click trong ô đang mở. Giữ listbox không chiếm Tab của đợt 4.
- **Thử lại quan hệ:** BLOOD không có kết quả thì tra tiếp FAMILY. Trước sửa, FAMILY lỗi nhưng nút Thử lại chỉ gọi BLOOD, để nguyên lỗi FAMILY. Nay gọi lại đúng nhánh bị lỗi; nhánh dự phòng chỉ hoạt động khi cặp người hiện tại hợp lệ, khác nhau và BLOOD đã trả rỗng thành công. Chỉ hiển thị dữ liệu/lỗi của nhánh còn liên quan.
- Ba ca mới `backend-relationship-recovery.spec.ts` đã tái hiện lỗi trước sửa và kiểm lại sau sửa. Dữ liệu HTTP giả, không ghi BE.

## Hủy hiệu ứng đúng lúc

`useGlide` trước đây chỉ đọc giảm chuyển động khi mount. CSS không hủy Web Animations API đang chạy, nên tab vẫn trượt sau khi đổi tùy chọn; resize cũng có thể giữ nền chọn ở tọa độ cũ.

Nay nghe thay đổi tùy chọn và resize, hủy hiệu ứng, trả nền cho lựa chọn hiện tại, cập nhật vị trí đo. Lần chọn sau kiểm lại tùy chọn hiện tại. Dọn listener/observer/animation khi bỏ nhóm hoặc unmount. Hai ca mới giữ hiệu ứng WAAPI thật ở giữa đường để kiểm việc hủy, không dựa vào máy hoàn thành thao tác trong 360 ms; cả hai đỏ trên build trước và xanh sau sửa.

## Tách dữ liệu mẫu khỏi bản API

- Nhánh chế độ ở điểm vào route/tài khoản được thay thế khi build; đánh dấu tạo lazy component thuần để bỏ các route không dùng. Layout mock được tải lười.
- Danh sách điều hướng tĩnh chuyển sang `stitch-navigation.ts`, API layout không cần import layout gắn repository thông báo cục bộ.
- Khóa lưu trữ thử tách thành module nhẹ. Schema tài khoản cục bộ nằm trong constructor không có side effect bên ngoài; singleton có đánh dấu thuần. Không tách lại SessionProvider hay đổi cơ chế xác thực, không xóa fixture và không thêm fallback từ BE sang mock.
- `npm run check:api-build` build `write:false`, kiểm `chunk.modules` của mọi chunk, kể cả lazy, cấm mã tài khoản thử/fixture/repository cục bộ. Đồng thời yêu cầu repository API thật tồn tại để tránh kiểm nhầm build rỗng. CI có chạy guard này.

Hai output được tạo riêng bên ngoài repo. Tổng JavaScript **chưa nén của toàn bộ chunk** giảm từ **2.050.947 byte / 180 tệp** còn **1.312.837 byte / 120 tệp**, khoảng 36%. Đây không phải số byte trang chủ tải lần đầu hay phép đo tăng tốc trên mọi thiết bị. Số module transform giảm 2.389 → 2.235. Không còn mã offline accounts/seeds, fixture thành viên và repository mock trong các module được render; kiểm sentinel email/hash fixture cũng không thấy. Public assets và bản mock riêng vẫn được giữ.

## Kiểm chứng và bằng chứng

| Phạm vi trên máy Duy                               | Kết quả                                  |
| -------------------------------------------------- | ---------------------------------------- |
| TypeScript, ESLint, Prettier toàn repo, whitespace | Qua                                      |
| Unit test                                          | 1.025/1.025, 114 tệp                     |
| Chromium API trên build cuối                       | 171 qua, sáu ca quay video opt-in bỏ qua |
| Ba ca chống đua phiên yêu cầu import module source | 3/3 qua trên dev server API              |
| Chromium mock: Home, đăng nhập/đăng ký, điều hướng | 15/15 qua trên build mock                |
| API/mock build và guard kiểm mọi chunk API         | Qua                                      |

Lượt API có 180 ca: ba probe phiên truy cập `/src/...` nên không chạy được trên preview production. Chạy riêng đúng ba probe trên dev server thì cả ba qua; không thay test để che lỗi. Các artifact đỏ do khác môi trường được giữ trong `e2e-api-final`, kết quả probe đúng ở `e2e-session-dev`. Tổng ca API hoạt động được kiểm là **174**, cộng 15 mock; các lượt kiểm riêng của agent không cộng lặp. Không có lỗi UI/sản phẩm được ghi nhận trong lượt tích hợp này.

Rà UI trực tiếp trên build cuối qua BE Docker 18080: đăng nhập tài khoản thử sẵn có, mở màn quan hệ, chọn Trần Văn Đức rồi bấm lại ô vẫn giữ focus; danh sách mở đúng, lựa chọn giữ nguyên, màu/chữ/khung Stitch vẫn đúng. Chỉ đăng nhập và đọc/chọn trong giao diện, không seed hoặc ghi hồ sơ BE. Ảnh `live-relationship-picker.png` trong thư mục bằng chứng.

- Build/mạng chặn: `C:/Users/USER/Documents/CAP/VietLineage-Continuation-2026-10-26/`.
- Kết quả tích hợp: `e2e-api-final/`, `e2e-session-dev/`, `e2e-mock/`; build `after-api/`, `after-mock/`; module build `api-modules.json`.
- Preview cuối: `http://127.0.0.1:4173/`, output `after-api`, proxy BE 18080.
- Ảnh picker thật với dữ liệu thử: `../VietLineage-Phase5-Review-2026-10-26/relationship-picker-after.png`.
- Lỗi trước/sau picker và retry: `../VietLineage-Phase5-Review-2026-10-26/{relationship-before,retry-before,relationship-after}/`.
- Lỗi trước/sau glide: `../VietLineage-Motion-Continuation-2026-10-26/{glide-before-5236,glide-after,glide-final}/`.

## Phần tiếp theo

Điểm form sửa hồ sơ khi refetch 403/404 nêu ở lượt này đã được tái hiện và sửa trong [lượt rà demo/public tiếp theo cùng ngày](release-demo-audit-2026-10-26.md): mất quyền thì bỏ form riêng tư; lỗi tạm500 giữ draft. Bốn regression đã qua, hai ca403/404 đỏ trước sửa. Dùng báo cáo mới hơn để tiếp tục, không coi đây là việc vẫn chưa làm.

Các quyết định về cookie phiên, hosting production, mobile, provider và policy vẫn theo tài liệu dự án. Không coi các bộ HTTP giả là nghiệm thu quyền production hay kết quả dịch vụ thật.
