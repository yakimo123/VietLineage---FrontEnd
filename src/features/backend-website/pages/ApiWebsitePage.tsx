import { ClanIntroArtwork } from './ClanIntroArtwork';
import { useCallback, useLayoutEffect, useMemo, useState, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  GitFork,
  Layers,
  LayoutTemplate,
  MapPin,
  PenLine,
  Users,
} from 'lucide-react';
import { EmptyState, PageHeading } from '@/shared/ui';
import {
  HeritageAtmosphereCanvas,
  type HeritageAtmosphereVariant,
} from '@/shared/ui/HeritageAtmosphereCanvas';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { useClanMemberTotal, useTreeGraph } from '@/features/backend-genealogy/queries';
import { treeGenerations } from '@/features/backend-genealogy/generations';
import { eventDateParts, eventWeekday, vietnamWallClock } from '@/features/backend-events/model';
import { backendEventsRepository } from '@/features/backend-events/repository';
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
  useSiteSelection,
} from '../queries';
import { intentProps } from '@/shared/lib/intent';
import { ScreenTransition, Shared, sharedName } from '@/shared/lib/shared-transition';
import { paragraphs, readingMinutes, summaryOf } from './website-text';
import { themePresentation } from '../model';
import { SiteStage } from './SiteStage';
import { WebsiteTreeView } from './WebsiteTreeView';
import { WebsiteAlbums } from './WebsiteAlbums';
import { WebsitePostContent } from './WebsitePostContent';
import { backendWebsiteRepository as repository } from '../repository';
import './api-website.css';

const dateOnly = (value?: string | null) => formatServerDateTime(value, 'utc')?.split(' · ')[0];
const pad = (value: number) => String(value).padStart(2, '0');
/** Under the heading while the page cannot be shown yet (not published, or not loaded). */
const sitePurpose = 'Đọc lời giới thiệu, xem phả đồ và tin tức chung của dòng họ.';
const CLAN_ATMOSPHERE: Partial<Record<string, HeritageAtmosphereVariant>> = {
  RONG_MAY: 'clan-parchment',
  RONG_PHUONG: 'clan-crimson',
  HERITAGE: 'clan-heritage',
  GARDEN: 'clan-garden',
};

type SiteTab = 'home' | 'tree' | 'events' | 'posts' | 'albums';

function parseSiteTab(value: string | null): SiteTab {
  if (value === 'tree' || value === 'events' || value === 'posts' || value === 'albums')
    return value;
  return 'home';
}

function parseMemberId(value: string | null): number | null {
  if (!value || !/^[1-9]\d{0,15}$/.test(value)) return null;
  return Number(value);
}

/**
 * The clan website portal as members experience it: a cohesive multi-tab clan site (Trang chủ,
 * Phả đồ, Sự kiện, Bài viết) styled in the clan's chosen heritage theme. Switching tabs,
 * exploring the interactive family tree, opening a member profile, or reading an article
 * all stay seamlessly inside the clan website shell.
 */
