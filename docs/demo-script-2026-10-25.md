# Kịch bản demo trước hội đồng — chạy thử 25/10/2026

Claude chạy thử toàn bộ kịch bản dưới đây trên bản giống máy Duy: BE `a0d90c4`, dữ liệu mẫu “Họ Trần” của BE, cấu hình như stack Docker (không có máy chủ email, chia sẻ trang tắt, thanh toán tắt). Đi đủ 3 vai: chủ dòng họ, thành viên, người ngoài, ở các cỡ màn hình 1280×720, 1366×768, 1920×1080. Không có lỗi làm hỏng luồng; các lỗi giao diện tìm được đã sửa (mục cuối). Các phần cần chuẩn bị hoặc nên tránh được ghi rõ bên dưới.

## Chuẩn bị trước buổi bảo vệ

1. **BE**: bật Docker Desktop, chạy `scripts/Start-LocalDev.ps1` trong repo BE. Mở `http://localhost:18080/actuator/health`, phải thấy `UP`.
2. **FE**: trong thư mục FE chạy `npm.cmd ci` (sau mỗi lần đổi thư viện), `npm.cmd run build`, rồi `npm.cmd run preview`. Mở `http://127.0.0.1:4173`. **Không demo bằng `npm run dev`**: bản dev tự tải lại trang khi có tệp thay đổi, và tải lại trang là bị đăng xuất.
3. **Trình duyệt**: Chrome với giao diện tiếng Việt. Ô ngày giờ (sự kiện, đợt đóng góp) theo ngôn ngữ của Chrome; Chrome tiếng Anh sẽ hiện `mm/dd/yyyy` và AM/PM. Để zoom 100%; máy chiếu 1280×720 có thể để 90%. Tắt thông báo của Windows và các ứng dụng chat, đóng DevTools.
4. **Không bấm F5, không tải lại trang.** Phiên đăng nhập chỉ giữ trong thẻ đang mở (bảo mật, chờ BE làm cookie an toàn). Lỡ tải lại thì đăng nhập lại.
5. **Tài khoản** (dữ liệu giả của BE): `owner@vietlineage.test` (chủ dòng họ), `reader@vietlineage.test` (thành viên), `outsider@vietlineage.test` (người ngoài). Mật khẩu là `LOCAL_DEMO_PASSWORD` trong `.env.docker` của repo BE; không ghi vào slide hay tài liệu.
6. **Hai vai cùng lúc**: mỗi thẻ trình duyệt giữ phiên riêng, nên có thể mở thẻ thứ hai đăng nhập `reader@` để demo đề xuất → duyệt mà không cần đăng xuất.
7. **Dữ liệu nên có sẵn** (làm bằng giao diện trước buổi, khoảng 10 phút), để màn hình không trống:
   - 1–2 sự kiện trong **tháng hiện tại** (lịch chỉ hiện tháng đang xem);
   - trang dòng họ đã xuất bản cho thành viên, có 1 bài đã đăng;
   - 1 đề xuất chỉnh sửa từ `reader@` đang chờ duyệt;
   - 1 địa điểm (nhà thờ họ);
   - tùy chọn: đổi tên dòng họ bỏ đuôi “— dữ liệu giả lập” ở **Cài đặt tộc hệ**.

   Mô tả 3 cây mẫu có chữ “bộ từ NORTHERN/CHAU…” do seed của BE ghi. Giao diện không có chỗ sửa mô tả cây, chỉ nhóm BE sửa seed được.

## Kịch bản (khoảng 12 phút)

