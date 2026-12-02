import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  GitFork,
  LayoutGrid,
  List,
  MapPin,
  Plus,
  Search,
} from 'lucide-react';
import { Badge, EmptyState, PageHeading } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { useListMotion } from '@/shared/lib/list-motion';
import { Shared, sharedName } from '@/shared/lib/shared-transition';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { clanShortName } from '@/features/backend-workspace/ClanChooser';
import { lifeYears } from '@/features/backend-genealogy/lineage';
import { familyHint } from './family-hint';
import { useMemberTotal, type MemberSearchFilters } from '@/features/backend-genealogy/queries';
import { useMemberSearch, useTreeFacts, MEMBERS_PAGE_SIZE } from './queries';
import { PersonPortrait } from './PersonPortrait';
import { useMemberIntent } from './member-query';
import { intentProps } from '@/shared/lib/intent';
import { MAX_SEARCH_WORDS, searchWords } from '@/shared/lib/plain-text';
import { PlanLimit } from '@/features/backend-subscription/PlanLimit';
import { TreeMissing } from './TreeMissing';
import { genderLabels, lifeTone, lifeStatusText } from './labels';
import '@/features/members/members.css';
import './api-members.css';

type Gender = NonNullable<MemberSearchFilters['gender']>;
type Life = NonNullable<MemberSearchFilters['lifeStatus']>;
const compactDirectory = '(max-width: 760px)';