export function ApiWebsitePage() {
  const { clan, clanId, tree, isOwner } = useActiveClan();
  const [params, setParams] = useSearchParams();
  const slug = params.get('post');
  const activeTab: SiteTab = slug ? 'posts' : parseSiteTab(params.get('tab'));
  const memberId = activeTab === 'tree' ? parseMemberId(params.get('member')) : null;
  const [tabSwitched, setTabSwitched] = useState(false);

  const site = useSiteContent(clanId);
  const selection = useSiteSelection(clanId, Boolean(site.data) && !slug);
  const posts = useSitePosts(clanId, Boolean(site.data));
  const warm = useSitePostIntent(clanId);

  const goTab = (nextTab: SiteTab) => {
    setTabSwitched(true);
    const next = new URLSearchParams();
    if (nextTab !== 'home') next.set('tab', nextTab);
    setParams(next, { preventScrollReset: true });
  };

  const openMember = (id: number) => {
    setTabSwitched(true);
    setParams({ tab: 'tree', member: String(id) });
  };

  const clearMember = () => {
    setTabSwitched(true);
    setParams({ tab: 'tree' }, { preventScrollReset: true });
  };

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

  const presentation = themePresentation(site.data.theme, site.data.themeConfiguration);
  const themeStyle = presentation.style as CSSProperties | undefined;
  const list = posts.data?.pages.flatMap((page) => page.content) ?? [];
  const totalPosts = posts.data?.pages[0]?.totalElements ?? list.length;

  const menuNav = (
    <nav className="api-clan-site-menu" aria-label="Mục trang dòng họ">
      <Link
        to="/website"
        aria-current={activeTab === 'home' ? 'page' : undefined}
        onClick={(event) => {
          event.preventDefault();
          goTab('home');
        }}
      >
        Trang chủ
      </Link>
      <Link
        to="/website?tab=tree"
        aria-current={activeTab === 'tree' ? 'page' : undefined}
        onClick={(event) => {
          event.preventDefault();
          goTab('tree');
        }}
      >
        Phả đồ
      </Link>
      <Link
        to="/website?tab=events"
        aria-current={activeTab === 'events' ? 'page' : undefined}
        onClick={(event) => {
          event.preventDefault();
          goTab('events');
        }}
      >
        Sự kiện
      </Link>
      <Link
        to="/website?tab=posts"
        aria-current={activeTab === 'posts' ? 'page' : undefined}
        onClick={(event) => {
          event.preventDefault();
          goTab('posts');
        }}
      >
        Bài viết
      </Link>
      <Link
        to="/website?tab=albums"
        aria-current={activeTab === 'albums' ? 'page' : undefined}
        onClick={(event) => {
          event.preventDefault();
          goTab('albums');
        }}
      >
        Album
      </Link>
    </nav>
  );

  // Reading a single article keeps the chosen clan theme, banner, menu and footer.
  if (slug)
    return (
      <SiteStage screen={`post:${slug}`}>
        <ScreenTransition key={`post:${slug}`}>
          <div
            className={`${presentation.className} is-article-screen`}
            data-theme={presentation.code}
            style={themeStyle}
          >
            <header className="api-clan-site-head is-article-head">
              <div className="api-clan-site-banner is-compact">
                <span className="api-clan-site-corners" aria-hidden="true" />
                <p className="api-clan-site-caption">
                  TRANG DÒNG HỌ · {clan.name.toLocaleUpperCase('vi')}
                </p>
                <p className="api-clan-site-plaque">{site.data.title}</p>
              </div>
              {menuNav}
            </header>
            <div className="api-clan-site-article-wrap">
              <PostReader clanId={clanId} slug={slug} />
            </div>
            <footer className="api-clan-site-foot">
              <div>
                <strong>{site.data.title}</strong>
                <p>{clan.name}</p>
                <small>Trang chính thức của dòng họ trên VietLineage.</small>
              </div>
              <nav aria-label="Liên kết cuối trang dòng họ">
                <Link to="/website">Trang chủ dòng họ</Link>
                <Link to="/website?tab=tree">Phả đồ</Link>
                <Link to="/website?tab=events">Lịch sự kiện</Link>
              </nav>
            </footer>
          </div>
        </ScreenTransition>
      </SiteStage>
    );

  if (selection.isPending)
    return <WorkspaceSkeleton rows={3} variant="cards" label="Đang tải nội dung trang dòng họ…" />;
  if (selection.isError)
    return (
      <WorkspaceProblem
        error={selection.error}
        scope="nội dung trang dòng họ"
        retry={() => void selection.refetch()}
      />
    );

  const stageKey = memberId ? `member:${memberId}` : '';
  const isSubtab = activeTab !== 'home';

  return (
    <SiteStage screen={stageKey}>
      <ScreenTransition key="page">
        <div
          className={`${presentation.className}${isSubtab ? ' is-subtab-screen' : ''}`}
          data-theme={presentation.code}
          style={themeStyle}
          id="trang-chu"
        >
          <header className={`api-clan-site-head${isSubtab ? ' is-subtab-head' : ''}`}>
            {!isSubtab && CLAN_ATMOSPHERE[presentation.code] && (
              <HeritageAtmosphereCanvas
                variant={CLAN_ATMOSPHERE[presentation.code]}
                className="api-clan-atmosphere"
              />
            )}
            <div className={`api-clan-site-banner${isSubtab ? ' is-compact' : ''}`}>
              <span className="api-clan-site-corners" aria-hidden="true" />
              <p className="api-clan-site-caption">
                TRANG DÒNG HỌ · {clan.name.toLocaleUpperCase('vi')}
              </p>
              <h1 className="api-clan-site-plaque">{site.data.title}</h1>
            </div>
            {menuNav}
          </header>

          {/* Keyed by tab only: opening or closing a profile keeps the tree's filters, view and
              kinship lookup, because the tree view stays mounted around the profile. */}
          <div
            key={activeTab}
            className={tabSwitched ? 'api-guest-tab-stage is-animated' : 'api-guest-tab-stage'}
          >
            {activeTab === 'tree' ? (
              <WebsiteTreeView
                memberId={memberId}
                onSelectMember={openMember}
                onClearMember={clearMember}
                selectedTreeIds={selection.data.configured ? selection.data.treeIds : null}
              />
            ) : activeTab === 'events' ? (
              <UpcomingEvents
                clanId={clanId}
                expanded
                selectedEventIds={selection.data.configured ? selection.data.eventIds : null}
              />
            ) : activeTab === 'albums' ? (
              <WebsiteAlbums selectedIds={selection.data.albumIds} />
            ) : activeTab === 'posts' ? (
              <section
                id="bai-viet"
                className="api-clan-site-block"
                aria-labelledby="site-posts-title"
              >
                <h2 id="site-posts-title" className="api-clan-site-brush">
                  Tin tức dòng họ
                </h2>
                <PostsGrid posts={posts} list={list} isOwner={Boolean(isOwner)} warm={warm} />
              </section>
            ) : (
              <>
                <section className="api-clan-site-intro" aria-labelledby="site-intro-title">
                  <figure>
                    <ClanIntroArtwork />
                  </figure>
                  <div className="api-clan-site-intro-text">
                    <h2 id="site-intro-title" className="api-clan-site-ribbon">
                      Lời nói đầu
                    </h2>
                    {paragraphs(site.data.description).map((text, index) => (
                      <p key={index}>{text}</p>
                    ))}
                    <div className="inline-actions">
                      <Link
                        className="button button-primary"
                        to="/website?tab=tree"
                        onClick={(event) => {
                          event.preventDefault();
                          goTab('tree');
                        }}
                      >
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
                <ClanStats
                  clanId={clanId}
                  treeId={selection.data.configured ? selection.data.treeIds[0] : tree?.id}
                  postCount={totalPosts}
                  selectedEventIds={selection.data.configured ? selection.data.eventIds : null}
                  onOpenTab={goTab}
                />
                <section
                  id="bai-viet"
                  className="api-clan-site-block"
                  aria-labelledby="site-posts-title"
                >
                  <h2 id="site-posts-title" className="api-clan-site-brush">
                    Tin tức dòng họ
                  </h2>
                  <PostsGrid posts={posts} list={list} isOwner={Boolean(isOwner)} warm={warm} />
                </section>
                <UpcomingEvents
                  clanId={clanId}
                  selectedEventIds={selection.data.configured ? selection.data.eventIds : null}
                />
              </>
            )}
          </div>

          <footer className="api-clan-site-foot">
            <div>
              <strong>{site.data.title}</strong>
              <p>{clan.name}</p>
              <small>Trang chính thức của dòng họ trên VietLineage.</small>
            </div>
            <nav aria-label="Liên kết cuối trang dòng họ">
              <Link
                to="/website?tab=tree"
                onClick={(event) => {
                  event.preventDefault();
                  goTab('tree');
                }}
              >
                Phả đồ
              </Link>
              <Link
                to="/website?tab=events"
                onClick={(event) => {
                  event.preventDefault();
                  goTab('events');
                }}
              >
                Lịch sự kiện
              </Link>
              <Link
                to="/website?tab=posts"
                onClick={(event) => {
                  event.preventDefault();
                  goTab('posts');
                }}
              >
                Tin tức dòng họ
              </Link>
              <a href="#trang-chu">Lên đầu trang</a>
            </nav>
          </footer>
        </div>
      </ScreenTransition>
    </SiteStage>
  );
}

