import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  CalendarDays,
  Clock3,
  ExternalLink,
  Info,
  MapPin,
  Pencil,
  Send,
  Trash2,
  UserRound,
  Users,
} from 'lucide-react';
import { Badge, EmptyState, MoreActions, SavedMark } from '@/shared/ui';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import {
  problemKind,
  WorkspaceProblem,
  WorkspaceSkeleton,
} from '@/features/backend-workspace/WorkspaceStates';
import { useMemberProfile, useTreeFacts } from '@/features/backend-members/queries';
import { lifeYears } from '@/features/backend-genealogy/lineage';
import { useSession } from '@/features/auth/session';
import { PlanTab } from '@/features/backend-event-finance/PlanTab';
import { CashTab } from '@/features/backend-event-finance/CashTab';
import { ExpenseTab } from '@/features/backend-event-finance/ExpenseTab';
import { ReportTab } from '@/features/backend-event-finance/ReportTab';
import { EventTimeline } from '@/features/backend-event-finance/EventTimeline';
import { useEventPlan, useFinanceReport } from '@/features/backend-event-finance/queries';
import { moneyLabel } from '@/features/backend-donations/model';
import { backendEventsRepository as repository } from '../repository';
import { Shared, sharedName } from '@/shared/lib/shared-transition';
import { useGlide } from '@/shared/lib/glide';
import { nextTabIndex } from '@/shared/lib/tab-navigation';
import { eventDateParts, formatEventLong } from '../model';
import {
  eventBadge,
  eventTypeLabels,
  locationLine,
  publishHiddenReason,
  timeRangeLabel,
} from './event-facts';
import { useEventDetail, useLocations } from './queries';
import { EventGallery, MemberReminderNote, ReminderCard } from './EventSections';
import { EventBranchLabel, useEventBranches } from './EventBranchField';
import { EventAnnouncement } from './EventAnnouncement';
import { EventLocationMap } from './EventLocationMap';
import { EventInvitationDialog } from './EventInvitationDialog';
import '@/features/events/events.css';
import './api-events.css';

/** `?tab=plan` (or `cash`, `expenses`, `report`) opens a tab directly, e.g. from a campaign waiting for the plan. */
const eventTabs = [
  { key: 'info', label: 'Thông tin sự kiện' },
  { key: 'plan', label: 'Kế hoạch & dự toán' },
  { key: 'cash', label: 'Thu tiền mặt' },
  { key: 'expenses', label: 'Khoản chi' },
  { key: 'report', label: 'Báo cáo' },
] as const;
type EventTab = (typeof eventTabs)[number]['key'];

