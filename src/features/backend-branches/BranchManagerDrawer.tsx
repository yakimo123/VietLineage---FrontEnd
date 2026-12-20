import { useMemo, useState } from 'react';
import { Crosshair, GitBranch, Info, Plus } from 'lucide-react';
import { Badge, EmptyState } from '@/shared/ui';
import { AdminDialog } from '@/features/administration/components';
import type { BackendNode } from '@/features/backend-workspace/model';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { branchStatusTexts, type BranchStatus, type FamilyBranch } from './model';
import { useAllTreeBranches, useTreeBranchesPage } from './queries';

type Props = {
  treeId: number;
  treeName: string;
  owner: boolean;
  people: readonly BackendNode[];
  onClose: () => void;
  onCreate: () => void;
  onOpenDetail: (branchId: number) => void;
  onFocusOnCanvas: (branch: FamilyBranch) => void;
};

export function BranchManagerDrawer({
  treeId,
  treeName,
  owner,
  people,
  onClose,
  onCreate,
  onOpenDetail,
  onFocusOnCanvas,
}: Props) {
  const [status, setStatus] = useState<BranchStatus | 'all'>('ACTIVE');
  const [parentFilter, setParentFilter] = useState<number | null>(null);
  const [page, setPage] = useState(0);

  const pageQuery = useTreeBranchesPage(treeId, {
    status,
    parentBranchId: parentFilter,
    page,
    size: 20,
  });
  const allBranches = useAllTreeBranches(treeId, 'all');

  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);
  const branchesById = useMemo(
    () => new Map((allBranches.data ?? []).map((item) => [item.id, item])),
    [allBranches.data],
  );

  const items = pageQuery.data?.content ?? [];

  return (
    <AdminDialog title={`Chi gia phả · ${treeName}`} drawer onClose={onClose}>
      <div className="api-branch-drawer">
        <div className="api-branch-drawer-head">
          <span className="muted" style={{ fontSize: '0.85rem' }}>
            {pageQuery.data
              ? `${pageQuery.data.totalElements} chi hiển thị theo quyền xem của bạn`
              : 'Danh sách chi thuộc cây đang xem'}
          </span>
          {owner && (
            <button type="button" className="button button-primary" onClick={onCreate}>
              <Plus size={16} aria-hidden="true" />
              Tạo chi mới
            </button>
          )}
        </div>

        <div className="api-branch-filters">
          <label className="field">
            Trạng thái
            <select
              className="select"
              aria-label="Lọc trạng thái chi"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as BranchStatus | 'all');
                setPage(0);
              }}
            >
              <option value="ACTIVE">Đang hoạt động</option>
              <option value="ARCHIVED">Đã lưu trữ</option>
              <option value="all">Tất cả trạng thái</option>
            </select>
          </label>
          <label className="field">
            Chi cha
            <select
              className="select"
              aria-label="Lọc theo chi cha"
              value={parentFilter ?? ''}
              onChange={(event) => {
                setParentFilter(event.target.value ? Number(event.target.value) : null);
                setPage(0);
              }}
            >
              <option value="">Mọi cấp chi</option>
              {(allBranches.data ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  Con trực tiếp của: {item.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {pageQuery.isPending ? (
          <WorkspaceSkeleton rows={4} label="Đang tải danh sách chi…" />
        ) : pageQuery.isError ? (
          <WorkspaceProblem
            error={pageQuery.error}
            scope="danh sách chi gia phả"
            retry={() => void pageQuery.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title="Chưa có chi nào trong bộ lọc này"
            description={
              owner
                ? 'Tạo chi tại các nhánh từ đời 3–5 trở xuống để cây lớn nhiều đời tự thu gọn gọn gàng và mở rộng từng chi khi cần xem.'
                : 'Chủ dòng họ chưa thiết lập chi đang hoạt động cho bộ lọc này.'
            }
            action={
              owner ? (
                <button type="button" className="button button-primary" onClick={onCreate}>
                  <Plus size={16} aria-hidden="true" />
                  Tạo chi đầu tiên
                </button>
              ) : undefined
            }
          />
        ) : (
          <ul className="api-branch-list" aria-label="Danh sách chi trong cây">
            {items.map((branch) => {
              const rootPerson = branch.rootMemberId
                ? peopleById.get(branch.rootMemberId)
                : undefined;
              const parent = branch.parentBranchId
                ? branchesById.get(branch.parentBranchId)
                : undefined;
              return (
                <li key={branch.id} className="api-branch-item">
                  <div className="api-branch-item-top">
                    <h3>
                      <GitBranch
                        size={15}
                        aria-hidden="true"
                        style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
                      />
                      {branch.name}
                    </h3>
                    <Badge tone={branch.status === 'ACTIVE' ? 'green' : 'neutral'}>
                      {branchStatusTexts[branch.status]}
                    </Badge>
                  </div>
                  <div className="api-branch-item-meta">
                    <span>
                      Điểm neo:{' '}
                      <strong>
                        {branch.rootMemberId === null
                          ? 'Tạm dừng · Hồ sơ gốc chưa khả dụng'
                          : (rootPerson?.fullName ?? `Hồ sơ #${branch.rootMemberId}`)}
                      </strong>
                    </span>
                    {branch.parentBranchId !== null && (
                      <span>
                        Thuộc chi cha:{' '}
                        <strong>{parent?.name ?? `Chi #${branch.parentBranchId}`}</strong>
                      </span>
                    )}
                    {branch.description && <span>{branch.description}</span>}
                  </div>
                  <div className="api-branch-item-actions">
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => onOpenDetail(branch.id)}
                    >
                      <Info size={15} aria-hidden="true" />
                      Chi tiết
                    </button>
                    {branch.status === 'ACTIVE' && branch.rootMemberId !== null && (
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => onFocusOnCanvas(branch)}
                      >
                        <Crosshair size={15} aria-hidden="true" />
                        Xem trên sơ đồ
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {pageQuery.data && (page > 0 || !pageQuery.data.last) && (
          <div className="api-branch-pagination">
            <button
              type="button"
              className="button button-secondary"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Trang trước
            </button>
            <span className="muted" style={{ fontSize: '0.84rem' }}>
              Trang {page + 1} / {Math.max(1, pageQuery.data.totalPages)}
            </span>
            <button
              type="button"
              className="button button-secondary"
              disabled={pageQuery.data.last}
              onClick={() => setPage((p) => p + 1)}
            >
              Trang tiếp
            </button>
          </div>
        )}
      </div>
    </AdminDialog>
  );
}
