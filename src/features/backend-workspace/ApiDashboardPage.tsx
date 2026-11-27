import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  ArrowRight,
  Bell,
  CalendarDays,
  ClipboardCheck,
  GitFork,
  Globe2,
  HandHeart,
  History,
  Images,
  Newspaper,
  Plus,
  ScrollText,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
} from 'lucide-react';
import { Avatar, PageHeading } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { intentProps } from '@/shared/lib/intent';
import { Shared, sharedName } from '@/shared/lib/shared-transition';
import { useSession } from '@/features/auth/session';
import { backendEventsRepository } from '@/features/backend-events/repository';
import { eventDateParts, formatEventLong, typeLabels } from '@/features/backend-events/model';
import { useReminderEvent } from '@/features/backend-events/reminders';
import { useEventIntent, useUpcomingEvents } from '@/features/backend-events/pages/queries';
import { useMemberIntent } from '@/features/backend-members/member-query';
import { backendWebsiteRepository } from '@/features/backend-website/repository';
import { useSitePostIntent } from '@/features/backend-website/queries';
import { formatServerDateTime } from '@/features/backend-clan/model';
import {
  genealogyApi,
  useMyProfileLink,
  usePendingProposals,
  useTreeGraph,
  useTreeHistory,
} from '@/features/backend-genealogy/queries';
import { generationTotal } from '@/features/backend-genealogy/generations';
import { lifeYears, traceLineage, type LineageSide } from '@/features/backend-genealogy/lineage';
import { historyLabel } from '@/features/backend-genealogy/model';
import { useActiveClan } from './clan-context';
import { clanShortName } from './ClanChooser';
import { WorkspaceProblem } from './WorkspaceStates';
import '@/features/dashboard/dashboard.css';
import { givenName } from './names';
import './api-shell.css';

type StatState = 'pending' | 'error' | 'success';
export { givenName } from './names';
function Stat({
  label,
  icon: Icon,
  value,
  unit,
  note,
  state,
}: {
  label: string;
  icon: typeof Users;
  value?: number;
  unit: string;
  note: string;
  state: StatState;
}) {
  return (
    <div className="card dashboard-stat" data-spotlight="" aria-busy={state === 'pending'}>
      <div>
        <span>{label}</span>
        <Icon size={22} />
      </div>
      <p>
        {state === 'success' ? (
          <>
            <strong>{value}</strong>
            <span>{unit}</span>
          </>
        ) : state === 'pending' ? (
          <span className="dashboard-stat-placeholder" aria-label="Đang tải" />
        ) : (
          <span className="dashboard-stat-unavailable">Chưa tải được</span>
        )}
      </p>
      <small>{note}</small>
    </div>
  );
}

