import { ClanIntroArtwork } from './ClanIntroArtwork';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Hammer,
  Home,
  Images,
  KeyRound,
  LockKeyhole,
  LogIn,
  RotateCcw,
} from 'lucide-react';
import { EmptyState } from '@/shared/ui';
import {
  HeritageAtmosphereCanvas,
  type HeritageAtmosphereVariant,
} from '@/shared/ui/HeritageAtmosphereCanvas';
import { ApiGuestLayout } from '@/features/backend-common/ApiGuestLayout';
import { ApiError, isUnavailableFeature } from '@/shared/api/client';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { backendWebsiteRepository as repository } from '../repository';
import { GRANT_MINUTES, accessSecretSchema, codeFrom, themePresentation } from '../model';
import { WebsitePostContent } from './WebsitePostContent';
import { GuestWebsiteResources } from './GuestWebsiteResources';
import { GuestWebsiteTree } from './GuestWebsiteTree';
import { paragraphs, readingMinutes, summaryOf } from './website-text';
import './api-website.css';

const dateOnly = (value?: string | null) => formatServerDateTime(value, 'utc')?.split(' · ')[0];
const timeOnly = (value?: string | null) => formatServerDateTime(value, 'utc')?.split(' · ')[1];
const CLAN_ATMOSPHERE: Partial<Record<string, HeritageAtmosphereVariant>> = {
  RONG_MAY: 'clan-parchment',
  RONG_PHUONG: 'clan-crimson',
  HERITAGE: 'clan-heritage',
  GARDEN: 'clan-garden',
};
const memberLogin = `/login?returnTo=${encodeURIComponent('/website')}`;
const notFound = (error: unknown) => error instanceof ApiError && error.status === 404;
const postUnavailable = (error: unknown) =>
  error instanceof ApiError && [401, 403, 404].includes(error.status);

/**
 * Reading rights obtained with an access code. They stay in this tab's memory only (never in
 * storage or the address), for one page address, until the server's end time.
 */
type Grant = { token: string; expiresAt: string; serial: number };
const grants = new Map<string, Grant>();
let serial = 0;
function liveGrant(slug: string) {
  const grant = grants.get(slug);
  if (grant && Date.parse(grant.expiresAt) > Date.now()) return grant;
  grants.delete(slug);
  return undefined;
}

/** Entering the code a clan sent. The whole invitation may be pasted; the code is picked out. */
function GuestCode({ slug, onGranted }: { slug: string; onGranted: (grant: Grant) => void }) {
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const code = codeFrom(text);
  const valid = accessSecretSchema.safeParse(code).success;
  const exchange = useMutation({
    mutationFn: () => repository.exchange(slug, code),
    onSuccess: (granted) => {
      setText('');
      onGranted({ token: granted.accessToken, expiresAt: granted.expiresAt, serial: ++serial });
    },
  });
  const refused = exchange.error;
  return (
    <form
      className="api-guest-code"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (valid && !exchange.isPending) exchange.mutate();
      }}
    >
      <label className="field">
        Mã truy cập
        <input
          className="input"
          value={text}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Dán mã hoặc cả lời mời dòng họ gửi"
          aria-invalid={tried && !valid}
          disabled={exchange.isPending}
          onChange={(event) => {
            setText(event.target.value);
            exchange.reset();
          }}
          onPaste={(event) => {
            // A pasted invitation keeps its line breaks here, so only the code is kept.
            const pasted = event.clipboardData.getData('text');
            const found = codeFrom(pasted);
            if (found === pasted.trim()) return;
            event.preventDefault();
            setText(found);
            exchange.reset();
          }}
        />
        {tried && !valid && (
          <span className="field-error">
            Mã truy cập gồm 43 chữ cái, chữ số và dấu “-” hoặc “_”. Bạn có thể dán cả lời mời, mã sẽ
            được lấy ra tự động.
          </span>
        )}
      </label>
      <button type="submit" className="button button-primary" disabled={exchange.isPending}>
        <KeyRound size={17} aria-hidden="true" />
        {exchange.isPending ? 'Đang mở trang…' : 'Mở trang'}
      </button>
      {refused ? (
        <p className="api-guest-code-problem" role="alert">
          {notFound(refused)
            ? 'Mã chưa đúng, đã hết hạn, đã dùng hết lượt hoặc đã bị thu hồi. Hãy kiểm tra lại hoặc xin dòng họ mã mới.'
            : refused instanceof Error
              ? refused.message
              : 'Chưa mở được trang. Hãy thử lại.'}
        </p>
      ) : (
        <p className="api-guest-code-note">
          Mỗi lần nhập mã tính một lượt dùng và mở trang trong {GRANT_MINUTES} phút.
        </p>
      )}
    </form>
  );
}

