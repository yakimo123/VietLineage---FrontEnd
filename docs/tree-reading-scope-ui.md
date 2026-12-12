# Xem cây theo chi và cây con (FE)

Cập nhật: 12/12/2026. Đây là phạm vi hiển thị, không tách dữ liệu hoặc thay đổi quyền quản lý.

## Luồng xem

- Khi cây có chi hoạt động đã neo trong lượt thăm dò, màn cây mặc định dùng tổng quan giới hạn: gốc + 2 thế hệ, tối đa 200 người/400 quan hệ trên desktop (100/200 trên màn hẹp). Chi con đóng tại người gốc.
- Cây chưa có chi đã neo giữ chế độ xem cũ để tương thích. Người dùng vẫn chọn xem theo chi hoặc cây con khi API chi khả dụng.
- `Các chi` mở danh sách metadata đã được BE cho xem. FE đọc các trang 100 chi theo repository hiện có, tối đa phạm vi 1.000 chi của BE; tìm theo tên trên tập này. Danh sách không suy từ node canvas. Chi chưa có người gốc hiển thị nhưng không mở graph.
- Bấm tên chi: xem riêng bằng `GET /family-trees/{treeId}/branches/{branchId}/graph`. `Mở trong cây` lấy graph chi và ghép vào tổng quan, giữ cạnh thật do BE trả về.
- Chọn người rồi bấm `Cây con`: dùng `GET /family-trees/{treeId}/branch-graph?focusMemberId=...`. Người chưa thuộc chi vẫn xem được; không tạo chi mới.
- `Về chi cha` dùng phân cấp metadata được phép đọc. Breadcrumb không biểu diễn quan hệ huyết thống. `Định vị trong cây chung` mở chi trong tổng quan và đưa gốc chi vào khung nhìn. Với điểm nối ngoài phạm vi đã tải, sơ đồ có thể còn đoạn chưa hiển thị; FE không tự tạo tổ tiên hoặc đường nối.
- `Quay lại vị trí trước` và nút Back của trình duyệt giữ zoom, vị trí cuộn, mức tải và các chi đã mở trong phiên xem. FE lưu ID/phương án mở, đọc lại từng graph từ BE; không khôi phục tên, cạnh hay dữ kiện từ snapshot cũ. Khi version đổi hoặc API từ chối thì bỏ phương án cũ. Các trang mở tiếp từng người và các gốc tải thêm chưa được ghi thành lịch sử điều hướng; có thể cần tải tiếp lại sau khi quay về.

## Liên kết

- Tổng quan: `/tree?treeId=3&clanId=1&view=branches`
- Chi: `/tree?treeId=3&clanId=1&view=branches&scopeBranch=14`
- Cây con: `/tree?treeId=3&clanId=1&view=branches&scopeRoot=130`

`scopeBranch` và `scopeRoot` loại trừ nhau; chỉ chấp nhận số nguyên dương an toàn với JavaScript. Tham số sai hoặc mâu thuẫn không được gửi đến API, trở về tổng quan. `focus` chỉ là người đang chọn, độc lập gốc phạm vi. Liên kết phải qua xác thực và quyền BE như mọi màn khác; không mang token hoặc tên riêng trong URL. Đổi cây/dòng họ/tài khoản hủy trạng thái cũ.

## Bố cục và quyền

- Thanh vị trí luôn có đường về tổng quan kể cả khi tải lỗi hoặc đang tải. Bảng thông tin người đóng khi vào chi/cây con; bấm người mới mở.
- Gom quản lý chi và hạn mức vào `Quản lý` cho owner; thành viên có quyền đọc vẫn dùng `Các chi`. `Công cụ` giữ bố cục, hình thức, xuất sơ đồ và nhập/xuất Excel theo main mới.
- Toàn màn hình giữ cả thanh điều hướng chi; có thể quay về cây chung mà không thoát toàn màn hình.
- Thiết lập độ sâu nằm trong `Chi đang mở và tùy chọn hiển thị`. Nút tải tiếp trên người vẫn hoạt động. Bản đồ nhỏ chỉ thể hiện phần cây đã tải.
- Số người là số đang hiển thị, không phải tổng số hồ sơ dòng họ. Không tính lại đời dòng họ từ gốc chi/cây con hoặc từ graph không đầy đủ. Nút nối lưu trữ giữ nguyên cơ chế chỉ đọc, không làm đứt hậu duệ.
- API lỗi không fallback sang dữ liệu mẫu hoặc graph toàn cây. Không thêm role, API ghi, thư viện UI hoặc migration BE.

## Kiểm chứng

`tree-scope.test.ts` kiểm tra URL, phân cấp thiếu/chu trình và chi làm graph nền. `backend-tree-reading-scope.spec.ts` kiểm tra xem riêng/quay lại, liên kết sau đăng nhập lại, chi ở trang sau, người lưu trữ, thu hồi quyền, phản hồi chậm và cây 10 đời; đã thêm vào danh sách browser contracts của CI. Kết quả chạy và giới hạn nghiệm thu ghi trong `AI_HANDOFF.md`.
