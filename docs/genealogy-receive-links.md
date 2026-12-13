# Liên kết nhận gia phả

Chủ họ nhận mở Nhập cây hoặc chi → Tạo liên kết nhận gia phả → Sao chép liên kết. Chủ họ nguồn mở liên kết, chọn dòng họ nguồn đang quản lý, kiểm tra dòng họ nhận và xác nhận tên/mã được trả về trước khi gửi đề nghị.

POST `/genealogy-imports/receive-links` nhận `{ clanId }`, trả `{ token, expiresAt }`. POST `/genealogy-imports/receive-links/resolve` nhận `{ sourceClanId, token }`, trả `{ clanId, name, code, expiresAt }`. Mã có chữ ký HMAC riêng mục đích, hạn 7 ngày, gắn owner và ownershipVersion. Chỉ chủ dòng họ nhận tạo; chỉ chủ dòng họ nguồn kiểm tra. Không cấp quyền nhập tự động hoặc thay đổi bước hai chủ xác nhận. Không tiết lộ hồ sơ, email, ID chủ họ qua kết quả lookup.

FE đưa mã trong fragment của URL để không gửi theo request URL đến máy chủ. Luồng đăng nhập hiện giữ fragment trong returnTo. Khi thay giá trị nhập hoặc kiểm tra lại, xác nhận người nhận cũ bị xóa; nút gửi khóa đến khi xác nhận đúng dòng họ. Có thể sao chép thủ công từ ô khi Clipboard API không khả dụng.
