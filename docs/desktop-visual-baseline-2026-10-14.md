# Baseline desktop trực quan — 14/10/2026

## Phạm vi và bằng chứng mới

Đã chụp **20 mẫu**: Home, dòng họ công khai, Dashboard, lịch sự kiện và Ban liên lạc/phân quyền tại **1280×800, 1366×768, 1440×900, 1920×1080**. Mỗi mẫu có ảnh đầu trang và toàn trang: **40 PNG**, cùng **4 JSON** metadata. Preview đang chạy tại `http://127.0.0.1:5176`; đây là baseline production trước lượt build mẫu mới trong phiên hiện tại.

Test mới: `tests/e2e/desktop-visual-audit-2026-10-14.spec.ts`. Chỉ thêm test và tài liệu này; không sửa tệp sản phẩm. Dùng quy trình E2E testing/patterns để giữ browser context riêng, locator theo role/heading, đăng nhập qua form bằng tài khoản hư cấu. Home và trang dòng họ được xem khi chưa đăng nhập; các màn workspace dùng `admin@example.test`. Không reset storage hoặc sửa dữ liệu của tab người dùng.

Lượt sandbox đầu bị `net::ERR_NETWORK_ACCESS_DENIED` ngay tại Home, chưa kiểm được sản phẩm. Lượt được cấp quyền localhost chạy **4/4 đạt, 23,4 giây**, một worker, không retry; output `test-results/ui-visual-baseline-2026-10-14-approved`. Không cộng 4 ca này vào số liệu lịch sử **351 unit / 256 Chrome** trong báo cáo pre-push.

Đã xem PNG thực tế: Events đầu trang, Dashboard và Permissions toàn trang ở 1366px; public clan toàn trang ở 1366px. Ảnh public toàn trang rất dài nên bị thu nhỏ khi xem; không coi việc xem một ảnh tổng là kiểm từng dòng footer ở độ phóng đại gốc. Chỉ số màu phía dưới lấy từ computed style/ancestor solid background và đối chiếu CSS cụ thể.

## Kết quả trong trạng thái đã chụp

- 20/20 mẫu không tràn ngang document; các route và heading đúng, không có `pageerror`.
- 20/20 mẫu tải font Be Vietnam Pro cục bộ ở bốn weight 400/500/600/700; không có ảnh đã tải nhưng `naturalWidth=0` trong metadata.
- Baseline dùng `prefers-reduced-motion: reduce`; 20/20 mẫu có 0 animation đang chạy tại thời điểm ghi nhận. Đây không phải kiểm chứng mới cho mọi hover/focus/cancellation ở chế độ chuyển động bình thường.
- Bảng nhân sự và editor quyền được chứa trong layout 1366px. Metadata bảng còn 11px, nhãn quyền 13px và lời giải thích editor 12px; cỡ chữ nhỏ là ứng viên readability, chưa tự động được gọi là lỗi nghiệp vụ.

## Các cặp màu cần ưu tiên rà

Các tỷ lệ dưới đây là **ứng viên contrast có mục tiêu**, không phải chứng nhận WCAG hoặc kết quả axe toàn trang. Với chữ thường ở các cỡ này, mốc tham chiếu là 4.5:1. Không thay màu nền/ảnh hoặc phóng to mọi caption chỉ để làm bộ đếm metadata hết ứng viên.

| Vị trí và CSS                                                           | Chữ / nền thực tế     | Cỡ chữ | Tỷ lệ ghi nhận | Ưu tiên                                                              |
| ----------------------------------------------------------------------- | --------------------- | ------ | -------------- | -------------------------------------------------------------------- |
| Home `.home-section-kicker`, `home.css:478`                             | `#9a6a2f` / `#f5f0e6` | 11px   | 4.13:1         | P2: nhãn phân đoạn có ý nghĩa; cân nhắc tone chữ vàng hiện có.       |
| Home `.home-chapter-copy > span`, `home.css:529`                        | `#9a6a2f` / `#f7eedc` | 11px   | 4.07:1         | P2: nhãn chương nhỏ.                                                 |
| Public `.clan-footer-grid p`, `.clan-footer-bottom`, `clan.css:870,893` | `#667067` / `#eeeadf` | 12px   | 4.28:1         | P2: lời giải thích dữ liệu hư cấu và riêng tư cần được đọc rõ.       |
| Permissions `.data-table th`, `global.css:484`                          | `#667067` / `#f0ece2` | 12px   | 4.36:1         | P2: tiêu đề cột phục vụ quyết định.                                  |
| Permissions `.badge-neutral`, `global.css:220`                          | `#667067` / `#ebe8df` | 12px   | 4.20:1         | P2: badge số nhân sự; kiểm cả các consumer dùng chung trước rollout. |
| Events `.event-history-link`, `events.css:417`                          | `#9a6a2f` / `#f5f0e6` | 12px   | 4.13:1         | P2: action "Xem lịch sử".                                            |
| Events `.event-card-labels > .badge-neutral`, `events.css:479`          | `#697268` / `#eeeee9` | 11px   | 4.29:1         | P2: nhãn "Đã kết thúc".                                              |

