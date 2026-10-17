# Đợt mẫu role / readability — 14/10/2026

## Phạm vi đã duyệt và cách thực hiện

Duy trả lời “ok” sau kế hoạch: kiểm quyền từ code → audit desktop → làm mẫu nhỏ để xem trước khi áp dụng rộng. Đợt này giữ điểm duyệt visual; không tự mở console Platform Admin, thay policy cấp quyền hoặc triển khai hết backlog trong một lần. Làm trong worktree đang có, giữ các thay đổi cũ, không stage/commit/push/reset.

Checklist review được dùng để tách lỗi đã tái hiện khỏi khoảng trống nghiệp vụ; quy trình E2E/patterns yêu cầu test độc lập bằng tài khoản hư cấu, chờ trạng thái thật và giữ ảnh/lượt lỗi để kiểm chứng. Không thao tác storage của tab Duy, không thêm dependency animation.

## Những gì đã làm

- [Ma trận quyền](role-capability-matrix-2026-10-14.md): schema có 5 role tài khoản và Guest không có session. Chỉ có 4 seed; Platform Admin chưa có console riêng và đang dùng cùng quyền clan-scoped với Clan Admin. Chức vụ/checkbox ban liên lạc chưa phải runtime account role. Matrix mô tả source, không tự xác lập hợp đồng nghiệp vụ BE.
- [Baseline desktop](desktop-visual-baseline-2026-10-14.md): 20 mẫu của 5 màn ở 1280/1366/1440/1920 px, 40 PNG và 4 JSON. Phân biệt intentional clipping, cỡ chữ nhỏ và các cặp màu cần rà; không coi mọi candidate là lỗi mới. Có danh mục custom palette/calendar/table/footer còn cần làm.
- Sidebar có tên và role của session đang đăng nhập. Nhãn chỉ là presentation, không cấp quyền hoặc tạo seed mới. Tên dài xuống dòng đầy đủ, không cần tooltip; màu role dùng tone vàng đậm trên nền vàng kem. Các nút cuối sidebar vẫn cuộn tới được trên laptop thấp.
- [Mẫu profile/form](member-readability-pilot-2026-10-14.md): hỗ trợ đọc từ 12 px, action target 44 px, tone chữ đậm ở 3 vùng; phản hồi border/background 160 ms, tắt khi reduced-motion. Không đổi ảnh, quan hệ, dữ liệu hoặc luồng review.
- Tái hiện và sửa reflow ở CSS zoom 200%: portrait và form nhiều cột bó hẹp các field, có tràn control/document. Container query chỉ trong member page làm một cột khi vùng chứa dưới 700 px; normal desktop giữ hai cột.
- Hồi quy bắt thêm lỗi focus menu khi sidebar dài: Tab/Shift+Tab có thể ra document boundary. Dùng `cycleDialogFocus` có sẵn cho navigation dialog; không bỏ test hoặc nới assertion. Kiểm lại forward/backward, Escape và đổi viewport cho admin/manager.

Giữ logo, font Be Vietnam Pro cục bộ, xanh rừng–vàng–kem, ảnh gia đình và toàn bộ port/tọa độ cây. Không thêm transform lên node/control để trang trí. Hoạt động local/mock và các dịch vụ chưa nối vẫn được mô tả đúng.

## Bằng chứng và trạng thái kiểm chứng

Trạng thái: **ĐỢT MẪU ĐÃ KIỂM CHỨNG — CHỜ DUY DUYỆT VISUAL TRƯỚC ROLLOUT RỘNG**. Chỉ dùng lượt production cuối sau bản sửa focus để nghiệm thu; không sử dụng lượt dừng giữa chừng.

| Kiểm tra                        | Kết quả hiện tại                                                                                                                              |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit sau bản focus cuối         | **354 đạt / 56 file**, Vitest threads 2 workers, 9.50 giây                                                                                    |
| TypeScript, build, lint, format | Đạt sau mẫu và bản sửa focus; định dạng và `git diff --check` đạt sau khi cập nhật báo cáo                                                    |
| Baseline 5 màn × 4 viewport     | 4/4 ca đạt, 20 mẫu; lượt localhost bị sandbox chặn trước đó không tính là lỗi sản phẩm                                                        |
| Scoped member prototype         | 7/7 đạt trên dev; bao gồm contrast, containment, focus, reduced-motion và CSS zoom                                                            |
| Scoped account prototype        | 11/11 đạt trên dev; có signup + consent invitation cho tên dài, không inject session                                                          |
| Focus menu: trước sửa           | 3/3 lượt tái hiện thất bại, `account-menu-focus-red-2026-10-14`                                                                               |
| Focus menu: sau sửa             | 9/9 đạt, không retry trên dev (3 ca lặp 3 lần), `account-menu-focus-dev-green-2026-10-14`                                                     |
| Chrome production cuối          | **280 đạt, 4 skip, 0 lỗi**, 284 ca được phát hiện, 6.4 phút, retries=0; output `test-results/role-readability-verified-production-2026-10-14` |

