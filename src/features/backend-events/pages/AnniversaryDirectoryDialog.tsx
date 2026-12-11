import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { Avatar } from '@/shared/ui';
import { backendEventsRepository as repository } from '../repository';
import {
  formatEventLong,
  statusLabels,
  vietnamWallClock,
  type AnniversaryDirectoryItem,
} from '../model';
import './anniversary-directory.css';

function solarLabel(date: string) {
  return formatEventLong(date + 'T00:00:00').split(' · ')[0];
}

export function AnniversaryDirectoryDialog({ onClose }: { onClose: () => void }) {
  const { userId, clanId, canManageEvents, refresh } = useActiveClan();
  const navigate = useNavigate();
  const client = useQueryClient();
  const today = vietnamWallClock(new Date()).slice(0, 10);
  const currentYear = Number(today.slice(0, 4));
  const currentMonth = Number(today.slice(5, 7));
  const [yearInput, setYearInput] = useState(String(currentYear));
  const [month, setMonth] = useState<number | undefined>(currentMonth);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<AnniversaryDirectoryItem | null>(null);
  const [name, setName] = useState('');
  const [time, setTime] = useState('07:30');
  const year = Number(yearInput);
  const validYear = /^\d{4}$/.test(yearInput) && year >= 1900 && year <= 2098;
  const queryKey = ['api', userId, 'anniversary-directory', clanId] as const;
  const list = useQuery({
    queryKey: [...queryKey, year, month, search, page],
    queryFn: ({ signal }) =>
      repository.anniversaryDirectory(clanId, { year, month, search, page }, signal),
    enabled: validYear,
    retry: false,
  });
  const yearCount = useQuery({
    queryKey: [...queryKey, 'year-count', year],
    queryFn: ({ signal }) => repository.anniversaryDirectory(clanId, { year, size: 1 }, signal),
    enabled: validYear,
    retry: false,
  });
  const upcomingCount = useQuery({
    queryKey: [...queryKey, 'remaining', today],
    queryFn: ({ signal }) =>
      repository.anniversaryDirectory(
        clanId,
        {
          year: currentYear,
          from: today,
          to: String(currentYear) + '-12-31',
          size: 1,
        },
        signal,
      ),
    enabled: currentYear >= 1900 && currentYear <= 2098,
    retry: false,
  });
  const preview = useQuery({
    queryKey: ['api', userId, 'anniversary', clanId, selected?.memberId, selected?.occurrenceYear],
    queryFn: () => repository.anniversary(clanId, selected!.memberId, selected!.occurrenceYear),
    enabled: selected !== null && canManageEvents === true,
    retry: false,
    staleTime: 0,
  });
  const matches =
    preview.data?.status === 'READY' &&
    preview.data.occurrences.some(
      (occurrence) =>
        occurrence.solarDate === selected?.solarDate &&
        occurrence.leapMonth === selected?.leapMonth,
    );
  const generation = useMutation({
    mutationFn: async () => {
      if (!selected || !preview.data || !matches || canManageEvents !== true) {
        throw new Error('Ngày giỗ đã thay đổi hoặc bạn không có quyền. Hãy kiểm tra lại.');
      }
      return repository.generateAnniversary(clanId, preview.data, name, time + ':00');
    },
    onSuccess: async (events) => {
      await client.invalidateQueries({ queryKey });
      refresh();
      onClose();
      if (events[0]) void navigate('/events/' + events[0].id);
    },
  });
  const select = (row: AnniversaryDirectoryItem) => {
    generation.reset();
    setSelected(row);
    setName(('Giỗ ' + row.fullName).slice(0, 180));
    setTime('07:30');
  };
  const totalPages = Math.max(1, list.data?.totalPages ?? 1);
  return (
    <PanelDialog
      title={selected ? 'Tạo bản nháp giỗ' : 'Danh sách ngày giỗ'}
      subtitle={selected ? selected.fullName : undefined}
      wide={!selected}
      className="anniversary-directory"
      busy={generation.isPending}
      onClose={onClose}
      footer={
        selected ? (
          <>
            <button
              type="button"
              className="button button-secondary"
              disabled={generation.isPending}
              onClick={() => setSelected(null)}
            >
              Về danh sách ngày giỗ
            </button>
            {matches && !preview.isError && (
              <button
                type="button"
                className="button button-primary"
                disabled={
                  generation.isPending || !name.trim() || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)
                }
                onClick={() => generation.mutate()}
              >
                {generation.isPending ? 'Đang tạo bản nháp…' : 'Xác nhận tạo bản nháp'}
              </button>
            )}
          </>
        ) : validYear && list.isSuccess && (totalPages > 1 || page > 0) ? (
          <nav className="anniversary-directory-pagination" aria-label="Các trang ngày giỗ">
            <button
              type="button"
              className="button button-secondary"
              disabled={page === 0}
              onClick={() => setPage((previous) => previous - 1)}
            >
              Trang trước
            </button>
            <span>
              Trang {page + 1}/{totalPages}
            </span>
            <button
              type="button"
              className="button button-secondary"
              disabled={list.data.last}
              onClick={() => setPage((previous) => previous + 1)}
            >
              Trang sau
            </button>
          </nav>
        ) : undefined
      }
    >
      {selected ? (
        <div className="anniversary-directory-form">
          <p>
            Kỳ đã chọn <strong>{solarLabel(selected.solarDate)}</strong>
          </p>
          <label>
            Tên sự kiện
            <input
              className="input"
              value={name}
              maxLength={180}
              disabled={generation.isPending}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            Giờ tổ chức
            <input
              className="input"
              type="time"
              value={time}
              disabled={generation.isPending}
              onChange={(event) => setTime(event.target.value)}
            />
          </label>
          {preview.isPending ? (
            <WorkspaceSkeleton rows={1} label="Đang kiểm tra ngày giỗ…" />
          ) : preview.isError ? (
            <WorkspaceProblem
              error={preview.error}
              scope="ngày giỗ"
              retry={() => void preview.refetch()}
            />
          ) : matches ? (
            <>
              <p className="notice">
                {/* A lunar anniversary can fall early in the next solar year, so name its calendar. */}
                Sẽ tạo bản nháp cho các kỳ giỗ năm {selected.calendar === 'LUNAR' ? 'âm lịch ' : ''}
                {selected.occurrenceYear} của {selected.fullName}. Các bản nháp sẽ chờ công bố.
              </p>
              <ul>
                {preview.data?.occurrences.map((occurrence) => (
                  <li key={occurrence.solarDate}>
                    {solarLabel(occurrence.solarDate)}
                    {occurrence.leapMonth ? ' · tháng nhuận' : ''}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p role="alert">Ngày giỗ đã thay đổi. Hãy quay lại danh sách và kiểm tra lại.</p>
          )}
          {generation.isError && (
            <WorkspaceProblem error={generation.error} scope="tạo sự kiện giỗ" compact />
          )}
        </div>
      ) : (
        <>
          <form
            className="anniversary-directory-filters"
            onSubmit={(event) => {
              event.preventDefault();
              setSearch(searchInput.trim());
              setPage(0);
            }}
          >
            <label>
              Năm dương lịch
              <input
                type="number"
                className="input"
                min={1900}
                max={2098}
                value={yearInput}
                onChange={(event) => {
                  setYearInput(event.target.value);
                  setPage(0);
                }}
              />
            </label>
            <label>
              Tháng
              <select
                className="select"
                value={month ?? ''}
                onChange={(event) => {
                  setMonth(event.target.value ? Number(event.target.value) : undefined);
                  setPage(0);
                }}
              >
                <option value="">Cả năm</option>
                {Array.from({ length: 12 }, (_, index) => index + 1).map((value) => (
                  <option value={value} key={value}>
                    Tháng {value}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Tìm thành viên
              <input
                className="input"
                value={searchInput}
                maxLength={120}
                onChange={(event) => setSearchInput(event.target.value)}
              />
            </label>
            <button type="submit" className="button button-secondary">
              Tìm kiếm
            </button>
          </form>
          <div className="anniversary-directory-summary">
            {yearCount.data && validYear && (
              <span>
                Năm {year} có <strong>{yearCount.data.totalElements}</strong> kỳ giỗ
              </span>
            )}
            {upcomingCount.data && (
              <span>
                Còn <strong>{upcomingCount.data.totalElements}</strong> kỳ đến hết năm {currentYear}
              </span>
            )}
          </div>
          {!validYear ? (
            <p role="alert">Chọn năm từ 1900 đến 2098.</p>
          ) : list.isPending ? (
            <WorkspaceSkeleton rows={3} label="Đang tải danh sách ngày giỗ…" />
          ) : list.isError ? (
            <WorkspaceProblem
              error={list.error}
              scope="danh sách ngày giỗ"
              retry={() => void list.refetch()}
            />
          ) : (
            <>
              <p className="anniversary-directory-count" role="status">
                {list.data.totalElements} kỳ giỗ phù hợp
              </p>
              {list.data.content.length === 0 ? (
                <p className="notice">
                  <strong>Chưa có ngày giỗ nào trong khoảng này.</strong> Ngày giỗ lấy từ hồ sơ
                  người đã mất có ghi ngày giỗ.
                </p>
              ) : (
                <ul className="anniversary-directory-rows" aria-label="Các kỳ giỗ">
                  {list.data.content.map((row) => {
                    const status = row.creationStatus === 'CREATED' ? row.eventStatus : null;
                    const past = row.solarDate < today;
                    return (
                      <li
                        key={`${row.memberId}:${row.solarDate}:${row.occurrenceYear}:${row.leapMonth}`}
                      >
                        <div className="anniversary-directory-date" data-past={past || undefined}>
                          <time dateTime={row.solarDate}>{solarLabel(row.solarDate)}</time>
                          {row.calendar === 'LUNAR' && (
                            <span>
                              {row.originalDay}/{row.originalMonth} âm lịch
                              {row.leapMonth && ' · kỳ tháng nhuận'}
                              {row.originalLeapMonth && !row.leapMonth && ' · gốc tháng nhuận'}
                              {row.dayAdjusted ? ' · tháng thiếu, lùi một ngày' : ''}
                            </span>
                          )}
                        </div>
                        <div className="anniversary-directory-person">
                          <Avatar name={row.fullName} src={row.avatarUrl} size="sm" />
                          <Link
                            className="text-link"
                            to={'/members/' + row.memberId}
                            onClick={onClose}
                          >
                            {row.fullName}
                          </Link>
                        </div>
                        <div className="anniversary-directory-actions">
                          <span
                            className="anniversary-directory-status"
                            data-status={status ?? undefined}
                          >
                            {status
                              ? statusLabels[status]
                              : canManageEvents
                                ? 'Chưa có sự kiện hiển thị'
                                : 'Chưa có sự kiện được chia sẻ'}
                          </span>
                          {row.eventId ? (
                            <Link
                              className="button button-secondary"
                              to={'/events/' + row.eventId}
                              onClick={onClose}
                            >
                              Mở sự kiện
                            </Link>
                          ) : canManageEvents === true ? (
                            <button
                              type="button"
                              className="button button-secondary"
                              onClick={() => select(row)}
                            >
                              Tạo bản nháp
                            </button>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </PanelDialog>
  );
}
