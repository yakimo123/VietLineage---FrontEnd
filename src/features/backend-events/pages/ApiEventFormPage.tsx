import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarDays,
  Flame,
  Info,
  LockKeyhole,
  MapPin,
  NotebookPen,
  Plus,
  RefreshCw,
  Save,
  Send,
  Settings2,
  Sparkles,
} from 'lucide-react';
import { Badge, EmptyState, PageHeading } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useGlide } from '@/shared/lib/glide';
import { focusFirstInvalidControl } from '@/features/auth/form-focus';
import { useSession } from '@/features/auth/session';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { MemberPicker } from '@/features/backend-members/MemberPicker';
import { DayField, TimeSelect } from '@/features/backend-common/DateTimeField';
import { useTreeFacts } from '@/features/backend-members/queries';
import { backendEventsRepository as repository } from '../repository';
import {
  eventDateParts,
  formatEventLong,
  locationLabels,
  vietnamWallClock,
  type EventType,
  type ServerEvent,
} from '../model';
import { eventTypeLabels } from './event-facts';
import { draftOf, listFields, rebaseDraft, type EventDraft } from './event-draft';
import { PlaceFields } from './PlaceFields';
import { PlacesSheet } from './PlacesSheet';
import { emptyPlace, placeInput, placeProblem, type PlaceDraft } from './place-draft';
import { useEventDetail, useLocations } from './queries';
import { EventBranchField, useEventBranches } from './EventBranchField';
import { ResponsibleUserField } from './ResponsibleUserField';
import '@/features/events/events.css';
import '@/features/events/event-form.css';
import '@/features/backend-members/api-members.css';
import './api-events.css';
import { FormSaveBar } from '@/shared/ui/FormSaveBar';

type Draft = EventDraft;

/** V6-5: one sentence for a reversed range, naming both the date and the time. */
const END_BEFORE_START =
  'Thời điểm kết thúc cần sau thời điểm bắt đầu (kiểm tra cả ngày và giờ kết thúc).';
const INVALID_START_DAY = 'Hãy nhập ngày bắt đầu hợp lệ.';
const INVALID_END_DAY = 'Hãy nhập ngày kết thúc hợp lệ.';

const reasonTexts: Record<string, string> = {
  NO_OCCURRENCE: 'Năm này không có ngày giỗ tương ứng (ví dụ tháng nhuận không xuất hiện).',
  ALIVE_PROFILE_NOT_ELIGIBLE: 'Hồ sơ đang ghi là còn sống nên chưa có ngày giỗ.',
  EXACT_ANNIVERSARY_REQUIRED: 'Hồ sơ chưa ghi ngày giỗ chính xác (đủ ngày, tháng và loại lịch).',
  RECURRING_DATE_REQUIRED: 'Ngày giỗ trong hồ sơ cần có đủ ngày và tháng.',
  SOLAR_DATE_ABSENT: 'Chưa đổi được ngày giỗ sang dương lịch cho năm này.',
  LUNAR_MONTH_KIND_REQUIRED: 'Cần ghi rõ ngày giỗ thuộc tháng thường hay tháng nhuận.',
  LEAP_POLICY_REQUIRED: 'Cần chọn cách tính giỗ tháng nhuận trong Cài đặt dòng họ.',
  DAY30_POLICY_REQUIRED: 'Cần chọn cách tính giỗ ngày 30 âm lịch trong Cài đặt dòng họ.',
};

function saveError(error: unknown) {
  if (error instanceof ApiError && error.status === 401)
    return 'Sự kiện chưa được lưu. Sau khi đăng nhập lại, hãy kiểm tra nội dung rồi bấm lưu.';
  if (error instanceof ApiError && error.errorCode === 'EVENT_VERSION_CONFLICT')
    return 'Sự kiện vừa được cập nhật ở nơi khác nên thay đổi chưa được lưu. Nội dung bạn nhập vẫn giữ nguyên.';
  if (error instanceof ApiError && error.errorCode === 'EVENT_REFERENCE_NOT_SHAREABLE')
    return 'Hồ sơ hoặc địa điểm đã chọn đang ở chế độ riêng tư nên không thể gắn vào sự kiện đã công bố.';
  if (error instanceof ApiError && error.errorCode === 'INVALID_EVENT_REFERENCE')
    return 'Chi, hồ sơ, địa điểm hoặc người phụ trách không còn hợp lệ. Với sự kiện chi, chọn hồ sơ thuộc chi và trưởng chi hoặc tài khoản thuộc chi.';
  if (error instanceof ApiError && error.errorCode === 'EVENT_STATE_CONFLICT')
    return 'Sự kiện không còn ở trạng thái cho phép thao tác này. Hãy mở lại sự kiện để xem trạng thái mới.';
  return error instanceof Error ? error.message : 'Chưa lưu được sự kiện. Vui lòng thử lại.';
}

