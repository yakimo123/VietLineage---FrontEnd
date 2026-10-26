import { Images, Sparkles } from 'lucide-react';
import { DevelopingFeaturePage } from './DevelopingFeaturePage';

export function ApiHeritagePage() {
  return (
    <DevelopingFeaturePage
      eyebrow="THƯ VIỆN DI SẢN"
      title="Thư viện di sản"
      description="Nơi lưu giữ ảnh, tài liệu và kỷ vật số của dòng họ."
      icon={Images}
      planned={[
        'Album ảnh và tài liệu dùng chung của dòng họ, phân quyền theo thành viên.',
        'Gắn tư liệu với hồ sơ thành viên và sự kiện.',
        'Phục hồi ảnh tổ tiên bằng AI khi dịch vụ được kết nối.',
      ]}
      alternatives={[
        {
          to: '/events',
          label: 'Ảnh của từng sự kiện',
          note: 'Xem ảnh trong các sự kiện của dòng họ.',
        },
        {
          to: '/family-records',
          label: 'Nguồn tư liệu gia phả',
          note: 'Ghi và tra cứu nguồn tư liệu cho hồ sơ, quan hệ.',
        },
      ]}
    />
  );
}

export function ApiRestorationPage() {
  return (
    <DevelopingFeaturePage
      eyebrow="THƯ VIỆN DI SẢN"
      title="Phục hồi ảnh AI"
      description="Làm rõ ảnh cũ của tổ tiên với sự đồng ý của dòng họ."
      icon={Sparkles}
      planned={[
        'Gửi ảnh cũ để phục hồi, có xác nhận đồng ý và xem trước kết quả.',
        'Lưu bản gốc và bản phục hồi tách biệt, có ghi chú nguồn.',
      ]}
      alternatives={[
        { to: '/heritage', label: 'Thư viện di sản', note: 'Xem kế hoạch của thư viện.' },
      ]}
    />
  );
}
