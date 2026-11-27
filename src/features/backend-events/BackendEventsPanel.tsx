import { useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Clock3, MapPin, Plus, RefreshCw } from 'lucide-react';
import { useConfirmNavigation, useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { backendEventsRepository as repository } from './repository';
import {
  eventInputSchema,
  formatEventTime,
  fromDateTimeInput,
  statusLabels,
  typeLabels,
} from './model';
import type { EventInput, EventType, MemberOption, ServerEvent, ServerLocation } from './model';
import { EventError, EventLoading, EventPagination, Field, ownerNote } from './ui';
import { LocationsPanel } from './LocationsPanel';
import { EventExtras } from './EventExtras';
import './events.css';

export type BackendEventsProps = {
  clanId: number;
  treeId?: number;
  identity: string;
  onChanged?: () => void;
};
export function BackendEventsPanel(props: BackendEventsProps) {
  return (
    <EventsWorkspace
      key={`${props.identity}:${props.clanId}:${props.treeId ?? 'none'}`}
      {...props}
    />
  );
}
function EventsWorkspace({ clanId, treeId, identity, onChanged }: BackendEventsProps) {
  const guard = useConfirmNavigation();
  const cache = useQueryClient();
  const [tab, setTab] = useState<'events' | 'locations' | 'anniversary'>('events');
  const [page, setPage] = useState(0);
  const [type, setType] = useState<EventType | ''>('');
  const [status, setStatus] = useState<ServerEvent['status'] | ''>('');
  const [selected, select] = useState<number>();
  const [creating, create] = useState(false);
  const [editing, edit] = useState(false);
  const [success, setSuccess] = useState('');
  const [referenceTree, setReferenceTree] = useState(treeId);
  const [treePage, setTreePage] = useState(0);
  const [confirmAction, confirm] = useState<'publish' | 'cancel' | 'delete'>();
  const prefix = ['backend-events', identity, clanId];
  const trees = useQuery({
    queryKey: [...prefix, 'trees', treePage],
    queryFn: ({ signal }) => repository.trees(clanId, treePage, signal),
    retry: false,
  });
  const list = useQuery({
    queryKey: [...prefix, 'list', page, type, status],
    queryFn: ({ signal }) =>
      repository.list(
        clanId,
        page,
        { type: type || undefined, status: status || undefined },
        signal,
      ),
    retry: false,
  });
  const detail = useQuery({
    queryKey: [...prefix, 'detail', selected],
    queryFn: ({ signal }) => repository.detail(clanId, selected!, signal),
    enabled: !!selected,
    retry: false,
  });
  const [locationPage, setLocationPage] = useState(0);
  const locations = useQuery({
    queryKey: [...prefix, 'locations', locationPage],
    queryFn: ({ signal }) => repository.locations(clanId, locationPage, signal),
    retry: false,
  });
  const [memberPage, setMemberPage] = useState(0);
  const members = useQuery({
    queryKey: [...prefix, 'members', referenceTree, memberPage],
    queryFn: ({ signal }) => repository.members(referenceTree!, memberPage, signal),
    enabled: !!referenceTree,
    retry: false,
  });
  const refresh = async () => {
    await cache.invalidateQueries({ queryKey: prefix });
    onChanged?.();
  };
  const action = useMutation({
    mutationFn: async (command: 'publish' | 'cancel' | 'delete') => {
      if (!detail.data) throw new Error('Tải lại chi tiết sự kiện trước.');
      if (command === 'delete')
        await repository.remove(clanId, detail.data.id, detail.data.version);
      else await repository.transition(clanId, detail.data.id, detail.data.version, command);
      return command;
    },
    onSuccess: async (command) => {
      confirm(undefined);
      setSuccess(
        command === 'delete'
          ? 'Đã xóa bản nháp trên máy chủ.'
          : command === 'publish'
            ? 'Máy chủ đã công bố sự kiện.'
            : 'Máy chủ đã hủy sự kiện.',
      );
      if (command === 'delete') {
        select(undefined);
        edit(false);
      }
      await refresh();
    },
  });
  useUnsavedChanges({
    dirty: false,
    pending: action.isPending,
    description: 'Thao tác trạng thái sự kiện đang được máy chủ xử lý.',
  });
  function choose(id: number) {
    guard(() => {
      select(id);
      create(false);
      edit(false);
      confirm(undefined);
      action.reset();
      setSuccess('');
    });
  }
  return (
    <section className="bke" aria-label="Sự kiện dòng họ từ máy chủ">
      <header className="bke-header">
        <div>
          <span className="bke-eyebrow">Gắn kết các thế hệ</span>
          <h2>Lịch hẹn của dòng họ</h2>
          <p>Lịch và địa điểm lấy từ BE · Giờ Việt Nam (UTC+7)</p>
        </div>
        <button
          type="button"
          className="button button-secondary"
          onClick={() => void refresh()}
          disabled={list.isFetching}
        >
          <RefreshCw size={17} aria-hidden="true" />
          Làm mới
        </button>
      </header>
      <div className="bke-tabs" role="group" aria-label="Nội dung sự kiện">
        {(
          [
            ['events', 'Sự kiện'],
            ['locations', 'Địa điểm'],
            ['anniversary', 'Lịch giỗ'],
          ] as const
        ).map(([key, label]) => (
          <button
            type="button"
            key={key}
            aria-pressed={tab === key}
            onClick={() => guard(() => setTab(key))}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="bke-note">{ownerNote}</p>
      <details className="bke-scope-options" open={!referenceTree}>
        <summary>Cây tham chiếu cho hồ sơ & lịch giỗ</summary>
        <p>
          Chọn cây được máy chủ cấp quyền trước khi liên kết hồ sơ hoặc lập lịch giỗ. Không tự chọn
          cây đầu tiên.
        </p>
        {trees.isPending ? (
          <EventLoading />
        ) : trees.isError ? (
          <EventError error={trees.error} retry={() => void trees.refetch()} />
        ) : (
          <>
            <Field label="Cây gia phả tham chiếu">
              <select
                value={referenceTree ?? ''}
                onChange={(event) =>
                  guard(() => {
                    setReferenceTree(event.target.value ? Number(event.target.value) : undefined);
                    setMemberPage(0);
                  })
                }
              >
                <option value="">Chưa chọn cây</option>
                {referenceTree && !trees.data.content.some((item) => item.id === referenceTree) && (
                  <option value={referenceTree}>Giữ cây #{referenceTree}</option>
                )}
                {trees.data.content.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · #{item.id}
                  </option>
                ))}
              </select>
            </Field>
            <EventPagination
              page={treePage}
              last={trees.data.last}
              pending={trees.isFetching}
              change={setTreePage}
            />
          </>
        )}
      </details>
      {success && (
        <p className="bke-success" role="status">
          {success}
        </p>
      )}
      {tab === 'locations' && (
        <LocationsPanel clanId={clanId} identity={identity} onChanged={refresh} />
      )}
      {tab === 'anniversary' && (
        <AnniversaryPanel
          clanId={clanId}
          treeId={referenceTree}
          members={members.data?.content ?? []}
          onChanged={async () => {
            setTab('events');
            await refresh();
          }}
        />
      )}
      {tab !== 'locations' && referenceTree && (
        <details className="bke-scope-options">
          <summary>Danh sách hồ sơ tham chiếu của cây đang chọn</summary>
          {members.isPending ? (
            <EventLoading />
          ) : members.isError ? (
            <EventError error={members.error} retry={() => void members.refetch()} />
          ) : (
            <>
              <p>
                Đang tải trang {memberPage + 1}, {members.data.content.length}/
                {members.data.totalElements} hồ sơ. Chọn trang chứa hồ sơ cần liên kết.
              </p>
              <EventPagination
                page={memberPage}
                last={members.data.last}
                pending={members.isFetching}
                change={setMemberPage}
              />
            </>
          )}
        </details>
      )}
      {tab === 'events' && (
        <>
          <div className="bke-toolbar">
            <div className="bke-filters">
              <Field label="Loại sự kiện">
                <select
                  value={type}
                  onChange={(event) => {
                    setType(event.target.value as EventType | '');
                    setPage(0);
                  }}
                >
                  <option value="">Tất cả loại</option>
                  {Object.entries(typeLabels).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Trạng thái">
                <select
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value as ServerEvent['status'] | '');
                    setPage(0);
                  }}
                >
                  <option value="">Tất cả trạng thái</option>
                  {Object.entries(statusLabels).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <button
              type="button"
              className="button button-primary"
              onClick={() =>
                guard(() => {
                  create(true);
                  edit(false);
                  confirm(undefined);
                  setSuccess('');
                })
              }
            >
              <Plus size={18} aria-hidden="true" />
              Tạo sự kiện
            </button>
          </div>
          <div className="bke-layout">
            <div className="bke-list">
              {list.isPending ? (
                <EventLoading />
              ) : list.isError ? (
                <EventError error={list.error} retry={() => void list.refetch()} />
              ) : (
                <>
                  <p className="bke-total">{list.data.totalElements} sự kiện phù hợp</p>
                  {list.data.content.length === 0 && (
                    <div className="bke-empty">
                      <CalendarDays aria-hidden="true" />
                      <h3>Chưa có lịch hẹn phù hợp</h3>
                      <p>Tạo bản nháp hoặc thay đổi bộ lọc để bắt đầu.</p>
                    </div>
                  )}
                  {list.data.content.map((item) => (
                    <button
                      type="button"
                      className={`bke-event-card ${selected === item.id ? 'is-selected' : ''}`}
                      key={item.id}
                      onClick={() => choose(item.id)}
                      aria-pressed={selected === item.id}
                    >
                      <span className={`bke-badge ${item.status.toLowerCase()}`}>
                        {statusLabels[item.status]}
                      </span>
                      <strong>{item.name}</strong>
                      <span>{typeLabels[item.type]}</span>
                      <span className="bke-meta">
                        <Clock3 size={15} aria-hidden="true" />
                        {formatEventTime(item.startTime)}
                      </span>
                    </button>
                  ))}
                  <EventPagination
                    page={page}
                    last={list.data.last}
                    pending={list.isFetching}
                    change={setPage}
                  />
                </>
              )}
            </div>
            <div className="bke-detail">
              {creating ? (
                <EventEditor
                  clanId={clanId}
                  locations={locations.data?.content ?? []}
                  members={members.data?.content ?? []}
                  onCancel={() => create(false)}
                  onSaved={async (item) => {
                    create(false);
                    select(item.id);
                    setSuccess('Đã lưu bản nháp trên máy chủ.');
                    await refresh();
                  }}
                />
              ) : !selected ? (
                <div className="bke-empty">
                  <CalendarDays size={38} aria-hidden="true" />
                  <h3>Mỗi cuộc gặp là một kết nối</h3>
                  <p>Chọn một sự kiện để xem nội dung, địa điểm và quy tắc nhắc lịch.</p>
                </div>
              ) : detail.isPending ? (
                <EventLoading />
              ) : detail.isError ? (
                <EventError error={detail.error} retry={() => void detail.refetch()} />
              ) : (
                <>
                  {editing ? (
                    <EventEditor
                      key={detail.data.id}
                      clanId={clanId}
                      initial={detail.data}
                      locations={locations.data?.content ?? []}
                      members={members.data?.content ?? []}
                      onCancel={() => edit(false)}
                      onSaved={async () => {
                        edit(false);
                        setSuccess('Đã cập nhật sự kiện trên máy chủ.');
                        await refresh();
                      }}
                    />
                  ) : (
                    <>
                      <div className="bke-detail-title">
                        <span className={`bke-badge ${detail.data.status.toLowerCase()}`}>
                          {statusLabels[detail.data.status]}
                        </span>
                        <h3>{detail.data.name}</h3>
                        <p>
                          {typeLabels[detail.data.type]} · Phiên bản {detail.data.version}
                        </p>
                      </div>
                      <div className="bke-date-panel">
                        <CalendarDays aria-hidden="true" />
                        <div>
                          <strong>{formatEventTime(detail.data.startTime)}</strong>
                          <span>
                            {detail.data.endTime
                              ? `Đến ${formatEventTime(detail.data.endTime)}`
                              : 'Chưa ấn định giờ kết thúc'}{' '}
                            · Asia/Ho_Chi_Minh
                          </span>
                        </div>
                      </div>
                      {detail.data.description && (
                        <p className="bke-description">{detail.data.description}</p>
                      )}
                      {detail.data.locationId && (
                        <LocationSummary
                          clanId={clanId}
                          identity={identity}
                          locationId={detail.data.locationId}
                        />
                      )}
                      {detail.data.relatedMemberId && (
                        <p className="bke-note">
                          Hồ sơ liên quan #{detail.data.relatedMemberId} · Cây #
                          {detail.data.relatedTreeId ?? 'không có trong phản hồi'}
                        </p>
                      )}
                      <div className="bke-actions">
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={detail.data.status === 'CANCELLED' || action.isPending}
                          onClick={() => edit(true)}
                        >
                          Chỉnh sửa
                        </button>
                        {detail.data.status === 'DRAFT' && (
                          <>
                            <button
                              type="button"
                              className="button button-primary"
                              disabled={action.isPending || !detail.data.startTime}
                              onClick={() => confirm('publish')}
                            >
                              Công bố
                            </button>
                            <button
                              type="button"
                              className="button bke-danger"
                              disabled={action.isPending}
                              onClick={() => confirm('delete')}
                            >
                              Xóa bản nháp
                            </button>
                          </>
                        )}
                        {detail.data.status === 'PUBLISHED' && (
                          <button
                            type="button"
                            className="button bke-danger"
                            disabled={action.isPending}
                            onClick={() => confirm('cancel')}
                          >
                            Hủy sự kiện
                          </button>
                        )}
                      </div>
                      {confirmAction && (
                        <div className="bke-confirm" role="group" aria-label="Xác nhận thao tác">
                          <strong>
                            {confirmAction === 'delete'
                              ? 'Xóa bản nháp này?'
                              : confirmAction === 'publish'
                                ? 'Công bố sự kiện này cho thành viên dòng họ?'
                                : 'Hủy sự kiện đã công bố?'}
                          </strong>
                          <p>
                            {confirmAction === 'delete'
                              ? 'Máy chủ chỉ cho xóa bản nháp; không thể khôi phục bằng giao diện này.'
                              : 'Thao tác sẽ dùng phiên bản đang hiển thị và được máy chủ kiểm tra quyền.'}
                          </p>
                          <div className="bke-actions">
                            <button
                              type="button"
                              className="button button-primary"
                              disabled={action.isPending}
                              onClick={() => action.mutate(confirmAction)}
                            >
                              {action.isPending ? 'Đang xử lý…' : 'Xác nhận'}
                            </button>
                            <button
                              type="button"
                              className="button button-secondary"
                              disabled={action.isPending}
                              onClick={() => confirm(undefined)}
                            >
                              Giữ nguyên
                            </button>
                          </div>
                        </div>
                      )}
                      {action.isError && (
                        <EventError error={action.error} retry={() => void detail.refetch()} />
                      )}
                      <EventExtras
                        key={detail.data.id}
                        clanId={clanId}
                        identity={identity}
                        event={detail.data}
                        refresh={refresh}
                      />
                    </>
                  )}
                </>
              )}
            </div>
          </div>
          <details className="bke-scope-options">
            <summary>Địa điểm tham chiếu cho biểu mẫu</summary>
            {locations.isPending ? (
              <EventLoading />
            ) : locations.isError ? (
              <EventError error={locations.error} retry={() => void locations.refetch()} />
            ) : (
              <>
                <p>
                  Trang {locationPage + 1} · {locations.data.totalElements} địa điểm được cấp quyền.
                  Đổi trang nếu địa điểm cần chọn chưa xuất hiện.
                </p>
                <EventPagination
                  page={locationPage}
                  last={locations.data.last}
                  pending={locations.isFetching}
                  change={setLocationPage}
                />
              </>
            )}
          </details>
          <p className="bke-note">
            BE hiện chưa có API RSVP/người tham dự. Không có lời mời, số người tham dự hoặc phản hồi
            mẫu được trộn vào lịch này.
          </p>
        </>
      )}
    </section>
  );
}

function LocationSummary({
  clanId,
  locationId,
  identity,
}: {
  clanId: number;
  locationId: number;
  identity: string;
}) {
  const query = useQuery({
    queryKey: ['backend-events', identity, clanId, 'location', locationId],
    queryFn: ({ signal }) => repository.location(clanId, locationId, signal),
    retry: false,
  });
  return query.isPending ? (
    <EventLoading label="Đang tải địa điểm…" />
  ) : query.isError ? (
    <EventError error={query.error} retry={() => void query.refetch()} />
  ) : (
    <div className="bke-date-panel">
      <MapPin aria-hidden="true" />
      <div>
        <strong>{query.data.name}</strong>
        <span>
          {[query.data.address, query.data.commune, query.data.district, query.data.province]
            .filter(Boolean)
            .join(', ') || 'Chưa có địa chỉ chi tiết'}
        </span>
      </div>
    </div>
  );
}
function EventEditor({
  clanId,
  initial,
  locations,
  members,
  onSaved,
  onCancel,
}: {
  clanId: number;
  initial?: ServerEvent;
  locations: ServerLocation[];
  members: MemberOption[];
  onSaved: (item: ServerEvent) => Promise<void>;
  onCancel: () => void;
}) {
  const [version] = useState(initial?.version);
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [type, setType] = useState<EventType>(initial?.type ?? 'OTHER');
  const [start, setStart] = useState(initial?.startTime ?? '');
  const [end, setEnd] = useState(initial?.endTime ?? '');
  const [member, setMember] = useState(String(initial?.relatedMemberId ?? ''));
  const [location, setLocation] = useState(String(initial?.locationId ?? ''));
  const [problem, setProblem] = useState('');
  const [baseline] = useState(() =>
    JSON.stringify({
      name: initial?.name ?? '',
      description: initial?.description ?? '',
      type: initial?.type ?? 'OTHER',
      start: initial?.startTime ?? '',
      end: initial?.endTime ?? '',
      member: String(initial?.relatedMemberId ?? ''),
      location: String(initial?.locationId ?? ''),
    }),
  );
  const save = useMutation({
    mutationFn: (input: EventInput) =>
      initial
        ? repository.update(clanId, initial.id, version!, input)
        : repository.create(clanId, input),
    onSuccess: async (item) => {
      markClean();
      await onSaved(item);
    },
  });
  const { markClean, confirmDiscard } = useUnsavedChanges({
    dirty: JSON.stringify({ name, description, type, start, end, member, location }) !== baseline,
    pending: save.isPending,
    description: 'Thông tin sự kiện chưa được lưu lên máy chủ.',
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    setProblem('');
    try {
      save.mutate(
        eventInputSchema.parse({
          name,
          description: description.trim() || null,
          type,
          startTime: fromDateTimeInput(start),
          endTime: fromDateTimeInput(end),
          relatedMemberId: member ? Number(member) : null,
          locationId: location ? Number(location) : null,
        }),
      );
    } catch {
      setProblem(
        'Kiểm tra tên (1–255 ký tự), mô tả (tối đa 5.000 ký tự) và giờ kết thúc phải sau giờ bắt đầu.',
      );
    }
  }
  return (
    <form onSubmit={submit} className="bke-editor">
      <h3>{initial ? 'Chỉnh sửa sự kiện' : 'Một cuộc gặp mới'}</h3>
      <p className="bke-note">
        Giờ nhập theo Việt Nam (UTC+7). Bản nháp có thể chưa ấn định ngày; công bố cần ngày bắt đầu.
      </p>
      <fieldset disabled={save.isPending}>
        <div className="bke-form-grid">
          <Field label="Tên sự kiện *" wide>
            <input
              required
              maxLength={255}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Loại">
            <select value={type} onChange={(event) => setType(event.target.value as EventType)}>
              {Object.entries(typeLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Hồ sơ liên quan">
            <select value={member} onChange={(event) => setMember(event.target.value)}>
              <option value="">Không liên kết</option>
              {member && !members.some((item) => String(item.id) === member) && (
                <option value={member}>Giữ hồ sơ #{member}</option>
              )}
              {members.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.fullName} · #{item.id}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Bắt đầu">
            <input
              type="datetime-local"
              step="1"
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </Field>
          <Field label="Kết thúc">
            <input
              type="datetime-local"
              step="1"
              value={end}
              onChange={(event) => setEnd(event.target.value)}
            />
          </Field>
          <Field label="Địa điểm" wide>
            <select value={location} onChange={(event) => setLocation(event.target.value)}>
              <option value="">Chưa chọn địa điểm</option>
              {location && !locations.some((item) => String(item.id) === location) && (
                <option value={location}>Giữ địa điểm #{location}</option>
              )}
              {locations.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Mô tả" wide>
            <textarea
              rows={5}
              maxLength={5000}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </Field>
        </div>
        {problem && (
          <p className="bke-error" role="alert">
            {problem}
          </p>
        )}
        {save.isError && <EventError error={save.error} />}
        <div className="bke-actions">
          <button className="button button-primary" type="submit">
            {save.isPending ? 'Đang lưu…' : initial ? 'Lưu thay đổi' : 'Lưu bản nháp'}
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => confirmDiscard(onCancel)}
          >
            Đóng biểu mẫu
          </button>
        </div>
      </fieldset>
    </form>
  );
}
function AnniversaryPanel({
  clanId,
  treeId,
  members,
  onChanged,
}: {
  clanId: number;
  treeId?: number;
  members: MemberOption[];
  onChanged: () => Promise<void>;
}) {
  const [member, setMember] = useState('');
  const [year, setYear] = useState(new Date().getFullYear());
  const [name, setName] = useState('');
  const [time, setTime] = useState('08:00');
  const [message, setMessage] = useState('');
  const preview = useMutation({
    mutationFn: () => repository.anniversary(clanId, Number(member), year),
  });
  const generate = useMutation({
    mutationFn: async () => {
      if (!preview.data || preview.data.memberId !== Number(member) || preview.data.year !== year)
        throw new Error('Xem trước lại lịch giỗ.');
      return repository.generateAnniversary(
        clanId,
        preview.data,
        name,
        time.length === 5 ? `${time}:00` : time,
      );
    },
    onSuccess: async (result) => {
      setMessage(`Máy chủ đã trả ${result.length} bản nháp lịch giỗ. Chưa tự công bố.`);
      preview.reset();
      await onChanged();
    },
  });
  useUnsavedChanges({
    dirty: !!member && !generate.isSuccess,
    pending: preview.isPending || generate.isPending,
    description: 'Thông tin lập lịch giỗ chưa được gửi tạo bản nháp.',
  });
  function resetPreview() {
    preview.reset();
    generate.reset();
    setMessage('');
  }
  return (
    <div className="bke-card">
      <h3>Lịch giỗ từ nguồn gia phả</h3>
      <p className="bke-note">
        BE chuyển lịch theo ngày giỗ và chính sách của cây; FE không tự đoán ngày âm/dương. Chỉ chủ
        sở hữu được xem trước và tạo bản nháp.
      </p>
      {!treeId ? (
        <p>Chọn một cây gia phả trước để chọn hồ sơ.</p>
      ) : (
        <form
          className="bke-editor"
          onSubmit={(event) => {
            event.preventDefault();
            preview.mutate();
          }}
        >
          <fieldset disabled={preview.isPending || generate.isPending}>
            <div className="bke-form-grid">
              <Field label="Hồ sơ">
                <select
                  required
                  value={member}
                  onChange={(event) => {
                    setMember(event.target.value);
                    setName(
                      `Giỗ ${members.find((item) => String(item.id) === event.target.value)?.fullName ?? ''}`,
                    );
                    resetPreview();
                  }}
                >
                  <option value="">Chọn hồ sơ trong cây</option>
                  {members.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.fullName} · #{item.id}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Năm cần lập lịch">
                <input
                  required
                  type="number"
                  min={1900}
                  max={2098}
                  value={year}
                  onChange={(event) => {
                    setYear(Number(event.target.value));
                    resetPreview();
                  }}
                />
              </Field>
            </div>
            <button className="button button-secondary" type="submit">
              {preview.isPending ? 'Đang tính lịch…' : 'Xem trước lịch giỗ'}
            </button>
          </fieldset>
        </form>
      )}
      {preview.isError && <EventError error={preview.error} />}
      {preview.data && (
        <div className="bke-anniversary-result">
          <strong>
            {preview.data.status === 'READY'
              ? 'Lịch đã sẵn sàng để tạo bản nháp'
              : 'Chưa đủ điều kiện lập lịch'}
          </strong>
          <p>Lý do BE: {preview.data.reason ?? 'Không có mô tả thêm'}</p>
          {preview.data.occurrences.map((item) => (
            <p key={`${item.solarDate}:${item.leapMonth}`}>
              {item.solarDate.split('-').reverse().join('/')} (dương lịch)
              {item.leapMonth ? ' · tháng nhuận' : ''}
              {item.dayAdjusted ? ' · ngày đã điều chỉnh theo chính sách cây' : ''}
            </p>
          ))}
          {preview.data.status === 'READY' && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                generate.mutate();
              }}
            >
              <fieldset disabled={generate.isPending}>
                <div className="bke-form-grid">
                  <Field label="Tên sự kiện giỗ">
                    <input
                      required
                      maxLength={255}
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </Field>
                  <Field label="Giờ Việt Nam">
                    <input
                      required
                      type="time"
                      step="1"
                      value={time}
                      onChange={(event) => setTime(event.target.value)}
                    />
                  </Field>
                </div>
                <button className="button button-primary" type="submit">
                  {generate.isPending ? 'Đang tạo…' : 'Tạo bản nháp lịch giỗ'}
                </button>
              </fieldset>
            </form>
          )}
        </div>
      )}
      {generate.isError && <EventError error={generate.error} />}
      {message && (
        <p role="status" className="bke-success">
          {message}
        </p>
      )}
    </div>
  );
}
