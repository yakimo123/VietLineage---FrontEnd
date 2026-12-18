# Chỉnh sửa chi trên cây gia phả

Ngày 13/12/2026.

Trang Chi được giao và drawer thông tin chi không còn form Chỉnh sửa gia phả trong chi. Liên kết Xem chi trên sơ đồ mở đúng phạm vi chi bằng scopeBranch.

Trưởng chi có quyền quản lý đang hoạt động chọn người trên cây, rồi dùng nút Thêm con hoặc Sửa hồ sơ trong chi. Thêm con dùng chung TreeQuickAddDialog với chủ dòng họ và gọi API tạo người trong chi một lần để lưu hồ sơ cùng quan hệ. Có thể chọn con ruột, con nuôi hoặc con pháp lý. Con ruột cần cha mẹ hiện hữu, cùng phạm vi được phép và có hôn phối hợp lệ. Con nuôi hoặc pháp lý hiện ghi một cha/mẹ mỗi lần. API này chưa hỗ trợ tạo cha/mẹ chưa rõ tên, ngày nhận hoặc thêm người phối ngẫu mới nên những lựa chọn tương ứng không được mở trong form của trưởng chi.

Sửa hồ sơ trong chi giữ phạm vi sửa họ tên của form cũ. Hộp thoại đọc lại hồ sơ và gửi expectedVersion. BE kiểm tra quyền hiện tại và phạm vi chi ở mỗi lần ghi. Các nút trên cây được suy từ đường cha–con đang tải và dừng tại gốc chi khác, kể cả chi đã lưu trữ. Nút nối lưu trữ chỉ nối đường đến hậu duệ.

Clan Manager dùng capability canManageMemberProfiles để thấy Thêm thành viên và Chỉnh sửa hồ sơ trên cây. Tạo hồ sơ rời và sửa hồ sơ dùng API hồ sơ hiện có. Quyền thêm/sửa cạnh quan hệ, quản lý chi và lưu trữ của chủ dòng họ không được cấp thêm từ thay đổi UI này.

Bộ kiểm tra liên quan gồm backend-branch-tree-editor.spec.ts, backend-branches.spec.ts và backend-tree-member-menu.spec.ts. Harness tests/support/BranchTreeLive.java và branch-tree-live.mjs chạy HTTP thật trên H2 riêng, sửa tên, tạo con và tải lại cây. Kết quả thực tế của phiên được ghi trong AI_HANDOFF.md.
