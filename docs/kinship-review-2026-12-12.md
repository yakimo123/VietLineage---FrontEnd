# Rà soát xưng hô — 12/12/2026

Mục 5 trong góp ý của hội đồng là rà lại cách xưng hô mà hệ thống đưa ra. Tài liệu này ghi cách thử, kết quả theo từng miền, chỗ FE đã sửa và chỗ cần BE (Phong) sửa.

## Cách thử

- Dựng một gia đình hư cấu "Họ Phạm (thử xưng hô)" gồm 57 người trên H2 riêng (BE `44b5c34`, tài khoản giả). Gia đình có:
  - 5 đời bên nội: kỵ, cụ, ông bà, cha mẹ, con cháu;
  - bên ngoại: cụ, ông bà, cậu, dì;
  - anh chị em ruột và vợ chồng của họ;
  - nhà vợ;
  - anh chị em họ con bác, con chú, con cậu, con cô.
- Hỏi BE 61 cặp người, với 4 cách cài đặt: Bắc, Trung, Nam (gọi theo vai cha mẹ, người nhỏ là "cháu"), và Bắc gọi theo tuổi, người nhỏ là "con". Tổng 244 lượt, không lượt nào lỗi.
- Đưa câu trả lời của BE qua hàm hiển thị của FE (`readableKinship`), để xem đúng chữ người dùng đọc trên màn.
- Người sinh trước 1940 được ghi là đã mất. Vì vậy nhiều cặp đi qua một cuộc hôn nhân có người đã mất, giống cây thật nhiều đời.

## Đúng theo cách gọi thường dùng

| Quan hệ                   | Bắc                                      | Trung                          | Nam                              |
| ------------------------- | ---------------------------------------- | ------------------------------ | -------------------------------- |
| Cha mẹ, ông bà            | cha, mẹ, ông nội, bà ngoại…              | như Bắc                        | như Bắc                          |
| Cụ, kỵ                    | cụ ông nội, kỵ ông nội                   | như Bắc                        | ông cố nội, ông sơ nội           |
| Từ 5 đời trở lên          | tổ tiên bên nội; "tổ tiên cách 6 thế hệ" | như Bắc                        | như Bắc                          |
| Con cháu                  | con, cháu, chắt, chút, chít              | như Bắc                        | như Bắc                          |
| Anh chị của cha mẹ        | bác (cả bên nội và bên ngoại)            | bác (anh của cha), cô, cậu, dì | như Trung                        |
| Em của cha mẹ             | chú, cô, cậu, dì                         | như Bắc                        | như Bắc                          |
| Vợ, chồng của chú bác cậu | thím, bác, mợ                            | thím, mợ                       | thím, mợ                         |
| Chồng của cô, dì          | chú (em), bác (chị)                      | **chưa có, xem mục B1**        | dượng                            |
| Anh chị em của ông bà     | ông bác, ông chú, bà cô, ông cậu         | như Bắc                        | như Bắc                          |
| Cha mẹ chồng, cha mẹ vợ   | bố chồng, mẹ chồng, bố vợ, mẹ vợ         | ba chồng, mẹ chồng, ba vợ      | ba chồng, má chồng, ba vợ, má vợ |
| Con dâu, con rể, cháu dâu | con dâu, con rể, cháu dâu                | như Bắc                        | như Bắc                          |

Anh chị em họ cũng đúng ở cả hai cách:

- Gọi theo vai cha mẹ: con bác là anh dù nhỏ tuổi hơn, con chú là em dù lớn tuổi hơn.
- Gọi theo tuổi: đổi theo năm sinh.

Cài đặt "người nhỏ là con" đổi đúng "cháu" thành "con".

## FE đã sửa (chưa commit)

1. **Anh chị em dâu rể hiện bằng câu mô tả.**
   - Trước: "Minh gọi Dâu là vợ của anh", "Dâu gọi Minh là em của chồng".
   - Nay hiện từ quen dùng: chị dâu, em dâu, anh rể, em rể, anh chồng, chị chồng, em chồng, anh vợ, chị vợ, em vợ.
   - Ô "Mặc định" của các mục này trong Cài đặt → Xưng hô riêng cũng đổi theo cho khớp.
   - Mục khác dài hơn (ví dụ "ông ngoại của chồng") giữ nguyên chữ BE.
