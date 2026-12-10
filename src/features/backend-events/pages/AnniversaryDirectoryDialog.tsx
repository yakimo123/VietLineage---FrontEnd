import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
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
  return (
    <PanelDialog
      title={selected ? 'Tạo sự kiện giỗ' : 'Danh sách ngày giỗ'}
      subtitle={selected ? selected.fullName : 'Ngày giỗ đã ghi nhận trong hồ sơ của dòng họ.'}
      wide
      busy={generation.isPending}
      onClose={onClose}
    >
      {selected ? (
        <div className="anniversary-directory-form">
          <button
            type="button"
            className="button button-ghost"
            disabled={generation.isPending}
            onClick={() => setSelected(null)}
          >
            Về danh sách ngày giỗ
          </button>
          <p>
            Ngày được chọn: <strong>{solarLabel(selected.solarDate)}</strong>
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
                Hệ thống sẽ tạo bản nháp cho các lần giỗ hợp lệ trong năm giỗ{' '}
                {selected.occurrenceYear}, không tự công bố.
              </p>
              <ul>
                {preview.data?.occurrences.map((occurrence) => (
                  <li key={occurrence.solarDate}>
                    {solarLabel(occurrence.solarDate)}
                    {occurrence.leapMonth ? ' · tháng nhuận' : ''}
                  </li>
                ))}
              </ul>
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
          <div className="anniversary-directory-summary">
            <div>
              <span>Sắp tới đến hết năm {currentYear}</span>
              <strong>{upcomingCount.data?.totalElements ?? '—'}</strong>
            </div>
            <div>
              <span>Cả năm {validYear ? year : 'đã chọn'}</span>
              <strong>{yearCount.data?.totalElements ?? '—'}</strong>
            </div>
          </div>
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
              <p role="status">{list.data.totalElements} ngày giỗ phù hợp</p>
              {list.data.content.length === 0 ? (
                <p className="notice">
                  Không có ngày giỗ phù hợp. Chỉ hồ sơ đã mất có ngày giỗ chính xác mới được tính.
                </p>
              ) : (
                <div className="anniversary-directory-rows">
                  {list.data.content.map((row) => (
                    <article key={row.memberId + ':' + row.occurrenceYear + ':' + row.leapMonth}>
                      <div>
                        <strong>{row.fullName}</strong>
                        <p>{solarLabel(row.solarDate)}</p>
                        <small>
                          {row.originalDay}/{row.originalMonth}{' '}
                          {row.calendar === 'LUNAR' ? 'âm lịch' : 'dương lịch'}
                          {row.originalLeapMonth ? ' · gốc tháng nhuận' : ''}
                          {row.leapMonth ? ' · kỳ nhuận' : ''}
                          {row.dayAdjusted ? ' · điều chỉnh ngày cuối tháng' : ''}
                        </small>
                      </div>
                      <div className="anniversary-directory-actions">
                        <small>
                          {row.creationStatus === 'CREATED' && row.eventStatus
                            ? statusLabels[row.eventStatus]
                            : canManageEvents
                              ? 'Chưa có sự kiện hiển thị'
                              : 'Chưa có sự kiện được chia sẻ'}
                        </small>
                        <Link
                          className="text-link"
                          to={'/members/' + row.memberId}
                          onClick={onClose}
                        >
                          Xem hồ sơ
                        </Link>
                        {row.eventId ? (
                          <Link
                            className="button button-secondary"
                            to={'/events/' + row.eventId}
                            onClick={onClose}
                          >
                            Xem sự kiện
                          </Link>
                        ) : canManageEvents === true ? (
                          <button
                            type="button"
                            className="button button-secondary"
                            onClick={() => select(row)}
                          >
                            Tạo sự kiện giỗ
                          </button>
                        ) : null}
                      </div>
                    </article>
                  ))}
                </div>
              )}
              <div className="inline-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={page === 0}
                  onClick={() => setPage((previous) => previous - 1)}
                >
                  Trang trước
                </button>
                <span>
                  Trang {page + 1}/{Math.max(1, list.data.totalPages)}
                </span>
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={list.data.last}
                  onClick={() => setPage((previous) => previous + 1)}
                >
                  Trang sau
                </button>
              </div>
            </>
          )}
        </>
      )}
    </PanelDialog>
  );
}
