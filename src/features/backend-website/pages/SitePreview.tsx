import { formatServerDateTime } from '@/features/backend-clan/model';

export type PreviewMode = 'desktop' | 'tablet' | 'mobile';
type PreviewPost = { id: number; title: string; publishedAt?: string | null };

/** The member page in miniature, drawn from what is being edited right now. */
export function SitePreview({
  clanName,
  title,
  description,
  posts,
  mode,
}: {
  clanName: string;
  title: string;
  description: string;
  posts: PreviewPost[];
  mode: PreviewMode;
}) {
  return (
    <div
      className={`api-site-preview api-site-preview--${mode}`}
      aria-label="Bản xem trước trang dòng họ"
    >
      <header>
        <strong>{clanName}</strong>
        <span>Gia phả • Sự kiện • Bài viết</span>
      </header>
      <div className="api-site-preview-hero">
        <small>TRANG DÒNG HỌ</small>
        <h3>{title.trim() || 'Tên trang dòng họ'}</h3>
        <p>{description.trim() || 'Lời giới thiệu dòng họ sẽ hiện ở đây.'}</p>
      </div>
      <div className="api-site-preview-body">
        <h4>Bài viết mới</h4>
        {posts.length ? (
          posts.slice(0, 3).map((post) => (
            <article key={post.id}>
              <strong>{post.title}</strong>
              <small>{formatServerDateTime(post.publishedAt)?.split(' · ')[0] ?? 'Đã đăng'}</small>
            </article>
          ))
        ) : (
          <p>Chưa có bài viết nào được đăng.</p>
        )}
      </div>
      <footer>Chỉ thành viên đang hoạt động của dòng họ xem được trang này.</footer>
    </div>
  );
}
