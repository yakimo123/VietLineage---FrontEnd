import { useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { useNativeCommand } from '@/features/backend-common';
import { branchesRepository } from '@/features/backend-branches/repository';
import { heritageRepository } from './repository';
import type { MediaAlbum } from './model';

export function AlbumBranchLabel({ album }: { album: MediaAlbum }) {
  const { userId, clanId } = useActiveClan();
  const branch = useQuery({
    queryKey: ['api', userId, 'album-branch-label', clanId, album.treeId, album.branchId],
    queryFn: ({ signal }) => branchesRepository.detail(album.treeId!, album.branchId!, signal),
    enabled: !!album.treeId && !!album.branchId,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  return (
    <span className="api-heritage-branch-label">
      {!album.branchId
        ? 'Chưa phân chi'
        : branch.isError
          ? 'Chi không còn khả dụng'
          : branch.data
            ? `${branch.data.name}${branch.data.status === 'ARCHIVED' ? ' · Đã lưu trữ' : ''}`
            : 'Album đã phân chi'}
    </span>
  );
}

/** Fetch complete branch pages independently of the nodes currently drawn on the tree. */
export function AlbumBranchField({
  value,
  onChange,
  disabled = false,
  filtering = false,
  initialTreeId,
}: {
  value: string;
  onChange: (value: string, treeId?: number) => void;
  disabled?: boolean;
  filtering?: boolean;
  initialTreeId?: number | null;
}) {
  const { userId, clanId, trees } = useActiveClan();
  const [treeId, setTreeId] = useState(initialTreeId ?? 0);
  const branches = useInfiniteQuery({
    queryKey: ['api', userId, 'album-branch-options', clanId, treeId, filtering],
    initialPageParam: 0,
    queryFn: ({ signal, pageParam }) =>
      branchesRepository.list(
        treeId,
        { page: pageParam, size: 100, ...(filtering ? {} : { status: 'ACTIVE' as const }) },
        signal,
      ),
    getNextPageParam: (last) =>
      last.last || last.pageNumber + 1 >= last.totalPages ? undefined : last.pageNumber + 1,
    enabled: treeId > 0,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const options = branches.isError
    ? []
    : (branches.data?.pages.flatMap((page) => page.content) ?? []);
  return (
    <div className="api-heritage-branch-fields">
      <label className="field">
        Cây gia phả
        <select
          className="select"
          value={treeId || ''}
          disabled={disabled}
          onChange={(e) => {
            const id = Number(e.target.value);
            setTreeId(id);
            onChange(filtering ? 'all' : '', id || undefined);
          }}
        >
          <option value="">Chọn cây để xem chi</option>
          {trees.map((tree) => (
            <option key={tree.id} value={tree.id}>
              {tree.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        {filtering ? 'Lọc album theo chi' : 'Chi của album'}
        <select
          className="select"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value, treeId || undefined)}
        >
          {filtering && <option value="all">Tất cả album</option>}
          <option value="">Chưa phân chi</option>
          {value && value !== 'all' && !options.some((b) => String(b.id) === value) && (
            <option value={value} disabled>
              Chi đang chọn
            </option>
          )}
          {options.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
              {branch.status === 'ARCHIVED' ? ' · Đã lưu trữ' : ''}
            </option>
          ))}
        </select>
      </label>
      {treeId > 0 && branches.isPending && <p role="status">Đang tải danh sách chi…</p>}
      {branches.isError && (
        <WorkspaceProblem
          error={branches.error}
          compact
          scope="danh sách chi"
          retry={() => void branches.refetch()}
        />
      )}
      {treeId > 0 && branches.isSuccess && options.length === 0 && (
        <p>Chưa có chi phù hợp trong cây này.</p>
      )}
      {branches.hasNextPage && (
        <button
          type="button"
          className="button button-secondary"
          disabled={disabled || branches.isFetchingNextPage}
          onClick={() => void branches.fetchNextPage()}
        >
          {branches.isFetchingNextPage ? 'Đang tải…' : 'Tải thêm chi'}
        </button>
      )}
    </div>
  );
}

export function AlbumBranchDialog({
  album,
  clanId,
  onClose,
  onSaved,
}: {
  album: MediaAlbum;
  clanId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [branch, setBranch] = useState(album.branchId ? String(album.branchId) : '');
  const command = useNativeCommand();
  return (
    <PanelDialog
      title="Đổi chi của album"
      eyebrow="THƯ VIỆN DI SẢN"
      busy={command.pending}
      onClose={onClose}
    >
      <form
        className="api-heritage-form"
        onSubmit={(e) => {
          e.preventDefault();
          void command.run(
            () => heritageRepository.assignBranch(clanId, album.id, branch ? Number(branch) : null),
            onSaved,
          );
        }}
      >
        <p>Phân loại album để dễ tìm tư liệu. Quyền xem vẫn theo dòng họ và hồ sơ liên quan.</p>
        <AlbumBranchField
          value={branch}
          onChange={setBranch}
          initialTreeId={album.treeId}
          disabled={command.pending}
        />
        {command.error ? (
          <WorkspaceProblem error={command.error} compact scope="phân loại album" />
        ) : null}
        <div className="inline-actions dialog-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={command.pending}
            onClick={onClose}
          >
            Hủy
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={command.pending || branch === String(album.branchId ?? '')}
          >
            {command.pending ? 'Đang lưu…' : 'Lưu chi'}
          </button>
        </div>
      </form>
    </PanelDialog>
  );
}
