# Nghiệm thu P1, nền tảng và mẫu desktop VietLineage

Ngày: **13/10/2026**. Thực hiện sau khi Duy duyệt `ui-motion-masterplan-2026-10-13.md`. Trạng thái: **mẫu sẵn sàng, chờ Duy duyệt trước rollout**. Không phải nghiệm thu toàn bộ kế hoạch nâng cấp.

Skill `app-builder` được dùng để giữ thứ tự kế hoạch → duyệt → triển khai theo module → kiểm chứng → preview. Các nhóm sở hữu tệp riêng, root tích hợp router/guard/shared UI và nghiệm thu production. Giữ feature-based, lazy routes, React Query, lớp repository/mock; không cài thư viện animation mới.

## Các lỗi được kiểm chứng và sửa

| Hạng mục                         | Bằng chứng trước sửa                                                                | Kết quả sau sửa                                                                                                             |
| -------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Form sự kiện gửi lặp             | Khi offline, dispatch submit nhiều lần tạo **3 record** sau reconnect               | Ref khóa transaction ngay trong cùng tick; pending khóa form, agenda, tư liệu; chỉ **1 record**, giữ đúng snapshot          |
| Editor công khai ghi đè bản nhập | Lưu A khi offline → sửa B làm mutation.reset mở lại nút → online nhận A đè B        | Không reset observer hoặc thay draft trong transaction; khóa input/style/section/file/reset/publish; thử lại không mất nháp |
| Rời form âm thầm                 | Trước đó một số form chỉ có chữ “chưa lưu”, không bảo vệ Back/sidebar/đổi người     | Một blocker ứng dụng + native beforeunload; Stay/Discard rõ, giữ nháp khi Stay/lỗi; không tự lưu dữ liệu nhạy cảm           |
| Cảnh báo cũ sau khi lưu xong     | Ca review mới tái hiện hộp cảnh báo còn mở sau pending-save thành công ở phân quyền | Tự đóng/reset cảnh báo khi không còn thay đổi; ở lại màn đã lưu, không tự thực hiện điều hướng cũ                           |

Bằng chứng RED chỉ dùng để chứng minh lỗi, không tính là nghiệm thu: `test-results/event-save-safety-before`, `test-results/event-save-duplicate-before`, `test-results/public-editor-transaction-baseline-approved`, `test-results/guard-pending-review-baseline`. Lần kiểm tra localhost chưa khởi động gây connection-refused là lỗi hạ tầng, không dùng làm bằng chứng bug sản phẩm.

## Bảo vệ bản nhập và transaction

- `src/app/providers/UnsavedChangesProvider.tsx` quản lý **một** React Router blocker, modal bàn phím/Escape/backdrop/focus return và beforeunload. Data router bọc route tree hiện có; không đổi URL/gate nghiệp vụ.
- `src/shared/lib/use-unsaved-changes.ts`: đăng ký dirty/pending; `markClean` đồng bộ trước navigate, `confirmDiscard` cho thao tác thay thế bản nhập tại chỗ.
- Thành viên mới/sửa/cá nhân: snapshot gồm dữ liệu form và ảnh, visibility, lý do, minh chứng, vợ/chồng nếu màn có trường đó; nháp đã lưu được mở lại theo account. Gửi đề xuất vẫn không áp dụng vào gia phả.
- Sự kiện: snapshot gồm agenda và tư liệu; tệp tạm được giữ để retry, giải phóng khi bỏ bản nhập. Danh sách tham dự hỏi trước khi tải lại và mất thay đổi; xung đột vẫn giữ cơ chế kiểm tra bản mới hơn.
- Editor công khai: dirty gồm ảnh đang đọc và nội dung section chưa áp dụng; validation nối lỗi từng trường, focus lỗi đầu; draft/apply/public tiếp tục tách riêng.
- Phân quyền: đổi người/bộ lọc làm đổi editor phải xác nhận; lỗi lưu giữ lựa chọn để thử lại. Chức vụ không tự cấp vai trò server.
- Riêng tư: lưu thành công mới clear guard; không đổi cài đặt của account khác. Đăng xuất hỏi **trước** xóa phiên; hết phiên/đổi account/role/clan không bị nháp cũ chặn hoặc lộ lại.
- Khi đang lưu, không cho Discard/đi khỏi transaction; khi lỗi thì mở lại thao tác chỉnh/thử lại. Trình duyệt quyết định nội dung cảnh báo native khi đóng/reload tab.

## Phần visual/motion đã áp dụng ở mẫu

