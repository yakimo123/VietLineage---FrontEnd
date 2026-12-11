import { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, List, Plus } from 'lucide-react';
import { ApiError } from '@/shared/api/client';
import { nextTabIndex } from '@/shared/lib/tab-navigation';
import { Badge } from '@/shared/ui';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { typeLabels, vietnamWallClock, type EventType } from '../model';
import {
  recurrenceRepository as repository,
  recurrenceInput,
  type RecurrenceInput,
  type RecurrenceSeries,
} from '../recurrence-repository';
import {
  RecurrencePreview,
  recurrenceCadence,
  recurrenceDay,
  recurrenceLabels,
  recurrenceUnits,
} from './recurrence-preview';
import './event-recurrence.css';

const recurrenceTabs = ['create', 'series'] as const;
type RecurrenceTab = (typeof recurrenceTabs)[number];
type RecurrenceResult = { message: string; ids: number[]; tab: RecurrenceTab };

export function EventRecurrenceDialog({ onClose }: { onClose: () => void }) {
  const { userId, clanId, canManageEvents } = useActiveClan();
  const client = useQueryClient();
  const id = useId();
  const editForm = useRef<HTMLFormElement>(null);
  const resultPanel = useRef<HTMLElement>(null);
  const [tab, setTab] = useState<RecurrenceTab>('create');
  const [manageConflictRefreshed, setManageConflictRefreshed] = useState(false);
  const today = vietnamWallClock(new Date()).slice(0, 10);
  const defaultThrough = vietnamWallClock(new Date(Date.now() + 90 * 86400000)).slice(0, 10);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<EventType>('CLAN_MEETING');
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('08:00');
  const [pattern, setPattern] = useState<RecurrenceInput['pattern']>('WEEKLY');
  const [interval, setInterval] = useState(1);
  const [end, setEnd] = useState<RecurrenceInput['endCondition']>('AFTER_COUNT');
  const [count, setCount] = useState(4);
  const [until, setUntil] = useState(defaultThrough);
  const [through, setThrough] = useState(defaultThrough);
  const [leap, setLeap] = useState<NonNullable<RecurrenceInput['leapPolicy']>>('REGULAR_MONTH');
  const [day30, setDay30] = useState<NonNullable<RecurrenceInput['day30Policy']>>('LAST_DAY');
  const [page, setPage] = useState(0);
  const [extendThrough, setExtendThrough] = useState(defaultThrough);
  const [stopTarget, setStopTarget] = useState<number | null>(null);
  const [editTarget, setEditTarget] = useState<RecurrenceSeries | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editTime, setEditTime] = useState('08:00');
  const [editDuration, setEditDuration] = useState('');
  const [editConflict, setEditConflict] = useState<'reading' | 'read' | 'failed' | null>(null);
  const [result, setResult] = useState<RecurrenceResult>();
  const [previewed, setPreviewed] = useState('');
  const key = ['api', userId, 'event-recurrences', clanId] as const;
  const list = useQuery({
    queryKey: [...key, page],
    queryFn: ({ signal }) => repository.list(clanId, page, signal),
    enabled: canManageEvents === true,
    retry: false,
  });
  const parsed = recurrenceInput.safeParse({
    event: {
      name,
      description: description || null,
      type,
      startTime: date + 'T' + time + ':00',
      endTime: null,
      relatedMemberId: null,
      locationId: null,
    },
    pattern,
    interval,
    endCondition: end,
    ...(end === 'AFTER_COUNT' ? { maxOccurrences: count } : {}),
    ...(end === 'UNTIL_DATE' ? { untilDate: until } : {}),
    ...(pattern === 'YEARLY_LUNAR' ? { leapPolicy: leap, day30Policy: day30 } : {}),
    through,
  });
  const valid =
    parsed.success &&
    date >= today &&
    through >= date &&
    through <= '2098-12-31' &&
    (end !== 'UNTIL_DATE' || (until >= date && until <= '2098-12-31'));
  const serialized = parsed.success ? JSON.stringify(parsed.data) : '';
  function revealResult() {
    window.requestAnimationFrame(() => resultPanel.current?.focus());
  }
  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: key }),
      client.invalidateQueries({ queryKey: ['api', userId, 'events', clanId] }),
    ]);
  }
  const preview = useMutation({
    mutationFn: (input: RecurrenceInput) => repository.preview(clanId, input),
    onSuccess: (_, input) => setPreviewed(JSON.stringify(input)),
  });
  const create = useMutation({
    mutationFn: (input: RecurrenceInput) => repository.create(clanId, input),
    onSuccess: async (result) => {
      setResult({
        tab: 'create',
        ids: result.eventIds,
        message:
          'Đã tạo ' +
          result.eventIds.length +
          ' bản nháp.' +
          (result.hasMore ? ' Có thể sinh thêm kỳ trong danh sách.' : ''),
      });
      revealResult();
      setPreviewed('');
      setName('');
      setPage(0);
      await refresh();
    },
  });
  const manage = useMutation({
    onMutate: () => setManageConflictRefreshed(false),
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 409) {
        const refreshed = await list.refetch();
        setManageConflictRefreshed(refreshed.isSuccess);
      }
    },
    mutationFn: async ({ series, stop }: { series: RecurrenceSeries; stop: boolean }) => {
      if (stop) {
        await repository.stop(clanId, series);
        return {
          eventIds: [] as number[],
          message: 'Đã dừng sinh kỳ mới, giữ nguyên sự kiện hiện có.',
        };
      }
      const result = await repository.generate(clanId, series, extendThrough);
      return {
        eventIds: result.eventIds,
        message: 'Đã tạo thêm ' + result.eventIds.length + ' bản nháp.',
      };
    },
    onSuccess: async (result) => {
      setResult({ tab: 'series', ids: result.eventIds, message: result.message });
      revealResult();
      setStopTarget(null);
      await refresh();
    },
  });
  /**
   * Reads the series being edited again after a conflict. What was typed stays; only the series
   * (and its version) is the server's now, so the next save is not refused again (L3b). A series
   * stopped or gone meanwhile closes the form and says why.
   */
  async function readEditTargetAgain(id: number) {
    setEditConflict('reading');
    const refreshed = await list.refetch();
    if (!refreshed.isSuccess) {
      setEditConflict('failed');
      return;
    }
    const fresh = refreshed.data?.content.find((item) => item.id === id);
    if (fresh?.status === 'ACTIVE') {
      setEditTarget(fresh);
      setEditConflict('read');
      return;
    }
    setEditConflict(null);
    setEditTarget(null);
    setResult({
      tab: 'series',
      ids: [],
      message: 'Chuỗi này vừa được dừng hoặc không còn trong danh sách, nên không sửa tiếp được.',
    });
    revealResult();
  }
  const edit = useMutation({
    onMutate: () => setEditConflict(null),
    onError: (error) => {
      if (editTarget && error instanceof ApiError && error.status === 409)
        void readEditTargetAgain(editTarget.id);
    },
    mutationFn: () => {
      if (!editTarget) throw new Error('Hãy chọn chuỗi cần sửa.');
      return repository.editFuture(clanId, editTarget, {
        name: editName,
        description: editDescription || null,
        time: editTime + ':00',
        durationMinutes: editDuration ? Number(editDuration) : null,
      });
    },
    onSuccess: async (result) => {
      setResult({
        tab: 'series',
        ids: [],
        message:
          'Đã cập nhật ' +
          result.updatedDrafts +
          ' kỳ, giữ nguyên ' +
          result.preservedOccurrences +
          ' kỳ.',
      });
      revealResult();
      setEditTarget(null);
      await refresh();
    },
  });
  const busy = preview.isPending || create.isPending || manage.isPending || edit.isPending;
  if (canManageEvents !== true) return null;

  const previewMatches = valid && !!preview.data && previewed === serialized;
  const draftCount = previewMatches ? (preview.data?.slots.length ?? 0) : 0;
  const previewStale = !!previewed && !previewMatches;
  const when = date && time ? recurrenceDay(date) + ' lúc ' + time : '';
  const ending =
    end === 'AFTER_COUNT'
      ? ', ' + count + ' lần'
      : end === 'UNTIL_DATE' && until
        ? ', đến ' + recurrenceDay(until)
        : ', chưa ấn định ngày kết thúc';
  const manageConflict = manage.error instanceof ApiError && manage.error.status === 409;
  const manageBlocked = busy || (manageConflict && (!manageConflictRefreshed || list.isFetching));
  const saveEditBlocked = busy || editConflict === 'reading' || editConflict === 'failed';

  function requestPreview() {
    if (valid && !busy && parsed.success) preview.mutate(parsed.data);
  }

  function pickSeries(series: RecurrenceSeries) {
    setEditTarget(series);
    setEditName(series.name);
    setEditDescription(series.description ?? '');
    setEditTime(series.startTime.slice(0, 5));
    setEditDuration(series.durationMinutes == null ? '' : String(series.durationMinutes));
    setEditConflict(null);
    edit.reset();
    window.requestAnimationFrame(() => editForm.current?.focus());
  }

  return (
    <PanelDialog
      title="Sự kiện định kỳ"
      subtitle="Lập lịch lặp và tạo bản nháp cho từng kỳ."
      className="recurrence-dialog"
      wide
      busy={busy}
      onClose={onClose}
      footer={
        tab === 'create' ? (
          <>
            <button
              className="button button-secondary"
              type="submit"
              form={id + '-recurrence-form'}
              disabled={!valid || busy}
            >
              {preview.isPending ? 'Đang xem trước…' : 'Xem trước lịch'}
            </button>
            <button
              className="button button-primary"
              type="button"
              disabled={!draftCount || busy}
              onClick={() => {
                if (parsed.success && previewMatches && draftCount && !busy) {
                  setPreviewed('');
                  create.mutate(parsed.data);
                }
              }}
            >
              <Plus size={16} aria-hidden="true" />
              {create.isPending
                ? 'Đang tạo bản nháp…'
                : draftCount
                  ? 'Tạo ' + draftCount + ' bản nháp'
                  : 'Tạo bản nháp'}
            </button>
          </>
        ) : undefined
      }
    >
      <div className="recurrence-tabs" role="tablist" aria-label="Chuỗi sự kiện">
        {recurrenceTabs.map((item, index) => (
          <button
            key={item}
            type="button"
            role="tab"
            id={id + '-tab-' + item}
            aria-selected={tab === item}
            aria-controls={id + '-panel-' + item}
            tabIndex={tab === item ? 0 : -1}
            disabled={busy}
            onClick={() => setTab(item)}
            onKeyDown={(event) => {
              const next = nextTabIndex(event.key, index, recurrenceTabs.length);
              if (next === null || event.ctrlKey || event.altKey || event.metaKey) return;
              event.preventDefault();
              const target = recurrenceTabs[next]!;
              setTab(target);
              document.getElementById(id + '-tab-' + target)?.focus();
            }}
          >
            {item === 'create' ? (
              <Plus size={16} aria-hidden="true" />
            ) : (
              <List size={16} aria-hidden="true" />
            )}
            {item === 'create'
              ? 'Tạo chuỗi mới'
              : list.data
                ? 'Chuỗi đã tạo (' + list.data.totalElements + ')'
                : 'Chuỗi đã tạo'}
          </button>
        ))}
      </div>

      {result?.tab === tab && (
        <section
          ref={resultPanel}
          tabIndex={-1}
          className="recurrence-result"
          aria-label="Kết quả thao tác"
        >
          <p role="status">
            <strong>{result.message}</strong>
          </p>
          {result.ids.length > 0 && (
            <>
              <p>Các kỳ là bản nháp, hãy mở từng kỳ để công bố.</p>
              <ul className="recurrence-result-links">
                {/* The server returns only ids, so drafts are numbered in order, not by id. */}
                {result.ids.map((eventId, index) => (
                  <li key={eventId}>
                    <Link className="text-link" to={'/events/' + eventId} onClick={onClose}>
                      Bản nháp {index + 1}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <div
        id={id + '-panel-create'}
        role="tabpanel"
        aria-labelledby={id + '-tab-create'}
        hidden={tab !== 'create'}
        className="recurrence-create"
      >
        <form
          id={id + '-recurrence-form'}
          className="recurrence-form"
          onSubmit={(event) => {
            event.preventDefault();
            requestPreview();
          }}
        >
          <fieldset disabled={busy}>
            <legend>Sự kiện</legend>
            <div className="recurrence-grid">
              <label>
                Tên sự kiện
                <input
                  className="input"
                  value={name}
                  maxLength={255}
                  required
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label>
                Loại sự kiện
                <select
                  className="select"
                  value={type}
                  onChange={(event) => setType(event.target.value as EventType)}
                >
                  {Object.entries(typeLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Ngày bắt đầu (dương lịch)
                <input
                  className="input"
                  type="date"
                  min={today}
                  max="2098-12-31"
                  value={date}
                  required
                  onChange={(event) => setDate(event.target.value)}
                />
              </label>
              <label>
                Giờ Việt Nam
                <input
                  className="input"
                  type="time"
                  value={time}
                  required
                  onChange={(event) => setTime(event.target.value)}
                />
              </label>
              <label className="recurrence-wide-field">
                Mô tả
                <textarea
                  className="input"
                  value={description}
                  rows={2}
                  maxLength={5000}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </label>
            </div>
            <p>Đặt thời lượng khi sửa các kỳ tương lai hoặc chỉnh từng bản nháp.</p>
          </fieldset>

          <fieldset disabled={busy}>
            <legend>Lặp lại</legend>
            <div className="recurrence-grid">
              <label>
                Kiểu lặp
                <select
                  className="select"
                  value={pattern}
                  onChange={(event) => setPattern(event.target.value as RecurrenceInput['pattern'])}
                >
                  {Object.entries(recurrenceLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="recurrence-field">
                <label htmlFor={id + '-interval'}>Khoảng cách giữa các kỳ</label>
                <div className="recurrence-interval">
                  <span aria-hidden="true">Mỗi</span>
                  <input
                    id={id + '-interval'}
                    className="input"
                    type="number"
                    min={1}
                    max={52}
                    value={interval}
                    aria-describedby={id + '-unit'}
                    onChange={(event) => setInterval(Number(event.target.value))}
                  />
                  <span id={id + '-unit'}>{recurrenceUnits[pattern]}</span>
                </div>
              </div>
              {pattern === 'YEARLY_LUNAR' && (
                <>
                  <div className="recurrence-field">
                    <label htmlFor={id + '-leap'}>Nếu mốc gốc là tháng nhuận</label>
                    <select
                      id={id + '-leap'}
                      className="select"
                      value={leap}
                      aria-describedby={id + '-leap-hint'}
                      onChange={(event) => setLeap(event.target.value as typeof leap)}
                    >
                      <option value="REGULAR_MONTH">Tháng thường</option>
                      <option value="LEAP_ONLY">Chỉ tháng nhuận</option>
                      <option value="BOTH">Cả hai tháng</option>
                    </select>
                    <p id={id + '-leap-hint'}>
                      Khi ngày gốc rơi vào tháng nhuận, chọn tháng dùng để tính các kỳ sau.
                    </p>
                  </div>
                  <div className="recurrence-field">
                    <label htmlFor={id + '-day30'}>Ngày 30 âm khi tháng thiếu</label>
                    <select
                      id={id + '-day30'}
                      className="select"
                      value={day30}
                      aria-describedby={id + '-day30-hint'}
                      onChange={(event) => setDay30(event.target.value as typeof day30)}
                    >
                      <option value="LAST_DAY">Ngày cuối tháng</option>
                      <option value="EXACT_ONLY">Bỏ qua kỳ</option>
                    </select>
                    <p id={id + '-day30-hint'}>
                      Nếu tháng chỉ có 29 ngày, dùng ngày 29 hoặc bỏ qua kỳ đó.
                    </p>
                  </div>
                </>
              )}
            </div>
          </fieldset>

          <fieldset disabled={busy}>
            <legend>Kết thúc</legend>
            <div className="recurrence-grid">
              <label>
                Kết thúc chuỗi
                <select
                  className="select"
                  value={end}
                  onChange={(event) =>
                    setEnd(event.target.value as RecurrenceInput['endCondition'])
                  }
                >
                  <option value="NEVER">Không ấn định</option>
                  <option value="UNTIL_DATE">Đến ngày</option>
                  <option value="AFTER_COUNT">Sau số lần</option>
                </select>
              </label>
              {end === 'AFTER_COUNT' && (
                <label>
                  Số lần
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={100}
                    value={count}
                    onChange={(event) => setCount(Number(event.target.value))}
                  />
                </label>
              )}
              {end === 'UNTIL_DATE' && (
                <label>
                  Ngày kết thúc
                  <input
                    className="input"
                    type="date"
                    min={date}
                    max="2098-12-31"
                    value={until}
                    onChange={(event) => setUntil(event.target.value)}
                  />
                </label>
              )}
              <div className="recurrence-field recurrence-wide-field">
                <label htmlFor={id + '-through'}>Sinh bản nháp đến ngày</label>
                <input
                  id={id + '-through'}
                  className="input"
                  type="date"
                  min={date}
                  max="2098-12-31"
                  value={through}
                  aria-describedby={id + '-through-hint'}
                  onChange={(event) => setThrough(event.target.value)}
                />
                <p id={id + '-through-hint'}>
                  Chỉ tạo các kỳ đến ngày này, tối đa 100 kỳ mỗi lượt. Có thể sinh thêm sau.
                </p>
              </div>
            </div>
          </fieldset>

          <div className="recurrence-summary">
            <CalendarDays size={18} aria-hidden="true" />
            <p>
              {when && interval >= 1
                ? 'Mỗi ' +
                  interval +
                  ' ' +
                  recurrenceUnits[pattern] +
                  (pattern === 'YEARLY_LUNAR'
                    ? ' âm lịch'
                    : pattern === 'YEARLY_SOLAR'
                      ? ' dương lịch'
                      : '') +
                  ', bắt đầu ' +
                  when +
                  ending +
                  '.'
                : 'Chọn ngày giờ bắt đầu và khoảng cách giữa các kỳ.'}
            </p>
          </div>
        </form>

        <aside className="recurrence-preview-column">
          <RecurrencePreview
            slots={previewMatches ? preview.data?.slots : undefined}
            hasMore={!!preview.data?.hasMore}
            stale={previewStale}
            pending={preview.isPending}
          />
          {preview.isError && (
            <WorkspaceProblem
              error={preview.error}
              scope="xem trước lịch lặp"
              retry={valid ? requestPreview : undefined}
              compact
            />
          )}
          {create.isError && (
            <WorkspaceProblem
              error={create.error}
              scope="tạo chuỗi"
              description="Kiểm tra danh sách chuỗi trước khi gửi lại để tránh tạo một chuỗi thứ hai."
              retry={() => {
                setTab('series');
                void list.refetch();
              }}
              compact
            />
          )}
        </aside>
      </div>

      <div
        id={id + '-panel-series'}
        role="tabpanel"
        aria-labelledby={id + '-tab-series'}
        hidden={tab !== 'series'}
        className="recurrence-series"
      >
        {manage.isError && (
          <WorkspaceProblem
            error={manage.error}
            scope="quản lý chuỗi"
            description={
              manageConflict
                ? manage.isPending || list.isFetching
                  ? 'Chuỗi vừa được thay đổi ở nơi khác. Đang tải lại danh sách…'
                  : manageConflictRefreshed
                    ? 'Chuỗi vừa được thay đổi ở nơi khác. Danh sách đã tải lại, bạn hãy thử lại.'
                    : 'Chuỗi vừa được thay đổi ở nơi khác. Hãy tải lại danh sách trước khi thử lại.'
                : undefined
            }
            retry={
              list.isFetching
                ? undefined
                : () =>
                    void list
                      .refetch()
                      .then((refreshed) => setManageConflictRefreshed(refreshed.isSuccess))
            }
            compact
          />
        )}
        {editTarget && (
          <form
            ref={editForm}
            tabIndex={-1}
            className="recurrence-edit"
            onSubmit={(event) => {
              event.preventDefault();
              if (!saveEditBlocked && editName.trim() && editTime) edit.mutate();
            }}
          >
            <fieldset disabled={busy}>
              <legend>Sửa các kỳ tương lai</legend>
              <strong>{editTarget.name}</strong>
              <p>
                Chỉ đổi các bản nháp tương lai chưa sửa tay. Kỳ đã công bố, đã sửa riêng hoặc có thu
                chi được giữ nguyên. Hệ thống cũng giữ các kỳ đã gắn hồ sơ, địa điểm, người phụ
                trách hoặc lời nhắc.
              </p>
              <div className="recurrence-grid">
                <label>
                  Tên sự kiện
                  <input
                    className="input"
                    value={editName}
                    required
                    maxLength={255}
                    onChange={(event) => setEditName(event.target.value)}
                  />
                </label>
                <label className="recurrence-wide-field">
                  Mô tả
                  <textarea
                    className="input"
                    value={editDescription}
                    rows={2}
                    maxLength={5000}
                    onChange={(event) => setEditDescription(event.target.value)}
                  />
                </label>
                <label>
                  Giờ tổ chức
                  <input
                    className="input"
                    type="time"
                    value={editTime}
                    required
                    onChange={(event) => setEditTime(event.target.value)}
                  />
                </label>
                <label>
                  Thời lượng (phút, không bắt buộc)
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={43200}
                    value={editDuration}
                    onChange={(event) => setEditDuration(event.target.value)}
                  />
                </label>
              </div>
              {edit.isError && (
                <WorkspaceProblem
                  error={edit.error}
                  scope="sửa chuỗi tương lai"
                  description={
                    editConflict === 'reading'
                      ? 'Chuỗi vừa được thay đổi ở nơi khác. Đang tải bản mới nhất…'
                      : editConflict === 'read'
                        ? 'Chuỗi vừa được thay đổi ở nơi khác. Đã tải bản mới nhất, nội dung bạn nhập vẫn giữ nguyên; hãy kiểm tra rồi bấm “Lưu thay đổi” lần nữa.'
                        : editConflict === 'failed'
                          ? 'Chưa tải được bản mới nhất. Nội dung bạn nhập vẫn giữ nguyên. Hãy bấm “Thử lại” trước khi lưu.'
                          : undefined
                  }
                  retry={
                    editConflict === 'reading' || editConflict === 'read'
                      ? undefined
                      : edit.error instanceof ApiError && edit.error.status === 409
                        ? () => void readEditTargetAgain(editTarget.id)
                        : () => void list.refetch()
                  }
                  compact
                />
              )}
              <div className="inline-actions">
                <button
                  className="button button-primary"
                  type="submit"
                  disabled={saveEditBlocked || !editName.trim() || !editTime}
                >
                  Lưu thay đổi
                </button>
                <button
                  className="button button-ghost"
                  type="button"
                  disabled={busy || editConflict === 'reading'}
                  onClick={() => setEditTarget(null)}
                >
                  Hủy
                </button>
              </div>
            </fieldset>
          </form>
        )}

        {list.isPending ? (
          <WorkspaceSkeleton rows={2} label="Đang tải chuỗi…" />
        ) : list.isError ? (
          <WorkspaceProblem
            error={list.error}
            scope="chuỗi sự kiện"
            retry={() => void list.refetch()}
          />
        ) : (
          <>
            {list.data.content.length === 0 ? (
              <p className="recurrence-empty">Chưa có chuỗi sự kiện.</p>
            ) : (
              <>
                <div className="recurrence-extend">
                  <div className="recurrence-field">
                    <label htmlFor={id + '-extend'}>Sinh thêm đến ngày</label>
                    <p id={id + '-extend-hint'}>
                      Chọn mốc rồi bấm Sinh thêm kỳ ở chuỗi cần tạo bản nháp.
                    </p>
                  </div>
                  <input
                    id={id + '-extend'}
                    className="input"
                    type="date"
                    min={today}
                    max="2098-12-31"
                    value={extendThrough}
                    disabled={busy}
                    aria-describedby={id + '-extend-hint'}
                    onChange={(event) => setExtendThrough(event.target.value)}
                  />
                </div>
                {list.data.content.map((series) => (
                  <article key={series.id} className="recurrence-row">
                    <div className="recurrence-row-heading">
                      <h3>{series.name}</h3>
                      <Badge tone={series.status === 'ACTIVE' ? 'green' : 'neutral'}>
                        {series.status === 'ACTIVE' ? 'Đang hoạt động' : 'Đã dừng'}
                      </Badge>
                    </div>
                    <p>
                      {recurrenceCadence(series.pattern, series.interval)} ·{' '}
                      {series.startTime.slice(0, 5)} ·{' '}
                      <span>{series.generatedCount} kỳ đã sinh</span>
                    </p>
                    {series.status === 'ACTIVE' && (
                      <>
                        <div className="inline-actions">
                          <button
                            type="button"
                            className="button button-secondary"
                            disabled={
                              manageBlocked ||
                              extendThrough < series.startDate ||
                              extendThrough > '2098-12-31'
                            }
                            onClick={() => manage.mutate({ series, stop: false })}
                          >
                            Sinh thêm kỳ
                          </button>
                          <button
                            type="button"
                            className="button button-secondary"
                            disabled={busy || editConflict === 'reading'}
                            onClick={() => pickSeries(series)}
                          >
                            Sửa các kỳ tương lai
                          </button>
                          {stopTarget !== series.id && (
                            <button
                              type="button"
                              className="button button-ghost"
                              disabled={busy}
                              onClick={() => setStopTarget(series.id)}
                            >
                              Dừng chuỗi
                            </button>
                          )}
                        </div>
                        {stopTarget === series.id && (
                          <div className="recurrence-stop">
                            <p>Không sinh thêm kỳ mới. Các kỳ đã có giữ nguyên.</p>
                            <div className="inline-actions">
                              <button
                                type="button"
                                className="button button-secondary"
                                disabled={manageBlocked}
                                onClick={() => manage.mutate({ series, stop: true })}
                              >
                                Xác nhận dừng
                              </button>
                              <button
                                type="button"
                                className="button button-ghost"
                                disabled={busy}
                                onClick={() => setStopTarget(null)}
                              >
                                Không dừng
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </article>
                ))}
              </>
            )}
            {list.data.totalPages > 1 && (
              <div className="inline-actions recurrence-pagination" aria-label="Phân trang chuỗi">
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={busy || page === 0}
                  onClick={() => setPage(page - 1)}
                >
                  Trang trước
                </button>
                <span>
                  Trang {page + 1}/{list.data.totalPages}
                </span>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={busy || list.data.last}
                  onClick={() => setPage(page + 1)}
                >
                  Trang sau
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </PanelDialog>
  );
}
