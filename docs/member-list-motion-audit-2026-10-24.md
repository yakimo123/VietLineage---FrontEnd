# Đợt mẫu chuyển động danh sách thành viên

Ngày 24/10/2026. Duy đã duyệt kế hoạch đợt 0 + 1. Phạm vi triển khai: trang API `/members`; chưa nhân rộng sang màn khác, chưa commit/push/deploy.

## Kết quả

- Khi chờ bộ lọc/tìm kiếm mới: giữ kết quả trong cùng phạm vi, ghi rõ “Đang cập nhật kết quả…” và khi nào đang giữ danh sách trước. Kết quả cũ có độ mờ nhẹ hơn trước để dễ đọc.
- Kết quả về: hàng còn lại dịch tới vị trí mới trong 260 ms; mục mới hiện với dịch chuyển 6 px, lệch nhịp tối đa 72 ms. Đổi bảng/lưới chỉ hiện nhẹ, không biến dạng bảng thành thẻ.
- Giữ thứ tự, phân trang và tổng số do BE trả về. Không thay query/hợp đồng API, màu sắc, font hoặc bố cục đứng yên.
- Không chạy lại khi ID/thứ tự/chế độ không đổi. Hủy lượt đang chạy khi lọc tiếp, đổi phạm vi, unmount hoặc bật giảm chuyển động. Mất quyền xóa nội dung ngay, không animate bản sao của hồ sơ bị xóa.
- Helper `useListMotion` chỉ đo các hàng thật đang trong viewport, tối đa 24 mục. Dùng CSS translate/opacity qua WAAPI; không thêm thư viện, không để lại will-change hoặc lớp sao chép. Trình duyệt thiếu API vẫn hiển thị và dùng bộ lọc được.

## Kiểm tra đã chạy

| Kiểm tra                                                                                                                         | Kết quả                                          |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| TypeScript `tsc --noEmit`                                                                                                        | Qua                                              |
| ESLint toàn repo                                                                                                                 | Qua                                              |
| Unit Vitest                                                                                                                      | 997/997, 110 tệp; trước sửa 988/988              |
| Danh sách: lọc chậm, focus, mục trở lại, bảng/lưới, yêu cầu bị vượt, kết quả không đổi, giảm chuyển động, mất quyền, đổi dòng họ | 7/7 Chromium                                     |
| Hồi quy `backend-view-transitions`, `backend-micro-interactions`, `backend-workspace`                                            | 28/28 Chromium                                   |
| Quay cùng kịch bản trên build trước và sau                                                                                       | 1/1 mỗi bản; dữ liệu API giả lập có kiểm soát    |
| Build API và build mock riêng                                                                                                    | Qua; lưu ngoài repo, không ghi đè `dist` đang có |

Bài trình duyệt mới được thêm vào bước kiểm tra hợp đồng của CI; chưa có lượt CI từ xa cho thay đổi này. Video capture chỉ chạy khi `MEMBER_MOTION_CAPTURE=true`.

`prettier --check .` và `git diff --check` qua. Hai ảnh đứng yên cùng dữ liệu thử có cùng kích thước 1440 × 1896 px; so sánh RGB không có pixel khác nhau. Đây là bằng chứng giữ nguyên bố cục tại trạng thái đầu của kịch bản, không thay thế kiểm tra các trạng thái khác.

Thử trực tiếp BE Docker đang chạy trên 18080, bằng tài khoản dữ liệu giả lập hiện có: danh sách 27 hồ sơ, lọc Nữ còn 12, bảng/lưới, phân trang 20 + 7 đều trả đúng. Chỉ đăng nhập và đọc; không tạo/sửa/xóa dữ liệu hoặc đổi cấu hình BE. Kiểm tra viewport 1024, 1366, 1440, 1920 px: không tràn ngang toàn trang; đây chưa phải nghiệm thu mobile hoặc chứng nhận toàn bộ nghiệp vụ BE.

Một chi tiết có sẵn để rà ở đợt 4: thanh bên có vùng cuộn ngang nội bộ nhỏ (clientWidth 264, scrollWidth 276 ở 1024 px). Đã đo lại trên build gốc trước thay đổi, cũng là 264/276. Đợt mẫu không sửa thanh bên chung.

Lượt chạy đầu của bài đổi phạm vi dùng nhầm combobox chỉ có ở trang cây; đã sửa test đi qua bộ chọn dòng họ thật, chạy lại 7/7 xanh. Vitest trong sandbox ban đầu lỗi đọc cache tạm; chạy ở môi trường cho phép thì cả baseline và bản cuối đều qua. Không tính các lượt lỗi môi trường/test locator là lỗi đã sửa trong sản phẩm.

## Bằng chứng cục bộ

Thư mục: `C:/Users/USER/Documents/CAP/VietLineage-Member-Motion-2026-10-24/`.

- `before.webm`, `after.webm`: cùng 15 hồ sơ API thử, cùng thao tác lọc, đặt lại, đổi lưới và tìm tên; không phải video chứng minh mọi endpoint BE.
- `before.png`, `after.png`: trang đứng yên từ cùng bộ dữ liệu kiểm thử.
- `live-api-1440-table.jpg`, `live-api-1440-grid.jpg`, `live-api-1024-grid.jpg`, `live-api-1366-grid.jpg`, `live-api-1920-grid.jpg`: UI với dữ liệu thử từ BE thật.
- `baseline-live-api-1024-grid.jpg`: đối chiếu lỗi cuộn ngang nội bộ thanh bên có trước.
- `baseline-api/`, `after-api/`, `after-mock/`: build lưu riêng để đối chiếu.
- `e2e-final/`, `e2e-regression/`, `capture-before/`, `capture-after/`: kết quả kiểm thử và capture.

Chưa đo FPS trên nhiều máy, chưa kiểm thử Safari/Firefox hoặc mọi màn hình. Không cam kết tốc độ khung hình cho mọi thiết bị. Các đợt 2–4 tiếp tục sau khi Duy xem đợt mẫu.

## Chạy lại

Mở dev server API bằng `npm run dev`. Dùng địa chỉ Vite thực tế ở `PLAYWRIGHT_BASE_URL`:

```powershell
$env:PLAYWRIGHT_AUTH_API_AUDIT='true'
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:5230'
npx playwright test tests/e2e/backend-member-list-motion.spec.ts --project=chromium --workers=1
```

Để quay, cài bộ ffmpeg chính thức của Playwright (`npx playwright install ffmpeg`), thêm `MEMBER_MOTION_CAPTURE=true`, và lọc `--grep 'demo member list'`. Không ghi mật khẩu/token vào log, video hoặc tài liệu.
