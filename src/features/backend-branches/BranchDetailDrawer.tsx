import { BranchEditor } from './BranchEditor';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Crosshair,
  GitBranch,
  KeyRound,
  Pencil,
  UserCheck,
} from 'lucide-react';
import { Badge, SavedMark } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { AdminDialog } from '@/features/administration/components';
import type { BackendNode } from '@/features/backend-workspace/model';
import { ConfirmDialog } from '@/features/backend-workspace/ConfirmDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { SuccessionAccountField } from '@/features/backend-succession/SuccessionAccountField';
import {
  successionKeys,
  useCurrentCouncil,
  useSuccessionAccountDirectory,
} from '@/features/backend-succession/queries';
import { successionRepository } from '@/features/backend-succession/repository';
import { branchStatusTexts, type FamilyBranch } from './model';
import { branchesRepository } from './repository';
import { branchKeys, useAllTreeBranches, useTreeBranchDetail } from './queries';

type Props = {
  userId: string;
  clanId: number;
  treeId: number;
  treeName: string;
  branchId: number;
  owner: boolean;
  canManageEvents: boolean;
  people: readonly BackendNode[];
  onClose: () => void;
  onBackToList?: () => void;
  onEdit: (branch: FamilyBranch) => void;
  onFocusOnCanvas: (branch: FamilyBranch) => void;
  onPermissionDenied: () => void;
};

