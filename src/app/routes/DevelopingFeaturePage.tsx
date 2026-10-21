import { Link } from 'react-router-dom';
import { ArrowRight, Hammer, type LucideIcon } from 'lucide-react';
import { PageHeading } from '@/shared/ui';
import '@/features/backend-workspace/api-shell.css';

/**
 * A Stitch screen whose server feature does not exist yet. It stays reachable from the sidebar,
 * explains what is planned, and points to what already works — it never simulates the result.
 */
export function DevelopingFeaturePage({
  eyebrow,
  title,
  description,
  icon: Icon,
  planned,
  alternatives,
}: {
  eyebrow: string;
  title: string;
  description: string;
  icon: LucideIcon;
  planned: string[];
  alternatives: { to: string; label: string; note: string }[];
}) {
  return (
    <div className="developing-page">
      <PageHeading eyebrow={eyebrow} title={title} description={description} />
      <section className="developing-hero card" aria-labelledby="developing-title">
        <span className="developing-hero-icon" aria-hidden="true">
          <Icon size={30} />
        </span>
        <div>
          <p className="developing-badge">
            <Hammer size={14} aria-hidden="true" /> Đang hoàn thiện
          </p>
          <h2 id="developing-title">Tính năng này đang được hoàn thiện</h2>
          <p>
            Phần này chưa hoạt động nên chưa ghi nhận hay xử lý dữ liệu nào. Khi sẵn sàng, chức năng
            sẽ xuất hiện ngay tại đây.
          </p>
          <ul>
            {planned.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </section>
      {alternatives.length > 0 && (
        <section className="developing-alternatives" aria-label="Có thể dùng ngay">
          <h2>Bạn có thể dùng ngay</h2>
          <div>
            {alternatives.map((item) => (
              <Link key={item.to} to={item.to} className="card">
                <strong>{item.label}</strong>
                <small>{item.note}</small>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
