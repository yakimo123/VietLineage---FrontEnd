import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarDays,
  Flame,
  Info,
  MapPin,
  NotebookPen,
  Plus,
  Save,
  Send,
  Sparkles,
} from 'lucide-react';
import { Badge, EmptyState, PageHeading } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { MemberPicker } from '@/features/backend-members/MemberPicker';
import { useTreeFacts } from '@/features/backend-members/queries';
import { backendEventsRepository as repository } from '../repository';
import {
  eventDateParts,
  formatEventLong,
  locationLabels,
  vietnamWallClock,
  type EventType,
  type LocationInput,
  type ServerEvent,
} from '../model';
import { eventTypeLabels } from './event-facts';
import { PlaceSearch } from './PlaceSearch';
import { useEventDetail, useLocations } from './queries';
import '@/features/events/events.css';
import '@/features/events/event-form.css';
import '@/features/backend-members/api-members.css';
import './api-events.css';

type Draft = {
  name: string;
  type: EventType;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  locationId: number | null;
  memberId: number | null;
  description: string;
};
type NewPlace = {
  name: string;
  locationType: LocationInput['locationType'];
  address: string;
  commune: string;
  district: string;
  province: string;
  /** Filled only from the map lookup, never typed: both or neither. */
  latitude: number | null;
  longitude: number | null;
};
const emptyPlace: NewPlace = {
  name: '',
  locationType: 'CLAN_TEMPLE',
  address: '',
  commune: '',
  district: '',
  province: '',
  latitude: null,
  longitude: null,
};

function draftOf(event?: ServerEvent): Draft {
  const start = eventDateParts(event?.startTime);
  const end = eventDateParts(event?.endTime);
  return {
    name: event?.name ?? '',
    type: event?.type ?? 'MEMORIAL',
    startDate: start?.key ?? '',
    startTime: start?.time ?? '',
    endDate: end?.key ?? '',
    endTime: end?.time ?? '',
    locationId: event?.locationId ?? null,
    memberId: event?.relatedMemberId ?? null,
    description: event?.description ?? '',
  };
}

const reasonTexts: Record<string, string> = {
  NO_OCCURRENCE: 'Năm này không có ngày giỗ tương ứng (ví dụ tháng nhuận không xuất hiện).',
  ALIVE_PROFILE_NOT_ELIGIBLE: 'Hồ sơ đang ghi là còn sống nên chưa có ngày giỗ.',
  EXACT_ANNIVERSARY_REQUIRED: 'Hồ sơ chưa ghi ngày giỗ chính xác (đủ ngày, tháng và loại lịch).',
  RECURRING_DATE_REQUIRED: 'Ngày giỗ trong hồ sơ cần có đủ ngày và tháng.',
  SOLAR_DATE_ABSENT: 'Chưa đổi được ngày giỗ sang dương lịch cho năm này.',
  LUNAR_MONTH_KIND_REQUIRED: 'Cần ghi rõ ngày giỗ thuộc tháng thường hay tháng nhuận.',
  LEAP_POLICY_REQUIRED: 'Cần chọn cách tính giỗ tháng nhuận trong Cài đặt tộc hệ.',
  DAY30_POLICY_REQUIRED: 'Cần chọn cách tính giỗ ngày 30 âm lịch trong Cài đặt tộc hệ.',
};

function saveError(error: unknown) {
  if (error instanceof ApiError && error.errorCode === 'EVENT_VERSION_CONFLICT')
    return 'Sự kiện vừa được cập nhật ở nơi khác. Hãy tải lại trang rồi nhập lại thay đổi.';
  if (error instanceof ApiError && error.errorCode === 'EVENT_REFERENCE_NOT_SHAREABLE')
    return 'Hồ sơ hoặc địa điểm đã chọn đang ở chế độ riêng tư nên không thể gắn vào sự kiện đã công bố.';
  if (error instanceof ApiError && error.errorCode === 'INVALID_EVENT_REFERENCE')
    return 'Hồ sơ hoặc địa điểm đã chọn không còn hợp lệ. Hãy chọn lại.';
  if (error instanceof ApiError && error.errorCode === 'EVENT_STATE_CONFLICT')
    return 'Sự kiện không còn ở trạng thái cho phép thao tác này. Hãy tải lại trang.';
  return error instanceof Error ? error.message : 'Chưa lưu được sự kiện. Vui lòng thử lại.';
}

