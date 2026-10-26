# Rà soát sẵn sàng phát hành — 25/10/2026

Người rà: Claude, theo yêu cầu của Duy (25/10 16:30): “chạy mượt hết chưa, chạy hết các luồng, bảo mật … sẵn sàng public/deploy chưa, công bố ra thị trường được chưa”.

**Phạm vi.** FE: checkout trên máy Duy (`c363ff6` + đợt 3–4 chưa commit + phần sửa của lượt này). BE: `main` mới nhất trên GitHub, **`a0d90c4`** (không có commit mới sau 23/10). Môi trường thử: máy cloud riêng, PostgreSQL 16 với **cơ sở dữ liệu mới tinh** (Flyway tự chạy migration), kho tệp S3 giả lập, hộp thư thử chỉ nhận địa chỉ `fe-*@example.test`, tài khoản giả. Không đụng dữ liệu thật hay máy Docker của Duy, không sửa source BE. Bật thêm bằng cấu hình (không sửa code) để chạy được bộ thử chia sẻ trang dòng họ (`WEBSITE_SHARING_*`).

## Kết luận

| Mục đích                                       | Trả lời                                                                                                                                      |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Demo / bảo vệ đồ án                            | **Được.** Các luồng chính chạy thật trên BE, không lỗi; FE qua toàn bộ kiểm thử tự động.                                                     |
| Deploy cho người dùng thật, công bố thị trường | **Chưa.** Còn các điểm chặn ở mục dưới: phần lớn thuộc BE và pháp lý, một phần thuộc FE (cấu hình hosting, bảo mật trình duyệt, điện thoại). |

Lý do chính, ngắn gọn:

1. **Đăng nhập không chặn dò mật khẩu** (thử 40 lần sai trong 4,4 giây đều không bị chặn).
2. **Giới hạn tần suất của BE không chạy đúng sau reverse proxy**, mà FE được thiết kế chạy sau reverse proxy: mọi người dùng sẽ chung một “IP”.
3. **Nền tảng BE đã hết hỗ trợ** (Spring Boot 3.2.5, Tomcat 10.1.20), nhiều lỗ hổng đã được vá ở bản mới hơn.
4. **Thanh toán, đóng góp ngân hàng, email thật, sao lưu dữ liệu** chưa có hoặc chưa được duyệt, theo chính tài liệu của BE.
5. **Pháp lý dữ liệu cá nhân và bán hàng online** (luật mới 2026) chưa làm; trang Điều khoản/Chính sách vẫn là dự thảo.
6. **Trải nghiệm**: tải lại trang là phải đăng nhập lại (chờ BE làm cookie an toàn), chưa có giao diện điện thoại.

## Kết quả chạy thử

| Hạng mục                                    | Kết quả                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TypeScript, ESLint, Prettier                | Đạt (chạy lại sau khi nâng thư viện)                                                                                                                                                                                                                                                                                                                                                                                     |
| Unit test FE                                | **1025/1025** (114 tệp)                                                                                                                                                                                                                                                                                                                                                                                                  |
| Build bản dùng BE + bản mẫu                 | Đạt; không xuất source map                                                                                                                                                                                                                                                                                                                                                                                               |
| BE khởi động trên DB trống                  | Đạt: Flyway áp 12 migration (`V1`–`V12`), seed “Họ Trần” chạy được                                                                                                                                                                                                                                                                                                                                                       |
| Luồng thật trên giao diện + BE thật         | **10/10** — đăng ký → OTP email → đăng nhập; nhiều cây, nhiều hôn phối, đúng cha mẹ, người ngoài bị chặn; quên mật khẩu bằng OTP, xoay/thu hồi refresh token; hồ sơ năm sinh + người mẹ, thành viên đề xuất → chủ duyệt; lưu khi dữ liệu đã đổi (giữ chữ, gộp khi yêu cầu); nguồn tư liệu, liên kết tài khoản, thứ tự anh em, quy tắc cây, yêu cầu xóa hồ sơ; sự kiện; trang dòng họ; chia sẻ trang bằng mã và công khai |
| Hợp đồng API (chặn mạng, dữ liệu ghi từ BE) | **161/161** trên 27 tệp (5 bài quay video chỉ chạy khi bật cờ, bỏ qua)                                                                                                                                                                                                                                                                                                                                                   |
| Hồi quy giao diện trên bản mẫu              | **313/313**, 0 lỗi (177 bài cần cờ API/live, tự bỏ qua ở bản mẫu)                                                                                                                                                                                                                                                                                                                                                        |
| `npm audit`                                 | 2 lỗ hổng mức cao → **0** sau khi nâng `zod` 4.6.7 và `vite` 8.3.4                                                                                                                                                                                                                                                                                                                                                       |

