# Kế nhiệm do không hoạt động

Owner mở **Quản lý → Kế nhiệm dòng họ** (`/succession`). Panel **Chuyển quyền khi chủ dòng họ không hoạt động** nhận hai số ngày nguyên 1–36.500, không điền mặc định. Owner phải chỉ định người kế nhiệm chính toàn họ và người nhận đồng ý chỉ định trước. Lưu thời hạn yêu cầu thêm một lần đồng ý riêng của người nhận qua **Thông báo → Xem chi tiết**.

Trình tự: đồng ý cấu hình → theo dõi hoạt động → đủ số ngày không hoạt động thì cảnh báo → chờ đủ số ngày đã chọn → tự chuyển quyền nếu vẫn hợp lệ. Owner trở lại hủy thời gian chờ. Có nút check-in và tắt; người nhận được rút đồng ý. Đổi thời hạn cần đồng ý lại. Thời hạn phản đối 14 ngày trong hồ sơ kế nhiệm cũ không thay đổi.

Hoạt động là đăng nhập thành công hoặc thao tác bàn phím/con trỏ thật trên ứng dụng đang hiển thị. Tài khoản dùng chung mốc hoạt động giữa các dòng họ. Để tab mở, refresh token và polling không giữ owner hoạt động. FE gửi pulse tối đa mỗi 30 giây, hiển thị lỗi nếu không ghi nhận; BE quyết định người dùng/thời gian. Worker Spring mặc định quét mỗi giờ; cảnh báo hiện chỉ nằm trong hộp thư ứng dụng.

API `/clans/{clanId}/inactivity-succession` dùng GET/PUT/DELETE và POST `/consent`, `/check-in`; pulse dùng POST `/users/me/activity`. Repository kiểm schema, clan ID và ngày nguyên; mọi thay đổi cấu hình/consent dùng `expectedVersion`. GET trả `canManage` để UI không hiển thị thao tác owner cho người đã mất quyền. BE vẫn kiểm quyền mỗi request.

Query key gắn tài khoản và clan, không giữ cache sau unmount. Component đổi key khi chuyển tài khoản/clan. Khi ghi thất bại, hiển thị lỗi và tải lại trạng thái, không tự gửi lại lệnh. Cấu hình BLOCKED/INVALIDATED không tự khôi phục; cần owner cấu hình và người nhận đồng ý lại.

Kiểm thử repository, replay desktop `tests/e2e/inactivity-succession.spec.ts`, cùng script Chrome thật `tests/support/inactivity-live.mjs` được BE `InactivitySuccessionHttpTest` gọi trên H2 riêng. Script dùng hai tài khoản synthetic, đăng nhập thật, lưu cấu hình, reload, đồng ý, check-in, rút đồng ý và xác minh dữ liệu trong DB. Không dùng tài khoản hay DB vận hành.

Mã nhận gia phả tại `/genealogy-imports` đã đổi sang tạo/sao chép mã, có menu **Gia phả → Nhập cây hoặc chi** cho owner. Vẫn nhận liên kết cũ. Lỗi phân biệt cùng dòng họ, mã hết hạn, chủ thay đổi, mã sai, quyền và kết nối; hiển thị mã lỗi để hỗ trợ chẩn đoán.

Triển khai BE/migration trước FE. Chi tiết trạng thái, worker, migration và endpoint trong BE `docs/inactivity-succession-api.md`; kết quả và giới hạn kiểm thử cuối phiên trong `AI_HANDOFF.md`. Chưa deploy website.