Đây là các vị trí khác với lỗi đã sửa trong pre-push: chữ calendar past khi hover/focus, badge category vàng, caption ảnh sự kiện và nhãn PDF. Không ghi lại các lỗi đã sửa đó như phát hiện mới. Các chú thích editor quyền dùng `--text-meta: 12px` cũng đã được nâng trong đợt trước; phần bảng nhân sự 11px là vị trí còn lại cần đánh giá riêng.

Home headline vàng 56px được metadata liệt kê ở 4.37:1 vì bộ thu dùng ngưỡng ứng viên 4.5 chung; **không coi đây là lỗi contrast chữ lớn**, vì đã vượt mốc 3:1. Chữ giả lập trong tài liệu cũ, ngày tháng mờ của mini-calendar và caption artwork được phân loại theo mục đích trang trí; không đưa vào nhóm control bị hỏng.

## Clipping có chủ ý

Calendar category nằm trong span `overflow:hidden; text-overflow:ellipsis; white-space:nowrap` (`events.css:350`). Seed hiện tại bị ellipsis ở:

- 1280px: "Cuộc họp", "Ngày giỗ", "Khuyến học" — 3 span.
- 1366px và 1440px: "Khuyến học" — 1 span mỗi viewport.
- 1920px: không span category bị ellipsis.

Text calendar ở laptop là 10px; ở 1920px là 11px. Link vẫn có tên truy cập gồm tên sự kiện/ngày/giờ và native `title`; đây là clipping đã thiết kế, không phải document overflow hoặc mất hoàn toàn thông tin. Nên rà visible summary/readability trước khi chọn cách cải thiện. Chưa stress 10 sự kiện cùng ngày; không kết luận seed hiện tại có lỗi mật độ hoặc hiệu năng.

Home `.home-photo-comparison` có `scrollWidth > clientWidth` trong vùng `overflow:hidden`, tương ứng cách cắt hai lớp ảnh so sánh. Không thấy control/text clipped trong metadata tại vùng này; không gọi split-image geometry là lỗi containment.

## Khoảng trống và backlog

1. Rà và prototype có chọn lọc các cặp màu/action/table/footer bên trên; giữ palette nền và composition hiện có. Duyệt ảnh mẫu trước khi lan đổi token dùng chung.
2. Rà chữ phục vụ quyết định còn 10–11px trong calendar và bảng nhân sự; thêm zoom 125/150/200% cho các màn này. Baseline mới chưa chạy zoom, nhiều sự kiện cùng ngày hoặc dataset lớn.
3. Custom palette **chưa được kiểm runtime trong lượt này**. `ClanLayout.tsx` có lựa chọn ink/hover cho shell CTA và motto, nhưng heading nội dung vẫn dùng `--clan-primary`, body dùng `--clan-background` cùng một số màu chữ cố định. Test/pilot hiện có không chứng minh mọi phối màu nội dung chính. Cần test riêng trên cấu hình hư cấu và context cô lập, không ghi đè cấu hình của người dùng.
4. Motion đã có test chuyên biệt trong `desktop-public-motion.spec.ts`, `desktop-motion-shell.spec.ts`, Home và events/heritage tests: reveal một lần, focus cancellation, target không dịch chuyển và reduced motion. Sự tồn tại của chúng không được coi là fresh pass ở lượt baseline này; chưa có lỗi motion mới được xác minh trong trạng thái đã chụp.
5. Existing `deep-ui-audit.spec.ts` chụp 36 route tại 320/768/1024/1440/1920, kiểm font/ảnh/document overflow và top-of-page. Baseline mới thêm laptop 1366 và ảnh full-page của 5 màn; chưa thay coverage đó thành kiểm mắt mọi trạng thái, modal, hover và mọi nội dung dài.

Không nghiệm thu full Stitch hoặc pixel-perfect. Lượt này dùng source hiện tại, báo cáo lịch sử và ảnh localhost mới; không có export live mới đủ 36 ảnh hợp lệ. OAuth, email, server upload/publication/API thật và mobile redesign không được kiểm chứng bởi baseline này.

## Đường dẫn metadata

Tất cả đường dẫn tính từ root `VietLineage---FrontEnd`:

- `test-results/ui-visual-baseline-2026-10-14-approved/desktop-visual-audit-2026--334c9-op-visual-baseline-1280x800-chromium/layout-evidence-1280.json`
- `test-results/ui-visual-baseline-2026-10-14-approved/desktop-visual-audit-2026--6c5ba-op-visual-baseline-1366x768-chromium/layout-evidence-1366.json`
- `test-results/ui-visual-baseline-2026-10-14-approved/desktop-visual-audit-2026--0396d-op-visual-baseline-1440x900-chromium/layout-evidence-1440.json`
- `test-results/ui-visual-baseline-2026-10-14-approved/desktop-visual-audit-2026--8ce7a-p-visual-baseline-1920x1080-chromium/layout-evidence-1920.json`

Trong cùng thư mục mỗi viewport: `{home,public-clan,dashboard,events,admin-permissions}-{width}-{top,full}.png`. JSON ghi candidates thay vì assertions buộc đổi style; bỏ qua ước lượng contrast khi có ancestor background-image hoặc opacity khác 1 để tránh kết luận màu không có đủ bằng chứng.