## Điểm chặn phát hành

### Phía BE (nhóm BE sửa — FE không sửa thay)

| #   | Vấn đề                                                                                                         | Bằng chứng                                                                                                                                                                                                                                                                                                                                                                                                | Cách xử lý gợi ý                                                                                                                                                                                         |
| --- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | Đăng nhập không giới hạn số lần sai, không khóa tạm                                                            | `AuthServiceImpl.login` không có bộ đếm (chỉ quên mật khẩu, xác minh email, OTP điện thoại có giới hạn). Thử trên BE riêng: 40 lần sai liên tiếp đều trả 401 trong 4,4 giây; đăng nhập đúng ngay sau vẫn vào.                                                                                                                                                                                             | Giới hạn theo tài khoản và theo IP, chờ tăng dần hoặc khóa tạm, báo email khi bị dò; cân nhắc CAPTCHA sau nhiều lần sai.                                                                                 |
| B2  | Giới hạn tần suất/hạn mức dùng IP kết nối trực tiếp                                                            | `server.forward-headers-strategy: NONE`; `GuestWebsiteController` và `ReportQuotaRequestFilter` dùng `request.getRemoteAddr()`. Chính BE ghi trong `docs/clan-website-sharing-configuration.md`: sau reverse proxy “nhiều người có thể chung shard của proxy”. FE thiết kế chạy cùng origin qua reverse proxy `/api/v1` (README), và cách host thật nào cũng thường có proxy/load balancer đứng trước BE. | Hỗ trợ `X-Forwarded-For` từ danh sách proxy tin cậy. Nếu không: khách xem trang dòng họ bị giới hạn chung (30 lượt/phút), hạn mức phản ánh tính chung, `vnp_IpAddr` gửi VNPay là IP proxy.               |
| B3  | Nền tảng hết hỗ trợ                                                                                            | `pom.xml`: Spring Boot **3.2.5**; JAR có `tomcat-embed-core-10.1.20`, Spring Framework 6.1.6, Spring Security 6.2.4. Spring Boot 3.2 hết hỗ trợ miễn phí cuối 2024. Trang bảo mật Tomcat 10 liệt kê nhiều lỗ hổng vá sau 10.1.20, có mục mức _Important_ như DoS khi upload multipart (CVE-2025-48988). Repo BE đang **tắt Dependabot alerts**.                                                           | Nâng lên dòng Spring Boot còn hỗ trợ, chạy lại toàn bộ test BE, bật Dependabot.                                                                                                                          |
| B4  | Upload ảnh không giới hạn dung lượng thật, không hạn mức                                                       | `S3StorageServiceImpl.generatePresignedUploadUrl`: `fileSize` đã bắt buộc (đính chính 26/10), nhưng chữ ký chưa ràng buộc dung lượng thực; mọi tài khoản đã đăng nhập gọi được không giới hạn; đích là bucket công khai.                                                                                                                                                                                  | Ràng buộc kích thước thực bằng storage policy/chữ ký/finalize phù hợp, hạn mức theo người/ngày, dọn tệp không dùng.                                                                                      |
| B5  | Thanh toán thật chưa có                                                                                        | `docs/subscription-backend-2026-10-21.md`: “Chưa mở thanh toán production hoặc refund tự động”, “Cần quy trình đối soát thủ công trước khi xử lý tiền thật”.                                                                                                                                                                                                                                              | Hợp đồng merchant VNPay (cần pháp nhân), cấu hình production, quy trình đối soát và hoàn tiền, hóa đơn.                                                                                                  |
| B6  | Đóng góp qua ngân hàng, chứng từ, sao lưu chưa duyệt                                                           | `docs/donation-ops-01-acceptance-checklist.md`: nguồn ngân hàng **BLOCKED**, chứng từ **BLOCKED**, lưu giữ/sao lưu dữ liệu **PENDING**, triển khai DB/cloud **NOT AUTHORIZED**.                                                                                                                                                                                                                           | Chốt ngân hàng/nguồn đối soát, chính sách lưu giữ, sao lưu và thử khôi phục.                                                                                                                             |
| B7  | Email thật                                                                                                     | Mặc định Gmail SMTP qua `MAIL_USERNAME/MAIL_PASSWORD`; stack Docker không có SMTP nên đăng ký/quên mật khẩu báo chưa gửi được.                                                                                                                                                                                                                                                                            | Dịch vụ email giao dịch có SPF/DKIM/DMARC, không dùng tài khoản Gmail cá nhân.                                                                                                                           |
| B8  | Tải lại trang phải đăng nhập lại                                                                               | Duy chốt 21/10: FE giữ token trong RAM đến khi BE có cookie httpOnly an toàn.                                                                                                                                                                                                                                                                                                                             | BE làm refresh cookie httpOnly; khi đó thêm chống CSRF và siết CORS (`WebConfig` đang `allowedOriginPatterns("*")`, có TODO).                                                                            |
| B9  | `GET /api/v1/clans` trả **mọi dòng họ** trong hệ thống cho bất kỳ tài khoản nào, chưa có API “dòng họ của tôi” | `ClanServiceImpl.getAllClans` gọi `clanRepository.findAll`; `GET /clans/{id}` không kiểm thành viên. Thử 25/10: tài khoản `reader@` (chỉ thuộc 1 dòng họ) nhận đủ 12 dòng họ kèm tên, mã, mô tả. FE vì vậy phải dò từng dòng họ khi đăng nhập (mỗi dòng họ không có quyền là một lỗi 404), tối đa 200 dòng họ.                                                                                            | API danh sách theo thành viên (hoặc lọc `findAll` theo membership). Nếu không: lộ tên/mô tả mọi dòng họ; khi có nhiều dòng họ, đăng nhập chậm dần và quá 200 thì người dùng không thấy dòng họ của mình. |

