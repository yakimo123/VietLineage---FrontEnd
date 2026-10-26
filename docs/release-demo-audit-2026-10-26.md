# Rà soát demo và sẵn sàng public — 26/10/2026

## Kết luận dành cho Duy

| Mục đích                                           | Kết luận                                                                                                                                             |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Demo trước mentor/hội đồng                         | **Có thể demo trong phạm vi đã kiểm**, dùng bản build và chuẩn bị dữ liệu/tài khoản trước. Các luồng live chọn lọc không có lỗi trong lần chạy cuối. |
| Deploy môi trường thử nội bộ                       | FE build được; cần host/proxy BE/DB/storage đúng cấu hình. Chưa thực hiện hoặc nghiệm thu hosting bên ngoài trong lượt này.                          |
| Public cho người dùng thật / công bố ra thị trường | **Chưa sẵn sàng.** Còn các điểm chặn bảo mật, vận hành, provider và chính sách ở dưới.                                                               |

Không có phép kiểm nào đảm bảo mọi đầu vào, mọi thiết bị hoặc buổi demo tương lai tuyệt đối không lỗi. Kết quả này không phải chứng nhận pentest, hiệu năng chịu tải hoặc tuân thủ pháp luật.

## Môi trường và kết quả thực chạy

- FE: `main`, HEAD `c363ff6` cộng các thay đổi Codex/Claude chưa commit được giữ nguyên. Build cuối gồm sửa mất quyền trên form hồ sơ. Không push/deploy.
- BE tham chiếu sạch: `a0d90c4d0b81302cc048a227fe826d575a499615`, không sửa source/policy BE.
- Stack Duy sử dụng: Docker BE `18080` **UP**, PostgreSQL và MinIO healthy; FE `4173` proxy BE này. Không xóa, seed hoặc sửa dữ liệu stack này.
- Rà trực tiếp bản cuối trên Docker: đăng nhập tài khoản thử có sẵn, bảng điều khiển đọc 81 hồ sơ trong ba cây; đo tại 1366×768, trang rộng1351px nên không tràn ngang. Ảnh `docker-dashboard-1366-final.png`; kích thước kiểm thử được trả về mặc định sau kiểm. Giữ tab demo đã đăng nhập để Duy xem.
- Kiểm thử ghi dữ liệu dùng JVM H2 mới `18081` và SMTP sink loopback chỉ nhận `fe-*@example.test`; không chuyển email thật, không dùng DB nhóm. H2 không thay thế kiểm PostgreSQL production. Dịch vụ thử riêng đã dừng sau kiểm, stack Docker của Duy vẫn chạy.

| Bộ kiểm tra                                      | Kết quả và giới hạn                                                                                                                                                                           |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FE unit                                          | **1.025/1.025**, 114 tệp                                                                                                                                                                      |
| TypeScript, ESLint, định dạng, whitespace        | Qua                                                                                                                                                                                           |
| FE API build cuối và guard tách mock             | Qua; bản mock riêng đã build ở lượt trước, dùng cho hồi quy dưới                                                                                                                              |
| Toàn bộ hồi quy giao diện desktop mock           | **313 qua**, 191 bỏ qua do cờ API/live hoặc ca không dành cho desktop; không gọi đây là BE thật                                                                                               |
| Hợp đồng API Chromium trên build cuối            | **175 qua**, sáu ca capture opt-in bỏ qua; HTTP bị chặn bằng fixture để kiểm lỗi/chậm/409/403 và UI                                                                                           |
| Demo trình duyệt qua BE thật, không interception | **9/9** ca tổng hợp trên build cuối, gồm tám journey và một journey Stitch; không cộng hai lượt chạy trước/sau                                                                                |
| BE unit/integration H2                           | **2.031 test**, 0 failure/error, 2 phút 23 giây. Loại tag `postgres-concurrency`, `website-load`, `donation-load` cần môi trường riêng; không nhận là đã kiểm tranh chấp/hiệu năng PostgreSQL |
| Dependency npm theo registry ngày kiểm           | **0 advisory được báo**; không đại diện cho dependency Java hay toàn bộ bảo mật ứng dụng                                                                                                      |

BE build dùng JBR Java 21.0.10, compile release17; Maven 3.9.12 và cache local. Không nâng thư viện hoặc đổi cấu hình production để làm test qua.

## Các luồng live đã chạy

1. Đăng ký → OTP email thử → đăng nhập; quên mật khẩu/reset OTP; refresh token xoay và thu hồi.
2. Nhiều dòng họ/cây; hôn phối lịch sử; con đúng cha–mẹ; người ngoài bị từ chối trong các ca thử.
3. Thêm hồ sơ có năm sinh, mẹ; thành viên gửi đề xuất → chủ dòng họ duyệt → dữ liệu thay đổi.
4. Sửa cùng lúc: server báo dữ liệu cũ, FE giữ nội dung và gộp khi người dùng chọn.
5. Nguồn tư liệu, liên kết tài khoản có xác nhận, thứ tự anh em, quy tắc cây, yêu cầu xóa thông tin.
6. Tạo/công bố sự kiện; sửa bị stale; thêm/đổi tên địa điểm và từ chối xóa địa điểm đang được dùng.
7. Website nội bộ, bài viết, lời mời và tham gia dòng họ; người được mời đọc nội dung phù hợp.
8. Toàn bộ mục sidebar qua journey Stitch; đúng hai người mẹ, anh em cùng cha khác mẹ, đổi dòng họ và khóa phiên khi tải lại.

Đây là ca tổng hợp có nhiều thao tác, không phải kiểm mọi endpoint/giá trị đầu vào. Ảnh cây là UI thật với dữ liệu giả trên BE H2 thật.

## Lỗi FE tìm được và đã sửa

