import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { genealogyRepository } from '@/features/backend-genealogy/repository';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';

export type Founder = { id: number; name: string };

function PickerPagination({
  page,
  hasNext,
  setPage,
}: {
  page: number;
  hasNext: boolean;
  setPage: (page: number) => void;
}) {
  if (page === 0 && !hasNext) return null;
  return (
    <div className="heritage-picker-actions">
      <button
        type="button"
        className="button button-ghost"
        disabled={!page}
        onClick={() => setPage(page - 1)}
      >
        Trang trước
      </button>
      <span>Trang {page + 1}</span>
      <button
        type="button"
        className="button button-ghost"
        disabled={!hasNext}
        onClick={() => setPage(page + 1)}
      >
        Trang sau
      </button>
    </div>
  );
}

export function HeritageFounderPicker({
  value,
  onChange,
}: {
  value: Founder | null;
  onChange: (founder: Founder | null) => void;
}) {
  const { userId, clanId, tree, trees } = useActiveClan();
  const [selectedTreeId, setSelectedTreeId] = useState(tree?.id ?? trees[0]?.id);
  const treeId = trees.find((item) => item.id === selectedTreeId)?.id ?? trees[0]?.id;
  const [name, setName] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const results = useQuery({
    queryKey: ['api', userId, clanId, 'heritage-founder-search', treeId, search, page],
    queryFn: ({ signal }) => genealogyRepository.search(treeId!, search, page, false, signal),
    enabled: treeId !== undefined && Boolean(search),
  });
  const members = results.data?.content.filter((member) => !member.archived) ?? [];
  const runSearch = () => {
    setPage(0);
    setSearch(name.trim());
  };

  return (
    <fieldset className="heritage-picker">
      <legend>Thủy tổ</legend>
      <div className="heritage-picker-actions">
        <span>{value?.name || 'Chưa chọn thủy tổ'}</span>
        {value && (
          <button type="button" className="button button-ghost" onClick={() => onChange(null)}>
            Bỏ chọn thủy tổ
          </button>
        )}
      </div>
      {treeId === undefined ? (
        <p className="muted">Dòng họ chưa có cây gia phả để chọn thủy tổ.</p>
      ) : (
        <>
          <label className="privacy-field">
            <span>Cây gia phả</span>
            <select
              className="select"
              value={treeId}
              onChange={(event) => {
                setSelectedTreeId(Number(event.target.value));
                setPage(0);
                setSearch('');
              }}
            >
              {trees.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <div className="heritage-picker-actions">
            <label className="privacy-field">
              <span>Tên thành viên</span>
              <input
                className="input"
                type="search"
                maxLength={200}
                value={name}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  runSearch();
                }}
              />
            </label>
            <button
              type="button"
              className="button button-secondary"
              disabled={!name.trim()}
              onClick={runSearch}
            >
              Tìm thủy tổ
            </button>
          </div>
          {search && results.isPending && (
            <WorkspaceSkeleton rows={1} label="Đang tìm thành viên…" />
          )}
          {search && results.isError && (
            <WorkspaceProblem
              compact
              scope="kết quả tìm thành viên"
              error={results.error}
              retry={() => void results.refetch()}
            />
          )}
          {search && results.isSuccess && (
            <>
              {members.length === 0 && (
                <p className="muted">Không tìm thấy thành viên phù hợp trên trang này.</p>
              )}
              {members.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  className="button button-secondary heritage-founder-result"
                  disabled={value?.id === member.id}
                  onClick={() => onChange({ id: member.id, name: member.fullName })}
                >
                  {member.fullName}
                  {member.birthYear ? ` (${member.birthYear})` : ''}
                </button>
              ))}
              <PickerPagination
                page={page}
                hasNext={
                  results.data.last === false ||
                  (results.data.last == null && results.data.completeness === 'LIMIT_REACHED')
                }
                setPage={setPage}
              />
            </>
          )}
        </>
      )}
    </fieldset>
  );
}