| #   | Thao tác                                                                                                                                 | Sẽ thấy                                                                                                       |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 1   | Trang chủ → **Đăng nhập** bằng `owner@`                                                                                                  | Bảng điều khiển: tổng thành viên, số đời, sự kiện sắp tới                                                     |
| 2   | **Cây gia phả** → chọn cây ở góc phải → bấm một người                                                                                    | Đường huyết thống tô vàng, bảng thông tin bên phải                                                            |
| 3   | **Vừa màn hình**, rồi phóng to; tìm một người ở ô tìm; nút ⌖ “Đưa về người đang chọn”                                                    | Cả cây vừa khung (cây rộng sẽ nhỏ), trang tự cuộn để thấy cây; tìm người thì cây bay tới và người đó sáng lên |
| 4   | **Xem hồ sơ chi tiết** → tab **Dòng thời gian** → **Chỉnh sửa** quê quán → **Lưu thay đổi**                                              | “Đã cập nhật hồ sơ.”                                                                                          |
| 5   | **Thêm thành viên**: họ tên, năm sinh, chọn **Cha** → **Lưu thành viên**                                                                 | “Đã thêm thành viên vào cây gia phả.”, người mới có trong cây                                                 |
| 6   | **Tìm kiếm quan hệ**: chọn 2 người → **Tìm quan hệ**                                                                                     | Ví dụ “Cháu — … là ông nội của …” kèm đường nối                                                               |
| 7   | **Sự kiện dòng họ** → **Tạo sự kiện** → **Lưu nháp** → **Công bố sự kiện**                                                               | “Đã công bố sự kiện…”, sự kiện hiện trên lịch tháng của nó                                                    |
| 8   | **Quản trị dòng họ** → **Trang dòng họ**: tạo trang → **Xuất bản cho thành viên** → **Viết bài mới** → **Đăng bài**                      | “Đã xuất bản…”, “Đã đăng bài …”                                                                               |
| 9   | **Ban liên lạc & phân quyền** → **Mời thành viên** → nhập email → **Tạo lời mời**                                                        | Mã mời hiện ra để gửi tay (không cần email)                                                                   |
| 10  | Thẻ mới: đăng nhập `reader@` → hồ sơ → **Đề xuất chỉnh sửa** → **Gửi đề xuất**; về thẻ `owner@` → **Phê duyệt thay đổi** → **Phê duyệt** | “Đã gửi đề xuất…”, rồi “Đã duyệt đề xuất…; thay đổi đã được cập nhật vào gia phả.”                            |
| 11  | **Đóng góp dòng họ** → **Thêm tài khoản nhận** → **Tạo đợt đóng góp** (chọn tài khoản vừa thêm) → **Tạo bản nháp**                       | “Đã thêm tài khoản nhận đóng góp.”, rồi “Đã tạo bản nháp. Bổ sung đủ thông tin rồi bấm “Mở tiếp nhận”…”       |
| 12  | **Gói dịch vụ**: hạn mức đang dùng; **Mua gói này**                                                                                      | Báo VNPay chưa bật nên chưa tạo đơn (xem mục dưới)                                                            |
| 13  | `outsider@` (tùy chọn)                                                                                                                   | Màn “Chọn dòng họ của bạn”: nhập mã mời hoặc tạo dòng họ mới                                                  |

## Trên stack Docker, các phần sau không demo được hoặc nên nói trước

- **Đăng ký tài khoản mới, quên mật khẩu**: stack Docker không có máy chủ email. Trang sẽ báo “Chưa gửi được email…” (thông báo đúng, không lỗi). Muốn demo thì cần nhóm BE cấu hình email, hoặc một hộp thư thử cục bộ.
- **Chia sẻ trang dòng họ công khai / bằng mã**: BE mặc định tắt. Trang ghi “Chưa bật”, vẫn chia sẻ nội bộ được. Muốn bật cần biến `WEBSITE_SHARING_*` cho BE (xem `AI_HANDOFF.md`, chặng 13).
- **Thanh toán gói**: BE chỉ có VNPay sandbox và stack Docker đang tắt. Bấm mua sẽ báo “Thanh toán VNPay chưa được bật…”.
- **Thư viện di sản, phục hồi ảnh AI, đăng nhập Google/Facebook, “Ghi nhớ đăng nhập”**: hiện “Đang hoàn thiện” vì BE chưa có. Không bấm Google/Facebook khi demo.
- **Nếu hội đồng mở DevTools**: lúc đăng nhập có vài lỗi 404/403 màu đỏ. FE đang dò quyền xem từng dòng họ, vì BE trả về mọi dòng họ mà chưa có API “dòng họ của tôi” (đã ghi trong `docs/release-readiness-2026-10-25.md`). Không ảnh hưởng chức năng.

## Nếu có sự cố

- **Bị đăng xuất** (lỡ tải lại trang): đăng nhập lại; cây, dòng họ đang chọn và cây đang xem vẫn được nhớ.
- **Trang báo không kết nối được máy chủ**: kiểm `http://localhost:18080/actuator/health`; nếu Docker dừng thì chạy lại `Start-LocalDev.ps1`.
- **Ảnh không tải lên được**: kiểm container MinIO (cổng 19000) trong Docker Desktop.

## Lỗi tìm được khi chạy thử và đã sửa (FE)

1. **Trang Điều khoản / Chính sách vỡ bố cục** khi mở từ form đăng ký: link mở thẻ mới, mà kiểu chữ của trang lại nằm trong tệp CSS của màn đăng nhập nên thẻ mới không có. Đã tách CSS riêng cho trang. Nội dung đã sửa đúng với bản chạy BE: bỏ câu “dữ liệu mẫu lưu trên trình duyệt”, “backend sẽ xác minh khi tích hợp”.
2. **“Vừa màn hình” ở màn 1280×720 / 1366×768**: cây thu nhỏ nằm sát mép dưới hoặc khuất dưới màn hình, vì khung vẽ dài hơn cửa sổ. Nay trang tự cuộn để cây nằm giữa màn hình, thanh phóng to/thu nhỏ vẫn ở trong tầm nhìn. Nút ⌖ cũng vậy.
3. **Công bố sự kiện xong vẫn hiện “Đã lưu sự kiện.”** (thông báo của lần lưu nháp trước). Nay hiện “Đã công bố sự kiện. Thành viên dòng họ giờ đã xem được sự kiện này.”

Mỗi lỗi có test tự động, và test được thử là bắt được lỗi trên bản cũ: `backend-public-phase4`, `backend-tree-phase4` (màn 1280×720), `backend-events`.
