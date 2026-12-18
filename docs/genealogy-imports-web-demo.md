# Demo kết nối gia phả

Dùng hai tài khoản chủ dòng họ ở hai phiên trình duyệt độc lập và cây thử nghiệm. Luồng chuyển dữ liệu sẽ lưu trữ phần nguồn sau khi hoàn tất. Hiện chưa có tự phục hồi.

1. Bên nhận mở **Gia phả → Nhập cây hoặc chi → Nhận gia phả**, tạo mã rồi gửi mã cho chủ dòng họ gửi.
2. Bên gửi chọn **Gửi gia phả**, chọn cây hoặc chi và dán mã. Hệ thống tự kiểm tra mã. Kiểm tra đúng dòng họ nhận, tùy chỉnh thông tin cá nhân và tư liệu nếu cần, rồi đồng ý chia sẻ và gửi.
3. Bên nhận mở đề nghị, tiếp nhận và chọn cây nhận. Kiểm tra số hồ sơ rồi đồng ý chia sẻ các trường tương ứng với bên gửi. Bấm **Mở cây dự kiến**. Không còn biểu mẫu “Chọn cách ghép” riêng.
4. Xem ngay cây sau nhập: hồ sơ có sẵn màu kem, hồ sơ mới màu xanh lá, hồ sơ dự kiến gộp chia hai màu kem/xanh. Các quan hệ có sẵn ở cây nhận vẫn hiện. Gợi ý dựa trên tên/tên khác, ngày sinh/mất và quan hệ đã chia sẻ. Bấm node hoặc **Kiểm tra [tên]**, xem lý do và thông tin khác nhau, rồi chọn **Đúng, cùng một người** hoặc **Giữ thành người riêng**. Có thể chọn một hồ sơ khác và hoàn tác lựa chọn vừa lưu. Các node cần kiểm tra có nhãn chữ và viền vàng; chưa duyệt xong thì chưa thể xác nhận. Tên chi, người gốc và quyền xem nằm trong mục tùy chỉnh.
5. Hai bên xem và xác nhận ở tài khoản của mình. Bên gửi nhập tên cây để xác nhận ảnh hưởng tới dữ liệu nguồn. Trạng thái cập nhật mỗi 10 giây khi đang xem trang. Khi đủ hai xác nhận, bên nhận đồng ý lưu trữ nguồn, bấm **Thực hiện nhập**, rồi **Mở chi sau nhập**.

Bản trước khi ghép chỉ hiển thị hồ sơ đã được chia sẻ. Luồng mới xin bên nhận đồng ý chia sẻ các hồ sơ đang hoạt động trong cây đã chọn; bên gửi không tự đọc toàn cây nhận. Backend chỉ trả quan hệ ACCEPTED có cả hai đầu đã được chia sẻ và còn khả dụng. Khi chưa có người trùng, hai phần giữ riêng trong cây nhận, không tự thêm cha/mẹ–con. Người gốc mặc định lấy từ đầu nhánh nguồn; nếu người đã ghép là gốc của một chi nhận đang hoạt động, dùng lại chi đó.

Bản xem trước gắn với phiên bản dữ liệu. Thay đổi lựa chọn hoặc phạm vi yêu cầu hai bên xem và xác nhận lại. Gợi ý không tự xác nhận danh tính; trong luồng mới hai chủ họ cùng duyệt bản xem trước, không bắt buộc đính kèm tư liệu cho từng cặp. Kế hoạch cũ vẫn giữ quy tắc tư liệu cũ và có nút **Mở cây dự kiến và gợi ý ghép** để chuyển sang luồng mới.

Khi gộp, giữ dữ kiện hồ sơ bên nhận, thêm quan hệ hợp lệ từ bên gửi. Tài khoản, tư liệu đính kèm, sự kiện và thu chi vẫn giữ ở dòng họ nguồn. Hệ thống tiếp tục kiểm tra xung đột cha mẹ, vòng lặp tổ tiên, quyền chủ họ, hạn mức và phiên bản trước khi nhập. Cần triển khai BE có `POST /genealogy-imports/{id}/draft` trước FE này; không có migration mới.

Sự kiện đang diễn ra hoặc chưa có ngày kết thúc không chặn nhập. Bản xem trước ghi số sự kiện sẽ giữ tại dòng họ gửi; không cần hủy sự kiện hoặc sửa ngày để vượt điều kiện nhập. Sự kiện giữ nguyên lịch/trạng thái và liên kết với hồ sơ gốc đã lưu trữ, vẫn được quản lý ở dòng họ gửi theo quyền hiện có. Hồ sơ riêng tư và địa điểm hạn chế vẫn được bảo vệ. Đề nghị cũ bị chặn bởi sự kiện chỉ cần tạo lại bản xem trước sau khi cập nhật BE.
