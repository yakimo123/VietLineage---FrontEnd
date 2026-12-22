# Demo kết nối gia phả

Dùng hai tài khoản chủ dòng họ ở hai phiên trình duyệt độc lập và cây thử nghiệm. Luồng chuyển dữ liệu sẽ lưu trữ phần nguồn sau khi hoàn tất. Hiện chưa có tự phục hồi.

1. Bên nhận mở **Gia phả → Nhập cây hoặc chi → Nhận gia phả**, tạo mã rồi gửi mã cho chủ dòng họ gửi.
2. Bên gửi chọn **Gửi gia phả**, chọn cây hoặc chi và dán mã. Hệ thống tự kiểm tra mã. Kiểm tra đúng dòng họ nhận, tùy chỉnh thông tin cá nhân và tư liệu nếu cần, rồi đồng ý chia sẻ và gửi.
3. Bên nhận mở đề nghị, tiếp nhận, chọn cây và hồ sơ cho phép bên gửi đối chiếu. Bấm **Tiếp tục chọn cách ghép**. Chọn người bằng tìm kiếm hoặc thẻ chọn nhanh, chọn quan hệ, người gốc và tên chi. Chi có sẵn, chi cha và quyền xem nằm trong phần tùy chỉnh.
4. Lưu kế hoạch để tự tạo bản xem trước. Chuyển giữa **Hồ sơ trước khi ghép** và **Cây sau khi ghép**. Hồ sơ mới có màu xanh lá, hồ sơ dùng lại có màu xanh dương, kèm nhãn chữ. Các vấn đề backend báo phải được xử lý trước khi xác nhận.
5. Hai bên xem và xác nhận ở tài khoản của mình. Bên gửi nhập tên cây để xác nhận ảnh hưởng tới dữ liệu nguồn. Trạng thái cập nhật mỗi 10 giây khi đang xem trang. Khi đủ hai xác nhận, bên nhận đồng ý lưu trữ nguồn, bấm **Thực hiện nhập**, rồi **Mở chi sau nhập**.

Bản trước khi ghép hiển thị các hồ sơ được cho phép chia sẻ. API hiện chưa cung cấp quan hệ đầy đủ của hai cây trong bản này. Chọn người dùng thẻ hồ sơ và tìm kiếm, sơ đồ quan hệ hiển thị trong bản sau khi ghép do backend tính. Tư liệu ngoài cây của người đang thao tác vẫn hiển thị mã do API chưa trả tiêu đề trong phạm vi chia sẻ.

Bản xem trước gắn với phiên bản dữ liệu. Thay đổi kế hoạch hoặc phạm vi yêu cầu hai bên xem và xác nhận lại. Quan hệ “Chưa rõ” cần ghi chú. “Cùng một người” và “Cha/mẹ – con” cần tư liệu đã chia sẻ. Tài khoản, tư liệu đính kèm, sự kiện và thu chi vẫn giữ ở dòng họ nguồn.
