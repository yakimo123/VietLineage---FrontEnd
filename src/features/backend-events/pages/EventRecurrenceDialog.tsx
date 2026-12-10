import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import './event-recurrence.css';

const labels = {
  WEEKLY: 'Theo tuần',
  MONTHLY: 'Theo tháng',
  YEARLY_SOLAR: 'Hằng năm (dương lịch)',
  YEARLY_LUNAR: 'Hằng năm (âm lịch)',
} as const;

export function EventRecurrenceDialog({ onClose }: { onClose: () => void }) {
  const { userId, clanId, canManageEvents } = useActiveClan();
  const client = useQueryClient();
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
  const [createdIds, setCreatedIds] = useState<number[]>([]);
  const [message, setMessage] = useState('');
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
      setCreatedIds(result.eventIds);
      setMessage(
        'Đã tạo ' +
          result.eventIds.length +
          ' bản nháp.' +
          (result.hasMore ? ' Có thể sinh thêm kỳ trong danh sách.' : ''),
      );
      setPreviewed('');
      setName('');
      setPage(0);
      await refresh();
    },
  });
  const manage = useMutation({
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
      setCreatedIds(result.eventIds);
      setMessage(result.message);
      setStopTarget(null);
      await refresh();
    },
  });
  const edit = useMutation({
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
      setMessage(
        'Đã cập nhật ' +
          result.updatedDrafts +
          ' bản nháp tương lai; giữ nguyên ' +
          result.preservedOccurrences +
          ' kỳ cần bảo toàn.',
      );
      setCreatedIds([]);
      setEditTarget(null);
      await refresh();
    },
  });
  const busy = preview.isPending || create.isPending || manage.isPending || edit.isPending;
  if (canManageEvents !== true) return null;

  return (
    <PanelDialog
      title="Sự kiện định kỳ"
      subtitle="Tạo chuỗi bản nháp và quản lý các kỳ đã sinh."
      wide
      busy={busy}
      onClose={onClose}
    >
      <div className="recurrence-panel">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (valid && parsed.success) preview.mutate(parsed.data);
          }}
        >
          <fieldset disabled={busy}>
            <legend>Thiết lập chuỗi mới</legend>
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
              Mô tả
              <textarea
                className="input"
                value={description}
                maxLength={5000}
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            <div className="recurrence-grid">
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
              <label>
                Kiểu lặp
                <select
                  className="select"
                  value={pattern}
                  onChange={(event) => setPattern(event.target.value as RecurrenceInput['pattern'])}
                >
                  {Object.entries(labels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Khoảng cách giữa các kỳ
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={52}
                  value={interval}
                  onChange={(event) => setInterval(Number(event.target.value))}
                />
              </label>
              <label>
                Kết thúc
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
              {pattern === 'YEARLY_LUNAR' && (
                <>
                  <label>
                    Nếu mốc gốc là tháng nhuận
                    <select
                      className="select"
                      value={leap}
                      onChange={(event) => setLeap(event.target.value as typeof leap)}
                    >
                      <option value="REGULAR_MONTH">Tháng thường</option>
                      <option value="LEAP_ONLY">Chỉ tháng nhuận</option>
                      <option value="BOTH">Cả hai tháng</option>
                    </select>
                  </label>
                  <label>
                    Ngày 30 âm khi tháng thiếu
                    <select
                      className="select"
                      value={day30}
                      onChange={(event) => setDay30(event.target.value as typeof day30)}
                    >
                      <option value="LAST_DAY">Ngày cuối tháng</option>
                      <option value="EXACT_ONLY">Bỏ qua kỳ</option>
                    </select>
                  </label>
                </>
              )}
              <label>
                Sinh bản nháp đến ngày
                <input
                  className="input"
                  type="date"
                  min={date}
                  max="2098-12-31"
                  value={through}
                  onChange={(event) => setThrough(event.target.value)}
                />
              </label>
            </div>
            <p className="notice">
              Tối đa 100 kỳ mỗi lần. Không tự công bố, không sao chép quỹ, đóng góp hoặc lời nhắc.
              Địa điểm và người phụ trách được chọn ở từng bản nháp.
            </p>
            <button className="button button-secondary" type="submit" disabled={!valid || busy}>
              Xem trước lịch
            </button>
          </fieldset>
        </form>
        {preview.isError && (
          <WorkspaceProblem error={preview.error} scope="xem trước lịch lặp" compact />
        )}
        {preview.data && previewed === serialized && valid && (
          <section>
            <h3>{preview.data.slots.length} kỳ dự kiến</h3>
            <ol className="recurrence-dates">
              {preview.data.slots.map((slot) => (
                <li key={slot.index}>{slot.date}</li>
              ))}
            </ol>
            {preview.data.hasMore && <p>Còn kỳ khác trong khoảng đã chọn, có thể sinh tiếp sau.</p>}
            <button
              className="button button-primary"
              type="button"
              disabled={busy || !preview.data.slots.length}
              onClick={() => {
                if (parsed.success) {
                  setPreviewed('');
                  create.mutate(parsed.data);
                }
              }}
            >
              Xác nhận tạo chuỗi bản nháp
            </button>
          </section>
        )}
        {create.isError && (
          <>
            <WorkspaceProblem error={create.error} scope="tạo chuỗi" compact />
            <p>Kiểm tra danh sách chuỗi trước khi gửi lại để tránh tạo một chuỗi thứ hai.</p>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => void list.refetch()}
            >
              Tải lại chuỗi
            </button>
          </>
        )}
        {edit.isError && (
          <WorkspaceProblem
            error={edit.error}
            scope="sửa chuỗi tương lai"
            retry={() => void list.refetch()}
            compact
          />
        )}
        {manage.isError && (
          <WorkspaceProblem
            error={manage.error}
            scope="quản lý chuỗi"
            retry={() => void list.refetch()}
            compact
          />
        )}
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        {createdIds.length > 0 && (
          <div className="recurrence-dates">
            {createdIds.map((id) => (
              <Link key={id} className="text-link" to={'/events/' + id} onClick={onClose}>
                Bản nháp #{id}
              </Link>
            ))}
          </div>
        )}
        <section>
          <h3>Chuỗi đã tạo</h3>
          {editTarget && (
            <form
              className="recurrence-edit"
              onSubmit={(event) => {
                event.preventDefault();
                edit.mutate();
              }}
            >
              <fieldset disabled={busy}>
                <legend>Sửa các kỳ tương lai — {editTarget.name}</legend>
                <label>
                  Tên
                  <input
                    className="input"
                    value={editName}
                    required
                    maxLength={255}
                    onChange={(event) => setEditName(event.target.value)}
                  />
                </label>
                <label>
                  Mô tả
                  <textarea
                    className="input"
                    value={editDescription}
                    maxLength={5000}
                    onChange={(event) => setEditDescription(event.target.value)}
                  />
                </label>
                <div className="recurrence-grid">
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
                <p>
                  Chỉ cập nhật bản nháp tương lai chưa chỉnh sửa, chưa gắn hồ sơ, địa điểm, người
                  phụ trách, thu chi hoặc lời nhắc. Giữ nguyên lịch lặp và các kỳ đã công bố.
                </p>
                <div className="inline-actions">
                  <button
                    className="button button-primary"
                    type="submit"
                    disabled={busy || !editName.trim() || !editTime}
                  >
                    Xác nhận cập nhật
                  </button>
                  <button
                    className="button button-ghost"
                    type="button"
                    disabled={busy}
                    onClick={() => setEditTarget(null)}
                  >
                    Hủy
                  </button>
                </div>
              </fieldset>
            </form>
          )}
          <label>
            Sinh thêm đến ngày
            <input
              className="input"
              type="date"
              min={today}
              max="2098-12-31"
              value={extendThrough}
              disabled={busy}
              onChange={(event) => setExtendThrough(event.target.value)}
            />
          </label>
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
              {!list.data.content.length && <p>Chưa có chuỗi sự kiện.</p>}
              {list.data.content.map((series) => (
                <article key={series.id} className="recurrence-row">
                  <div>
                    <strong>{series.name}</strong>
                    <p>
                      {labels[series.pattern]} · {series.generatedCount} kỳ ·{' '}
                      {series.status === 'ACTIVE' ? 'Đang hoạt động' : 'Đã dừng'}
                    </p>
                  </div>
                  {series.status === 'ACTIVE' && (
                    <div className="inline-actions">
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={
                          busy || extendThrough < series.startDate || extendThrough > '2098-12-31'
                        }
                        onClick={() => manage.mutate({ series, stop: false })}
                      >
                        Sinh thêm kỳ
                      </button>
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={busy}
                        onClick={() => {
                          setEditTarget(series);
                          setEditName(series.name);
                          setEditDescription(series.description ?? '');
                          setEditTime(series.startTime.slice(0, 5));
                          setEditDuration(
                            series.durationMinutes == null ? '' : String(series.durationMinutes),
                          );
                          edit.reset();
                        }}
                      >
                        Sửa kỳ tương lai
                      </button>
                      {stopTarget === series.id ? (
                        <>
                          <button
                            type="button"
                            className="button button-secondary"
                            disabled={busy}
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
                            Hủy
                          </button>
                        </>
                      ) : (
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
                  )}
                </article>
              ))}
              <div className="inline-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={busy || page === 0}
                  onClick={() => setPage(page - 1)}
                >
                  Trang trước
                </button>
                <span>
                  Trang {page + 1}/{Math.max(1, list.data.totalPages)}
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
            </>
          )}
        </section>
      </div>
    </PanelDialog>
  );
}