export function ApiEventCreatePage() {
  const { isOwner } = useActiveClan();
  if (isOwner === undefined) return <WorkspaceSkeleton rows={4} label="Đang kiểm tra quyền…" />;
  if (!isOwner) return <OwnerOnly />;
  return <EventForm />;
}

export function ApiEventEditPage() {
  const { eventId: raw } = useParams();
  const eventId = /^[1-9]\d{0,15}$/.test(raw ?? '') ? Number(raw) : null;
  const { clanId, isOwner } = useActiveClan();
  const detail = useEventDetail(clanId, eventId);
  if (isOwner === undefined || (eventId !== null && detail.isPending))
    return <WorkspaceSkeleton rows={4} label="Đang tải sự kiện…" />;
  if (!isOwner) return <OwnerOnly />;
  if (eventId === null || detail.isError)
    return detail.error ? (
      <WorkspaceProblem
        error={detail.error}
        scope="sự kiện này"
        retry={() => void detail.refetch()}
      />
    ) : (
      <EmptyState title="Không tìm thấy sự kiện" />
    );
  if (detail.data!.status === 'CANCELLED')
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
  return <EventForm key={`${detail.data!.id}:${detail.data!.version}`} event={detail.data!} />;
}

function OwnerOnly() {
  return (
    <EmptyState
      title="Chỉ quản trị viên dòng họ được tạo và sửa sự kiện"
      description="Bạn vẫn xem được lịch sự kiện và nhận lời nhắc trong mục Thông báo."
      action={
        <Link className="button button-primary" to="/events">
          Về lịch sự kiện
        </Link>
      }
    />
  );
}

