import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MemberPicker } from '@/features/backend-members/MemberPicker';
import { genealogyRepository } from '@/features/backend-genealogy/repository';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';
import { ApiError } from '@/shared/api/client';
import { branchesRepository } from './repository';
import type { FamilyBranch, BranchGraphResponse } from './model';

function descendants(slice: BranchGraphResponse, branch: FamilyBranch) {
  const children = new Map<number, number[]>();
  for (const e of slice.graph.edges) {
    if (e.type !== 'PARENT_CHILD') continue;
    const list = children.get(e.fromMemberId) ?? [];
    list.push(e.toMemberId);
    children.set(e.fromMemberId, list);
  }
  const boundaries = new Set(
    slice.branches.filter((b) => b.branchId !== branch.id).map((b) => b.rootMemberId),
  );
  const seen = new Set<number>();
  const queue = branch.rootMemberId ? [branch.rootMemberId] : [];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (seen.has(id) || boundaries.has(id)) continue;
    seen.add(id);
    queue.push(...(children.get(id) ?? []));
  }
  return slice.graph.nodes.filter((p) => seen.has(p.id) && !p.archived);
}

export function BranchEditor({
  branch,
  userId,
  onDenied,
}: {
  branch: FamilyBranch;
  userId: string;
  onDenied: () => void;
}) {
  const client = useQueryClient();
  const [id, select] = useState<number | null>(branch.rootMemberId);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState('');
  const key = ['branch-editor', userId, branch.treeId, branch.id];
  const graph = useQuery({
    queryKey: [...key, 'graph'],
    queryFn: ({ signal }) =>
      branchesRepository.expandBranchGraph(
        branch.treeId,
        branch.id,
        { depth: 20, maxNodes: 1000, maxEdges: 4000 },
        signal,
      ),
    gcTime: 0,
  });
  const people = graph.data ? descendants(graph.data, branch) : [];
  const valid = people.some((p) => p.id === id);
  const profile = useQuery({
    queryKey: [...key, id],
    enabled: valid && !!id,
    queryFn: ({ signal }) => genealogyRepository.member(branch.treeId, id!, signal),
    gcTime: 0,
  });
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      if (!id || !valid || !profile.data || !graph.data) throw Error('Vui lòng tải lại hồ sơ.');
      const name = String(form.get('name') ?? '').trim();
      if (!name) throw Error('Vui lòng nhập họ tên.');
      if (adding)
        return branchesRepository.addChildInBranch(
          branch,
          id,
          name,
          graph.data.graph.version,
          String(form.get('sourceNote') ?? ''),
        );
      return branchesRepository.patchInBranch(branch, id, { fullName: name }, profile.data.version);
    },
    onSuccess: async (person) => {
      setMessage(adding ? 'Đã thêm người con trong chi.' : 'Đã lưu hồ sơ trong chi.');
      await Promise.all([
        client.invalidateQueries({ queryKey: key }),
        client.invalidateQueries({ queryKey: ['api', userId] }),
      ]);
      select(person.id);
      setAdding(false);
    },
    onError: (err) => {
      setMessage('');
      if (err instanceof ApiError && [403, 404].includes(err.status)) onDenied();
    },
  });
  return (
    <section className="api-branch-section">
      <h4>Chỉnh sửa gia phả trong chi</h4>
      {graph.isPending ? (
        <p>Đang tải hồ sơ trong chi…</p>
      ) : graph.isError ? (
        <WorkspaceProblem error={graph.error} retry={() => void graph.refetch()} />
      ) : (
        <>
          <MemberPicker
            label="Hồ sơ trong chi"
            people={people}
            value={id}
            disabled={save.isPending}
            onChange={(v) => {
              select(v);
              save.reset();
              setMessage('');
            }}
          />
          {!people.length && <p>Chưa có hồ sơ khả dụng.</p>}
          {profile.isError && (
            <WorkspaceProblem error={profile.error} retry={() => void profile.refetch()} />
          )}
          {valid && profile.data && (
            <form
              key={[id, profile.data.version, adding].join('-')}
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate(new FormData(e.currentTarget));
              }}
            >
              <label className="field">
                Thao tác
                <select
                  aria-label="Thao tác"
                  className="select"
                  disabled={save.isPending}
                  value={adding ? 'child' : 'edit'}
                  onChange={(e) => {
                    setAdding(e.target.value === 'child');
                    save.reset();
                    setMessage('');
                  }}
                >
                  <option value="edit">Sửa họ tên</option>
                  <option value="child">Thêm con nuôi</option>
                </select>
              </label>
              <label className="field">
                {adding ? 'Họ tên người con nuôi' : 'Họ tên trên hồ sơ'}
                <input
                  className="input"
                  name="name"
                  required
                  maxLength={255}
                  defaultValue={adding ? '' : profile.data.fullName}
                />
              </label>
              {adding && (
                <label className="field">
                  Nguồn xác nhận quan hệ
                  <input name="sourceNote" className="input" required maxLength={2000} />
                </label>
              )}
              <button
                className="button button-primary"
                disabled={save.isPending || profile.isFetching || graph.isFetching}
              >
                {save.isPending ? 'Đang lưu…' : 'Lưu vào chi'}
              </button>
            </form>
          )}
        </>
      )}
      {save.isError && (
        <WorkspaceProblem
          error={save.error}
          retry={() => {
            save.reset();
            void profile.refetch();
            void graph.refetch();
          }}
        />
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