function PostsGrid({
  posts,
  list,
  isOwner,
  warm,
}: {
  posts: ReturnType<typeof useSitePosts>;
  list: { slug: string; title: string; excerpt?: string | null; publishedAt?: string | null }[];
  isOwner: boolean;
  warm: (slug: string) => void;
}) {
  return (
    <>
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
                ? 'Vào “Tùy chỉnh trang”, mục Bài viết, để đăng bài đầu tiên.'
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
    </>
  );
}

/** Clan-wide numbers sourced from the active tree, posts, and upcoming events. */
function ClanStats({
  clanId,
  treeId,
  postCount,
  selectedEventIds,
  onOpenTab,
}: {
  clanId: number;
  treeId: number | undefined;
  postCount: number;
  selectedEventIds: number[] | null;
  onOpenTab: (tab: SiteTab) => void;
}) {
  const { trees } = useActiveClan();
  const treeGraph = useTreeGraph(treeId);
  // Every tree of the clan, as the dashboard counts it, not only the tree open right now.
  const memberTotal = useClanMemberTotal(trees);
  const upcoming = useUpcomingEvents(clanId, selectedEventIds === null);
  const generations = useMemo(
    () => (treeGraph.data ? treeGenerations(treeGraph.data) : null),
    [treeGraph.data],
  );
  return (
    <section className="api-clan-stats" aria-label="Tổng quan dòng họ">
      <Link
        className="api-clan-stat-card"
        to="/website?tab=tree"
        onClick={(event) => {
          event.preventDefault();
          onOpenTab('tree');
        }}
      >
        <span className="api-clan-stat-icon" aria-hidden="true">
          <Layers size={18} />
        </span>
        <div>
          <strong>{generations?.count ?? '—'}</strong>
          <span>Thế hệ gia phả</span>
        </div>
      </Link>
      <Link
        className="api-clan-stat-card"
        to="/website?tab=tree"
        onClick={(event) => {
          event.preventDefault();
          onOpenTab('tree');
        }}
      >
        <span className="api-clan-stat-icon" aria-hidden="true">
          <Users size={18} />
        </span>
        <div>
          <strong>{memberTotal ?? '—'}</strong>
          <span>Thành viên ghi nhận</span>
        </div>
      </Link>
      <Link
        className="api-clan-stat-card"
        to="/website?tab=posts"
        onClick={(event) => {
          event.preventDefault();
          onOpenTab('posts');
        }}
      >
        <span className="api-clan-stat-icon" aria-hidden="true">
          <BookOpen size={18} />
        </span>
        <div>
          <strong>{postCount}</strong>
          <span>Bài viết dòng họ</span>
        </div>
      </Link>
      <Link
        className="api-clan-stat-card"
        to="/website?tab=events"
        onClick={(event) => {
          event.preventDefault();
          onOpenTab('events');
        }}
      >
        <span className="api-clan-stat-icon" aria-hidden="true">
          <CalendarDays size={18} />
        </span>
        <div>
          <strong>
            {selectedEventIds === null
              ? (upcoming.data?.totalElements ?? 0)
              : selectedEventIds.length}
          </strong>
          <span>{selectedEventIds === null ? 'Sự kiện sắp tới' : 'Sự kiện trên trang'}</span>
        </div>
      </Link>
    </section>
  );
}