function EventForm({ event }: { event?: ServerEvent }) {
  const navigate = useNavigate();
  const { clan, clanId, tree, refresh } = useActiveClan();
  const locations = useLocations(clanId);
  const people = useTreeFacts(tree?.id);
  const [initial] = useState(() => draftOf(event));
  const [draft, setDraft] = useState(initial);
  const [place, setPlace] = useState<NewPlace | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((previous) => ({ ...previous, [key]: value }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial) || place !== null;
  const guard = useUnsavedChanges({
    dirty,
    pending: busy,
    description: 'Sự kiện chưa được lưu. Rời trang sẽ bỏ các thông tin đã nhập.',
  });
  const memorial = draft.type === 'MEMORIAL';
  const member = draft.memberId ? people.facts?.byId.get(draft.memberId) : undefined;
  const location = draft.locationId ? locations.data?.byId.get(draft.locationId) : undefined;
  const back = event ? `/events/${event.id}` : '/events';
  const previewDate = eventDateParts(
    draft.startDate ? `${draft.startDate}T${draft.startTime || '00:00'}:00` : null,
  );

  const build = (publishing: boolean) => {
    const name = draft.name.trim();
    if (!name) throw new Error('Hãy nhập tên sự kiện.');
    if (draft.startTime && !draft.startDate) throw new Error('Hãy chọn ngày bắt đầu.');
    if (publishing && !draft.startDate) throw new Error('Cần chọn ngày bắt đầu trước khi công bố.');
    const start = draft.startDate ? `${draft.startDate}T${draft.startTime || '00:00'}:00` : null;
    if ((draft.endDate || draft.endTime) && !start)
      throw new Error('Hãy chọn ngày bắt đầu trước giờ kết thúc.');
    const end =
      draft.endDate || draft.endTime
        ? `${draft.endDate || draft.startDate}T${draft.endTime || '23:59'}:00`
        : null;
    if (start && end && end <= start) throw new Error('Giờ kết thúc cần sau giờ bắt đầu.');
    if (place && place.name.trim().length < 2)
      throw new Error('Tên địa điểm mới cần ít nhất 2 ký tự.');
    return {
      name,
      description: draft.description.trim() || null,
      type: draft.type,
      startTime: start,
      endTime: end,
      relatedMemberId: draft.memberId,
      locationId: draft.locationId,
    };
  };

  const submit = async (publish: boolean, submitEvent?: FormEvent) => {
    submitEvent?.preventDefault();
    if (busy) return;
    setError('');
    let input: ReturnType<typeof build>;
    try {
      input = build(publish);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Thông tin chưa hợp lệ.');
      return;
    }
    setBusy(true);
    try {
      if (place) {
        const created = await repository.saveLocation(clanId, {
          name: place.name.trim(),
          locationType: place.locationType,
          visibility: 'MEMBERS_ONLY',
          address: place.address.trim() || null,
          commune: place.commune.trim() || null,
          district: place.district.trim() || null,
          province: place.province.trim() || null,
          description: null,
          latitude: place.latitude,
          longitude: place.latitude === null ? null : place.longitude,
        });
        input = { ...input, locationId: created.id };
        setPlace(null);
        set('locationId', created.id);
      }
      let saved = event
        ? await repository.update(clanId, event.id, event.version, input)
        : await repository.create(clanId, input);
      if (publish && saved.status === 'DRAFT')
        saved = await repository.transition(clanId, saved.id, saved.version, 'publish');
      guard.markClean();
      refresh();
      void navigate(`/events/${saved.id}?saved=1`);
    } catch (cause) {
      setError(saveError(cause));
    } finally {
      setBusy(false);
    }
  };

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
      {event?.status === 'DRAFT' && (
        <p className="notice" role="status">
          Đây là bản nháp — thành viên chưa thấy sự kiện cho tới khi bạn công bố.
        </p>
      )}
      {event?.status === 'PUBLISHED' && (
        <p className="notice" role="status">
          Sự kiện đã công bố: thay đổi sẽ hiển thị ngay với thành viên dòng họ.
        </p>
      )}
      <form onSubmit={(submitEvent) => void submit(false, submitEvent)} noValidate aria-busy={busy}>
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
                      className="input"
                      value={draft.name}
                      maxLength={255}
                      placeholder={
                        memorial ? 'Ví dụ: Giỗ cụ Lê Đình Thuận' : 'Ví dụ: Họp mặt đầu xuân 2027'
                      }
                      onChange={(input) => set('name', input.target.value)}
                    />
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
                          memorial ? 'Người được tưởng nhớ' : 'Người liên quan (không bắt buộc)'
                        }
                        value={draft.memberId}
                        onChange={(id) => set('memberId', id)}
                        people={people.facts?.graph.nodes ?? []}
                        generations={people.facts?.generations.of}
                        prefer={memorial ? (node) => node.lifeStatus === 'DECEASED' : undefined}
                        helper={
                          memorial ? 'Chọn người đã khuất để gợi ý ngày giỗ trong năm.' : undefined
                        }
                      />
                    )}
                  </div>
                </div>
                {memorial && member && (
                  <AnniversaryHelper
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
                    disabled={Boolean(event) || busy}
                  />
                )}
              </section>
              <section className="card event-form-section">
                <h2>
                  <CalendarDays size={21} />
                  Thời gian và địa điểm
                </h2>
                <div className="form-grid event-time-grid">
                  <label className="field">
                    Ngày bắt đầu
                    <input
                      className="input"
                      type="date"
                      value={draft.startDate}
                      onChange={(input) => set('startDate', input.target.value)}
                    />
                  </label>
                  <label className="field">
                    Giờ bắt đầu
                    <input
                      className="input"
                      type="time"
                      value={draft.startTime}
                      onChange={(input) => set('startTime', input.target.value)}
                    />
                  </label>
                  <label className="field">
                    Ngày kết thúc
                    <input
                      className="input"
                      type="date"
                      min={draft.startDate || undefined}
                      value={draft.endDate}
                      onChange={(input) => set('endDate', input.target.value)}
                    />
                  </label>
                  <label className="field">
                    Giờ kết thúc
                    <input
                      className="input"
                      type="time"
                      value={draft.endTime}
                      onChange={(input) => set('endTime', input.target.value)}
                    />
                  </label>
                </div>
                <p className="muted api-form-hint">
                  Giờ Việt Nam. Bản nháp có thể chưa có ngày; cần ngày bắt đầu khi công bố. Để trống
                  giờ kết thúc nếu sự kiện diễn ra trong ngày.
                </p>
                <div className="form-grid">
                  <label className="field event-form-wide">
                    Địa điểm
                    <select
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
                      <option value="new">+ Thêm địa điểm mới…</option>
                    </select>
                  </label>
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
                    <PlaceSearch
                      onPick={(picked) =>
                        setPlace((current) =>
                          current
                            ? {
                                ...current,
                                name: current.name.trim() ? current.name : (picked.name ?? ''),
                                address: picked.formattedAddress ?? current.address,
                                commune: picked.commune ?? '',
                                district: picked.district ?? '',
                                province: picked.province ?? current.province,
                                latitude:
                                  picked.latitude != null && picked.longitude != null
                                    ? picked.latitude
                                    : null,
                                longitude:
                                  picked.latitude != null && picked.longitude != null
                                    ? picked.longitude
                                    : null,
                              }
                            : current,
                        )
                      }
                    />
                    {place.latitude !== null && (
                      <p className="api-place-pinned" role="status">
                        <MapPin size={15} aria-hidden="true" />
                        <span>Đã ghim vị trí trên bản đồ; thành viên mở được chỉ đường.</span>
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => setPlace({ ...place, latitude: null, longitude: null })}
                        >
                          Bỏ ghim
                        </button>
                      </p>
                    )}
                    <div className="form-grid">
                      <label className="field">
                        Tên địa điểm *
                        <input
                          className="input"
                          maxLength={255}
                          value={place.name}
                          placeholder="Ví dụ: Nhà thờ họ Lê Đình"
                          onChange={(input) => setPlace({ ...place, name: input.target.value })}
                        />
                      </label>
                      <label className="field">
                        Loại địa điểm
                        <select
                          className="select"
                          value={place.locationType}
                          onChange={(input) =>
                            setPlace({
                              ...place,
                              locationType: input.target.value as NewPlace['locationType'],
                            })
                          }
                        >
                          {(Object.keys(locationLabels) as NewPlace['locationType'][]).map(
                            (type) => (
                              <option key={type} value={type}>
                                {locationLabels[type]}
                              </option>
                            ),
                          )}
                        </select>
                      </label>
                      <label className="field">
                        Địa chỉ
                        <input
                          className="input"
                          maxLength={255}
                          value={place.address}
                          placeholder="Số nhà, thôn/xóm"
                          onChange={(input) => setPlace({ ...place, address: input.target.value })}
                        />
                      </label>
                      <label className="field">
                        Tỉnh/thành
                        <input
                          className="input"
                          maxLength={255}
                          value={place.province}
                          placeholder="Ví dụ: Hà Tĩnh"
                          onChange={(input) => setPlace({ ...place, province: input.target.value })}
                        />
                      </label>
                    </div>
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
                  <div className="event-preview-date">
                    <span>THG {previewDate ? previewDate.month : '—'}</span>
                    <strong>{previewDate ? previewDate.day : '—'}</strong>
                    <span>{previewDate ? previewDate.year : '—'}</span>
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
                <p className="muted">Hiển thị với thành viên {clan.name} sau khi công bố.</p>
              </section>
            </aside>
          </div>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <div className="event-form-actions">
            <Link className="button button-ghost" to={back}>
              Hủy
            </Link>
            {(!event || event.status === 'DRAFT') && (
              <button
                className="button button-secondary"
                type="button"
                onClick={() => void submit(false)}
              >
                <Save size={17} />
                {event ? 'Lưu bản nháp' : 'Lưu nháp'}
              </button>
            )}
            <button
              className="button button-primary"
              type="button"
              onClick={() => void submit(!event || event.status === 'DRAFT')}
            >
              {!event || event.status === 'DRAFT' ? <Send size={17} /> : <Save size={17} />}
              {busy
                ? 'Đang lưu…'
                : !event
                  ? 'Tạo và công bố'
                  : event.status === 'DRAFT'
                    ? 'Lưu và công bố'
                    : 'Lưu thay đổi'}
            </button>
          </div>
        </fieldset>
      </form>
    </div>
  );
}

function AnniversaryHelper({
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
        <div className="api-segmented" role="radiogroup" aria-label="Năm xem ngày giỗ">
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
