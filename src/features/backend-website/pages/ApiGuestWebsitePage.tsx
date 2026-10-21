import { useEffect } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Hammer,
  Home,
  LockKeyhole,
  LogIn,
  SearchX,
} from 'lucide-react';
import { EmptyState } from '@/shared/ui';
import { ApiGuestLayout } from '@/features/backend-common/ApiGuestLayout';
import { ApiError, isUnavailableFeature } from '@/shared/api/client';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { backendWebsiteRepository as repository } from '../repository';
import { paragraphs, readingMinutes, summaryOf } from './website-text';
import './api-website.css';

const dateOnly = (value?: string | null) => formatServerDateTime(value)?.split(' · ')[0];
const memberLogin = `/login?returnTo=${encodeURIComponent('/website')}`;

/** Why a guest cannot read the page, in plain words, with a way forward. */
function GuestState({ error, retry }: { error: unknown; retry: () => void }) {
  const closed = isUnavailableFeature(error);
  const missing = error instanceof ApiError && error.status === 404;
  const members = error instanceof ApiError && (error.status === 401 || error.status === 403);
  if (!closed && !missing && !members)
    return <WorkspaceProblem error={error} scope="trang dòng họ" retry={retry} />;
  const Icon = closed ? Hammer : missing ? SearchX : LockKeyhole;
  return (
    <section className="card api-guest-state">
      <span className="api-guest-state-icon" aria-hidden="true">
        <Icon size={26} />
      </span>
      <p className="eyebrow">TRANG DÒNG HỌ</p>
      <h1>
        {closed
          ? 'Trang dòng họ chưa mở cho khách'
          : missing
            ? 'Không tìm thấy trang dòng họ'
            : 'Trang này chỉ dành cho thành viên'}
      </h1>
      <p>
        {closed
          ? 'Chia sẻ trang dòng họ ra bên ngoài đang được hoàn thiện. Nếu bạn là thành viên, hãy đăng nhập để đọc trang và bài viết của dòng họ.'
          : missing
            ? 'Đường dẫn có thể đã thay đổi, hoặc dòng họ chưa xuất bản trang của mình.'
            : 'Hãy đăng nhập bằng tài khoản thành viên của dòng họ để đọc tiếp.'}
      </p>
      <div className="inline-actions">
        <Link className="button button-primary" to={memberLogin}>
          <LogIn size={17} aria-hidden="true" />
          Đăng nhập để xem
        </Link>
        <Link className="button button-secondary" to="/">
          <Home size={17} aria-hidden="true" />
          Về trang chủ
        </Link>
      </div>
    </section>
  );
}

/**
 * A clan page opened from a shared link, without signing in. It shows what the server lets a
 * guest read and explains plainly when sharing is not open yet; nothing is filled with samples.
 */
