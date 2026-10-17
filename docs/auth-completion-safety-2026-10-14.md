# Kiểm tra hoàn tất xác thực và phiên bất đồng bộ — 14/10/2026

## Phạm vi và kết quả

Đợt pre-push phát hiện và sửa race đã tái hiện, không thay hợp đồng BE hoặc giả lập OAuth thật. Giữ nguyên thay đổi đang có trong worktree; không commit/push.

- `LoginPage`/`RegisterPage`: completion của form đã đóng không tự đăng nhập hoặc điều hướng; không ghi đè account mới được chọn ở tab khác.
- `use-auth-attempt.ts`: token theo vòng đời component, lượt submit và phạm vi route/account. Ở mock mode đối chiếu cả record phiên trước khi React nhận storage event, bao gồm nonce và vị trí lưu phiên ghi nhớ. Chụp input/returnTo khi submit; kiểm token trước queued mutation và trước side effect hoàn tất.
- `OAuthPage`: cùng token trước start và sau await trước `window.location.assign`. Callback hiện dùng effect đồng bộ trong component còn mounted; không thêm giả màn chọn tài khoản hoặc endpoint mới.
- `SessionProvider.refreshSession`/`signOut`: version tăng khi bắt đầu operation để invalidates bootstrap/refresh cũ, rồi kiểm lại sau await. Kết quả cũ không restore/clear phiên mới hoặc clear query cache; stale logout báo lỗi để caller không điều hướng phiên mới.

## Bằng chứng RED → GREEN

### Browser/mock sản phẩm

Fixture chỉ giữ Web Crypto `deriveBits` rồi gọi thuật toán thật, không thay kết quả xác minh. Thực hiện bằng UI trong Chrome context tạm.

1. Bắt đầu đăng nhập → quay Home → release xác minh. Bản cũ tự vào `/dashboard`.
2. Tab A bắt đầu admin login; tab B đăng nhập member với ghi nhớ → release tab A. Bản cũ ghi đè account, xóa record ghi nhớ, bật tab B về login.
3. Bắt đầu đăng ký → chuyển tới form đăng nhập → release hashing. Bản cũ tự tạo phiên và chuyển `/join`.

RED: **3/3 thất bại đúng symptom**, output `test-results/auth-completion-red-2026-10-14` trên production trước fix (5176).

GREEN: **18/18 đạt** (3 ca mới + product-auth + desktop-auth-admin-state) trên dev 5181; output `test-results/auth-completion-green-2026-10-14`. Kiểm lại sau session guard: **18/18 đạt**, lưu riêng tại `test-results/auth-session-final-mock-2026-10-14`.

### API-mode FE, response giả cục bộ

Chạy Vite process riêng với `VITE_DATA_MODE=api`, `VITE_API_BASE_URL=/api`. Playwright chặn `/auth/me`, `/auth/login`, `/auth/logout` trong browser, không kết nối BE thật.

- Refresh cũ trả account A sau sign-in B: bản cũ restore A.
- Refresh cũ trả 401 sau sign-in B: bản cũ clear B.
- Logout cũ hoàn tất sau sign-in B bằng routing sản phẩm: bản cũ clear B và bật về `/login?returnTo=%2Fjoin`.

RED hợp lệ: **3/3 thất bại đúng symptom**, output `test-results/auth-api-session-valid-red-2026-10-14`. Lượt harness ban đầu thiếu React Refresh preamble, nên hai lỗi render lúc đó không được tính là evidence của bug; đã sửa fixture và chạy lại RED trước guard.

GREEN hợp lệ: **9/9 đạt** (3 ca lặp 3 lần), output `test-results/auth-api-session-verified-green-2026-10-14`.

Spec API có `PLAYWRIGHT_AUTH_API_AUDIT=true` riêng, mặc định skip có lý do; không chạy mock mode rồi gọi đó là API verification. Test kiểm runtime `dataMode=api` khi dùng probe. Fixture `tests/fixtures/auth-session-probe.tsx` chỉ dùng trong browser integration, không được product import/production build.

TypeScript typecheck và scoped ESLint đạt sau thay đổi.

## Lệnh chạy lại

PowerShell, terminal Vite riêng:

```powershell
$env:VITE_DATA_MODE='api'
$env:VITE_API_BASE_URL='/api'
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5183 --strictPort
```

Terminal test riêng:

```powershell
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5183'
$env:PLAYWRIGHT_AUTH_API_AUDIT='true'
node node_modules/@playwright/test/cli.js test tests/e2e/desktop-auth-api-session-safety.spec.ts --project=chromium --workers=1 --repeat-each=3
```

Các biến chỉ thuộc process; không ghi `.env`. Khi chạy mock suite dùng terminal mới không có cờ API:

```powershell
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5181'
node node_modules/@playwright/test/cli.js test tests/e2e/desktop-auth-completion-safety.spec.ts tests/e2e/product-auth.spec.ts tests/e2e/desktop-auth-admin-state.spec.ts --project=chromium --workers=2
```

## Giới hạn cần giữ rõ

- Guard bảo vệ state/callback FE, **không rollback thao tác đã gửi hoặc hủy side effect/cookie phía máy chủ**. BE phải bind logout/session invalidation vào đúng phiên và xử lý concurrent login/cookie. Kiểm bằng API response giả không thay thế kiểm tích hợp BE.
- Đăng ký đã hoàn tất băm/lưu account cục bộ có thể để lại account sau khi người dùng rời form. Không tự tạo phiên; có thể đăng nhập lại bằng email/mật khẩu đã đăng ký. Không xóa account người dùng khi đóng trang.
- Luồng start Google/Facebook đã guard và typecheck; provider thật chưa được kiểm vì chưa có Client ID/App ID và hợp đồng BE.
- Directory `/join` vẫn là fixture ổn định một dòng họ; tên/quê quán từ editor public đang là cấu hình trình bày. Cần chốt hợp đồng clan directory/canonical identity với BE trước khi biến public-page label thành danh mục tham gia đa dòng họ.
