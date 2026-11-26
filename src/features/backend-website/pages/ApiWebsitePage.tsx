import { useLayoutEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  GitFork,
  LayoutTemplate,
  MapPin,
  PenLine,
} from 'lucide-react';
import { EmptyState, PageHeading } from '@/shared/ui';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { eventDateParts, eventWeekday, vietnamWallClock } from '@/features/backend-events/model';
import {
  daysLeftLabel,
  eventTypeLabels,
  timeRangeLabel,
} from '@/features/backend-events/pages/event-facts';
import {
  useEventIntent,
  useLocations,
  useUpcomingEvents,
} from '@/features/backend-events/pages/queries';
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
import { ownLayoutThemes, themeLook } from '../model';
import { SitePreview } from './SitePreview';
import { SiteStage } from './SiteStage';
import './api-website.css';

const dateOnly = (value?: string | null) => formatServerDateTime(value)?.split(' · ')[0];
const pad = (value: number) => String(value).padStart(2, '0');
/** Under the heading while the page cannot be shown yet (not published, or not loaded). */
const sitePurpose = 'Đọc lời giới thiệu và bài viết chung của dòng họ.';

/**
 * The clan page as members read it, laid out like a clan home page: the title on a scroll plaque
 * between two dragons, a menu, the introduction, news, the next events, and a footer. `?post=`
 * opens one post.
 */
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
        <PageHeading eyebrow="TRANG DÒNG HỌ" title={clan.name} description={sitePurpose} />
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
        <PageHeading eyebrow="TRANG DÒNG HỌ" title={clan.name} description={sitePurpose} />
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
                <Link className="button button-primary" to="/website/edit">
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
  // Both sit on the same stage, so the full screen stays while a post is read.
  if (slug)
    return (
      <SiteStage screen={slug}>
        <ScreenTransition key={`post:${slug}`}>
          <PostReader clanId={clanId} slug={slug} />
        </ScreenTransition>
      </SiteStage>
    );
  const list = posts.data?.pages.flatMap((page) => page.content) ?? [];
  // A theme the owner chose (BE 72f2062) draws the page in that look; DEFAULT keeps this layout.
  const look = ownLayoutThemes.has(site.data.theme) ? null : themeLook(site.data.theme);
  if (look)
    return (
      <SiteStage screen="">
        <ScreenTransition key={`page:${look}`}>
          <div className={`api-site-appearance-canvas api-site-themed is-${look}`} id="trang-chu">
            <SitePreview
              clanName={clan.name}
              title={site.data.title}
              description={site.data.description}
              posts={list.map((post, index) => ({ ...post, id: index }))}
              mode="desktop"
              postHref={(post) => `/website?post=${encodeURIComponent(post.slug ?? '')}`}
              appearance={{
                logo: '',
                cover: '',
                introImage: '',
                sections: <UpcomingEvents clanId={clanId} />,
              }}
            />
            {posts.isError && (
              <WorkspaceProblem
                error={posts.error}
                scope="bài viết"
                compact
                retry={() => void posts.refetch()}
              />
            )}
            <div className="inline-actions api-site-themed-actions">
              <Link className="button button-primary" to="/tree">
                <GitFork size={17} aria-hidden="true" />
                Xem cây gia phả
              </Link>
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
              {isOwner && (
                <Link className="button button-secondary" to="/website/edit">
                  <PenLine size={17} aria-hidden="true" />
                  Chỉnh sửa trang
                </Link>
              )}
            </div>
          </div>
        </ScreenTransition>
      </SiteStage>
    );
  return (
    <SiteStage screen="">
      <ScreenTransition key="page">
        <div className="api-clan-site" id="trang-chu">
          <header className="api-clan-site-head">
            <div className="api-clan-site-banner">
              <p className="api-clan-site-caption">
                TRANG DÒNG HỌ · {clan.name.toLocaleUpperCase('vi')}
              </p>
              <h1 className="api-clan-site-plaque">{site.data.title}</h1>
            </div>
            <nav className="api-clan-site-menu" aria-label="Mục trang dòng họ">
              <a href="#trang-chu" aria-current="page">
                Trang chủ
              </a>
              <Link to="/tree">Phả đồ</Link>
              <a href="#su-kien">Sự kiện</a>
              <a href="#bai-viet">Bài viết</a>
            </nav>
          </header>
          <section className="api-clan-site-intro" aria-labelledby="site-intro-title">
            {/* The server keeps no picture for the clan page, so a VietLineage photo stands in. */}
            <figure>
              <img src="/assets/stitch-hero-temple.jpg" alt="" fetchPriority="high" />
              <figcaption>Ảnh minh họa</figcaption>
            </figure>
            <div className="api-clan-site-intro-text">
              <h2 id="site-intro-title" className="api-clan-site-ribbon">
                Lời nói đầu
              </h2>
              {paragraphs(site.data.description).map((text, index) => (
                <p key={index}>{text}</p>
              ))}
              <div className="inline-actions">
                <Link className="button button-primary" to="/tree">
                  <GitFork size={17} aria-hidden="true" />
                  Xem cây gia phả
                </Link>
                {isOwner && (
                  <Link className="button button-secondary" to="/website/edit">
                    <PenLine size={17} aria-hidden="true" />
                    Chỉnh sửa trang
                  </Link>
                )}
              </div>
            </div>
          </section>
          <section id="bai-viet" className="api-clan-site-block" aria-labelledby="site-posts-title">
            <h2 id="site-posts-title" className="api-clan-site-brush">
              Tin tức dòng họ
            </h2>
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
              <div className="api-clan-site-posts">
                {list.map((post, index) => (
                  <Link
                    key={post.slug}
                    className="api-clan-site-post"
                    style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
                    to={`/website?post=${encodeURIComponent(post.slug)}`}
                    {...intentProps(() => warm(post.slug))}
                  >
                    <small>
                      <CalendarDays size={14} aria-hidden="true" />
                      {dateOnly(post.publishedAt) ?? 'Bài viết'}
                    </small>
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
              <div className="card api-clan-site-empty">
                <EmptyState
                  title="Chưa có bài viết nào"
                  description={
                    isOwner
                      ? 'Đăng bài đầu tiên ở mục Trang dòng họ trong khu quản trị.'
                      : 'Ban quản trị chưa đăng bài viết nào. Hãy quay lại sau nhé.'
                  }
                />
              </div>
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
          <UpcomingEvents clanId={clanId} />
          <footer className="api-clan-site-foot">
            <div>
              <strong>{site.data.title}</strong>
              <p>{clan.name}</p>
              <small>Chỉ thành viên đang hoạt động của dòng họ xem được trang này.</small>
            </div>
            <nav aria-label="Liên kết cuối trang dòng họ">
              <Link to="/tree">Phả đồ</Link>
              <Link to="/events">Lịch sự kiện</Link>
              <a href="#bai-viet">Tin tức dòng họ</a>
              <a href="#trang-chu">Lên đầu trang</a>
            </nav>
          </footer>
        </div>
      </ScreenTransition>
    </SiteStage>
  );
}

/**
 * The next published events as a timeline: the solar date and the days left on the left, what
 * and where on the right. BE cc80755 gives members no lunar date for an event (only the owner's
 * memorial preview converts dates), so none is shown or worked out here.
 */
function UpcomingEvents({ clanId }: { clanId: number }) {
  const events = useUpcomingEvents(clanId);
  const list = events.data?.content ?? [];
  const places = useLocations(
    clanId,
    list.some((event) => event.locationId),
  );
  const warm = useEventIntent(clanId);
  const now = vietnamWallClock(new Date());
  return (
    <section id="su-kien" className="api-clan-site-block" aria-labelledby="site-events-title">
      <h2 id="site-events-title" className="api-clan-site-brush">
        Sự kiện sắp tới
      </h2>
      {events.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang tải sự kiện…" />
      ) : events.isError ? (
        <WorkspaceProblem
          error={events.error}
          scope="sự kiện"
          compact
          retry={() => void events.refetch()}
        />
      ) : list.length ? (
        <>
          <ol className="api-clan-timeline">
            {list.map((event) => {
              const date = eventDateParts(event.startTime);
              const place = event.locationId ? places.data?.byId.get(event.locationId) : undefined;
              const left = daysLeftLabel(event, now);
              return (
                <li key={event.id}>
                  <article className="api-clan-event">
                    <small>{eventTypeLabels[event.type]}</small>
                    <h3>
                      <Link to={`/events/${event.id}`} {...intentProps(() => warm(event.id))}>
                        <Shared name={sharedName.event(event.id)}>
                          <span className="vt-text">{event.name}</span>
                        </Shared>
                      </Link>
                    </h3>
                    {place && (
                      <p>
                        <MapPin size={15} aria-hidden="true" />
                        Địa điểm: {place.name}
                      </p>
                    )}
                  </article>
                  <p className="api-clan-date">
                    {date ? (
                      <>
                        <small>{eventWeekday(event.startTime)}</small>
                        <time dateTime={event.startTime ?? undefined}>
                          {pad(date.day)}/{pad(date.month)}/{date.year}
                        </time>
                        <span>{timeRangeLabel(event)}</span>
                      </>
                    ) : (
                      <span>Chưa ấn định ngày</span>
                    )}
                    {left && <em>{left}</em>}
                  </p>
                  <span className="api-clan-event-dot" aria-hidden="true" />
                </li>
              );
            })}
          </ol>
          <p className="api-clan-site-note">Ngày âm lịch của từng sự kiện: đang hoàn thiện.</p>
        </>
      ) : (
        <p className="api-clan-site-note">Chưa có sự kiện nào sắp diễn ra.</p>
      )}
      <Link className="button button-secondary" to="/events">
        <CalendarDays size={17} aria-hidden="true" />
        Lịch sự kiện sắp tới
      </Link>
    </section>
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
