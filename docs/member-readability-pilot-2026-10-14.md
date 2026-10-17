# Mẫu profile/form: khả năng đọc và reflow

Ngày kiểm tra: 14/10/2026, Asia/Bangkok. Phạm vi là mẫu cục bộ trong `members.css`, không áp dụng lại toàn bộ module. Nguồn trang, logic lưu/gửi đề xuất, dữ liệu, thư viện và geometry cây gia phả không đổi. Giữ composition hiện có, Be Vietnam Pro, xanh rừng, vàng và kem. Các thay đổi có sẵn trong worktree được giữ nguyên.

## Phát hiện và thay đổi

| Vùng mẫu                                                 | Trước                                                                                                                       | Sau                                                                                                                         |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Ghi chú gia phả, hoàn thiện hồ sơ, liên hệ/bảo mật       | 11 px                                                                                                                       | Token `--text-meta` 12 px, line-height 1.8                                                                                  |
| Privacy, dirty-state, upload prompt và helper dưới field | 10–11 px hoặc kích thước mặc định của `small`                                                                               | 12 px; line-height 1.5–1.8                                                                                                  |
| Nút hành động đầu profile                                | Cao tối thiểu 40 px                                                                                                         | Token `--control-height` 44 px; hover giữ nguyên click target                                                               |
| Eyebrow profile trên nền giấy                            | Gold cũ 4.13:1                                                                                                              | `--gold-text`, 5.18:1                                                                                                       |
| Upload prompt trên nền kem                               | Muted cũ 4.41:1                                                                                                             | `--green`; giữ nguyên nền và ảnh                                                                                            |
| Privacy helper trên nền kem                              | Muted cũ 4.33:1                                                                                                             | `--ink`; giữ nguyên nền                                                                                                     |
| Form ở CSS zoom 200%                                     | Portrait và hai cột field tiếp tục chen trong vùng nội dung hẹp; input vượt label tại 1366 px, trang tràn ngang tại 1280 px | Container-width fallback ở 700 px: profile/form reflow theo chiều rộng thực tế; không tràn document hoặc control khỏi label |

Hai cột profile và portrait/form vẫn giữ nguyên ở desktop thường 1280/1366 px; test kiểm số cột trước và sau zoom. Fallback chỉ nằm trong member page. Upload/privacy có feedback màu/viền 160 ms trong media `prefers-reduced-motion: no-preference`; không có transform làm dịch chuyển target. Tab selection 180 ms hiện có được giữ nguyên.

Skill `baseline-ui` hướng dẫn dùng token hiện có, thời lượng feedback dưới 200 ms, focus rõ và reduced-motion. Không thêm dependency để triển khai CSS mẫu này.

## Bằng chứng ảnh

Ảnh trước được chụp từ production cũ tại `http://127.0.0.1:5176` trước khi build lại. Các folder trong `test-results` là artifact cục bộ bị ignore, không phải ảnh đã commit.

- Trước: `test-results/member-readability-before-zoom-2026-10-14`, 6 PNG gồm profile, edit form và edit zoom 200% tại 1440/1920 px.
- Sau: `test-results/member-readability-after-contrast-2026-10-14`, 8 PNG gồm các cặp tương ứng và zoom ở 1280/1366 px.
- [Profile trước 1440](../test-results/member-readability-before-zoom-2026-10-14/desktop-readability-pilot--b13c0-dit-form-visual-sample-1440-chromium/member-profile-1440.png) · [Profile sau 1440](../test-results/member-readability-after-contrast-2026-10-14/desktop-readability-pilot--b13c0-dit-form-visual-sample-1440-chromium/member-profile-1440.png).
- [Form trước 1440](../test-results/member-readability-before-zoom-2026-10-14/desktop-readability-pilot--b13c0-dit-form-visual-sample-1440-chromium/member-edit-form-1440.png) · [Form sau 1440](../test-results/member-readability-after-contrast-2026-10-14/desktop-readability-pilot--b13c0-dit-form-visual-sample-1440-chromium/member-edit-form-1440.png).
- [Zoom 200% trước 1440](../test-results/member-readability-before-zoom-2026-10-14/desktop-readability-pilot--b13c0-dit-form-visual-sample-1440-chromium/member-edit-zoom200-1440.png) · [Zoom 200% sau 1440](../test-results/member-readability-after-contrast-2026-10-14/desktop-readability-pilot--b13c0-dit-form-visual-sample-1440-chromium/member-edit-zoom200-1440.png).

Đã xem trực tiếp ảnh profile/form trước và profile/zoom sau tại 1440 px. Đối chiếu zoom cho thấy các field vốn bị bó hẹp đã chuyển thành control toàn chiều rộng vùng form.

## Kiểm chứng scoped

- Baseline capture trên preview cũ: **2/2 Chromium đạt**. Chỉ thu bằng chứng; không gọi đây là pass cho các tiêu chí readability mới.
- Lượt đầu trên dev: **5 đạt, 2 lỗi**; cả hai lỗi là kiểm overflow ở CSS zoom 200%. Không bỏ/nới assertion; thêm fallback trong CSS rồi kiểm lại.
- Sau fallback: **7/7 Chromium đạt**, 25.1 giây, `member-readability-after-dev-final-2026-10-14`.
- Bộ cuối bổ sung contrast: **7/7 Chromium đạt**, 18.7 giây, tại dev `5181`; output `member-readability-after-contrast-2026-10-14`, `.last-run.json` ghi `passed` và không có `failedTests`.
- Contrast check giúp giới hạn upload prompt vào `span:not(.avatar)` để initials giữ chữ trắng trên xanh và kích thước Avatar có sẵn. Ca kiểm tra riêng upload/avatar sau sửa selector: **1/1 đạt**. Test chờ upload hiện trước khi đọc computed styles.
- ESLint cho file test mới: đạt. Prettier cho CSS/test/tài liệu: đạt.

Bộ test mới kiểm metadata 12 px trở lên, line-height từ 1.5, font đã tải, contrast 4.5:1 trở lên, focus/association của lỗi reason, trạng thái privacy bằng keyboard, hover target cố định, feedback dưới 180 ms và reduced-motion dưới 1 ms, document/control containment, desktop thường giữ hai cột, reflow ở zoom 200%, responsive 390 px. Sign-in qua form sản phẩm; không inject session. Ca invalid reason không gửi đề xuất để đổi gia phả.

CSS zoom là stress cho text/control geometry và chiều rộng vùng chứa; đây không phải chứng nhận mọi trình duyệt ở native browser zoom. Không chạy toàn suite trong phạm vi mẫu này. Integration/build cuối do agent chính kiểm riêng.

Lệnh tái kiểm:

```powershell
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5181'
npx.cmd playwright test tests/e2e/desktop-readability-pilot.spec.ts --project=chromium --workers=1 --output=test-results/member-readability-after-contrast-2026-10-14
npx.cmd eslint tests/e2e/desktop-readability-pilot.spec.ts
npx.cmd prettier --check src/features/members/members.css tests/e2e/desktop-readability-pilot.spec.ts docs/member-readability-pilot-2026-10-14.md
```

Lượt sandbox đầu không cho Chrome truy cập localhost (`ERR_NETWORK_ACCESS_DENIED`); baseline ngoài sandbox đạt. Lỗi môi trường đó không được tính là lỗi ứng dụng.
