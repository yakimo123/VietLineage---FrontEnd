import { useConfirmNavigation } from '@/shared/lib/use-unsaved-changes';
import { MemberEditor } from '@/features/backend-genealogy/MemberEditor';
import { useEffect, useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/shared/api/client';
import { genealogyRepository } from '@/features/backend-genealogy/repository';
import { PanelDialog } from '@/features/backend-workspace/PanelDialog';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { branchesRepository } from './repository';
import { branchMemberIds } from './branch-member-scope';
import type { FamilyBranch } from './model';

export type BranchTreeEditMode = 'rename' | 'adoptive-child';

export function BranchTreeEditorDialog({
  branch,
  branchRoots,
  memberId,
  mode,
  userId,
  onClose,
  onSaved,
  onDenied,
  onRecheckGrant,
  grantActive,
  grantChecking,
}: {
  branch: FamilyBranch;
  branchRoots: readonly number[];
  memberId: number;
  mode: BranchTreeEditMode;
  userId: string;
  onClose: () => void;
  onSaved: () => void;
  onDenied: () => void;
  onRecheckGrant: () => void;
  grantActive: boolean;
  grantChecking: boolean;
}) {
  const client = useQueryClient();
  const formId = useId();
  const [draftName, setName] = useState<string | null>(null);
  const [sourceNote, setSourceNote] = useState('');
  const graph = useQuery({
    queryKey: ['api', userId, 'branch-tree-editor', branch.treeId, branch.id],
    queryFn: ({ signal }) =>
      branchesRepository.expandBranchGraph(
        branch.treeId,
        branch.id,
        { depth: 20, maxNodes: 1000, maxEdges: 4000 },
        signal,
      ),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  const members = graph.data ? branchMemberIds(graph.data, branch, branchRoots) : new Set<number>();
  const inScope = members.has(memberId);
  const profile = useQuery({
    queryKey: ['api', userId, 'member-profile', branch.treeId, memberId],
    enabled: inScope,
    queryFn: ({ signal }) => genealogyRepository.member(branch.treeId, memberId, signal),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });

  const name = draftName ?? (mode === 'rename' ? (profile.data?.fullName ?? '') : '');

  const denied = [graph.error, profile.error].some(
    (error) => error instanceof ApiError && [403, 404].includes(error.status),
  );
  // The profile is read only for someone in the branch. Once its form is open, a re-read that fails
  // or no longer finds them locks Save; it never takes the draft off the screen.
  const editing = mode === 'rename' ? profile.data : undefined;
  const saveLocked = !grantActive || !inScope || denied;
  const checking = grantChecking || graph.isFetching || profile.isFetching;
  const recheck = () => {
    onRecheckGrant();
    void graph.refetch();
    void profile.refetch();
  };
  useEffect(() => {
    if (denied && !editing) onDenied();
  }, [denied, editing, onDenied]);

  const save = useMutation({
    mutationFn: async () => {
      if (!inScope || !profile.data || !graph.data)
        throw Error('Vui lòng tải lại hồ sơ trong chi.');
      const fullName = name.trim();
      if (!fullName) throw Error('Vui lòng nhập họ tên.');

      const note = sourceNote.trim();
      if (!note) throw Error('Vui lòng nhập nguồn xác nhận quan hệ.');
      return branchesRepository.addChildInBranch(
        branch,
        memberId,
        fullName,
        graph.data.graph.version,
        note,
      );
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['api', userId] });
      onSaved();
    },
    onError: (error) => {
      if (error instanceof ApiError && [403, 404].includes(error.status)) onDenied();
    },
  });

  const confirmDiscard = useConfirmNavigation();
  const title = mode === 'rename' ? 'Sửa hồ sơ trong chi' : 'Thêm con nuôi trong chi';
  const subtitle = profile.data ? `${profile.data.fullName} · ${branch.name}` : branch.name;
  const loading = graph.isPending || (inScope && profile.isPending);
  const canSave =
    inScope &&
    !!profile.data &&
    !!graph.data &&
    name.trim().length > 0 &&
    (mode === 'rename' || sourceNote.trim().length > 0);

  return (
    <PanelDialog
      title={title}
      subtitle={subtitle}
      busy={save.isPending}
      className="api-branch-tree-editor"
      onClose={mode === 'rename' ? () => confirmDiscard(onClose) : onClose}
      footer={
        mode !== 'rename' && (
          <>
            <button
              type="button"
              className="button button-secondary"
              disabled={save.isPending}
              onClick={onClose}
            >
              Hủy
            </button>
            <button
              type="submit"
              form={formId}
              className="button button-primary"
              disabled={!canSave || save.isPending || profile.isFetching || graph.isFetching}
            >
              {save.isPending ? 'Đang lưu…' : 'Lưu trên cây'}
            </button>
          </>
        )
      }
    >
      {editing ? (
        <MemberEditor
          key={memberId}
          treeId={branch.treeId}
          member={editing}
          onCancel={onClose}
          onSaved={() => {
            void client.invalidateQueries({ queryKey: ['api', userId] });
            onSaved();
          }}
          branchSaveDisabled={saveLocked || checking}
          branchRecheck={saveLocked && !checking ? recheck : undefined}
          branchSave={async (changes, version) => {
            if (saveLocked || checking) throw Error('Vui lòng kiểm tra lại phạm vi chi.');
            try {
              return await branchesRepository.patchInBranch(branch, memberId, changes, version);
            } catch (error) {
              if (error instanceof ApiError && [403, 404].includes(error.status)) {
                onRecheckGrant();
                throw new Error(
                  error.status === 404
                    ? 'Không thể lưu vì không tìm thấy hồ sơ trong chi. Nội dung vừa nhập vẫn được giữ lại.'
                    : 'names' in changes
                      ? 'Hồ sơ này có thể có tên khác chỉ chủ dòng họ được sửa. Hãy bỏ tên vừa thêm rồi lưu lại. Nội dung vừa nhập vẫn được giữ lại.'
                      : 'Bạn không được phép lưu thay đổi này. Nội dung vừa nhập vẫn được giữ lại.',
                  { cause: error },
                );
              }
              throw error;
            }
          }}
        />
      ) : loading ? (
        <WorkspaceSkeleton rows={3} label="Đang kiểm tra phạm vi chi…" />
      ) : graph.isError && !graph.data ? (
        <WorkspaceProblem error={graph.error} retry={() => void graph.refetch()} />
      ) : !inScope ? (
        <p className="notice" role="alert">
          Hồ sơ này không nằm trong phạm vi chi được giao hoặc dữ liệu cây đã thay đổi. Hãy tải lại
          cây gia phả.
        </p>
      ) : profile.isError && !profile.data ? (
        <WorkspaceProblem error={profile.error} retry={() => void profile.refetch()} />
      ) : profile.data ? (
        <form
          id={formId}
          className="api-branch-tree-editor-form"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate();
          }}
        >
          <label className="field">
            {'Họ tên người con nuôi'}
            <input
              className="input"
              name="name"
              required
              maxLength={255}
              value={name}
              disabled={save.isPending}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          {mode === 'adoptive-child' && (
            <label className="field">
              Nguồn xác nhận quan hệ
              <input
                className="input"
                name="sourceNote"
                required
                maxLength={2000}
                value={sourceNote}
                disabled={save.isPending}
                onChange={(event) => setSourceNote(event.target.value)}
              />
            </label>
          )}
          {save.isError && (
            <WorkspaceProblem
              error={save.error}
              scope="người con nuôi"
              compact
              retry={() => {
                save.reset();
                void profile.refetch();
                void graph.refetch();
              }}
            />
          )}
        </form>
      ) : null}
    </PanelDialog>
  );
}
