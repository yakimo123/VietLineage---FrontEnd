# VietLineage — bàn giao Codex ↔ Claude

Cập nhật: **24/10/2026 — Claude, chặng 16: nâng cấp giao diện đợt 7 — vi tương tác (viên trượt dưới tab/bộ lọc, nút nhún, dấu tích tự vẽ, công tắc có quán tính, ánh vàng theo con trỏ)** (xem mục cuối; chặng 15 — đợt 6 — ngay trên đó; đợt 6 + 7 đã push `784c4a8`, đợt 5 đã push `3ab9485`). Đọc cùng `AGENTS.md` trước khi tiếp tục; không dựa vào trí nhớ chat để đoán trạng thái code.

## Yêu cầu mới nhất của Duy

- Tiếp tục nối FE với BE thật; giữ giao diện Stitch dễ dùng, không thành bảng công cụ API phức tạp.
- Giữ kem / xanh rừng / vàng, logo gốc, Be Vietnam Pro, ảnh gia đình; desktop trước.
- Giữ nhiều hôn phối, đúng cha/mẹ, ngày chưa rõ và đề xuất → duyệt → lịch sử. Không ép dữ liệu BE về một `spouseId` cũ.
- Có bàn giao để đổi AI khi hết token. Không tự commit/push/publish.
- **Giữ phiên khi F5 (Duy chốt 21/10):** chờ nhóm BE làm cookie httpOnly an toàn. Đến lúc đó FE giữ token trong RAM như hiện tại (tải lại trang phải đăng nhập lại); không lưu refresh token vào sessionStorage/localStorage.
- Commit trên repo FE dùng tên/email của Duy, **không thêm dòng `Co-Authored-By`/`Claude-Session` của AI** (Duy yêu cầu 21/10).
- **22/10:** ứng dụng chạy dữ liệu thật của BE (stack Docker theo hướng dẫn BE); dữ liệu mẫu FE chỉ giữ cho kiểm thử tự động. Chỉ làm chức năng BE đã có, phần BE chưa có hiện “Đang hoàn thiện”. **Kỹ nhất là cây gia phả**: đường nối cân, đều, đúng cha mẹ.

## Source trên máy Duy

