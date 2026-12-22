# Demo kết nối gia phả

Dùng hai tài khoản chủ dòng họ ở hai phiên trình duyệt độc lập và cây thử nghiệm. Luồng chuyển dữ liệu sẽ lưu trữ phần nguồn sau khi hoàn tất. Hiện chưa có tự phục hồi.

1. Bên nhận mở **Gia phả → Nhập cây hoặc chi → Nhận gia phả**, tạo mã rồi gửi mã cho chủ dòng họ gửi.
2. Bên gửi chọn **Gửi gia phả**, chọn cây hoặc chi và dán mã. Hệ thống tự kiểm tra mã. Kiểm tra đúng dòng họ nhận, tùy chỉnh thông tin cá nhân và tư liệu nếu cần, rồi đồng ý chia sẻ và gửi.
3. Bên nhận mở đề nghị, tiếp nhận, chọn cây và hồ sơ cho phép bên gửi đối chiếu. Bấm **Tiếp tục chọn cách ghép**. Chọn người bằng tìm kiếm hoặc thẻ chọn nhanh, chọn quan hệ và tên chi. Người gốc mặc định là người bên gửi vừa chọn và tự đổi theo khi đổi người được chuyển. Chỉ bấm **Đổi người gốc** nếu cần chọn khác. Sau khi chọn riêng, muốn trở lại mặc định thì bấm **Dùng người đang chuyển**. Chi có sẵn, chi cha và quyền xem nằm trong phần tùy chỉnh.
4. Lưu kế hoạch để tự tạo bản xem trước. Mặc định mở **Vị trí ghép hai cây**, cây đích bên trái và cây/chi sắp nhập bên phải giữ các đường quan hệ nội bộ. Đường ngang chỉ vị trí ghép đúng hai người. Chuyển sang **Hồ sơ trước khi ghép** hoặc **Cây sau khi ghép** khi cần. Hồ sơ mới có màu xanh lá, hồ sơ dùng lại có màu xanh dương, kèm nhãn chữ. Các vấn đề backend báo phải được xử lý trước khi xác nhận.
5. Hai bên xem và xác nhận ở tài khoản của mình. Bên gửi nhập tên cây để xác nhận ảnh hưởng tới dữ liệu nguồn. Trạng thái cập nhật mỗi 10 giây khi đang xem trang. Khi đủ hai xác nhận, bên nhận đồng ý lưu trữ nguồn, bấm **Thực hiện nhập**, rồi **Mở chi sau nhập**.

Bản trước khi ghép hiển thị các hồ sơ được cho phép chia sẻ. Backend bổ sung sourceEdges và targetEdges trong manifest, chỉ trả quan hệ ACCEPTED có cả hai đầu là hồ sơ đã chia sẻ và còn khả dụng. Sơ đồ không tự tải toàn bộ cây riêng của bên kia. Chưa rõ quan hệ thì giữ hai phần tách rời, không vẽ mũi tên cha–con. Cùng một người dùng đường nét đứt và nhãn, hồ sơ dùng lại màu xanh dương. Tư liệu ngoài cây của người đang thao tác vẫn hiển thị mã do API chưa trả tiêu đề trong phạm vi chia sẻ.

Bản xem trước gắn với phiên bản dữ liệu. Thay đổi kế hoạch hoặc phạm vi yêu cầu hai bên xem và xác nhận lại. Quan hệ “Chưa rõ” cần ghi chú. “Cùng một người” và “Cha/mẹ – con” cần tư liệu đã chia sẻ. Tài khoản, tư liệu đính kèm, sự kiện và thu chi vẫn giữ ở dòng họ nguồn.