/** Why a guest cannot read the page, in plain words, with a way forward. */
function GuestState({
  error,
  retry,
  slug,
  ended,
  onGranted,
}: {
  error: unknown;
  retry: () => void;
  slug: string;
  ended: boolean;
  onGranted: (grant: Grant) => void;
}) {
  const closed = isUnavailableFeature(error);
  const missing = notFound(error);
  const members = error instanceof ApiError && (error.status === 401 || error.status === 403);
  if (!closed && !missing && !members)
    return <WorkspaceProblem error={error} scope="trang dòng họ" retry={retry} />;
  // The server answers “not found” both for a page shared by code and for a wrong address, and
  // never says which: the guest is offered both readings.
  const Icon = closed ? Hammer : missing ? (ended ? RotateCcw : KeyRound) : LockKeyhole;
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
            ? ended
              ? 'Cần nhập lại mã truy cập'
              : 'Mở trang dòng họ'
            : 'Trang này chỉ dành cho thành viên'}
      </h1>
      <p>
        {closed
          ? 'Việc chia sẻ trang dòng họ cho khách chưa được bật. Nếu bạn là thành viên, hãy đăng nhập để đọc trang và bài viết của dòng họ.'
          : missing
            ? ended
              ? `Lượt xem bằng mã đã kết thúc (mỗi lượt mở trang trong ${GRANT_MINUTES} phút) hoặc dòng họ vừa thay đổi trang. Nhập lại mã để xem tiếp.`
              : 'Nếu dòng họ đã gửi cho bạn mã truy cập, hãy nhập mã để xem trang. Không có mã thì có thể đường dẫn đã thay đổi, hoặc dòng họ chưa chia sẻ trang này.'
            : 'Hãy đăng nhập bằng tài khoản thành viên của dòng họ để đọc tiếp.'}
      </p>
      {missing && <GuestCode slug={slug} onGranted={onGranted} />}
      <div className="inline-actions">
        {/* With the code form, “Mở trang” is the one bold button (V10). */}
        <Link
          className={`button ${missing ? 'button-secondary' : 'button-primary'}`}
          to={memberLogin}
        >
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
  const [params, setParams] = useSearchParams();
  const postSlug = params.get('post');
  const activeTab = ['tree', 'posts', 'events', 'albums'].includes(params.get('tab') ?? '')
    ? (params.get('tab') as 'tree' | 'posts' | 'events' | 'albums')
    : 'home';
  const albumId =
    Number(params.get('album')) > 0 && Number.isSafeInteger(Number(params.get('album')))
      ? Number(params.get('album'))
      : null;
  const [grant, setGrant] = useState(() => liveGrant(familySlug));
  const [ended, setEnded] = useState(false);
  const [tabSwitched, setTabSwitched] = useState(false);
  const token = grant?.token;
  // Queries are told apart by the grant's number, never by the secret itself.
  const reading = grant?.serial ?? 0;
  const site = useQuery({
    queryKey: ['guest-site', familySlug, reading],
    queryFn: ({ signal }) => repository.publicSite(familySlug, token, signal),
    retry: false,
    staleTime: 30_000,
  });
  const posts = useInfiniteQuery({
    queryKey: ['guest-site-posts', familySlug, reading],
    queryFn: ({ pageParam, signal }) =>
      repository.publicPosts(familySlug, pageParam, token, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    enabled: site.isSuccess && !postSlug,
    retry: false,
  });
  const post = useQuery({
    queryKey: ['guest-site-post', familySlug, postSlug, reading],
    queryFn: ({ signal }) => repository.publicPost(familySlug, postSlug!, token, signal),
    enabled: site.isSuccess && Boolean(postSlug),
    retry: false,
  });
  const previousPost = useRef<string | null>(postSlug);
  useEffect(() => {
    if (previousPost.current !== postSlug) {
      previousPost.current = postSlug;
      window.scrollTo({ top: 0 });
    }
  }, [postSlug]);
  // The reading window closes at the server's end time, or as soon as the page or the list
  // stops answering for it (the code was revoked, or the page changed).
  const lost = Boolean(grant) && (notFound(site.error) || notFound(posts.error));
  useEffect(() => {
    if (!grant) return;
    const end = () => {
      grants.delete(familySlug);
      setGrant(undefined);
      setEnded(true);
    };
    if (lost) return end();
    const timer = window.setTimeout(end, Math.max(0, Date.parse(grant.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [grant, lost, familySlug]);
  const granted = (next: Grant) => {
    grants.set(familySlug, next);
    setEnded(false);
    setGrant(next);
  };
  const selectTab = (next: 'home' | 'tree' | 'posts' | 'events' | 'albums') => {
    if (next !== activeTab) setTabSwitched(true);
    const updated = new URLSearchParams(params);
    updated.delete('post');
    updated.delete('album');
    if (next !== 'home') updated.set('tab', next);
    else updated.delete('tab');
    setParams(updated, { preventScrollReset: true });
  };
  const selectAlbum = (id: number | null) => {
    const updated = new URLSearchParams(params);
    if (id === null) updated.delete('album');
    else {
      updated.set('tab', 'albums');
      updated.set('album', String(id));
    }
    setParams(updated, { preventScrollReset: true });
  };
  const base = `/families/${encodeURIComponent(familySlug)}`;
  const resolvePublicPostMedia = useCallback(
    (assetId: number, disposition: 'inline' | 'attachment', signal?: AbortSignal) =>
      repository.publicPostMediaDownload(
        familySlug,
        postSlug!,
        assetId,
        grant?.token,
        disposition,
        signal,
      ),
    [familySlug, postSlug, grant?.token],
  );
  const list = posts.data?.pages.flatMap((page) => page.content) ?? [];
  const totalPosts = posts.data?.pages[0]?.totalElements ?? list.length;
  const guestEventsSummary = useQuery({
    queryKey: ['guest-events', familySlug, reading],
    queryFn: ({ signal }) => repository.publicEvents(familySlug, token, signal),
    enabled: site.isSuccess && !postSlug && activeTab === 'home',
    retry: false,
  });
  const guestAlbumsSummary = useQuery({
    queryKey: ['guest-albums', familySlug, reading],
    queryFn: ({ signal }) => repository.publicAlbums(familySlug, token, signal),
    enabled: site.isSuccess && !postSlug && activeTab === 'home',
    retry: false,
  });
  const presentation = site.isSuccess
    ? themePresentation(site.data.theme, site.data.themeConfiguration)
    : null;
  const themeStyle = presentation?.style as CSSProperties | undefined;
  return (
    <ApiGuestLayout
      loginTo={memberLogin}
      immersive={site.isSuccess}
      dark={presentation?.look === 'co-trang'}
    >
      {grant && site.isSuccess && (
        <p className="api-guest-grant" role="status">
          <KeyRound size={16} aria-hidden="true" />
          <span>
            Bạn đang xem bằng mã truy cập, đến {timeOnly(grant.expiresAt)}. Sau đó, nhập lại mã để
            xem tiếp.
          </span>
        </p>
      )}
      {site.isPending ? (
        <WorkspaceSkeleton rows={4} variant="cards" label="Đang mở trang dòng họ…" />
      ) : site.isError ? (
        <GuestState
          error={site.error}
          retry={() => void site.refetch()}
          slug={familySlug}
          ended={ended}
          onGranted={granted}
        />
      ) : postSlug ? (
        <div
          className={`${presentation!.className} is-guest-site is-article-screen`}
          data-theme={presentation!.code}
          style={themeStyle}
        >
          <header className="api-clan-site-head is-article-head">
            <div className="api-clan-site-banner is-compact">
              <span className="api-clan-site-corners" aria-hidden="true" />
              <p className="api-clan-site-caption">TRANG DÒNG HỌ</p>
              <p className="api-clan-site-plaque">{site.data.title}</p>
            </div>
            <nav className="api-clan-site-menu" aria-label="Mục trang dòng họ">
              <Link to={base}>Trang chủ</Link>
              <Link to={`${base}?tab=tree`}>Phả đồ</Link>
              <Link to={`${base}?tab=events`}>Sự kiện</Link>
              <Link to={`${base}?tab=posts`} aria-current="page">
                Bài viết
              </Link>
              <Link to={`${base}?tab=albums`}>Album</Link>
            </nav>
          </header>
          <div className="api-clan-site-article-wrap">
            <article className="card api-site-article">
              <Link className="text-link" to={base}>
                <ArrowLeft size={16} aria-hidden="true" />
                {site.data.title}
              </Link>
              {post.isPending ? (
                <WorkspaceSkeleton rows={4} label="Đang mở bài viết…" />
              ) : post.isError && !postUnavailable(post.error) ? (
                <WorkspaceProblem
                  error={post.error}
                  title="Chưa tải được bài viết"
                  scope="bài viết"
                  retry={() => void post.refetch()}
                />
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
                    {post.data.excerpt?.trim() && (
                      <p className="api-site-lead">{post.data.excerpt}</p>
                    )}
                  </header>
                  <WebsitePostContent
                    title={post.data.title}
                    content={post.data.content}
                    coverAssetId={post.data.coverAssetId}
                    blocks={post.data.blocks}
                    resolveDownload={resolvePublicPostMedia}
                  />
                </>
              )}
            </article>
          </div>
          <footer className="api-clan-site-foot">
            <div>
              <strong>{site.data.title}</strong>
              <small>Trang chia sẻ chính thức của dòng họ trên VietLineage.</small>
            </div>
            <nav aria-label="Liên kết cuối trang dòng họ">
              <Link to={base}>Trang chủ dòng họ</Link>
              <Link to={`${base}?tab=tree`}>Phả đồ</Link>
              <Link to={`${base}?tab=events`}>Sự kiện</Link>
              <Link to={`${base}?tab=posts`}>Bài viết</Link>
              <Link to={`${base}?tab=albums`}>Album</Link>
            </nav>
          </footer>
        </div>
      ) : (
        <div
          className={`${presentation!.className} is-guest-site`}
          data-theme={presentation!.code}
          style={themeStyle}
          id="trang-chu"
        >
          <header className="api-clan-site-head">
            {CLAN_ATMOSPHERE[presentation!.code] && (
              <HeritageAtmosphereCanvas
                variant={CLAN_ATMOSPHERE[presentation!.code]}
                className="api-clan-atmosphere"
              />
            )}
            <div className="api-clan-site-banner">
              <span className="api-clan-site-corners" aria-hidden="true" />
              <p className="api-clan-site-caption">TRANG DÒNG HỌ</p>
              <h1 className="api-clan-site-plaque">{site.data.title}</h1>
            </div>
            <nav className="api-clan-site-menu" aria-label="Mục trang dòng họ">
              <a
                href={base}
                aria-current={activeTab === 'home' ? 'page' : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  selectTab('home');
                }}
              >
                Trang chủ
              </a>
              <a
                href={`${base}?tab=tree`}
                aria-current={activeTab === 'tree' ? 'page' : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  selectTab('tree');
                }}
              >
                Phả đồ
              </a>
              <a
                href={`${base}?tab=events`}
                aria-current={activeTab === 'events' ? 'page' : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  selectTab('events');
                }}
              >
                Sự kiện
              </a>
              <a
                href={`${base}?tab=posts`}
                aria-current={activeTab === 'posts' ? 'page' : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  selectTab('posts');
                }}
              >
                Bài viết
              </a>
              <a
                href={`${base}?tab=albums`}
                aria-current={activeTab === 'albums' ? 'page' : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  selectTab('albums');
                }}
              >
                Album
              </a>
            </nav>
          </header>
          <div
            key={activeTab}
            className={tabSwitched ? 'api-guest-tab-stage is-animated' : 'api-guest-tab-stage'}
          >
            {activeTab === 'home' && (
              <section className="api-clan-site-intro" aria-labelledby="guest-intro-title">
                <figure>
                  <ClanIntroArtwork />
                </figure>
                <div className="api-clan-site-intro-text">
                  <h2 id="guest-intro-title" className="api-clan-site-ribbon">
                    Lời nói đầu
                  </h2>
                  {paragraphs(site.data.description).map((text, index) => (
                    <p key={index}>{text}</p>
                  ))}
                  <div className="inline-actions">
                    <a
                      className="button button-primary"
                      href={`${base}?tab=posts`}
                      onClick={(event) => {
                        event.preventDefault();
                        selectTab('posts');
                      }}
                    >
                      <BookOpen size={17} aria-hidden="true" />
                      Đọc bài viết
                    </a>
                    <a
                      className="button button-secondary"
                      href={`${base}?tab=events`}
                      onClick={(event) => {
                        event.preventDefault();
                        selectTab('events');
                      }}
                    >
                      <CalendarDays size={17} aria-hidden="true" />
                      Xem sự kiện
                    </a>
                  </div>
                </div>
              </section>
            )}
            {activeTab === 'home' && (
              <section className="api-clan-stats is-three" aria-label="Tổng quan dòng họ">
                <a
                  className="api-clan-stat-card"
                  href={`${base}?tab=posts`}
                  onClick={(event) => {
                    event.preventDefault();
                    selectTab('posts');
                  }}
                >
                  <span className="api-clan-stat-icon" aria-hidden="true">
                    <BookOpen size={18} />
                  </span>
                  <div>
                    <strong>{posts.isSuccess ? totalPosts : '—'}</strong>
                    <span>Bài viết dòng họ</span>
                  </div>
                </a>
                <a
                  className="api-clan-stat-card"
                  href={`${base}?tab=events`}
                  onClick={(event) => {
                    event.preventDefault();
                    selectTab('events');
                  }}
                >
                  <span className="api-clan-stat-icon" aria-hidden="true">
                    <CalendarDays size={18} />
                  </span>
                  <div>
                    <strong>
                      {guestEventsSummary.isSuccess ? guestEventsSummary.data.length : '—'}
                    </strong>
                    <span>Sự kiện trên trang</span>
                  </div>
                </a>
                <a
                  className="api-clan-stat-card"
                  href={`${base}?tab=albums`}
                  onClick={(event) => {
                    event.preventDefault();
                    selectTab('albums');
                  }}
                >
                  <span className="api-clan-stat-icon" aria-hidden="true">
                    <Images size={18} />
                  </span>
                  <div>
                    <strong>
                      {guestAlbumsSummary.isSuccess ? guestAlbumsSummary.data.length : '—'}
                    </strong>
                    <span>Album dòng họ</span>
                  </div>
                </a>
              </section>
            )}
            {(activeTab === 'events' || activeTab === 'albums') && (
              <GuestWebsiteResources
                slug={familySlug}
                token={token}
                reading={reading}
                kind={activeTab}
                albumId={albumId}
                onAlbum={selectAlbum}
              />
            )}
            {activeTab === 'tree' && (
              <GuestWebsiteTree
                slug={familySlug}
                clan={site.data.title}
                look={presentation!.look ?? 'rong-may'}
                token={token}
                reading={reading}
              />
            )}
            {(activeTab === 'home' || activeTab === 'posts') && (
              <section id="bai-viet" className="api-clan-site-block" aria-labelledby="guest-posts">
                <h2 id="guest-posts" className="api-clan-site-brush">
                  Bài viết của dòng họ
                </h2>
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
                  <div className="api-clan-site-posts">
                    {list.map((item, index) => (
                      <Link
                        key={item.slug}
                        className="api-clan-site-post"
                        style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}
                        to={`${base}?post=${encodeURIComponent(item.slug)}`}
                      >
                        <small>
                          <CalendarDays size={14} aria-hidden="true" />
                          {dateOnly(item.publishedAt) ?? 'Bài viết'}
                        </small>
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
                  <div className="card api-clan-site-empty">
                    <EmptyState
                      title="Chưa có bài viết nào"
                      description="Dòng họ chưa chia sẻ bài viết nào. Hãy quay lại sau nhé."
                    />
                  </div>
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
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={posts.isFetchingNextPage}
                    onClick={() => void posts.fetchNextPage()}
                  >
                    {posts.isFetchingNextPage ? 'Đang tải bài viết…' : 'Xem thêm bài viết'}
                  </button>
                )}
              </section>
            )}
            {activeTab === 'home' && (
              <>
                <GuestWebsiteResources
                  slug={familySlug}
                  token={token}
                  reading={reading}
                  kind="events"
                  albumId={null}
                  onAlbum={selectAlbum}
                  optional
                />
                <GuestWebsiteResources
                  slug={familySlug}
                  token={token}
                  reading={reading}
                  kind="albums"
                  albumId={null}
                  onAlbum={selectAlbum}
                  optional
                />
              </>
            )}
          </div>
          <footer className="api-clan-site-foot">
            <div>
              <strong>{site.data.title}</strong>
              <small>Trang chia sẻ của dòng họ trên VietLineage.</small>
            </div>
            <nav aria-label="Liên kết cuối trang dòng họ">
              <a
                href="#trang-chu"
                onClick={(event) => {
                  event.preventDefault();
                  selectTab('home');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              >
                Lên đầu trang
              </a>
              <a
                href={`${base}?tab=tree`}
                onClick={(event) => {
                  event.preventDefault();
                  selectTab('tree');
                }}
              >
                Phả đồ
              </a>
              <a
                href={`${base}?tab=events`}
                onClick={(event) => {
                  event.preventDefault();
                  selectTab('events');
                }}
              >
                Sự kiện
              </a>
              <a
                href={`${base}?tab=posts`}
                onClick={(event) => {
                  event.preventDefault();
                  selectTab('posts');
                }}
              >
                Bài viết
              </a>
              <a
                href={`${base}?tab=albums`}
                onClick={(event) => {
                  event.preventDefault();
                  selectTab('albums');
                }}
              >
                Album
              </a>
            </nav>
          </footer>
        </div>
      )}
    </ApiGuestLayout>
  );
}
