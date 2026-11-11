import type { ReactNode } from 'react';
import { formatServerDateTime } from '@/features/backend-clan/model';

export type PreviewMode = 'desktop' | 'tablet' | 'mobile';
type PreviewPost = { id: number; title: string; publishedAt?: string | null };
// Separate items so a website theme can frame each one; the plain look draws the dots in CSS.
const menuItems = ['Gia phả', 'Sự kiện', 'Bài viết'];

/** The member page in miniature, drawn from what is being edited right now. */
export function SitePreview({
  clanName,
  title,
  description,
  posts,
  mode,
  appearance,
}: {
  clanName: string;
  title: string;
  description: string;
  posts: PreviewPost[];
  mode: PreviewMode;
  appearance?: { logo: string; cover: string; introImage: string; sections: ReactNode };
}) {
  return (
    <div
      className={`api-site-preview api-site-preview--${mode}`}
      aria-label="Bản xem trước trang dòng họ"
    >
      <header>
        <strong>
          {appearance?.logo && (
            <img
              className="api-site-appearance-logo"
              src={appearance.logo}
              alt="Logo dòng họ xem trước"
            />
          )}
          {clanName}
        </strong>
        <span className="api-site-preview-menu">
          {menuItems.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </span>
      </header>
      <div className="api-site-preview-hero">
        {appearance?.cover && (
          <img
            className="api-site-appearance-cover"
            src={appearance.cover}
            alt="Ảnh bìa xem trước"
          />
        )}
        <small>TRANG DÒNG HỌ</small>
        <h3>{title.trim() || 'Tên trang dòng họ'}</h3>
        <p>{description.trim() || 'Lời giới thiệu dòng họ sẽ hiện ở đây.'}</p>
      </div>
      <div className="api-site-preview-body">
        {appearance?.introImage && (
          <img
            className="api-site-appearance-intro"
            src={appearance.introImage}
            alt="Ảnh lời giới thiệu xem trước"
          />
        )}
        {appearance?.sections}
        <h4>Bài viết mới</h4>
        {posts.length ? (
          posts.slice(0, 3).map((post) => (
            <article key={post.id}>
              <strong>{post.title}</strong>
              <small>{formatServerDateTime(post.publishedAt)?.split(' · ')[0] ?? 'Đã đăng'}</small>
            </article>
          ))
        ) : (
          <p>{appearance ? 'Các bài đã đăng sẽ hiện ở đây.' : 'Chưa có bài viết nào được đăng.'}</p>
        )}
      </div>
      <footer>
        {appearance
          ? 'Bản xem thử giao diện'
          : 'Chỉ thành viên đang hoạt động của dòng họ xem được trang này.'}
      </footer>
    </div>
  );
}
