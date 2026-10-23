import { useLayoutEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  GitFork,
  LayoutTemplate,
  PenLine,
} from 'lucide-react';
import { EmptyState, PageHeading } from '@/shared/ui';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { formatServerDateTime } from '@/features/backend-clan/model';
import {
  isMissing,
  useSiteContent,
  useSitePost,
  useSitePostIntent,
  useSitePosts,
} from '../queries';
import { intentProps } from '@/shared/lib/intent';
import { ScreenTransition, Shared, sharedName } from '@/shared/lib/shared-transition';
import { paragraphs, readingMinutes, summaryOf } from './website-text';
import './api-website.css';

const dateOnly = (value?: string | null) => formatServerDateTime(value)?.split(' · ')[0];

/** The clan page as members read it: introduction, then posts; `?post=` opens one post. */
export function ApiWebsitePage() {
  const { clan, clanId, isOwner } = useActiveClan();
  const [params] = useSearchParams();
  const slug = params.get('post');
  const site = useSiteContent(clanId);
  const posts = useSitePosts(clanId, Boolean(site.data));
  const warm = useSitePostIntent(clanId);
  if (site.isPending)
    return <WorkspaceSkeleton rows={4} variant="cards" label="Đang mở trang dòng họ…" />;
  if (site.isError)
    return (
      <div className="api-page">
        <PageHeading eyebrow="TRANG DÒNG HỌ" title={clan.name} />
        <WorkspaceProblem
          error={site.error}
          scope="trang dòng họ"
          retry={() => void site.refetch()}
        />
      </div>
    );
  if (!site.data)
    return (
      <div className="api-page">
        <PageHeading eyebrow="TRANG DÒNG HỌ" title={clan.name} />
        <section className="card">
          <EmptyState
            title="Trang dòng họ chưa được xuất bản"
            description={
              isOwner
                ? 'Viết lời giới thiệu, đăng vài bài viết rồi xuất bản để cả dòng họ cùng đọc.'
                : 'Khi ban quản trị xuất bản trang, lời giới thiệu và bài viết của dòng họ sẽ hiện ở đây.'
            }
            action={
              isOwner ? (
                <Link className="button button-primary" to="/administration/public-page">
                  <LayoutTemplate size={16} aria-hidden="true" />
                  Soạn trang dòng họ
                </Link>
              ) : (
                <Link className="button button-secondary" to="/tree">
                  <GitFork size={16} aria-hidden="true" />
                  Xem cây gia phả
                </Link>
              )
            }
          />
        </section>
      </div>
    );
  // The page and an article read like two screens: the one left fades out under the other.
  if (slug)
    return (
      <ScreenTransition key={`post:${slug}`}>
        <PostReader clanId={clanId} slug={slug} />
      </ScreenTransition>
    );
  const list = posts.data?.pages.flatMap((page) => page.content) ?? [];
  return (
    <ScreenTransition key="page">
      <div className="api-site">
        <section className="api-site-hero">
          <img src="/assets/stitch-hero-temple.jpg" alt="" fetchPriority="high" />
          <div className="api-site-couplet" aria-hidden="true">
            Tổ tông công đức thiên niên thịnh
          </div>
          <div className="api-site-hero-inner">
            <small>TRANG DÒNG HỌ · {clan.name.toLocaleUpperCase('vi')}</small>
            <h1>{site.data.title}</h1>
            <p>{site.data.description}</p>
            <div className="inline-actions">
              <a className="button button-primary" href="#bai-viet">
                <BookOpen size={17} aria-hidden="true" />
                Đọc bài viết
              </a>
              <Link className="button button-secondary" to="/tree">
                <GitFork size={17} aria-hidden="true" />
                Xem cây gia phả
              </Link>
              {isOwner && (
                <Link className="button button-secondary" to="/administration/public-page">
                  <PenLine size={17} aria-hidden="true" />
                  Chỉnh sửa trang
                </Link>
              )}
            </div>
          </div>
          <div className="api-site-couplet" aria-hidden="true">
            Tử tôn hiếu kính vạn đại vinh
          </div>
        </section>
        <section id="bai-viet" className="api-site-section" aria-labelledby="site-posts-title">
          <div className="api-site-section-heading">
            <div>
              <p className="eyebrow">NHỊP SỐNG DÒNG HỌ</p>
              <h2 id="site-posts-title">Bài viết của dòng họ</h2>
            </div>
            <Link className="text-link" to="/events">
              <CalendarDays size={16} aria-hidden="true" />
              Lịch sự kiện sắp tới
            </Link>
          </div>
          {posts.isPending ? (
            <WorkspaceSkeleton rows={3} variant="cards" label="Đang tải bài viết…" />
          ) : posts.isError ? (
            <WorkspaceProblem
              error={posts.error}
              scope="bài viết"
              compact
              retry={() => void posts.refetch()}
            />
          ) : list.length ? (
            <div className="api-site-posts">
              {list.map((post, index) => (
                <Link
                  key={post.slug}
                  className="api-site-post-card"
                  style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
                  to={`/website?post=${encodeURIComponent(post.slug)}`}
                  {...intentProps(() => warm(post.slug))}
                >
                  <small>{dateOnly(post.publishedAt) ?? 'Bài viết'}</small>
                  <h3>
                    <Shared name={sharedName.post(post.slug)}>
                      <span className="vt-text">{post.title}</span>
                    </Shared>
                  </h3>
                  {summaryOf(post.excerpt) && <p>{summaryOf(post.excerpt)}</p>}
                  <span>
                    Đọc bài
                    <ArrowRight size={15} aria-hidden="true" />
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <section className="card">
              <EmptyState
                title="Chưa có bài viết nào"
                description={
                  isOwner
                    ? 'Đăng bài đầu tiên ở mục Trang dòng họ trong khu quản trị.'
                    : 'Ban quản trị chưa đăng bài viết nào. Hãy quay lại sau nhé.'
                }
              />
            </section>
          )}
          {posts.hasNextPage && (
            <button
              type="button"
              className="button button-secondary"
              disabled={posts.isFetchingNextPage}
              onClick={() => void posts.fetchNextPage()}
            >
              {posts.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm bài viết'}
            </button>
          )}
        </section>
      </div>
    </ScreenTransition>
  );
}

function PostReader({ clanId, slug }: { clanId: number; slug: string }) {
  const post = useSitePost(clanId, slug);
  // Before the new screen is pictured (view transitions), so the title lands where it stays.
  useLayoutEffect(() => {
    window.scrollTo({ top: 0 });
  }, [slug]);
  return (
    <article className="card api-site-article">
      <Link className="text-link" to="/website">
        <ArrowLeft size={16} aria-hidden="true" />
        Trang dòng họ
      </Link>
      {post.isPending ? (
        <WorkspaceSkeleton rows={4} label="Đang mở bài viết…" />
      ) : post.isError ? (
        isMissing(post.error) ? (
          <EmptyState
            title="Bài viết không còn hiển thị"
            description="Bài có thể đã được ẩn để chỉnh sửa hoặc đã bị gỡ. Hãy xem các bài khác của dòng họ."
            action={
              <Link className="button button-secondary" to="/website">
                Về trang dòng họ
              </Link>
            }
          />
        ) : (
          <WorkspaceProblem error={post.error} scope="bài viết" retry={() => void post.refetch()} />
        )
      ) : (
        <>
          <header>
            <small>
              {dateOnly(post.data.publishedAt) ?? 'Bài viết'} · {readingMinutes(post.data.content)}{' '}
              phút đọc
            </small>
            <h1>
              <Shared name={sharedName.post(slug)}>
                <span className="vt-text">{post.data.title}</span>
              </Shared>
            </h1>
            {post.data.excerpt?.trim() && <p className="api-site-lead">{post.data.excerpt}</p>}
          </header>
          <div className="api-site-article-body">
            {paragraphs(post.data.content).map((text, index) => (
              <p key={index}>{text}</p>
            ))}
          </div>
          <footer>
            <span>Bài viết đăng trên trang dòng họ.</span>
            <Link className="text-link" to="/website">
              Xem các bài khác
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </footer>
        </>
      )}
    </article>
  );
}
