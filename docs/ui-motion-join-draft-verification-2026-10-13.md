# Join draft protection — desktop verification, 13/10/2026

## Phạm vi đã hoàn thành

- `/join`: bảo vệ thông tin đề nghị khởi tạo và checkbox xác nhận mã mời. Nội dung tìm kiếm, tỉnh thành và mã mời chưa xác nhận không bị coi là yêu cầu chưa gửi.
- `/families/:familySlug/join`: bảo vệ các trường yêu cầu, xác nhận và tên tệp minh chứng đã chọn. Stay giữ nguyên bản nhập; Discard trên chuyển trang mở lại form mới với dữ liệu mặc định.
- X, Escape và backdrop trong hộp thoại Join dùng cùng xác nhận bỏ thay đổi. Guard đăng ký chung tiếp tục bảo vệ đường dẫn SPA, browser Back và `beforeunload`.
- Yêu cầu đang chờ khóa trường nhập, checkbox, file picker và nút gửi/đóng. Không cho bỏ thay đổi trong khi xử lý. Giá trị và account ID được chụp cố định khi gửi.
- Lỗi lưu giữ nguyên dữ liệu và minh chứng trong phiên để sửa hoặc thử lại. Thành công giải phóng guard.
- Tra cứu thành công tập trung bàn phím vào vùng dòng họ tìm thấy, kể cả khi tra cứu lại cùng kết quả. Lưu đề nghị tập trung vào vùng yêu cầu đang chờ; gửi yêu cầu chi tiết tập trung vào vùng thành công.
- Khi một native modal cảnh báo pending còn mở lúc lưu xong, focus đợi modal đóng để không rơi vào phần nền đang inert. Hủy/unmount dừng việc chuyển focus.
- Transaction kiểm tra tài khoản trước ghi, và yêu cầu chi tiết kiểm lại sau khi đọc thông tin công khai bất đồng bộ. Yêu cầu queued của phiên đã hết hạn hoặc tài khoản trước không được phát lại cho người mới.

## Tệp thay đổi

- `src/features/auth/JoinPage.tsx`
- `src/features/public/ClanJoinPage.tsx`
- `src/features/auth/join-transaction.ts`
- `src/features/auth/join-result-focus.ts`
- `src/features/public/public-repository.ts`: thêm tham số account ID kỳ vọng tùy chọn, giữ tương thích lời gọi hiện có.
- `src/features/public/public-repository.test.ts`: hai tình huống tài khoản đổi trước/sau bước đọc bất đồng bộ.
- `tests/e2e/desktop-join-draft.spec.ts`: 11 tình huống hành vi mới.
- `tests/e2e/desktop-auth-admin-state.spec.ts`: cập nhật thao tác Escape của consent để xác nhận Discard; giữ kiểm tra xóa consent khi mở lại.

Không chỉnh provider, hook điều hướng chung, CSS, component UI dùng chung hoặc màn ngoài phạm vi Join trong phần việc này. Cơ chế dedup yêu cầu hiện có vẫn giữ nguyên.

## Bằng chứng RED → GREEN

Trước thay đổi, 6/6 tình huống đầu tiên thất bại: không bảo vệ X/Escape, vùng kết quả không nhận focus, thiếu `beforeunload`, thiếu khóa pending và không giải phóng/focus đúng sau retry. Output: `test-results/join-draft-red`.

Trong kiểm tra mở rộng, tình huống để nguyên cảnh báo pending qua lúc thành công phát hiện focus bị chặn bởi native top layer. Output RED: `test-results/join-pending-focus-audit`. Helper focus được bổ sung và tình huống này đã GREEN.

Lệnh Chrome cuối cùng:

```powershell
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5181'
npx playwright test tests/e2e/desktop-join-draft.spec.ts tests/e2e/desktop-auth-admin-state.spec.ts --project=chromium --workers=1 --output=test-results/join-draft-final-all17
```

Kết quả: **17 passed (33.0s)**, desktop 1440 × 1000, Chrome. Bao gồm 11 trường hợp mới và 6 kiểm tra hồi quy hiện có. Test queued account switch đi qua đăng ký/đăng nhập thật của sản phẩm tại tab thứ hai; chỉ tab gốc nhận sự kiện offline để giữ request queued trong khi tab thứ hai vẫn đăng nhập được.

Kiểm tra repository và onboarding:

```powershell
npx vitest run src/features/public/public-repository.test.ts src/features/auth/onboarding.test.ts
```

Kết quả: **2 files, 13 tests passed**. Scoped ESLint, Prettier và typecheck đã đạt. Windows sandbox có lỗi cache SSR `ENOENT` khi chạy Vitest; cùng kiểm tra chạy ngoài sandbox đã đạt.

Ảnh guard chồng trên hộp thoại, đã xem trực quan:

`test-results/join-draft-final-all17/desktop-join-draft-creatio-8e33f-draft-and-Discard-clears-it-chromium/join-creation-stacked-guard-1440.png`

## Giới hạn xác minh

- `beforeunload` được kiểm tra qua sự kiện cancelable; nội dung cảnh báo reload/đóng tab thực tế do trình duyệt cung cấp.
- Yêu cầu hiện vẫn lưu trong adapter trình duyệt. Không tải file lên server, không giả cấp quyền quản trị, không tự liên kết hồ sơ gia phả; phần API cần hợp đồng BE.
- Browser run này là desktop scoped, chưa phải toàn bộ suite hoặc nghiệm thu mobile. Parent task thực hiện build và regression production tổng thể sau khi tích hợp.