/** The changes are saved as a draft; only publishing it failed. */
function publishError(error: unknown) {
  if (error instanceof ApiError && error.status === 0)
    return 'Đã lưu bản nháp nhưng chưa xác nhận được việc công bố vì kết nối bị gián đoạn. Hãy kiểm tra lại trong lịch sự kiện.';
  if (error instanceof ApiError && error.errorCode === 'EVENT_VERSION_CONFLICT')
    return 'Đã lưu bản nháp nhưng chưa công bố được vì sự kiện vừa được cập nhật ở nơi khác.';
  return `Đã lưu bản nháp nhưng chưa công bố được. ${saveError(error)}`;
}

export function ApiEventCreatePage() {
  const { clanId, tree, canManageEvents } = useActiveClan();
  const access = useEventBranches(canManageEvents === false);
  if (canManageEvents === undefined || (canManageEvents === false && access.isPending))
    return <WorkspaceSkeleton rows={4} label="Đang kiểm tra quyền…" />;
  if (canManageEvents === false && access.isError)
    return (
      <WorkspaceProblem
        error={access.error}
        scope="quyền quản lý chi"
        retry={() => void access.refetch()}
      />
    );
  if (!access.canCreate) return <OwnerOnly />;
  const defaultBranch = canManageEvents
    ? undefined
    : (access.managed.find((branch) => branch.treeId === tree?.id) ?? access.managed[0]);
  return <EventForm key={clanId} initialBranchId={defaultBranch?.id} />;
}

export function ApiEventEditPage() {
  const { eventId: raw } = useParams();
  const eventId = /^[1-9]\d{0,15}$/.test(raw ?? '') ? Number(raw) : null;
  const { clanId, canManageEvents } = useActiveClan();
  const detail = useEventDetail(clanId, eventId);
  const access = useEventBranches(canManageEvents === false);
  if (
    (canManageEvents === false && access.isPending) ||
    canManageEvents === undefined ||
    (eventId !== null && detail.isPending)
  )
    return <WorkspaceSkeleton rows={4} label="Đang tải sự kiện…" />;
  if (canManageEvents === false && access.isError)
    return (
      <WorkspaceProblem
        error={access.error}
        scope="quyền quản lý chi"
        retry={() => void access.refetch()}
      />
    );
  if (!access.canCreate) return <OwnerOnly />;
  if (detail.data && !access.canEdit(detail.data.branchId)) return <OwnerOnly />;
  // Once loaded, a failed or newer re-read never replaces the form: the draft stays on screen.
  if (
    eventId === null ||
    (!detail.data && detail.error instanceof ApiError && detail.error.status === 404)
  )
    return (
      <EmptyState
        title="Không tìm thấy sự kiện"
        action={
          <Link className="button button-primary" to="/events">
            Về danh sách sự kiện
          </Link>
        }
      />
    );
  if (eventId === null || !detail.data)
    return detail.error ? (
      <WorkspaceProblem
        error={detail.error}
        scope="sự kiện này"
        retry={() => void detail.refetch()}
      />
    ) : (
      <EmptyState title="Không tìm thấy sự kiện" />
    );
  return <EventForm key={detail.data.id} event={detail.data} />;
}

function CancelledEvent() {
  return (
    <EmptyState
      title="Sự kiện đã hủy"
      description="Sự kiện đã hủy không thể chỉnh sửa. Hãy tạo sự kiện mới nếu cần tổ chức lại."
      action={
        <Link className="button button-primary" to="/events/new">
          Tạo sự kiện mới
        </Link>
      }
    />
  );
}

function OwnerOnly() {
  return (
    <EmptyState
      icon={<LockKeyhole size={30} aria-hidden="true" />}
      title="Bạn chưa có quyền quản lý sự kiện này"
      description="Bạn vẫn xem được lịch sự kiện và nhận lời nhắc trong mục Thông báo."
      action={
        <Link className="button button-primary" to="/events">
          Về lịch sự kiện
        </Link>
      }
    />
  );
}

