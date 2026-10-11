import { Link } from 'react-router-dom';
import { Brand } from '@/shared/ui';

export function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  return (
    <main className="legal-page">
      <Brand />
      <article className="card">
        <p className="eyebrow">Tài liệu dự thảo · Cần nhóm dự án duyệt</p>
        <h1>{kind === 'privacy' ? 'Chính sách quyền riêng tư' : 'Điều khoản sử dụng'}</h1>
        {kind === 'privacy' ? (
          <>
            <h2>Dữ liệu gia đình thuộc quyền quản lý của dòng họ</h2>
            <p>
              Hồ sơ, tư liệu và ảnh cần được người có quyền cho phép trước khi chia sẻ. Trang công
              khai chỉ trình bày thông tin đã chọn để công bố; không tự động hiển thị hồ sơ riêng tư
              hoặc thông tin liên hệ.
            </p>
            <h2>Chế độ phát triển</h2>
            <p>
              Khi dùng dữ liệu mẫu, thay đổi được lưu trên trình duyệt. Ảnh tải lên để xem thử không
              được tự động gửi đến nhà cung cấp AI. Không nhập thông tin thật hoặc mật khẩu quan
              trọng khi thử nghiệm.
            </p>
            <h2>Triển khai chính thức</h2>
            <p>
              Nhóm cần công bố đơn vị vận hành, thời hạn lưu trữ, cách yêu cầu sửa/xóa dữ liệu và
              thông tin liên hệ trước khi vận hành thật.
            </p>
          </>
        ) : (
          <>
            <h2>Thông tin chính xác, nguồn tư liệu rõ ràng</h2>
            <p>
              Chỉ thêm nội dung bạn có quyền cung cấp. Các đề xuất thay đổi gia phả cần nguồn chứng
              minh và được người có thẩm quyền xem xét; việc gửi đề xuất không tự động thay đổi dữ
              liệu chính thức.
            </p>
            <h2>Tôn trọng gia đình và quyền riêng tư</h2>
            <p>
              Không chia sẻ hồ sơ hoặc tư liệu của người khác khi chưa được phép. Quyền truy cập và
              vai trò trong dòng họ sẽ được backend xác minh khi tích hợp.
            </p>
            <h2>Bản phát triển</h2>
            <p>
              Đây là nội dung dự thảo phục vụ đồ án, chưa phải điều khoản pháp lý đã ban hành. Thanh
              toán, gửi email, OAuth và xử lý AI thật chỉ hoạt động sau khi tích hợp dịch vụ.
            </p>
          </>
        )}
        <Link className="button button-secondary" to="/register">
          Quay lại tạo tài khoản
        </Link>
      </article>
    </main>
  );
}
