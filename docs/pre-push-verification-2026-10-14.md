# VietLineage — kiểm tra trước push ngày 14/10/2026

Trạng thái: **bản FE hiện tại đã qua các gate kiểm chứng dưới đây; Duy có thể xem diff để chuẩn bị commit/push**. Agent chưa stage/commit/push. Phạm vi là source FE hiện tại trong `VietLineage---FrontEnd`, không phải nghiệm thu dịch vụ BE hay triển khai production.

## Phạm vi và cách kiểm

- Giữ toàn bộ worktree đã có. Đọc lại kế hoạch/nghiệp vụ, rà theo các miền auth/public, members/genealogy/admin/settings, events/heritage/notifications và app/shared/dashboard.
- Giữ bố cục Stitch, xanh rừng–vàng–kem, logo/font cục bộ và ảnh gia đình. Không thay hình người dùng, không đổi tọa độ/port gia phả hoặc tạo animation làm vùng click dịch chuyển.
- Mỗi lỗi chức năng mới có ca tái hiện trước sửa; các lỗi CSS được kiểm màu thực tế ở normal/hover/focus thay vì chỉ nhìn mã màu. Các kiểm thử dùng tài khoản hư cấu trong browser context riêng, không sửa dữ liệu đang có trong tab người dùng.
- Giữ kiểm tra 36 route/trạng thái nguồn, ảnh/font, nội dung dài/overflow, keyboard/reduced-motion, quyền, pending/retry, mất phiên và geometry gia phả. Những kiểm tra responsive hiện có là hồi quy, không phải nghiệm thu mobile mới.

## Vấn đề đã sửa trong đợt này

| Mức              | Lỗi đã tái hiện                                                                                                     | Sửa và hành vi sau sửa                                                                                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1               | Đăng nhập cũ hoàn tất sau khi tab khác chọn account mới có thể ghi đè phiên, xóa phiên ghi nhớ.                     | Token theo lần submit/vòng đời/route/account và record phiên; chỉ attempt hiện tại được tạo phiên hoặc điều hướng. Input và returnTo được chụp lúc gửi.                                                  |
| P2               | Rời form login/register trong lúc xác minh chậm vẫn bị kéo sang Dashboard/Join khi request cũ hoàn tất.             | Bỏ side effect của completion không còn hiện hành; không xóa account đăng ký đã thực sự được tạo.                                                                                                        |
| P1 — API-mode FE | Refresh/logout muộn có thể khôi phục hoặc xóa phiên API mới hơn.                                                    | Version guard trước/sau await; kết quả cũ không cập nhật state/cache và caller không điều hướng nhầm. Kiểm bằng response giả cục bộ, không gọi đó là BE thật.                                            |
| P1               | Tab form sự kiện cũ làm mất người mới được mời hoặc ghi đè cấu hình ở tab khác.                                     | Giữ baseline cấu hình/tập lời mời từ lúc mở form; từ chối stale save và giữ bản nhập. RSVP/đi cùng mới nhất không làm conflict giả và vẫn được giữ khi tập lời mời không đổi.                            |
| P1               | Tab sự kiện riêng đã cũ cho phép người bị thu hồi lời mời tự thêm lại qua RSVP; lịch mới đã đóng vẫn nhận phản hồi. | Repository đọc account, sự kiện, tập lời mời và thời gian mới nhất ngay trước ghi. Không phục hồi lời mời đã bị thu hồi; không báo saved khi mất quyền/lịch đã đóng; invalidation cập nhật lại màn hình. |
| P1               | Hai tab chỉnh hồ sơ mới có thể ghi đè nghề nghiệp/tiểu sử vừa được lưu.                                             | UI giữ revision baseline ban đầu, so sánh tại lớp ghi dữ liệu; conflict không điều hướng hay xóa bản nhập/ảnh/lý do.                                                                                     |
| P2               | Link xem cây của đề xuất mở `?member=` nhưng cây chỉ đọc `?focus=`, nên chọn nhầm thành viên mặc định.              | Dùng đúng query đã encode; kiểm chọn thành viên không mặc định ở 1440/1920 px.                                                                                                                           |
| P2               | QR offline vẫn đóng confirmation trong khi thao tác còn queued; click lặp cùng tick tạo nhiều phiên bản.            | Khóa gửi lặp/đóng dialog khi pending; bảo vệ Back/reload, hiển thị chờ kết nối và lỗi ngay trong dialog để retry một lần.                                                                                |
| P2 — UI          | Chữ sự kiện đã kết thúc tối trên nền hover tối; chữ vàng nhỏ trên badge/caption/PDF preview thiếu tương phản.       | Foreground hover/focus sáng; dùng tone vàng chữ đậm theo nền cụ thể. Giữ nguyên nền/viền vàng, ảnh, bố cục và motion.                                                                                    |

