import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileClock,
  GitFork,
  Search,
  UserRound,
} from 'lucide-react';
import { EmptyState } from '@/shared/ui';
import {
  AdminDialog,
  csvValue,
  downloadAdministrationText,
} from '@/features/administration/components';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { genealogyApi } from '@/features/backend-genealogy/queries';
import { historyActionLabel, historyLabel } from '@/features/backend-genealogy/model';
import { vietnamWallClock } from '@/features/backend-events/model';
import { useTreeFacts } from '@/features/backend-members/queries';
import { foldVietnamese } from '@/features/backend-members/MemberPicker';
import { ApiAdminHeader, OwnerOnly } from './AdminFrame';
import { useAccountNames } from './queries';
import { AccountPortrait } from './AccountPortrait';
import { fieldLabel, memberValue } from './proposal-view';

type Entry = {
  id: number;
  actorId?: number | null;
  actionType: string;
  entityType: string;
  entityId?: number | null;
  oldValue?: string | null;
  newValue?: string | null;
  createdAt: string;
};
const PAGE = 20;
const entityTexts: Record<string, string> = {
  MEMBER: 'Hồ sơ',
  FAMILY_MEMBER: 'Hồ sơ',
  RELATIONSHIP: 'Quan hệ',
  FAMILY_RELATIONSHIP: 'Quan hệ',
  TREE: 'Cây gia phả',
  FAMILY_TREE: 'Cây gia phả',
  EVIDENCE: 'Nguồn tư liệu',
  SOURCE: 'Nguồn tư liệu',
  PROPOSAL: 'Đề xuất',
  NAME: 'Tên gọi',
  ACCOUNT_LINK: 'Liên kết tài khoản',
  PRIVACY_REQUEST: 'Yêu cầu riêng tư',
  DUPLICATE_REVIEW: 'Hồ sơ nghi trùng',
};
const personFields: Record<string, string> = {
  fromMemberId: 'Người thứ nhất',
  toMemberId: 'Người thứ hai',
  sourceMemberId: 'Hồ sơ giữ lại',
  duplicateMemberId: 'Hồ sơ nghi trùng',
};

/**
 * The log keeps metadata, not copies of profiles: only fields with a readable name are shown
 * (bookkeeping such as revision counters stays hidden).
 */
function readable(
  value: string | null | undefined,
  nameOf: (id: number) => string,
): { label: string; text: string }[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
      return Object.entries(parsed as Record<string, unknown>)
        .flatMap(([key, item]) => {
          if (personFields[key]) return [{ label: personFields[key], text: nameOf(Number(item)) }];
          const label = fieldLabel(key);
          return label ? [{ label, text: memberValue(key, item) }] : [];
        })
        .slice(0, 16);
    return [];
  } catch {
    return [{ label: 'Nội dung', text: value.length > 400 ? `${value.slice(0, 400)}…` : value }];
  }
}

export function ApiActivityPage() {
  const { tree } = useActiveClan();
  return (
    <OwnerOnly>
      {tree ? (
        <Activity key={tree.id} treeId={tree.id} />
      ) : (
        <div className="administration-page">
          <ApiAdminHeader
            title="Lịch sử hoạt động"
            description="Nhật ký thay đổi của cây gia phả."
          />
          <EmptyState
            title="Dòng họ chưa có cây gia phả"
            description="Nhật ký sẽ bắt đầu khi cây gia phả được tạo."
          />
        </div>
      )}
    </OwnerOnly>
  );
}

