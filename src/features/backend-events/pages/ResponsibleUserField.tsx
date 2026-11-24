import { useId, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ApiError } from '@/shared/api/client';
import { tokenSessionEpoch } from '@/shared/api/token-session';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { backendEventsRepository as repository } from '../repository';

/** Account picker, separate from the genealogy picker for the deceased person. */
export function ResponsibleUserField({
  value,
  name,
  memorial,
  disabled,
  onChange,
}: {
  value: number | null;
  name?: string | null;
  memorial: boolean;
  disabled: boolean;
  onChange: (value: number | null) => void;
}) {
  const { clanId, userId } = useActiveClan();
  const id = useId();
  const [epoch] = useState(tokenSessionEpoch);
  const accounts = useInfiniteQuery({
    queryKey: ['api', userId, 'event-responsible-candidates', clanId, epoch],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => {
      if (tokenSessionEpoch() !== epoch) throw new ApiError('Phiên tài khoản đã thay đổi.', 401);
      return repository.responsibleCandidates(clanId, pageParam, signal);
    },
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  if (tokenSessionEpoch() !== epoch)
    return <p role="alert">Phiên tài khoản đã thay đổi. Hãy mở lại biểu mẫu.</p>;
  const options = accounts.data?.pages.flatMap((page) => page.content) ?? [];
  return (
    <div className="event-form-wide">
      <label className="field" htmlFor={id}>
        {memorial ? 'Người phụ trách tổ chức giỗ' : 'Người phụ trách tổ chức'}
        <select
          id={id}
          aria-describedby={`${id}-help`}
          className="select"
          value={value ?? ''}
          disabled={disabled || accounts.isPending}
          onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}
        >
          <option value="">Chưa phân công</option>
          {value != null && !options.some((account) => account.userId === value) && (
            <option value={value}>{name || 'Tài khoản đã được phân công'}</option>
          )}
          {options.map((account) => (
            <option key={account.userId} value={account.userId}>
              {account.fullName}
            </option>
          ))}
        </select>
      </label>
      <small id={`${id}-help`}>
        Chọn tài khoản thành viên đang hoạt động trong dòng họ. Chủ dòng họ quản lý việc phân công
        và thay đổi người phụ trách.
      </small>
      {accounts.isPending && <p role="status">Đang tải người có thể phụ trách…</p>}
      {accounts.isError && (
        <WorkspaceProblem
          error={accounts.error}
          scope="người phụ trách"
          compact
          retry={() => void accounts.refetch()}
        />
      )}
      {accounts.hasNextPage && (
        <button
          type="button"
          className="button button-secondary"
          disabled={disabled || accounts.isFetchingNextPage}
          onClick={() => void accounts.fetchNextPage()}
        >
          {accounts.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm thành viên'}
        </button>
      )}
    </div>
  );
}
