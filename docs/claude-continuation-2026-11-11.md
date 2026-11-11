# Rà soát và tiếp tục gói Claude c40 — 11/11/2026

## Phạm vi và nguồn đối chiếu

- FE bắt đầu sạch ở `9059267`, nhánh `main`, khớp `origin/main`. Gói c40 đã được commit trước phiên này; không còn là bản chưa commit như dòng đầu bàn giao cũ.
- Đối chiếu source BE `origin/main` ở `cc807556780beea0ed718a87d1c327c6244657c0`. Checkout BE dùng chung vẫn giữ nguyên `a0d90c4`; không sửa source hay chính sách của nhóm BE.
- Chỉ tiếp tục phần FE có API thật. Giữ bố cục, màu kem / xanh rừng / vàng, font và kiến trúc hiện có. Không commit hoặc push trong phiên này.

## Các lỗi đã xác nhận và sửa

1. **Cây ở màn thấp:** cột hồ sơ bên phải kéo cao vùng vẽ, làm “Vừa màn hình” và người vừa thêm rơi xuống dưới màn hình. Giới hạn chiều cao phần thân cây theo vị trí thực tế trong tài liệu, gồm tiêu đề và thanh công cụ; cột hồ sơ cuộn riêng. Giữ cách xếp dọc ở màn hẹp. Test thêm hồ sơ bên phải trả về chậm, cây dọc sáu đời và chiều cao ổn định khi cuộn rồi đổi kích thước cửa sổ.
2. **Hồ sơ cha/mẹ chưa rõ tên:** tên tạm cũ sao chép tên người đã biết; tiểu sử còn chứa tên người con. Khi người con bị ẩn, hồ sơ tạm vẫn có thể được thành viên xem. Nay dùng tên chung “Mẹ chưa rõ tên” / “Cha chưa rõ tên”, tiểu sử chung và cùng quyền riêng tư với người con.
3. **Tên người cha/mẹ dài:** ghép “Vợ của …” có thể vượt giới hạn 255 ký tự sau khi con đã lưu. Tên tạm ngắn và được kiểm tra trước lần ghi đầu tiên. Lỗi BE ở các bước sau vẫn báo đúng phần đã lưu; không giả lập rollback.
4. **Đề xuất tạo quan hệ ruột thịt:** màn gửi và duyệt chỉ mô tả một cha/mẹ dù một lần chấp nhận tạo hai đường nối. Nay hiển thị cả hai người, thêm mục “Cha/mẹ còn lại”, dùng tên an toàn nếu hồ sơ không được đọc.
5. **Một test dùng câu cũ:** cập nhật câu báo sơ đồ chỉ hiển thị một phần; giữ kiểm tra số hồ sơ chưa hiển thị.

## Kết luận về hợp đồng BE

- Tạo quan hệ `PARENT_CHILD` + `BIOLOGICAL` cần `otherParentId` và hôn phối `SPOUSE`/`PARTNER` đã `ACCEPTED`. BE tạo cả hai cạnh cha/mẹ. Hai luồng tạo đang dùng trên FE đã gửi trường này.
- Sửa quan hệ bằng `PATCH` không cần thêm `otherParentId`. Không áp nhầm quy tắc tạo vào hộp sửa quan hệ.
- `records/RelationshipEditor.tsx` là giao diện kỹ thuật cũ không còn nằm trên đường điều hướng chính; `ReportDialogs.tsx` gửi phản ánh, không tạo quan hệ. Nhận định trong bàn giao c40 rằng tất cả những nơi này đều thiếu trường là quá rộng.
- “Chưa rõ tên” vẫn cần người dùng tự chọn; FE tạo hồ sơ tạm theo quyết định đã có của Duy. Không tự suy ra cha/mẹ hay tạo ngầm.

## Kiểm tra

- 7 bước bắt buộc đều qua: `typecheck`, `lint`, `format:check`, `test`, `build`, `build:mock`, `check:api-build`.
- Unit test: **126 tệp, 1.138 ca qua**.
- Hồi quy cây sau sửa ban đầu: **27/27 ca qua**. Hai ca từng được báo không ổn định chạy lặp riêng: **6/6 qua**; chưa sửa hoặc nới điều kiện khi chưa tái hiện được lỗi.
- Hồi quy hộp cha/mẹ chưa rõ tên: **26/26 ca qua**, gồm quyền riêng tư, tên dài, chuyển trang/đổi phiên khi đang ghi và BE từ chối ở từng bước.
- Hồi quy đề xuất + sửa quan hệ: **12/12 ca trình duyệt qua**; unit liên quan **18/18 qua**.
- Đã xem ảnh hộp thêm con, đề xuất, cây nhiều nhánh và cây dọc sáu đời ở **1280×720**. Toàn bộ khung cây, thanh công cụ và các thẻ sau fit nằm trong màn hình; panel chi tiết cuộn riêng.
- Bộ hợp đồng API theo CI (47 tệp): **288 qua, 6 bỏ qua có chủ đích, 0 lỗi**. Đây là chạy tương đương tại máy, không phải một workflow mới trên GitHub. Sau đó bổ sung đo toàn màn hình và ca cây dọc; chạy lại toàn bộ test cây trên mã cuối: **82 qua, 3 bỏ qua có chủ đích, 0 lỗi** (14 tệp, gồm cây 230/500 người, nhiều hôn phối, kéo thả, xuất ảnh/PDF và ca ghi bị từ chối).
- BE `cc80755` thật, H2 `create-drop` độc lập, SMTP sink cho tài khoản giả: **2/2 luồng UI qua**, chạy lại sau sửa chiều cao cuối. Với cha mẹ đã biết: FE gửi một request ruột thịt, BE lưu đúng hai cạnh. Với mẹ chưa rõ tên và ẩn con: bốn lần ghi đúng chuỗi, hai hồ sơ đều `RESTRICTED`, tên/tiểu sử tạm chung, hai cạnh cha mẹ.
- Tài khoản thành viên ACTIVE đọc hồ sơ thường được **200**, đọc hai hồ sơ ẩn nhận **404**; graph và danh sách cũng bỏ cả hai. Đúng URL focus, panel và thẻ người mới; **0 lỗi trang, 0 token lưu bền**.
- DB mới cần cờ provisioning chuẩn `app.subscription.initialize-settings=true` để tạo singleton FREE mặc định. Chỉ dùng mặc định source trên DB riêng; không mở payment/AI/donation gate. Các process thử riêng đã dừng an toàn sau kiểm tra.

## Giới hạn và việc tiếp theo

- Test API dùng phản hồi chặn trên trình duyệt kiểm tra hành vi FE; không thay thế việc chạy toàn bộ sản phẩm với hệ thống production.
- Helper/spec live cũ còn dùng cổng H2 cũ và seed hai cạnh cha/mẹ riêng. Không chạy chúng nguyên trạng với BE `cc80755`. Phiên này dùng môi trường thử độc lập và đọc đúng hợp đồng mới.
- Các tính năng mới của Hiếu như thêm tổ tiên, mẫu website và nhiệm kỳ ban liên lạc vẫn giữ đúng trạng thái xem trước nếu BE chưa cung cấp luồng ghi.
- Lối tắt “Thêm vợ/chồng trước” ngay trong hộp thêm con vẫn là cải tiến UX tiếp theo; hiện có thể đóng hộp và thêm vợ/chồng từ menu thành viên.
- Log và ảnh kiểm tra nằm ngoài repo FE tại `C:\Users\USER\Documents\CAP\VietLineage-Claude-Takeover-2026-11-11`. Không chứa mật khẩu, OTP hay token trong tài liệu bàn giao.