function Activity({ treeId }: { treeId: number }) {
  const { userId, clanId, clan, tree, trees, setTreeId } = useActiveClan();
  const names = useAccountNames(clanId, treeId);
  const facts = useTreeFacts(treeId);
  // Proposal titles name what a review was about (same list the approvals page reads).
  const proposals = useQuery({
    queryKey: ['api', userId, 'proposals-all', treeId],
    queryFn: ({ signal }) => genealogyApi.proposals(treeId, 0, signal),
    retry: false,
    staleTime: 30_000,
  });
  const history = useInfiniteQuery({
    queryKey: ['api', userId, 'history-all', treeId],
    queryFn: ({ pageParam, signal }) => genealogyApi.history(treeId, pageParam, 100, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    retry: false,
  });
  const entries: Entry[] = useMemo(
    () => history.data?.pages.flatMap((page) => page.content) ?? [],
    [history.data],
  );
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('all');
  const [actor, setActor] = useState('all');
  const [entity, setEntity] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [detail, setDetail] = useState<Entry | null>(null);
  const nameOf = (id: number) => facts.facts?.byId.get(id)?.fullName ?? 'Hồ sơ đã ẩn hoặc đã xóa';
  const subject = (entry: Entry) => {
    if ((entry.entityType === 'MEMBER' || entry.entityType === 'FAMILY_MEMBER') && entry.entityId)
      return nameOf(entry.entityId);
    if (
      (entry.entityType === 'RELATIONSHIP' || entry.entityType === 'FAMILY_RELATIONSHIP') &&
      entry.entityId
    ) {
      const edge = facts.facts?.graph.edges.find((item) => item.id === entry.entityId);
      if (!edge) return 'Quan hệ đã gỡ hoặc đang ẩn';
      const from = nameOf(edge.fromMemberId);
      const to = nameOf(edge.toMemberId);
      if (edge.type === 'PARENT_CHILD')
        return `${from} là ${facts.facts?.byId.get(edge.fromMemberId)?.gender === 'FEMALE' ? 'mẹ' : 'cha'} của ${to}`;
      if (edge.type === 'SPOUSE') return `${from} và ${to} (vợ chồng)`;
      return `${from} và ${to}`;
    }
    if (entry.entityType === 'PROPOSAL') {
      const proposal = proposals.data?.content.find((item) => item.id === entry.entityId);
      return proposal ? `Đề xuất: ${proposal.title}` : 'Đề xuất chỉnh sửa';
    }
    if (entry.entityType === 'TREE' || entry.entityType === 'FAMILY_TREE') return 'Cây gia phả';
    return entityTexts[entry.entityType] ?? 'Dữ liệu gia phả';
  };
  const subjectCell = (entry: Entry) => {
    const text = subject(entry);
    if (
      (entry.entityType === 'MEMBER' || entry.entityType === 'FAMILY_MEMBER') &&
      entry.entityId &&
      facts.facts?.byId.has(entry.entityId)
    )
      return <Link to={`/members/${entry.entityId}`}>{text}</Link>;
    if (entry.entityType === 'PROPOSAL' && entry.entityId)
      return <Link to={`/administration/approvals?proposal=${entry.entityId}`}>{text}</Link>;
    return text;
  };
  const words = foldVietnamese(search).split(/\s+/).filter(Boolean);
  const filtered = entries.filter((entry) => {
    const day = entry.createdAt.slice(0, 10);
    if (action !== 'all' && entry.actionType !== action) return false;
    if (actor !== 'all' && String(entry.actorId) !== actor) return false;
    if (entity !== 'all' && (entityTexts[entry.entityType] ?? entry.entityType) !== entity)
      return false;
    if (from && day < from) return false;
    if (to && day > to) return false;
    if (!words.length) return true;
    const text = foldVietnamese(
      `${historyLabel(entry.actionType, entry.entityType)} ${subject(entry)} ${names.nameOf(entry.actorId ?? 0).name}`,
    );
    return words.every((word) => text.includes(word));
  });
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * PAGE, current * PAGE + PAGE);
  const today = vietnamWallClock(new Date()).slice(0, 10);
  const actions = [...new Set(entries.map((entry) => entry.actionType))];
  const actors = [
    ...new Set(entries.map((entry) => entry.actorId).filter((id): id is number => Boolean(id))),
  ];
  const entities = [
    ...new Set(entries.map((entry) => entityTexts[entry.entityType] ?? entry.entityType)),
  ];
  const total = history.data?.pages[0]?.totalElements ?? 0;
  const exportCsv = () => {
    const rows = [
      ['Thời gian', 'Người thực hiện', 'Hoạt động', 'Đối tượng'].map(csvValue).join(','),
      ...filtered.map((entry) =>
        [
          formatServerDateTime(entry.createdAt) ?? entry.createdAt,
          names.nameOf(entry.actorId ?? 0).name,
          historyLabel(entry.actionType, entry.entityType),
          subject(entry),
        ]
          .map(csvValue)
          .join(','),
      ),
    ];
    downloadAdministrationText(
      `nhat-ky-${today}.csv`,
      `\uFEFF${rows.join('\r\n')}`,
      'text/csv;charset=utf-8',
    );
  };
  const reset = () => {
    setSearch('');
    setAction('all');
    setActor('all');
    setEntity('all');
    setFrom('');
    setTo('');
    setPage(0);
  };
  return (
    <div className="administration-page">
      <ApiAdminHeader
        title="Lịch sử hoạt động"
        description={`Nhật ký thay đổi của ${tree ? `cây “${tree.name}” (${clan.name})` : clan.name}, được ghi lại tự động cho từng thao tác.`}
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
            <Link className="button button-secondary" to="/administration">
              <ArrowLeft size={16} aria-hidden="true" />
              Quay lại quản trị
            </Link>
            <button
              className="button button-primary"
              type="button"
              disabled={!filtered.length}
              onClick={exportCsv}
            >
              <Download size={17} />
              Xuất nhật ký (CSV)
            </button>
          </>
        }
      />
      <section className="admin-stat-grid" aria-label="Thống kê hoạt động">
        <article className="card admin-stat">
          <span>
            Tổng thay đổi
            <FileClock size={20} />
          </span>
          <strong>{history.isPending ? '—' : total}</strong>
          <small>Từ khi tạo cây</small>
        </article>
        <article className="card admin-stat">
          <span>
            Hôm nay
            <FileClock size={20} />
          </span>
          <strong>{entries.filter((entry) => entry.createdAt.startsWith(today)).length}</strong>
          <small>Thay đổi trong ngày</small>
        </article>
        <article className="card admin-stat">
          <span>
            Về hồ sơ
            <UserRound size={20} />
          </span>
          <strong>
            {entries.filter((entry) => entityTexts[entry.entityType] === 'Hồ sơ').length}
          </strong>
          <small>
            {entries.length < total
              ? `Trong ${entries.length} thay đổi gần nhất`
              : 'Thêm, sửa, lưu trữ hồ sơ'}
          </small>
        </article>
        <article className="card admin-stat">
          <span>
            Về quan hệ
            <GitFork size={20} />
          </span>
          <strong>
            {entries.filter((entry) => entityTexts[entry.entityType] === 'Quan hệ').length}
          </strong>
          <small>
            {entries.length < total
              ? `Trong ${entries.length} thay đổi gần nhất`
              : 'Cha mẹ, hôn phối'}
          </small>
        </article>
      </section>
      <section className="card admin-activity-filters">
        <div className="admin-filter-bar">
          <label className="admin-search">
            <Search size={18} />
            <input
              className="input"
              aria-label="Tìm hoạt động"
              placeholder="Tìm theo tên hồ sơ, người thực hiện…"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(0);
              }}
            />
          </label>
          <select
            className="select"
            aria-label="Loại hoạt động"
            value={action}
            onChange={(event) => {
              setAction(event.target.value);
              setPage(0);
            }}
          >
            <option value="all">Hoạt động: Tất cả</option>
            {actions.map((value) => (
              <option key={value} value={value}>
                {historyActionLabel(value)}
              </option>
            ))}
          </select>
          <select
            className="select"
            aria-label="Người thực hiện"
            value={actor}
            onChange={(event) => {
              setActor(event.target.value);
              setPage(0);
            }}
          >
            <option value="all">Người thực hiện: Tất cả</option>
            {actors.map((id) => (
              <option key={id} value={id}>
                {names.nameOf(id).name}
              </option>
            ))}
          </select>
          <select
            className="select"
            aria-label="Đối tượng"
            value={entity}
            onChange={(event) => {
              setEntity(event.target.value);
              setPage(0);
            }}
          >
            <option value="all">Đối tượng: Tất cả</option>
            {entities.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
        <div className="admin-date-filters">
          <label className="field">
            Từ ngày
            <input
              className="input"
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => {
                setFrom(event.target.value);
                setPage(0);
              }}
            />
          </label>
          <label className="field">
            Đến ngày
            <input
              className="input"
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => {
                setTo(event.target.value);
                setPage(0);
              }}
            />
          </label>
          <button className="button button-ghost" type="button" onClick={reset}>
            Đặt lại bộ lọc
          </button>
        </div>
      </section>
      <section className="card admin-activity-table">
        {history.isPending ? (
          <WorkspaceSkeleton rows={4} label="Đang tải nhật ký…" />
        ) : history.isError ? (
          <WorkspaceProblem
            error={history.error}
            scope="nhật ký hoạt động"
            retry={() => void history.refetch()}
          />
        ) : visible.length ? (
          <div className="table-wrap" tabIndex={0} aria-label="Bảng nhật ký hoạt động">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Người thực hiện</th>
                  <th>Hoạt động</th>
                  <th>Đối tượng</th>
                  <th>Chi tiết</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((entry) => {
                  const person = names.nameOf(entry.actorId ?? 0);
                  return (
                    <tr key={entry.id}>
                      <td>{formatServerDateTime(entry.createdAt)}</td>
                      <td>
                        <div className="admin-person">
                          <AccountPortrait person={person} size="sm" />
                          <span>
                            <strong>{entry.actorId ? person.name : 'Hệ thống'}</strong>
                          </span>
                        </div>
                      </td>
                      <td>{historyLabel(entry.actionType, entry.entityType)}</td>
                      <td>{subjectCell(entry)}</td>
                      <td>
                        <button
                          className="admin-table-detail"
                          type="button"
                          onClick={() => setDetail(entry)}
                        >
                          <Eye size={15} aria-hidden="true" /> Xem
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title={entries.length ? 'Không có hoạt động phù hợp' : 'Chưa có hoạt động nào'}
            action={
              entries.length ? (
                <button className="button button-secondary" type="button" onClick={reset}>
                  Đặt lại bộ lọc
                </button>
              ) : undefined
            }
          />
        )}
        <footer className="admin-table-footer">
          <span>
            {filtered.length} hoạt động phù hợp
            {history.hasNextPage ? ` · đã tải ${entries.length}/${total}` : ''}
          </span>
          <div className="inline-actions">
            {history.hasNextPage && (
              <button
                className="button button-ghost"
                type="button"
                disabled={history.isFetchingNextPage}
                onClick={() => void history.fetchNextPage()}
              >
                {history.isFetchingNextPage ? 'Đang tải…' : 'Tải thêm nhật ký cũ'}
              </button>
            )}
            <button
              className="button button-secondary"
              type="button"
              aria-label="Trang hoạt động trước"
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span>
              {current + 1}/{pages}
            </span>
            <button
              className="button button-secondary"
              type="button"
              aria-label="Trang hoạt động sau"
              disabled={current >= pages - 1}
              onClick={() => setPage(current + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </footer>
      </section>
      {detail && (
        <AdminDialog title="Chi tiết hoạt động" onClose={() => setDetail(null)}>
          <div className="admin-detail-meta">
            <span>{formatServerDateTime(detail.createdAt)}</span>
            <strong>{historyLabel(detail.actionType, detail.entityType)}</strong>
          </div>
          <section className="admin-detail-section">
            <h3>Người thực hiện</h3>
            <div className="admin-person">
              <AccountPortrait person={names.nameOf(detail.actorId ?? 0)} />
              <span>
                <strong>{detail.actorId ? names.nameOf(detail.actorId).name : 'Hệ thống'}</strong>
              </span>
            </div>
          </section>
          <section className="admin-detail-section">
            <h3>Đối tượng</h3>
            <p>{subjectCell(detail)}</p>
          </section>
          <DetailValues
            before={readable(detail.oldValue, nameOf)}
            after={readable(detail.newValue, nameOf)}
          />
          <div className="admin-footer-actions">
            <button className="button button-primary" type="button" onClick={() => setDetail(null)}>
              Đóng
            </button>
          </div>
        </AdminDialog>
      )}
    </div>
  );
}

function DetailValues({
  before,
  after,
}: {
  before: { label: string; text: string }[];
  after: { label: string; text: string }[];
}) {
  if (!before.length && !after.length)
    return (
      <section className="admin-detail-section">
        <h3>Nội dung thay đổi</h3>
        <p className="muted">
          Nhật ký chỉ ghi lại thao tác, không lưu bản sao thông tin cá nhân. Mở hồ sơ hoặc đề xuất
          liên quan để xem nội dung hiện tại.
        </p>
      </section>
    );
  const column = (title: string, lines: { label: string; text: string }[]) => (
    <div>
      <h4>{title}</h4>
      {lines.length ? (
        lines.map((line, index) => (
          <p key={index}>
            <span>{line.label}</span> {line.text}
          </p>
        ))
      ) : (
        <p className="muted">Không có</p>
      )}
    </div>
  );
  return (
    <section className="admin-detail-section">
      <h3>Nội dung thay đổi</h3>
      <div className="api-audit-columns">
        {column('Trước', before)}
        {column('Sau', after)}
      </div>
    </section>
  );
}