`ApiMemberFormPage` giữ `profile.data` trong cache sau khi đọc lại bị 403/404, nên form riêng tư và nút lưu vẫn hiện. Nay khi server từ chối rõ ràng thì bỏ form/dữ liệu/nút lưu và bỏ draft thuộc form; lỗi tạm 500 vẫn giữ draft. Mất quyền chủ nhưng vẫn được đọc hồ sơ tiếp tục chuyển sang đề xuất, không tự cấp quyền.

Bốn ca `backend-member-access-recovery.spec.ts` qua trên build cuối; hai ca 403/404 đã đỏ trên bản trước sửa. CI đã thêm. Đây là sửa hiển thị dữ liệu cũ phía FE, không phải thay ACL hoặc tuyên bố BE an toàn toàn bộ.

## Những gì còn chặn public

| Ưu tiên          | Việc cần hoàn thành                                                                                                                             | Phụ trách phù hợp                |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| P1               | Giới hạn thử mật khẩu theo tài khoản và IP tin cậy; kiểm hành vi khóa/chờ, không gây khóa nhầm toàn bộ người sau proxy                          | BE + hạ tầng                     |
| P1               | Nâng Spring Boot/runtime BE lên dòng còn được hỗ trợ và bản vá phù hợp, chạy lại test                                                           | BE                               |
| P1               | Upload generic: ràng buộc dung lượng thực ở storage/finalize, quota và kiểm nội dung; không chỉ tin `fileSize` khai báo                         | BE + storage                     |
| P1/P2            | Chốt dữ liệu danh mục dòng họ nào được công khai; thêm danh sách dòng họ theo tư cách thành viên thay vì dò catalog toàn hệ thống               | BE + nghiệp vụ                   |
| P2               | HTTPS, SPA fallback, proxy `/api/v1`, CSP/header, CORS và storage allowlist trên host thật                                                      | FE + hạ tầng                     |
| P2               | Tách profile production: Swagger/H2/log/secret, trusted proxy; kiểm backup–restore, giám sát/cảnh báo và phân quyền dịch vụ                     | BE + vận hành                    |
| Trước mở rộng    | Nghiệm thu email/OAuth/thanh toán/ngân hàng/AI với cấu hình được nhóm duyệt; kiểm mobile, tải/nhiều người dùng, lỗi mạng và endpoint ACL đầy đủ | Cả nhóm                          |
| Trước thị trường | Nội dung Điều khoản/Chính sách được duyệt, cơ chế ghi nhận đồng ý, trách nhiệm dữ liệu gia phả và xử lý tiền, quy trình hỗ trợ/xóa dữ liệu      | Cả nhóm/người phụ trách sản phẩm |

Các căn cứ mã nguồn và nguồn chính thức được lưu trong `security-source-review.md` bên ngoài repo. Spring xác nhận 3.2.x đã hết hỗ trợ OSS tại [thông báo chính thức](https://spring.io/blog/2024/11/21/spring-boot-3-2-12-available-now/); artifact đang dùng Tomcat 10.1.20 nằm trong phạm vi của một số bản vá sau đó, xem [Apache Tomcat Security](https://tomcat.apache.org/security-10.html). Không chạy exploit trên stack Duy.

Đính chính báo cáo cũ: `fileSize` **đã bắt buộc**, phần chưa đảm bảo là số byte thực/quota; Docker hiện đã tắt H2 console (đọc trả401), không báo nó đang lộ; CORS rộng không đồng nghĩa đã chứng minh vượt xác thực; `POST /users` tạo tài khoản chưa xác minh, không phải bằng chứng vượt OTP. Bài pháp lý cũ chưa được nghiệm thu trong lượt này, không dùng nó như tư vấn pháp lý.

## Khi demo stack hiện có cần nói rõ

- **F5/tải lại cần đăng nhập lại** vì token giữ RAM theo quyết định hiện tại; không đổi sang lưu refresh token trong localStorage.
- Stack Docker không có SMTP thử như bộ live: đăng ký/quên mật khẩu chỉ demo tích cực khi đã cấu hình dịch vụ email được kiểm. Tài khoản có sẵn dùng bình thường.
- Sharing mặc định được giữ tắt; đọc public trên H2 trả503 `WEBSITE_SHARING_UNAVAILABLE`. Không coi đây là lỗi UI hoặc nói đã mở chia sẻ công khai. Website nội bộ chạy được.
- VNPay, bank/proof policy chưa bật/chưa duyệt; Google/Facebook, thư viện chung/AI có phần chưa hoàn thiện. Không giả nhận tiền, gửi email hoặc xử lý AI thành công.

## Bằng chứng và dùng lại cho hội đồng

Thư mục `C:/Users/USER/Documents/CAP/VietLineage-Release-Audit-2026-10-26/`:

- `live-result.md`, `live-final/`, `live-stitch-final/`: chín ca BE thật trên build cuối.
- `mock-desktop/`, `api-contracts/`: hai bộ trình duyệt tách biệt.
- `member-access-{before,after,proof}/`: tái hiện và sửa lỗi 403/404.
- `security-source-review.md`: phân tích source/rủi ro, file:line và nguồn chính thức; không chứa secret.
- `backend-tests.log`: log test cục bộ; không dùng để công khai, không đưa vào Git.
- `after-api/`: build dùng cho preview4173, proxy Docker18080. Các listener H2/SMTP/FE thử riêng đã dừng.

Thứ tự demo và chuẩn bị: [kịch bản hội đồng cập nhật](mentor-demo-2026-10-26.md). Đối chiếu lại health, build, dữ liệu và cấu hình trên đúng máy/trình duyệt sẽ trình bày trước mỗi buổi; không coi kết quả ngày26/10 là bảo đảm cho một môi trường đã thay đổi.
