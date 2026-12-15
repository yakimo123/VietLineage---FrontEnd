import { ClanIntroArtwork } from './ClanIntroArtwork';
import { formatServerDateTime } from '@/features/backend-clan/model';

export type PreviewMode = 'desktop' | 'tablet' | 'mobile';
type PreviewPost = { id: number; title: string; publishedAt?: string | null };
const menuItems = ['Trang chủ', 'Phả đồ', 'Sự kiện', 'Bài viết', 'Album'];

/**
 * The member page in miniature, aligned 1-to-1 with `/website`: themed header plaque, navigation
 * bar, two-column introduction with themed artwork, latest news, upcoming events strip and footer.
 */
export function SitePreview({
  clanName,
  title,
  description,
  posts,
  mode,
  sample = false,
}: {
  clanName: string;
  title: string;
  description: string;
  posts: PreviewPost[];
  mode: PreviewMode;
  /** A theme sample in the theme picker, not the clan's own page being edited. */
  sample?: boolean;
}) {
  return (
    <div
      className={`api-site-preview api-site-preview--${mode}`}
      aria-label="Bản xem trước trang dòng họ"
    >
      <header>
        <strong>{clanName}</strong>
        <span className="api-site-preview-menu">
          {menuItems.map((item, index) => (
            <span key={item} className={index === 0 ? 'is-current' : undefined}>
              {item}
            </span>
          ))}
        </span>
      </header>
      <div className="api-site-preview-hero">
        <small>TRANG DÒNG HỌ</small>
        <h3>{title.trim() || 'Tên trang dòng họ'}</h3>
        <span className="api-site-preview-corners" aria-hidden="true" />
      </div>
      <div className="api-site-preview-body">
        <div className="api-site-preview-intro">
          <ClanIntroArtwork />
          <div className="api-site-preview-intro-copy">
            <h4>Lời nói đầu</h4>
            <p>{description.trim() || 'Lời giới thiệu dòng họ sẽ hiện ở đây.'}</p>
            <span className="api-site-preview-cta">Xem cây gia phả</span>
          </div>
        </div>
        <h4>Tin tức dòng họ</h4>
        {posts.length ? (
          <div className="api-site-preview-posts">
            {posts.slice(0, 2).map((post) => (
              <article key={post.id}>
                <small>
                  {formatServerDateTime(post.publishedAt, 'utc')?.split(' · ')[0] ?? 'Đã đăng'}
                </small>
                <strong>{post.title}</strong>
              </article>
            ))}
          </div>
        ) : (
          <p className="api-site-preview-empty">
            {sample ? 'Các bài đã đăng sẽ hiện ở đây.' : 'Chưa có bài viết nào được đăng.'}
          </p>
        )}
        <div className="api-site-preview-events">
          <h4>Sự kiện sắp tới</h4>
          <span>Lịch giỗ chạp và họp mặt đã công bố sẽ tự động hiển thị tại đây.</span>
        </div>
      </div>
      <footer>
        <strong>{title.trim() || clanName}</strong>
        <span>
          {sample
            ? 'Bản xem trước mẫu giao diện'
            : 'Chỉ thành viên đang hoạt động của dòng họ xem được trang này.'}
        </span>
      </footer>
    </div>
  );
}
