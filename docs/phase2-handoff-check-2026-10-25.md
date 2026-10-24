# Kiểm tra bàn giao đợt 2 — 25/10/2026

**Cập nhật:** sau bước kiểm tra bên dưới, Duy yêu cầu làm tiếp ngay trên source hiện có. Codex đã triển khai đợt 2 độc lập, giữ đợt mẫu và không chờ gói Claude. Bản ghi dưới đây là lịch sử kiểm tra trước triển khai, không phải yêu cầu Duy phải gửi tệp để tiếp tục. Xem kết quả mới tại [kiểm tra đợt 2](phase2-motion-audit-2026-10-25.md).

Duy yêu cầu kiểm tra phần Claude đã làm, rồi tiếp tục đợt 2. Đây là kết quả rà soát nguồn đang có, chưa phải nghiệm thu đợt 2.

## Nguồn đã kiểm tra

- Working tree `VietLineage---FrontEnd`: vẫn là các thay đổi đợt mẫu danh sách thành viên, CI, kế hoạch và bàn giao của Codex; chưa thấy code đợt 2.
- `AI_HANDOFF.md`: mục cuối là đợt mẫu của Codex ngày 24/10, chưa có mục bàn giao đợt 2.
- Thư mục `_claude_sync`: gói mới nhất theo số thứ tự là c24, chỉ chứa `AI_HANDOFF.md`; các bản kê `device-dirty-c23` ghi nhận đúng các tệp đợt mẫu, không phải code đợt 2.
- Ảnh và cửa sổ Claude cho biết 3 tệp sửa, 5 tệp tạo, 238 bước. Chưa đọc được nội dung các tệp đó hoặc lấy được gói bàn giao mới. Không coi ảnh/tổng số bước là bằng chứng source đã được đồng bộ.

Không thay source FE/BE, không commit/push/deploy, không chạy lại bộ kiểm thử để gán kết quả cho code Claude chưa có. Các con số 997 unit và 35 Chromium trong bàn giao trước chỉ áp dụng cho đợt mẫu thành viên đã kiểm tra.

## Những điểm cần rà khi có source đợt 2

1. **Danh sách dài:** `src/shared/lib/list-motion.ts` dừng khi tổng phần tử DOM có `data-list-key` vượt 24, trước khi lọc theo viewport. Đây là giới hạn có chủ ý của đợt mẫu 20 hồ sơ/trang; phê duyệt có thể tải 100 và các màn khác tải tiếp nhiều trang. Không gắn helper rồi khẳng định danh sách dài đã có hiệu ứng. Cần giải pháp đo/hủy phù hợp và kiểm thử danh sách dài.
2. **Phê duyệt:** `backend-admin/ApiApprovalsPage.tsx` dùng React key `id-version`; query chi tiết trong `backend-admin/queries.ts` cũng có version riêng. Nếu giữ identity theo ID để tránh nháy, vẫn phải đọc lại chi tiết theo version và bảo toàn lý do đang nhập khi lỗi/409. Chỉ phản hồi thành công sau BE.
3. **Bài viết:** `backend-website/pages/WebsitePosts.tsx` và `ApiWebsiteEditorPage.tsx` đã có pending, SavedMark và invalidation sau thành công. Muốn nhấn đúng hàng vừa lưu cần truyền ID từ kết quả BE, không suy từ vị trí danh sách hoặc tự gọi lưu nháp là xuất bản.
4. **Yêu cầu/phản ánh:** `backend-reports/pages/ApiRequestsPage.tsx` và `ReportDialogs.tsx` phải giữ chính sách đang khóa, quyền và các kết luận BE chưa hỗ trợ. Mục vừa gửi/cập nhật chỉ đổi trạng thái sau xác nhận BE; không mở policy để quay minh họa.
5. **Thông báo:** `backend-events/pages/ApiNotificationsPage.tsx` có mutation đọc riêng, không dùng cơ chế mock `read-feedback`. Hiện các lệnh đọc chạy tuần tự; nếu một lệnh sau lỗi, các lệnh trước có thể đã thành công nhưng `onSuccess`/invalidation không chạy. Cần kiểm trường hợp thành công một phần, đọc lại inbox và số chưa đọc, không báo toàn bộ thành công.
6. **Phạm vi và chuyển động:** không giữ clone/nội dung đã mất quyền để animate thoát; hủy khi đổi tài khoản/dòng họ/cây, lỗi hoặc giảm chuyển động. Giữ font, palette và bố cục Stitch; không thêm hệ thống toast cạnh tranh.

## Cần để tiếp nhận chính xác

Gói ZIP/patch hoặc các tệp mới nhất Claude đã sửa/tạo trong đợt 2, kèm đường dẫn và bàn giao nếu có. Giữ nguyên bản hiện tại để đối chiếu; không chạy lại gói đồng bộ cũ hoặc ghi đè toàn bộ repo. Sau khi có source: so diff, tích hợp phần còn dở, kiểm thử chậm/lỗi/409/đổi quyền, quay trước–sau và cập nhật `AI_HANDOFF.md` với kết quả thực tế.
