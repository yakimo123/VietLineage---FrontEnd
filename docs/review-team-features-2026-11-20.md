# Soát phần nhóm mới làm trên FE — 20/11/2026

Phạm vi: 14 commit nhóm đưa vào `main` (`21c3065..03e3f7f`, PR #2–#4, 13–16/11), khoảng 8.600 dòng trong 44 tệp giao diện. Người soát: Claude trên máy Duy. Chưa sửa code nào; danh sách để Duy chọn ("sửa 1 và 3").

**Thay đổi này làm gì:**

- Nhóm nối FE với các API BE mới:
  - quyên góp qua SePay (liên kết ngân hàng, mã QR thanh toán, chuyển khoản thử) và hoàn tiền thử nghiệm;
  - cảnh báo trùng tên khi thêm người, mã QR hồ sơ;
  - liên kết từ một hồ sơ sang cây của dòng họ khác;
  - hủy gói dịch vụ, danh bạ dòng họ riêng tư;
  - tra xưng hô chỉ còn chế độ FAMILY ("toàn bộ quan hệ gia đình").
- Lớp gọi API dùng chung chỉ được thêm mã lỗi và câu báo mới, không đổi hành vi cũ.

## Đã kiểm

| Cách kiểm                                                                                                        | Kết quả                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Soát code: tiền, phiên đăng nhập, lộ dữ liệu, trạng thái, chữ hiển thị                                           | Lệnh tiền dùng khóa chống gửi trùng (`idempotency.ts`), có kiểm phiên khi đổi tài khoản. BE cho người đóng đọc các lần hoàn của mình. Mã QR chỉ mở được khi đã đăng nhập và có quyền. Không thấy lỗi sai tiền hay lộ dữ liệu. |
| Chạy chỉ xem trên Docker BE `b698241`: 13 màn với chủ dòng họ, thành viên và người ngoài, ở 1280×720 và 1366×768 | Không tràn ngang, không lỗi trang, không có lệnh ghi. Chỉ còn các lỗi 403 do thiếu quyền, đã biết từ trước. Ảnh ở `CAP\VietLineage-Update-2026-11-20\review\`.                                                                |
| Chạy thật trên H2 riêng, tài khoản giả, jar BE `b698241` build từ bản archive                                    | `tree-navigation-live` 1/1 (hai chủ dòng họ tạo mã, chấp nhận, mở cây, thu hồi); `backend-donation-sepay-live` 1/1                                                                                                            |

## Phải sửa

1. **Mã thô "MEMBERS_ONLY" ở bước đồng ý chia sẻ cây** (`src/features/backend-genealogy/TreeNavigationPanel.tsx:98`, `:231`)
   - **Đây là gì:** câu giải thích khi chủ dòng họ đích xem mã mời, trước khi bấm "Chấp nhận chia sẻ cây này", và câu báo sau khi chấp nhận.
   - **Vấn đề:** chủ dòng họ đọc "các hồ sơ MEMBERS_ONLY", là mã kỹ thuật, nên không biết mình đang cho dòng họ khác xem những gì. Lỗi nằm đúng ở bước đồng ý chia sẻ dữ liệu riêng tư. Mẫu chữ này cũng bị chặn trong quy tắc `technicalCodes` của dự án.
   - **Cách sửa:** thay bằng "các hồ sơ chỉ thành viên dòng họ được xem" ở cả hai chỗ; thêm `expectPlainWords` vào `tests/e2e/tree-navigation-api.spec.ts` ở bước xem mã.
   - **Nếu bỏ qua:** người dùng có thể đồng ý chia sẻ mà không hiểu; hội đồng thấy chữ kỹ thuật ở đúng chỗ nhạy cảm.

## Nên sửa

2. **Cảnh báo trùng tên đẩy ô đang gõ xuống** (`src/features/backend-genealogy/tree-editor/TreeQuickAddDialog.tsx:484`)
   - **Đây là gì:** `DuplicateNameWarning` nằm ở đầu hộp "Thêm con / Thêm vợ chồng…", phía trên phần cha mẹ và ô "Họ và tên".
   - **Vấn đề:** gõ một tên đã có (ví dụ thêm con cho "Trần Văn Đức" rồi gõ đúng tên ấy) thì 0,4 giây sau khung cảnh báo chèn lên đầu hộp. Cả form bị đẩy xuống, ô đang gõ nhảy chỗ. Đo ở 1280×720: hộp không còn vừa màn, ô ngày sinh và ngày mất phải cuộn mới thấy.
   - **Cách sửa:** đặt cảnh báo ngay dưới ô "Họ và tên"; danh sách gọn tối đa 3 người kèm "và N người khác"; giữ nút "Vẫn thêm người mới".
   - **Nếu bỏ qua:** khi demo thêm người, form nhảy lên xuống trong lúc gõ, trông như lỗi.

3. **Chữ tiếng Anh và thuật ngữ kỹ thuật trong luồng SePay thử nghiệm**
   - **Đây là gì:** các câu hiển thị khi dòng họ bật SePay ở chế độ thử, là chế độ nhóm dùng để demo:
     - `RefundDialog.tsx:135`, `:233`, `:376`, `:384`, `:387`, `:456`, `:470`;
     - `BankTransactionsPanel.tsx:16`;
     - `donation-text.ts:115`;
     - `SandboxPaymentForm.tsx:109–110`, `:119`.
   - **Vấn đề:** người đóng góp và quản trị đọc "Sandbox", "SePay Sandbox", và câu "Đang chờ IPN hoặc đối soát xác nhận". IPN là mã kỹ thuật của cổng thanh toán, người dùng không hiểu.
   - **Cách sửa:** đổi "Sandbox" thành "thử nghiệm" (ví dụ "Chuyển khoản thử nghiệm qua SePay"); đổi câu IPN thành "Đang chờ ngân hàng báo kết quả". Thêm `expectPlainWords` vào `backend-donation-sepay.spec.ts` và `backend-donation-refund.spec.ts`.
   - **Nếu bỏ qua:** màn quyên góp, phần dễ bị hội đồng hỏi nhất, lẫn chữ tiếng Anh.

4. **Thu hồi liên kết cây không hỏi lại** (`TreeNavigationPanel.tsx:146–155`, `:177–184`)
   - **Đây là gì:** nút "Thu hồi" và "Thu hồi quyền xem" của chủ dòng họ.
   - **Vấn đề:** bấm một lần là thu hồi ngay. Dòng họ bên kia mất quyền xem; muốn nối lại phải tạo mã mới và chờ chủ dòng họ kia chấp nhận lại.
   - **Cách sửa:** hỏi lại bằng `ConfirmDialog` sẵn có (`src/features/backend-workspace/ConfirmDialog`), nói rõ ai mất quyền xem.
   - **Nếu bỏ qua:** bấm nhầm là mất liên kết giữa hai dòng họ.

5. **Khung "Gia phả liên kết" khó hiểu và nặng** (`TreeNavigationPanel.tsx:187–223`)
   - **Đây là gì:** ở mọi hồ sơ, chủ dòng họ luôn thấy cùng lúc hai form: "Tạo mã mời liên kết" và "Mã mời từ dòng họ khác".
   - **Vấn đề:** không có câu nào nói liên kết làm gì, bên nào cho bên nào xem. Hai nút nhìn như chữ thường. Mã mời "chỉ hiển thị lần này" mà không có nút sao chép; lỡ mất là phải tạo lại.
   - **Cách sửa:**
     - thêm một câu giải thích;
     - gom hai form sau một nút "Liên kết với gia phả khác";
     - thêm nút "Sao chép mã", dùng `copyPublicLink` trong `src/features/public/QrImage`.
   - **Nếu bỏ qua:** khi demo, người xem không hiểu tính năng; mã mời dễ bị mất.

6. **Màn mới của nhóm chưa có kiểm tra chữ dễ hiểu**
   - **Đây là gì:** các test mới (`backend-donation-sepay`, `backend-donation-refund`, `tree-navigation-api`, `backend-member-duplicate-qr`, `subscription-cancellation`) đều chưa gọi `expectPlainWords`, trong khi các màn cũ đều có.
   - **Vấn đề:** vì thiếu kiểm tra này, lỗi 1 và lỗi 3 lọt qua CI.
   - **Cách sửa:** mỗi test thêm một dòng `expectPlainWords(page, '<tên màn>')` ở màn chính.
   - **Nếu bỏ qua:** chữ kỹ thuật mới tiếp tục lọt vào giao diện.

## Có thì tốt

7. **Hoàn tiền gọi API nhiều lần** (`RefundDialog.tsx:77–95`)
   - **Đây là gì:** hộp hoàn tiền, cứ 3 giây lại tải lại, trong tối đa 10 phút.
   - **Vấn đề:** mỗi lần tải, mỗi yêu cầu hoàn lại gọi thêm một API "lần hoàn thử". Kể cả khi dòng họ không bật chế độ thử, hoặc yêu cầu đã xong từ lâu. 10 yêu cầu nghĩa là 12 lời gọi mỗi 3 giây.
   - **Cách sửa:** chỉ gọi khi đang ở chế độ thử, và chỉ cho yêu cầu đang chờ hoàn.
   - **Nếu bỏ qua:** BE nhận nhiều lời gọi thừa khi hộp mở lâu.

8. **Chữ giải thích trong hộp Mã QR trông như cảnh báo**
   - **Đây là gì:** hai câu "Quét mã để mở hồ sơ…" và "Liên kết hiện chỉ dùng trên máy này…".
   - **Vấn đề:** cả hai hiện chữ đậm, màu nâu, giống kiểu phụ đề (xem `review\owner-ma-qr-1280x720.png`).
   - **Cách sửa:** để câu thứ nhất dùng chữ thường; chỉ câu "chỉ dùng trên máy này" mới làm nổi.

## Ngoài FE (báo nhóm BE)

- **Dữ liệu mẫu gói dịch vụ:** gói hiện là "Sandbox 30 ngày — Gói thử nghiệm backend; không dùng làm giá bán thực tế". Đây là dữ liệu của BE, nhóm BE hoặc quản trị nền tảng cần đổi tên trước khi demo.
- **Tài chính sự kiện:** sự kiện tạo mới phải có dự toán đã duyệt thì mới mở được quyên góp gắn sự kiện, nhưng chưa FE nào làm màn dự toán. Đã có trong kế hoạch (phần B4).

**Kết luận:** sửa 1 trước khi demo chia sẻ cây; nên sửa 2–6 trước khi push đợt tiếp.

**Chưa kiểm:**

- `subscription-cancel-live`: cần seed SQL và IPN có ký.
- Hoàn tiền và thanh toán thật qua SePay: cần tài khoản thử SePay và ngrok như máy nhóm.
- Bấm lưu người trùng tên trên H2: phần cảnh báo đã chạy đúng với dữ liệu thật trên Docker, phần lưu dùng luồng thêm người cũ.