### Phía FE (phần của Duy)

| #   | Vấn đề                                                                                                                     | Cách xử lý                                                                                                                                                                                          |
| --- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | Chưa có cấu hình hosting thật: trả `index.html` cho mọi đường dẫn ứng dụng, reverse proxy `/api/v1`, HTTPS, header bảo mật | Chọn nơi host rồi viết cấu hình theo mẫu ở cuối tài liệu; đặt `VITE_STORAGE_ALLOWED_ORIGINS` là origin HTTPS của kho tệp.                                                                           |
| F2  | Chưa có Content-Security-Policy                                                                                            | Có CSP thì ảnh đại diện trỏ ra máy chủ lạ (BE đang nhận mọi URL http/https cho ảnh đại diện tài khoản) bị chặn, và giảm hậu quả nếu có lỗi XSS.                                                     |
| F3  | Chưa có giao diện điện thoại                                                                                               | Theo kế hoạch “desktop trước”; cần làm trước khi mở cho người dùng phổ thông.                                                                                                                       |
| F4  | Điều khoản/Chính sách là bản dự thảo; hộp “Tôi đồng ý” không được BE lưu                                                   | Trang ghi “Tài liệu dự thảo · Cần nhóm dự án duyệt”; API đăng ký chỉ nhận email, mật khẩu, họ tên, số điện thoại. Cần nội dung đã duyệt và BE lưu bằng chứng đồng ý (phiên bản văn bản, thời điểm). |

### Pháp lý và vận hành (cả nhóm / người đứng tên sản phẩm)

Mình không phải luật sư; các điểm dưới đây cần người có chuyên môn xác nhận trước khi mở.

