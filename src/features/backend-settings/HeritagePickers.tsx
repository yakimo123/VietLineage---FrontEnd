import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { backendEventsRepository } from '@/features/backend-events/repository';
import { locationLabels, type ServerLocation } from '@/features/backend-events/model';
import { genealogyRepository } from '@/features/backend-genealogy/repository';
import { heritageLocationLimit } from '@/features/backend-clan/heritage';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';

export type Founder = { id: number; name: string };
export type HeritagePlaces = { temples: ServerLocation[]; tombs: ServerLocation[] };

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

const placeGroups = { temples: 'Nhà thờ tổ', tombs: 'Mộ tổ' } as const;
const placeKeys = ['temples', 'tombs'] as const;

export function HeritageLocationPicker({
  value,
  onChange,
}: {
  value: HeritagePlaces;
  onChange: (places: HeritagePlaces) => void;
}) {
  const { userId, clanId } = useActiveClan();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const locations = useQuery({
    queryKey: ['api', userId, clanId, 'heritage-location-picker', page],
    queryFn: ({ signal }) => backendEventsRepository.locations(clanId, page, signal),
    enabled: open,
  });

  return (
    <fieldset className="heritage-picker">
      <legend>Địa điểm tổ tiên</legend>
      {placeKeys.map((key) => (
        <div key={key}>
          <strong>{placeGroups[key]}</strong>
          {value[key].length === 0 && <p className="muted">Chưa chọn địa điểm.</p>}
          {value[key].map((place) => (
            <div className="heritage-picker-actions" key={place.id}>
              <span>{place.name}</span>
              <button
                type="button"
                className="button button-ghost"
                aria-label={`Bỏ ${place.name} khỏi ${placeGroups[key].toLowerCase()}`}
                onClick={() =>
                  onChange({ ...value, [key]: value[key].filter((item) => item.id !== place.id) })
                }
              >
                Bỏ chọn
              </button>
            </div>
          ))}
          {value[key].length === heritageLocationLimit && (
            <p className="muted">Đã chọn tối đa {heritageLocationLimit} địa điểm.</p>
          )}
        </div>
      ))}
      <button
        type="button"
        className="button button-secondary"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Ẩn danh sách địa điểm' : 'Chọn địa điểm của dòng họ'}
      </button>
      {open && locations.isPending && <WorkspaceSkeleton rows={1} label="Đang tải địa điểm…" />}
      {open && locations.isError && (
        <WorkspaceProblem
          compact
          scope="địa điểm của dòng họ"
          error={locations.error}
          retry={() => void locations.refetch()}
        />
      )}
      {open && locations.isSuccess && (
        <>
          {locations.data.content.length === 0 && (
            <p className="muted">
              Chưa có địa điểm. Hãy tạo địa điểm trong mục Địa điểm trước khi liên kết.
            </p>
          )}
          {locations.data.content.map((place) => (
            <div className="heritage-place" key={place.id}>
              <strong>{place.name}</strong>
              <small className="muted">
                {[locationLabels[place.locationType], place.address].filter(Boolean).join(' · ')}
              </small>
              <div className="heritage-picker-actions">
                {placeKeys.map((key) => {
                  const selected = value[key].some((item) => item.id === place.id);
                  return (
                    <label className="api-inline-check" key={key}>
                      <input
                        type="checkbox"
                        aria-label={`${placeGroups[key]} – ${place.name}`}
                        checked={selected}
                        disabled={!selected && value[key].length >= heritageLocationLimit}
                        onChange={() =>
                          onChange({
                            ...value,
                            [key]: selected
                              ? value[key].filter((item) => item.id !== place.id)
                              : [...value[key], place],
                          })
                        }
                      />
                      {placeGroups[key]}
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
          <PickerPagination page={page} hasNext={!locations.data.last} setPage={setPage} />
        </>
      )}
    </fieldset>
  );
}