function EventForm({ event, initialBranchId }: { event?: ServerEvent; initialBranchId?: number }) {
  const form = useRef<HTMLFormElement>(null);
  const { needsReauthentication } = useSession();
  const navigate = useNavigate();
  const client = useQueryClient();
  const { clan, clanId, userId, tree, refresh, isOwner, canManageEvents } = useActiveClan();
  const locations = useLocations(clanId);
  const branchOptions = useEventBranches();
  /** The server copy the owner started from; saves carry its version. */
  const [base, setBase] = useState(event);
  const [initial, setInitial] = useState<Draft>(() =>
    initialBranchId ? { ...draftOf(), branchId: initialBranchId } : draftOf(event),
  );
  const [draft, setDraft] = useState(initial);
  const people = useTreeFacts(
    branchOptions.all.find((b) => b.id === draft.branchId)?.treeId ?? tree?.id,
  );
  const [place, setPlace] = useState<PlaceDraft | null>(null);
  const [placesOpen, setPlacesOpen] = useState(false);
  const [error, setError] = useState('');
  const [incompleteStart, setIncompleteStart] = useState(false);
  const [incompleteEnd, setIncompleteEnd] = useState(false);
  const [dateReset, setDateReset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [merged, setMerged] = useState('');
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((previous) => ({ ...previous, [key]: value }));
  const dirty =
    JSON.stringify(draft) !== JSON.stringify(initial) ||
    place !== null ||
    incompleteStart ||
    incompleteEnd;
  const guard = useUnsavedChanges({
    dirty,
    pending: busy,
    description: 'Sự kiện chưa được lưu. Rời trang sẽ bỏ các thông tin đã nhập.',
  });
  // A draft saved from this create form (publishing it failed) is watched like an opened event.
  const created = useEventDetail(clanId, event ? null : (base?.id ?? null));
  const current = event ?? created.data;
  // Someone else saved the event since the form opened (seen on a re-read or after a refusal).
  const newer = current && base && current.version > base.version ? current : null;
  const typedFields = useMemo(
    () => (newer ? rebaseDraft(initial, draft, draftOf(newer)) : null),
    [newer, initial, draft],
  );
  useEffect(() => {
    // Nothing typed yet: simply follow the newer copy.
    if (!newer || dirty || newer.status === 'CANCELLED') return;
    const next = draftOf(newer);
    setBase(newer);
    setInitial(next);
    setDraft(next);
  }, [newer, dirty]);
  const status = (newer ?? base)?.status;
  const blocked = Boolean(newer && (dirty || newer.status === 'CANCELLED'));
  const takeNewer = (keepMine: boolean) => {
    if (!newer || !typedFields) return;
    const latest = draftOf(newer);
    setBase(newer);
    setInitial(latest);
    setDraft(keepMine ? typedFields.draft : latest);
    if (!keepMine) {
      setPlace(null);
      setIncompleteStart(false);
      setIncompleteEnd(false);
      setDateReset((reset) => reset + 1);
    }
    setError('');
    setMerged(
      keepMine
        ? 'Đã gộp: các mục bạn không sửa lấy theo bản mới nhất, phần bạn đã sửa được giữ. Kiểm tra lại rồi lưu.'
        : 'Đã mở bản mới nhất; thay đổi của bạn đã được bỏ.',
    );
  };
  const memorial = draft.type === 'MEMORIAL';
  const member = draft.memberId ? people.facts?.byId.get(draft.memberId) : undefined;
  const location = draft.locationId ? locations.data?.byId.get(draft.locationId) : undefined;
  const back = event ? `/events/${event.id}` : '/events';
  const previewDate = eventDateParts(
    draft.startDate ? `${draft.startDate}T${draft.startTime || '00:00'}:00` : null,
  );

  const build = (publishing: boolean) => {
    if (!canManageEvents && !branchOptions.canEdit(draft.branchId))
      throw new Error('Hãy chọn chi bạn được cấp quyền quản lý.');
    const name = draft.name.trim();
    if (!name) throw new Error('Hãy nhập tên sự kiện.');
    if (incompleteStart) throw new Error(INVALID_START_DAY);
    if (incompleteEnd) throw new Error(INVALID_END_DAY);
    if (draft.startTime && !draft.startDate) throw new Error('Hãy chọn ngày bắt đầu.');
    const start = draft.startDate ? `${draft.startDate}T${draft.startTime || '00:00'}:00` : null;
    if ((draft.endDate || draft.endTime) && !start)
      throw new Error('Hãy chọn ngày bắt đầu trước giờ kết thúc.');
    const end =
      draft.endDate || draft.endTime
        ? `${draft.endDate || draft.startDate}T${draft.endTime || '23:59'}:00`
        : null;
    // V6-5: reversed dates come first and are named as dates and times, whatever else is missing.
    if (start && end && end <= start) throw new Error(END_BEFORE_START);
    // A giỗ is for someone who has died; the living organizer is the account creating it.
    if (memorial && member?.lifeStatus === 'ALIVE')
      throw new Error(
        `${member.fullName} đang được ghi là còn sống. Người được giỗ cần là người đã mất; hãy chọn người khác hoặc cập nhật hồ sơ.`,
      );
    if (memorial && publishing && !draft.memberId)
      throw new Error(
        tree
          ? 'Hãy chọn người được giỗ (người đã mất) trước khi công bố.'
          : 'Cần có cây gia phả và chọn người được giỗ trước khi công bố ngày giỗ.',
      );
    if (publishing && !draft.startDate) throw new Error('Cần chọn ngày bắt đầu trước khi công bố.');
    const today = vietnamWallClock(new Date()).slice(0, 10);
    if (publishing && draft.startDate && draft.startDate < today)
      throw new Error(
        'Không thể công bố sự kiện có ngày đã qua. Hãy chọn ngày từ hôm nay trở đi, hoặc dùng “Lưu nháp” để ghi nhận lịch sử.',
      );
    if (publishing && !draft.startTime) throw new Error('Cần chọn giờ bắt đầu trước khi công bố.');
    const placeIssue = place ? placeProblem(place) : '';
    if (placeIssue) throw new Error(placeIssue);
    return {
      ...(!base && draft.branchId ? { branchId: draft.branchId } : {}),
      name,
      description: draft.description.trim() || null,
      type: draft.type,
      startTime: start,
      endTime: end,
      relatedMemberId: draft.memberId,
      ...(draft.responsibleUserId != null || base?.responsibleUserId != null
        ? { responsibleUserId: draft.responsibleUserId }
        : {}),
      locationId: draft.locationId,
    };
  };

  const isMemberError = (message: string) =>
    message.includes('Người được giỗ') || message.includes('người được giỗ');
  const isTimeError = (message: string) =>
    message.includes('ngày bắt đầu') ||
    message.includes('giờ bắt đầu') ||
    message.includes('ngày đã qua') ||
    message === INVALID_END_DAY ||
    message === END_BEFORE_START;
  const placeNameError = error.startsWith('Tên địa điểm ') ? error : '';

  const submittingRef = useRef(false);
  const submit = async (publish: boolean, submitEvent?: FormEvent) => {
    submitEvent?.preventDefault();
    if (submittingRef.current || busy || blocked || needsReauthentication) return;
    setError('');
    setMerged('');
    let input: ReturnType<typeof build>;
    try {
      input = build(publish);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Thông tin chưa hợp lệ.');
      if (form.current) focusFirstInvalidControl(form.current);
      return;
    }
    submittingRef.current = true;
    setBusy(true);
    // Saved and on the way to the event: the lock stays until this form is gone, or a click
    // while that page loads would create a second event (round 7, P0-1).
    let leaving = false;
    try {
      if (place) {
        const created = await repository.saveLocation(clanId, placeInput(place));
        input = { ...input, locationId: created.id };
        setPlace(null);
        set('locationId', created.id);
        void client.invalidateQueries({ queryKey: ['api', userId, 'locations', clanId] });
      }
      let saved = base
        ? await repository.update(clanId, base.id, base.version, input)
        : await repository.create(clanId, input);
      if (publish && saved.status === 'DRAFT') {
        try {
          saved = await repository.transition(clanId, saved.id, saved.version, 'publish');
        } catch (cause) {
          // Continue from the saved draft, so trying again neither creates a second event nor
          // collides with the copy just saved.
          const next = draftOf(saved);
          setBase(saved);
          setInitial(next);
          setDraft(next);
          refresh();
          setError(publishError(cause));
          return;
        }
      }
      guard.markClean();
      refresh();
      leaving = true;
      void navigate(`/events/${saved.id}?saved=1`);
    } catch (cause) {
      setError(saveError(cause));
      // Read the event again: the newer copy and what changed appear above the buttons.
      if (base && cause instanceof ApiError && [404, 409].includes(cause.status))
        void client.invalidateQueries({ queryKey: ['api', userId, 'event', clanId, base.id] });
    } finally {
      if (!leaving) {
        submittingRef.current = false;
        setBusy(false);
      }
    }
  };

  if (base?.status === 'CANCELLED') return <CancelledEvent />;
  return (
    <div className="event-form-page">
      <PageHeading
        title={event ? 'Chỉnh sửa sự kiện' : 'Tạo sự kiện'}
        description="Ghi lại lịch sum họp, ngày giỗ và những dịp quan trọng của dòng họ."
        actions={
          <Link className="button button-secondary" to={back}>
            <ArrowLeft size={17} />
            Quay lại {event ? 'chi tiết' : 'lịch sự kiện'}
          </Link>
        }
      />
      {base?.status === 'DRAFT' && (
        <p className="notice" role="status">
          Đây là bản nháp — thành viên chưa thấy sự kiện cho tới khi bạn công bố.
        </p>
      )}
      {base?.status === 'PUBLISHED' && (
        <p className="notice" role="status">
          Sự kiện đã công bố: thay đổi sẽ hiển thị ngay với thành viên dòng họ.
        </p>
      )}
      {merged && (
        <p className="notice" role="status">
          {merged}
        </p>
      )}
      <form
        ref={form}
        onSubmit={(submitEvent) => void submit(false, submitEvent)}
        noValidate
        aria-busy={busy}
      >
        <fieldset disabled={busy} className="api-form-fieldset">
          <div className="event-form-layout">
            <div className="event-form-sections">
              <section className="card event-form-section">
                <h2>
                  <Info size={21} />
                  Thông tin cơ bản
                </h2>
                <div className="form-grid">
                  <label className="field">
                    Tên sự kiện *
                    <input
                      id="event-name"
                      className="input"
                      value={draft.name}
                      maxLength={255}
                      aria-invalid={error === 'Hãy nhập tên sự kiện.'}
                      placeholder={
                        memorial ? 'Ví dụ: Giỗ cụ tổ dòng họ' : 'Ví dụ: Họp mặt đầu xuân 2027'
                      }
                      onChange={(input) => {
                        set('name', input.target.value);
                        if (error === 'Hãy nhập tên sự kiện.') setError('');
                      }}
                    />
                    {error === 'Hãy nhập tên sự kiện.' && (
                      <span className="field-error" role="alert">
                        {error}
                      </span>
                    )}
                  </label>
                  <label className="field">
                    Loại sự kiện *
                    <select
                      className="select"
                      value={draft.type}
                      onChange={(input) => set('type', input.target.value as EventType)}
                    >
                      {(Object.keys(eventTypeLabels) as EventType[]).map((type) => (
                        <option key={type} value={type}>
                          {eventTypeLabels[type]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="event-form-wide">
                    {people.isPending ? (
                      <WorkspaceSkeleton rows={1} label="Đang tải cây gia phả…" />
                    ) : (
                      <MemberPicker
                        label={
                          memorial
                            ? 'Người được giỗ (người đã mất)'
                            : 'Người liên quan (không bắt buộc)'
                        }
                        value={draft.memberId}
                        onChange={(id) => {
                          set('memberId', id);
                          if (isMemberError(error)) setError('');
                        }}
                        people={people.facts?.graph.nodes ?? []}
                        generations={people.facts?.generations.of}
                        prefer={memorial ? (node) => node.lifeStatus === 'DECEASED' : undefined}
                        error={isMemberError(error) ? error : undefined}
                        helper={
                          !tree
                            ? 'Dòng họ chưa có cây gia phả nên chưa chọn được người; có thể để trống mục này.'
                            : memorial
                              ? 'Chọn người đã mất trong gia phả để gợi ý ngày giỗ trong năm. Người phụ trách tổ chức được chọn riêng bên dưới.'
                              : undefined
                        }
                      />
                    )}
                  </div>
                  <EventBranchField
                    value={draft.branchId}
                    locked={!!base}
                    disabled={busy || blocked}
                    onChange={(id) =>
                      setDraft((previous) => ({
                        ...previous,
                        branchId: id,
                        memberId: null,
                        responsibleUserId: null,
                      }))
                    }
                    onHead={(id) => set('responsibleUserId', id)}
                  />
                  {canManageEvents ? (
                    <ResponsibleUserField
                      key={`${userId}:${clanId}`}
                      value={draft.responsibleUserId}
                      name={base?.responsibleName}
                      memorial={memorial}
                      disabled={busy || blocked}
                      onChange={(id) => set('responsibleUserId', id)}
                    />
                  ) : (
                    <p className="muted">
                      {base?.responsibleName
                        ? `Người phụ trách: ${base.responsibleName}`
                        : 'Chưa phân công người phụ trách. Chủ dòng họ có thể phân công sau.'}
                    </p>
                  )}
                </div>
                {memorial && member && !draft.branchId && canManageEvents && (
                  <AnniversaryHelper
                    responsibleUserId={draft.responsibleUserId}
                    clanId={clanId}
                    memberId={member.id}
                    memberName={member.fullName}
                    deceased={member.lifeStatus === 'DECEASED'}
                    time={draft.startTime || '07:30'}
                    name={draft.name.trim() || `Giỗ ${member.fullName}`}
                    onUseDate={(date) =>
                      setDraft((previous) => ({
                        ...previous,
                        startDate: date,
                        startTime: previous.startTime || '07:30',
                        name: previous.name || `Giỗ ${member.fullName}`,
                      }))
                    }
                    onCreated={(created) => {
                      guard.markClean();
                      refresh();
                      void navigate(`/events/${created.id}?saved=1`);
                    }}
                    disabled={Boolean(base) || busy}
                  />
                )}
              </section>
              <section className="card event-form-section">
                <h2>
                  <CalendarDays size={21} />
                  Thời gian và địa điểm
                </h2>
                <div className="form-grid event-time-grid">
                  {/* P1-10: dd/mm/yyyy and 24 giờ, still sent as yyyy-MM-dd and HH:mm. */}
                  <DayField
                    key={`start-${dateReset}`}
                    label="Ngày bắt đầu"
                    invalid={error.includes('ngày bắt đầu') || error.includes('ngày đã qua')}
                    value={draft.startDate}
                    onIncomplete={(incomplete) => {
                      setIncompleteStart(incomplete);
                      if (error === INVALID_START_DAY) setError('');
                    }}
                    onChange={(value) => {
                      set('startDate', value);
                      if (isTimeError(error)) setError('');
                    }}
                  />
                  <label className="field">
                    Giờ bắt đầu
                    <TimeSelect
                      label="Giờ bắt đầu"
                      invalid={error.includes('giờ bắt đầu')}
                      value={draft.startTime}
                      onChange={(value) => {
                        set('startTime', value);
                        if (isTimeError(error)) setError('');
                      }}
                    />
                  </label>
                  <DayField
                    key={`end-${dateReset}`}
                    label="Ngày kết thúc"
                    invalid={error === END_BEFORE_START || error === INVALID_END_DAY}
                    value={draft.endDate}
                    onIncomplete={(incomplete) => {
                      setIncompleteEnd(incomplete);
                      if (error === INVALID_END_DAY) setError('');
                    }}
                    onChange={(value) => {
                      set('endDate', value);
                      if (isTimeError(error)) setError('');
                    }}
                  />
                  <label className="field">
                    Giờ kết thúc
                    <TimeSelect
                      label="Giờ kết thúc"
                      empty="Không ghi giờ"
                      invalid={error === END_BEFORE_START}
                      value={draft.endTime}
                      onChange={(value) => {
                        set('endTime', value);
                        if (isTimeError(error)) setError('');
                      }}
                    />
                  </label>
                </div>
                {isTimeError(error) && (
                  <p className="field-error" role="alert">
                    {error}
                  </p>
                )}
                <p className="muted api-form-hint">
                  Giờ Việt Nam. Bản nháp có thể ghi nhận lịch sử hoặc chưa có ngày; khi công bố cần
                  ngày từ hôm nay trở đi và giờ bắt đầu. Để trống giờ kết thúc nếu sự kiện diễn ra
                  trong ngày.
                </p>
                <div className="form-grid">
                  <div className="field event-form-wide">
                    <span className="api-place-head">
                      <label htmlFor="event-place">Địa điểm</label>
                      <button
                        type="button"
                        className="text-link api-places-open"
                        disabled={!isOwner}
                        onClick={() => setPlacesOpen(true)}
                      >
                        <Settings2 size={14} aria-hidden="true" />
                        Quản lý địa điểm
                      </button>
                    </span>
                    <select
                      id="event-place"
                      className="select"
                      value={place ? 'new' : (draft.locationId ?? '')}
                      disabled={locations.isPending}
                      onChange={(input) => {
                        if (input.target.value === 'new') {
                          setPlace(emptyPlace);
                          return;
                        }
                        setPlace(null);
                        set('locationId', input.target.value ? Number(input.target.value) : null);
                      }}
                    >
                      <option value="">Chưa chọn địa điểm</option>
                      {locations.data?.list.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} · {locationLabels[item.locationType]}
                          {item.visibility === 'PRIVATE' ? ' · chỉ quản trị viên' : ''}
                        </option>
                      ))}
                      {draft.locationId !== null &&
                        locations.data &&
                        !locations.data.byId.has(draft.locationId) && (
                          <option value={draft.locationId}>
                            Địa điểm không còn trong danh sách
                          </option>
                        )}
                      {isOwner && <option value="new">+ Thêm địa điểm mới…</option>}
                    </select>
                  </div>
                </div>
                {locations.isError && (
                  <WorkspaceProblem
                    error={locations.error}
                    scope="danh sách địa điểm"
                    compact
                    retry={() => void locations.refetch()}
                  />
                )}
                {place && (
                  <div className="api-new-place">
                    <strong>
                      <Plus size={16} aria-hidden="true" /> Địa điểm mới
                    </strong>
                    <PlaceFields
                      place={place}
                      nameError={placeNameError}
                      onChange={(next) => {
                        setPlace((current) => (current ? next : current));
                        if (placeNameError) setError('');
                      }}
                    />
                    <small className="muted">
                      Địa điểm mới hiển thị với thành viên dòng họ và được lưu cùng sự kiện.
                    </small>
                  </div>
                )}
              </section>
              <section className="card event-form-section">
                <h2>
                  <NotebookPen size={21} />
                  Mô tả và chương trình
                </h2>
                <label className="field">
                  Nội dung
                  <textarea
                    className="textarea"
                    rows={6}
                    maxLength={5000}
                    value={draft.description}
                    placeholder="Chương trình, người phụ trách, lưu ý trang phục, đồ lễ…"
                    onChange={(input) => set('description', input.target.value)}
                  />
                </label>
              </section>
            </div>
            <aside className="event-form-preview">
              <section className="card">
                <h2>Xem trước thẻ sự kiện</h2>
                <div className="event-preview-card">
                  <div className={`event-preview-date${previewDate ? '' : ' is-empty'}`}>
                    {previewDate ? (
                      <>
                        <span>THG {previewDate.month}</span>
                        <strong>{previewDate.day}</strong>
                        <span>{previewDate.year}</span>
                      </>
                    ) : (
                      <>
                        <CalendarDays size={22} aria-hidden="true" />
                        <span>Chưa chọn ngày</span>
                      </>
                    )}
                  </div>
                  <div>
                    <Badge tone="gold">{eventTypeLabels[draft.type]}</Badge>
                    <h3>{draft.name || 'Tên sự kiện'}</h3>
                    <p>
                      <CalendarDays size={15} />
                      {draft.startTime
                        ? `${draft.startTime}${draft.endTime ? ` – ${draft.endTime}` : ''}`
                        : 'Chưa chọn giờ'}
                    </p>
                    <p>
                      <MapPin size={15} />
                      {place?.name || location?.name || 'Chưa chọn địa điểm'}
                    </p>
                    {member && (
                      <p>
                        <Flame size={15} />
                        {memorial ? 'Tưởng nhớ' : 'Liên quan'}: {member.fullName}
                      </p>
                    )}
                  </div>
                </div>
                <p className="muted">
                  {draft.branchId
                    ? 'Hiển thị trong chi đã chọn sau khi công bố.'
                    : `Hiển thị với thành viên ${clan.name} sau khi công bố.`}
                </p>
              </section>
            </aside>
          </div>
          {error &&
            error !== 'Hãy nhập tên sự kiện.' &&
            !placeNameError &&
            !isMemberError(error) &&
            !isTimeError(error) && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
          {newer && blocked && (
            <ChangedElsewhere
              event={newer}
              theirs={typedFields?.theirs ?? []}
              both={typedFields?.both ?? []}
              onMerge={() => takeNewer(true)}
              onDiscard={() => takeNewer(false)}
            />
          )}
          <FormSaveBar>
            <Link className="button button-ghost" to={back}>
              Hủy
            </Link>
            {(!base || status === 'DRAFT') && (
              <button
                className="button button-secondary"
                type="button"
                disabled={blocked}
                onClick={() => void submit(false)}
              >
                <Save size={17} />
                {base ? 'Lưu bản nháp' : 'Lưu nháp'}
              </button>
            )}
            <button
              className="button button-primary"
              type="button"
              disabled={blocked}
              onClick={() => void submit(!base || status === 'DRAFT')}
            >
              {!base || status === 'DRAFT' ? <Send size={17} /> : <Save size={17} />}
              {busy
                ? 'Đang lưu…'
                : !base
                  ? 'Tạo và công bố'
                  : status === 'DRAFT'
                    ? 'Lưu và công bố'
                    : 'Lưu thay đổi'}
            </button>
          </FormSaveBar>
        </fieldset>
      </form>
      {placesOpen && isOwner && <PlacesSheet onClose={() => setPlacesOpen(false)} />}
    </div>
  );
}

/** The newer copy someone else saved, and the owner's two ways forward. */
function ChangedElsewhere({
  event,
  theirs,
  both,
  onMerge,
  onDiscard,
}: {
  event: ServerEvent;
  theirs: Parameters<typeof listFields>[0];
  both: Parameters<typeof listFields>[0];
  onMerge: () => void;
  onDiscard: () => void;
}) {
  if (event.status === 'CANCELLED')
    return (
      <div className="api-changed-elsewhere" role="status">
        <strong>
          <RefreshCw size={16} aria-hidden="true" /> Sự kiện vừa được hủy ở nơi khác
        </strong>
        <p>Sự kiện đã hủy không thể sửa nên thay đổi của bạn không lưu được.</p>
        <div className="inline-actions">
          <Link className="button button-secondary" to={`/events/${event.id}`}>
            Xem sự kiện
          </Link>
        </div>
      </div>
    );
  return (
    <div className="api-changed-elsewhere" role="status">
      <strong>
        <RefreshCw size={16} aria-hidden="true" /> Có bản mới hơn của sự kiện này
      </strong>
      <p>
        {theirs.length
          ? `Người khác vừa đổi ${listFields(theirs)}.`
          : 'Người khác vừa lưu sự kiện này.'}{' '}
        {both.length
          ? `Bạn cũng đã sửa ${listFields(both)}: khi gộp, phần bạn nhập được giữ.`
          : 'Những gì bạn đã sửa vẫn còn trên màn hình.'}
      </p>
      <div className="inline-actions">
        <button type="button" className="button button-primary" onClick={onMerge}>
          Gộp vào bản mới nhất
        </button>
        <button type="button" className="button button-secondary" onClick={onDiscard}>
          Bỏ thay đổi của tôi
        </button>
      </div>
    </div>
  );
}

function AnniversaryHelper({
  responsibleUserId,
  clanId,
  memberId,
  memberName,
  deceased,
  time,
  name,
  onUseDate,
  onCreated,
  disabled,
}: {
  responsibleUserId: number | null;
  clanId: number;
  memberId: number;
  memberName: string;
  deceased: boolean;
  time: string;
  name: string;
  onUseDate: (date: string) => void;
  onCreated: (event: ServerEvent) => void;
  disabled: boolean;
}) {
  const { userId } = useActiveClan();
  const thisYear = Number(vietnamWallClock(new Date()).slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const yearGlide = useGlide<HTMLDivElement>(year);
  const preview = useQuery({
    queryKey: ['api', userId, 'anniversary', clanId, memberId, year],
    queryFn: () => repository.anniversary(clanId, memberId, year),
    enabled: deceased,
    retry: false,
  });
  const [creating, setCreating] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);
  const ready = preview.data?.status === 'READY' && preview.data.occurrences.length > 0;
  const today = vietnamWallClock(new Date()).slice(0, 10);
  const occurrences = useMemo(() => preview.data?.occurrences ?? [], [preview.data]);
  if (!deceased)
    return (
      <p className="api-anniversary-note">
        <Info size={16} aria-hidden="true" /> {memberName} đang được ghi là còn sống nên chưa có
        ngày giỗ.
      </p>
    );
  return (
    <div className="api-anniversary">
      <div className="api-anniversary-head">
        <strong>
          <Sparkles size={16} aria-hidden="true" /> Ngày giỗ của {memberName}
        </strong>
        <div
          ref={yearGlide.ref}
          className="api-segmented"
          role="radiogroup"
          aria-label="Năm xem ngày giỗ"
        >
          {[thisYear, thisYear + 1].map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={year === value}
              onClick={() => setYear(value)}
            >
              Năm {value}
            </button>
          ))}
          {yearGlide.pill}
        </div>
      </div>
      {preview.isPending ? (
        <WorkspaceSkeleton rows={1} label="Đang tính ngày giỗ…" />
      ) : preview.isError ? (
        <WorkspaceProblem
          error={preview.error}
          scope="ngày giỗ"
          compact
          retry={() => void preview.refetch()}
        />
      ) : ready ? (
        <>
          <ul className="api-anniversary-dates">
            {occurrences.map((occurrence) => (
              <li
                key={occurrence.solarDate}
                className={occurrence.solarDate < today ? 'is-past' : undefined}
              >
                <span>
                  <strong>
                    {formatEventLong(`${occurrence.solarDate}T00:00:00`).split(' · ')[0]}
                  </strong>
                  <small>
                    Dương lịch{occurrence.leapMonth ? ' · theo tháng nhuận' : ''}
                    {occurrence.dayAdjusted ? ' · đã lùi về ngày cuối tháng' : ''}
                    {occurrence.solarDate < today ? ' · đã qua' : ''}
                  </small>
                </span>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={disabled}
                  onClick={() => onUseDate(occurrence.solarDate)}
                >
                  Điền ngày này
                </button>
              </li>
            ))}
          </ul>
          {!disabled && (
            <button
              type="button"
              className="button button-ghost"
              disabled={creating}
              onClick={async () => {
                setCreating(true);
                setProblem(null);
                try {
                  const created = await repository.generateAnniversary(
                    clanId,
                    preview.data!,
                    name,
                    `${time}:00`,
                    responsibleUserId,
                  );
                  if (created[0]) onCreated(created[0]);
                } catch (cause) {
                  setProblem(cause);
                } finally {
                  setCreating(false);
                }
              }}
            >
              <Flame size={16} aria-hidden="true" />
              {creating ? 'Đang tạo…' : `Tạo nhanh bản nháp giỗ năm ${year} lúc ${time}`}
            </button>
          )}
          {problem ? <WorkspaceProblem error={problem} scope="sự kiện giỗ" compact /> : null}
        </>
      ) : (
        <p className="api-anniversary-note">
          <Info size={16} aria-hidden="true" />
          {reasonTexts[preview.data?.reason ?? ''] ?? 'Chưa tính được ngày giỗ cho năm này.'}{' '}
          <Link to={`/members/${memberId}/edit`}>Cập nhật ngày giỗ trong hồ sơ</Link>
        </p>
      )}
    </div>
  );
}
