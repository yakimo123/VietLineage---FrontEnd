# Lưu ảnh AI phục hồi vào album

Khi yêu cầu AI ở trạng thái `DONE`, người gửi có thể chọn một album của cùng dòng họ từ màn hình Phục hồi ảnh AI. Danh sách album dùng tìm kiếm và phân trang hiện có. Sau khi lưu, giao diện hiện liên kết tới album và làm mới dữ liệu thư viện.

FE chỉ gửi `POST /api/v1/clans/{clanId}/restoration-requests/{requestId}/album` với `{ "albumId": number }`. BE xác nhận thành viên ACTIVE, người gửi đúng chủ yêu cầu riêng tư, kết quả hoàn tất và album thuộc dòng họ đó. Lệnh lưu lại cùng album có tính lặp an toàn; album khác trả xung đột. Kết quả là một `MediaAsset` đang gắn với yêu cầu phục hồi; chữ ký tải ảnh chỉ cấp qua kiểm tra quyền đọc asset của media. Ảnh gốc vẫn tải được riêng người gửi.

Album viewer thấy chú thích “Ảnh phục hồi bằng AI”. Xóa asset khỏi album chỉ gỡ liên kết album để yêu cầu riêng tư vẫn giữ kết quả. Không có lần chạy AI hay lượt quota mới. Người có quyền đọc album sẽ thấy kết quả sau khi lưu, như nội dung media khác trong album.
