import { useMemo, useState } from 'react';
import { ChevronRight, GitBranch, Search, X } from 'lucide-react';
import { useAllTreeBranches } from '@/features/backend-branches/queries';
import type { FamilyBranch } from '@/features/backend-branches/model';
import { branchTrail, type TreeReadingScope } from './tree-scope';
import './tree-scope.css';

const NO_BRANCHES: FamilyBranch[] = [];

function normalise(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLocaleLowerCase('vi');
}

export function TreeScopeNavigator({
  treeId,
  treeName,
  scope,
  rootName,
  open,
  onOpenChange,
  onScope,
  onExpand,
  onLocate,
  onBack,
  busy,
}: {
  treeId: number;
  treeName: string;
  scope: TreeReadingScope;
  rootName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onScope: (scope: TreeReadingScope) => void;
  onExpand: (branch: FamilyBranch) => void;
  onLocate: (branch: FamilyBranch) => void;
  onBack?: () => void;
  busy: boolean;
}) {
  const [search, setSearch] = useState('');
  const branches = useAllTreeBranches(treeId, 'ACTIVE', open || scope.kind === 'branch');
  // A refetch denial must hide old names too.
  const items = branches.isSuccess ? branches.data : NO_BRANCHES;
  const paths = useMemo(
    () => new Map(items.map((branch) => [branch.id, branchTrail(items, branch.id)])),
    [items],
  );
  const trail = scope.kind === 'branch' ? (paths.get(scope.id) ?? []) : [];
  const current = trail.at(-1);
  const parent = trail.at(-2);
  const hierarchy = useMemo(
    () =>
      [...items].sort((a, b) => {
        const left = paths.get(a.id)!;
        const right = paths.get(b.id)!;
        for (let i = 0; i < Math.min(left.length, right.length); i++) {
          if (left[i].id !== right[i].id) return left[i].id - right[i].id;
        }
        return left.length - right.length;
      }),
    [items, paths],
  );
  const sorted = hierarchy.filter((branch) => normalise(branch.name).includes(normalise(search)));
  return (
    <section className="tree-reading-navigation" aria-label="Điều hướng cây và chi">
      <div className="tree-reading-location">
        <button
          type="button"
          className="button button-secondary"
          aria-expanded={open}
          aria-controls="tree-branch-directory"
          onClick={() => onOpenChange(!open)}
        >
          <GitBranch size={16} aria-hidden="true" /> Các chi
        </button>
        <nav aria-label="Vị trí trong cây" className="tree-reading-trail">
          <button type="button" onClick={() => onScope({ kind: 'overview' })}>
            {treeName}
          </button>
          {trail.map((branch) => (
            <span key={branch.id}>
              <ChevronRight size={14} aria-hidden="true" />
              <button
                type="button"
                aria-current={branch.id === current?.id ? 'location' : undefined}
                onClick={() => onScope({ kind: 'branch', id: branch.id })}
              >
                {branch.name}
              </button>
            </span>
          ))}
          {scope.kind === 'member' && (
            <span>
              <ChevronRight size={14} aria-hidden="true" />
              <strong>Cây con{rootName ? ` từ ${rootName}` : ''}</strong>
            </span>
          )}
          {scope.kind === 'branch' && !current && (
            <span>
              <ChevronRight size={14} aria-hidden="true" />
              <strong>Chi đang chọn</strong>
            </span>
          )}
          {scope.kind === 'overview' && <small>Tổng quan</small>}
        </nav>
        <div className="tree-reading-return">
          {onBack && (
            <button type="button" className="text-link" onClick={onBack}>
              Quay lại vị trí trước
            </button>
          )}
          {parent && (
            <button
              type="button"
              className="text-link"
              onClick={() => onScope({ kind: 'branch', id: parent.id })}
            >
              Về chi cha
            </button>
          )}
          {current?.rootMemberId && (
            <button type="button" className="text-link" onClick={() => onLocate(current)}>
              Định vị trong cây chung
            </button>
          )}
          {scope.kind !== 'overview' && (
            <button
              type="button"
              className="text-link"
              onClick={() => onScope({ kind: 'overview' })}
            >
              Về tổng quan
            </button>
          )}
        </div>
      </div>
      {scope.kind !== 'overview' && (
        <p className="tree-reading-context">
          Đang xem riêng {scope.kind === 'branch' ? 'một chi' : 'một cây con'}. Phân cấp chi không
          thay thế đường nối cha mẹ – con; phần ngoài phạm vi chưa được hiển thị.
        </p>
      )}
      {open && (
        <aside
          className="tree-branch-directory"
          id="tree-branch-directory"
          aria-label="Danh sách chi được phép xem"
        >
          <header>
            <strong>Các chi trong cây</strong>
            <button
              type="button"
              className="icon-button"
              aria-label="Đóng danh sách chi"
              onClick={() => onOpenChange(false)}
            >
              <X size={16} />
            </button>
          </header>
          <label className="tree-branch-search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Tìm chi theo tên</span>
            <input
              className="input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm tên chi…"
            />
          </label>
          {branches.isPending && <p role="status">Đang tải danh sách chi…</p>}
          {branches.isError && (
            <div role="alert">
              <p>Không tải được danh sách chi hoặc quyền xem đã thay đổi.</p>
              <button type="button" className="text-link" onClick={() => void branches.refetch()}>
                Thử lại
              </button>
            </div>
          )}
          {branches.isSuccess && !sorted.length && (
            <p>
              {search
                ? 'Không có chi khớp tên.'
                : 'Chưa có chi hoạt động được phép xem. Bạn vẫn có thể chọn một người để xem cây con.'}
            </p>
          )}
          <ul>
            {sorted.map((branch) => {
              const path = paths.get(branch.id)!;
              return (
                <li
                  key={branch.id}
                  className={scope.kind === 'branch' && scope.id === branch.id ? 'is-current' : ''}
                >
                  <button
                    type="button"
                    className="tree-branch-name"
                    disabled={!branch.rootMemberId || busy}
                    onClick={() => onScope({ kind: 'branch', id: branch.id })}
                    aria-label={`Xem riêng chi ${branch.name}`}
                  >
                    <GitBranch size={16} aria-hidden="true" />
                    <span>
                      <strong>{branch.name}</strong>
                      {path.length > 1 && (
                        <small>
                          Thuộc{' '}
                          {path
                            .slice(0, -1)
                            .map((p) => p.name)
                            .join(' / ')}
                        </small>
                      )}
                      {!branch.rootMemberId && <small>Chưa có người gốc</small>}
                    </span>
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                  {branch.rootMemberId && (
                    <button
                      type="button"
                      className="text-link tree-branch-expand"
                      disabled={busy}
                      onClick={() => onExpand(branch)}
                    >
                      Mở trong cây
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="muted">
            Danh sách theo quyền xem; không phụ thuộc các người đã tải trên sơ đồ.
          </p>
        </aside>
      )}
    </section>
  );
}
