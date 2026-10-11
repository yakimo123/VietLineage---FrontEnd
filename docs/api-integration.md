# Hợp đồng tích hợp API

Tài liệu này ghi ranh giới tích hợp của frontend hiện tại. Nhóm chưa cung cấp đặc tả endpoint production; các đường dẫn xác thực trong mã là đề xuất để thảo luận, không phải hợp đồng đã được BE xác nhận. Xem [bàn giao FE → BE](backend-handoff.md) để biết từng miền dữ liệu và các quyết định còn mở, và [kiến trúc frontend](frontend-architecture.md) để biết quy ước thư mục.

## Ranh giới trong mã nguồn

- `.env.example` chọn `VITE_DATA_MODE=mock`; `src/shared/config/env.ts` định nghĩa `mock` hoặc `api`. Mock dùng fixture/adapter phát triển trong `src/mocks` hoặc feature repository. `VITE_DATA_MODE=api` **chưa làm ứng dụng sẵn sàng production**: auth có adapter HTTP theo hợp đồng đề xuất, còn các miền chưa có adapter BE đầy đủ. Những thao tác chưa nối có thể báo lỗi tích hợp; chế độ này không tự chuyển sang fixture như dữ liệu thật.
- `src/shared/api/client.ts` cung cấp `apiRequest<T>(path, schema, options)` và `ApiError`. Helper đọc `VITE_API_BASE_URL`, chỉ nhận path tương đối bắt đầu bằng `/`, dùng `credentials: 'include'`, timeout mặc định 15 giây, phân loại một số lỗi HTTP và kiểm tra JSON bằng Zod schema của caller. Cookie/CSRF/CORS vẫn phải thống nhất với BE.
- `src/features/auth/api/auth-api.ts` là nơi duy nhất có endpoint dự thảo (đăng nhập, đăng ký, khôi phục, `/auth/me`, đăng xuất và OAuth handoff). Mock mode không gửi email hay khởi động OAuth; callback thật cần BE. Không coi những path dự thảo là API đã tồn tại.
- Các repository theo feature (`members`, `public`, `administration`, `events`, `notifications`, `heritage`) là biên của trang/hook. React Query quản lý dữ liệu async/cache, Zod kiểm tra input và phản hồi, còn adapter quyết định nguồn dữ liệu. `src/shared/lib/demo-storage.ts` dùng tiền tố `vietlineage.demo.v1.` cho dữ liệu nghiệp vụ cục bộ.
- `src/features/auth/api/offline-accounts.ts` là adapter tài khoản thử: đăng ký, kiểm tra password verifier có salt, phiên có hạn dùng và danh tính riêng từng tài khoản. Phiên thường ở `sessionStorage`; ghi nhớ đăng nhập ở `localStorage`. `session.tsx` xóa cache theo vòng đời đăng nhập/đăng xuất. Đây là kiểm tra cục bộ để thử UX, **không phải xác thực máy chủ hay quyền đáng tin cậy**. Không gửi tài khoản/mật khẩu thử này lên production.
- Dữ liệu clan hiện chỉ có một dòng họ hư cấu. Mã mời cấp vai trò member và không tự gắn `memberId`. Bản nháp, sở thích, thông báo đã đọc và RSVP cá nhân gắn với account ID; nội dung gia phả/sự kiện dùng chung trong dòng họ đó. Tạo dòng họ mới hiện lưu yêu cầu thiết lập chờ xử lý, không đưa người dùng vào một workspace khác nhưng dùng nhầm fixture cũ.

`VITE_API_BASE_URL` có thể để trống khi chạy mock. Khi có hợp đồng BE, đặt URL gốc trong `.env.local` hoặc biến môi trường khi build. Không đặt token, mật khẩu hoặc khóa bí mật trong biến `VITE_*`: Vite đưa chúng vào bundle công khai.

## Cần thống nhất trước khi nối backend

| Phần                    | Quyết định cần có                                                                                                                                                                         |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Xác thực và phiên       | Đăng nhập, hết phiên, đăng xuất, cookie/token, OAuth redirect/state, CORS và CSRF. `credentials: 'include'` là cách transport hiện gửi request, chưa quyết định toàn bộ chính sách phiên. |
| Phân quyền và duyệt     | Vai trò/khả năng theo dòng họ, đề xuất sửa hồ sơ, quyết định duyệt, lịch sử bất biến và lỗi `401`/`403`/`409`. `SessionGate` và vai trò mock chỉ điều khiển UI.                           |
| Thành viên và gia phả   | ID ổn định, trường/ngày không biết, quan hệ cha/mẹ/hôn phối, `Đời` so với `Thế hệ`, phiên bản hồ sơ và xử lý liên kết hỏng.                                                               |
| Công khai và QR         | DTO công khai chọn trường riêng, đồng ý hiển thị, ID công khai, cấp lại/vô hiệu QR trên server, và yêu cầu tham gia có xác minh. Dữ liệu private không được trả về rồi chỉ ẩn bằng CSS.   |
| Sự kiện và RSVP         | Trạng thái nháp/công bố, ngày giờ/múi giờ, người tham dự, phản hồi lặp lại, giới hạn khách đi cùng, tài liệu và quyền xem.                                                                |
| Thư viện, AI, thông báo | Upload/MIME/kích cỡ, URL có quyền, consent và lưu kết quả AI, chủ sở hữu nội dung, kênh gửi thông báo và trạng thái đã đọc. UI phục hồi ảnh hiện không gửi tệp hoặc tạo kết quả AI.       |
| Danh sách và lỗi        | Tìm kiếm/lọc/phân trang, chuẩn lỗi và lỗi theo trường, đồng thời lập schema Zod/contract tests cho phản hồi đã thống nhất.                                                                |

Sau khi thống nhất, ghi endpoint, request/response schema, mã lỗi và ví dụ trong OpenAPI hoặc tài liệu BE. Cập nhật adapter và contract tests theo đặc tả đó. Route hoặc nút trên frontend không tự tạo quyền hay endpoint.

## Trình tự chuyển sang dữ liệu thật

Ảnh/tài liệu cá nhân hiện được lưu trong IndexedDB theo account ID, album và metadata cá nhân
cũng tách theo tài khoản; tư liệu sự kiện dùng kho cục bộ của dòng họ hư cấu duy nhất. Những tệp
này tồn tại sau tải lại trang nhưng không phải upload lên BE, không đồng bộ hoặc sao lưu.
Không gửi dữ liệu thử này lên máy chủ khi chuyển chế độ nếu chưa có xác nhận và quy tắc di chuyển.

1. Chốt hợp đồng và chính sách quyền/riêng tư với BE, nhất là cookie/CSRF, public projection, review và media. Xác nhận hoặc thay các path auth dự thảo.
2. Viết HTTP adapter cho từng feature sau khi có schema phản hồi. Giữ mapping DTO → kiểu hiển thị trong adapter, query key rõ ràng và invalidation sau mutation; không gọi `fetch` rải rác trong component.
3. Nối phiên thật và thay từng mock repository. API mode phải xử lý tải/lỗi/hết phiên rõ ràng. BE thực thi mọi quyền, duyệt, phát hành, hủy QR và bảo vệ dữ liệu.
4. Kiểm thử schema/adapter với phản hồi hợp lệ và sai định dạng, sau đó kiểm thử luồng với BE thử nghiệm. Giữ thông báo giới hạn tại những thao tác chưa có dịch vụ; không giả thành công chỉ để hoàn tất luồng UI.