export function ApiEventDetailPage() {
  const { eventId: raw } = useParams();
  const eventId = /^[1-9]\d{0,15}$/.test(raw ?? '') ? Number(raw) : null;
  const { clan, clanId, isOwner, canManageEvents, tree, refresh } = useActiveClan();
  // The timeline on the information tab reads the plan itself (shared with the finance tabs):
  // opened straight from a link, nothing has loaded it yet, and an unread plan is not "chờ mở thu".
  const plan = useEventPlan(clanId, eventId ?? 0, eventId !== null && isOwner !== undefined);
  const access = useEventBranches(canManageEvents === false);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const detail = useEventDetail(clanId, eventId);
  const owner = access.canEdit(detail.data?.branchId);
  const locations = useLocations(clanId);
  const people = useTreeFacts(tree?.id);
  // Check linked profile visibility before publication or manual invitation sharing.
  const draft = owner && detail.data?.status !== 'CANCELLED' ? detail.data : undefined;
  const linked = useMemberProfile(
    draft?.relatedTreeId ?? undefined,
    draft?.relatedMemberId ?? undefined,
  );
  const { session } = useSession();
  const [invitationOpen, setInvitationOpen] = useState(false);
  const [confirm, setConfirm] = useState<'publish' | 'cancel' | 'delete' | null>(null);
  // Money comes in only while the plan collects or after it closes; settled books are final.
  const holdsMoney = plan.data?.state === 'FUNDRAISING' || plan.data?.state === 'CLOSED';
  const money = useFinanceReport(clanId, eventId ?? 0, confirm === 'cancel' && holdsMoney);
  // The event just published here (by id): its own confirmation replaces “Đã lưu sự kiện.”.
  const [published, setPublished] = useState<number | null>(null);
  const tab: EventTab = eventTabs.find((item) => item.key === params.get('tab'))?.key ?? 'info';
  const tabGlide = useGlide<HTMLDivElement>(tab);
  const setTab = (value: EventTab) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === 'info') next.delete('tab');
        else next.set('tab', value);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  const action = useMutation({
    mutationFn: async (kind: 'publish' | 'cancel' | 'delete') => {
      const event = detail.data!;
      if (kind === 'delete') return repository.remove(clanId, event.id, event.version);
      return repository.transition(clanId, event.id, event.version, kind);
    },
    onSuccess: (_, kind) => {
      setConfirm(null);
      refresh();
      if (kind === 'delete') {
        void navigate('/events', { replace: true });
        return;
      }
      if (kind === 'publish') setPublished(detail.data!.id);
      // “Đã lưu sự kiện.” belonged to the save that came before this step.
      if (params.has('saved'))
        setParams(
          (current) => {
            const next = new URLSearchParams(current);
            next.delete('saved');
            return next;
          },
          { replace: true },
        );
    },
  });
  if (eventId === null)
    return (
      <EmptyState
        title="Không tìm thấy sự kiện"
        action={
          <Link className="button button-primary" to="/events">
            Về lịch sự kiện
          </Link>
        }
      />
    );
  if (detail.isPending) return <WorkspaceSkeleton rows={4} label="Đang tải sự kiện…" />;
  if (detail.isError)
    return (
      <div className="event-detail-page">
        <Link className="back-link" to="/events">
          <ArrowLeft size={17} aria-hidden="true" />
          Lịch sự kiện
        </Link>
        <WorkspaceProblem
          error={detail.error}
          scope="sự kiện này"
          description={
            problemKind(detail.error) === 'missing'
              ? 'Sự kiện có thể đã bị xóa hoặc chưa được công bố.'
              : undefined
          }
          // An event that is gone does not come back by trying again; the link above leads back (V9).
          retry={problemKind(detail.error) === 'missing' ? undefined : () => void detail.refetch()}
        />
      </div>
    );
  const event = detail.data;
  const location = event.locationId ? locations.data?.byId.get(event.locationId) : undefined;
  const member = event.relatedMemberId ? people.facts?.byId.get(event.relatedMemberId) : undefined;
  const hiddenReason = publishHiddenReason(
    linked.data?.id === event.relatedMemberId ? linked.data : undefined,
    location,
  );
  const badge = eventBadge(event);
  const date = eventDateParts(event.startTime);
  const memorial = event.type === 'MEMORIAL';
  const generation = member ? people.facts?.generations.of.get(member.id) : undefined;
  // The server names the organizer by account only; show a clear clan label until organizerName is returned.
  const mine = session?.user.id != null && event.organizerId === Number(session.user.id);
  const organizer = mine ? 'Bạn' : 'Ban quản trị dòng họ';
  const responsible =
    event.responsibleName ||
    (event.responsibleUserId ? 'Tài khoản được giao phụ trách' : 'Chưa phân công');
  const locationAddress = locationLine(location);
  const { latitude, longitude } = location ?? {};
  const hasCoordinates = location && latitude != null && longitude != null;
  const destination = hasCoordinates
    ? `${latitude},${longitude}`
    : [location?.name.trim(), locationAddress].filter(Boolean).join(', ');
  const intro = event.description?.split(/\n+/)[0]?.trim();
  const invitationAllowed =
    owner &&
    event.status === 'PUBLISHED' &&
    (!event.relatedMemberId ||
      (linked.data?.id === event.relatedMemberId &&
        linked.data.visibility === 'MEMBERS_ONLY' &&
        (!linked.data.archived || !!linked.data.importedToTreeId))) &&
    (!event.locationId || (location != null && location.visibility !== 'PRIVATE'));
  const compactHeader = tab !== 'info';
  return (
    <div className="event-detail-page">
      {compactHeader ? (
        <header className="event-compact-bar card">
          <Link className="back-link" to="/events" aria-label="Về lịch sự kiện">
            <ArrowLeft size={17} aria-hidden="true" />
            <span>Lịch sự kiện</span>
          </Link>
          <span className="event-compact-date">
            <CalendarDays size={15} aria-hidden="true" />
            {date
              ? `${String(date.day).padStart(2, '0')}/${String(date.month).padStart(2, '0')}/${date.year}`
              : 'Chưa ấn định'}
          </span>
          <h1 className="event-compact-title">
            <Shared name={sharedName.event(event.id)}>
              <span className="vt-text">{event.name}</span>
            </Shared>
          </h1>
          <span className="event-information-status">
            <Badge tone={badge.tone}>{badge.label}</Badge>
          </span>
          {owner && event.status !== 'CANCELLED' && (
            <div className="inline-actions event-compact-actions">
              <Link className="button button-secondary" to={`/events/${event.id}/edit`}>
                <Pencil size={15} aria-hidden="true" />
                Chỉnh sửa
              </Link>
              {event.status === 'DRAFT' && (
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => setConfirm('publish')}
                >
                  <Send size={15} aria-hidden="true" />
                  Công bố
                </button>
              )}
            </div>
          )}
        </header>
      ) : (
        <>
          <Link className="back-link" to="/events">
            <ArrowLeft size={17} aria-hidden="true" />
            Lịch sự kiện
          </Link>
          <div className="event-detail-topline">
            <span className="event-scope-pill">
              <Users size={14} aria-hidden="true" />
              Phạm vi: <EventBranchLabel branchId={event.branchId} />
            </span>
            {owner && event.status !== 'CANCELLED' && (
              <div className="inline-actions">
                <Link className="button button-secondary" to={`/events/${event.id}/edit`}>
                  <Pencil size={16} aria-hidden="true" />
                  Chỉnh sửa sự kiện
                </Link>
                {event.status === 'DRAFT' && (
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => setConfirm('publish')}
                  >
                    <Send size={16} aria-hidden="true" />
                    Công bố sự kiện
                  </button>
                )}
                {/* Cancelling or deleting stays one step away, still asked through ConfirmDialog. */}
                {event.status === 'PUBLISHED' && (
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={!invitationAllowed}
                    aria-describedby={
                      invitationAllowed ? undefined : 'event-invitation-unavailable'
                    }
                    onClick={() => setInvitationOpen(true)}
                  >
                    Tạo thư mời
                  </button>
                )}
                {(event.status === 'PUBLISHED' || event.status === 'DRAFT') && (
                  <MoreActions>
                    {event.status === 'PUBLISHED' ? (
                      <button
                        type="button"
                        className="is-danger"
                        onClick={() => setConfirm('cancel')}
                      >
                        <Ban size={16} aria-hidden="true" />
                        Hủy sự kiện
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="is-danger"
                        onClick={() => setConfirm('delete')}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                        Xóa bản nháp
                      </button>
                    )}
                  </MoreActions>
                )}
              </div>
            )}
          </div>
          {/* On its own line so the header buttons stay aligned. */}
          {owner && event.status === 'PUBLISHED' && !invitationAllowed && (
            <p id="event-invitation-unavailable" className="event-invitation-unavailable">
              Chưa xác minh được thông tin sự kiện có thể chia sẻ.
            </p>
          )}
          {params.get('saved') === '1' && (
            <p className="notice" role="status">
              <SavedMark size={18} /> Đã lưu sự kiện.
              {/* V6-6: say whether members can already see it. */}
              {event.status === 'PUBLISHED'
                ? ' Sự kiện đang công bố: thành viên có quyền xem có thể mở sự kiện.'
                : event.status === 'DRAFT'
                  ? ' Đây là bản nháp: thành viên chưa thấy cho tới khi công bố.'
                  : ''}
            </p>
          )}
          {published === event.id && event.status === 'PUBLISHED' && (
            <p className="notice" role="status">
              <SavedMark size={18} /> Đã công bố sự kiện. Thành viên dòng họ giờ đã xem được sự kiện
              này.
            </p>
          )}
          {event.status === 'DRAFT' && (
            <p className="notice" role="status">
              Bản nháp chưa công bố — thành viên dòng họ chưa thấy sự kiện này.
              {!event.startTime && ' Hãy chọn ngày giờ trước khi công bố.'}
            </p>
          )}
          {event.status === 'CANCELLED' && (
            <p className="notice api-notice-muted" role="status">
              Sự kiện đã được hủy. Thông tin được giữ lại để tra cứu.
            </p>
          )}
          <header
            className={`event-detail-hero card${event.status === 'CANCELLED' ? ' is-cancelled' : ''}`}
          >
            <div className="event-date-block" aria-hidden="true">
              {date ? (
                <>
                  <span>THG {date.month}</span>
                  <strong>{String(date.day).padStart(2, '0')}</strong>
                  <span>{date.year}</span>
                </>
              ) : (
                <>
                  <span>CHƯA</span>
                  <strong>—</strong>
                  <span>ẤN ĐỊNH</span>
                </>
              )}
            </div>
            <div className="event-detail-hero-body">
              <div className="event-card-labels">
                <span className={`event-category${memorial ? ' event-category-gold' : ''}`}>
                  {eventTypeLabels[event.type].toLocaleUpperCase('vi')}
                </span>
                <span className="event-information-status">
                  <Badge tone={badge.tone}>{badge.label}</Badge>
                </span>
              </div>
              <h1>
                <Shared name={sharedName.event(event.id)}>
                  <span className="vt-text">{event.name}</span>
                </Shared>
              </h1>
              {/* V6-6: no stock sentence standing in for a description nobody wrote. */}
              {intro && <p>{intro}</p>}
              <div className="event-hero-facts">
                <span>
                  <CalendarDays size={16} aria-hidden="true" />
                  {event.startTime
                    ? formatEventLong(event.startTime).split(' · ')[0]
                    : 'Chưa ấn định ngày'}
                </span>
                <span>
                  <Clock3 size={16} aria-hidden="true" />
                  {timeRangeLabel(event)}
                </span>
                <span>
                  <MapPin size={16} aria-hidden="true" />
                  {location?.name ?? 'Chưa chọn địa điểm'}
                </span>
                {event.relatedMemberId && (
                  <span>
                    <UserRound size={16} aria-hidden="true" />
                    {memorial ? 'Giỗ' : 'Liên quan'}:{' '}
                    {member ? (
                      <Link to={`/members/${member.id}`}>{member.fullName}</Link>
                    ) : (
                      'hồ sơ trong gia phả'
                    )}
                  </span>
                )}
              </div>
            </div>
          </header>
        </>
      )}
      <div
        ref={tabGlide.ref}
        className="event-detail-tabs"
        role="tablist"
        aria-label="Nội dung sự kiện"
      >
        {eventTabs.map((item, index) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            id={`event-${event.id}-tab-${item.key}`}
            aria-selected={tab === item.key}
            aria-controls={`event-${event.id}-panel-${item.key}`}
            tabIndex={tab === item.key ? 0 : -1}
            onKeyDown={(press) => {
              const next = nextTabIndex(press.key, index, eventTabs.length);
              if (next === null || press.ctrlKey || press.altKey || press.metaKey) return;
              press.preventDefault();
              const target = eventTabs[next]!;
              setTab(target.key);
              document.getElementById(`event-${event.id}-tab-${target.key}`)?.focus();
            }}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
        {tabGlide.pill}
      </div>
      <div
        key={tab}
        className="event-tab-panel"
        id={`event-${event.id}-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`event-${event.id}-tab-${tab}`}
        tabIndex={0}
      >
        {tab === 'plan' ? (
          <PlanTab clanId={clanId} event={event} isOwner={isOwner} />
        ) : tab === 'cash' ? (
          <CashTab
            clanId={clanId}
            event={event}
            isOwner={isOwner}
            onOpenPlan={() => setTab('plan')}
          />
        ) : tab === 'expenses' ? (
          <ExpenseTab
            clanId={clanId}
            event={event}
            isOwner={isOwner}
            onOpenPlan={() => setTab('plan')}
          />
        ) : tab === 'report' ? (
          <ReportTab clanId={clanId} event={event} isOwner={isOwner} onOpenTab={setTab} />
        ) : (
          <div className="event-detail-layout">
            <div className="event-detail-main">
              {plan.data !== undefined ? (
                <EventTimeline event={event} plan={plan.data} onOpenPlan={() => setTab('plan')} />
              ) : plan.isError ? (
                <WorkspaceProblem
                  compact
                  error={plan.error}
                  scope="mốc thời gian của sự kiện"
                  retry={() => void plan.refetch()}
                />
              ) : (
                <WorkspaceSkeleton rows={1} label="Đang tải mốc thời gian…" />
              )}
              {memorial && (
                <section className="card event-detail-section event-honoree-card">
                  <h2>
                    <UserRound size={23} aria-hidden="true" />
                    Người được giỗ
                  </h2>
                  {member ? (
                    <div className="event-honoree">
                      <div>
                        <strong>{member.fullName}</strong>
                        <span>
                          {[generation ? `Đời thứ ${generation}` : null, lifeYears(member)]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        {member.lifeStatus !== 'DECEASED' && (
                          <span className="event-honoree-warning">
                            Hồ sơ này chưa ghi là đã mất; hãy kiểm tra lại người được giỗ.
                          </span>
                        )}
                      </div>
                      <div className="event-card-links">
                        <Link className="text-link" to={`/members/${member.id}`}>
                          Xem hồ sơ
                          <ArrowRight size={15} aria-hidden="true" />
                        </Link>
                        <Link className="text-link" to={`/tree?focus=${member.id}`}>
                          Xem trên cây
                          <ArrowRight size={15} aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <p className="muted">
                      {event.relatedMemberId
                        ? 'Hồ sơ người được giỗ không có trong cây bạn đang xem.'
                        : `Chưa chọn người được giỗ.${owner ? ' Hãy sửa sự kiện và chọn người đã mất trong gia phả.' : ''}`}
                    </p>
                  )}
                  <p className="event-honoree-note">
                    Người được giỗ là người đã mất trong gia phả; người tổ chức là người còn sống
                    đứng ra làm giỗ.
                  </p>
                </section>
              )}
              <section className="card event-detail-section">
                <h2>
                  <Info size={23} aria-hidden="true" />
                  Thông tin sự kiện
                </h2>
                <p className="event-description">
                  {event.description || 'Chưa có mô tả chi tiết cho sự kiện này.'}
                </p>
                <dl className="event-information-grid">
                  <div>
                    <dt>Loại sự kiện</dt>
                    <dd>{eventTypeLabels[event.type]}</dd>
                  </div>
                  <div>
                    <dt>Người tạo sự kiện</dt>
                    <dd>{organizer}</dd>
                  </div>
                  <div>
                    <dt>{memorial ? 'Người phụ trách tổ chức giỗ' : 'Người phụ trách tổ chức'}</dt>
                    <dd>
                      {event.responsibleName ||
                        (event.responsibleUserId
                          ? 'Tài khoản được giao phụ trách'
                          : 'Chưa phân công')}
                    </dd>
                  </div>
                  <div>
                    <dt>Phạm vi</dt>
                    <dd>
                      <EventBranchLabel branchId={event.branchId} />
                    </dd>
                  </div>
                </dl>
              </section>
              {owner && <EventAnnouncement key={`${event.id}:${event.version}`} event={event} />}
              {owner ? (
                <ReminderCard
                  clanId={clanId}
                  event={event}
                  onChanged={() => void detail.refetch()}
                />
              ) : (
                <MemberReminderNote />
              )}
              <EventGallery
                clanId={clanId}
                event={event}
                owner={canManageEvents === true}
                onChanged={() => void detail.refetch()}
              />
            </div>
            <aside className="event-detail-sidebar">
              <section className="card event-location-card">
                <h2>
                  <MapPin size={17} aria-hidden="true" />
                  Thời gian &amp; địa điểm
                </h2>
                <div className="event-location-fact">
                  <CalendarDays size={19} aria-hidden="true" />
                  <div>
                    <strong>
                      {event.startTime
                        ? formatEventLong(event.startTime).split(' · ')[0]
                        : 'Chưa ấn định ngày'}
                    </strong>
                    <span>{timeRangeLabel(event)}</span>
                  </div>
                </div>
                <div className="event-location-fact">
                  <MapPin size={19} aria-hidden="true" />
                  <div>
                    <strong>{location?.name ?? 'Chưa chọn địa điểm'}</strong>
                    <span>{locationAddress || 'Chưa cập nhật địa chỉ chi tiết.'}</span>
                  </div>
                </div>
                {hasCoordinates ? (
                  <EventLocationMap
                    latitude={latitude}
                    longitude={longitude}
                    name={location.name}
                  />
                ) : (
                  location && (
                    <p className="event-map-note">
                      Địa điểm chưa có tọa độ để hiển thị trên bản đồ.
                      {owner && ' Hãy cập nhật địa điểm bằng ô Tìm trên bản đồ.'}
                    </p>
                  )
                )}
                {destination && (
                  <div className="event-card-links event-location-links">
                    <a
                      className="text-link"
                      href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&dir_action=navigate`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink size={15} aria-hidden="true" />
                      Mở trong Google Maps
                    </a>
                  </div>
                )}
              </section>
              <section className="card event-organizer-card">
                <div className="event-rsvp-heading">
                  <h2>Ban tổ chức</h2>
                </div>
                <div>
                  <span className="event-organizer-icon">
                    <Users size={25} aria-hidden="true" />
                  </span>
                  <div>
                    <strong>{organizer}</strong>
                    <p>Người tạo sự kiện · {clan.name}</p>
                    <p className="muted">
                      {memorial ? 'Phụ trách tổ chức giỗ' : 'Người phụ trách'}:{' '}
                      <strong>{responsible}</strong>
                    </p>
                  </div>
                </div>
                <p className="muted small">
                  Thành viên liên hệ trực tiếp ban tổ chức hoặc người phụ trách để báo tham dự.
                </p>
                <Link className="text-link" to="/members">
                  Xem thành viên dòng họ
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </section>
            </aside>
          </div>
        )}
      </div>
      {invitationOpen && invitationAllowed && (
        <EventInvitationDialog
          key={`${clanId}:${event.id}:${event.version}`}
          initial={{
            clan: clan.name,
            event: event.name,
            recipient: 'Quý thành viên và khách mời',
            time: event.startTime
              ? `${formatEventLong(event.startTime).split(' · ')[0]} · ${timeRangeLabel(event)}`
              : 'Chưa ấn định',
            location:
              [location?.name, locationAddress].filter(Boolean).join(' · ') || 'Chưa cập nhật',
            organizer: event.responsibleName || 'Ban tổ chức dòng họ',
            message: 'Trân trọng kính mời quý vị đến tham dự sự kiện cùng dòng họ.',
          }}
          onClose={() => setInvitationOpen(false)}
        />
      )}
      <ConfirmDialog
        open={confirm !== null}
        title={
          confirm === 'publish'
            ? 'Công bố sự kiện?'
            : confirm === 'cancel'
              ? 'Hủy sự kiện?'
              : 'Xóa bản nháp?'
        }
        confirmLabel={
          confirm === 'publish' ? 'Công bố' : confirm === 'cancel' ? 'Hủy sự kiện' : 'Xóa bản nháp'
        }
        cancelLabel={confirm === 'cancel' ? 'Giữ sự kiện' : 'Để sau'}
        danger={confirm !== 'publish'}
        pending={action.isPending}
        error={action.error}
        onClose={() => {
          setConfirm(null);
          action.reset();
        }}
        onConfirm={() => confirm && action.mutate(confirm)}
      >
        {confirm === 'publish' ? (
          <>
            <p>
              Thành viên dòng họ thấy sự kiện ngay trong mục Sự kiện và nhận lời nhắc trong ứng dụng
              đúng giờ đã đặt, trừ người đã tắt nhắc cho loại sự kiện này.
            </p>
            {hiddenReason && (
              <p>
                <strong>Lưu ý:</strong> {hiddenReason}
              </p>
            )}
          </>
        ) : confirm === 'cancel' ? (
          <>
            <p>
              Thành viên vẫn thấy sự kiện với nhãn “Đã hủy”; lời nhắc chưa gửi sẽ dừng. Sẽ không có
              tin báo hủy gửi tới thành viên, hãy nhắn mọi người nếu cần.
            </p>
            <p>Sự kiện đã hủy không sửa lại được; muốn tổ chức lại cần tạo sự kiện mới.</p>
            {holdsMoney && <CancelMoneyNote money={money} />}
          </>
        ) : (
          <p>
            Bản nháp sẽ bị xóa hẳn; thành viên chưa thấy bản nháp nên lịch của họ không đổi. Bản
            nháp còn ảnh hoặc lời nhắc thì chưa xóa được, hãy gỡ trước.
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}

/**
 * Round 7, P1-2: cancelling refunds nothing and closes no campaign, so the dialog says how much
 * money the event still holds and where the rest is done.
 */
function CancelMoneyNote({ money }: { money: ReturnType<typeof useFinanceReport> }) {
  if (money.isPending) return <p>Đang kiểm tra tiền của sự kiện…</p>;
  if (money.isError)
    return <p>Chưa đọc được số tiền sự kiện đang giữ; hãy xem tab Báo cáo trước khi hủy.</p>;
  const report = money.data;
  if (report.totalReceived === 0 && report.balance === 0) return null;
  return (
    <p>
      <strong>Sự kiện đang giữ {moneyLabel(report.balance)}</strong> (đã thu{' '}
      {moneyLabel(report.totalReceived)}, đã chi {moneyLabel(report.totalSpent)}). Hủy sự kiện không
      tự hoàn tiền và không tự đóng đợt đóng góp: sau khi hủy, sự kiện không nhận thêm phiếu thu
      tiền mặt; hoàn tiền, khoản chi, đóng thu và quyết toán vẫn làm ở các tab tài chính.
    </p>
  );
}
