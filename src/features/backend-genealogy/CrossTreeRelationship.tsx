import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { backendWorkspaceRepository } from '@/features/backend-workspace/repository';
import type { ClanMember } from '@/features/backend-workspace/model';
import { WorkspaceProblem } from '@/features/backend-workspace/WorkspaceStates';

type Tree = { id: number; name: string };

export function TreePersonField({
  userId,
  clanId,
  trees,
  label,
  value,
  onChange,
  excluded,
  disabled,
}: {
  userId: string;
  clanId: number;
  trees: readonly Tree[];
  label: string;
  value: ClanMember | null;
  onChange: (member: ClanMember | null) => void;
  excluded: readonly number[];
  disabled: boolean;
}) {
  const labelId = useId();
  const [treeId, setTreeId] = useState<number | undefined>();
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const members = useQuery({
    queryKey: ['api', userId, 'cross-tree-picker', clanId, treeId, search, page],
    queryFn: async ({ signal }) => {
      const result = await backendWorkspaceRepository.clanMembers(
        clanId,
        search,
        page,
        treeId,
        signal,
      );
      if (result.pageNumber !== page || result.content.some((entry) => entry.treeId !== treeId))
        throw new Error('Danh sách hồ sơ không thuộc cây được chọn.');
      return result;
    },
    enabled: treeId !== undefined,
    retry: false,
  });
  const options = (members.data?.content ?? []).filter(
    (entry) => !entry.member.archived && !excluded.includes(entry.member.id),
  );
  const items =
    value && !options.some(({ member }) => member.id === value.member.id)
      ? [value, ...options]
      : options;
  function find() {
    setSearch(draft.trim());
    setPage(0);
  }
  return (
    <fieldset className="api-cross-tree-picker" aria-labelledby={labelId} disabled={disabled}>
      <legend id={labelId}>{label}</legend>
      <label>
        Cây của {label.toLowerCase()}
        <select
          aria-label={`Cây của ${label.toLowerCase()}`}
          value={treeId ?? ''}
          onChange={(event) => {
            setTreeId(Number(event.target.value) || undefined);
            setDraft('');
            setSearch('');
            setPage(0);
            onChange(null);
          }}
        >
          <option value="">Chọn cây</option>
          {trees.map((tree) => (
            <option key={tree.id} value={tree.id}>
              {tree.name}
            </option>
          ))}
        </select>
      </label>
      {treeId !== undefined && (
        <>
          <label>
            Tìm {label.toLowerCase()}
            <input
              type="search"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  find();
                }
              }}
            />
          </label>
          <button className="button button-secondary" type="button" onClick={find}>
            Tìm hồ sơ
          </button>
          {members.isPending ? (
            <p role="status">Đang tải hồ sơ…</p>
          ) : members.isError ? (
            <WorkspaceProblem
              compact
              error={members.error}
              scope="hồ sơ của cây"
              retry={() => void members.refetch()}
            />
          ) : (
            <>
              {options.length === 0 && <p role="status">Không có hồ sơ phù hợp trên trang này.</p>}
              <label>
                {label}
                <select
                  aria-label={label}
                  value={value?.member.id ?? ''}
                  onChange={(event) =>
                    onChange(
                      items.find(({ member }) => member.id === Number(event.target.value)) ?? null,
                    )
                  }
                >
                  <option value="">Chọn hồ sơ</option>
                  {items.map(({ member }) => (
                    <option key={member.id} value={member.id}>
                      {member.fullName}
                      {member.birthYear ? ` · ${member.birthYear}` : ''} · #{member.id}
                    </option>
                  ))}
                </select>
              </label>
              {(page > 0 || !members.data.last) && (
                <div className="inline-actions">
                  <button
                    type="button"
                    className="button button-ghost"
                    disabled={page === 0}
                    onClick={() => setPage(page - 1)}
                  >
                    Trang trước
                  </button>
                  <span>Trang {page + 1}</span>
                  <button
                    type="button"
                    className="button button-ghost"
                    disabled={members.data.last}
                    onClick={() => setPage(page + 1)}
                  >
                    Trang sau
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </fieldset>
  );
}
