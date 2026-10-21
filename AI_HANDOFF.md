# VietLineage — bàn giao Codex ↔ Claude

Cập nhật: **21/10/2026 tối — Claude, chặng 5: đã gộp phần Codex làm chiều 21/10 rồi làm tiếp** (xem mục cuối). Đọc cùng `AGENTS.md` trước khi tiếp tục; không dựa vào trí nhớ chat để đoán trạng thái code.

## Yêu cầu mới nhất của Duy

- Tiếp tục nối FE với BE thật; giữ giao diện Stitch dễ dùng, không thành bảng công cụ API phức tạp.
- Giữ kem / xanh rừng / vàng, logo gốc, Be Vietnam Pro, ảnh gia đình; desktop trước.
- Giữ nhiều hôn phối, đúng cha/mẹ, ngày chưa rõ và đề xuất → duyệt → lịch sử. Không ép dữ liệu BE về một `spouseId` cũ.
- Có bàn giao để đổi AI khi hết token. Không tự commit/push/publish.

## Source trên máy Duy

- FE: `C:\Users\USER\Documents\CAP\VietLineage---FrontEnd`; Git HEAD `c6c1cc8`, nhánh `dbao3175/feat/frontend-team-review`. **Nhiều thay đổi chưa commit**, không reset/checkout đè.
- BE tham chiếu: `C:\Users\USER\Documents\CAP\VietLineage-Backend`. Ngày 20/10 đã fetch + fast-forward sạch từ `9548d34` lên **`d5f118c9de4a200c1fd99013c3e791aa03537f2d`**. Không sửa source/policy BE.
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
- Sharing website, report intake, ngân hàng/chứng từ có gate mặc định. Không mở policy để demo thành công giả.
- Google ID-token endpoint có nhưng thiếu cấu hình/SDK đã kiểm chứng; Facebook, AI restoration, subscription/payment, generic album, RSVP thiếu endpoint tương ứng.
- Signed URL chỉ tới storage origin đã duyệt, không gửi JWT/cookie cho storage. Không lưu token/OTP/secret trong handoff/log/ảnh.

## Chạy và kiểm tra

```powershell
cd C:\Users\USER\Documents\CAP\VietLineage---FrontEnd
npm.cmd run dev:api -- --port 5210 --strictPort
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build
npm.cmd run build:api
```

`dev` là mock; `dev:api` là API, `dist/` / `dist-api/` tách riêng. Không coi fixture là dữ liệu BE.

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
