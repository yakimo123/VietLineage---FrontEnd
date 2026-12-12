# Kiểm tra quan hệ và ghi nhận lịch sử trên FE

## Phụ thuộc triển khai

FE dùng hợp đồng `docs/vietnam-consanguinity-api.md` của BE trên nhánh `codex/be-relationship-validation-sync-20261212`. Deploy BE và migration tương ứng trước khi đưa FE này vào sử dụng. Việc kiểm thử bằng H2 riêng không có nghĩa BE đã được triển khai lên môi trường dùng chung.

Không tính điều kiện cấm từ số đời hiển thị, họ tên hoặc chi trên FE. API ghi kiểm tra toàn phạm vi dữ liệu được BE quy định, kể cả phần cây FE chưa tải.

## Các màn hình đã nối

- **Tra xưng hô → chọn hai người:** thêm kết quả kiểm tra quan hệ gia đình từ API `consanguinity`, tách khỏi kết quả cách gọi/xưng hô.
- **Quan hệ & tư liệu → sửa hôn phối:** kiểm tra trước lưu; hiển thị cảnh báo; owner có thể nhập lý do ghi nhận lịch sử và xác nhận đã đối chiếu nguồn.
- **Thêm/cập nhật thành viên, thêm nhanh trên cây:** dùng chung trường lịch sử và cách lập payload hôn phối. Chủ dòng họ bật ghi nhận lịch sử trong form thành viên để có thể chọn hồ sơ họ hàng đang bị bộ lọc hôn phối thông thường ẩn. Tự nối và quan hệ đã có vẫn không được đề nghị thêm lại.
- **Quan hệ đã gỡ khỏi cây:** khôi phục thông thường được BE kiểm tra lại. Hôn phối lịch sử có thao tác xác nhận lại riêng; không tự dùng lại lý do đã lưu để vượt bước kiểm tra.
- **Lưu ý quan hệ:** owner có thể mở từ thẻ hôn phối. Đọc chi tiết khi người dùng yêu cầu, không phát thêm hàng loạt request cho mọi thẻ. Sau thay đổi, cache thuộc phiên hiện tại được làm mới.
- **Excel:** preview nhận tối đa 2.003 cảnh báo. Các dòng `HISTORICAL_PARTNERSHIP_ATTESTATION_REQUIRED` được hiển thị theo cặp mã trong tệp. Checkbox xác nhận nêu rõ trách nhiệm đối chiếu sự kiện lịch sử, luôn bỏ chọn khi đổi tệp hoặc xem trước lại.
- **Gộp hồ sơ:** dịch cảnh báo `PARTNERSHIP_REVIEW` trong preview sang tiếng Việt. Đợt này không xây màn hình nhập cây giữa hai dòng họ.

## API và dữ liệu

`GET /api/v1/family-trees/{treeId}/consanguinity?fromMemberId=…&toMemberId=…`

Repository kiểm tra ID hợp lệ, hai người khác nhau và phản hồi khớp đúng cây/cặp người. Query key chứa tài khoản, cây và cặp hồ sơ; hỗ trợ hủy request. Không tự thêm `includeArchived` hoặc truy cập hồ sơ ngoài quyền đọc để dựng đường huyết thống.

`UNDETERMINED` là chưa tìm thấy bằng chứng cấm trong phần được xem, không phải xác nhận đủ điều kiện kết hôn. `limitReached` luôn hiển thị chưa kiểm tra hết. Kết quả tra cứu không thay thế việc BE kiểm tra lại khi ghi.

POST/PATCH quan hệ giữ endpoint hiện có. PATCH gửi trường đổi và `expectedVersion`; không gửi lại nguyên response. Các trường chỉ đọc `warnings`, `affectedPartnerships`, `affectedPartnershipsTruncated` không được gửi trong payload.

`historicalRecordReason` chỉ gửi khi owner chủ động ghi nhận/xác nhận lại; lý do không rỗng, tối đa 2.000 ký tự. Bỏ chế độ lịch sử của bản ghi đã có gửi `null`. Không suy lịch sử từ ngày quá khứ hoặc trạng thái đã kết thúc. Đổi cặp người, loại, episode, status, nguồn hoặc mở lại ACTIVE cần xác nhận lại theo hợp đồng BE; sửa ghi chú đơn thuần không gửi lại xác nhận cũ.

Ba mã lỗi `CONSANGUINITY_PROHIBITED`, `CONSANGUINITY_REVIEW_REQUIRED`, `CONSANGUINITY_CHECK_INCOMPLETE` được dịch tại API client, giữ dữ liệu người dùng đã nhập. Ngoại lệ lịch sử không biến cảnh báo thành kết luận hợp pháp và không bỏ qua lỗi cấu trúc, quyền hoặc phiên bản.

Response sau thêm/sửa quan hệ có thể trả hôn phối liên quan cần xem xét. FE giữ thông báo này sau điều hướng từ form thành viên/thêm nhanh và hiển thị trong phần sửa quan hệ. Danh sách bị giới hạn có nhắc rà tiếp. Không coi đây là số vi phạm mới phát sinh.

## Kiểm thử và giới hạn

- Unit tests kiểm tra xác nhận lịch sử, thay đổi nguồn/cặp người, mở lại ACTIVE, xóa xác nhận, giới hạn lý do, payload chỉ ghi và phạm vi phản hồi lookup.
- Browser contracts kiểm tra ba nhóm lỗi, owner/member, kết quả chưa xác định, bỏ xác nhận khi đổi nguồn và xác nhận Excel theo đúng tệp.
- `tests/e2e/backend-consanguinity-live.spec.ts` dùng H2 loopback riêng: tạo cha mẹ và hai con giả; kiểm tra BE chặn hôn phối mới; ghi nhận lịch sử qua UI; đọc lại dữ liệu; bỏ ngoại lệ bị chặn; đổi loại phải xác nhận lại; sửa ghi chú giữ lịch sử; gỡ và khôi phục với xác nhận mới. Kiểm tra bố cục 1280×720.
- Email của bài live được giữ trong mailbox thử nghiệm trong bộ nhớ, không gọi dịch vụ gửi email thật. Không dùng DB dùng chung.
- Kết quả kiểm tra toàn dự án và những ca hồi quy còn lỗi được ghi trong mục bàn giao cuối `AI_HANDOFF.md`; không suy toàn bộ test xanh từ một bài live thành công.