2. **Người góa vẫn bị gắn "(theo quan hệ trước đây)".**
   - BE coi một cuộc hôn nhân là "quan hệ lịch sử" khi có người đã mất. Vì vậy thím có chồng đã mất hiện "thím (theo quan hệ trước đây)", và chính người cháu cũng bị gọi "cháu (theo quan hệ trước đây)".
   - Theo phong tục, cách gọi không đổi khi người kia mất. Chỉ ly hôn, hủy hôn hay chấm dứt hôn nhân mới đổi.
   - FE nay xem từng mối hôn nhân trên đường nối. Chỉ khi lý do duy nhất là có người mất thì FE bỏ chữ "(theo quan hệ trước đây)".
   - Ly hôn, hủy hôn, kết thúc, có ngày kết thúc, hoặc thiếu dữ liệu đường nối thì vẫn giữ chữ cũ.
   - Áp dụng ở trang Tra xưng hô, thanh tra xưng hô trên cây và cây trên website dòng họ.
3. **Nhãn chênh đời dễ hiểu ngược.**
   - Trước: "Đời 3 → Đời 4 (trên 1 bậc)". Đọc theo mũi tên thì người thứ hai thấp hơn, nhưng chữ lại là "trên".
   - Nay: "Đời 3 → Đời 4 (xuống 1 đời)", "Đời 5 → Đời 3 (lên 2 đời)", hoặc "Cùng Đời 2".

Kiểm tra:

- unit: thêm 17 ca, gồm 2 ca sửa lại cho cách hiện mới;
- Playwright: thêm 2 ca dùng dữ liệu ghi sẵn (người anh đã mất, vợ còn sống). Hai ca đỏ trên code cũ và xanh sau khi sửa;
- chạy thật trên H2 ở màn 1280×720.

## Cần BE sửa (gửi Phong)

- **B1. Miền Trung chưa có từ cho chồng của cô và chồng của dì.**
  - BE để trống để gia đình tự chọn, nên màn hiện câu đường nối "chồng của con của ông nội", chiều ngược là "con của con của cha của vợ".
  - Đề nghị: mặc định "dượng" (nhiều nơi miền Trung dùng), gia đình vẫn sửa được.
  - Trước khi BE sửa, quản trị viên đặt được trong Cài đặt dòng họ → Xưng hô riêng → "Chồng của chị/em gái cha/mẹ".
- **B2. Hôn nhân có người mất bị coi là "quan hệ lịch sử" trong cách gọi.**
  - Đề nghị: chỉ thêm "(quan hệ lịch sử)" vào `fromCallsTo`/`toCallsFrom` khi DIVORCED, ANNULLED, ENDED hoặc có ngày kết thúc. Phần mô tả vẫn có thể giữ.
  - Web đã tự xử lý ở FE; app mobile vẫn hiện chữ của BE.
- **B3. Bộ Bắc gọi cha là "cha" nhưng gọi cha chồng là "bố chồng"; bộ Nam gọi "cha, mẹ" nhưng "ba chồng, má chồng".**
  - Đề nghị đổi theo miền: Bắc "bố, mẹ"; Nam "ba, má"; Trung "ba, mẹ" (hoặc để gia đình chọn).
- **B4. Anh chị em dâu rể đang trả câu mô tả ("vợ của anh").**
  - Đề nghị trả "chị dâu, anh rể…" như mục FE 1, để mobile cũng hiện đúng. Khi BE đổi, phần đổi chữ ở FE không còn tác dụng nhưng cũng không gây lỗi.
- **B5 (nhẹ).** Bắc "cụ ông nội", "kỵ ông nội" nghe hơi lạ; thường nói "cụ nội", "cụ kỵ". Không bắt buộc.

## Tệp thử (ngoài repo)

- Script dựng gia đình và hỏi BE: `CAP/VietLineage-Plan-2026-12-10/h2/kinship-family.mjs`. Bật H2 bằng `Start-H2.ps1` rồi chạy `node kinship-family.mjs <tệp kết quả .json>`.
- Script nạp 3 họ mẫu 6–10 đời: `seed-sample.mjs` cùng thư mục, `node seed-sample.mjs <thư mục có tệp .xlsx>`.
