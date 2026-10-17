# VietLineage — kiểm chứng đợt 1–2 và bộ mẫu desktop

Bắt đầu: **13/10/2026**. Cập nhật: **14/10/2026**, Asia/Bangkok.

Phạm vi: kế hoạch đã được Duy duyệt, kiểm hiện trạng, sửa lỗi ưu tiên và hoàn thiện mẫu đại diện trước khi áp dụng rộng. Trạng thái: **đợt 1–2 đã kiểm chứng; chờ Duy xem mẫu visual trước rollout rộng**.

## Hiện trạng và nguồn đối chiếu

- Baseline mới trước sửa: **17 ca Chromium đạt**, bao gồm mở 36 màn/trạng thái nguồn, profile tabs và chụp Home/công khai/dashboard/tree cùng form/table/dialog tại 1280/1366/1440/1920 px. Output: `test-results/desktop-next-baseline-live-2026-10-13`.
- Giữ xanh rừng–vàng–kem, logo gốc, Be Vietnam Pro và ảnh gia đình đã chọn. Tham chiếu composition từ HTML Stitch cục bộ và ảnh hợp lệ đã cung cấp.
- Export thiếu PNG đầy đủ: 35 tệp `screen.png` là placeholder. Không chứng nhận mọi màn giống Stitch live từng pixel.
- Lượt đầu không truy cập được máy chủ trong sandbox; chỉ tính baseline khi máy chủ local và Chrome cùng truy cập được. Lỗi kết nối/mkdir/temporary SSR của sandbox không tính là lỗi ứng dụng.

## Các lỗi có bằng chứng và kết quả sửa

| Vấn đề                                         | Bằng chứng                                                                                                  | Kết quả                                                                                                                                                                               |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ảnh tế lễ ở sự kiện không liên quan            | Cuộc họp có một ảnh bìa riêng vẫn có 3 ảnh và nhãn nghi lễ; metadata gallery bị bỏ qua.                     | Gallery theo `FamilyEvent.photos`; chỉ fixture lễ tương ứng khai báo bộ ảnh nghi lễ. Record cũ có ảnh bìa dùng nhãn trung tính; không suy gallery từ loại/ID sự kiện.                 |
| Viewer sự kiện đóng ngay trong StrictMode      | Close từ cleanup còn trong hàng đợi làm xóa selection sau khi dialog mở lại.                                | Bỏ qua close cũ khi dialog đã mở lại; Escape và focus return vẫn hoạt động.                                                                                                           |
| Join mất nhập hoặc thiếu trạng thái khi rời    | RED cho X/Escape/Back/reload, consent, focus kết quả và pending.                                            | Guard bảo vệ yêu cầu thực sự đang nhập; Stay giữ, Discard xóa đúng; pending khóa snapshot; lỗi giữ nhập và account ID được kiểm trước ghi. Tìm kiếm không tự tạo dirty warning.       |
| Focus bị modal pending chặn sau lưu            | Giữ cảnh báo pending mở qua lúc thành công khiến vùng kết quả ở nền vẫn inert.                              | Chờ dialog đóng rồi focus kết quả; cleanup dừng việc chuyển focus khi unmount.                                                                                                        |
| Mã mời đã ghi membership nhưng vẫn đứng ở Join | Full production 13/10 có 236 đạt, 1 lỗi, 1 skip. Tái hiện riêng 14/10 vẫn lỗi ở `stitch-layout.spec.ts:53`. | Refresh dựng lại guard theo clan scope. Cho phép tiếp tục đúng lần tham gia thành công sau khi kiểm lại cùng account/clan/role; vẫn chặn phiên đổi/hết hạn và giữ scope bảo vệ chung. |
| Chữ nút thiếu tương phản ở màu trung tính      | `#808080` và `#6a8d77` không đạt 4.5 khi chỉ chọn trắng/xanh thương hiệu.                                   | Fallback đen khi tone thương hiệu không đủ; hover giữ nền gốc nếu pha màu giảm tương phản. Kiểm 5 màu gồm mặc định, tối, hai trung tính và sáng ở thường/hover.                       |

Chi tiết scoped: [tư liệu sự kiện](event-media-correctness-2026-10-13.md), [bảo vệ Join](ui-motion-join-draft-verification-2026-10-13.md), [Home/công khai/dashboard](desktop-public-dashboard-visual-pilot-2026-10-13.md). Báo cáo 13/10 ghi kết quả theo thời điểm; nghiệm thu cuối ghi ở đây.

Không bỏ/nới assertion để che lỗi mã mời. Lượt thử bỏ refresh xác nhận thay đổi storage chưa tự cập nhật session cùng tab; phương án cuối vẫn refresh, kiểm membership và tiếp tục điều hướng qua lần dựng lại hợp lệ. Lượt thử thất bại được giữ như chẩn đoán, không tính nghiệm thu.