export function BranchDetailDrawer({
  userId,
  clanId,
  treeId,
  treeName,
  branchId,
  owner,
  canManageEvents,
  people,
  onClose,
  onBackToList,
  onEdit,
  onFocusOnCanvas,
  onPermissionDenied,
}: Props) {
  const client = useQueryClient();
  const detail = useTreeBranchDetail(treeId, branchId);
  const allBranches = useAllTreeBranches(treeId, 'all');
  const council = useCurrentCouncil(clanId);
  const directory = useSuccessionAccountDirectory(
    clanId,
    owner || canManageEvents,
    council.members,
  );

  const [appointOpen, setAppointOpen] = useState(false);
  const [candidateUserId, setCandidateUserId] = useState<number | null>(null);
  const [confirmLifecycle, setConfirmLifecycle] = useState<'ARCHIVED' | 'ACTIVE' | null>(null);
  const [feedback, setFeedback] = useState('');

  const refreshBranchCaches = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: branchKeys.treeRoot(userId, treeId) }),
      client.invalidateQueries({ queryKey: successionKeys.branches(userId, treeId) }),
      client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) }),
      client.invalidateQueries({ queryKey: ['api', userId, 'graph', treeId] }),
    ]);
  };

  const lifecycleMutation = useMutation({
    mutationFn: ({
      current,
      nextStatus,
    }: {
      current: FamilyBranch;
      nextStatus: 'ACTIVE' | 'ARCHIVED';
    }) =>
      branchesRepository.patch(treeId, current.id, {
        expectedVersion: current.version,
        status: nextStatus,
      }),
    onSuccess: async (updated) => {
      setConfirmLifecycle(null);
      client.setQueryData(branchKeys.detail(userId, treeId, updated.id), updated);
      await refreshBranchCaches();
      setFeedback(
        updated.status === 'ARCHIVED'
          ? 'Đã lưu trữ chi. Điểm thu gọn của chi trên sơ đồ đã được gỡ, các hồ sơ thành viên vẫn giữ nguyên.'
          : 'Đã khôi phục chi về trạng thái Đang hoạt động.',
      );
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 403) {
        setConfirmLifecycle(null);
        onPermissionDenied();
        return;
      }
      if (error instanceof ApiError && error.status === 409) {
        await detail.refetch();
      }
    },
  });

  const appointMutation = useMutation({
    mutationFn: async (branch: FamilyBranch) => {
      await successionRepository.appointBranchHead(
        clanId,
        branch.id,
        branch.leadershipVersion,
        candidateUserId!,
      );
      // 204 returns no body: re-read fresh detail since both leadershipVersion and branch.version may advance.
      return branchesRepository.detail(treeId, branch.id);
    },
    onSuccess: async (fresh) => {
      client.setQueryData(branchKeys.detail(userId, treeId, fresh.id), fresh);
      setAppointOpen(false);
      await refreshBranchCaches();
      setFeedback(
        'Đã bổ nhiệm trưởng chi mới. Các chỉ định và hồ sơ kế nhiệm cũ của chi này đã được thu hồi.',
      );
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 403) {
        onPermissionDenied();
        return;
      }
      if (error instanceof ApiError && error.status === 409) {
        await detail.refetch();
      }
    },
  });

  const managementMutation = useMutation({
    mutationFn: (current: FamilyBranch) =>
      branchesRepository.management(
        treeId,
        current.id,
        current.version,
        !current.managementEnabled,
      ),
    onSuccess: async (updated) => {
      client.setQueryData(branchKeys.detail(userId, treeId, updated.id), updated);
      await refreshBranchCaches();
      setFeedback(
        updated.managementEnabled
          ? 'Đã cấp quyền quản lý cho trưởng chi.'
          : 'Đã thu hồi quyền quản lý của trưởng chi.',
      );
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.status === 403) onPermissionDenied();
      if (error instanceof ApiError && error.status === 409) await detail.refetch();
    },
  });

  const branch = detail.data;
  const grantBlocker = !branch
    ? null
    : branch.status !== 'ACTIVE'
      ? 'Khôi phục chi trước khi cấp quyền.'
      : !branch.headUserId
        ? 'Bổ nhiệm trưởng chi trước khi cấp quyền.'
        : !branch.rootMemberId
          ? 'Chọn người gốc của chi trước khi cấp quyền.'
          : null;
  const rootPerson = branch?.rootMemberId
    ? people.find((item) => item.id === branch.rootMemberId)
    : undefined;
  const parentBranch = branch?.parentBranchId
    ? allBranches.data?.find((item) => item.id === branch.parentBranchId)
    : undefined;

  return (
    <AdminDialog
      title={branch ? `Chi tiết: ${branch.name}` : 'Chi tiết chi gia phả'}
      drawer
      onClose={onClose}
    >
      <div className="api-branch-drawer">
        {onBackToList && (
          <div>
            <button type="button" className="button button-ghost" onClick={onBackToList}>
              <ArrowLeft size={15} aria-hidden="true" />
              Danh sách chi của cây
            </button>
          </div>
        )}

        {feedback && (
          <p className="admin-feedback" role="status" style={{ margin: 0 }}>
            <SavedMark size={17} /> {feedback}
          </p>
        )}

        {detail.isPending ? (
          <WorkspaceSkeleton rows={4} label="Đang tải chi tiết chi…" />
        ) : detail.isError || !branch ? (
          <WorkspaceProblem
            error={detail.error}
            scope="chi tiết chi gia phả"
            retry={
              detail.error instanceof ApiError &&
              (detail.error.status === 404 || detail.error.status === 403)
                ? undefined
                : () => void detail.refetch()
            }
          />
        ) : (
          <>
            <div className="api-branch-drawer-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <GitBranch size={18} aria-hidden="true" />
                <strong>{branch.name}</strong>
              </div>
              <Badge tone={branch.status === 'ACTIVE' ? 'green' : 'neutral'}>
                {branchStatusTexts[branch.status]}
              </Badge>
            </div>

            <dl className="api-branch-detail-grid">
              <div>
                <dt>Thuộc cây gia phả</dt>
                <dd>{treeName}</dd>
              </div>
              <div>
                <dt>Người gốc neo chi</dt>
                <dd>
                  {branch.rootMemberId === null
                    ? 'Chưa có điểm neo khả dụng'
                    : (rootPerson?.fullName ?? `Hồ sơ thành viên #${branch.rootMemberId}`)}
                </dd>
              </div>
              <div>
                <dt>Chi cha</dt>
                <dd>
                  {branch.parentBranchId === null
                    ? 'Không có (chi cấp đầu hoặc chi cha ngoài phạm vi xem)'
                    : (parentBranch?.name ?? `Chi #${branch.parentBranchId}`)}
                </dd>
              </div>
              <div>
                <dt>Mô tả</dt>
                <dd>{branch.description ?? 'Chưa có mô tả.'}</dd>
              </div>
            </dl>
            {branch.status === 'ACTIVE' &&
              branch.rootMemberId &&
              branch.managementEnabled &&
              String(branch.headUserId) === userId && (
                <BranchEditor
                  key={branch.id + ':' + branch.version}
                  branch={branch}
                  userId={userId}
                  onDenied={() => {
                    void refreshBranchCaches();
                    onPermissionDenied();
                  }}
                />
              )}

            {branch.rootMemberId === null && (
              <p className="muted" style={{ margin: 0, fontSize: '0.84rem' }}>
                Chi này hiện chưa có điểm neo khả dụng (chưa gán người gốc hoặc hồ sơ gốc không còn
                khả dụng), nên chưa hiển thị nút mở rộng trên sơ đồ.
              </p>
            )}

            {branch.status === 'ACTIVE' && branch.rootMemberId !== null && (
              <div className="api-branch-item-actions">
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => onFocusOnCanvas(branch)}
                >
                  <Crosshair size={15} aria-hidden="true" />
                  Xem & mở chi trên sơ đồ
                </button>
              </div>
            )}

            <section className="api-branch-section">
              <h4>
                <UserCheck
                  size={16}
                  aria-hidden="true"
                  style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
                />
                Chức danh trưởng chi
              </h4>
              <p style={{ margin: 0, fontSize: '0.9rem' }}>
                Người giữ chức danh hiện tại:{' '}
                <strong>
                  {branch.headUserId
                    ? directory.labelOf(branch.headUserId).name
                    : 'Chưa bổ nhiệm trưởng chi'}
                </strong>{' '}
                <span className="muted">(đợt chức danh #{branch.leadershipVersion})</span>
              </p>
              <small className="muted">
                Chức danh trưởng chi là tài khoản thành viên đại diện cho chi; không tự cấp quyền
                chủ dòng họ, quyền sửa cây hay quyền quản lý chi.
              </small>

              <div className="api-branch-item-actions">
                {owner && (
                  <Link
                    className="button button-secondary"
                    to={`/succession?tab=designation&branchId=${branch.id}`}
                  >
                    <KeyRound size={15} aria-hidden="true" />
                    Kế nhiệm dự phòng của chi
                  </Link>
                )}
                {owner && branch.status === 'ACTIVE' && (
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => {
                      setCandidateUserId(branch.headUserId);
                      setAppointOpen((prev) => !prev);
                      appointMutation.reset();
                    }}
                  >
                    {branch.headUserId ? 'Bổ nhiệm lại trưởng chi' : 'Bổ nhiệm trưởng chi'}
                  </button>
                )}
              </div>

              {owner && branch.status === 'ACTIVE' && appointOpen && (
                <form
                  className="api-branch-form"
                  style={{ paddingTop: 8, borderTop: '1px solid rgba(23,45,36,0.1)' }}
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (candidateUserId) appointMutation.mutate(branch);
                  }}
                >
                  <SuccessionAccountField
                    clanId={clanId}
                    label="Tài khoản nhận chức danh trưởng chi"
                    value={candidateUserId}
                    onChange={setCandidateUserId}
                    options={directory.options}
                    canSearchByEmail
                    disabled={appointMutation.isPending}
                    hint="Ứng viên phải là tài khoản thành viên đang hoạt động và đã xác minh email (hệ thống kiểm tra lại khi lưu). Đổi trưởng chi sẽ thu hồi chỉ định và hồ sơ kế nhiệm đang mở của chi."
                  />
                  {appointMutation.isError && (
                    <WorkspaceProblem
                      error={appointMutation.error}
                      scope="bổ nhiệm trưởng chi"
                      compact
                    />
                  )}
                  <div className="inline-actions">
                    <button
                      type="submit"
                      className="button button-primary"
                      disabled={
                        !candidateUserId ||
                        appointMutation.isPending ||
                        managementMutation.isPending
                      }
                    >
                      {appointMutation.isPending ? 'Đang bổ nhiệm…' : 'Xác nhận bổ nhiệm'}
                    </button>
                    <button
                      type="button"
                      className="button button-ghost"
                      disabled={appointMutation.isPending}
                      onClick={() => setAppointOpen(false)}
                    >
                      Đóng
                    </button>
                  </div>
                </form>
              )}
            </section>

            {owner && (
              <section className="api-branch-section" aria-label="Quyền quản lý trưởng chi">
                <h4>Quyền quản lý trưởng chi</h4>
                {branch.managementEnabled === undefined ? (
                  <div className="api-branch-item-actions">
                    <span>Chưa xác định được quyền quản lý của trưởng chi.</span>
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={detail.isFetching}
                      onClick={() => void detail.refetch()}
                    >
                      {detail.isFetching ? 'Đang tải…' : 'Tải lại'}
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="api-branch-item-actions">
                      <Badge tone={branch.managementEnabled ? 'green' : 'neutral'}>
                        {branch.managementEnabled ? 'Đã cấp quyền' : 'Chưa cấp quyền'}
                      </Badge>
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={
                          managementMutation.isPending ||
                          appointMutation.isPending ||
                          lifecycleMutation.isPending ||
                          (!branch.managementEnabled && !!grantBlocker)
                        }
                        onClick={() => managementMutation.mutate(branch)}
                      >
                        {managementMutation.isPending
                          ? 'Đang lưu…'
                          : branch.managementEnabled
                            ? 'Thu hồi quyền quản lý'
                            : 'Cấp quyền quản lý'}
                      </button>
                    </div>
                    <div>
                      {grantBlocker ??
                        (branch.managementEnabled
                          ? 'Trưởng chi có thể tạo và sửa sự kiện của chi này trong mục Sự kiện.'
                          : 'Sau khi được cấp quyền, trưởng chi có thể tạo và sửa sự kiện của chi này.')}
                    </div>
                    <small className="muted">
                      Khi đổi trưởng chi hoặc đổi gốc chi, chủ dòng họ cần cấp lại quyền.
                    </small>
                  </>
                )}
                {managementMutation.isError && (
                  <WorkspaceProblem
                    error={managementMutation.error}
                    scope="cấp quyền trưởng chi"
                    compact
                  />
                )}
              </section>
            )}

            {owner && (
              <section className="api-branch-section">
                <h4>Quản lý chi (chủ dòng họ)</h4>
                <div className="api-branch-item-actions">
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => onEdit(branch)}
                  >
                    <Pencil size={15} aria-hidden="true" />
                    Sửa tên, điểm neo & chi cha
                  </button>
                  {branch.status === 'ACTIVE' ? (
                    <button
                      type="button"
                      className="button button-ghost"
                      onClick={() => {
                        lifecycleMutation.reset();
                        setConfirmLifecycle('ARCHIVED');
                      }}
                    >
                      <Archive size={15} aria-hidden="true" />
                      Lưu trữ chi
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="button button-primary"
                      onClick={() => {
                        lifecycleMutation.reset();
                        setConfirmLifecycle('ACTIVE');
                      }}
                    >
                      <ArchiveRestore size={15} aria-hidden="true" />
                      Khôi phục chi
                    </button>
                  )}
                </div>
              </section>
            )}
          </>
        )}

        {branch && confirmLifecycle && (
          <ConfirmDialog
            open
            title={
              confirmLifecycle === 'ARCHIVED'
                ? `Lưu trữ chi “${branch.name}”?`
                : `Khôi phục chi “${branch.name}”?`
            }
            confirmLabel={
              lifecycleMutation.isPending
                ? 'Đang xử lý…'
                : confirmLifecycle === 'ARCHIVED'
                  ? 'Lưu trữ chi'
                  : 'Khôi phục chi'
            }
            cancelLabel="Quay lại"
            pending={lifecycleMutation.isPending}
            error={lifecycleMutation.error}
            onConfirm={() =>
              lifecycleMutation.mutate({ current: branch, nextStatus: confirmLifecycle })
            }
            onClose={() => {
              setConfirmLifecycle(null);
              lifecycleMutation.reset();
            }}
          >
            {confirmLifecycle === 'ARCHIVED' ? (
              <p>
                Lưu trữ chi sẽ gỡ điểm thu gọn của chi trên sơ đồ (các hồ sơ thành viên và hậu duệ
                trên cây không bị lưu trữ hay ẩn đi). Nếu chi này còn chi con đang hoạt động, hãy
                lưu trữ chi con trước.
              </p>
            ) : (
              <p>
                Chi sẽ hoạt động trở lại trên cây gia phả. Nếu chi này thuộc một chi cha đang lưu
                trữ, cần khôi phục chi cha trước.
              </p>
            )}
          </ConfirmDialog>
        )}
      </div>
    </AdminDialog>
  );
}
