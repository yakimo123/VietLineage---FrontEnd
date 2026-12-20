import { usePersonalUnread } from '@/features/backend-notifications/use-personal-unread';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  GitFork,
  History,
  Newspaper,
  Plus,
  ScrollText,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Avatar, PageHeading } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { intentProps } from '@/shared/lib/intent';
import { Shared, sharedName } from '@/shared/lib/shared-transition';
import { useSession } from '@/features/auth/session';
import { backendEventsRepository } from '@/features/backend-events/repository';
import { eventDateParts, formatEventLong, typeLabels } from '@/features/backend-events/model';
import { daysLeftLabel } from '@/features/backend-events/pages/event-facts';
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
import { generationTotal, treeGenerations } from '@/features/backend-genealogy/generations';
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
  const { clan, clanId, trees, tree, isOwner, userId, state } = useActiveClan();
  // V6-3: a clan without any tree has one thing to do first, whatever else is quiet.
  const noTree = state === 'ready' && trees.length === 0;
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
  const totalUnread = usePersonalUnread(userId).data;
  const unread = inbox.data?.content.filter((item) => item.status !== 'READ') ?? [];
  const personal = link.data
    ? graph.data?.nodes.find((node) => node.id === link.data!.memberId)
    : undefined;
  const attentionItems = useMemo(() => {
    const items: {
      key: string;
      icon: typeof Users;
      title: string;
      description: string;
      to: string;
      actionLabel: string;
      role?: 'status';
    }[] = [];
    if (noTree)
      items.push({
        key: 'first-tree',
        icon: GitFork,
        title: 'Tạo cây gia phả đầu tiên',
        description: owner
          ? 'Dòng họ chưa có cây nào. Lập cây rồi thêm hồ sơ các đời, nối quan hệ cha mẹ và hôn phối.'
          : 'Dòng họ chưa có cây gia phả nào; chủ dòng họ sẽ lập cây đầu tiên.',
        to: '/tree',
        actionLabel: owner ? 'Lập cây gia phả' : 'Mở cây gia phả',
      });
    // With several trees, say which one the counts below belong to.
    const inTree = tree && trees.length > 1 ? ` trong cây “${tree.name}”` : '';
    if (owner && tree) {
      if (proposals.isError) {
        items.push({
          key: 'proposals-error',
          icon: ClipboardCheck,
          title: 'Đề xuất chờ phê duyệt',
          description: 'Chưa tải được số đề xuất. Mở danh sách để thử lại.',
          to: '/administration/approvals',
          actionLabel: 'Xem đề xuất',
          role: 'status',
        });
      } else if (proposals.data && proposals.data.pending.length > 0) {
        items.push({
          key: 'proposals',
          icon: ClipboardCheck,
          title: `${proposals.data.pending.length}${proposals.data.complete ? '' : '+'} đề xuất chờ phê duyệt`,
          description: 'Thành viên đã gửi đề xuất chỉnh sửa hồ sơ hoặc quan hệ gia đình.',
          to: '/administration/approvals',
          actionLabel: 'Xem đề xuất',
        });
      }
    }
    if (owner && graph.data) {
      const activeNodes = graph.data.nodes.filter((node) => !node.archived);
      const gen = treeGenerations(graph.data);
      const unplaced =
        activeNodes.length > 1 ? activeNodes.filter((node) => !gen.of.has(node.id)).length : 0;
      const unknownLife = activeNodes.filter((node) => node.lifeStatus === 'UNKNOWN').length;
      const missingBirth = activeNodes.filter((node) => node.birthYear == null).length;
      if (unplaced > 0) {
        items.push({
          key: 'unplaced-generation',
          icon: GitFork,
          title: `${unplaced} hồ sơ chưa có đời${inTree || ' trên cây'}`,
          description: 'Bổ sung quan hệ cha mẹ hoặc hôn phối để hiển thị đúng vị trí thế hệ.',
          to: '/tree',
          actionLabel: 'Mở phả đồ',
        });
      }
      if (unknownLife > 0) {
        items.push({
          key: 'unknown-life',
          icon: AlertCircle,
          title: `${unknownLife} hồ sơ chưa rõ tình trạng${inTree}`,
          description: 'Cập nhật đang sống hoặc đã mất để thống kê dòng họ đầy đủ hơn.',
          to: '/members?status=UNKNOWN',
          actionLabel: 'Rà soát ngay',
        });
      } else if (missingBirth > 0 && items.length < 2) {
        items.push({
          key: 'missing-birth',
          icon: AlertCircle,
          title: `${missingBirth} hồ sơ chưa có năm sinh${inTree}`,
          description: 'Bổ sung năm sinh giúp sắp xếp thứ bậc và dòng thời gian rõ ràng hơn.',
          to: '/members',
          actionLabel: 'Xem thành viên',
        });
      }
    }
    const nextEvent = upcoming.data?.content.find((event) => {
      const label = daysLeftLabel(event);
      if (!label) return false;
      const match = /^Còn (\d+) ngày$/.exec(label);
      return !match || Number(match[1]) <= 30;
    });
    if (nextEvent) {
      const label = daysLeftLabel(nextEvent);
      items.push({
        key: `event-${nextEvent.id}`,
        icon: CalendarDays,
        title: label ? `${nextEvent.name} · ${label.toLocaleLowerCase('vi')}` : nextEvent.name,
        description:
          nextEvent.type === 'MEMORIAL'
            ? 'Kiểm tra kế hoạch tổ chức, địa điểm và lời nhắc cho ngày giỗ sắp tới.'
            : 'Kiểm tra lịch trình, địa điểm và công tác chuẩn bị cho sự kiện.',
        to: `/events/${nextEvent.id}`,
        actionLabel: 'Mở sự kiện',
      });
    }
    if ((totalUnread ?? unread.length) > 0) {
      items.push({
        key: 'unread-inbox',
        icon: Bell,
        title: `${totalUnread ?? unread.length}${totalUnread == null && !inbox.data?.last ? '+' : ''} thông báo chưa đọc`,
        description: 'Lời nhắc sự kiện và cập nhật mới từ các dòng họ bạn tham gia.',
        to: '/notifications',
        actionLabel: 'Mở thông báo',
      });
    }
    return items;
  }, [
    noTree,
    trees.length,
    owner,
    tree,
    proposals.isError,
    proposals.data,
    graph.data,
    upcoming.data,
    totalUnread,
    unread.length,
    inbox.data?.last,
  ]);
  const attentionLoading =
    (owner && Boolean(tree) && proposals.isPending) ||
    (Boolean(tree) && graph.isPending) ||
    upcoming.isPending;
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
    <div className="dashboard-page api-dashboard-page">
      <PageHeading
        title={`Chào bạn, ${given || 'thành viên'}`}
        description={`Tổng quan dòng họ ${clanShortName(clan.name)}.`}
        actions={
          <>
            {owner && noTree ? (
              // V6-3: no tree yet, so the first step is making one, not adding a member.
              <Link className="button button-primary" to="/tree">
                <GitFork size={18} />
                Lập cây gia phả
              </Link>
            ) : (
              <>
                {owner && (
                  <Link className="button button-primary" to="/members/new">
                    <Plus size={18} />
                    Thêm thành viên
                  </Link>
                )}
                <Link
                  className={`button ${owner ? 'button-secondary' : 'button-primary'}`}
                  to="/tree"
                >
                  <GitFork size={18} />
                  Mở cây gia phả
                </Link>
              </>
            )}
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
          <section className="card dashboard-panel">
            <div className="dashboard-section-heading">
              <h2>Việc cần chú ý</h2>
              <ShieldCheck size={20} aria-hidden="true" />
            </div>
            {attentionItems.length > 0 ? (
              <div className="dashboard-attention">
                {attentionItems.map((item) => {
                  const ItemIcon = item.icon;
                  return (
                    <div key={item.key}>
                      <span className="dashboard-attention-icon">
                        <ItemIcon size={20} aria-hidden="true" />
                      </span>
                      <div>
                        <h3>{item.title}</h3>
                        <p role={item.role}>{item.description}</p>
                        <Link to={item.to} className="text-link">
                          {item.actionLabel} <ArrowRight size={15} aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : attentionLoading ? (
              <p className="muted" role="status">
                Đang kiểm tra các việc cần chú ý…
              </p>
            ) : (
              <div className="dashboard-attention-clear" role="status">
                <CheckCircle2 size={20} aria-hidden="true" />
                <div>
                  <strong>Không có việc cần xử lý</strong>
                  <p>Hồ sơ gia phả, đề xuất và lịch sự kiện của dòng họ đều đang ổn định.</p>
                </div>
              </div>
            )}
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
                          {formatServerDateTime(entry.createdAt, 'utc')}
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
                        {post.publishedAt
                          ? ` · ${formatServerDateTime(post.publishedAt, 'utc')}`
                          : ''}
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
                  : owner
                    ? 'Tài khoản của bạn chưa gắn với hồ sơ cá nhân trong cây gia phả này.'
                    : 'Chưa có hồ sơ gia phả liên kết với tài khoản này. Chủ dòng họ có thể gửi đề nghị liên kết để bạn xác nhận.'}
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
                  : owner
                    ? '/administration/permissions'
                    : '/account'
              }
            >
              {personal
                ? 'Xem trên cây gia phả'
                : owner
                  ? 'Tự liên kết hồ sơ của tôi'
                  : 'Liên kết hồ sơ gia phả'}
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
            : `Nhận lúc ${formatServerDateTime(createdAt, 'utc') ?? ''}`}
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
