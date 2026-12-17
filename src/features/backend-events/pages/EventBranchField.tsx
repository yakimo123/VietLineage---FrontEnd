import { useQuery } from '@tanstack/react-query';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { branchesRepository } from '@/features/backend-branches/repository';
import type { FamilyBranch } from '@/features/backend-branches/model';

export function useEventBranches(enabled = true) {
  const { userId, clanId, trees, canManageEvents } = useActiveClan();
  const query = useQuery({
    queryKey: ['api', userId, 'event-branches', clanId, trees.map((t) => t.id)],
    queryFn: async ({ signal }) => {
      const result: FamilyBranch[] = [];
      for (const tree of trees) {
        for (let page = 0; page < 100; page++) {
          const data = await branchesRepository.list(tree.id, { page, size: 100 }, signal);
          result.push(...data.content);
          if (data.last) break;
          if (page === 99) throw new Error('Danh sách chi quá lớn. Hãy tải lại.');
        }
      }
      return result;
    },
    enabled,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const all = query.isError ? [] : (query.data ?? []);
  const managed = all.filter(
    (b) =>
      b.status === 'ACTIVE' &&
      b.rootMemberId != null &&
      b.managementEnabled === true &&
      b.headUserId === Number(userId),
  );
  return {
    ...query,
    all,
    managed,
    canCreate: canManageEvents === true || managed.length > 0,
    canEdit: (id?: number | null) => canManageEvents === true || managed.some((b) => b.id === id),
  };
}

export function EventBranchLabel({ branchId }: { branchId?: number | null }) {
  const branches = useEventBranches(!!branchId);
  if (!branchId) return <>Toàn dòng họ</>;
  const branch = branches.all.find((b) => b.id === branchId);
  return (
    <>
      {branches.isError
        ? 'Sự kiện riêng chi · chưa tải được tên chi'
        : branch
          ? `${branch.name}${branch.status === 'ARCHIVED' ? ' · Đã lưu trữ' : ''}`
          : 'Sự kiện riêng chi'}
    </>
  );
}

export function EventBranchField({
  value,
  locked,
  disabled,
  onChange,
  onHead,
}: {
  value?: number | null;
  locked: boolean;
  disabled: boolean;
  onChange: (id: number | null) => void;
  onHead: (id: number) => void;
}) {
  const { canManageEvents, trees } = useActiveClan();
  const branches = useEventBranches();
  const options = canManageEvents
    ? branches.all.filter((b) => b.status === 'ACTIVE' && b.rootMemberId != null)
    : branches.managed;
  const selected = options.find((b) => b.id === value);
  const fixedScope = locked || (!canManageEvents && options.length === 1 && !!selected);
  return (
    <div className="event-form-wide">
      <label className="field">
        Phạm vi sự kiện
        <select
          className="select"
          value={value ?? ''}
          disabled={fixedScope || disabled || branches.isPending || branches.isError}
          onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
        >
          {canManageEvents && <option value="">Toàn dòng họ</option>}
          {value && !options.some((b) => b.id === value) && (
            <option value={value} disabled>
              {branches.all.find((b) => b.id === value)?.name ?? 'Chi không còn khả dụng'}
            </option>
          )}
          {options.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} · {trees.find((t) => t.id === b.treeId)?.name}
            </option>
          ))}
        </select>
      </label>
      <p className="muted">
        {value
          ? 'Sự kiện chỉ hiển thị cho người có quyền trong chi và ban quản trị dòng họ.'
          : canManageEvents
            ? 'Sự kiện chung của dòng họ.'
            : 'Chọn chi đã được cấp quyền quản lý để tạo sự kiện.'}{' '}
        Phạm vi được cố định sau khi lưu.
      </p>
      {selected?.headUserId && canManageEvents && (
        <button
          type="button"
          className="button button-secondary"
          disabled={disabled}
          onClick={() => onHead(selected.headUserId!)}
        >
          Giao trưởng chi phụ trách
        </button>
      )}
      {value && !selected?.headUserId && branches.isSuccess && (
        <p>Chi chưa có trưởng chi khả dụng để phân công.</p>
      )}
      {branches.isPending && <p role="status">Đang tải danh sách chi…</p>}
      {branches.isSuccess && options.length === 0 && <p>Chưa có chi phù hợp để chọn.</p>}
      {branches.isError && (
        <WorkspaceProblem
          error={branches.error}
          compact
          scope="danh sách chi"
          retry={() => void branches.refetch()}
        />
      )}
      <p className="muted">
        Công bố chưa tự gửi thông báo. Sau khi công bố, chọn gửi thông báo hoặc đặt lời nhắc trong
        trang chi tiết.
      </p>
    </div>
  );
}