| #   | Vấn đề                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | **Luật Bảo vệ dữ liệu cá nhân và Nghị định 356/2025/NĐ-CP (hiệu lực 01/01/2026)**: đồng ý phải rõ ràng và kiểm chứng được; hồ sơ đánh giá tác động nộp A05 (Bộ Công an) duyệt trước. Theo tóm tắt của EY, miễn trừ cho doanh nghiệp nhỏ/khởi nghiệp không áp dụng nếu trực tiếp xử lý dữ liệu nhạy cảm hoặc từ 100.000 chủ thể; danh mục nhạy cảm mới có tên đăng nhập/mật khẩu tài khoản trực tuyến, tài khoản ngân hàng, lịch sử giao dịch, tình trạng sức khỏe — VietLineage có tài khoản và quỹ đóng góp. Gia phả còn chứa dữ liệu người thân chưa từng đăng ký (cả trẻ em, người đã mất). |
| L2  | **Bán gói dịch vụ online**: Luật Thương mại điện tử 2025 (hiệu lực 01/7/2026) và Nghị định 248/2026/NĐ-CP — cần xác định nghĩa vụ thông báo/công khai với Bộ Công Thương; công khai thông tin đơn vị, giá, thanh toán, hoàn tiền, khiếu nại, chính sách dữ liệu.                                                                                                                                                                                                                                                                                                                               |
| L3  | **Pháp nhân**: cần đơn vị kinh doanh để ký cổng thanh toán, xuất hóa đơn, kê khai thuế.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| L4  | **Vận hành**: chưa có sao lưu và thử khôi phục tự động, giám sát/cảnh báo, theo dõi lỗi, quy trình xử lý sự cố lộ dữ liệu; BE chỉ mở `/actuator/health` và `/actuator/info`.                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Nên sửa (không chặn demo, nên xong trước khi mở rộng)

**BE**

- Swagger UI và `/v3/api-docs` mở công khai (mô tả đủ 199 thao tác API) — tắt ở production hoặc chỉ cho quản trị.
- `application.yml` mặc định bật H2 console và `SecurityConfig` cho truy cập khi bật; chỉ an toàn nhờ compose đặt `false`. Nên mặc định tắt.
- `POST /api/v1/users` cho mọi tài khoản đã đăng nhập tạo tài khoản mới với email bất kỳ, không OTP, không giới hạn; tài khoản tạo ra vẫn chưa xác minh email, không phải bằng chứng vượt xác minh đăng nhập. Đã có luồng đăng ký riêng: nên bỏ hoặc chỉ cho quản trị.
- Dò được email đã đăng ký: đăng ký trùng trả 409 “Email already registered”; đăng nhập email không tồn tại trả lời khoảng 9 ms, email có thật sai mật khẩu khoảng 100 ms. Nên chạy bcrypt giả cho email không tồn tại, kết hợp B1.
- Ảnh đại diện nhận mọi URL http/https (`UserServiceImpl.normalizeAvatarUrl`): chỉ nên nhận URL của kho tệp hệ thống.
- Bucket ảnh công khai: ảnh đại diện người trong cây (có người còn sống) xem được vĩnh viễn nếu lộ link. Cân nhắc kho riêng và link ký.
- Log mặc định `com.company.project: DEBUG`, có ghi email khi tạo tài khoản: production nên để INFO, giới hạn người xem và thời gian giữ log.
- Stack Docker cho ứng dụng dùng tài khoản DB quản trị: production nên dùng tài khoản ít quyền.
- Flyway 9.22.3 cảnh báo chưa hỗ trợ PostgreSQL 16 khi khởi động; compose dùng `postgres:17`. Thống nhất phiên bản đã kiểm (sẽ ổn khi nâng Spring Boot ở B3).

**FE**

- **Đã xử lý FE ngày 26/10:** bản API không còn đóng gói mã tài khoản/fixture/repository mock; CI thêm guard kiểm mọi chunk. Giữ bản mock riêng để hồi quy. Xem [kiểm chứng build và UI](desktop-continuation-2026-10-26.md); điều này không giải quyết các điểm chặn phát hành khác ở trên.
- Ảnh và phông nặng: ba ảnh nghi lễ 0,7–1,16 MB, phông TTF khoảng 120 KB × 4. Nên chuyển WebP/AVIF nhiều kích thước và WOFF2 để mạng di động tải nhanh.
- Chưa có theo dõi lỗi phía trình duyệt sau khi phát hành.

## Đã tốt (giữ nguyên)