## Mẫu visual/motion đã thay đổi

- Home: nhấn vàng dưới đoạn tiêu đề theo Stitch, nhãn chương/khung ảnh/footer thống nhất, caption/nội dung dễ đọc; giữ hình gia đình và CTA sản phẩm.
- Công khai: typography/nhịp section, khung sự kiện và strip thống kê; màu áp dụng tới shell/nav/footer. Dải đỏ/vùng đọc kem giữ nguyên; không ghi đè cấu hình đã lưu.
- Dashboard: cap vàng, icon wells, chú thích thẳng hàng và lựa chọn bên nội/ngoại/tài khoản rõ hơn.
- Profile/form: tab chọn có nền xanh dịu/viền vàng; helper/lỗi/metadata dễ đọc; shadow nhẹ ở khung mẫu.
- Bảng/dialog: metadata/badge nhật ký lớn hơn; heading dialog có phân cấp/đường chia, shadow dùng token.
- Shared fields: token kích thước/radius, focus vàng dịu và disabled rõ; feedback 160 ms. Tabs/hover ảnh 180 ms, workspace 220 ms, dialog 180 ms; reveal public một lần và reduced-motion.
- Không đổi tọa độ/kích thước node/port hoặc thêm transform trang trí vào cây gia phả.

Ảnh control sau đưa về đầu trang trước khi chụp để sidebar cố định không lệch trong ảnh toàn trang do focus cuộn tới bảng. Đây là sửa cách thu bằng chứng, không gọi là sửa lỗi sidebar sản phẩm.

## Kiểm chứng tích hợp

| Kiểm tra                       | Kết quả                                                                                                                                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unit                           | **337 đạt / 53 file**, `--pool=threads --maxWorkers=2` tránh lỗi temporary SSR của fork sandbox.                                                                                                       |
| TypeScript và production build | Đạt; build cuối chứa sửa mã mời và palette trung tính.                                                                                                                                                 |
| ESLint                         | Đạt sau thay đổi cuối ở mã ứng dụng.                                                                                                                                                                   |
| Prettier                       | Đạt; tài liệu bổ sung được kiểm định dạng cùng repo.                                                                                                                                                   |
| Mã mời + palette lặp ba lần    | **6/6 đạt**, `test-results/invitation-palette-verified-2026-10-14`.                                                                                                                                    |
| Chrome production trọn bộ      | **237 đạt, 1 skip, 0 lỗi (5.8 phút)**; skip dành riêng menu mobile trong project desktop. `test-results/desktop-next-pilot-production-2026-10-14/.last-run.json`: `status: passed`, `failedTests: []`. |

Production gồm route/asset/overflow, dirty/pending/retry, quyền/account/public privacy, keyboard/reduced-motion, shape và port gia phả sau resize/font/zoom/pan, cùng lỗi mã mời đã tái hiện. Không cộng số ca focused vào tổng 237. Đây không phải kiểm mọi browser hoặc mọi tổ hợp dữ liệu có thể có.

Đây là kiểm chứng FE local/mock; chưa nghiệm thu OAuth/email/upload/AI/API thật.

Lệnh chạy preview và kiểm chứng:

```powershell
npm.cmd run preview -- --port 5176 --strictPort
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5176'
npx.cmd playwright test --project=chromium --workers=2 --output=test-results/desktop-next-pilot-production-2026-10-14
```

```powershell
npm.cmd run lint
npm.cmd run format:check
& '.\node_modules\.bin\vitest.cmd' run --pool=threads --maxWorkers=2
npm.cmd run build
```

## Xem mẫu và điểm duyệt

- Website production: `http://127.0.0.1:5176/`.
- Đối chiếu trước–sau: `http://127.0.0.1:5182/`.
- Bản lưu mở bằng trình duyệt: `C:/Users/USER/Documents/CAP/VietLineage-Desktop-Review-2026-10-13/index.html`. Tên thư mục giữ ngày bắt đầu; nội dung cập nhật 14/10.
- 10 mẫu × 2 độ rộng (1440/1920) × trước/sau = **40 ảnh**, cùng local fonts. Chọn màn, độ rộng và cách xem; mở website để thử motion/thao tác.

Sau khi Duy duyệt mẫu, tiếp tục đợt 3–9 trong [kế hoạch](ui-motion-upgrade-next-plan-2026-10-13.md): context list/detail, searchable picker, lịch `+N`, viewer/per-file upload, hoàn thiện module, stress và browser/visual CI. Chưa áp dụng redesign rộng hoặc tạo golden baseline khi chưa duyệt.

Giới hạn: ảnh gia đình cũ có độ nét giới hạn; palette trong nội dung chính cần audit riêng; mobile là đợt sau; dịch vụ BE cần contract. Giữ worktree chưa commit; không reset, push hoặc deploy.