Chi tiết xác thực: [auth-completion-safety-2026-10-14.md](auth-completion-safety-2026-10-14.md). RSVP write-time có **6 unit** và **2 browser regression**; 2 ca browser đã đạt trên production cuối, output `test-results/prepush-rsvp-green-2026-10-14`, đồng thời có trong suite tích hợp cuối. Không dùng lượt trước sửa RSVP để nghiệm thu bản cuối.

## Git và CI

- `origin` đã kiểm là `https://github.com/cohieu1803-debug/VietLineage---FrontEnd.git`; branch hiện tại `main`. Không pull/reset/stage/commit/push hay deploy trong đợt này.
- `.env`, dependency/build/test artifacts không được track. Bổ sung ignore coverage, cache test, OS/temp files và tên tệp credential phổ biến. Không xóa tệp hoặc dữ liệu trên máy.
- Hai tài liệu chuyển account (`ACCOUNT-HANDOFF-2026-10-13.md`, `TRANSFER-README-2026-10-13.md`) có link đọc cuộc chat, nên được giữ cục bộ và ignore, không đưa nhầm vào `git add .`. Đây không phải xóa tài liệu.
- Rà pattern credential phổ biến không thấy khóa thật trong source đã kiểm. Một match trong tài liệu là phần tên thư mục screenshot `...desktop...`, không phải secret. Việc scan không bảo đảm phát hiện mọi định dạng bí mật; Duy vẫn nên xem diff trước staging.
- `npm audit` ngày 14/10/2026: **0 advisory / 206 dependency entries**. Không tự chạy audit fix hoặc nâng package. Đây là kết quả database advisory tại thời điểm chạy, không phải bảo đảm toàn bộ mã an toàn.
- Workflow hiện chạy static/unit/build cho push `main` và PR, rồi chạy Chrome desktop trên production preview và 3 API-session regression trên Vite API-mode với phản hồi giả. HTML report/ảnh lỗi/trace được tách `desktop` và `api-session` để bước sau không ghi đè bằng chứng bước trước; lưu 7 ngày, read-only repository permission và hủy lượt cũ cùng ref. Không dùng screenshot mới làm golden baseline tự động.
- Cấu hình CI theo [Playwright CI](https://playwright.dev/docs/ci), [webServer](https://playwright.dev/docs/test-webserver) và [Chrome channel](https://playwright.dev/docs/browsers). Đã chuẩn bị source workflow; chưa thể kết luận GitHub runner đạt trước khi Duy push.

## Kết quả kiểm chứng cuối

| Kiểm tra                             | Kết quả                                                                                                                                                                                                                 |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit toàn repo sau bản sửa cuối      | **351 đạt / 55 file**, Vitest threads 2 workers.                                                                                                                                                                        |
| Production build / TypeScript        | Đạt; bản chạy chứa sửa write-time RSVP. Bundle entry khoảng 280.84 kB / 86.76 kB gzip; các miền lazy-loaded, không thêm dependency animation. Đây là kích thước bundle, không phải benchmark hiệu năng với 1.000 hồ sơ. |
| ESLint / Prettier / git diff --check | Đạt.                                                                                                                                                                                                                    |
| Production Chrome trọn bộ            | **256 đạt, 4 skip, 0 thất bại**, 5.9 phút, 260 ca được phát hiện. Output `test-results/pre-push-final-verified-2026-10-14`; `.last-run.json` là `passed`, `failedTests: []`.                                            |
| Skip trong project desktop           | 1 ca menu mobile-only; 3 ca API-mode có cờ riêng, không được chạy mock rồi tính như BE verification.                                                                                                                    |
| API-session cục bộ theo cấu hình CI  | **9/9 đạt** (3 ca lặp 3 lần), **retries=0**, tự khởi động API-mode dev server; `test-results/pre-push-ci-api-verified-2026-10-14/.last-run.json` là passed. Mạng bị intercept, không có BE thật.                        |
| CI production-preview startup        | **3/3 đạt**, 1 worker; kiểm lệnh webServer tự mở production preview. Workflow GitHub/Linux chưa chạy từ máy local.                                                                                                      |
| Dependency advisory                  | `npm audit`: 0 advisory. Không tự nâng dependency.                                                                                                                                                                      |

Số liệu đợt mẫu trước là 337 unit/237 Chrome, được giữ ở [báo cáo đợt 1–2](ui-motion-next-pilot-verification-2026-10-14.md), không cộng vào tổng đợt này. Các lượt focused và lượt lặp API cũng không cộng vào số 256.

Lượt `pre-push-production` trước sửa RSVP đã đạt, nhưng không dùng làm nghiệm thu bản cuối. Khi tiếp tục sau thời gian gián đoạn, preview cũ đã dừng; lượt đầu `pre-push-final-production` gặp lỗi kết nối và được dừng. Đã mở lại preview, xác nhận HTTP 200, chạy RSVP riêng rồi trọn bộ ở output `pre-push-final-verified` mới. Không gọi lỗi môi trường đó là regression ứng dụng.

CI API probe có một lượt flaky do locator email/password khớp form đăng ký còn hiển thị trong lazy transition. Bằng chứng lỗi cho thấy email của form mới trống. Đã thêm chờ URL và heading riêng của Login trước nhập, giữ nguyên assertion session; lượt final 9/9 không retry đã kiểm lại. Không dùng một lần retry thành công để gọi là test ổn định.

### Chạy lại

Build trước, rồi giữ preview chạy ở terminal riêng:

```powershell
npm.cmd run build
npm.cmd run preview -- --port 5176 --strictPort
```

Terminal kiểm tra:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
& '.\node_modules\.bin\vitest.cmd' run --pool=threads --maxWorkers=2
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5176'
npm.cmd run test:e2e:desktop -- --workers=2
```

API-mode test có hướng dẫn riêng trong báo cáo auth. CI đã cấu hình tự mở đúng server khi `CI=true`; local mock mặc định dùng server mà developer mở. Không chạy regression phá dữ liệu trên dịch vụ thật.

### Bằng chứng giao diện

Ảnh caption sau sửa trên production cuối: [Hình ảnh và tài liệu](../test-results/pre-push-final-verified-2026-10-14/desktop-material-contrast--a05a8-changing-the-gold-tile-fill-chromium/event-photo-caption-1440.png). Ảnh/trace nằm trong `test-results` bị ignore, chỉ có trên máy hoặc CI artifact, không phải tệp đã commit. Những ảnh trước/sau cho thấy fill vàng và composition không đổi; chữ đậm hơn để đọc được. Website hiện tại: `http://127.0.0.1:5176/`.

## Những giới hạn không được mô tả thành đã hoàn tất

- Không chứng nhận mọi màn giống Stitch live từng pixel: export cục bộ có 35 PNG placeholder. Layout được đối chiếu HTML/ảnh hợp lệ; palette và family photo đã giữ.
- FE còn dùng local/mock cho nghiệp vụ. Google/Facebook, email, upload-server, phân quyền máy chủ và AI cần contract/config BE; version guard FE không hủy hoặc rollback request/cookie phía BE.
- Baseline concurrency bắt buộc ở transaction UI; đối số thấp tầng còn optional cho caller/fixture cũ. BE phải thực thi optimistic version/idempotency ở server, không dựa vào FE.
- Browser pass không chứng minh mọi dữ liệu, mọi browser hoặc mọi màn không còn lỗi. Mobile, stress 1.000 hồ sơ, list/detail context, picker lớn, lịch `+N`, viewer nâng cao và batch retry từng tệp vẫn là backlog trong [kế hoạch](ui-motion-upgrade-next-plan-2026-10-13.md), không bị ghi thành đã làm xong.
- Nội dung directory một dòng họ và public-page presentation còn tách nhau; chốt canonical identity/directory API với BE trước khi mở đa dòng họ.

## Duy kiểm và push

Từ thư mục repository, chạy các lệnh theo từng dòng và xem diff trước khi commit:

```powershell
git status --short
git diff --stat
git diff --check
git add .
git diff --cached --stat
git diff --cached
git commit -m "fix: harden desktop workflows and pre-push checks"
git push origin main
```

`git add .` chỉ thực hiện sau khi đã xem và đồng ý đưa **toàn bộ** thay đổi/untracked kỹ thuật hiện tại vào commit. Nếu có thay đổi của teammate chưa muốn đưa lên, chọn từng đường dẫn thay vì dùng lệnh đó. Các lệnh trên là hướng dẫn cho Duy; agent chưa thực hiện.