- FE: `C:\Users\USER\Documents\CAP\VietLineage---FrontEnd`; remote `https://github.com/dbao3175/VietLineage---FrontEnd.git` (Hiếu đã chuyển quyền sở hữu repo sang Duy ngày 21/10; link cũ tự chuyển hướng). Tối 21/10 Duy đã push `2ce7299` lên `main` và `dbao3175/feat/frontend-team-review`; 22/10 commit + push chặng 6 (`b0cb1ed`) rồi chặng 7–8 (`5606aa6`) và chặng 9 (`37015e2`, tối 22/10) lên `main`; 23/10 19:25 Duy cho push chặng 10–13 (`6e480a1`, 97 tệp, qua `day-code-len-git.cmd`: typecheck, lint, prettier, unit, hai bản build trên máy Duy đều qua); 24/10 00:30 Duy cho push gói sửa c19 + chặng 14 (`3ab9485`, 29 tệp, cùng cách kiểm tra, đều qua); 24/10 17:09 Duy cho push chặng 15–16 (`784c4a8`, 53 tệp, cùng cách kiểm tra, đều qua — lần chạy đầu dừng ở typecheck vì một kiểu sự kiện trong test mới, sửa rồi chạy lại, chưa commit gì ở lần đầu) (nhánh review vẫn `2ce7299`). Kiểm `git status` trước khi sửa; không reset/checkout đè thay đổi chưa commit.
- BE tham chiếu: `C:\Users\USER\Documents\CAP\VietLineage-Backend`. Ngày 20/10 đã fetch + fast-forward sạch từ `9548d34` lên **`d5f118c9de4a200c1fd99013c3e791aa03537f2d`**. Không sửa source/policy BE. Ngày 22/10 `main` của BE ở **`9825cca`** (PR #12, chỉ refactor: `DatabaseConstraints`, bỏ `GenealogyPrivacyHeaders`; hành vi API như `d5f118c`). Checkout BE trên máy Duy còn ở `d5f118c`; `git status` báo 104 tệp đổi nhưng `git diff --ignore-cr-at-eol` rỗng — chỉ khác ký tự xuống dòng (CRLF), không có sửa nội dung. **Tối 22/10 Duy nhờ cập nhật:** checkout BE trên máy Duy nay ở **`a87a395`** (PR #13, xem chặng 9); AI vẫn không sửa source BE.
- BE có `docs/frontend/` (190 endpoint). Source là chuẩn khi docs lệch: ví dụ docs clan còn role cũ trong khi enum đã đổi.
- `CAP/_claude_sync/fe.tar.gz`, `be.tar.gz`, `m2.tar.gz` là bản chuyển lúc 15:41–15:56 ngày 20/10, **không tự coi là kết quả Claude mới nhất**. Chưa nhập patch/source kết quả Claude vào checkout này.
- Không sửa `VietLineage---FrontEnd-Demo-OldGit` hoặc snapshot `VietLineage---FrontEnd-WIP-2026-10-17`.

## Vì sao API UI khác bản cũ

Đăng nhập backend trước đây đi `/workspace`, dùng header/menu ngang riêng, bypass `AppLayout` Stitch. UI cũ không bị xóa. Đợt 20/10 đưa API workspace về sidebar và bố cục quen thuộc; giảm control nâng cao trên màn chính. Không bật lại fixture/model cũ để che lỗi tích hợp.

## Checklist đợt 20/10

- [x] Kiểm dirty tree, giữ thay đổi sẵn có.
- [x] Cập nhật BE tới `d5f118c`; build JAR `-DskipTests` thành công (không phải toàn bộ BE tests).
- [x] TypeScript trước thay đổi UI đợt này: pass.
- [x] Chạy BE mới H2 riêng + SMTP sink; seed fake owner / hai clan / hai cây qua API và OTP thành công.
- [ ] Sidebar/context selector, giảm form nâng cao và kiểm tra desktop.
- [ ] Clan role mới, bắt buộc clan code, kiểm tra scope mutation response.
- [ ] Donation DTO/form/idempotency/proof pipeline và tests.
- [ ] Events/website/reports đối chiếu BE mới, tests.
- [ ] Unit/lint/build, contract browser, live H2, mock regression; ghi kết quả mới ở cuối file.

Số test ở tài liệu 19/10 là lịch sử, **không thay kiểm thử source hiện tại**.

## Giới hạn không được đoán

- Enum source: `CLAN_ADMINISTRATOR`, `CLAN_MANAGER`, `CLAN_MEMBER`. Owner ACL không tự đổi thành quyền Manager từ label. `/users/me` vẫn thiếu memberships/capabilities; BE kiểm mỗi request.
- Sharing website, report intake, ngân hàng/chứng từ có gate mặc định. Không mở policy để demo thành công giả. Từ BE `a0d90c4` sharing bật được bằng cấu hình môi trường (`WEBSITE_SHARING_ENABLED`, `WEBSITE_SHARING_LIMITER_KEY`, tùy chọn `WEBSITE_SHARING_PUBLIC_ENABLED`); mặc định vẫn tắt (503) và `compose.yaml` của BE chưa truyền các biến này vào container.
- Google ID-token endpoint có nhưng thiếu cấu hình/SDK đã kiểm chứng; Facebook, AI restoration, generic album, RSVP thiếu endpoint tương ứng. Gói dịch vụ có từ BE `a87a395` (VNPay sandbox, local mặc định tắt thanh toán) — chỉ IPN có chữ ký của VNPay mới kích hoạt gói, FE không bao giờ coi tham số `vnp_*` trên địa chỉ trả về là đã thanh toán.
- Signed URL chỉ tới storage origin đã duyệt, không gửi JWT/cookie cho storage. Không lưu token/OTP/secret trong handoff/log/ảnh.

## Chạy và kiểm tra

```powershell
cd C:\Users\USER\Documents\CAP\VietLineage---FrontEnd
npm.cmd run dev            # dữ liệu BE: proxy /api/v1 -> 127.0.0.1:18080 (stack Docker của BE)
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build          # bản dùng BE -> dist/
npm.cmd run build:mock     # bản dữ liệu mẫu cho hồi quy giao diện -> dist-mock/
```

BE chạy bằng `powershell -ExecutionPolicy Bypass -File .\scripts\Start-LocalDev.ps1` trong repo BE (API 18080, MinIO 19000, seed “Họ Trần — dữ liệu giả lập”, tài khoản `owner@` / `reader@` / `outsider@vietlineage.test`, mật khẩu `LOCAL_DEMO_PASSWORD` trong `.env.docker` của BE — không chép vào FE). Đổi cổng BE bằng `API_PROXY_TARGET` trong `.env.local`. Khi chạy loopback, FE cho phép kho tệp `http://localhost:19000`; triển khai thật đặt `VITE_STORAGE_ALLOWED_ORIGINS`. Stack Docker không có SMTP: đăng ký/quên mật khẩu báo chưa gửi được email.

`dev`/`build`/`preview` = BE; `dev:mock`/`build:mock`/`preview:mock` = dữ liệu mẫu (chỉ cho kiểm thử); `dev:h2` = BE H2 riêng của bộ live (18081). `dev:api` là bí danh của `dev`. Không có fallback giữa BE và mẫu.

Kiểm thử trình duyệt (desktop nên thêm `--project chromium`; hai lượt Playwright chạy song song phải dùng `--output` khác nhau):

```powershell
# Hồi quy giao diện trên bản mẫu
npm.cmd run build:mock; npm.cmd run preview:mock -- --port 5173 --strictPort   # terminal khác
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5173'; npx playwright test --project chromium
# Hợp đồng chặn mạng, phát lại bản ghi H2 — không cần BE, không cần tài khoản (FE cổng 5210, dev hoặc dev:h2)
$env:PLAYWRIGHT_AUTH_API_AUDIT='true'; $env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5210'
npx playwright test --project chromium tests/e2e/api-stitch-screens.spec.ts tests/e2e/reports-contract.spec.ts tests/e2e/backend-clan-website.spec.ts tests/e2e/backend-events.spec.ts tests/e2e/backend-workspace.spec.ts tests/e2e/backend-otp.spec.ts tests/e2e/backend-guest.spec.ts tests/e2e/backend-role-contract.spec.ts tests/e2e/backend-subscription.spec.ts tests/e2e/backend-tree-motion.spec.ts tests/e2e/backend-shell-motion.spec.ts tests/e2e/backend-polish.spec.ts tests/e2e/backend-website-sharing.spec.ts tests/e2e/backend-view-transitions.spec.ts tests/e2e/backend-tree-explore.spec.ts tests/e2e/backend-micro-interactions.spec.ts tests/e2e/desktop-auth-api-session-safety.spec.ts
# Live: chỉ với BE H2 riêng 127.0.0.1:18081 + mailbox thử 18082; FE: npm.cmd run dev:h2 -- --port 5210 --strictPort
Remove-Item Env:PLAYWRIGHT_AUTH_API_AUDIT; $env:PLAYWRIGHT_BACKEND_LIVE='true'
npx playwright test --project chromium tests/e2e/backend-events-live.spec.ts tests/e2e/backend-clan-website-live.spec.ts tests/e2e/backend-genealogy-live.spec.ts tests/e2e/backend-live.spec.ts
# backend-stitch-live.spec.ts: PLAYWRIGHT_STITCH_LIVE=true, FE dev:h2 cổng 5220, seed preview
# backend-website-sharing-live.spec.ts: PLAYWRIGHT_SHARING_LIVE=true (+ PLAYWRIGHT_SHARING_PUBLIC=true), BE H2 18081 khởi động với WEBSITE_SHARING_ENABLED=true + khóa riêng (xem chặng 13)
```

Ghi lại bản phát lại (`tests/fixtures/api-stitch/*.json`) sau khi màn API đọc thêm dữ liệu: H2 + seed preview/demo, FE `dev:h2` cổng 5210, rồi `VIETLINEAGE_LOCAL_PREVIEW_SEED=true node tests/support/record-stitch-fixtures.mjs`.

Runtime 20/10: FE `127.0.0.1:5210`, BE `127.0.0.1:18081` với H2 in-memory **riêng** `vl_fe_integration_20261020`, Flyway off/H2 console off. SMTP sink `1026` và reader `18082` chỉ nhận `fe-*@example.test`, không mail thật. Tắt BE mất dữ liệu thử; không áp dụng cấu hình này vào DB chung/production. Tham số đầy đủ: `docs/backend-integration-2026-10-19.md` (đổi tên H2 cho phiên mới).

Không giả định runtime còn chạy khi đổi AI. Kiểm health/port trước; không kill process khác hoặc dùng nhầm port-forward/shared DB làm test.

## Quy trình đổi AI

1. AI đang làm dừng sửa file và cập nhật: file đã đổi, test pass/fail thật, lỗi còn lại, bước kế tiếp.
2. Làm trong VM riêng thì xuất patch/source + commit BE. Link share chat không đồng bộ source về máy Duy.
3. AI tiếp nhận đọc `AGENTS.md`, file này, `git status`/`git diff`, version BE. Không chép archive đè checkout.
4. Chỉ một AI sửa một nhóm file tại một thời điểm; làm song song cần ownership/worktree rõ và review diff trước khi ghép.
5. Duy duyệt trước khi push; không ghi secret vào tài liệu, chỉ tên biến cấu hình.

## Kết quả cuối đợt

**Chưa điền — đang chạy.** Cập nhật đúng kết quả và backlog trước khi kết thúc; không tick hoàn thành vì hết token.

### Điểm dừng chuyển sang Report 3 ngày 20/10

Duy yêu cầu ưu tiên chỉnh Report 3 trên Google Docs. FE tạm dừng, giữ nguyên dirty files. Sidebar mới đã được ghép qua `BackendWorkspaceShell.tsx` + `product-shell.css`, chooser thu gọn sau chọn clan; chưa nghiệm thu toàn bộ/format/build. Role adapter mới có 26 unit pass. Root chạy lại 3/3 browser role contract pass, có guard nội dung desktop rộng >650px, output `test-results/backend-role-visual-2026-10-20`. Đã xem ảnh; ảnh full-page chụp khi cuộn có sidebar ở vị trí viewport, cần thêm ảnh đầu trang trước nghiệm thu. Modules events/website/reports có 72 unit pass do subagent báo; toàn bộ browser/live batch chưa có kết quả cuối. Donation đang sửa DTO/nullability, giây LocalDateTime, status SENT, proof pipeline/idempotency; cần chạy lại typecheck (lượt trước từng báo tuple-index trong `idempotency.test.ts`), unit, lint, browser sau khi tiếp tục. Không gọi batch này hoàn tất. Runtime FE5210 / BE H2 mới18081 / SMTP1026+18082 đã chạy và seed fixture thành công; kiểm lại health khi tiếp nhận. Không commit/push, không source edit BE.

## Claude — 21/10/2026 (lịch sử chặng 1–4; quyền sửa đã chuyển sang Codex theo yêu cầu Duy)

Duy xác nhận hướng mới (01:30 21/10): **chạy với BE vẫn dùng đúng giao diện Stitch** (cùng sidebar, URL và bố cục màn hình), thay dữ liệu mẫu bằng dữ liệu BE thật; màn BE chưa có API giữ trong menu với nhãn **“Đang hoàn thiện”**. Codex đang tạm dừng FE (làm Report 3) nên Claude sửa FE; khi đổi AI, đọc mục này trước.

- Máy ảo cloud của Claude bị thu hồi lúc ~20h nên bản sửa trên cloud ngày 20/10 (chưa chép về) đã mất; làm lại từ checkout này (đã gồm thay đổi Codex 18h).
- Mỗi chặng xong, Claude chép file về checkout bằng gói `CAP/_claude_sync/claude-sync-<nhãn>.tar.gz` + manifest kiểm tra hash (không ghi đè file bị sửa trên máy sau thời điểm chụp). Không commit/push.
- Chặng 1 (đã chép): khung `StitchShell` dùng chung cho mock và API (`AppLayout` mock giữ nguyên giao diện); `ApiAppLayout` + `clan-context` (chọn dòng họ, quyền đọc/owner suy từ phản hồi máy chủ, không suy từ tên vai trò); route API dùng lại URL Stitch, `/workspace` → `/dashboard`; `ApiDashboardPage`, `ApiTreePage` (bố cục hộ gia đình nhiều hôn phối, đúng cặp cha mẹ: `backend-genealogy/family-layout.ts`). Các màn khác tạm bọc panel cũ trong `app/routes/api-pages.tsx`, sẽ thay dần bằng màn đúng bố cục Stitch.
- Kiểm tra tại chặng 1: typecheck pass, lint pass, unit 824/827 (3 lỗi có sẵn của Codex ở `backend-website/panels.test.ts`, đang sửa).
- Chặng 2 (đã chép, 21/10 ~03h): màn **Hồ sơ lịch sử** (`/members`: thống kê từ máy chủ, tìm kiếm có dấu/không dấu, lọc Đời/tình trạng/giới tính, phân trang máy chủ, dạng bảng + lưới, chú thích “Con ông…/Vợ ông…”), **Chi tiết thành viên** (`/members/:id`: 4 tab Stitch, quan hệ từ đồ thị, dòng thời gian ghép từ dữ kiện, nguồn tư liệu, lưu trữ/khôi phục cho owner), **Thêm/Sửa/Đề xuất sửa** (`/members/new`, `/members/:id/edit`: owner lưu trực tiếp, thành viên gửi đề xuất; ngày tháng âm/dương chỉ điền phần đã biết; nối cha/mẹ/vợ chồng), **Tìm kiếm quan hệ** (`/relationships`: xưng hô từ máy chủ, tự xét thêm quan hệ hôn nhân khi không có huyết thống; tab Tra cứu Đời & Thế hệ), **Sự kiện** (`/events` lịch tháng + danh sách, `/events/:id`, `/events/new`, `/events/:id/edit`: công bố/hủy/xóa nháp, lời nhắc, ảnh riêng tư, gợi ý ngày giỗ). Code mới: `src/features/backend-members/*`, `src/features/backend-events/pages/*`, `backend-genealogy/generations.ts`, `shared/api/image-upload.ts`, `backend-workspace/ConfirmDialog.tsx`.
- “Đời thứ” = tính từ người đứng đầu cây (người không có cha mẹ, nhiều hậu duệ nhất); vợ/chồng cùng đời người bạn đời; số ghi trong hồ sơ (`generationLevel`) được ưu tiên ở trang chi tiết. Lọc Đời ở danh sách dùng `rootMemberId/generationFrom/To` của máy chủ (chỉ con cháu trực hệ).
- Lưu ý cho Duy: phiên đăng nhập API chỉ giữ trong RAM theo quy tắc cũ ⇒ **F5 sẽ phải đăng nhập lại**. Muốn giữ phiên khi tải lại cần BE cấp cookie httpOnly (hoặc chấp nhận lưu refresh token ở sessionStorage) — chưa đổi, chờ Duy quyết.
- Ghi nhận BE (không sửa BE): xưng hô kiểu chồng/vợ của chú bác (thím, mợ…) ở chế độ hôn nhân đang trả mô tả dài “phối ngẫu của con của cha của cha” khi có nhiều đường; FE đổi “cha của cha” → “ông nội”, “phối ngẫu” → vợ/chồng để dễ đọc. Gợi ý ngày giỗ dùng bộ đổi âm → dương của BE (ngày giỗ phải là ngày/tháng chính xác, không ghi năm, có chọn tháng thường/nhuận); dữ liệu trình diễn đã thêm giỗ âm lịch cho cụ Thuận (Rằm tháng Hai) và cụ Hiền.
- Môi trường chạy thử của Claude: BE chạy với `-Duser.timezone=Asia/Ho_Chi_Minh` để giờ ghi nhận (createdAt…) đúng giờ Việt Nam; khi BE chạy giờ UTC, các mốc này sẽ lệch 7 tiếng.
- Kiểm tra chặng 2: typecheck pass, lint pass, unit 839/842 (3 test cũ của `backend-website/panels.test.ts` chờ thay màn website), ảnh chụp desktop với BE H2 cho các màn trên.
- Chặng 3 (21/10 ~10h): **Quản trị dòng họ** theo bố cục Stitch, chỉ chủ dòng họ mở được (thành viên thấy thông báo, không thấy form): `/administration` tổng quan (số hồ sơ/đời, đề xuất chờ, tài khoản, nhật ký; xuất **GEDCOM 5.5.1** từ đồ thị; “Nhập GEDCOM” = Đang hoàn thiện), `/administration/permissions` (tài khoản & chức danh, gán chức danh, liên kết tài khoản ↔ hồ sơ có xác nhận gỡ, lời mời có mã + liên kết `/join?code=`, thêm tài khoản có sẵn theo email), `/administration/approvals` (tab Chờ duyệt/Đã duyệt/Từ chối/Cần bổ sung; danh sách BE không kèm nội dung nên mỗi thẻ đọc chi tiết đề xuất; so sánh “hiện tại ↔ đề xuất”, câu quan hệ “A là cha nuôi của B”, cảnh báo khi hồ sơ đã sửa sau khi gửi; duyệt/từ chối/yêu cầu bổ sung có lý do), `/administration/activity` (nhật ký đọc được: tên hồ sơ, câu quan hệ, tiêu đề đề xuất; lọc, xuất CSV; BE chỉ lưu số phiên bản nên chi tiết ghi “không lưu bản sao thông tin cá nhân”). Code: `src/features/backend-admin/*`.
- **Trang dòng họ**: `/administration/public-page` (owner: tạo trang, sửa tên/lời giới thiệu — trang đã xuất bản thì tự gỡ → lưu → xuất bản lại sau khi owner xác nhận; bài viết nháp/đăng/ẩn/sửa/xóa, đăng cần tick xác nhận phạm vi; xem trước 3 cỡ màn hình; Công khai/Mã truy cập/QR/gia huy/ảnh bìa = Đang hoàn thiện vì BE trả 503 chia sẻ) và `/website` (thành viên đọc trang + bài, `?post=` mở bài). Code: `src/features/backend-website/queries.ts`, `src/features/backend-website/pages/*`. Bảng điều khiển của thành viên có liên kết “Trang dòng họ”.
- Dọn chữ kỹ thuật: thông báo lỗi chung không còn “máy chủ/JSON/mã lỗi” (`shared/api/client.ts`, `backend-clan/ui.tsx`, `WorkspaceStates.tsx`; test client/auth/panels cập nhật theo câu mới); nhãn nhật ký BE (`PROPOSE`, `REVIEW_*`, `MERGE`, `DUPLICATE_*`…) có câu tiếng Việt (`backend-genealogy/model.ts`); avatar bỏ ký tự “—”, “(”; lời chào bỏ phần ghi chú trong ngoặc. Seed thử đổi tên chủ dòng họ giả thành “Lê Đình Quang (quản trị thử)”.
- Kiểm tra chặng 3: typecheck pass, `eslint .` pass, unit **850/850 pass** (đã sửa 3 test cũ panels), ảnh desktop với BE H2 cho tổng quan, phân quyền, mời, gỡ liên kết, phê duyệt (duyệt + từ chối thật), nhật ký, trang dòng họ (soạn/đăng bài, xuất bản) và góc nhìn thành viên. Prettier chỉ chạy trên file Claude tạo; repo còn file cũ chưa format (không đổi file của Codex).
- Còn lại sau chặng 3 (đã làm ở chặng 4 bên dưới): `/join`, `/account`, `/donations`, `/requests`, `/family-records`, `/settings/privacy`, trang khách `/families/:slug`.
- Chặng 4 (21/10 ~15h, gói `claude-sync-c4`):
  - **Tham gia dòng họ** `/join`: dòng họ của tôi; tra mã mời 12 ký tự (tự điền từ `?code=`), nhận/từ chối lời mời; tìm dòng họ (cần mã mời); tạo dòng họ mới với mã gợi ý rồi mở cây. Code `src/features/backend-onboarding/*`.
  - **Hồ sơ cá nhân** `/account`: tên, ảnh đại diện; xác nhận/gỡ liên kết hồ sơ gia phả; đổi mật khẩu (BE thu hồi mọi phiên ⇒ đăng xuất, trang đăng nhập báo `?notice=password`); số điện thoại OTP (SMS chưa cấu hình ⇒ báo thân thiện); danh sách dòng họ; ngưng tài khoản phải gõ đúng email. Code `src/features/backend-account/*`.
  - **Cài đặt tộc hệ** `/settings/privacy`: owner sửa tên/mô tả/ảnh dòng họ; quy ước xưng hô của cây (cách gọi, vùng miền, cách gọi người nhỏ tuổi, 16 từ xưng hô tự chọn); quy tắc giỗ tháng nhuận/tháng thiếu; thành viên chỉ xem. Code `src/features/backend-settings/*`.
  - **Đóng góp dòng họ** `/donations` (bố cục Stitch): các đợt (trạng thái Sắp mở/Đang tiếp nhận/Hết thời gian nhận/Đã khép lại/Đã hủy, tiến độ = số đã ghi nhận/mục tiêu), sổ ghi nhận (owner: cả dòng họ; thành viên: của mình), owner tạo/sửa đợt, danh sách việc còn thiếu trước khi mở, mở/khép/hủy có lý do, tài khoản nhận (tự khai, chưa xác minh ngân hàng). Đăng ký đóng góp gửi thật kèm `Idempotency-Key`; BE hiện trả 409 `DONATION_BANK_POLICY_UNAPPROVED` ⇒ “Đăng ký trực tuyến đang hoàn thiện” (giải phóng mã chống trùng vì BE từ chối trước khi ghi). Đối chiếu sao kê/hoàn tiền/chứng từ = Đang hoàn thiện. Code `src/features/backend-donations/pages/*`.
  - **Yêu cầu & phản ánh** `/requests`: tab Phản ánh của tôi / Đề xuất chỉnh sửa (đọc chi tiết, đối chiếu hiện tại ↔ đề xuất) / Phản ánh về dòng họ (owner; nội dung giữ kín khi cần kiểm duyệt độc lập). Gửi phản ánh về hồ sơ, quan hệ (chọn người → chọn quan hệ), trang dòng họ, bài viết; BE hiện 503 `REPORT_POLICY_UNAVAILABLE` ⇒ “Gửi phản ánh trực tuyến đang hoàn thiện”. Nút “Gửi phản ánh về hồ sơ” ở trang thành viên mở sẵn form (`?member=`). Code `src/features/backend-reports/pages/*`.
  - **Hồ sơ gia phả mở rộng** `/family-records` (Stitch “Mỗi cuộc đời, một câu chuyện”, `?member=&tab=`): Hôn phối & cha mẹ (mỗi hôn phối một thẻ, con chung, đối chiếu cha–mẹ theo từng con, thứ bậc anh chị em — owner ghi/bỏ), Dòng thời gian (giữ độ chính xác ngày), Nguồn tư liệu (owner thêm/sửa, gắn quan hệ, đính kèm tệp — kho tệp local trả 503 ⇒ Đang hoàn thiện), Đề xuất liên quan, Quyền riêng tư (owner hoặc chính người đã liên kết gửi yêu cầu xóa thông tin định danh; owner xử lý phải gõ đúng họ tên), Rà soát trùng (owner: gợi ý, kết luận cùng/khác người, gộp chọn từng trường, cảnh báo không hoàn tác). Code `src/features/backend-genealogy/records/*`. Sửa `mergePreviewSchema.projectedTarget.names` cho phép null (BE trả null) trong `backend-genealogy/model.ts`.
  - **Trang khách** `/families/:slug` ở chế độ API: `ApiGuestWebsitePage` thay `BackendPublicWebsite`; đọc trang/bài công khai nếu BE cho phép, hiện BE 503 ⇒ “Trang dòng họ chưa mở cho khách” + nút đăng nhập.
  - `app/routes/api-pages.tsx` chỉ còn 3 màn Đang hoàn thiện (Thư viện di sản, Phục hồi ảnh AI, Gói dịch vụ). Panel cũ (`BackendDonationsPanel`, `BackendReportsPanel`, `BackendGenealogyPanel`, `BackendPublicWebsite`, `BackendWorkspacePage`) không còn route dùng — giữ file, chưa xóa.
  - Seed thử: mã dòng họ đổi thành `HO-LE-DINH`, `THU-HO-NGUYEN`, `THU-HO-TRAN` (mã cũ `FE-…` hiện lên màn Cài đặt/Phân quyền).
- Kiểm tra chặng 4: typecheck pass; `eslint .` pass; unit **866/866**; `vite build` mock và `--mode backend` pass; ảnh desktop với BE H2 (owner + thành viên): đóng góp (bổ sung đợt → mở tiếp nhận → đăng ký → Đang hoàn thiện; thêm tài khoản nhận), phản ánh (gửi → Đang hoàn thiện; đề xuất của thành viên), hồ sơ mở rộng (thêm nguồn tư liệu; rà soát trùng → xác nhận → gộp thật trên H2), trang khách; dò 20 màn API không có lỗi console ngoài các lời gọi bị chặn có chủ đích.
- Còn lại: e2e Playwright cũ nhắm `/workspace` cần viết lại theo route Stitch; xóa panel cũ khi Duy đồng ý; rà responsive mobile (desktop trước); F5 vẫn phải đăng nhập lại (chờ Duy quyết cách giữ phiên).

## Codex tiếp nhận — 21/10/2026

Duy xác nhận: **kiểm tra phần Claude đã làm trước, rồi tiếp tục công việc dang dở**. Đọc báo cáo chi tiết tại `docs/codex-takeover-verification-2026-10-21.md`.

- Kiểm tra vật lý trước khi sửa: gói `claude-sync-c4` đủ 45/45 tệp đúng SHA256; 101/101 đường dẫn mới nhất từ các gói c1/c1b/c2/c3/c4 khớp checkout. Không có gói c5. Phần “21 tệp sửa + 4 tệp mới / guest frame / shared member link” trong ảnh Claude chưa có bằng chứng đồng bộ về máy, nên không coi là source đã nhận.
- Giữ HEAD/nhánh cũ `c6c1cc8` / `dbao3175/feat/frontend-team-review`, giữ toàn bộ dirty work. Không commit/push, không xóa panel cũ hoặc sửa BE.
- Tách `backend-common/ApiGuestLayout.tsx` + `api-guest.css`; trang khách dòng họ dùng khung chung, có thử lại và phân trang bài viết; tải trang tiếp theo lỗi không làm mất danh sách đang đọc.
- Thêm `backend-members/ApiGuestMemberPage.tsx`; route API `/public/members/:publicId` hiển thị trạng thái chia sẻ chưa sẵn sàng, không mở component/repository mock và không dùng public ID để gọi hồ sơ riêng tư. Mock giữ trang QR cũ.
- Sửa race chống gửi trùng ở `backend-donations/idempotency.ts`: giữ slot đồng bộ trước khi await băm, gộp cùng yêu cầu, chặn nội dung/epoch khác, giữ key khi kết quả chưa rõ. 6 regression mới; chỉ lưu hash/key opaque, không lưu nội dung tài chính hay token.
- Cây gia phả báo phạm vi chưa đầy đủ theo `limitReached`, `hasMore` hoặc `completeness=LIMIT_REACHED`; không coi phần đã tải là toàn bộ cây.
- Nhãn quan hệ ngắn phản ánh hôn phối đã ly hôn/ly thân/kết thúc/chưa rõ, ưu tiên liên kết ACTIVE đã ghi nhận; con nuôi/con theo pháp lý được ghi rõ. Không suy góa từ năm mất, không đổi quan hệ BE. 17 regression mới.
- Port hai bộ browser workspace/role sang route và context Stitch; giữ kiểm tra khác dòng họ/cây, phản hồi muộn, 403/404, role không tự cấp owner và mã dòng họ bắt buộc. Hai expectation OTP 503 được cập nhật theo thông báo thật, không bỏ kiểm tra bảo mật.
- Kiểm chứng: **889/889 unit tests, 94 files; typecheck và lint pass; build mock và API pass**. **23/23 intercepted browser contracts** (11 route/role + 7 OTP/session + 5 guest); **18/18 mock regressions**. Đây không phải toàn bộ browser suite.
- **1/1 live browser journey** với BE H2 riêng, không intercept: đăng nhập thật, hai hôn phối, đúng mẹ của hai con, năm sinh/mất, tra quan hệ từ BE, đọc 12 màn Stitch, đổi dòng họ không giữ hồ sơ cũ, F5 khóa lại. Không coi là kiểm chứng toàn bộ endpoint/lifecycle hay production ACL.
- BE live trả danh xưng tổng quát “anh/em cùng một cha hoặc mẹ”; FE giữ kết quả đó, đồng thời hiển thị đúng cha/mẹ trong đối chiếu. Không sửa BE hay giả danh xưng cụ thể hơn.
- Runtime hiện tại: API FE `127.0.0.1:5220`, mock FE `127.0.0.1:5221`; BE JAR local `18081`, H2 in-memory riêng `vl_codex_takeover_20261021`, timezone `Asia/Ho_Chi_Minh`; SMTP test sink `1026`/reader `18082`. Seed qua API/OTP bằng script có sẵn: hai dòng họ thử Nguyễn/Trần (không phải toàn bộ seed cloud của Claude). Tắt BE mất dữ liệu thử. Không dùng script này với DB nhóm.
- Còn lại: port browser suites events/website/reports và các live suite cũ; nghiệm thu CRUD/duyệt/phiên bị thu hồi/phân trang của từng module trên BE test; chốt cookie/BFF giữ phiên với BE (hiện RAM-only, không đổi); storage/SMS/OAuth và các gate BE vẫn cần teammate cấu hình/phê duyệt. Mobile để sau desktop. Panel cũ chỉ xóa khi Duy đồng ý.

## Claude — chặng 5 (21/10/2026 tối, gói `claude-sync-c5`; Claude giữ quyền sửa FE theo yêu cầu Duy)

Duy báo Codex hết lượt (mở lại 21:10) và nhờ Claude làm tiếp. **Trước khi sửa, Claude gộp đủ phần Codex làm chiều 21/10** bằng so khớp SHA256 toàn bộ checkout trên máy Duy (611 tệp) với bản đã đồng bộ c1–c4:

- Nhận nguyên 19 tệp của Codex (tài liệu takeover, `ApiGuestLayout`, `ApiGuestMemberPage`, chống gửi lặp, cảnh báo cây chưa tải đủ, nhãn hôn phối/con nuôi, các spec Stitch/guest/live và `tests/support/stitch-api-fixture.ts`). Bỏ bản trang khách/hồ sơ chia sẻ trùng mà Claude viết song song; dùng bản của Codex.
- Giữ nguyên các bộ test cũ `/workspace` (events/website/reports/live) đúng như ghi chú của Codex: **chưa port, không tắt, không xóa assertion**. Chỉ sửa `uiLogin` của `backend-live.spec.ts` sang `/dashboard` để bài live khôi phục mật khẩu chạy được trên giao diện Stitch.
- Một expectation trong `backend-workspace.spec.ts` đổi theo câu chữ mới (“không thuộc cây gia phả đang xem”); hành vi kiểm tra không đổi.

Thay đổi của Claude trong chặng này:

- **Bỏ chữ kỹ thuật ở chế độ API** (không còn “máy chủ”, “token”, “backend/BE”, “callback/OAuth”, “phiên bản”): thông báo lỗi kiểm tra phạm vi (`backend-clan`, `backend-genealogy`, `backend-workspace`, `clan-context`), tải tệp ký sẵn, đăng xuất lỗi, trang khôi phục/xác minh, trang “Đang hoàn thiện”, ghi chú trợ giúp ở thanh bên, ô số tiền, quy tắc lời nhắc. Unit test cập nhật theo câu mới (hành vi giữ nguyên).
- **Đăng nhập (API):** ô “Ghi nhớ đăng nhập” khóa kèm nhãn **Đang hoàn thiện**; câu giải thích “cần đăng nhập lại khi tải lại trang hoặc mở tab mới” thay đoạn token/BFF. Google/Facebook: “Đăng nhập bằng … đang được hoàn thiện. Hiện bạn hãy dùng email và mật khẩu.” (mock giữ câu cũ).
- **Trang chủ (API):** nút “Không gian của tôi/Bắt đầu” vào `/dashboard`; ẩn link trang dòng họ mẫu; khung “Thông tin hỗ trợ” nói rõ phần nào Đang hoàn thiện (mock giữ nguyên câu cũ mà test mock đang kiểm).
- **Tìm địa chỉ trên bản đồ** khi thêm địa điểm mới cho sự kiện (`backend-events/pages/PlaceSearch.tsx`): gọi proxy Goong của BE (`/maps/places/autocomplete`, `/maps/places/detail`), chờ 450 ms giữa các lần gõ (BE giới hạn ~20 lượt/phút), điền địa chỉ/xã/huyện/tỉnh + ghim tọa độ (thành viên mở được chỉ đường; có “Bỏ ghim”). BE chưa cấu hình khóa ⇒ 503 `GOONG_NOT_CONFIGURED` ⇒ ghi chú “Đang hoàn thiện”, vẫn nhập tay. Mã `GOONG_NOT_CONFIGURED`, `GOONG_RATE_LIMIT` có câu thân thiện trong `shared/api/client.ts`.
- **Hộp thư đóng góp** trên trang Thông báo (`backend-donations/pages/DonationNotices.tsx`): đọc `/donations/notifications`, mỗi mã sự kiện (xác nhận, hoàn tiền, đợt hủy…) thành câu tiếng Việt, đánh dấu đã đọc. Hiện luôn trống vì BE chặn tạo khoản đóng góp (chính sách ngân hàng chưa duyệt).
- **Kiểm thử hợp đồng màn Stitch** `tests/e2e/api-stitch-screens.spec.ts` (bật bằng `PLAYWRIGHT_AUTH_API_AUDIT=true`): phát lại phản hồi đọc ghi từ H2 thử (`tests/fixtures/api-stitch/owner.json`, `member.json`; không có token, ghim đồng hồ đúng lúc ghi). Chủ dòng họ mở 33 màn, thành viên 22 màn + 2 màn quản trị (dù phản hồi đăng nhập giả “CLAN_ADMINISTRATOR” vẫn không thấy công cụ quản trị); đăng ký đóng góp → 409 → “Đăng ký trực tuyến đang hoàn thiện”, có `Idempotency-Key`, mở lại không gửi lần hai; phản ánh → 503 → “Gửi phản ánh trực tuyến đang hoàn thiện”, `requestId` UUID v4; trang khách; màn đăng nhập. Mỗi màn: có tiêu đề, không trạng thái lỗi, không lời gọi thiếu dữ liệu, không lỗi console, không lộ chữ kỹ thuật/mã lỗi. Ghi lại fixture khi BE đổi: seed H2 rồi `VIETLINEAGE_LOCAL_PREVIEW_SEED=true node tests/support/record-stitch-fixtures.mjs`.
- `desktop-rsvp-revocation.spec.ts` (mock) hỏng từ 19/10 vì sự kiện mẫu ngày 18/10/2026 đã qua (bản gốc cũng hỏng): ghim đồng hồ 12/10/2026 trong test.
- `/join` trên điện thoại: tên dòng họ giữ cả dòng, nút xuống dưới thẳng hàng chữ.

Kiểm tra chặng 5 (bản đã gộp Codex): typecheck pass; `eslint .` pass; unit **891/891** (94 tệp); build mock + API pass; hợp đồng API **29/29** (6 màn Stitch của Claude + 23 của Codex); hồi quy mock toàn bộ: **309 pass, 0 lỗi**, 51 bỏ qua (cần cờ API/live) — chạy toàn bộ trên bản đã gộp (trước đó 2 lỗi cũ của RSVP đã sửa).

Đã lên GitHub: Hiếu chuyển repo FE sang tài khoản Duy, nay là `dbao3175/VietLineage---FrontEnd` (link cũ tự chuyển hướng; remote trên máy Duy đã đổi). Commit `67853ff` (toàn bộ phần nối BE của Codex + Claude, đứng tên dbao3175) đã có trên `main` và nhánh `dbao3175/feat/frontend-team-review`. Sau đó chạy Prettier cho 23 tệp còn lệch định dạng (bước `format:check` của GitHub Actions) và thêm `tests/fixtures/api-stitch` vào `.prettierignore` (dữ liệu ghi lại, không định dạng tay).

Ghi chú cho nhóm (không phải code): biểu đồ **Contributors** của repo FE bị khóa vì repo Private thuộc tài khoản Free của Hiếu (GitHub chỉ mở cho repo Private khi chủ repo có GitHub Pro, hoặc khi repo Public). Repo BE của Phong hiện được nên tài khoản đó có Pro. Cách sửa: Hiếu nhận GitHub Pro qua GitHub Education, hoặc chuyển quyền sở hữu repo sang tài khoản có Pro (giữ commit/PR/issue, link cũ tự chuyển hướng), hoặc để Public. Biểu đồ chỉ đếm commit trên `main` có email gắn tài khoản; phần đang sửa chưa commit chưa được tính.

Còn lại: port các bộ browser cũ events/website/reports/live sang màn Stitch; nghiệm thu ghi/duyệt nhiều tài khoản trên BE test; F5 vẫn phải đăng nhập lại (chờ chốt cookie/BFF); xóa panel cũ khi Duy đồng ý; mobile sau desktop; Goong/SMS/storage/OAuth/ngân hàng chờ nhóm BE cấu hình.

## Claude — chặng 6 (21/10/2026 khuya, gói `claude-sync-c7`)

Duy chốt giữ phiên khi F5: **chờ nhóm BE làm cookie httpOnly**; FE giữ token trong RAM (đã ghi ở mục “Yêu cầu mới nhất”). Commit không thêm dòng đồng tác giả AI.

**Chuyển các bộ kiểm thử còn chạy trên `/workspace`** (route này nay chuyển hướng về `/dashboard` nên các bộ cũ không chạy được nữa) sang màn Stitch, giữ ý của từng assertion; tên tệp giữ nguyên:

- `reports-contract.spec.ts` (3, hợp đồng chặn mạng): lỗi chưa rõ kết quả (500) giữ nội dung và gửi lại **đúng request cũ** (cùng `requestId`, BE nhận ra lần gửi lặp) → 503 `REPORT_POLICY_UNAVAILABLE` hiện “đang hoàn thiện”, mở lại không gửi nữa; phản ánh cần kiểm duyệt độc lập không đọc chi tiết/lịch sử, không có nút; kết luận 409 `REPORT_TARGET_CHANGED` giữ ghi chú, đọc lại phản ánh, giải thích vì sao không thể kết luận “không điều chỉnh”, đóng hộp thoại khi có ghi chú thì hỏi trước.
- `backend-clan-website.spec.ts` (4): lưu trang dòng họ bị từ chối vì bản cũ → hiện lý do, giữ nội dung, không xuất bản, chặn rời trang, lần lưu sau dùng phiên bản mới; xuất bản cần tick xác nhận, giữ “Nội bộ dòng họ”; tài khoản chỉ PATCH `{fullName, avatarUrl}`, SMS 503 `SERVICE_UNAVAILABLE` (mã thật của BE) → “Xác minh qua tin nhắn đang hoàn thiện”, không báo đã gửi; trang khách chưa chia sẻ không lộ nội dung.
- `backend-events.spec.ts` (7): tạo nháp giữ giờ Việt Nam, công bố sau xác nhận; “Tạo và công bố” mà công bố bị từ chối (409 `EVENT_REFERENCE_NOT_SHAREABLE`) → giữ bản nháp đã lưu, lần sau PATCH + công bố đúng bản đó, chỉ một POST tạo; sửa bị từ chối vì bản cũ → giữ nội dung, liệt kê mục người khác đổi, chỉ lưu sau khi chọn “Gộp”; địa điểm thêm/sửa/xóa (PATCH không có version) và địa điểm đang dùng không xóa được; hộp thông báo chung mọi dòng họ, đánh dấu một cái đã đọc, lưu kênh IN_APP; ảnh khi kho riêng chưa cấu hình (503 `SERVICE_UNAVAILABLE`) không finalize/không gọi kho; lịch giỗ dùng số phiên bản cây/hồ sơ từ bản xem trước.
- Live trên H2 riêng (`PLAYWRIGHT_BACKEND_LIVE=true`, tự tạo tài khoản/dòng họ giả qua mailbox thử): `backend-events-live` (2: tạo → công bố → sửa bị từ chối → gộp → lưu, version 3; địa điểm thêm/sửa, đang dùng thì BE từ chối xóa), `backend-clan-website-live` (1: mời bằng mã → tạo/xuất bản trang → bài viết nháp/đăng/sửa/ẩn/đăng lại → người được mời tham gia và đọc trang/bài → chủ gán “Quản lý dòng họ”), `backend-genealogy-live` (3: hồ sơ chỉ năm sinh + tên khác + mẹ; thành viên đề xuất → chủ duyệt; xung đột hồ sơ giữ nội dung + chặn rời + gộp; nguồn tư liệu, liên kết tài khoản tự xác nhận, thứ bậc anh em, quy ước cây, yêu cầu xóa định danh đến COMPLETED), `backend-live` (bài 1 chuyển sang màn Stitch: cây 5 người/2 hôn phối/1 đã kết thúc, đúng mẹ của từng con, “Năm 1940” không thành 01/01, tra quan hệ, đổi dòng họ, người ngoài không thấy gì; bài 2 khôi phục mật khẩu giữ nguyên).
- `api-stitch-screens.spec.ts` (+1, bản ghi thành viên): đề xuất sửa hồ sơ kèm hôn phối, đề xuất hồ sơ được nhận còn đề xuất quan hệ bị từ chối → về trang hồ sơ, báo “1 quan hệ gia đình chưa gửi được”, đúng 2 lần gửi (không gửi lại phần đã nhận).
- CI (`.github/workflows/ci.yml`, bước hợp đồng API) chạy thêm 4 tệp: `api-stitch-screens`, `reports-contract`, `backend-clan-website`, `backend-events` (không cần BE, phát lại bản ghi).
- Công cụ: `tests/support/stitch-replay.ts` (tách từ `api-stitch-screens.spec.ts`: phát lại bản ghi H2, handler cho cả lệnh đọc), `tests/support/live-backend.ts` (đăng ký + OTP mailbox, đăng nhập Stitch, chỉ chạy trên cổng loopback của mình).

**Lỗi thật tìm ra khi chuyển và đã sửa:**

- `ConfirmDialog` dùng id tiêu đề cố định → trang có 2 hộp xác nhận (công bố sự kiện + gỡ ảnh) đọc sai tên hộp thoại → `useId`; tiêu đề lỗi theo ngữ cảnh thao tác.
- Trang dòng họ (quản trị): lưu bị từ chối khi trang chưa xuất bản **không hiện lỗi gì** → hiện lý do cạnh ô nhập, thanh lưu ghi “Chưa lưu được”; danh sách bài viết **không tự cập nhật** sau khi viết/đăng/ẩn (sai khóa `site-posts`) → sửa; câu “chọn Đăng lại” sau khi sửa bài sai với BE (sửa xong bài thành bản nháp).
- Biểu mẫu sự kiện và hồ sơ thành viên: form gắn `key` theo version (một lần đọc lại ngầm là mất nội dung đang gõ), lỗi đọc lại thay cả form, câu khuyên “tải lại trang” (F5 = đăng xuất). Nay: giữ form theo id; bản mới hơn khi chưa gõ thì tự theo; khi đã gõ hiện “Có bản mới hơn…” nêu mục người khác đổi, nút “Gộp vào bản mới nhất”/“Bỏ thay đổi của tôi”, không tự gửi lại (`src/shared/lib/rebase.ts`, có unit test).
- Dòng họ chưa có cây: `useTreeFacts(undefined)` báo “đang tải” mãi → ô chọn người trong biểu mẫu sự kiện kẹt skeleton.
- Phản ánh: thông báo dễ hiểu cho `REPORT_TARGET_CHANGED`/`REPORT_TARGET_UNAVAILABLE`/`REPORT_ALREADY_OPEN`; lỗi gửi/lưu không còn tiêu đề “Chưa tải được…”; lỗi chưa rõ kết quả giải thích gửi lại an toàn; thẻ phản ánh giữ kín ghi “Nội dung được giữ kín”.
- Phân quyền: dòng họ mới trên BE chỉ có vai trò ADMINISTRATOR + MEMBER nên không gán được “Quản lý dòng họ”; nay chọn được, FE tạo vai trò `CLAN_MANAGER` khi lưu lần đầu rồi gán; tạo xong mà gán lỗi thì lần lưu sau dùng luôn chức danh vừa tạo (không tạo trùng).

**Rà soát lại toàn bộ thay đổi trước khi gửi, sửa thêm** (hai lỗi đầu có kiểm thử hợp đồng mới; đã thử bỏ bản sửa thì hai kiểm thử đó hỏng):

- Sự kiện — “Tạo và công bố”: tạo được nhưng công bố bị từ chối (ví dụ địa điểm/hồ sơ đang riêng tư) thì trước đây form vẫn là “Tạo sự kiện”, bấm lại sẽ tạo **sự kiện thứ hai**. Nay form lấy bản nháp vừa lưu làm gốc, báo “Đã lưu bản nháp nhưng chưa công bố được…”, lần sau cập nhật + công bố đúng bản nháp đó (và theo dõi bản nháp đó như khi mở sửa). Áp dụng cả khi sửa bản nháp rồi “Lưu và công bố”.
- Hồ sơ — thành viên đề xuất sửa hồ sơ kèm quan hệ: đề xuất quan hệ lỗi sau khi đề xuất trước đã gửi thì trước đây ở lại form, gửi lại là **gửi trùng** cho người duyệt. Nay chỉ ở lại form khi chưa gửi được gì; đã gửi một phần thì về trang hồ sơ và báo số quan hệ chưa gửi được.
- “Có bản mới hơn” (sự kiện, hồ sơ) chỉ tính khi bản đọc lại có version lớn hơn bản đang sửa.
- Kiểm thử mock chập chờn `desktop-navigation.spec.ts`: khi máy bận, bấm vào liên kết Google của màn đăng nhập lúc màn đăng ký chưa tải xong → chờ đúng liên kết của màn đăng ký rồi mới bấm.

**Mới:** quản lý địa điểm dòng họ cho chủ dòng họ (nút “Địa điểm” ở Sự kiện dòng họ và “Quản lý địa điểm” trong biểu mẫu sự kiện): danh sách, thêm, sửa (tìm trên bản đồ/ghim, xã/huyện, ai được xem, ghi chú), xóa có xác nhận; `LOCATION_IN_USE` → giải thích, địa điểm giữ nguyên. Trường dùng chung `PlaceFields` + `place-draft.ts` (unit test).

Kiểm tra chặng 6 (bản cuối): typecheck pass; `eslint .` pass; `prettier --check .` pass; unit **902/902** (97 tệp); build mock + API pass; hợp đồng API **44/44** (9 tệp); live H2 **8/8** (4 tệp) + `backend-stitch-live.spec.ts` của Codex **1/1** (FE cổng 5220, seed preview); hồi quy mock toàn bộ: **308 pass**, 52 bỏ qua (cần cờ API/live), 1 lỗi chập chờn khi máy quá tải (`desktop-navigation`, đã sửa bài kiểm thử, chạy lại 3/3 pass). Hồi quy mock chạy trước các sửa ở mục “Rà soát lại”; các sửa đó chỉ đụng màn chế độ API và bài kiểm thử.

Còn lại: F5 chờ cookie BE; mobile sau desktop; xóa panel cũ khi Duy đồng ý; Goong/SMS/storage/OAuth/ngân hàng chờ nhóm BE cấu hình.

## Codex — kiểm tra trước khi push main, 22/10/2026

Duy yêu cầu đưa FE hiện tại lên `main`, thay cho ý định push nhánh review ban đầu. Đã fetch `origin`; local main, remote main và nhánh review cùng gốc `2ce7299`, không cần ghi đè lịch sử. Chỉ đưa source/tests/CI/handoff của FE; không đưa report, bản demo cũ, BE, `.env` hoặc dữ liệu chạy thử lên Git.

Kiểm tra lại checkout chặng 6: typecheck, lint, format check, **902/902 unit tests (97 tệp)**, build mock và API đều qua. **36/36 desktop API contract tests (7 tệp)** qua trên Vite API localhost, chặn/phát lại toàn bộ phản hồi API; không phải live BE hoặc toàn bộ browser suite. Lỗi truy cập localhost và thư mục temp của môi trường sandbox được xử lý bằng runtime thử riêng, không sửa source hoặc bỏ assertion. Không chạy lại live H2 trong lượt push này; các kết quả live ở chặng 6 là bằng chứng lịch sử.

## Claude — chặng 7 (22/10/2026, gói `claude-sync-c8`)

Yêu cầu Duy (21/10 22:51): kiểm tra tổng thể FE↔BE, **chạy dữ liệu thật của BE** (dữ liệu FE tạo để thử không cần nữa), rà chức năng/hệ thống/trang/UI-UX, chỉ làm theo chức năng BE đã có; **kỹ nhất cây gia phả** (đường nối đều, cân). Duy chọn: “Chỉ chạy BE, giữ mẫu cho test” và “Docker theo hướng dẫn BE”.

**Chạy mặc định với BE (xem mục “Chạy và kiểm tra”):** `npm run dev`/`build`/`preview` = dữ liệu BE, proxy mặc định `127.0.0.1:18080` (stack Docker của BE); `dev:mock`/`build:mock`/`preview:mock` (`dist-mock/`) chỉ cho hồi quy giao diện; `dev:h2` cho bộ live (18081); `dev:api` giữ làm bí danh của `dev`; bỏ `build:api`/`preview:api`. `vite.config.ts`: mode `mock` → mẫu, mode `test` (Vitest) giữ nguyên, mode khác → BE; chạy loopback thì cho phép kho tệp `localhost:19000`/`127.0.0.1:19000` (đã thử tải ảnh đại diện thật: PUT 200, ảnh hiện từ kho). CI build cả hai bản, hồi quy trên bản mẫu, chạy thêm `backend-guest`/`backend-role-contract` ở bước hợp đồng API. README (phần đầu), `docs/PROJECT_CONTEXT.md`, `.env.example`, `AGENTS.md`, `.gitignore`, `eslint.config.js`, `.prettierignore`, `playwright.config.ts` cập nhật theo.

**Môi trường thử của Claude:** dựng giống Docker của BE trong VM (PostgreSQL 16 + Flyway V1–V11 + `docker/seed.sql`, S3 giả lập thay MinIO, JAR `d5f118c` profile `postgres`, không SMTP) — vì VM không chạy được Docker và không tải được Maven. Thêm cây thử 62 người/5 đời “Họ Lê Đình — cây thử nhiều đời” (chỉ trong VM, không có trong repo).

**Cây gia phả — viết lại `family-layout.ts` (`ApiFamilyCanvas.tsx`, `ApiTreePage.tsx`, `api-tree.css`, `tree-text.ts`):**

- Xếp theo hộ gia đình, đóng gói theo đường viền từng nhánh (tidy tree): cây gọn hơn ~12%, không chồng thẻ.
- Vợ chồng cạnh nhau; người nhiều hôn phối đứng giữa, hôn phối trước bên trái, sau bên phải (theo ngày bắt đầu đã ghi, rồi thứ tự ghi nhận); một hôn phối thì người của dòng họ bên trái, vợ/chồng bên phải — kể cả khi cha mẹ vợ/chồng cũng có trên cây.
- Mỗi con nối từ đúng cặp cha mẹ (trái tim giữa hai người; cha mẹ chưa ghi nhận hôn phối: đường chấm + vòng tròn); anh em cách đều; cặp cha mẹ canh giữa đường con (lệch ≤ nửa pixel); các đường anh em chồng nhau xếp tầng theo số giao cắt ít nhất; tọa độ nguyên pixel.
- Thứ bậc anh em: thứ tự đã ghi nhận (đọc hết `sibling-orders`, trang 100) → ngày sinh → mã; sinh đôi giữ thứ tự; chưa rõ ngày sinh xếp cuối.
- Người thuộc hai gia đình (con gái lấy chồng có cha mẹ chồng trên cây…): thẻ đầy đủ ở dòng họ lớn hơn (bằng nhau thì bên chồng), nơi kia là **thẻ tham chiếu** viền đứt “Vợ của …/Chồng của …”, bấm để tới thẻ đầy đủ — không còn đường cong cắt ngang cây. Gia đình thông gia nằm đúng hàng đời; người chưa có quan hệ ở hàng trên cùng.
- Thẻ ghi **“Đời thứ N”** (tính từ người đứng đầu cây trên toàn cây, giữ nguyên số khi đổi phạm vi; vợ/chồng và cha/mẹ chưa ghi nhận hôn phối mang đời của người bạn đời; gia đình thông gia không đánh số); “Mất tích/Chưa rõ” ghi bằng chữ, không chấm “đang sống”. Bảng bên có huy hiệu đời và “Đời ghi trong hồ sơ” khi khác số tính trên cây. Mở trang tập trung hồ sơ của mình, không có thì người đứng đầu cây. Chú giải gọn một hàng; “Cách đọc sơ đồ” giải thích đời.
- Unit: `family-layout.test.ts` (gia đình demo BE + biên: hai vợ, ngày cưới, con gái lấy chồng, bằng nhau theo bên chồng, chu trình), `tree-text.test.ts`, `family-graph.test.ts` (đời của cha/mẹ chưa ghi nhận hôn phối). Đã xem ảnh toàn cây Demo Bắc và cây thử 62 người.

**Lỗi thật tìm ra khi chạy dữ liệu BE và đã sửa:**

- Hồ sơ có tên khác loại `NICKNAME` (seed BE: “Bé An” của Trần Minh An) làm **cả hồ sơ không mở được** (chi tiết, sửa, hồ sơ mở rộng báo “Dữ liệu nhận về chưa đầy đủ”). BE chỉ kiểm loại tên khi lưu; nay đọc chấp nhận loại lạ (“Tên thường gọi”; loại khác “Tên gọi khác”), form sửa giữ nguyên tên đó, chỉ khi sửa danh sách tên mới yêu cầu chọn lại loại hợp lệ (`savableNames`).
- Stack Docker không có SMTP: đăng ký/quên mật khẩu/gửi lại mã trả 503 → nay báo “Chưa gửi được email xác minh nên tài khoản chưa được tạo…” (BE rollback, đã kiểm DB) thay câu chung; `backend-otp.spec.ts` cập nhật câu.
- Nguồn tư liệu loại mã trần (`DEMO`) hiện “Nguồn khác”; báo lỗi kho tệp bỏ chữ “origin”.
- Phân quyền/quản trị/nhật ký: BE chỉ trả userId cho thành viên → hình người thay chữ tắt “HS”, gợi ý “Liên kết hồ sơ để hiện tên”.
- Yêu cầu & phản ánh: tab theo địa chỉ (`?tab=proposals|queue`); gửi phản ánh xong về “Phản ánh của tôi” bằng một lần cập nhật địa chỉ.
- Sự kiện: “Địa điểm” và “Tạo sự kiện” cùng một hàng dưới nhãn phạm vi.
- Bảng chi tiết của cây dùng khóa cache có userId (sửa hồ sơ xong bảng cập nhật).
- “Số đời ghi nhận” ở bảng điều khiển dùng cùng cách đếm với thẻ cây (`generationTotal`).
- Ghi lại bản phát lại H2 (`tests/fixtures/api-stitch/*.json`, thêm `sibling-orders` trang 100); `backend-workspace.spec.ts` kiểm hình học theo cấu trúc đường mới; fixture chặn mạng trả `sibling-orders` rỗng.

**Đối chiếu 190 endpoint BE:** FE gọi gần hết. Chưa dùng: `merge-records/{id}`, `maps/geocode|reverse-geocode` (Goong cần khóa BE), `members/suggestions` (đã có tìm kiếm), `/auth/google` (chờ cấu hình Google Identity Services), `POST/GET /users`, `/health`. Thư viện di sản chung, phục hồi ảnh AI, gói dịch vụ: BE chưa có → “Đang hoàn thiện”. Đã đi hết các màn với owner/reader/outsider trên dữ liệu BE, chụp ảnh và xem.

Kiểm tra chặng 7 (bản cuối, sau mọi sửa): typecheck, `eslint .`, `prettier --check .` pass; unit **927/927** (100 tệp); build BE (`dist/`) + mẫu (`dist-mock/`) pass, `vite preview` bản BE mở được đường dẫn sâu và proxy tới BE; hợp đồng API chặn mạng **44/44** (9 tệp); live H2 **8/8** (4 tệp) + `backend-stitch-live` **1/1**; hồi quy giao diện trên bản mẫu **309 pass**, 54 bỏ qua (cần cờ API/live), 0 lỗi. Đi hết các màn với owner/reader/outsider trên dữ liệu BE (môi trường giống Docker), thử tải ảnh thật vào kho tệp và đăng ký khi không có SMTP.

Còn lại: F5 chờ cookie httpOnly của BE; mobile sau desktop; Goong/SMS/OAuth Google/ngân hàng chờ nhóm BE cấu hình; khi BE trả tên trong danh sách thành viên dòng họ thì trang phân quyền hiện tên thay cho “Thành viên chưa liên kết hồ sơ”.

## Claude — chặng 8 (22/10/2026, gói `claude-sync-c9` + `claude-sync-c10`)

Yêu cầu Duy (22/10 15:01): chạy hết trên máy Duy, làm FE “hoàn hảo nhất, chạy mượt với BE”.

**Đã chạy trên máy Duy:** stack Docker của BE (`chay-be.cmd` → `scripts\Start-LocalDev.ps1`: PostgreSQL 17, MinIO `RELEASE.2025-10-15` build từ source, BE `d5f118c`, seed “Họ Trần — dữ liệu giả lập”) và FE `npm run dev` (`chay-fe.cmd`, `127.0.0.1:5173`, proxy `/api/v1` → `127.0.0.1:18080`). Hai tệp `.cmd` nằm trong `CAP\_claude_sync\`, chỉ gọi lệnh có sẵn của BE/FE. Không ghi dữ liệu thử vào DB Docker (chỉ đọc + đăng nhập/đăng xuất).

Đi hết các màn với **owner**, **reader**, **outsider** ở cỡ 1280×650 (laptop 1920×1080 đặt 150 %), 1093×600 (1366 đặt 125 %), 960 và 841 px; mỗi màn kiểm chồng lấn nút/ô, nút bị cắt, tràn ngang, thông báo lỗi và lỗi đọc dữ liệu trong bộ nhớ đệm React Query.

**Lỗi thật tìm ra và đã sửa:**

- **Reader không đọc được thứ bậc anh em:** BE xóa `sourceNote` (trả `null`) cho mọi người trừ chủ cây (`SiblingOrderServiceImpl`), FE đòi chuỗi → trang “Hồ sơ gia phả mở rộng” báo “Dữ liệu nhận về chưa đầy đủ”, còn cây âm thầm bỏ thứ bậc đã ghi (xếp theo năm sinh). `siblingSchema.sourceNote` nay `nullish`; `relationshipSchema.sourceNote` cũng `nullish` vì DB chỉ bắt buộc nguồn khi quan hệ đã ACCEPTED (form ghi vẫn bắt buộc nguồn). Unit trong `model.test.ts`. Seed Docker có ghi chú nên chỉ tài khoản reader mới thấy lỗi.
- **Thanh công cụ cây chồng lên nhau khi thẻ cây hẹp** (cửa sổ ~840–960 px vì thanh bên chiếm 280 px; thêm ô “Số đời hiển thị” thì thiếu chỗ cả ở 1280): ô tìm co về 0, nút “Đưa về người đang chọn” bị cắt. Nay dùng container query theo bề rộng thẻ cây: luôn cho xuống dòng, ô tìm co tới 220 px rồi mới xuống dòng, ≤ 860 px ô tìm chiếm cả hàng, ≤ 700 px bảng hồ sơ xuống dưới sơ đồ, tên cây bên cạnh ô tìm ẩn khi ≤ 1000 px; ô “Số đời” hẹp lại. **“Vừa màn hình”** (và cây nhỏ) nay nằm giữa khung thay vì dính mép trên. Test mới trong `backend-workspace.spec.ts` (5 bề rộng × 2 phạm vi + canh giữa; đã kiểm test đỏ với CSS cũ).
- **Cài đặt tộc hệ ở ~960 px:** hai nhóm “Miền Bắc/Trung/Nam” và “Cháu/Con” đè lên nhau. Cặp ô nay tự xuống một cột khi không đủ 2 × 290 px; nút trong nhóm chọn không bẻ chữ, thiếu chỗ thì cả nút xuống hàng.
- **Thông báo lỗi kho tệp:** không còn hiện lỗi thô của trình duyệt (“Failed to fetch”) ở đính kèm nguồn tư liệu; bỏ chữ “phiếu”, “verify”, “BE”; báo mã khi kho từ chối và nói rõ chưa xác nhận lưu tệp.

**Ảnh đại diện trên máy Duy:** xin đường dẫn ký sẵn thành công (200, đúng host `localhost:19000`, chỉ ký `content-type;host`), nhưng trong **ô trình duyệt tích hợp của Claude** lệnh PUT bị chính ô đó chặn (`net::ERR_BLOCKED_BY_CLIENT`: ô này chặn mọi request từ trang sang cổng localhost khác, kể cả tải ảnh). Không phải lỗi FE/BE: MinIO trong compose để CORS mặc định (cho mọi origin), cùng luồng FE đã chạy PUT 200 + hiện ảnh trên môi trường giống Docker của Claude. **Cần Duy thử một lần bằng Chrome/Edge thật**: `http://127.0.0.1:5173` → đăng nhập owner → Hồ sơ cá nhân → đổi ảnh đại diện (ghi vào DB Docker cục bộ).

Ghi nhận, không sửa (thiếu dữ liệu từ BE): người `unknownName` trên cây hiện chữ tắt theo tên tạm (“RT” cho “Người chưa rõ tên”) vì node đồ thị BE không có cờ này.

Kiểm tra chặng 8: typecheck, `eslint .`, `prettier --check .` pass; unit **931/931** (100 tệp); hợp đồng API chặn mạng **45/45** (9 tệp, thêm test thanh công cụ/canh giữa). Không chạy lại live H2 và hồi quy bản mẫu (chỉ đổi CSS trang BE, schema đọc và câu báo lỗi; bản mẫu không nạp các tệp này).

**Đã commit + push (22/10 16:23, Duy nhờ):** chặng 7 + 8 là commit `5606aa6` trên `main` (64 tệp, tác giả dbao3175, không có dòng AI), chạy bằng `CAP\_claude_sync\day-code-len-git.cmd`. Script dừng nếu không ở `main` hoặc `origin/main` có commit mới; trước khi commit đã chạy trên máy Duy: typecheck, lint, format, unit 931/931, build BE + bản mẫu — đều qua.

## Claude — chặng 9 (22/10/2026 tối, gói `claude-sync-c11` + `claude-sync-c12`)

Yêu cầu Duy (22/10 18:17, chọn trong câu hỏi): cập nhật BE trên máy Duy lên `main` mới rồi kiểm lại FE; làm trang “Gói dịch vụ” thật theo API gói của BE thay nhãn “Đang hoàn thiện”.

**BE trên máy Duy → `a87a395`:** `CAP\_claude_sync\cap-nhat-be.cmd` (Duy bấm chạy) dừng nếu BE không ở `main` hoặc có sửa nội dung thật; nếu chỉ khác CRLF thì `git restore .`, `git pull --ff-only origin main`, rồi chạy lại stack Docker (nhật ký `cap-nhat-be.log`). Bước Docker lần đầu lỗi vì Docker Desktop chưa mở → mở Docker Desktop rồi chạy `chay-be.cmd`; stack chạy BE `a87a395` (Flyway V12 thêm bảng gói). Từ `d5f118c`: PR #12 (refactor, không đổi API) và PR #13 (module gói dịch vụ + VNPay sandbox + ghi nhật ký kiểm toán nội bộ; controller mới duy nhất là `SubscriptionController`). Không sửa source BE.

**Trang “Gói dịch vụ” (`src/features/backend-subscription/`, thay trang tạm trong `api-pages.tsx`):**

- Đọc `GET /subscriptions` (gói đang bán), `GET /clans/{id}/subscription` (gói hiện tại; chưa mua → hạn mức miễn phí 100 cây / 100.000 hồ sơ), `GET /clans/{id}/subscription/usage` (chỉ chủ dòng họ; thành viên không gọi và thấy câu giải thích), `GET /me/subscription-orders` (đơn của tài khoản, lọc theo dòng họ đang xem).
- Mua: chỉ chủ dòng họ, hộp xác nhận có ô đồng ý; `POST /clans/{id}/subscription-orders` với `Idempotency-Key` (dùng lại `financialCommand`/`clearReconciledCommand` của đóng góp) và thân `{planCode, planVersion}`; chỉ chuyển trang tới `paymentUrl` thuộc `https://sandbox.vnpayment.vn` (triển khai thật thêm origin vào `VITE_PAYMENT_ALLOWED_ORIGINS`), không chứa thông tin đăng nhập. Mỗi dòng họ một đơn chờ: “Tiếp tục thanh toán” đọc lại đơn trước khi chuyển, “Hủy đơn” gửi `{version}`.
- Quay về từ VNPay: đọc `vnp_TxnRef`/`vnp_ResponseCode` một lần, xóa `vnp_*` khỏi địa chỉ, hỏi lại BE tới 2 phút; **chỉ trạng thái đơn của BE (IPN có chữ ký) mới báo đã kích hoạt**. Token chỉ ở RAM nên trang VNPay trả về là một lần tải trang mới → phải đăng nhập lại; `returnTo` giữ nguyên tham số nên đăng nhập xong vẫn về đúng đơn (test). Đơn thuộc dòng họ khác của chủ: báo rõ, có nút “Mở dòng họ của đơn”.
- Local mặc định tắt VNPay: BE trả 503 `SUBSCRIPTION_PAYMENT_UNAVAILABLE` trước khi ghi → hộp báo “Thanh toán VNPay chưa được bật trên hệ thống này nên chưa tạo đơn nào…”, nút mua khóa kèm lý do. Các mã `SUBSCRIPTION_*` khác có câu tiếng Việt trong `client.ts`; hết hạn mức khi thêm cây/hồ sơ thì chỉ tới trang Gói dịch vụ.
- Thanh bên bỏ nhãn “Đang hoàn thiện” của Gói dịch vụ; còn “Đang hoàn thiện”: thư viện di sản chung, phục hồi ảnh AI, đăng nhập Facebook.
- Trên máy Duy (owner): Miễn phí, đã dùng 3/100 cây và 84/100.000 hồ sơ, gói “Sandbox 30 ngày” 12.000 ₫; bấm mua → báo 503 như trên, không có đơn nào được tạo, địa chỉ không đổi.

**Cây gia phả — đổi phạm vi / người / số đời không còn chớp trắng:** trước đây mỗi lần chọn “Gia đình/Tổ tiên/Hậu duệ”, đổi “Số đời” hoặc bấm người khác khi đang xem theo phạm vi, cả thẻ cây (thanh công cụ, sơ đồ, bảng hồ sơ) bị thay bằng khung tải rồi dựng lại — ô vừa chọn biến mất ngay dưới con trỏ. Nay `useTreeGraph(…, { keepShown: true })` giữ sơ đồ cũ (mờ, không bấm được, `aria-busy`) kèm nhãn “Đang cập nhật sơ đồ…” tới khi BE trả lời; phạm vi tải lỗi có nút “Xem toàn bộ cây”. Hai test mới trong `backend-workspace.spec.ts` (đã thấy đỏ khi tắt `keepShown`). Chính lúc thẻ dựng lại này từng làm test thanh công cụ đo trúng các ô rộng 0 px khi máy bận (đỏ một lần, chạy lại 6/6 xanh).

**Ghi nhận cho nhóm BE (không sửa BE):**

- `requireTreeSlot`/`requireMemberSlot` (`SubscriptionServiceImpl`) gọi `access.owner(clanId, true)` trước khi đếm hạn mức → từ `a87a395` chỉ chủ dòng họ tạo được cây/hồ sơ, quản trị viên khác nhận 403. FE vốn chỉ hiện “Thêm thành viên” cho chủ dòng họ nên không phải đổi; nếu nhóm muốn Manager thêm được hồ sơ thì sửa ở BE.
- Mô tả gói trong `docker/seed.sql` có chữ “backend” và hiện nguyên văn trên trang (“Gói thử nghiệm backend; không dùng làm giá bán thực tế.”). FE không sửa nội dung BE trả; đề nghị đổi câu seed.
- VNPay chỉ chạy khi BE có cấu hình `APP_SUBSCRIPTION_VNPAY_*` (ReturnUrl HTTPS về `/subscription` của FE, IPN công khai HTTPS). Chưa thử end-to-end với VNPay thật.

**Chưa kiểm được trên máy Duy:** trang Gói dịch vụ với reader/outsider — ô trình duyệt của Claude không được tự nhập mật khẩu seed; đã có test phát lại cho thành viên (chỉ xem, không gọi `usage`, không ghi). Duy thử một lần: đăng nhập reader → Gói dịch vụ. Ảnh đại diện vẫn chờ thử bằng Chrome/Edge thật (chặng 8). Đi lại 23 màn với owner trên BE `a87a395`: không có thông báo lỗi, không tràn ngang, không lỗi đọc dữ liệu trong bộ nhớ đệm; trang công khai (trang chủ, đăng ký, quên mật khẩu, điều khoản, trang dòng họ chưa mở cho khách) và chuyển hướng đăng nhập bình thường.

Kiểm tra chặng 9: typecheck, `eslint .`, `prettier --check .` pass; unit **940/940** (102 tệp); hợp đồng API chặn mạng **53/53** (10 tệp, thêm `backend-subscription.spec.ts` 6 test và 2 test cây). `signIn` của `tests/support/stitch-replay.ts` nhận thêm `start`/`landing` (mặc định như cũ). **Commit + push (22/10 21:35, Duy nhờ)** bằng `CAP\_claude_sync\day-code-len-git.cmd` với `commit-msg-c12.txt` (tác giả dbao3175, không có dòng AI): commit `37015e2` trên `main`, đã push (`origin/main` = `37015e2`); script chạy lại typecheck, lint, format, unit, build BE + bản mẫu trên máy Duy trước khi commit.

## Claude — chặng 10 (23/10/2026, gói `claude-sync-c14`): nâng cấp chuyển động, đợt 1 — cây gia phả

Yêu cầu Duy (23/10 11:52): nâng cấp animation/UI cho “xịn” nhưng hợp lý, không làm mất bố cục; lên kế hoạch trước. Kế hoạch 4 đợt, Duy “oke” (11:59): **1** cây gia phả → **2** khung ứng dụng (chuyển trang, thanh bên, hộp thoại mở/đóng, khung tải, gom ~40 hiệu ứng rời rạc) → **3** trang chủ (một chuỗi mở đầu) → **4** phản hồi khi lưu + chi tiết nhỏ (dấu tích “Đã lưu”, thanh mức dùng, viền vàng khi dùng bàn phím, số thẳng cột). Xong đợt nào gửi Duy xem rồi mới sang đợt sau. Nguyên tắc: giữ bố cục, màu, font, logo; chuyển động trả lời thao tác, 0,15–0,6 giây; tắt hết khi máy bật “giảm chuyển động”; cây lớn tự giảm. Không làm: chế độ tối, thư viện animation nặng, đếm số chạy, hiệu ứng lặp liên tục.

**Đợt 1 (xong, chờ Duy duyệt):**

- **Truy dòng huyết thống** (`bloodline.ts`): `bloodlineToFounder` đi lên cha mẹ có số “Đời” (huyết thống trước nuôi dưỡng, người theo dòng trước người kết hôn vào, cha trước mẹ khi ngang nhau; người kết hôn vào đi qua vợ/chồng trước; chỉ theo người có số đời nên không đi vào họ hàng bên thông gia; cây thu hẹp thì dừng ở tổ tiên cao nhất đang vẽ). `bloodlineInk` dựng đường mực vàng chạy đúng trên các đường nối đã vẽ, ngắt khi một bước không có trên hình. `generations.ts` thêm `joined` (người có số đời nhờ hôn phối hoặc chung con). `family-layout.ts` thêm `busY`, `stems`, `drop.x`/`drop.top` (không đổi cách xếp). Thẻ tổ tiên trên đường có viền vàng sáng lần lượt khi mực tới; chú giải “Dòng trực hệ”; bảng hồ sơ ghi “Nét vàng là dòng trực hệ tới …”; “Cách đọc sơ đồ” thêm một câu.
- **Cây mọc từng đời** khi mở toàn bộ cây lần đầu trong phiên (≤ 150 người): thẻ hiện theo đời (cách nhau 120 ms), đường nối vẽ xuống như nét mực; lớp `is-growing` bỏ khi animation chạy xong (tối đa vài giây).
- **Sắp xếp lại mượt** khi đổi phạm vi, số đời hoặc người (`Rearrange` trong `ApiTreePage.tsx` + `tree-motion.ts`): đọc vị trí thẻ ngay trước khi đổi hình (`getSnapshotBeforeUpdate`), căn giữa người đang chọn, thẻ còn lại trượt từ chỗ cũ, người mới hiện dần, đường nối hiện lại sau khi thẻ tới (≤ 220 thẻ; nhiều hơn thì đổi ngay).
- **Phóng to/thu nhỏ** giữ nguyên điểm giữa khung nhìn và co giãn mượt; “Vừa màn hình” co giãn mượt; chọn người thì cuộn mượt tới người đó; mở trang hoặc đổi hình thì căn giữa tức thì.
- **Bảng hồ sơ** bên phải hiện lại mềm khi chọn người khác.
- **Giảm chuyển động:** không có chuyển động nào, nhưng đường vàng và viền vẫn hiện.

Test: `bloodline.test.ts` (10), `tests/e2e/backend-tree-motion.spec.ts` (6; chạy 8 lần liên tiếp × 3 luồng đều xanh — kiểm bằng cách ghi lại `Element.animate` và làm chậm animation qua Chrome DevTools, không đua thời gian); `backend-workspace.spec.ts` chạy ở chế độ giảm chuyển động (đo hình học khi đã đứng yên). CI thêm `backend-tree-motion.spec.ts`.

Kiểm tra chặng 10: typecheck, `eslint .`, `prettier --check .` pass; unit **950/950** (103 tệp); hợp đồng API chặn mạng **59/59** (11 tệp); build BE + bản mẫu pass. Video minh họa (dữ liệu phát lại Họ Lê Đình) gửi Duy trong chat: `vietlineage-cay-gia-pha-dot1.mp4`. Chưa commit — chờ Duy duyệt; đợt 2–4 chưa làm.

## Claude — chặng 11 (23/10/2026, gói `claude-sync-c15`): nâng cấp chuyển động, đợt 2 — khung ứng dụng

Duy “tiếp tục công việc” (13:18) sau đợt 1 → làm đợt 2.

- **Thanh bên:** ô đang chọn trượt từ mục cũ sang mục mới (`glideNavigation` trong `StitchShell.tsx`, phần tử `.nav-glide` do React vẽ sẵn trong `<nav>`); trong lúc trượt mục mới chưa tô nền (`nav[data-gliding]`), chữ đổi sang trắng khi ô tới nơi; xong thì mục đó giữ đúng kiểu Stitch cũ (nền xanh rừng, viền vàng trái) nên các test bảng màu vẫn đúng. Chỉ thanh bên desktop; menu điện thoại giữ như cũ.
- **Hộp thoại:** mọi `<dialog>` (trừ menu điện thoại và ngăn kéo quản trị bản mẫu) hiện bằng một transition chung — mờ + nhích lên 8 px + co 0,98 → đúng chỗ, nền tối phía sau mờ dần (`@starting-style`, `transition-behavior: allow-discrete` cho `display`/`overlay`, `global.css`). Các keyframe vào riêng của từng màn (subscription, fr-dialog, requests, heritage, admin) bị tắt để không chồng hiệu ứng. Hộp thoại luôn gắn trên trang (ConfirmDialog, chọn dòng họ, Hỗ trợ, “Rời trang khi chưa lưu?”, xem ảnh sự kiện) tự mờ ra khi đóng. Hộp thoại trang gỡ khi đóng dùng `useDialogExit` (`src/shared/lib/dialog-exit.ts`): đánh dấu `data-closing` + `inert`, mờ ra 180 ms rồi mới gọi `onClose`; các câu hỏi “bỏ thay đổi?” vẫn hỏi trước khi mờ. Đã áp dụng: mua gói (Checkout), các hộp thoại hồ sơ gia phả mở rộng (`RecordsDialogs.tsx`, 6), đóng góp (`DonationDialogs.tsx`, 4), phản ánh/đề xuất (`ReportDialogs.tsx`, 2), địa điểm sự kiện (ngăn bên phải trượt ra, lớp `.is-sheet`), tham gia dòng họ. Đóng sau khi lưu thành công vẫn đóng ngay như trước.
- **Khung tải → nội dung:** `useRevealSuccessor` (`src/shared/lib/motion.ts`) gắn vào `WorkspaceSkeleton` và `PageSkeleton`: khi khung tải bị gỡ, phần tử mới thay vào cùng chỗ mờ dần 240 ms (chỉ phần tử mới, không động tới phần đã có); áp dụng cho cả 96 chỗ dùng khung tải mà không sửa từng trang.
- **Gom hiệu ứng:** bộ chung trong `global.css`: `vl-fade`, `vl-rise` (mờ + nhích 6 px, dùng thuộc tính `translate` nên không đè `transform` của phần tử), `vl-drop` (danh sách mở ngay dưới nút), `vl-sheet` (ngăn bên phải), cùng `spin`. Toàn bộ CSS của các màn nối BE (`backend-*`) và cây gia phả đã chuyển sang bộ này (bỏ 24 keyframe riêng như `api-account-rise`, `api-admin-rise`, `api-rise`, `bc-enter`, `bke-reveal`, `bg-arrive`, `native-reveal`, trong đó 3 vòng xoay trùng `spin`; `dialog-content-enter` cũng bỏ). Thời lượng dùng token `--motion-*`. CSS bản mẫu cũ (chỉ cho kiểm thử) giữ nguyên.
- `motionAllowed` chuyển vào `src/shared/lib/motion.ts` (cây gia phả dùng lại).

Test: `tests/e2e/backend-shell-motion.spec.ts` (5: thanh bên trượt và trở lại kiểu Stitch, hộp thoại mua gói mờ vào/mờ ra trước khi gỡ, ConfirmDialog mờ ra khi đóng, nội dung thay khung tải mờ dần, giảm chuyển động thì không có gì chuyển động; chạy 5 lần × 3 luồng đều xanh); `motion.test.ts` thêm 3 unit cho `motionAllowed`; `desktop-motion-shell.spec.ts` (bản mẫu) cập nhật: hộp thoại dùng transition 0,18 s thay keyframe. CI thêm `backend-shell-motion.spec.ts`.

**Sửa thêm — gói `claude-sync-c16` (phát hiện khi quay video đợt 2):** hộp thoại xác nhận nằm bên trong một khối có CSS dạng “con cháu” bị khối đó tô lại. “Vô hiệu hóa tài khoản?” (Hồ sơ cá nhân) có tiêu đề 15 px đỏ nâu và **nút đỏ chữ đỏ, không đọc được nhãn** do `.api-account-danger h2/p/.button`; “Gỡ liên kết hồ sơ?” (Ban liên lạc & phân quyền) bị `.api-editor-block p` thu chữ còn 12 px; “Lưu trữ hồ sơ?” (chi tiết thành viên, tab Hồ sơ) bị `.member-section h2` và `.api-owner-tools p`. Sửa: quy tắc của khối tài khoản chỉ áp cho con trực tiếp (`>`, `api-account.css`); hai hộp còn lại đặt cạnh khối thay vì nằm trong (`ApiPermissionsPage.tsx`, `ApiMemberDetailPage.tsx`), giao diện các khối không đổi. Test mới trong `api-stitch-screens.spec.ts` mở cả ba hộp, kiểm tiêu đề 23 px xanh rừng, chữ 14 px, nút xác nhận chữ trắng, “Để sau” chữ xanh (bỏ bản sửa thì test đỏ: tiêu đề 15 px). Sau gói c16: typecheck, lint, prettier, unit 953/953, hợp đồng API **65/65**, build BE + bản mẫu pass.

Kiểm tra chặng 11: typecheck, `eslint .`, `prettier --check .` pass; unit **953/953** (103 tệp); hợp đồng API chặn mạng **64/64** (12 tệp); hồi quy giao diện bản mẫu **308 pass + 1 test cập nhật** (`desktop-motion-shell` nay kiểm transition 0,18 s của hộp thoại thay keyframe cũ; chạy lại cùng các test bảng màu: 12/12), 74 bỏ qua (cần cờ API/live); build BE + bản mẫu pass. Chưa commit — chờ Duy duyệt; còn đợt 3 (trang chủ) và đợt 4 (phản hồi khi lưu + chi tiết nhỏ).

## Claude — chặng 12 (23/10/2026 chiều, gói `claude-sync-c17`): nâng cấp chuyển động, đợt 3 — trang chủ và đợt 4 — chi tiết hoàn thiện

Duy “tiếp tục công việc, làm hết luôn đợt 4, làm hết kế hoạch” (16:51) → làm đợt 3 rồi đợt 4; sau đó lấy BE mới nhất về.

**Đợt 3 — trang chủ** (`src/features/public/home-motion.ts`, `HomePage.tsx`, `home.css`):

- Khi trang mở ngay ở phần đầu (không có `#đoạn` trên địa chỉ, phần đầu nằm trong màn hình), một lượt mở đầu chạy một lần, không lặp: huy hiệu → tiêu đề hiện **theo từng dòng** (mỗi chữ là một ô `inline-block` `.home-word`, nhóm theo dòng đo được lúc chạy, nên đúng ở mọi chiều rộng), gạch chân vàng của cụm “câu chuyện đáng được lưu truyền” hiện khi chữ đã đứng yên (cụm này nay có lớp `.home-hero-mark`; mỗi chữ trong cụm tự mang gạch chân `inherit`) → mô tả → nút chỉ **mờ dần tại chỗ, không di chuyển** (bấm giữa chừng vẫn trúng). Ảnh đền nhích lên, viền cung vàng phía sau trượt vào chỗ, thẻ cây nhỏ bật ra rồi **cây tự vẽ nét**: Ông, Bà → nét nối vàng → thân dọc → thanh ngang tỏa hai bên → từng con thả xuống. Thẻ “Ký ức được nối tiếp” trượt vào. Dòng thời gian “Đời thứ 1 → Hôm nay” hiện từng mốc, nét nối chạy từ trái sang. Toàn bộ ~1,9 s; chỉ `translate`/`scale`/`opacity` (+ màu gạch chân), `fill: backwards`, không để lại style.
- Màn hình laptop thấp (dòng thời gian nằm dưới mép) thì dòng thời gian tự vẽ khi cuộn tới; sơ đồ gia đình ở “Chương 1” cũng tự vẽ khi cuộn tới. Dùng cơ chế hiện khi cuộn có sẵn: `observeScrollReveals(root, { onReveal })` (`src/shared/lib/scroll-reveal.ts`) nay nhận thêm chuyển động bên trong khối, hủy cùng khối khi focus vào, khi ẩn tab, khi bật giảm chuyển động; `markRevealed(element)` để khối đã được lượt mở đầu hiện thì không hiện lần hai.
- Focus bàn phím vào phần chữ giữa chừng → phần chữ dừng ngay ở trạng thái cuối. Giảm chuyển động hoặc mở bằng liên kết tới một mục → không chạy gì. Đã đo: khung tiêu đề, đoạn mô tả giữ nguyên vị trí và kích thước ở 390–1920 px (chỉ khác lệch dưới 1 px khi khử răng cưa).

**Đợt 4 — chi tiết hoàn thiện:**

- **Dấu tích khi lưu:** `SavedMark` (`src/shared/ui/SavedMark.tsx`, CSS `.saved-mark*` + `vl-mark-ring`/`vl-mark-tick` trong `global.css`): vòng nhạt hiện ra rồi dấu tích tự vẽ một lần cạnh lời báo; tĩnh khi giảm chuyển động; `aria-hidden` (chữ mang nghĩa). Dùng ở: Hồ sơ cá nhân (lưu tên/ảnh), Cài đặt tộc hệ (“Đã lưu” + thanh lưu), Cài đặt thông báo, Chi tiết sự kiện (“Đã lưu sự kiện”), Địa điểm sự kiện, Đóng góp, Yêu cầu & phản ánh, Hồ sơ gia phả mở rộng, Chi tiết thành viên (thêm/cập nhật; đề xuất chờ duyệt vẫn dùng khiên), Trang dòng họ, Quản trị/Ban liên lạc/Phê duyệt. Lời báo đổi nội dung thì vẽ lại (`key` theo nội dung).
- **Thanh mức dùng chạy tới giá trị:** `.subscription-meter > i`, `.donation-progress > i` chạy `vl-fill` (scale ngang từ 0, gốc bên trái, 0,9 s) khi hiện; không đổi bố cục.
- **Chữ số thẳng cột:** font đi kèm Be Vietnam Pro **không có** chữ số đều (`tnum`), nên 21 chỗ `font-variant-numeric: tabular-nums` cũ không có tác dụng. Thêm bộ font nhỏ “VietLineage Figures” (chỉ 0–9 của Be Vietnam Pro, mỗi số cùng bề rộng; `public/assets/vl-figures-{400,500,600,700}.ttf`, ~2,8 KB/tệp, OFL như bản gốc; tạo lại bằng `python3 scripts/build-figures-font.py`) và token `--font-figures`. Các chỗ cần số thẳng cột dùng token này (bảng, bộ đếm, số tiền, mức dùng, giá gói, thống kê thành viên/phản ánh/quản trị/đóng góp); chữ khác vẫn Be Vietnam Pro; `body` không đổi.
- **Vòng focus vàng thống nhất:** mọi vòng focus dùng `--focus-ring` (#885b25, tương phản đủ trên nền kem); bỏ các màu vàng nhạt khó thấy (`--gold-border`, #b78a41, #9a6a2f…) ở cây gia phả, hồ sơ gia phả, cài đặt, biểu mẫu sự kiện, thành viên… Trang chủ giữ màu riêng như cũ.

Test mới: `tests/e2e/desktop-home-opening.spec.ts` (bản mẫu, 4: lượt mở đầu đúng thứ tự và không để lại gì; bấm nút giữa chừng không lệch và đi đúng trang; giảm chuyển động/liên kết tới mục thì đứng yên; laptop: dòng thời gian và sơ đồ chương 1 vẽ một lần khi cuộn tới), `tests/e2e/backend-polish.spec.ts` (API, 4: dấu tích tự vẽ rồi đứng yên; thanh mức dùng chạy tới giá trị và chữ số đều bề rộng; vòng focus cùng màu ở liên kết, ô nhập, nút, cây gia phả; giảm chuyển động thì không chạy), `home-motion.test.ts` (3 unit), `scroll-reveal.test.ts` +4 unit (chuyển động bên trong khối, hủy cùng khối, lỗi không làm hỏng khối, `markRevealed`). CI thêm `backend-polish.spec.ts`.

Kiểm tra chặng 12: typecheck, `eslint .`, `prettier --check .` pass; unit **960/960** (104 tệp); hợp đồng API chặn mạng **69/69** (13 tệp); hồi quy giao diện bản mẫu **313 pass**, 79 bỏ qua (cần cờ API/live), 0 lỗi; build BE + bản mẫu pass; `desktop-home-opening` 12/12 và `backend-polish` 12/12 khi chạy lặp 3 lần. Chưa commit — chờ Duy duyệt.

## Claude — chặng 13 (23/10/2026 tối, gói `claude-sync-c18`): BE `a0d90c4` và chia sẻ trang dòng họ

Duy: “…xong rồi clone be mới nhất về để làm tiếp đi hình như nhóm be mới push code lên” (16:51).

**BE.** Checkout BE trên máy Duy chạy `cap-nhat-be.cmd`: fast-forward `a87a395` → **`a0d90c4`** (PR #14, commit `902f79a` “configure sharing policy and request limits”), dựng lại Docker xong. Không đổi API/schema (vẫn 22 API website). Điểm mới: `ConfiguredWebsiteSharingPolicy` bật bằng `WEBSITE_SHARING_ENABLED=true` + `WEBSITE_SHARING_LIMITER_KEY` (Base64 ≥32 byte, khác JWT/OTP); PUBLIC cần thêm `WEBSITE_SHARING_PUBLIC_ENABLED=true`, nếu không chỉ PROTECTED (bằng mã) chạy. Giới hạn khách: 30 lượt/phút mỗi nhóm IP, 500 toàn hệ thống → 429 `WEBSITE_ACCESS_LIMIT`. Tài liệu BE: `docs/clan-website-sharing-configuration.md`. **Docker máy Duy vẫn tắt chia sẻ** (mặc định; `compose.yaml` không truyền biến) — muốn demo cần cấu hình bổ sung, chưa làm vì đổi môi trường của Duy, phải hỏi trước.

Đã đối chiếu source + chạy thật (BE `a0d90c4` H2 riêng trong VM của Claude, sharing bật, tài khoản giả): khách không mã → 404 (giống trang không tồn tại, cố ý); đổi người xem chỉ khi trang đang gỡ, BE ẩn các bài đã đăng và tăng epoch; **gỡ xuất bản làm mọi mã/lượt xem cũ hết hiệu lực** (đã thử thật: mã cấp trước khi gỡ bị từ chối sau khi xuất bản lại); thu hồi mã chặn luôn người đang xem bằng mã đó; mã mặc định 7 ngày, tối đa 30 ngày, 1–1000 lượt; mỗi lần đổi mã lấy một lượt xem tối đa 15 phút, gửi qua header `X-Website-Access-Token`. H2 tắt Flyway thiếu 129 dòng `website_access_budgets` (seed V7) → khách luôn 503; khi chạy H2 riêng phải nạp thêm (script của Claude dùng `spring.sql.init`).

**FE (chỉ khi BE bật chia sẻ; tắt thì như cũ, ghi rõ “Chưa bật”):**

- `src/features/backend-website/pages/WebsiteSharing.tsx` (mới): `AudienceSection` (mục 3 “Ai được xem trang”: Nội bộ / Công khai / Bằng mã truy cập; hai lựa chọn ngoài dòng họ chỉ mở khi `useSharingOpen` thấy BE bật — một lượt đọc địa chỉ khách, 503 = tắt), hộp “Đổi người xem trang?” nêu hệ quả (bài đã đăng chuyển ẩn, mã cũ hết hiệu lực, trang gỡ rồi xuất bản lại) + ô xác nhận khi trang đang hiển thị; đổi = gỡ → PATCH → xuất bản lại (lỗi thì xuất bản lại như cũ; 503 khi PUBLIC chưa bật → “Hệ thống chưa cho phép trang công khai”). `GuestAddress` (địa chỉ cho khách, chỉ cho sao chép khi dùng được). `AccessCodes`: tạo mã (hiệu lực 1/3/7/14/30 ngày — 7 ngày để BE tự đặt, 30 ngày lùi 10 phút; 1–1000 lượt), mã chỉ hiện một lần + “Sao chép mã”/“Sao chép lời mời”, danh sách mã (Đang dùng / Hết hạn / Hết lượt / Hết hiệu lực / Đã thu hồi, số lượt, hạn), thu hồi có xác nhận. `CopyButton` thay `CopyLink` cũ.
- `code-reset.ts` (mới): danh sách mã của BE **không cho biết** mã đã hết hiệu lực vì gỡ trang/đổi người xem (vẫn `isActive`). Sau mỗi lần gỡ/đổi trên trang PROTECTED, FE ghi nhớ thời điểm cấp của mã mới nhất lúc đó (chỉ thời điểm, không lưu mã; localStorage, lỗi thì nhớ trong phiên) để đánh dấu “Hết hiệu lực”. Gỡ ở trình duyệt khác thì danh sách chỉ hiện theo BE — có câu giải thích quy tắc ngay dưới ô tạo mã. Nên đề nghị BE trả trạng thái này.
- `ApiWebsiteEditorPage.tsx`: thẻ trạng thái theo người xem (“Đang hiển thị · khách cần mã”, “Đang hiển thị công khai”, ô “Ai được xem”), lời xác nhận xuất bản/gỡ/lưu lại theo người xem (`publishAcknowledgement`), nút “Xuất bản trang” khi không phải nội bộ, mục 4 thêm khu mã truy cập (remount theo `version` để mã chỉ-hiện-một-lần không sống quá một trạng thái trang).
- `WebsitePosts.tsx`: hộp đăng bài “Đăng bài lên trang dòng họ” + lời đồng ý theo người xem; `ApiWebsitePage.tsx` bỏ câu “chỉ thành viên đọc được”.
- `ApiGuestWebsitePage.tsx`: 404 → “Mở trang dòng họ” + ô nhập mã (dán cả lời mời cũng được: `codeFrom` lấy mã kể cả khi ô một dòng nuốt xuống dòng; dán thì chỉ giữ mã), sai/hết hạn/thu hồi, thử nhiều quá (429), chia sẻ tắt (503) đều nói rõ. Lượt xem chỉ giữ trong bộ nhớ của tab (không localStorage/sessionStorage/địa chỉ), có dòng “Bạn đang xem bằng mã truy cập, đến HH:MM”; hết giờ hoặc bị thu hồi → “Cần nhập lại mã truy cập”.
- `shared/api/client.ts`: câu cho `WEBSITE_SHARING_UNAVAILABLE` (không còn “đang hoàn thiện”), thêm `WEBSITE_ACCESS_LIMIT`. Bộ phát lại `stitch-replay.ts`: đọc `/public/…` phải **không** mang đăng nhập; mặc định trả 503 (BE lúc ghi bản phát lại có sharing tắt).

Test mới: `tests/e2e/backend-website-sharing.spec.ts` (hợp đồng, 5: đổi sang mã có cảnh báo + đúng thứ tự gỡ/PATCH/xuất bản + bài chờ đăng lại; tạo/sao chép lời mời/đếm lượt/thu hồi; gỡ trang làm mã cũ “Hết hiệu lực”, mã mới dùng được; PUBLIC bị hệ thống từ chối thì trang giữ nguyên; sharing tắt thì khóa và nói rõ), `backend-guest.spec.ts` +1 (khách nhập mã: sai, quá nhiều lần, dán lời mời, đọc, không lưu lượt xem, hết 15 phút thì hỏi lại), `src/features/backend-website/sharing.test.ts` (6 unit: lấy mã từ lời mời, trạng thái mã, cách đoán BE bật chia sẻ, ghi nhớ mã hết hiệu lực), `tests/e2e/backend-website-sharing-live.spec.ts` (BE thật, cờ `PLAYWRIGHT_SHARING_LIVE`). CI thêm `backend-website-sharing.spec.ts`.

Kiểm tra chặng 13: typecheck, `eslint .`, `prettier --check .` pass; unit **966/966**; hợp đồng API chặn mạng **75/75** (14 tệp); live chia sẻ trên BE `a0d90c4` H2 riêng (sharing + public bật) **1/1**; hồi quy giao diện bản mẫu **313 pass**, 86 bỏ qua (cần cờ API/live), 0 lỗi; build BE + bản mẫu pass; ảnh 1440/1024/390 không tràn ngang. Đã commit + push cùng chặng 10–12: `6e480a1` trên `main` (23/10 19:25).

**Sửa sau push — gói `claude-sync-c19` (phát hiện khi quay video demo):** mỗi lần khách dùng mã, BE tăng `version` của mã; danh sách mã trên màn hình chủ trang còn số cũ nên “Thu hồi” bị 409 (“Dữ liệu vừa thay đổi”), phải tải lại trang. Sửa: `revoke-code.ts` — gặp 409 thì đọc lại mã trong danh sách, còn hoạt động thì thu hồi bằng `version` mới, đã thu hồi thì để nguyên; danh sách luôn đọc lại sau khi thu hồi và tự đọc lại mỗi 30 giây (`refetchInterval`). Test: `sharing.test.ts` +4 unit (10), `backend-website-sharing.spec.ts` +1 (6; bộ phát lại nay từ chối `version` cũ như BE), bản live thu hồi ngay trên danh sách cũ sau khi khách dùng mã. Sau sửa: unit **970/970** (105 tệp), hợp đồng API chặn mạng **76/76** (14 tệp), live chia sẻ 1/1, lint, prettier, build BE + bản mẫu pass. Chưa push — chờ Duy cho phép.

## Claude — chặng 14 (23/10/2026 tối, gói `claude-sync-c20`): nâng cấp giao diện, đợt 5 — chuyển trang liền mạch

Duy (21:58): “nâng cấp animation hay ui … cho nó xịn tí … đừng làm mất bố cục hiện tại, trước mắt lên kế hoạch”. Claude đề xuất đợt 5–9 (đợt 9 tùy chọn, chưa chọn); Duy “oke” (22:03). Thứ tự: đợt 5 → 6 → 7 → 8, mỗi đợt có test + video, **Duy xem xong mới làm đợt sau**, push chỉ khi Duy cho phép. Kế hoạch còn lại: đợt 6 — cây gia phả tương tác (trỏ vào một người thì cha mẹ/vợ chồng/con sáng viền vàng, người khác mờ; đường “Tìm kiếm quan hệ” vẽ dần như mực kèm xưng hô từng bước; bay tới người được tìm + vòng vàng một lần); đợt 7 — vi tương tác (viên trượt dưới tab/bộ lọc, nút nhún bằng `linear()`, dấu tích hộp kiểm tự vẽ, công tắc có quán tính, ánh vàng theo con trỏ trên thẻ — chỉ desktop); đợt 8 — danh sách sống (dòng mới trượt vào + viền vàng một lần, dòng bị xóa thu chiều cao, FLIP khi lọc thành viên, accordion `interpolate-size` — chỉ Chrome/Edge). Không làm: đổi bố cục/màu/font/logo, dark mode, GSAP/Framer Motion/Lottie/3D, lặp/nhấp nháy, số đếm chạy, nghiêng 3D, con trỏ riêng, âm thanh.

**Đợt 5 dùng `<ViewTransition>` của React 19.3 trên View Transitions API của trình duyệt (không thêm thư viện; Chrome/Edge 111+, Safari 18+, Firefox 144+):**

- `src/shared/lib/shared-transition.tsx` (mới): `sharedName` (`vl-portrait-<id>`, `vl-person-<id>`, `vl-event-<id>`, `vl-post-<slug>`); `Shared` gắn tên cho một phần tử để nó bay tới phần tử cùng tên ở trang sau (lớp `.vt-morph`, 420 ms); `ScreenTransition` — mỗi trang trong khung ứng dụng là một view transition, trang cũ mờ đi 140 ms dưới trang mới (`.vt-page-out`/`.vt-page-in`). **Giảm chuyển động → không tạo view transition nào** (quyết định một lần khi phần tử xuất hiện, nên đổi cài đặt giữa chừng không làm trang mount lại; CSS vẫn tắt mọi animation `::view-transition-*` làm dự phòng). Trình duyệt không hỗ trợ → đổi trang như cũ.
- `StitchShell.tsx`: `<ScreenTransition key="đường dẫn|dòng họ">` bọc `Suspense` + `Outlet` (giữ hành vi cũ: mỗi đường dẫn một `Suspense`, chưa có mã trang thì hiện khung chờ); cuộn về đầu chuyển sang `useLayoutEffect` (trước khi trình duyệt chụp trang mới); liên kết thanh bên tải trước mã trang khi có ý định bấm.
- `src/app/routes/api-routes.tsx`: mỗi trang có `.load`; trang đã có mã thì render ngay (không suspend), nên đổi trang là một lần cập nhật và trình duyệt chuyển được. `screen-preload.ts` (mới) tìm trang theo đường dẫn (`matchPath`, đường tĩnh trước tham số). `intent.ts` (mới): `intentProps(warm)` — tải trước khi con trỏ di chuyển vào liên kết rồi **dừng trên đó 80 ms** (`INTENT_DELAY`), khi focus dừng trên đó 80 ms, hoặc ngay khi nhấn; quét chuột ngang qua danh sách hay con trỏ đứng yên đúng chỗ trang mới hiện ra không tải gì; mỗi liên kết tối đa một lần/10 giây.
- Dữ liệu trang đích tải trước cùng lúc, dùng chung query với trang đích: `backend-members/member-query.ts` (mới: `memberProfileQuery`, `useMemberIntent`; trang chi tiết + trang sửa thành viên dùng chung), `useEventIntent` + `eventDetailQuery` (`backend-events/pages/queries.ts`), `useSitePostIntent` (bài + nội dung trang dòng họ). Trang mở ra đã có dữ liệu nên ảnh/tên có chỗ để bay tới; chưa kịp tải thì trang vẫn mở bình thường với khung chờ.
- Gắn tên ở: danh sách thành viên (bảng và lưới: ảnh, tên) ↔ hồ sơ (ảnh, tên ở đầu; người thân — mỗi người chỉ gắn ở lần xuất hiện đầu để không trùng tên); cây gia phả (khung bên của người đang chọn → “Xem hồ sơ chi tiết”; ô trên cây không gắn để tránh trùng); bảng điều khiển (dòng dõi: ảnh + tên; sự kiện sắp tới: tiêu đề; bài viết của dòng họ — thành viên: tiêu đề); sự kiện (thẻ → trang sự kiện; lịch tháng chỉ tải trước); trang dòng họ (thẻ bài → bài; trang và bài đổi như hai màn hình — `ScreenTransition` lồng trong `ApiWebsitePage`, trang mờ dưới bài). Đổi danh sách ↔ lưới thành viên: mỗi người tự bay tới ô mới (cùng tên ở hai kiểu hiển thị). Chữ bay nằm trong `span.vt-text` (inline-block) để không bóng chữ.
- Đổi dòng họ (`clan-context.tsx`): từ dòng họ này sang dòng họ khác chạy trong `startTransition` → trang cũ mờ đi; **dòng họ đầu tiên mở ngay như cũ** (chạy trong transition sẽ đua với ô chọn dòng họ lúc đăng nhập — lỗi đã gặp ở lượt test đầu, đã sửa).
- CSS `global.css` + token `--motion-morph: 420ms`: thứ tự lớp trang cũ 1 → trang mới 2 → phần tử bay 3 (ảnh không bị trang mới che, trang cũ không đè lên); không đổi bố cục, màu, font.

Test mới: `tests/e2e/backend-view-transitions.spec.ts` (hợp đồng, 8: ảnh + tên từ danh sách sang hồ sơ rồi về, có tải trước khi trỏ; tiêu đề sự kiện từ bảng điều khiển; tiêu đề bài từ trang dòng họ; bài trên bảng điều khiển của thành viên (tải trước cả trang dòng họ); đổi dòng họ mờ chuyển, dòng họ đầu mở ngay; mọi lần đổi trang ở thanh bên là transition và bật giảm chuyển động giữa chừng thì không còn chuyển động; giảm chuyển động từ đầu thì không tạo transition nào; trình duyệt không có View Transitions vẫn đổi trang đúng), `src/shared/lib/screen-preload.test.ts` (5 unit: tìm trang theo đường dẫn, bỏ qua đường ngoài khung và lỗi tải mã, dừng 80 ms/nhấn mới tải và chỉ một lần/10 giây, quét qua không tải, không dùng pointerenter). CI thêm `backend-view-transitions.spec.ts`. Sửa test cũ chập chờn (có từ đợt 2, bản c19 cũng lỗi ~1/8 lần): `desktop-events-heritage-upgrade.spec.ts` “heritage viewer…” chờ hiệu ứng đóng hộp xem ảnh (`display`/`overlay` 180 ms) kết thúc rồi mới bật giảm chuyển động — chạy lặp 10/10.

Kiểm tra chặng 14: typecheck, `eslint .`, `prettier --check .` pass; unit **975/975** (106 tệp); hợp đồng API chặn mạng **84/84** (15 tệp; `backend-view-transitions` cũng qua khi vite khởi động lạnh với `--force`); hồi quy giao diện bản mẫu **313 pass**, 95 bỏ qua (cần cờ API/live), 0 lỗi; build BE + bản mẫu pass. Duy cho push (24/10 00:30): commit `3ab9485` trên `main` gồm gói c19 + c20. Duy xem video đợt 5 rồi mới làm đợt 6.

Video demo (bản phát lại dữ liệu “Dòng họ Lê Đình”, có đoạn quay chậm ×4): đã gửi Duy trong chat, chưa đưa vào repo.

## Claude — chặng 15 (24/10/2026, gói `claude-sync-c21`): nâng cấp giao diện, đợt 6 — cây gia phả tương tác

Duy “push” (24/10 00:27) → `3ab9485` (gói c19 + c20, xem chặng 14); “tiếp tục công việc” (10:55) → đợt 6 theo kế hoạch đã duyệt.

**Trỏ vào một người** (`kin.ts` mới, `ApiFamilyCanvas.tsx`, `api-tree.css`):

- Con trỏ dừng trên thẻ ~70 ms (hoặc focus bàn phím/Tab tới thẻ) → cha mẹ, vợ/chồng (cả người cùng có con mà chưa ghi kết hôn) và con sáng viền vàng; nét mực vàng chạy từ người đó tới từng người, đúng trên các đường đã vẽ (lên drop → đường anh em → thân cha mẹ; xuống thân → đường anh em → drop của con; ngang qua đường hôn phối). Người và đường còn lại mờ (thẻ 0,38, đường 0,22). Rời khỏi thẻ thì trở lại bình thường. Quét chuột nhanh qua hàng thẻ không sáng gì; chạm (touch) và kéo cây không kích hoạt.
- Thẻ tham chiếu (viền đứt) của người đó hoặc người thân cũng sáng; nét lên cha mẹ xuất phát từ thẻ tham chiếu khi người đó đứng trong gia đình cha mẹ bằng thẻ tham chiếu (ví dụ con dâu có cha mẹ riêng trên cây).
- `kinOf(layout, id)` trả về tập người thân + từng đường mực; nhóm mực có `key` theo người nên đổi người là mực chạy lại từ người mới. Trạng thái gắn với hình đang vẽ, đổi hình là hết.
- Dòng trực hệ: `transition-delay` nay theo từng thuộc tính (chỉ màu/viền/bóng chờ theo thứ tự mực; mờ đi/sáng lại khi trỏ không chờ).
- Giảm chuyển động: vẫn sáng/mờ như trên nhưng tức thì, không vẽ mực chạy.
- Gợi ý dưới cây và “Cách đọc sơ đồ” thêm câu hướng dẫn.

**Tìm là bay tới** (`ApiTreePage.tsx`): chọn tên ở ô “Tìm thành viên trên cây”, bấm tên cha/mẹ/vợ chồng/con trong khung hồ sơ, bấm thẻ tham chiếu, hoặc mở `/tree?focus=` từ màn khác (ví dụ “Xem trên cây gia phả”) → đang thu nhỏ dưới 75 % thì phóng về 100 % giữ người đó ở giữa; khung cây cuộn vào tầm mắt (cửa sổ cuộn ít nhất để khung nằm trọn); cây căn giữa người đó; một vòng vàng sáng lên rồi tỏa ra một lần quanh thẻ (900 ms, sau ~320 ms cho cuộn xong). Bấm thẻ trực tiếp vẫn như cũ (không vòng). Giảm chuyển động: không vẽ vòng.

**Đường dẫn quan hệ** (`ApiRelationshipPage.tsx`, `api-members.css`): đường dẫn vẽ từng bước như nét mực — người thứ nhất → nét vàng chạy sang cùng nhãn bước (“Cha”, “Con trai”…) → người kế tiếp (420 ms mỗi bước; bản chỉ dùng ở trang API, lớp `relationship-path--ink`). Mỗi người ghi “gọi là …”: cách người thứ nhất gọi họ, **lấy từ API kinship của BE** cho từng cặp (người thứ nhất → người đó, cùng chế độ huyết thống/hôn nhân với kết quả; người cuối dùng kết quả chính) — thêm N−2 lượt đọc `/kinship`, cache 60 s, lỗi thì bỏ qua dòng đó. Có câu giải thích ngay trên đường dẫn. `rankRelations` dùng chung cho kết quả chính và từng người. Giảm chuyển động: hiện ngay.

Test: `kin.test.ts` (6 unit), `tests/e2e/backend-tree-explore.spec.ts` (hợp đồng, 8: trỏ vào Lê Đình Hòa → đúng 5 người thân sáng, 5 nét mực chạy, người khác mờ, rời thẻ thì hết; quét nhanh không sáng, dừng thì sáng; focus bàn phím; giảm chuyển động; tìm theo tên từ 50 % → 100 %, vòng vàng quanh đúng thẻ rồi biến mất, người nằm trong cửa sổ; mở `/tree?focus=18` → vòng một lần; đường dẫn 9→7→11→18 với “gọi là cha / em trai / cháu”, BE được hỏi cho người ở giữa, độ trễ từng bước; giảm chuyển động thì hiện ngay). `backend-workspace.spec.ts` + `stitch-api-fixture.ts`: tra quan hệ nay hỏi thêm người cha ở giữa (2 lượt kinship) và kiểm “gọi là”. CI thêm `backend-tree-explore.spec.ts`.

Kiểm tra chặng 15: typecheck, `eslint .`, `prettier --check .` pass; unit **981/981** (107 tệp); hợp đồng API chặn mạng **92/92** (16 tệp); hồi quy giao diện bản mẫu **313 pass**, 103 bỏ qua (cần cờ API/live), 0 lỗi; build BE + bản mẫu pass; `backend-tree-explore` + `backend-tree-motion` + `backend-workspace` chạy lặp 3 lần đều xanh. Sửa thêm một test chập chờn có sẵn: các bài tìm hộp “Xuất bản trang dòng họ?” nay khớp đúng tên (`exact`) — trước đó hộp “Gỡ xuất bản…” đang mờ dần cũng trùng tên (4 tệp `backend-*website*`). Đã push cùng chặng 16 trong `784c4a8`.

Video demo đợt 6 (dữ liệu phát lại Họ Lê Đình) gửi Duy trong chat. Còn lại theo kế hoạch: đợt 7 (vi tương tác) rồi đợt 8 (danh sách sống) — chờ Duy xem video đợt 6.

## Claude — chặng 16 (24/10/2026, gói `claude-sync-c22`): nâng cấp giao diện, đợt 7 — vi tương tác

Duy “tiếp tục công việc” (24/10 12:10) → đợt 7 theo kế hoạch đã duyệt. Lúc đứng yên mọi điều khiển y như trước (bố cục, màu, chữ không đổi); bật giảm chuyển động thì không có chuyển động nào thêm vào.

**Viên trượt dưới tab và bộ lọc** (`src/shared/lib/glide.tsx` mới — `useGlide(chosen)` trả `ref` cho nhóm và `pill` đặt cuối nhóm; CSS cạnh khối `vl-mark` trong `global.css`):

- Chọn lựa chọn khác trong một nhóm → nền (hoặc vạch gạch chân) của lựa chọn đang chọn trượt sang lựa chọn mới theo lò xo nhẹ (360 ms, `linear()` vượt ~4 % rồi dừng), co giãn theo độ rộng chữ; chữ lựa chọn cũ nhạt ngay, chữ lựa chọn mới đổi màu khi nền gần tới (trễ 90 ms).
- Viên chỉ có khi đang bay: nó mượn đúng nền/viền/bo góc/bóng của lựa chọn được chọn (đọc từ một bản sao trống của nút, vì nút thật đang đổi trạng thái); trong lúc bay nhóm mang `data-gliding` nên chính các lựa chọn không vẽ nền; tới nơi lựa chọn lấy lại nền (kể cả hiệu ứng mờ dần sẵn có của nó) rồi viên mới biến mất. `data-gliding` được đặt trong `useInsertionEffect`, trước mọi lần đo layout, để nền cũ không tự mờ thành “bóng ma” sau viên. Cùng kích thước thì chỉ dịch chuyển (chạy trên compositor, mượt cả khi trang đang vẽ nội dung mới). Lò xo đưa mỗi cạnh vượt đích một chút, nhưng gần mép nhóm thì vượt ít lại (tối đa nửa khoảng trống còn lại) nên viên không bao giờ lòi ra ngoài khung nhóm. Nhóm xuất hiện muộn (ví dụ ô ngày sau khi bấm “Nhập lại”) vẫn được theo dõi; `ResizeObserver` giữ vị trí đúng khi chữ/khung đổi cỡ.
- Áp cho (BE): lọc bài viết và kích thước xem trước (trang dòng họ, quản trị), lọc lời mời, năm xem ngày giỗ, 2 nhóm trong Cài đặt tộc hệ, chế độ / phạm vi liên kết / tuyến nội–ngoại ở Tìm kiếm quan hệ, loại lịch trong ô ngày gia phả, lịch tháng–danh sách sự kiện, tab Yêu cầu & phản ánh, kiểu hiển thị thành viên, tab hồ sơ thành viên, tab hồ sơ gia phả mở rộng, tab phê duyệt, bên nội–ngoại ở bảng điều khiển. Các màn bản mẫu tương ứng dùng cùng hook (cùng CSS).
- Không áp cho chip rời có nền riêng (lọc thông báo, số tiền gợi ý đóng góp): viên sẽ bị chip che khi đi qua. Lựa chọn trong nhóm phải là con trực tiếp có `aria-pressed`/`aria-checked`/`aria-selected` và không tô nền khi chưa chọn.

**Nút nhún** (`global.css`, khối `prefers-reduced-motion: no-preference`): `.button` thu còn 0,97 và `.icon-button` 0,9 khi nhấn (90 ms, thuộc tính `scale`, `transform` vẫn `none`); thả ra bật lại bằng lò xo `--ease-bounce` (480 ms, vượt nhẹ rồi dừng). Không áp cho nút bị khóa / `aria-disabled`. **Giữ nguyên quy tắc 17/10 “nhấn lần đầu là ăn”:** trong lúc nhấn có một lớp `::after` vô hình bù đúng phần thu nhỏ, nên vùng nhận chuột vẫn là cả khung lúc nghỉ — thả chuột sát mép vẫn mở trang ngay lần đầu (đã thử cả 4 mép). Vì vậy test `project-ui-foundation.spec.ts` “shared buttons keep their hit boxes fixed…” đổi từ so khung hình (`boundingBox` bằng nhau) sang kiểm vùng nhận chuột ở 4 mép khung cũ + nhấn sát mép trái vẫn điều hướng lần đầu; nếu Duy muốn giữ nút không co như trước thì chỉ cần bỏ khối nhún này.

**Dấu tích tự vẽ** (`global.css`): checkbox do trang vẽ (`appearance: none`) với đúng kích thước và margin cũ (13 px mặc định qua `:where`, các màn đã đặt 16/17/18/22 px giữ nguyên), nền trắng viền `--control-border`, đánh dấu thì xanh rừng (`--vl-check`; `.bke-check` giữ `#245a3b`), cùng đường baseline như hộp của hệ thống (`vertical-align: -3px` bù margin dưới mặc định). Đánh dấu → dấu tích lộ dần từ trái sang phải như nét bút (260 ms; ảnh SVG `preserveAspectRatio="xMinYMid slice"`, nới `background-size` theo chiều rộng); bỏ đánh dấu → tắt ngay; mở trang với hộp đã đánh dấu thì không vẽ lại. Khóa: xám. Chế độ tương phản cao (`forced-colors`) trả lại hộp hệ thống. Rule có độ ưu tiên đủ để ghi đè các rule `input` chung (padding/viền/nền) nhưng không đụng `width/height`. Công tắc thông báo không bị ảnh hưởng.

**Công tắc có quán tính** (`notifications.css`, dùng cho trang Thông báo BE + bản mẫu): núm giãn 15 → 19 px khi nhấn (giãn về phía còn chỗ), thả ra trượt sang và nảy nhẹ (420 ms, `--ease-bounce`); nền đổi màu 200 ms.

**Ánh vàng theo con trỏ** (`src/shared/lib/spotlight.ts` mới, gọi một lần ở `main.tsx`; CSS `[data-spotlight]`): một listener `pointermove` cho cả trang, mỗi khung hình tối đa một lần, ghi `--spot-x/--spot-y` vào thẻ dưới con trỏ; thẻ hiện vầng sáng vàng nhạt (bán kính 300 px, 14 %) mờ dần vào khi trỏ và mờ đi khi rời. Gắn cho 4 thẻ số liệu bảng điều khiển (BE + bản mẫu), thẻ gói dịch vụ (BE + bản mẫu), 3 khung minh họa và thẻ “Gìn giữ trong tin cậy” ở trang chủ. Chỉ chuột/trackpad trên màn hình có hover; màn cảm ứng và giảm chuyển động: không có listener, không có lớp sáng.

Token mới (`tokens.css`): `--ease-spring`, `--ease-bounce` — dùng `linear()` khi trình duyệt hỗ trợ (`@supports`), nếu không về `--ease-out`. `SPRING_EASE` trong `glide.tsx` là cùng đường cong (có unit test so khớp).

Test: `src/shared/lib/glide.test.ts` (3 unit: hình lò xo, trùng token CSS, trình duyệt không có `linear()`), `src/shared/lib/spotlight.test.ts` (3 unit: theo chuột đúng vị trí trong thẻ, mỗi khung một lần; bỏ qua cảm ứng/bút/ngoài thẻ; tắt khi giảm chuyển động hoặc không hover, chỉ cài một lần), `tests/e2e/backend-micro-interactions.spec.ts` (hợp đồng, 9: viên trượt giữa hai chế độ ở Tìm kiếm quan hệ — mượn nền xanh, lựa chọn trong suốt khi bay, đi qua khoảng giữa, tới nơi trả nền, viên ẩn; tab hồ sơ — vạch vàng 3 px + nền nhạt trượt, giãn từ chữ ngắn sang chữ dài; nút thu 0,97 rồi bật lại vượt 1 trước khi dừng; nút đang nhấn vẫn nhận chuột ở cả 4 mép khung cũ và nhấn sát mép vẫn mở trang; checkbox 22 px vẽ dấu tích, bỏ chọn tắt ngay; núm công tắc giãn 19 px rồi trượt 15 px; ánh vàng theo chuột trên thẻ số liệu; giảm chuyển động — không viên/nhún/ánh; màn cảm ứng — không ánh). CI thêm `backend-micro-interactions.spec.ts`.

Kiểm tra chặng 16: typecheck, `eslint .`, `prettier --check .` pass; unit **988/988** (109 tệp); build BE + bản mẫu pass; hợp đồng API chặn mạng 17 tệp **100/101** — bài lỗi là bài “nút bật lại vượt 1” lấy mẫu chậm khi máy tải nặng; đã sửa test để đo theo từng khung hình trong trang, bài dấu tích nay nghe sự kiện `transitionrun` thay vì đọc animation đang chạy; sau sửa `backend-micro-interactions` chạy lặp 3 lần × 2 luồng **27/27**. Hồi quy giao diện bản mẫu **312 pass**, 112 bỏ qua (cần cờ API/live), 1 lỗi chập chờn do máy quá tải: `desktop-home-opening` “a hero link pressed during the opening…” (dừng hiệu ứng mở đầu ở 300 ms nhưng hiệu ứng đã xong trước khi kịp dừng; chạy lặp 3 lần 12/12 xanh; lượt đầu c22 và c21 đều xanh). Lượt đầu c22 còn `member-unsaved-changes` “new member cancel…” đỏ 1 lần khi quá tải — chạy lặp 3 lần cùng `project-ui-foundation` 42/42 xanh. Duy “push” (24/10 17:01) → `784c4a8` trên `main` gồm chặng 15 + 16 (53 tệp; trên máy Duy typecheck, lint, prettier, unit 988, hai bản build đều qua). Lần chạy đầu dừng ở typecheck: test dấu tích đọc `event.propertyName` trên kiểu `Event` (sửa sau lượt kiểm tra cuối mà chưa chạy lại typecheck) — đã ép kiểu `TransitionEvent`, chạy lại test 18/18, rồi push.

Video demo đợt 7 (dữ liệu phát lại Họ Lê Đình, có đoạn quay chậm ×4) gửi Duy trong chat. Còn lại theo kế hoạch: đợt 8 (danh sách sống) — chờ Duy xem video đợt 7.

Lưu ý máy Duy: gói c21 chưa áp được `tests/support/stitch-api-fixture.ts` vì tệp đang ở chế độ chỉ đọc; 24/10 Claude đã bỏ chế độ chỉ đọc của riêng tệp này qua cầu nối và gói c22 mang lại tệp — sau khi áp, `backend-workspace.spec.ts` (tra quan hệ) trên máy Duy dùng đúng bản mới.

## Codex — 24/10/2026 tối: đợt mẫu chuyển động danh sách thành viên

Duy “ok” cho kế hoạch `docs/ui-motion-next-plan-2026-10-24.md`: thực hiện đợt 0 + 1 riêng `/members`, chờ Duy xem trước/sau rồi mới nhân rộng. **Chưa commit/push/deploy.** Giữ mọi thay đổi trước đó của Claude và nội dung bàn giao có sẵn.

- Mới `src/shared/lib/list-motion.ts`: `useListMotion`, chỉ dùng các tr/card thật có `data-list-key`. Hàng còn lại FLIP bằng translate 260 ms, mục mới opacity + 6 px, stagger tối đa 72 ms. Đo theo container để cuộn trang không bị hiểu nhầm là hàng đổi vị trí; giới hạn 24 mục và chỉ mục trong viewport. Không có clone/exit retention/snapshot riêng tư, không thêm dependency.
- `ApiMembersPage.tsx`: remount theo account/clan/tree; motion có scope tương ứng, revision là ID theo thứ tự BE, chế độ bảng/lưới và trạng thái pending. Không replay dữ liệu không đổi, hủy khi fetch mới/mất quyền/đổi phạm vi/unmount/reduced motion. Kết quả bị loại rời DOM ngay. Query, phân trang và thứ tự BE giữ nguyên.
- Phản hồi tải gọn ở dòng đếm; giải thích khi đang giữ kết quả trước, thêm mô tả cho ô tìm kiếm; lỗi không tiếp tục báo số kết quả cũ. `api-members.css`: trạng thái busy từ opacity .6 thành .78, chấm trạng thái vàng tĩnh. Màu/font/bố cục hiện tại giữ nguyên.
- 9 unit cho helper, 7 E2E mới trong `backend-member-list-motion.spec.ts`; thêm vào CI hợp đồng API. Capture opt-in `MEMBER_MOTION_CAPTURE=true`, có thể chạy cùng test trên build trước/sau (chỉ dùng dữ liệu API thử).

Kiểm tra cuối: typecheck và ESLint qua; **997/997 unit (110 tệp)**; **35/35 Chromium** (7 danh sách + 28 hồi quy micro-interactions/view-transitions/workspace); capture trước/sau mỗi bản 1/1; build API và mock qua. Lượt scope test đầu dùng nhầm selector combobox có ở trang cây, đã sửa đi qua bộ chọn dòng họ thật rồi chạy lại xanh. Không thay sản phẩm để chiều test. Vitest trong sandbox lỗi cache tạm, chạy ngoài sandbox thì baseline 988 và bản cuối 997 đều qua.

Thử BE Docker 18080 đang có bằng dữ liệu giả lập: 27 hồ sơ → lọc Nữ 12; phân trang 20 + 7; bảng/lưới hoạt động. Chỉ đọc, không đổi BE hoặc seed. Ảnh desktop 1024/1366/1440/1920 không tràn ngang toàn trang. Thanh bên có cuộn ngang nội bộ nhỏ ở 1024 (264/276 px), cũng có ở build trước; ghi lại cho đợt 4, chưa sửa shell trong đợt mẫu. Chưa đo FPS đa thiết bị hoặc nghiệm thu mobile/toàn bộ màn hình.

Bằng chứng: `C:/Users/USER/Documents/CAP/VietLineage-Member-Motion-2026-10-24/` gồm `before.webm`, `after.webm`, ảnh và build trước/sau. Video dùng API fixture; ảnh `live-api-*` dùng BE thật với dữ liệu giả lập. Chi tiết/phạm vi/lệnh chạy tại `docs/member-list-motion-audit-2026-10-24.md`. Các đợt 2–4 vẫn chờ Duy xem mẫu; không coi hoàn tất toàn bộ kế hoạch.

Đối chiếu ảnh đứng yên cùng kịch bản: trước/sau đều 1440 × 1896 px và RGB giống hệt nhau. `prettier --check .` và `git diff --check` qua. Dev API phục vụ xem thử tại `http://127.0.0.1:5230/members` (proxy BE 18080); preview baseline 5231 đóng sau kiểm tra.

## Codex — 25/10/2026: đợt 2, phản hồi thao tác sau xác nhận BE

Duy yêu cầu tiếp tục ngay. Đợt 2 được triển khai trên source local đang có, giữ toàn bộ đợt mẫu; **không chờ gói Claude**. Code 3 tệp sửa/5 tệp mới trong ảnh Claude chưa đồng bộ về repo nên đây là phần triển khai độc lập, không khẳng định đã review 8 tệp đó. Nếu nhận gói cũ sau này, so diff từng tệp, không áp đè. Chưa commit/push/deploy.

- `shared/lib/list-motion.ts`: thêm `confirmed?: {key, revision}` (revision = local success event sequence), viền inset vàng 640 ms trên đúng hàng thật sau success, chờ pending kết thúc, không replay mục đã ẩn. Tối đa 24 mục trong viewport được animate, scan cap 400 thay giới hạn tổng DOM 24. Tắt/hủy với lỗi, scope change, reduced motion, unmount; không clone hoặc retained exit. Unit helper 17/17.
- `backend-admin/ApiApprovalsPage.tsx`: card key ID ổn định, query chi tiết vẫn theo version, kiểm đúng tree/id/status; sau review thật, refetch rồi di chuyển hàng còn lại/nhấn hàng đã xử lý. Lỗi/409 giữ lý do; focus về tab; mất quyền bỏ nội dung/feedback/modal.
- `backend-website/pages/WebsitePosts.tsx`, `api-website.css`: truyền returned post ID từ lưu/đăng/ẩn về danh sách, flash sau refetch; stable host kể cả bộ lọc rỗng; tắt CSS entry cũ trong riêng danh sách mới. Không sửa semantics nháp/đăng, không đổi policy.
- `backend-reports/pages/ApiRequestsPage.tsx`, `ReportDialogs.tsx`: returned report ID + success token theo scope/tab, giữ SavedMark và nội dung khi lỗi, giữ cổng báo cáo/kết luận BE chưa hỗ trợ đóng.
- `backend-events/pages/ApiNotificationsPage.tsx` + `read-batch.ts`: cập nhật cache READ sau từng lệnh BE xác nhận; batch lỗi giữ các thành công trước đó, nói rõ thành công một phần, refetch cả khi lỗi, retry chỉ mục chưa đọc. Kiểm session epoch trước/sau mỗi read, không gửi tiếp bằng tài khoản mới. Inbox vẫn account-wide; user-key remount. Nút đọc hàng loạt nói rõ chỉ mục đã tải nếu còn trang; focus sau hàng biến mất; mất quyền không giữ hàng/số liệu hoặc success banner cũ. 4 unit mới.

Kiểm tra: TypeScript, ESLint toàn repo, Prettier và diff whitespace qua; **1009/1009 unit (111 tệp)**; **49/49 Chromium** = 20 mới (phê duyệt 8, nội dung 6, thông báo 6) + 29 hồi quy (thành viên, sự kiện, website, báo cáo, View Transitions); build API + mock qua, lưu riêng. Capture 2 kịch bản trước/sau mỗi bản 2/2. CI thêm 3 tệp E2E mới, capture opt-in `PHASE2_CAPTURE=true`. Lỗi ban đầu ở test phê duyệt là đếm cả reads thống kê và fixture member không được owner ACL, đã sửa test và chạy lại; không sửa ACL để chiều test.

Đã rà trực tiếp 4 trang trên BE Docker 18080 với dữ liệu giả lập đang có, không ghi/seed/đổi policy BE. Dòng họ đang chọn có trạng thái rỗng/chưa tạo website, nên thao tác ghi được nghiệm thu bằng intercepted contracts, không gọi video fixture là BE live. Ảnh 1440 và thông báo 1024 không tràn ngang toàn trang; chưa nghiệm thu mobile/FPS đa máy. Bằng chứng `C:/Users/USER/Documents/CAP/VietLineage-Phase2-Motion-2026-10-25/`; báo cáo `docs/phase2-motion-audit-2026-10-25.md`. Dev xem thử 5230 giữ lại, preview baseline 5232 đóng sau capture. Còn đợt 3 lịch/timeline và đợt 4 rà UI chung; Duy xem đợt 2 trước.

### Bản được duyệt đưa lên Git — 25/10/2026

Duy yêu cầu “push code lên git đi”, tiếp tục dùng `main` theo lựa chọn trước đó. Bản này gồm đợt mẫu thành viên và đợt 2, source/tests/CI cùng các tài liệu bàn giao. Các ghi chú “chưa commit/push” phía trên mô tả thời điểm nghiệm thu trước khi Duy cho phép. Kiểm tra gần nhất: 1009 unit, 49 Chromium, typecheck/lint/format và hai build đều qua; không thay dependency sau lượt kiểm tra. Remote cấu hình: `https://github.com/dbao3175/VietLineage---FrontEnd.git`. Không triển khai hosting trong yêu cầu này; trạng thái CI từ xa cần xem ở GitHub sau push.