- FE giữ token trong RAM, không lưu vào localStorage; không có chỗ chèn HTML thô (`dangerouslySetInnerHTML`, `innerHTML`); `returnTo` sau đăng nhập chỉ nhận đường dẫn nội bộ; link ký tới kho tệp được kiểm origin, phương thức, hạn, không gửi JWT/cookie, không gửi referrer; link mở tab mới có `noopener`; không có khóa bí mật trong biến `VITE_*`.
- BE: chặn khởi động nếu dùng JWT secret mặc định ở profile `postgres`; bcrypt; mật khẩu có chính sách độ dài/độ khó; OTP lưu dạng băm có pepper, đếm lần sai, khóa dòng khi xác minh; phát hiện dùng lại refresh token và thu hồi cả họ token; lỗi 500 không lộ chi tiết; kiểm quyền phía server theo chủ dòng họ thật (`ClanAuthorization`), lời mời gắn đúng tài khoản; chữ ký VNPay so sánh thời gian hằng, kiểm mã merchant và số tiền, callback lệch tiền chuyển sang chờ đối soát.

## Lượt rà này chưa làm được

- Chưa kiểm thử xâm nhập/phân quyền tự động trên từng endpoint. Phần phân quyền dựa vào đọc code và các bộ chạy thật có kiểm “người ngoài bị chặn”. Trước khi mở nên có một lượt kiểm thử bảo mật độc lập.
- Chưa thử VNPay thật, email/SMS thật, đăng nhập Google, kho tệp thật (R2/S3), tải nặng và nhiều người dùng cùng lúc, khôi phục từ bản sao lưu, điện thoại.
- Chưa chạy được bộ test riêng của BE (`mvn test`, 185 tệp test): máy cloud không tải được plugin chạy test từ Maven Central. Nhóm BE nên chạy lại toàn bộ sau khi nâng Spring Boot (B3).

## Mẫu cấu hình hosting (tham khảo cho F1/F2)

Ví dụ nginx, thay `storage.example.vn` bằng origin kho tệp thật. Kiểm lại CSP trên trang thật trước khi bật chế độ chặn (có thể chạy `Content-Security-Policy-Report-Only` trước).

```nginx
server {
  listen 443 ssl;
  http2 on;
  server_name vietlineage.example.vn;
  # ssl_certificate / ssl_certificate_key: chứng chỉ thật của tên miền
  root /srv/vietlineage/dist;

  add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
  add_header X-Content-Type-Options "nosniff" always;
  add_header Referrer-Policy "strict-origin-when-cross-origin" always;
  add_header X-Frame-Options "DENY" always;
  add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;
  add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://storage.example.vn; connect-src 'self' https://storage.example.vn; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" always;

  location /api/v1/ {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto https;
  }
  # Không thêm add_header trong location: nginx sẽ bỏ các header bảo mật khai báo ở server.
  location /assets/ { expires 1y; }
  location / { try_files $uri /index.html; }
}
```

`X-Forwarded-For` chỉ có tác dụng khi BE sửa B2; hiện BE bỏ qua header này.

## Nguồn

- [PwC — Quy định mới về bảo vệ dữ liệu cá nhân (Nghị định 356/2025/NĐ-CP)](https://www.pwc.com/vn/vn/publications/legal-news-brief/20260128-new-rules-personal-data-protection.html)
- [EY Vietnam Legal Alert 03/2026 — Nghị định 356/2025/NĐ-CP](https://www.ey.com/content/dam/ey-unified-site/ey-com/vi-vn/technical/tax/documents/ey-vietnam-legal-alert-march-2026-decree-no356-2025-nd-cp-providing-detailed-guidance-for-implementation-of-personal-data-protection-law-viet.pdf)
- [Thư viện Pháp luật — Luật Thương mại điện tử 2025 (122/2025/QH15)](https://thuvienphapluat.vn/phap-luat-nha-dat/toan-van-luat-thuong-mai-dien-tu-2025-luat-so-1222025qh15-moi-nhat-ra-sao-13968.html)
- [LuatVietnam — Nghị định 248/2026/NĐ-CP hướng dẫn Luật Thương mại điện tử](https://luatvietnam.vn/tin-van-ban-moi/da-co-nghi-dinh-248-2026-nd-cp-huong-dan-thi-hanh-luat-thuong-mai-dien-tu-tu-01-7-2026-186-110111-article.html)
- [Apache Tomcat 10 — Security](https://tomcat.apache.org/security-10.html)
- [HeroDevs — Spring Boot 3.2 end of life](https://www.herodevs.com/blog-posts/spring-boot-3-2-is-end-of-life-what-that-actually-means-for-your-applications)