- Giữ logo Stitch, local Be Vietnam Pro, xanh `#012D1D`, vàng `#C6922E`, vàng sáng `#F4D58D`, giấy `#F5F0E6`, surface `#FBF8F1`; chữ vàng nhỏ dùng `#885B25`.
- Giữ nguyên ảnh gia đình đã khôi phục. Nguồn cũ 512px vẫn có giới hạn độ nét; không thay ảnh hoặc upsample giả chất lượng.
- Token dùng chung: control 160ms, selection 180ms, workspace opacity 220ms, dialog opacity 180ms, public reveal 520ms (420–560ms). Reveal một lần, visible-by-default, hủy khi focus/reduced-motion/ẩn trang.
- Home: hover đổi màu/shadow và icon, **không dịch vùng click**. Không thêm animation chạy lặp hoặc carousel.
- Dashboard/công khai/gia phả có skeleton theo khối; placeholder tĩnh, không tạo hồ sơ/đường nối/số liệu hoặc tiến trình giả.
- Gia phả: giữ thuật toán port/union/zoom/pan. Chỉ chuyển màu đường nối và trạng thái card; không transform node/ancestor để trang trí. Canvas có cuộn/pan nội bộ chủ động, không làm document tràn.
- Các màn khác chỉ nhận phần bảo vệ dữ liệu/shared foundation phù hợp; chưa rollout redesign/UX mới toàn bộ module.

## Kiểm chứng tích hợp mới

| Kiểm tra            | Kết quả                                                                         |
| ------------------- | ------------------------------------------------------------------------------- |
| TypeScript          | Đạt                                                                             |
| ESLint              | Đạt                                                                             |
| Prettier            | Đạt                                                                             |
| Unit                | **296/296**, **47 file**                                                        |
| Production build    | Đạt; entry JS khoảng 486.20 kB / gzip 149.18 kB, chưa gọi là benchmark tải mạng |
| Chromium production | **188 đạt**, **1 skip** (ca chỉ dành cho mobile), không retry                   |
| `.last-run.json`    | `status: passed`, `failedTests: []`                                             |
| `git diff --check`  | Không có lỗi whitespace; cảnh báo LF/CRLF là cấu hình Git hiện có               |

Output nghiệm thu: `test-results/ui-upgrade-pilot-production-2026-10-13`. Không cộng số lượt scoped vào 188. Bộ test bao gồm đủ 36 route/state nguồn, permission/account/public privacy, upload/retry, pending mutations, Back/Forward, reduced-motion, tree geometry và palette. Mở đủ route không đồng nghĩa giống từng pixel Stitch.

Test cũ được sửa đúng hành vi đã duyệt: Hủy thay đổi phân quyền nay xác nhận trước; reload tham dự nay xác nhận bỏ nháp; motion workspace 180ms → token 220ms. Không xóa ca hay nới kiểm tra để che lỗi.

Lệnh tái kiểm tra (preview đang mở tại 5176):

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
npm.cmd run test -- --pool=threads --maxWorkers=1
npm.cmd run build
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5176'
npx.cmd playwright test --project=chromium --workers=2 --output=test-results/ui-upgrade-pilot-production-2026-10-13
```

## Ảnh mẫu đã xem

`tests/e2e/desktop-ui-pilot.spec.ts` chụp Home, ảnh gia đình, công khai, dashboard, gia phả tại **1280, 1366, 1440, 1920px**, cao viewport 1000px. Đây là containment/pilot evidence, chưa thay thế mọi tổ hợp chiều cao/zoom trong kế hoạch đầy đủ.

Root trực tiếp xem Home/công khai/dashboard/gia phả **1440**, Home **1280**, ảnh gia đình **1920**. Ảnh trong output production:

- `desktop-ui-pilot-four-scre-e3cdc--stable-controls-and-assets-chromium/`: `home-1440.png`, `clan-1440.png`, `dashboard-1440.png`, `tree-1440.png`.
- `desktop-ui-pilot-four-scre-bd664--stable-controls-and-assets-chromium/home-1280.png`.
- `desktop-ui-pilot-four-scre-6f765--stable-controls-and-assets-chromium/family-1920.png`.

Các test geometry, nội dung dài, public modal, palette và breakpoint có ảnh bổ sung cùng output. Chưa tạo golden visual snapshot vì Duy chưa duyệt mẫu; không tự lấy ảnh hiện tại làm chuẩn pixel.

## Điểm dừng và phần tiếp theo

Mở preview Home tại `http://127.0.0.1:5176/`; ba mẫu còn lại: `/families/nguyen-dinh`, `/dashboard`, `/tree`. Hai màn workspace cần tài khoản thử như trước.

**Dừng để Duy duyệt mẫu**, sau đó mới rollout searchable picker, giữ ngữ cảnh danh sách, lịch +N, viewer/batch uploads, trạng thái thông báo, tabs/profile và nâng cấp quản trị. Stress 100/500/1.000 hồ sơ, 10 sự kiện/ngày, bảng nhân sự lớn, visual regression/CI và mobile còn ở đợt sau, chưa tuyên bố đã hoàn tất.

Ma trận: `docs/ui-upgrade-screen-matrix-2026-10-13.md`. Export có 36 HTML nhưng phần lớn PNG là placeholder; không có kiểm tra Stitch live mới hoặc baseline ảnh đầy đủ. Nghiệp vụ deprecated không được khôi phục chỉ vì xuất hiện trong HTML.

BE/OAuth thật, email, AI, upload máy chủ, thanh toán, audit/quyền server chưa được tích hợp/nghiệm thu. Không reset dữ liệu người dùng, commit, push, deploy hoặc gửi nội dung sang tài khoản khác.