export function ApiGuestWebsitePage() {
  const { familySlug = '' } = useParams();
  const [params] = useSearchParams();
  const postSlug = params.get('post');
  const site = useQuery({
    queryKey: ['guest-site', familySlug],
    queryFn: ({ signal }) => repository.publicSite(familySlug, undefined, signal),
    retry: false,
    staleTime: 30_000,
  });
  const posts = useInfiniteQuery({
    queryKey: ['guest-site-posts', familySlug],
    queryFn: ({ pageParam, signal }) =>
      repository.publicPosts(familySlug, pageParam, undefined, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    enabled: site.isSuccess && !postSlug,
    retry: false,
  });
  const post = useQuery({
    queryKey: ['guest-site-post', familySlug, postSlug],
    queryFn: ({ signal }) => repository.publicPost(familySlug, postSlug!, undefined, signal),
    enabled: site.isSuccess && Boolean(postSlug),
    retry: false,
  });
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [postSlug]);
  const base = `/families/${encodeURIComponent(familySlug)}`;
  const list = posts.data?.pages.flatMap((page) => page.content) ?? [];
  return (
    <ApiGuestLayout loginTo={memberLogin}>
      {site.isPending ? (
        <WorkspaceSkeleton rows={4} variant="cards" label="Đang mở trang dòng họ…" />
      ) : site.isError ? (
        <GuestState error={site.error} retry={() => void site.refetch()} />
      ) : postSlug ? (
        <article className="card api-site-article">
          <Link className="text-link" to={base}>
            <ArrowLeft size={16} aria-hidden="true" />
            {site.data.title}
          </Link>
          {post.isPending ? (
            <WorkspaceSkeleton rows={4} label="Đang mở bài viết…" />
          ) : post.isError ? (
            <EmptyState
              title="Bài viết không còn hiển thị"
              description="Bài có thể đã được ẩn hoặc gỡ. Hãy xem các bài khác của dòng họ."
              action={
                <Link className="button button-secondary" to={base}>
                  Về trang dòng họ
                </Link>
              }
            />
          ) : (
            <>
              <header>
                <small>
                  {dateOnly(post.data.publishedAt) ?? 'Bài viết'} ·{' '}
                  {readingMinutes(post.data.content)} phút đọc
                </small>
                <h1>{post.data.title}</h1>
                {post.data.excerpt?.trim() && <p className="api-site-lead">{post.data.excerpt}</p>}
              </header>
              <div className="api-site-article-body">
                {paragraphs(post.data.content).map((text, index) => (
                  <p key={index}>{text}</p>
                ))}
              </div>
            </>
          )}
        </article>
      ) : (
        <div className="api-site">
          <section className="api-site-hero">
            <img src="/assets/stitch-hero-temple.jpg" alt="" fetchPriority="high" />
            <div className="api-site-couplet" aria-hidden="true">
              Tổ tông công đức thiên niên thịnh
            </div>
            <div className="api-site-hero-inner">
              <small>TRANG DÒNG HỌ</small>
              <h1>{site.data.title}</h1>
              <p>{site.data.description}</p>
              <div className="inline-actions">
                <a className="button button-primary" href="#bai-viet">
                  <BookOpen size={17} aria-hidden="true" />
                  Đọc bài viết
                </a>
              </div>
            </div>
            <div className="api-site-couplet" aria-hidden="true">
              Tử tôn hiếu kính vạn đại vinh
            </div>
          </section>
          <section id="bai-viet" className="api-site-section" aria-labelledby="guest-posts">
            <div className="api-site-section-heading">
              <div>
                <p className="eyebrow">NHỊP SỐNG DÒNG HỌ</p>
                <h2 id="guest-posts">Bài viết của dòng họ</h2>
              </div>
            </div>
            {posts.isPending ? (
              <WorkspaceSkeleton rows={3} variant="cards" label="Đang tải bài viết…" />
            ) : posts.isError && !list.length ? (
              <WorkspaceProblem
                error={posts.error}
                scope="bài viết"
                retry={() => void posts.refetch()}
                compact
              />
            ) : list.length ? (
              <div className="api-site-posts">
                {list.map((item, index) => (
                  <Link
                    key={item.slug}
                    className="api-site-post-card"
                    style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
                    to={`${base}?post=${encodeURIComponent(item.slug)}`}
                  >
                    <small>{dateOnly(item.publishedAt) ?? 'Bài viết'}</small>
                    <h3>{item.title}</h3>
                    {summaryOf(item.excerpt) && <p>{summaryOf(item.excerpt)}</p>}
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
                  description="Dòng họ chưa chia sẻ bài viết nào. Hãy quay lại sau nhé."
                />
              </section>
            )}
            {list.length > 0 && posts.isFetchNextPageError && (
              <WorkspaceProblem
                error={posts.error}
                title="Chưa tải được các bài tiếp theo"
                scope="bài viết"
                retry={() => void posts.fetchNextPage()}
                compact
              />
            )}
            {list.length > 0 && posts.hasNextPage && !posts.isFetchNextPageError && (
              <div className="inline-actions">
                <button
                  className="button button-secondary"
                  disabled={posts.isFetchingNextPage}
                  onClick={() => void posts.fetchNextPage()}
                >
                  {posts.isFetchingNextPage ? 'Đang tải bài viết…' : 'Xem thêm bài viết'}
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </ApiGuestLayout>
  );
}
