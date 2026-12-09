import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { ApiError } from '@/shared/api/client';
import { AdminDialog } from '@/features/administration/components';
import type { BackendNode } from '@/features/backend-workspace/model';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { MemberPicker } from '@/features/backend-members/MemberPicker';
import { successionKeys } from '@/features/backend-succession/queries';
import {
  BRANCH_DESCRIPTION_MAX,
  BRANCH_NAME_MAX,
  branchStatusTexts,
  buildPatchBranchPayload,
  type FamilyBranch,
} from './model';
import { branchesRepository } from './repository';
import { branchKeys, useAllTreeBranches } from './queries';

type Props = {
  userId: string;
  treeId: number;
  treeName: string;
  people: BackendNode[];
  generations?: Map<number, number>;
  /** Omit to create a new branch; pass `FamilyBranch` to edit an existing branch. */
  branch?: FamilyBranch | null;
  initialRootMemberId?: number | null;
  initialParentBranchId?: number | null;
  onClose: () => void;
  onSaved: (saved: FamilyBranch, created: boolean) => void;
  onPermissionDenied: () => void;
};

export function BranchFormDialog({
  userId,
  treeId,
  treeName,
  people,
  generations,
  branch = null,
  initialRootMemberId = null,
  initialParentBranchId = null,
  onClose,
  onSaved,
  onPermissionDenied,
}: Props) {
  const client = useQueryClient();
  const isEdit = branch !== null;
  const [baseBranch, setBaseBranch] = useState<FamilyBranch | null>(branch);
  const [conflictLatest, setConflictLatest] = useState<FamilyBranch | null>(null);

  const [name, setName] = useState(() => branch?.name ?? '');
  const [description, setDescription] = useState(() => branch?.description ?? '');
  const [rootMemberId, setRootMemberId] = useState<number | null>(() =>
    branch ? branch.rootMemberId : initialRootMemberId,
  );
  const [parentBranchId, setParentBranchId] = useState<number | null>(() =>
    branch ? branch.parentBranchId : initialParentBranchId,
  );
  const [localError, setLocalError] = useState('');

  const allBranchesQuery = useAllTreeBranches(treeId, 'all');
  const parentOptions = useMemo(
    () => (allBranchesQuery.data ?? []).filter((item) => !baseBranch || item.id !== baseBranch.id),
    [allBranchesQuery.data, baseBranch],
  );

  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people]);

  const invalidateTreeAndBranches = async (saved: FamilyBranch) => {
    client.setQueryData(branchKeys.detail(userId, treeId, saved.id), saved);
    await Promise.all([
      client.invalidateQueries({ queryKey: branchKeys.treeRoot(userId, treeId) }),
      client.invalidateQueries({ queryKey: successionKeys.branches(userId, treeId) }),
      client.invalidateQueries({ queryKey: ['api', userId, 'graph', treeId] }),
    ]);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      setLocalError('');
      if (!isEdit || !baseBranch) {
        return branchesRepository.create(treeId, {
          name,
          description,
          rootMemberId,
          parentBranchId,
        });
      }
      const { payload, hasChanges } = buildPatchBranchPayload(baseBranch, {
        name,
        description: description.trim() ? description.trim() : null,
        rootMemberId,
        parentBranchId,
      });
      if (!hasChanges) {
        return baseBranch;
      }
      return branchesRepository.patch(treeId, baseBranch.id, payload);
    },
    onSuccess: async (saved) => {
      setConflictLatest(null);
      await invalidateTreeAndBranches(saved);
      onSaved(saved, !isEdit);
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 403) {
        onPermissionDenied();
        return;
      }
      if (
        isEdit &&
        baseBranch &&
        error instanceof ApiError &&
        error.status === 409 &&
        error.errorCode === 'VERSION_CONFLICT'
      ) {
        // Keep the user's draft intact; read the latest record so the user can compare before saving.
        try {
          const fresh = await branchesRepository.detail(treeId, baseBranch.id);
          client.setQueryData(branchKeys.detail(userId, treeId, fresh.id), fresh);
          setConflictLatest(fresh);
        } catch {
          // If reading fresh detail fails, keep showing the 409 error from saveMutation.
        }
      }
    },
  });

  const personName = (memberId: number | null) => {
    if (!memberId) return 'Chưa gắn người gốc';
    return peopleById.get(memberId)?.fullName ?? `Hồ sơ #${memberId}`;
  };

  const branchName = (id: number | null) => {
    if (!id) return 'Không gắn chi cha (chi cấp đầu)';
    return allBranchesQuery.data?.find((item) => item.id === id)?.name ?? `Chi #${id}`;
  };

  return (
    <AdminDialog
      title={isEdit ? `Chỉnh sửa chi: ${baseBranch?.name ?? ''}` : `Tạo chi mới trên ${treeName}`}
      onClose={onClose}
    >
      <form
        className="api-branch-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) {
            setLocalError('Tên chi không được để trống.');
            return;
          }
          if (conflictLatest) {
            setLocalError(
              'Dữ liệu chi vừa thay đổi ở nơi khác. Hãy xem bảng đối chiếu bên dưới rồi chọn áp dụng bản nháp hoặc lấy lại dữ liệu mới.',
            );
            return;
          }
          saveMutation.mutate();
        }}
      >
        <p className="muted" style={{ margin: 0 }}>
          Chi thuộc trực tiếp cây <strong>{treeName}</strong> để đặt tên nhánh và thu gọn/mở rộng
          khi xem phả đồ; không tạo, xóa hay di chuyển hồ sơ và quan hệ gia phả.
        </p>

        {conflictLatest && (
          <div className="api-branch-conflict-box" role="alert">
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <AlertTriangle size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Chi này vừa được cập nhật ở lượt làm việc khác.</strong> Bản nháp của bạn
                vẫn được giữ nguyên. Hãy đối chiếu với thông tin mới nhất hiện đang lưu trên hệ
                thống trước khi quyết định:
              </div>
            </div>
            <ul>
              <li>
                Tên hiện đang lưu: <strong>{conflictLatest.name}</strong> · Trạng thái:{' '}
                <strong>{branchStatusTexts[conflictLatest.status]}</strong>
              </li>
              <li>
                Người gốc hiện đang lưu: <strong>{personName(conflictLatest.rootMemberId)}</strong>
              </li>
              <li>
                Chi cha hiện đang lưu: <strong>{branchName(conflictLatest.parentBranchId)}</strong>
              </li>
              <li>
                Mô tả hiện đang lưu:{' '}
                <strong>{conflictLatest.description ?? 'Không có mô tả'}</strong>
              </li>
            </ul>
            <div className="inline-actions">
              <button
                type="button"
                className="button button-primary"
                disabled={saveMutation.isPending}
                onClick={() => {
                  setBaseBranch(conflictLatest);
                  setConflictLatest(null);
                  setLocalError('');
                  saveMutation.reset();
                }}
              >
                Giữ bản nháp của tôi để lưu tiếp
              </button>
              <button
                type="button"
                className="button button-secondary"
                disabled={saveMutation.isPending}
                onClick={() => {
                  setBaseBranch(conflictLatest);
                  setName(conflictLatest.name);
                  setDescription(conflictLatest.description ?? '');
                  setRootMemberId(conflictLatest.rootMemberId);
                  setParentBranchId(conflictLatest.parentBranchId);
                  setConflictLatest(null);
                  setLocalError('');
                  saveMutation.reset();
                }}
              >
                Lấy lại dữ liệu mới nhất
              </button>
            </div>
          </div>
        )}

        <label className="field">
          Tên chi (bắt buộc, tối đa {BRANCH_NAME_MAX} ký tự)
          <input
            type="text"
            className="input"
            required
            maxLength={BRANCH_NAME_MAX}
            disabled={saveMutation.isPending}
            value={name}
            placeholder="Ví dụ: Chi cả, Chi thứ hai, Nhánh ông Minh…"
            onChange={(event) => {
              setName(event.target.value);
              setLocalError('');
            }}
          />
        </label>

        <div className="field">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <span>Hồ sơ người gốc neo chi (không bắt buộc)</span>
            {rootMemberId !== null && (
              <button
                type="button"
                className="text-link"
                disabled={saveMutation.isPending}
                onClick={() => setRootMemberId(null)}
              >
                Bỏ điểm neo người gốc
              </button>
            )}
          </div>
          <MemberPicker
            label="Chọn hồ sơ người gốc neo chi"
            placeholder="Gõ tên thành viên trong cây để chọn người gốc…"
            value={rootMemberId}
            people={people}
            generations={generations}
            disabled={saveMutation.isPending}
            onChange={(nextId) => setRootMemberId(nextId)}
          />
          <small className="muted">
            {rootMemberId !== null
              ? `Đang chọn: ${personName(rootMemberId)}. Mỗi hồ sơ chỉ neo tối đa một chi trong cùng cây.`
              : 'Chi chưa gán người gốc vẫn lưu được trong danh sách quản lý nhưng chưa tạo nút thu gọn trên sơ đồ.'}
          </small>
        </div>

        <label className="field">
          Chi cha trong cùng cây (không bắt buộc)
          <select
            className="select"
            value={parentBranchId ?? ''}
            disabled={saveMutation.isPending || allBranchesQuery.isPending}
            onChange={(event) =>
              setParentBranchId(event.target.value ? Number(event.target.value) : null)
            }
          >
            <option value="">— Không gán chi cha (chi cấp đầu) —</option>
            {parentOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
                {option.status === 'ARCHIVED' ? ' (Đã lưu trữ)' : ''}
              </option>
            ))}
          </select>
          <small className="muted">
            Phân cấp quản lý giữa các chi cùng cây; nếu cả hai chi đều có người gốc thì cần có đường
            quan hệ cha mẹ – con đã xác nhận nối từ gốc chi cha xuống gốc chi con.
          </small>
        </label>

        <label className="field">
          Mô tả chi (không bắt buộc, tối đa {BRANCH_DESCRIPTION_MAX.toLocaleString('vi-VN')} ký tự)
          <textarea
            className="textarea"
            rows={3}
            maxLength={BRANCH_DESCRIPTION_MAX}
            disabled={saveMutation.isPending}
            value={description}
            placeholder="Ghi chú phạm vi, quê quán hoặc đời bắt đầu của chi…"
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>

        {localError && (
          <small className="field-error" role="alert">
            {localError}
          </small>
        )}

        {saveMutation.isError && !conflictLatest && (
          <WorkspaceProblem error={saveMutation.error} scope="lưu thông tin chi" compact />
        )}

        <div className="inline-actions">
          <button
            type="submit"
            className="button button-primary"
            disabled={!name.trim() || Boolean(conflictLatest) || saveMutation.isPending}
          >
            {saveMutation.isPending ? 'Đang lưu…' : isEdit ? 'Lưu cập nhật chi' : 'Tạo chi'}
          </button>
          <button
            type="button"
            className="button button-ghost"
            disabled={saveMutation.isPending}
            onClick={onClose}
          >
            Đóng
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
