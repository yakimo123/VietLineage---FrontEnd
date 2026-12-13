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
}: {
  branch: FamilyBranch;
  branchRoots: readonly number[];
  memberId: number;
  mode: BranchTreeEditMode;
  userId: string;
  onClose: () => void;
  onSaved: () => void;
  onDenied: () => void;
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
      if (mode === 'rename') {
        return branchesRepository.renameInBranch(branch, memberId, fullName, profile.data.version);
      }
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
      onClose={onClose}
      footer={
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
            {mode === 'rename' ? 'Họ tên trên hồ sơ' : 'Họ tên người con nuôi'}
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
              scope={mode === 'rename' ? 'hồ sơ trong chi' : 'người con nuôi'}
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