`.last-run.json` của lượt Chrome cuối là `passed`, `failedTests: []`; không có `error-context.md` trong output này. Bốn skip gồm 3 API-mode regression có cờ/chạy server riêng và 1 ca menu mobile-only. Các kiểm tra responsive hiện có vẫn chạy để bắt hồi quy, không phải rollout mobile mới. API-session 9/9 ở báo cáo pre-push là kết quả lịch sử, không chạy lại hoặc cộng vào 280 trong đợt này.

Các test mới account 13 ca, member 7 ca và baseline 4 ca đều có trong lượt production cuối. Không cộng focused/dev/repeat runs vào tổng 280. Kiểm hình học gia phả, font/ảnh, palette Stitch, auth/role, form save/retry và account-change cũng đạt trong cùng suite; pass chỉ xác nhận trạng thái và dữ liệu kiểm thử, không chứng nhận mọi tình huống production.

Lượt production đầu `role-readability-final-production-2026-10-14` được dừng sau khi lỗi menu đã tái hiện để sửa và build lại; không dùng làm nghiệm thu. Một lượt long-name test trước đó thiếu checkbox đồng ý trong fixture flow nên không tham gia được; đã bổ sung đúng consent, giữ nguyên assertion và không sửa sản phẩm để bypass quy định.

## Xem mẫu

Thư mục review tự chứa tại `C:/Users/USER/Documents/CAP/VietLineage-Desktop-Review-2026-10-14`, `index.html` có cặp ảnh profile, edit, CSS zoom 200%, sidebar. Khi copy sang máy khác cần copy nguyên thư mục cùng `assets`; nút website localhost cần frontend đang chạy riêng. Ảnh và trace trong repo `test-results` vẫn bị ignore; thư mục review không phải thay đổi đã push.

Trang xem mẫu: `http://127.0.0.1:5183/`; website production: `http://127.0.0.1:5176/`. Gallery gồm **10 cặp trước–sau**, 4 ảnh bổ sung vùng hành động sidebar và 2 font cục bộ. Browser smoke đã bấm mọi lựa chọn, đọc đủ ảnh, kiểm không tràn document/pageerror và lưu `gallery-proof.png`; ảnh sau lấy từ output production cuối, không dùng ảnh dev làm bằng chứng production. Mẫu sidebar trước–sau dùng cùng vị trí đầu; ảnh cuối sidebar được ghi rõ là chụp sau cuộn.

Đã gửi yêu cầu mở gallery trong panel Codex; app trả `queued`, không khẳng định panel đã hiển thị cho Duy. Có thể mở URL hoặc `index.html` trực tiếp.

## Còn lại và điểm duyệt

1. **Duy duyệt mẫu trước khi áp dụng rộng**. Không tự coi phản hồi duyệt kế hoạch là đã duyệt ảnh.
2. Rà contrast/action/footer/table/calendar trong baseline; custom palette cần context test riêng. Các chữ trang trí phải phân biệt với thông tin quyết định.
3. Giữ list/detail filter + scroll/focus, picker tìm kiếm, lịch `+N`, viewer/PDF và retry upload từng tệp còn là backlog; không ghi thành đã hoàn tất.
4. Cần nhóm chốt Contributor/Manager là hai role riêng hay đổi tên, ý nghĩa runtime của committee permissions, quyền Platform Admin toàn cục/đa dòng họ và scope ACL server. Chưa tự cấp các quyền nhạy cảm.
5. FE chưa có BE thật, OAuth/email/AI/publication/upload-server. Không xác nhận đầy đủ nghiệp vụ production, native zoom mọi browser, mobile redesign hoặc pixel-perfect Stitch live. Export cũ có PNG placeholder nên phải có nguồn ảnh hợp lệ mới để đối chiếu thêm.
