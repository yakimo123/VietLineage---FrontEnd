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
  onSaveDenied,
  grantActive,
}: {
  branch: FamilyBranch;
  branchRoots: readonly number[];
  memberId: number;
  mode: BranchTreeEditMode;
  userId: string;
  onClose: () => void;
  onSaved: () => void;
  onDenied: () => void;
  onSaveDenied: () => void;
  grantActive: boolean;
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

  useEffect(() => {
    const denied = [graph.error, profile.error].some(
      (error) => error instanceof ApiError && [403, 404].includes(error.status),
    );
    if (denied) onDenied();
  }, [graph.error, profile.error, onDenied]);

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
      {loading ? (
        <WorkspaceSkeleton rows={3} label="Đang kiểm tra phạm vi chi…" />
      ) : graph.isError ? (
        <WorkspaceProblem error={graph.error} retry={() => void graph.refetch()} />
      ) : !inScope ? (
        <p className="notice" role="alert">
          Hồ sơ này không nằm trong phạm vi chi được giao hoặc dữ liệu cây đã thay đổi. Hãy tải lại
          cây gia phả.
        </p>
      ) : profile.isError ? (
        <WorkspaceProblem error={profile.error} retry={() => void profile.refetch()} />
      ) : profile.data && mode === 'rename' ? (
        <MemberEditor
          key={memberId}
          treeId={branch.treeId}
          member={profile.data}
          onCancel={onClose}
          onSaved={() => {
            void client.invalidateQueries({ queryKey: ['api', userId] });
            onSaved();
          }}
          branchSaveDisabled={!grantActive}
          branchSave={async (changes, version) => {
            if (!grantActive || !inScope || profile.isFetching || graph.isFetching)
              throw Error('Vui lòng kiểm tra lại phạm vi chi.');
            try {
              return await branchesRepository.patchInBranch(branch, memberId, changes, version);
            } catch (error) {
              if (error instanceof ApiError && [403, 404].includes(error.status)) {
                onSaveDenied();
                throw new Error(
                  error.status === 403
                    ? 'Bạn không được phép lưu thay đổi này. Nội dung vừa nhập vẫn được giữ lại.'
                    : 'Không thể lưu vì không tìm thấy hồ sơ trong chi. Nội dung vừa nhập vẫn được giữ lại.',
                  { cause: error },
                );
              }
              throw error;
            }
          }}
        />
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