export function ApiDashboardPage() {
  const { session } = useSession();
  const { clan, clanId, trees, tree, isOwner, userId } = useActiveClan();
  const warmEvent = useEventIntent(clanId);
  const warmMember = useMemberIntent();
  const warmPost = useSitePostIntent(clanId);
  const [lineageSide, setLineageSide] = useState<LineageSide>('paternal');
  const sideGlide = useGlide<HTMLDivElement>(lineageSide);
  const totals = useQueries({
    queries: trees.map((item) => ({
      queryKey: ['api', userId, 'member-total', item.id, {}],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const page = await genealogyApi.search(item.id, {}, 0, 1, signal);
        return page.totalElements ?? page.scopedTotalElements;
      },
      retry: false,
      staleTime: 30_000,
    })),
  });
  const graph = useTreeGraph(tree?.id);
  const upcoming = useUpcomingEvents(clanId);
  const inbox = useQuery({
    queryKey: ['api', userId, 'inbox-preview'],
    queryFn: ({ signal }) => backendEventsRepository.inbox(0, signal),
    retry: false,
    staleTime: 30_000,
  });
  const link = useMyProfileLink(tree?.id);
  const owner = isOwner === true;
  const proposals = usePendingProposals(tree?.id, owner);
  const history = useTreeHistory(tree?.id, 5, owner);
  const site = useQuery({
    queryKey: ['api', userId, 'site-posts', clanId],
    queryFn: ({ signal }) => backendWebsiteRepository.contentPosts(clanId, 0, signal),
    enabled: !owner && isOwner !== undefined,
    retry: false,
    staleTime: 60_000,
  });
  const memberTotal = totals.every((query) => query.isSuccess)
    ? totals.reduce((sum, query) => sum + (query.data ?? 0), 0)
    : undefined;
  const totalState: StatState = totals.some((query) => query.isError)
    ? 'error'
    : memberTotal === undefined && trees.length
      ? 'pending'
      : 'success';
  const generations = graph.data ? generationTotal(graph.data) : undefined;
  const unread = inbox.data?.content.filter((item) => item.status !== 'READ') ?? [];
  const personal = link.data
    ? graph.data?.nodes.find((node) => node.id === link.data!.memberId)
    : undefined;
  const lineage = useMemo(
    () =>
      personal && graph.data
        ? traceLineage(graph.data, personal.id, lineageSide)
        : { people: [], cyclic: false },
    [graph.data, lineageSide, personal],
  );
  const given = givenName(session?.user.fullName ?? '');
  const activityDetail = (entry: { entityType: string; entityId?: number | null }) => {
    if (!entry.entityId || !graph.data) return tree?.name ?? '';
    if (entry.entityType === 'MEMBER' || entry.entityType === 'FAMILY_MEMBER') {
      const node = graph.data.nodes.find((item) => item.id === entry.entityId);
      if (node) return `${node.fullName} · ${tree?.name ?? ''}`;
    }
    if (entry.entityType === 'RELATIONSHIP' || entry.entityType === 'FAMILY_RELATIONSHIP') {
      const edge = graph.data.edges.find((item) => item.id === entry.entityId);
      if (edge) {
        const from = graph.data.nodes.find((item) => item.id === edge.fromMemberId)?.fullName;
        const to = graph.data.nodes.find((item) => item.id === edge.toMemberId)?.fullName;
        if (from && to) return `${from} ↔ ${to} · ${tree?.name ?? ''}`;
      }
    }
    return tree?.name ?? '';
  };

  return (
    <div className="dashboard-page">
      <PageHeading
        eyebrow="TỔNG QUAN HÔM NAY"
        title={`Chào bạn, ${given || 'thành viên'}`}
        description={`Cùng kết nối các thế hệ và gìn giữ những giá trị của dòng họ ${clanShortName(clan.name)}.`}
        actions={
          <>
            {owner && (
              <Link className="button button-primary" to="/members/new">
                <Plus size={18} />
                Thêm thành viên
              </Link>
            )}
            <Link className="button button-secondary" to="/tree">
              <GitFork size={18} />
              Mở cây gia phả
            </Link>
          </>
        }
      />
      <section className="dashboard-stats" aria-label="Tổng quan dòng họ">
        <Stat
          label="TỔNG THÀNH VIÊN"
          icon={Users}
          value={memberTotal}
          unit="thành viên"
          note={
            trees.length > 1
              ? owner
                ? `Hồ sơ trong ${trees.length} cây gia phả của dòng họ`
                : `Hồ sơ bạn được xem trong ${trees.length} cây gia phả`
              : 'Hồ sơ trong gia phả dòng họ'
          }
          state={trees.length ? totalState : 'success'}
        />
        <Stat
          label="SỐ ĐỜI GHI NHẬN"
          icon={GitFork}
          value={generations ?? 0}
          unit="đời"
          note={
            graph.data?.limitReached
              ? 'Tính trên phần cây đã tải; cây còn tiếp tục'
              : 'Tiếp nối những câu chuyện cội nguồn'
          }
          state={
            !tree ? 'success' : graph.isError ? 'error' : graph.isPending ? 'pending' : 'success'
          }
        />
        <Stat
          label="SỰ KIỆN SẮP TỚI"
          icon={CalendarDays}
          value={upcoming.data?.totalElements}
          unit="sự kiện"
          note="Sự kiện đã công bố trong năm tới"
          state={upcoming.isError ? 'error' : upcoming.isPending ? 'pending' : 'success'}
        />
      </section>
      <div className="dashboard-columns">
        <div className="dashboard-primary-column">
          <section className="card dashboard-panel" aria-labelledby="dashboard-shortcuts-title">
            <div className="dashboard-section-heading">
              <h2 id="dashboard-shortcuts-title">Lối tắt nhanh</h2>
              <span className="muted small">Các chức năng chính</span>
            </div>
            <div className="dashboard-quick-grid">
              <Link className="dashboard-quick-item" to="/website">
                <span className="dashboard-quick-icon">
                  <Globe2 size={18} aria-hidden="true" />
                </span>
                <div>
                  <strong>Trang dòng họ</strong>
                  <small>
                    {owner
                      ? 'Xem trang & bài viết của dòng họ'
                      : 'Đọc tin tức và giới thiệu dòng họ'}
                  </small>
                </div>
              </Link>
              <Link className="dashboard-quick-item" to="/relationships">
                <span className="dashboard-quick-icon">
                  <ArrowLeftRight size={18} aria-hidden="true" />
                </span>
                <div>
                  <strong>Tìm kiếm quan hệ</strong>
                  <small>Tra cứu cách xưng hô &amp; đời thế hệ</small>
                </div>
              </Link>
              <Link className="dashboard-quick-item" to="/donations">
                <span className="dashboard-quick-icon">
                  <HandHeart size={18} aria-hidden="true" />
                </span>
                <div>
                  <strong>Đóng góp dòng họ</strong>
                  <small>Quỹ khuyến học, tu sửa &amp; đối chiếu</small>
                </div>
              </Link>
              {owner ? (
                <Link className="dashboard-quick-item" to="/restoration">
                  <span className="dashboard-quick-icon">
                    <Sparkles size={18} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>Phục hồi ảnh AI</strong>
                    <small>Làm nét &amp; lưu giữ ảnh tư liệu cũ</small>
                  </div>
                </Link>
              ) : (
                <Link className="dashboard-quick-item" to="/heritage">
                  <span className="dashboard-quick-icon">
                    <Images size={18} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>Thư viện di sản</strong>
                    <small>Xem &amp; góp ảnh tư liệu của dòng họ</small>
                  </div>
                </Link>
              )}
            </div>
          </section>
          <section className="card dashboard-panel">
            <div className="dashboard-section-heading">
              <h2>Việc cần chú ý</h2>
              <ShieldCheck size={20} />
            </div>
            <div className="dashboard-attention">
              {owner && (
                <div>
                  <span className="dashboard-attention-icon">
                    <ClipboardCheck size={20} aria-hidden="true" />
                  </span>
                  <div>
                    <h3>Đề xuất chờ phê duyệt</h3>
                    <p role={proposals.isError ? 'status' : undefined}>
                      {!tree
                        ? 'Dòng họ chưa có cây gia phả nên chưa có đề xuất.'
                        : proposals.isError
                          ? 'Chưa tải được số đề xuất. Mở danh sách để thử lại.'
                          : proposals.isPending
                            ? 'Đang tải các đề xuất…'
                            : proposals.data.pending.length
                              ? `${proposals.data.pending.length}${proposals.data.complete ? '' : '+'} đề xuất đang chờ kiểm tra.`
                              : 'Mọi đề xuất chỉnh sửa đều đã được xử lý.'}
                    </p>
                    <Link to="/administration/approvals" className="text-link">
                      Xem đề xuất <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              )}
              <div>
                <span className="dashboard-attention-icon">
                  <UserRound size={20} />
                </span>
                <div>
                  <h3>{personal ? 'Hồ sơ cá nhân của bạn' : 'Danh sách thành viên dòng họ'}</h3>
                  <p>
                    {personal
                      ? `Xem thông tin và vị trí của ${personal.fullName} trong gia phả.`
                      : 'Tra cứu hồ sơ và kết nối thế hệ trong các cây gia phả.'}
                  </p>
                  <Link
                    to={personal ? `/members/${personal.id}` : '/members'}
                    className="text-link"
                  >
                    {personal ? 'Xem hồ sơ' : 'Xem thành viên'}
                    <ArrowRight size={15} />
                  </Link>
                </div>
              </div>
              {!owner && (
                <div>
                  <span className="dashboard-attention-icon">
                    <GitFork size={20} />
                  </span>
                  <div>
                    <h3>Kết nối các thế hệ</h3>
                    <p>Khám phá những mối liên hệ trong cây gia phả dòng họ.</p>
                    <Link to="/tree" className="text-link">
                      Mở gia phả
                      <ArrowRight size={15} />
                    </Link>
                  </div>
                </div>
              )}
              <div>
                <span className="dashboard-attention-icon">
                  {unread.length ? <Bell size={20} /> : <CalendarDays size={20} />}
                </span>
                <div>
                  <h3>
                    {unread.length
                      ? `${unread.length}${inbox.data?.last ? '' : '+'} thông báo chưa đọc`
                      : upcoming.data?.totalElements
                        ? `${upcoming.data.totalElements} sự kiện sắp diễn ra`
                        : 'Lịch sinh hoạt dòng họ'}
                  </h3>
                  <p>
                    {unread.length
                      ? 'Lời nhắc sự kiện từ các dòng họ bạn tham gia.'
                      : 'Xem chương trình các dịp giỗ chạp, họp họ và sum họp.'}
                  </p>
                  <Link to={unread.length ? '/notifications' : '/events'} className="text-link">
                    {unread.length ? 'Mở thông báo' : 'Xem lịch'}
                    <ArrowRight size={15} />
                  </Link>
                </div>
              </div>
              {owner && (
                <div>
                  <span className="dashboard-attention-icon">
                    <Users size={20} aria-hidden="true" />
                  </span>
                  <div>
                    <h3>Thành viên &amp; phân quyền</h3>
                    <p>Mời người thân, phân vai trò và liên kết tài khoản với hồ sơ gia phả.</p>
                    <Link to="/administration/permissions" className="text-link">
                      Quản lý thành viên <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </section>
          {owner ? (
            <section className="card dashboard-panel">
              <div className="dashboard-section-heading">
                <h2>Hoạt động gần đây</h2>
                <Link to="/administration/activity" className="text-link">
                  Xem tất cả <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
              {!tree ? (
                <p className="muted">Hoạt động sẽ xuất hiện khi dòng họ có cây gia phả.</p>
              ) : history.isError ? (
                <WorkspaceProblem
                  error={history.error}
                  scope="nhật ký hoạt động"
                  retry={() => void history.refetch()}
                  compact
                />
              ) : history.isPending ? (
                <p role="status">Đang tải hoạt động…</p>
              ) : !history.data.content.length ? (
                <p className="muted">Chưa có hoạt động được ghi nhận.</p>
              ) : (
                <ol className="dashboard-recent-activity">
                  {history.data.content.map((entry) => (
                    <li key={entry.id}>
                      <History size={16} aria-hidden="true" />
                      <div>
                        <p>
                          <strong>{historyLabel(entry.actionType, entry.entityType)}</strong>
                        </p>
                        <p className="muted small">{activityDetail(entry)}</p>
                        <time dateTime={entry.createdAt}>
                          {formatServerDateTime(entry.createdAt)}
                        </time>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          ) : (
            <section className="card dashboard-panel">
              <div className="dashboard-section-heading">
                <h2>Ký ức và câu chuyện dòng họ</h2>
                <Link
                  to={site.data?.content.length ? '/website' : '/members'}
                  className="text-link"
                >
                  {site.data?.content.length ? 'Trang dòng họ' : 'Xem hồ sơ'}
                  <ArrowRight size={15} />
                </Link>
              </div>
              <div className="dashboard-activity">
                {site.data?.content.slice(0, 3).map((post) => (
                  <Link
                    to={`/website?post=${encodeURIComponent(post.slug)}`}
                    key={post.slug}
                    {...intentProps(() => warmPost(post.slug))}
                  >
                    <div className="dashboard-activity-marker">
                      <Newspaper size={16} />
                    </div>
                    <div>
                      <h3>
                        <Shared name={sharedName.post(post.slug)}>
                          <span className="vt-text">{post.title}</span>
                        </Shared>
                      </h3>
                      {post.excerpt && <p>{post.excerpt}</p>}
                      <small>
                        Bài viết của dòng họ
                        {post.publishedAt ? ` · ${formatServerDateTime(post.publishedAt)}` : ''}
                      </small>
                    </div>
                    <ArrowRight size={18} />
                  </Link>
                ))}
                <Link to="/members">
                  <div className="dashboard-activity-marker">
                    <ScrollText size={16} />
                  </div>
                  <div>
                    <h3>Mỗi thành viên là một câu chuyện</h3>
                    <p>Tìm hiểu cuộc đời, ký ức và những mối liên hệ của các thế hệ.</p>
                    <small>Thành viên gia phả</small>
                  </div>
                  <ArrowRight size={18} />
                </Link>
              </div>
            </section>
          )}
        </div>
        <aside className="dashboard-secondary-column">
          <section className="card dashboard-panel">
            <div className="dashboard-section-heading">
              <h2>Sự kiện sắp tới</h2>
              <Link to="/events" className="text-link" aria-label="Xem toàn bộ lịch sự kiện">
                <ArrowRight size={17} />
              </Link>
            </div>
            <div className="dashboard-events">
              {upcoming.isError && (
                <WorkspaceProblem
                  error={upcoming.error}
                  scope="sự kiện"
                  retry={() => void upcoming.refetch()}
                  compact
                />
              )}
              {upcoming.data?.content.map((event) => {
                const date = eventDateParts(event.startTime);
                return (
                  <Link
                    key={event.id}
                    to={`/events/${event.id}`}
                    {...intentProps(() => warmEvent(event.id))}
                  >
                    <div className="dashboard-event-date">
                      <span>{date ? `THÁNG ${date.month}` : 'CHƯA'}</span>
                      <strong>{date?.day ?? '—'}</strong>
                    </div>
                    <div>
                      <h3>
                        <Shared name={sharedName.event(event.id)}>
                          <span className="vt-text">{event.name}</span>
                        </Shared>
                      </h3>
                      <p>{formatEventLong(event.startTime)}</p>
                      <small>{typeLabels[event.type]}</small>
                    </div>
                  </Link>
                );
              })}
              {upcoming.isSuccess && !upcoming.data.content.length && (
                <p className="muted">Chưa có sự kiện sắp diễn ra.</p>
              )}
            </div>
            <Link className="button button-secondary full-width" to="/events">
              <CalendarDays size={17} />
              Xem lịch dòng họ
            </Link>
          </section>
          <section className="card dashboard-panel">
            <div className="dashboard-section-heading">
              <h2>Dòng dõi của bạn</h2>
              <GitFork size={20} />
            </div>
            {personal && (
              <>
                <div
                  ref={sideGlide.ref}
                  className="dashboard-lineage-options"
                  aria-label="Chọn bên nội hoặc bên ngoại"
                >
                  {(
                    [
                      ['paternal', 'Bên nội'],
                      ['maternal', 'Bên ngoại'],
                    ] as const
                  ).map(([side, label]) => (
                    <button
                      key={side}
                      type="button"
                      aria-pressed={lineageSide === side}
                      onClick={() => setLineageSide(side)}
                    >
                      {label}
                    </button>
                  ))}
                  {sideGlide.pill}
                </div>
                <p className="dashboard-lineage-note">
                  Theo liên kết {lineageSide === 'paternal' ? 'cha' : 'mẹ, rồi cha của mẹ'} đã ghi
                  nhận trong {tree?.name}.
                </p>
              </>
            )}
            <div className="dashboard-lineage">
              {lineage.people.map((member) => (
                <Link
                  key={member.id}
                  to={`/members/${member.id}`}
                  aria-current={member.id === personal?.id ? 'true' : undefined}
                  {...intentProps(() => warmMember(member.id))}
                >
                  <Shared name={sharedName.portrait(member.id)}>
                    <Avatar name={member.fullName} />
                  </Shared>
                  <div>
                    <strong>
                      <Shared name={sharedName.person(member.id)}>
                        <span className="vt-text">{member.fullName}</span>
                      </Shared>
                    </strong>
                    <small>
                      {lifeYears(member)}
                      {member.id === personal?.id ? ' · Bạn' : ''}
                    </small>
                  </div>
                </Link>
              ))}
            </div>
            {!personal && (
              <p className="muted">
                {link.isPending || graph.isPending
                  ? 'Đang tìm hồ sơ gia phả liên kết với tài khoản…'
                  : 'Chưa có hồ sơ gia phả liên kết với tài khoản này. Quản trị viên dòng họ có thể gửi đề nghị liên kết để bạn xác nhận.'}
              </p>
            )}
            {personal && lineage.people.length === 1 && (
              <p className="dashboard-lineage-note">
                Chưa ghi nhận {lineageSide === 'paternal' ? 'cha' : 'mẹ'} của bạn trong gia phả.
              </p>
            )}
            {lineage.cyclic && (
              <p className="field-error" role="status">
                Liên kết cha mẹ có vòng lặp. Cần đối chiếu hồ sơ trước khi xác định dòng dõi.
              </p>
            )}
            <Link
              className="text-link"
              to={
                personal
                  ? `/tree?focus=${personal.id}`
                  : personal === undefined
                    ? '/account'
                    : '/tree'
              }
            >
              {personal ? 'Xem trên cây gia phả' : 'Liên kết hồ sơ gia phả'}
              <ArrowRight size={15} />
            </Link>
          </section>
          {unread.length > 0 && (
            <section className="card dashboard-panel">
              <div className="dashboard-section-heading">
                <h2>Thông báo mới</h2>
                <Bell size={20} />
              </div>
              <ul className="dashboard-inbox">
                {unread.slice(0, 3).map((item) => (
                  <InboxItem
                    key={item.id}
                    userId={userId}
                    clanId={clanId}
                    eventId={item.eventId}
                    title={item.title}
                    createdAt={item.createdAt}
                  />
                ))}
              </ul>
              <Link className="text-link" to="/notifications">
                Mở hộp thư <ArrowRight size={15} />
              </Link>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function InboxItem({
  userId,
  clanId,
  eventId,
  title,
  createdAt,
}: {
  userId: string;
  clanId: number;
  eventId: number;
  title: string;
  createdAt: string;
}) {
  const reminder = useReminderEvent(userId, clanId, eventId, title);
  const body = (
    <>
      <Bell size={16} aria-hidden="true" />
      <span>
        <strong>{reminder.resolving ? 'Đang tải tên sự kiện…' : reminder.title}</strong>
        <small>
          {reminder.event
            ? `Diễn ra ${formatEventLong(reminder.event.startTime)}`
            : `Nhận lúc ${formatServerDateTime(createdAt) ?? ''}`}
        </small>
      </span>
    </>
  );
  return (
    <li>
      {reminder.event ? <Link to={`/events/${reminder.event.id}`}>{body}</Link> : <div>{body}</div>}
    </li>
  );
}
