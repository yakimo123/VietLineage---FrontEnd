import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { paragraphs } from './website-text';

export type PreviewMode = 'desktop' | 'tablet' | 'mobile';
type PreviewPost = { id: number; title: string; slug?: string; publishedAt?: string | null };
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
  postHref,
}: {
  clanName: string;
  title: string;
  description: string;
  posts: PreviewPost[];
  mode: PreviewMode;
  appearance?: { logo: string; cover: string; introImage: string; sections: ReactNode };
  /** Set on the clan page itself: every post is listed and opens; the intro is read in full. */
  postHref?: (post: PreviewPost) => string;
}) {
  const live = Boolean(postHref);
  // On the clan page the banner keeps the opening paragraph; the whole intro is read below it.
  const intro = live ? paragraphs(description) : [];
  return (
    <div
      className={`api-site-preview api-site-preview--${mode}${live ? ' api-site-preview--live' : ''}`}
      aria-label={live ? undefined : 'Bản xem trước trang dòng họ'}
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
        <p>{(live ? intro[0] : description.trim()) || 'Lời giới thiệu dòng họ sẽ hiện ở đây.'}</p>
      </div>
      <div className="api-site-preview-body">
        {appearance?.introImage && (
          <img
            className="api-site-appearance-intro"
            src={appearance.introImage}
            alt="Ảnh lời giới thiệu xem trước"
          />
        )}
        {live && intro.length > 1 && (
          <section className="api-site-preview-intro" aria-label="Lời nói đầu">
            <h4>Lời nói đầu</h4>
            {intro.map((text, index) => (
              <p key={index}>{text}</p>
            ))}
          </section>
        )}
        {appearance?.sections}
        <h4>Bài viết mới</h4>
        {posts.length ? (
          (live ? posts : posts.slice(0, 3)).map((post) => {
            const facts = (
              <>
                <strong>{post.title}</strong>
                <small>
                  {formatServerDateTime(post.publishedAt)?.split(' · ')[0] ?? 'Đã đăng'}
                </small>
              </>
            );
            return (
              <article key={post.id}>
                {postHref ? <Link to={postHref(post)}>{facts}</Link> : facts}
              </article>
            );
          })
        ) : (
          <p>
            {appearance && !live
              ? 'Các bài đã đăng sẽ hiện ở đây.'
              : 'Chưa có bài viết nào được đăng.'}
          </p>
        )}
      </div>
      <footer>
        {appearance && !live
          ? 'Bản xem thử giao diện'
          : 'Chỉ thành viên đang hoạt động của dòng họ xem được trang này.'}
      </footer>
    </div>
  );
}