function subscribeToDirectoryWidth(listener: () => void) {
  const media = window.matchMedia(compactDirectory);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

const isCompactDirectory = () => window.matchMedia(compactDirectory).matches;

export function ApiMembersPage() {
  const { tree, userId, clanId } = useActiveClan();
  if (!tree) return <TreeMissing title="Danh sách thành viên" />;
  return <MembersDirectory key={`${userId}:${clanId}:${tree.id}`} treeId={tree.id} />;
}

function MembersDirectory({ treeId }: { treeId: number }) {
  const { clan, trees, tree: activeTree, setTreeId, isOwner, userId } = useActiveClan();
  // A profile deleted from its page lands here with a one-line confirmation.
  const location = useLocation();
  const notice = (location.state as { notice?: string } | null)?.notice;
  const profileState = { memberListSearch: location.search };
  const warm = useMemberIntent();
  const owner = isOwner === true;
  const [params, setParams] = useSearchParams();
  // At most 8 words reach the server (it refuses more), without direction marks.
  const q = searchWords(params.get('q') ?? '').text;
  const gender = (params.get('gender') ?? 'all') as Gender | 'all';
  const status = (params.get('status') ?? 'all') as Life | 'all';
  const generation = params.get('gen') ?? 'all';
  const archived = owner && params.get('archived') === '1';
  const page = Math.max(0, (Number(params.get('page')) || 1) - 1);
  const compact = useSyncExternalStore(subscribeToDirectoryWidth, isCompactDirectory);
  const requestedView = params.get('view');
  const view =
    requestedView === 'grid' || requestedView === 'list'
      ? requestedView
      : compact
        ? 'grid'
        : 'list';
  const viewGlide = useGlide<HTMLDivElement>(view);
  const [text, setText] = useState(q);
  const typed = searchWords(text);

  const update = (patch: Record<string, string | null>, keepPage = false) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const [key, value] of Object.entries(patch))
          if (value === null || value === '' || value === 'all') next.delete(key);
          else next.set(key, value);
        if (!keepPage) next.delete('page');
        return next;
      },
      { replace: true },
    );
  // Follow the address (back, reset) without cutting what is being typed down to 8 words.
  useEffect(() => {
    if (searchWords(text).text !== q) setText(q);
  }, [q]);
  useEffect(() => {
    if (typed.text === q) return;
    const timer = window.setTimeout(() => update({ q: typed.text || null }), 350);
    return () => window.clearTimeout(timer);
  }, [text]);

  const tree = useTreeFacts(treeId);
  const generations = tree.facts?.generations;
  const founder = generations?.founder ?? null;
  const generationNumber = Number(generation);
  const generationFilter =
    generation !== 'all' && founder && generationNumber >= 1 && generationNumber <= 41
      ? { rootMemberId: founder.id, steps: generationNumber - 1 }
      : undefined;
  const waitingForTree = generation !== 'all' && !tree.facts && !tree.isError;
  const filters = useMemo<MemberSearchFilters>(
    () => ({
      q: q || undefined,
      gender: gender === 'all' ? undefined : gender,
      lifeStatus: status === 'all' ? undefined : status,
      includeArchived: archived || undefined,
      generationOf: generationFilter,
    }),
    [q, gender, status, archived, generationFilter?.rootMemberId, generationFilter?.steps],
  );
  const search = useMemberSearch(waitingForTree ? undefined : treeId, filters, page);
  const total = useMemberTotal(treeId);
  const alive = useMemberTotal(treeId, { lifeStatus: 'ALIVE' });
  const deceased = useMemberTotal(treeId, { lifeStatus: 'DECEASED' });
  // V6-1: the chip filters UNKNOWN only, so it counts UNKNOWN only (not "Mất tích" as well).
  const unknown = useMemberTotal(treeId, { lifeStatus: 'UNKNOWN' });
  const activeFilters = [
    q,
    gender !== 'all',
    status !== 'all',
    generation !== 'all',
    archived,
  ].filter(Boolean).length;
  const reset = () => {
    setText('');
    update({ q: null, gender: null, status: null, gen: null, archived: null });
  };
  const result = search.data;
  const shownTotal = result ? (result.totalElements ?? result.scopedTotalElements) : undefined;
  const pageCount = result?.totalPages ?? (result ? page + (result.last === false ? 2 : 1) : 1);
  const generationOptions = Array.from(
    { length: Math.min(generations?.count ?? 0, 41) },
    (_, index) => index + 1,
  );
  const clanName = clanShortName(clan.name);
  const stat = (value: number | undefined, pending: boolean) =>
    pending ? <span className="members-stat-pending" aria-label="Đang tải" /> : (value ?? '—');

  const rows = (result?.content ?? []).map((row) => {
    const node = tree.facts?.byId.get(row.id);
    const distance = result?.generationDistances[String(row.id)];
    const number = distance?.length ? Math.min(...distance) + 1 : generations?.of.get(row.id);
    return {
      row,
      generation: number,
      years: node
        ? lifeYears(node)
        : row.birthYear
          ? `Sinh năm ${row.birthYear}`
          : 'Chưa rõ năm sinh',
      family: tree.facts ? familyHint(tree.facts.graph, row.id, founder?.id) : null,
    };
  });
  const listMotion = useListMotion<HTMLDivElement>({
    scopeKey: `${userId}:${clan.id}:${treeId}`,
    revision: rows.map(({ row }) => row.id).join(','),
    layoutKey: view,
    enabled: Boolean(result) && !search.isError,
    pending: search.isFetching || search.isPlaceholderData,
  });
  const updating = Boolean(result) && search.isFetching && !search.isError;

  return (
    <div className="members-page api-members-page">
      {notice && (
        <p className="native-alert native-alert-success" role="status">
          {notice}
        </p>
      )}
      <PageHeading
        title="Danh sách thành viên"
        description={
          trees.length > 1 && activeTree
            ? `Cây “${activeTree.name}” · ${clanName}`
            : `Gia phả dòng họ ${clanName}`
        }
        actions={
          <>
            {trees.length > 1 && (
              <label className="api-members-tree-switch">
                <GitFork size={16} aria-hidden="true" />
                <span className="sr-only">Chọn cây gia phả</span>
                <select
                  className="select"
                  value={treeId}
                  onChange={(event) => setTreeId(Number(event.target.value))}
                >
                  {trees.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {owner && (
              <>
                <PlanLimit kind="members" />
                <Link className="button button-primary" to="/members/new">
                  <Plus size={18} />
                  Thêm thành viên
                </Link>
              </>
            )}
          </>
        }
      />
      <section className="api-kpi-strip" aria-label="Thống kê thành viên">
        <button
          type="button"
          className={`api-kpi-chip${status === 'all' ? ' is-active' : ''}`}
          aria-pressed={status === 'all'}
          onClick={() => update({ status: null })}
        >
          <span>Tổng</span>
          <strong>{stat(total.data, total.isPending)}</strong>
          {generations?.count ? <small>{generations.count} đời</small> : null}
        </button>
        <button
          type="button"
          className={`api-kpi-chip${status === 'ALIVE' ? ' is-active' : ''}`}
          aria-pressed={status === 'ALIVE'}
          onClick={() => update({ status: status === 'ALIVE' ? null : 'ALIVE' })}
        >
          <span>Đang sống</span>
          <strong>{stat(alive.data, alive.isPending)}</strong>
        </button>
        <button
          type="button"
          className={`api-kpi-chip${status === 'DECEASED' ? ' is-active' : ''}`}
          aria-pressed={status === 'DECEASED'}
          onClick={() => update({ status: status === 'DECEASED' ? null : 'DECEASED' })}
        >
          <span>Đã mất</span>
          <strong>{stat(deceased.data, deceased.isPending)}</strong>
        </button>
        <button
          type="button"
          className={`api-kpi-chip${status === 'UNKNOWN' ? ' is-active' : ''}`}
          aria-pressed={status === 'UNKNOWN'}
          onClick={() => update({ status: status === 'UNKNOWN' ? null : 'UNKNOWN' })}
        >
          <span>Chưa rõ</span>
          <strong>{stat(unknown.data, unknown.isPending)}</strong>
        </button>
        <div ref={viewGlide.ref} className="members-view-toggle" aria-label="Kiểu hiển thị">
          <button
            type="button"
            aria-label="Hiển thị dạng danh sách"
            aria-pressed={view === 'list'}
            onClick={() => update({ view: compact ? 'list' : null }, true)}
          >
            <List size={18} />
          </button>
          <button
            type="button"
            aria-label="Hiển thị dạng lưới"
            aria-pressed={view === 'grid'}
            onClick={() => update({ view: 'grid' }, true)}
          >
            <LayoutGrid size={17} />
          </button>
          {viewGlide.pill}
        </div>
      </section>
      <section className="api-members-toolbar" aria-label="Tìm kiếm và bộ lọc">
        <label className="members-search">
          <Search size={17} aria-hidden="true" />
          <input
            className="input"
            type="search"
            enterKeyHint="search"
            aria-label="Tìm thành viên"
            aria-describedby="member-results-hint"
            placeholder="Tìm theo tên…"
            value={text}
            maxLength={255}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              if (typed.text !== q) update({ q: typed.text || null });
              if (compact) event.currentTarget.blur();
            }}
          />
        </label>
        <select
          className="select"
          aria-label="Lọc theo đời"
          value={generation}
          disabled={!generationOptions.length}
          onChange={(event) => update({ gen: event.target.value })}
        >
          <option value="all">Tất cả các đời</option>
          {generationOptions.map((value) => (
            <option value={value} key={value}>
              Đời thứ {value}
            </option>
          ))}
        </select>
        <select
          className="select"
          aria-label="Lọc tình trạng"
          value={status}
          onChange={(event) => update({ status: event.target.value })}
        >
          <option value="all">Tất cả tình trạng</option>
          <option value="ALIVE">Đang sống</option>
          <option value="DECEASED">Đã mất</option>
          <option value="MISSING">Mất tích</option>
          <option value="UNKNOWN">Chưa rõ</option>
        </select>
        <select
          className="select"
          aria-label="Lọc giới tính"
          value={gender}
          onChange={(event) => update({ gender: event.target.value })}
        >
          <option value="all">Tất cả giới tính</option>
          <option value="MALE">Nam</option>
          <option value="FEMALE">Nữ</option>
          <option value="OTHER">Khác</option>
          <option value="UNKNOWN">Chưa rõ</option>
        </select>
        {owner && (
          <label className="api-inline-check">
            <input
              type="checkbox"
              checked={archived}
              onChange={(event) => update({ archived: event.target.checked ? '1' : null })}
            />
            Gồm lưu trữ
          </label>
        )}
        <button
          type="button"
          className="button button-ghost"
          onClick={reset}
          disabled={!activeFilters && !text}
        >
          Đặt lại bộ lọc
        </button>
      </section>
      <div className="members-results-header api-members-meta">
        <p className="members-result-count" role="status" aria-live="polite">
          {search.isError ? (
            'Chưa tải được kết quả'
          ) : updating ? (
            <span className="members-refresh-note">Đang cập nhật kết quả…</span>
          ) : shownTotal === undefined ? (
            'Đang tìm…'
          ) : (
            <>
              Hiển thị <strong>{result?.content.length ?? 0}</strong> trong {shownTotal} thành viên
            </>
          )}
        </p>
        <span id="member-results-hint" className="members-filter-status">
          {search.isError
            ? 'Hãy kiểm tra thông báo bên dưới rồi thử lại.'
            : search.isPlaceholderData
              ? 'Đang giữ kết quả trước trong khi tải danh sách mới.'
              : typed.cut
                ? `Chỉ tìm theo ${MAX_SEARCH_WORDS} từ đầu: “${typed.text}”.`
                : generationFilter && founder
                  ? `Đời thứ ${generation} tính từ ${founder.fullName}, gồm con cháu trực hệ`
                  : activeFilters
                    ? `${activeFilters} điều kiện đang áp dụng`
                    : ''}
        </span>
      </div>
      <div ref={listMotion} className="api-member-results" data-member-results="">
        {search.isError ? (
          <WorkspaceProblem
            error={search.error}
            scope="danh sách thành viên"
            retry={() => void search.refetch()}
          />
        ) : !result ? (
          <WorkspaceSkeleton rows={6} label="Đang tải danh sách thành viên…" />
        ) : total.data === 0 && !activeFilters ? (
          <EmptyState
            title="Gia phả chưa có thành viên"
            description="Bổ sung hồ sơ đầu tiên để bắt đầu kết nối các thế hệ."
            action={
              owner ? (
                <Link className="button button-primary" to="/members/new">
                  <Plus size={17} />
                  Thêm thành viên
                </Link>
              ) : (
                <Link className="button button-secondary" to="/dashboard">
                  Về tổng quan dòng họ
                </Link>
              )
            }
          />
        ) : rows.length === 0 ? (
          <EmptyState
            title="Chưa tìm thấy thành viên"
            description="Thử một tên khác, tên gọi khác hoặc bỏ bớt bộ lọc."
            action={
              <button className="button button-secondary" onClick={reset}>
                Xóa bộ lọc
              </button>
            }
          />
        ) : view === 'list' ? (
          <section className="card members-table-card" aria-busy={search.isFetching}>
            <div className="table-wrap">
              <table className="members-table" aria-label="Danh sách thành viên gia phả">
                <thead>
                  <tr>
                    <th scope="col">Thành viên</th>
                    <th scope="col">Giới tính</th>
                    <th scope="col">Đời thứ</th>
                    <th scope="col">Năm sinh – mất</th>
                    <th scope="col">Quê quán</th>
                    <th scope="col">Tình trạng</th>
                    <th scope="col">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ row, generation: number, years, family }) => (
                    <tr
                      key={row.id}
                      data-list-key={row.id}
                      className={row.archived ? 'is-archived' : undefined}
                    >
                      <td>
                        <Link
                          className="members-table-person"
                          to={`/members/${row.id}`}
                          state={profileState}
                          {...intentProps(() => warm(row.id))}
                        >
                          <Shared name={sharedName.portrait(row.id)}>
                            <PersonPortrait name={row.fullName} url={row.avatarUrl} />
                          </Shared>
                          <span>
                            <strong>
                              <Shared name={sharedName.person(row.id)}>
                                <span className="vt-text">{row.fullName}</span>
                              </Shared>
                            </strong>
                            <small
                              className={row.matchedBy === 'ALIAS' ? 'api-match-note' : undefined}
                            >
                              {row.matchedBy === 'ALIAS'
                                ? 'Khớp theo tên gọi khác'
                                : row.archived
                                  ? 'Hồ sơ đã lưu trữ'
                                  : (family ?? years)}
                            </small>
                          </span>
                        </Link>
                      </td>
                      <td>{genderLabels[row.gender ?? 'UNKNOWN'] ?? 'Chưa rõ'}</td>
                      <td>{number ? `Đời thứ ${number}` : '—'}</td>
                      <td>{years}</td>
                      <td>{row.hometown || 'Chưa bổ sung'}</td>
                      <td>
                        <Badge tone={lifeTone(row.lifeStatus)}>
                          {lifeStatusText(row.lifeStatus)}
                        </Badge>
                      </td>
                      <td>
                        <Link
                          className="members-table-action"
                          to={`/members/${row.id}`}
                          state={profileState}
                          aria-label={`Xem hồ sơ ${row.fullName}`}
                          {...intentProps(() => warm(row.id))}
                        >
                          Xem hồ sơ
                          <ArrowUpRight size={15} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="members-table-footer">
              <span>{MEMBERS_PAGE_SIZE} hồ sơ mỗi trang · sắp theo thứ tự ghi nhận</span>
              <Pager
                page={page}
                count={pageCount}
                last={result.last ?? true}
                busy={search.isFetching}
                onChange={(next) => update({ page: String(next + 1) }, true)}
              />
            </div>
          </section>
        ) : (
          <>
            <div
              className="members-collection members-collection--grid"
              aria-busy={search.isFetching}
            >
              {rows.map(({ row, generation: number, years }) => (
                <Link
                  to={`/members/${row.id}`}
                  state={profileState}
                  className="member-card card"
                  key={row.id}
                  data-list-key={row.id}
                  {...intentProps(() => warm(row.id))}
                >
                  <div className="member-card-top">
                    <Shared name={sharedName.portrait(row.id)}>
                      <PersonPortrait name={row.fullName} url={row.avatarUrl} size="lg" />
                    </Shared>
                    <Badge tone={lifeTone(row.lifeStatus)}>{lifeStatusText(row.lifeStatus)}</Badge>
                  </div>
                  <div className="member-card-main">
                    <span className="eyebrow">
                      {number
                        ? `ĐỜI THỨ ${number}`
                        : row.archived
                          ? 'ĐÃ LƯU TRỮ'
                          : 'CHƯA XÁC ĐỊNH ĐỜI'}
                    </span>
                    <h2>
                      <Shared name={sharedName.person(row.id)}>
                        <span className="vt-text">{row.fullName}</span>
                      </Shared>
                    </h2>
                    <p>
                      {years} <span>·</span> {genderLabels[row.gender ?? 'UNKNOWN'] ?? 'Chưa rõ'}
                    </p>
                  </div>
                  <div className="member-card-footer">
                    <span>
                      <MapPin size={15} />
                      {row.hometown || 'Chưa bổ sung quê quán'}
                    </span>
                    <ArrowUpRight size={19} aria-hidden="true" />
                  </div>
                </Link>
              ))}
            </div>
            <div className="members-table-footer card">
              <span>{MEMBERS_PAGE_SIZE} hồ sơ mỗi trang</span>
              <Pager
                page={page}
                count={pageCount}
                last={result.last ?? true}
                busy={search.isFetching}
                onChange={(next) => update({ page: String(next + 1) }, true)}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Pager({
  page,
  count,
  last,
  busy,
  onChange,
}: {
  page: number;
  count: number;
  last: boolean;
  busy: boolean;
  onChange: (page: number) => void;
}) {
  if (page === 0 && last) return null;
  return (
    <nav className="api-pager" aria-label="Phân trang thành viên">
      <button
        type="button"
        className="icon-button"
        aria-label="Trang trước"
        disabled={page === 0 || busy}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <span aria-live="polite">
        Trang {page + 1}/{Math.max(count, page + 1)}
      </span>
      <button
        type="button"
        className="icon-button"
        aria-label="Trang sau"
        disabled={last || busy}
        onClick={() => onChange(page + 1)}
      >
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </nav>
  );
}