/**
 * The next published events as a timeline: the solar date and the days left on the left, what
 * and where on the right. BE cc80755 gives members no lunar date for an event (only the owner's
 * memorial preview converts dates), so none is shown or worked out here.
 */
function UpcomingEvents({
  clanId,
  expanded = false,
  selectedEventIds,
}: {
  clanId: number;
  expanded?: boolean;
  selectedEventIds: number[] | null;
}) {
  // The home page shows the next three; the Sự kiện tab lists what the count on the home page counts.
  const events = useUpcomingEvents(clanId, selectedEventIds === null, expanded ? 20 : 3);
  const { userId } = useActiveClan();
  const chosen = useQuery({
    queryKey: ['api', userId, 'website-selected-events', clanId, selectedEventIds],
    queryFn: async ({ signal }) =>
      (
        await Promise.all(
          selectedEventIds!.map(async (id) => {
            try {
              return await backendEventsRepository.detail(clanId, id, signal);
            } catch (error) {
              if (isMissing(error)) return null;
              throw error;
            }
          }),
        )
      )
        .filter((event): event is NonNullable<typeof event> => event !== null)
        .filter((event) => event.status === 'PUBLISHED'),
    enabled: selectedEventIds !== null,
    retry: false,
  });
  const list =
    selectedEventIds === null
      ? (events.data?.content ?? [])
      : (chosen.data ?? []).slice(0, expanded ? 20 : 3);
  const total =
    selectedEventIds === null
      ? (events.data?.totalElements ?? list.length)
      : (chosen.data?.length ?? 0);
  const places = useLocations(
    clanId,
    list.some((event) => event.locationId),
  );
  const warm = useEventIntent(clanId);
  const now = vietnamWallClock(new Date());
  return (
    <section id="su-kien" className="api-clan-site-block" aria-labelledby="site-events-title">
      <h2 id="site-events-title" className="api-clan-site-brush">
        {selectedEventIds !== null
          ? 'Sự kiện dòng họ'
          : expanded
            ? 'Lịch sự kiện dòng họ'
            : 'Sự kiện sắp tới'}
      </h2>
      {(selectedEventIds === null ? events.isPending : chosen.isPending) ? (
        <WorkspaceSkeleton rows={2} label="Đang tải sự kiện…" />
      ) : (selectedEventIds === null ? events.isError : chosen.isError) ? (
        <WorkspaceProblem
          error={selectedEventIds === null ? events.error : chosen.error}
          scope="sự kiện"
          compact
          retry={() => void (selectedEventIds === null ? events.refetch() : chosen.refetch())}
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
          {expanded && total > list.length && (
            <p className="api-clan-site-note">
              Đang hiện {list.length} sự kiện gần nhất trong {total} sự kiện sắp tới.
            </p>
          )}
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
  const resolveMemberPostMedia = useCallback(
    (assetId: number, disposition: 'inline' | 'attachment', signal?: AbortSignal) =>
      repository.memberPostMediaDownload(clanId, slug, assetId, disposition, signal),
    [clanId, slug],
  );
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
          <WebsitePostContent
            title={post.data.title}
            content={post.data.content}
            coverAssetId={post.data.coverAssetId}
            blocks={post.data.blocks}
            resolveDownload={resolveMemberPostMedia}
          />
          <footer>
            <span>Bài viết đăng trên trang dòng họ.</span>
            <Link className="text-link" to="/website?tab=posts">
              Xem các bài khác
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </footer>
        </>
      )}
    </article>
  );
}
