import { InactivitySuccessionPanel } from './InactivitySuccessionPanel';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  GitBranch,
  KeyRound,
  Plus,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { Badge, EmptyState, SavedMark } from '@/shared/ui';
import { ApiError } from '@/shared/api/client';
import { useGlide } from '@/shared/lib/glide';
import { nextTabIndex } from '@/shared/lib/tab-navigation';
import { AdminDialog } from '@/features/administration/components';
import { apiKeys, useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import {
  formatSuccessionAuditTime,
  formatSuccessionWindowStatus,
  isMutableSuccessionStatus,
  noticeReferenceTexts,
  statusTexts,
  statusTones,
  successionTriggers,
  triggerTexts,
  type DesignationChoice,
  type SuccessionNotice,
  type SuccessionPlan,
  type SuccessionRequest,
  type SuccessionTrigger,
} from './model';
import { successionRepository } from './repository';
import {
  councilPositionText,
  successionKeys,
  useClanBranches,
  useCurrentCouncil,
  useSuccessionAccountDirectory,
  useSuccessionDesignation,
  useSuccessionNotices,
  useSuccessionRequestDetail,
  useSuccessionRequests,
  type ClanBranchOption,
  type KnownClanAccount,
} from './queries';
import { SuccessionAccountField } from './SuccessionAccountField';
import { SuccessionRequestDetailPanel } from './SuccessionRequestDetailPanel';
import { SuccessionCasePage } from './SuccessionCasePage';
import './api-succession.css';
import { formatCommitteeDay } from '@/features/backend-admin/committee-text';

const successionTabs = [
  { key: 'requests', label: 'Hồ sơ chuyển giao' },
  { key: 'designation', label: 'Chỉ định kế nhiệm' },
  { key: 'branches', label: 'Chức danh các chi' },
  { key: 'notices', label: 'Thông báo kế nhiệm' },
] as const;
type TabKey = (typeof successionTabs)[number]['key'];

function parsePositiveParam(value: string | null): number | null {
  if (!value) return null;
  const num = Number(value);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

export function ApiSuccessionPage() {
  const { clanId, isOwner } = useActiveClan();
  const [params] = useSearchParams();
  const planId = parsePositiveParam(params.get('openPlanId'));
  const branchId = parsePositiveParam(params.get('branchId'));
  const requestId = parsePositiveParam(params.get('requestId'));
  if (planId && !requestId)
    return (
      <OpenNotifiedPlan
        key={`${clanId}:${planId}:${branchId}`}
        planId={planId}
        branchId={branchId}
      />
    );
  if (requestId && isOwner !== true)
    return <SuccessionCasePage key={`${clanId}:${requestId}`} requestId={requestId} />;
  if (isOwner !== true) {
    return (
      <>
        {' '}
        <EmptyState
          title="Trang dành cho chủ dòng họ"
          description="Bạn cần là chủ dòng họ đang chọn để truy cập trang này."
        />
        <Link className="button button-secondary" to="/dashboard">
          Về bảng điều khiển
        </Link>
      </>
    );
  }
  return <ApiSuccessionPageContent />;
}

function OpenNotifiedPlan({ planId, branchId }: { planId: number; branchId: number | null }) {
  const { clan, clanId, userId, isOwner } = useActiveClan();
  const navigate = useNavigate();
  const [, setParams] = useSearchParams();
  const planQuery = useSuccessionDesignation(clanId, branchId, true);
  const directory = useSuccessionAccountDirectory(clanId, false, []);
  const plan = planQuery.data;
  const accepted =
    plan &&
    !plan.revoked &&
    plan.id === planId &&
    (plan.branchId ?? null) === branchId &&
    (plan.primaryUserId === directory.me
      ? plan.primaryAccepted
      : plan.backupUserId === directory.me && plan.backupAccepted);
  return (
    <div className="api-succession-page">
      <header className="api-succession-header">
        <div>
          <h1>Mở hồ sơ chuyển giao</h1>
          <p>{clan.name}</p>
        </div>
        <Link className="button button-secondary" to="/notifications">
          Về Thông báo
        </Link>
      </header>
      {!planQuery.isFetchedAfterMount && !planQuery.isError ? (
        <WorkspaceSkeleton rows={2} label="Đang kiểm tra chỉ định…" />
      ) : planQuery.isError ? (
        <WorkspaceProblem
          error={planQuery.error}
          scope="chỉ định kế nhiệm"
          retry={() => void planQuery.refetch()}
        />
      ) : accepted ? (
        <OpenSuccessionRequestDialog
          clanId={clanId}
          userId={userId}
          me={directory.me}
          isOwner={isOwner === true}
          branches={[]}
          initialBranchId={branchId}
          initialPlan={plan}
          notifiedCandidateId={directory.me}
          options={directory.options}
          labelOf={directory.labelOf}
          onClose={() => void navigate('/notifications', { replace: true })}
          onCreated={(created) =>
            setParams({ clanId: String(clanId), requestId: String(created.id) }, { replace: true })
          }
        />
      ) : (
        <EmptyState
          title="Chỉ định không còn khả dụng"
          description="Hãy kiểm tra lại thông báo và phản hồi chỉ định hiện tại."
        />
      )}
    </div>
  );
}

function ApiSuccessionPageContent() {
  const { clan, clanId, trees, userId, isOwner, canManageEvents, refresh } = useActiveClan();
  const owner = isOwner === true;
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();

  const requestIdParam = parsePositiveParam(params.get('requestId'));
  const branchIdParam = parsePositiveParam(params.get('branchId'));
  const tabParam = params.get('tab');
  const tab: TabKey = successionTabs.some((item) => item.key === tabParam)
    ? (tabParam as TabKey)
    : requestIdParam
      ? 'requests'
      : 'requests';

  const tabGlide = useGlide<HTMLDivElement>(tab);
  const keyboardTarget = useRef<TabKey | null>(null);
  useEffect(() => {
    if (keyboardTarget.current !== tab) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById(`succession-tab-${tab}`)?.focus({ preventScroll: true });
      keyboardTarget.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [tab]);
  const [requestPage, setRequestPage] = useState(0);
  const [noticePage, setNoticePage] = useState(0);
  const [scopeFilter, setScopeFilter] = useState<string>('all');
  const [stateFilter, setStateFilter] = useState<'all' | 'open' | 'closed'>('all');
  const [openCreateModal, setOpenCreateModal] = useState<{
    open: boolean;
    initialBranchId: number | null;
    initialPlan?: SuccessionPlan | null;
  }>({ open: false, initialBranchId: null });
  const [appointBranch, setAppointBranch] = useState<ClanBranchOption | null>(null);
  const [pageFeedback, setPageFeedback] = useState('');

  useEffect(() => {
    if (!pageFeedback) return;
    const timer = window.setTimeout(() => setPageFeedback(''), 7000);
    return () => window.clearTimeout(timer);
  }, [pageFeedback]);

  const branchesQuery = useClanBranches(trees);
  const council = useCurrentCouncil(clanId);
  const directory = useSuccessionAccountDirectory(
    clanId,
    owner || canManageEvents === true,
    council.members,
  );
  const requestsQuery = useSuccessionRequests(clanId, requestPage, 20);
  const noticesQuery = useSuccessionNotices(clanId, noticePage, 20);

  const selectedScopeBranchId =
    branchIdParam && branchesQuery.byId.has(branchIdParam) ? branchIdParam : branchIdParam;
  const designationQuery = useSuccessionDesignation(clanId, selectedScopeBranchId);

  const requestRows = useMemo(() => {
    const items = requestsQuery.data?.content ?? [];
    return items.filter((row) => {
      if (scopeFilter === 'clan' && row.branchId !== null && row.branchId !== undefined) {
        return false;
      }
      if (scopeFilter.startsWith('branch:')) {
        const target = Number(scopeFilter.slice('branch:'.length));
        if (row.branchId !== target) return false;
      }
      if (stateFilter === 'open' && !isMutableSuccessionStatus(row.status)) return false;
      if (stateFilter === 'closed' && isMutableSuccessionStatus(row.status)) return false;
      return true;
    });
  }, [requestsQuery.data, scopeFilter, stateFilter]);

  const activeRequestId =
    requestIdParam ?? requestRows[0]?.id ?? requestsQuery.data?.content[0]?.id ?? null;
  const requestDetailQuery = useSuccessionRequestDetail(clanId, activeRequestId);

  const unreadNoticesCount = useMemo(
    () => (noticesQuery.data?.content ?? []).filter((item) => item.status !== 'READ').length,
    [noticesQuery.data],
  );

  const updateParams = (updater: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params);
    next.delete('clanId');
    updater(next);
    setParams(next, { replace: true });
  };

  const chooseTab = (nextTab: TabKey) => {
    updateParams((next) => {
      if (nextTab === 'requests') next.delete('tab');
      else next.set('tab', nextTab);
    });
  };

  const selectRequest = (id: number) => {
    updateParams((next) => {
      next.delete('tab');
      next.set('requestId', String(id));
    });
  };

  const selectDesignationScope = (nextBranchId: number | null) => {
    updateParams((next) => {
      next.set('tab', 'designation');
      if (nextBranchId === null) next.delete('branchId');
      else next.set('branchId', String(nextBranchId));
    });
  };

  const tabKeyDown = (event: React.KeyboardEvent, index: number) => {
    const next = nextTabIndex(event.key, index, successionTabs.length);
    if (next === null || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    const target = successionTabs[next]!;
    document.getElementById(`succession-tab-${target.key}`)?.focus({ preventScroll: true });
    if (target.key !== tab) {
      keyboardTarget.current = target.key;
      chooseTab(target.key);
    }
  };

  const handleOwnershipChanged = () => {
    void client.invalidateQueries({ queryKey: apiKeys.owner(userId, clanId) });
    void client.invalidateQueries({ queryKey: apiKeys.clan(userId, clanId) });
    void client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) });
    for (const tree of trees) {
      void client.invalidateQueries({ queryKey: successionKeys.branches(userId, tree.id) });
    }
    refresh();
  };

  const openCount = (requestsQuery.data?.content ?? []).filter((row) =>
    isMutableSuccessionStatus(row.status),
  ).length;

  return (
    <div className="api-succession-page">
      <header className="api-succession-header">
        <div>
          <div className="api-succession-eyebrow">
            <span>KẾ NHIỆM & DỰ PHÒNG</span>
            <i aria-hidden="true">•</i>
            <span>{clan.name}</span>
          </div>
          <h1>Kế nhiệm khi chủ dòng họ không hoạt động</h1>
          <p>
            Gửi người nhận đề nghị cùng hai thời hạn. Khi họ đồng ý, hệ thống theo dõi hoạt động và
            tự chuyển quyền nếu bạn vắng mặt qua cả hai thời hạn.
          </p>
        </div>
      </header>

      <InactivitySuccessionPanel clanId={clanId} owner options={directory.options} />
      <p className="muted">
        Muốn bàn giao ngay khi vẫn đang quản lý?{' '}
        <Link to="/settings/privacy#transfer-ownership">
          Bàn giao trực tiếp trong Cài đặt dòng họ
        </Link>
        . Phần khôi phục bên dưới dành cho trường hợp cần hội đồng xét duyệt và có thời hạn phản đối
        14 ngày.
      </p>
      {pageFeedback && (
        <div className="api-succession-banner is-success" role="status">
          <div className="api-succession-banner-body">
            <SavedMark size={18} />
            <span>{pageFeedback}</span>
          </div>
        </div>
      )}

      <h2>Khôi phục quyền quản lý qua hội đồng</h2>
      <div className="inline-actions">
        <button
          type="button"
          className="button button-secondary"
          onClick={() =>
            setOpenCreateModal({
              open: true,
              initialBranchId: tab === 'designation' ? selectedScopeBranchId : null,
              initialPlan: tab === 'designation' ? designationQuery.data : undefined,
            })
          }
        >
          <Plus size={17} aria-hidden="true" />
          Yêu cầu khôi phục quyền quản lý
        </button>
      </div>
      <section className="api-succession-policy-strip" aria-label="Tóm tắt quy tắc kế nhiệm">
        <article className="card api-succession-metric">
          <span>
            Hội đồng nhiệm kỳ đương nhiệm
            <Users size={18} aria-hidden="true" />
          </span>
          <strong>
            {council.isPending ? '…' : `${council.members.length} tài khoản đã liên kết`}
          </strong>
          <small>
            {council.currentTerm
              ? `${council.currentTerm.termName} (${formatCommitteeDay(council.currentTerm.termStartDate)} – ${formatCommitteeDay(council.currentTerm.termEndDate)})`
              : 'Chưa có nhiệm kỳ đương nhiệm'}
          </small>
        </article>
        <article className="card api-succession-metric">
          <span>
            Điều kiện mở thời hạn chờ
            <ShieldCheck size={18} aria-hidden="true" />
          </span>
          <strong>2 xác nhận độc lập</strong>
          <small>Ứng viên tiếp nhận + minh chứng đã kiểm tra + không tự xét duyệt</small>
        </article>
      </section>

      <div
        ref={tabGlide.ref}
        className="api-succession-tabs"
        role="tablist"
        aria-label="Khu vực kế nhiệm và chuyển giao dự phòng"
      >
        {successionTabs.map((item, index) => (
          <button
            key={item.key}
            id={`succession-tab-${item.key}`}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            aria-controls={`succession-panel-${item.key}`}
            tabIndex={tab === item.key ? 0 : -1}
            className={tab === item.key ? 'active' : ''}
            onClick={() => chooseTab(item.key)}
            onKeyDown={(event) => tabKeyDown(event, index)}
          >
            {item.label}
            {item.key === 'requests' && openCount > 0 && <span>{openCount}</span>}
            {item.key === 'branches' && branchesQuery.branches.length > 0 && (
              <span>{branchesQuery.branches.length}</span>
            )}
            {item.key === 'notices' && unreadNoticesCount > 0 && <span>{unreadNoticesCount}</span>}
          </button>
        ))}
        {tabGlide.pill}
      </div>

      <div
        id="succession-panel-requests"
        role="tabpanel"
        aria-labelledby="succession-tab-requests"
        hidden={tab !== 'requests'}
      >
        {tab === 'requests' && (
          <div>
            <div className="api-succession-toolbar">
              <div className="api-succession-filters">
                <select
                  className="select"
                  aria-label="Lọc phạm vi chuyển giao"
                  value={scopeFilter}
                  onChange={(event) => setScopeFilter(event.target.value)}
                >
                  <option value="all">Phạm vi: Tất cả</option>
                  <option value="clan">Chủ dòng họ</option>
                  {branchesQuery.branches.map((branch) => (
                    <option key={branch.id} value={`branch:${branch.id}`}>
                      Chi: {branch.name} ({branch.treeName})
                    </option>
                  ))}
                </select>
                <select
                  className="select"
                  aria-label="Lọc trạng thái hồ sơ"
                  value={stateFilter}
                  onChange={(event) =>
                    setStateFilter(event.target.value as 'all' | 'open' | 'closed')
                  }
                >
                  <option value="all">Trạng thái: Tất cả</option>
                  <option value="open">Đang mở xét duyệt / chờ phản đối</option>
                  <option value="closed">Đã kết thúc</option>
                </select>
              </div>
              <span className="muted">
                {requestsQuery.data
                  ? `${requestsQuery.data.totalElements} hồ sơ trong dòng họ`
                  : ''}
              </span>
            </div>

            {requestsQuery.isPending ? (
              <WorkspaceSkeleton rows={4} variant="cards" label="Đang tải hồ sơ chuyển giao…" />
            ) : requestsQuery.isError ? (
              <WorkspaceProblem
                error={requestsQuery.error}
                scope="danh sách hồ sơ chuyển giao"
                retry={() => void requestsQuery.refetch()}
              />
            ) : requestRows.length === 0 ? (
              <section className="card api-succession-surface">
                <EmptyState
                  title="Chưa có hồ sơ chuyển giao nào khớp bộ lọc"
                  description="Khi chủ dòng họ hoặc trưởng chi không thể tiếp tục đảm nhiệm, thành viên đang hoạt động có thể mở hồ sơ chuyển giao theo bản chỉ định hoặc mở hồ sơ khôi phục."
                  action={
                    <button
                      type="button"
                      className="button button-primary"
                      onClick={() => setOpenCreateModal({ open: true, initialBranchId: null })}
                    >
                      <Plus size={16} aria-hidden="true" />
                      Mở hồ sơ chuyển giao
                    </button>
                  }
                />
              </section>
            ) : (
              <div className="api-succession-split">
                <div className="api-succession-list">
                  {requestRows.map((row) => {
                    const branch = row.branchId ? branchesQuery.byId.get(row.branchId) : undefined;
                    const windowStatus = formatSuccessionWindowStatus(row.windowEndsAt);
                    const selected = row.id === activeRequestId;
                    return (
                      <button
                        key={row.id}
                        type="button"
                        className={`api-succession-request-card ${selected ? 'is-selected' : ''}`}
                        aria-pressed={selected}
                        onClick={() => selectRequest(row.id)}
                      >
                        <div className="api-succession-card-top">
                          <span className="api-succession-scope-tag">
                            {row.branchId
                              ? `Chi: ${branch?.name ?? `#${row.branchId}`}`
                              : 'Chủ dòng họ'}
                            {' · '}#{row.id}
                          </span>
                          <Badge tone={statusTones[row.status]}>{statusTexts[row.status]}</Badge>
                        </div>
                        <h3>Ứng viên: {directory.labelOf(row.candidateUserId).name}</h3>
                        <div className="api-succession-meta-grid">
                          <span>
                            Xác nhận hội đồng:{' '}
                            <strong>
                              {row.validConfirmations}/{row.requiredConfirmations}
                            </strong>
                          </span>
                          <span>
                            Ứng viên:{' '}
                            <strong>
                              {row.candidateAccepted ? 'Đã tiếp nhận' : 'Chờ tiếp nhận'}
                            </strong>
                          </span>
                          <span>
                            Hình thức:{' '}
                            <strong>
                              {row.planId
                                ? row.backupCandidate
                                  ? 'Chỉ định (Dự phòng)'
                                  : 'Theo chỉ định'
                                : 'Khôi phục'}
                            </strong>
                          </span>
                          <span>
                            Lượt thẩm tra: <strong>#{row.revision}</strong>
                          </span>
                        </div>
                        {row.status === 'OBJECTION_WINDOW' && windowStatus.deadlineText && (
                          <small className="muted">
                            Hạn phản đối: {windowStatus.deadlineText} · {windowStatus.remainingText}
                          </small>
                        )}
                      </button>
                    );
                  })}

                  {requestsQuery.data && (requestPage > 0 || !requestsQuery.data.last) && (
                    <div className="api-succession-pagination">
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={requestPage === 0}
                        onClick={() => setRequestPage((p) => Math.max(0, p - 1))}
                      >
                        Trang trước
                      </button>
                      <span className="muted">
                        Trang {requestPage + 1} / {Math.max(1, requestsQuery.data.totalPages)}
                      </span>
                      <button
                        type="button"
                        className="button button-secondary"
                        disabled={requestsQuery.data.last}
                        onClick={() => setRequestPage((p) => p + 1)}
                      >
                        Trang tiếp
                      </button>
                    </div>
                  )}
                </div>

                <SuccessionRequestDetailPanel
                  clanId={clanId}
                  userId={userId}
                  me={directory.me}
                  isOwner={owner}
                  isCouncilMember={council.isCouncilMember}
                  request={requestDetailQuery.data}
                  isPending={requestDetailQuery.isPending && activeRequestId !== null}
                  error={requestDetailQuery.error}
                  onRetry={() => void requestDetailQuery.refetch()}
                  branchOf={(id) => (id ? branchesQuery.byId.get(id) : undefined)}
                  labelOf={directory.labelOf}
                  onClanOwnershipChanged={handleOwnershipChanged}
                />
              </div>
            )}
          </div>
        )}
      </div>

      <div
        id="succession-panel-designation"
        role="tabpanel"
        aria-labelledby="succession-tab-designation"
        hidden={tab !== 'designation'}
      >
        {tab === 'designation' && (
          <DesignationSection
            clanId={clanId}
            userId={userId}
            me={directory.me}
            isOwner={owner}
            branches={branchesQuery.branches}
            selectedBranchId={selectedScopeBranchId}
            onSelectBranch={selectDesignationScope}
            plan={designationQuery.data ?? null}
            isPending={designationQuery.isPending}
            error={designationQuery.error}
            onRetry={() => void designationQuery.refetch()}
            options={directory.options}
            labelOf={directory.labelOf}
            onFeedback={setPageFeedback}
            onOpenRequestFromPlan={(plan) =>
              setOpenCreateModal({
                open: true,
                initialBranchId: plan.branchId ?? null,
                initialPlan: plan,
              })
            }
            onGoToBranches={() => chooseTab('branches')}
          />
        )}
      </div>

      <div
        id="succession-panel-branches"
        role="tabpanel"
        aria-labelledby="succession-tab-branches"
        hidden={tab !== 'branches'}
      >
        {tab === 'branches' && (
          <BranchesSection
            isOwner={owner}
            branches={branchesQuery.branches}
            isPending={branchesQuery.isPending}
            error={branchesQuery.error}
            onRetry={() => void branchesQuery.refetch()}
            labelOf={directory.labelOf}
            councilMembers={council.members}
            onAppoint={(branch) => setAppointBranch(branch)}
            onViewDesignation={(branchId) => selectDesignationScope(branchId)}
            onOpenBranchRequest={(branchId) =>
              setOpenCreateModal({ open: true, initialBranchId: branchId })
            }
          />
        )}
      </div>

      <div
        id="succession-panel-notices"
        role="tabpanel"
        aria-labelledby="succession-tab-notices"
        hidden={tab !== 'notices'}
      >
        {tab === 'notices' && (
          <NoticesSection
            clanId={clanId}
            userId={userId}
            page={noticePage}
            onPageChange={setNoticePage}
            noticesQuery={noticesQuery}
            onOpenTarget={(item) => {
              if (item.referenceType === 'REQUEST') {
                selectRequest(item.referenceId);
              } else if (item.referenceType === 'PLAN') {
                chooseTab('designation');
              } else if (item.referenceType === 'BRANCH') {
                chooseTab('branches');
              }
            }}
          />
        )}
      </div>

      {openCreateModal.open && (
        <OpenSuccessionRequestDialog
          clanId={clanId}
          userId={userId}
          me={directory.me}
          isOwner={owner}
          branches={branchesQuery.branches}
          initialBranchId={openCreateModal.initialBranchId}
          initialPlan={openCreateModal.initialPlan}
          options={directory.options}
          labelOf={directory.labelOf}
          onClose={() => setOpenCreateModal({ open: false, initialBranchId: null })}
          onCreated={(created) => {
            setOpenCreateModal({ open: false, initialBranchId: null });
            setPageFeedback(
              `Đã mở hồ sơ chuyển giao #${created.id}. Hãy đính kèm tệp minh chứng và mời ứng viên tiếp nhận hồ sơ.`,
            );
            selectRequest(created.id);
          }}
        />
      )}

      {appointBranch && (
        <AppointBranchHeadDialog
          clanId={clanId}
          userId={userId}
          branch={appointBranch}
          options={directory.options}
          onClose={() => setAppointBranch(null)}
          onAppointed={(branchName) => {
            setAppointBranch(null);
            handleOwnershipChanged();
            setPageFeedback(
              `Đã bổ nhiệm người giữ chức danh đứng đầu cho ${branchName}. Các bản chỉ định và hồ sơ cũ của chi này đã được thu hồi.`,
            );
          }}
        />
      )}
    </div>
  );
}

function DesignationSection({
  clanId,
  userId,
  me,
  isOwner,
  branches,
  selectedBranchId,
  onSelectBranch,
  plan,
  isPending,
  error,
  onRetry,
  options,
  labelOf,
  onFeedback,
  onOpenRequestFromPlan,
  onGoToBranches,
}: {
  clanId: number;
  userId: string;
  me: number;
  isOwner: boolean;
  branches: readonly ClanBranchOption[];
  selectedBranchId: number | null;
  onSelectBranch: (branchId: number | null) => void;
  plan: SuccessionPlan | null;
  isPending: boolean;
  error: unknown;
  onRetry: () => void;
  options: readonly KnownClanAccount[];
  labelOf: (userId?: number | null) => KnownClanAccount;
  onFeedback: (text: string) => void;
  onOpenRequestFromPlan: (plan: SuccessionPlan) => void;
  onGoToBranches: () => void;
}) {
  const client = useQueryClient();
  const selectedBranch = selectedBranchId
    ? branches.find((b) => b.id === selectedBranchId)
    : undefined;
  const currentHolderId =
    selectedBranchId === null
      ? isOwner
        ? me
        : (plan?.holderUserId ?? null)
      : (selectedBranch?.headUserId ?? null);
  const canConfigure = isOwner || (selectedBranchId !== null && selectedBranch?.headUserId === me);
  const branchMissingHead =
    selectedBranchId !== null && selectedBranch && !selectedBranch.headUserId;

  const myNomineeRole: DesignationChoice | null =
    plan && !plan.revoked
      ? plan.primaryUserId === me
        ? 'PRIMARY'
        : plan.backupUserId === me
          ? 'BACKUP'
          : null
      : null;
  const myNomineeAccepted =
    myNomineeRole === 'PRIMARY'
      ? Boolean(plan?.primaryAccepted)
      : myNomineeRole === 'BACKUP'
        ? Boolean(plan?.backupAccepted)
        : false;

  const respondMutation = useMutation({
    mutationFn: ({ choice, accept }: { choice: DesignationChoice; accept: boolean }) =>
      successionRepository.respondDesignation(clanId, {
        expectedVersion: plan!.version,
        branchId: selectedBranchId,
        choice,
        accept,
      }),
    onSuccess: async (updated, variables) => {
      client.setQueryData(successionKeys.designation(userId, clanId, selectedBranchId), updated);
      await client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) });
      onFeedback(
        variables.accept
          ? 'Đã ghi nhận bạn chấp nhận chỉ định kế nhiệm.'
          : 'Đã ghi nhận bạn rút chấp nhận / từ chối chỉ định kế nhiệm.',
      );
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) {
        void client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) });
      }
    },
  });

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="api-succession-toolbar" style={{ marginBottom: 0 }}>
        <label className="api-succession-filters">
          <span style={{ fontWeight: 600 }}>Phạm vi chỉ định kế nhiệm:</span>
          <select
            className="select"
            aria-label="Chọn phạm vi chỉ định kế nhiệm"
            value={selectedBranchId === null ? 'clan' : String(selectedBranchId)}
            onChange={(event) =>
              onSelectBranch(event.target.value === 'clan' ? null : Number(event.target.value))
            }
          >
            <option value="clan">Chủ dòng họ (toàn hệ thống)</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                Chức danh chi: {branch.name} ({branch.treeName})
              </option>
            ))}
          </select>
        </label>
      </div>

      {isPending ? (
        <WorkspaceSkeleton rows={4} variant="cards" label="Đang tải thông tin chỉ định kế nhiệm…" />
      ) : error ? (
        <WorkspaceProblem error={error} scope="bản chỉ định kế nhiệm" retry={onRetry} />
      ) : (
        <div className="api-succession-designation-grid">
          <section className="card api-succession-surface">
            <div className="api-succession-card-top">
              <h2>
                {selectedBranch
                  ? `Chỉ định kế nhiệm chi ${selectedBranch.name}`
                  : 'Chỉ định kế nhiệm Chủ dòng họ'}
              </h2>
              {plan ? (
                <Badge tone={plan.revoked ? 'neutral' : 'green'}>
                  {plan.revoked ? 'Đã thu hồi' : `Đang áp dụng · Đợt #${plan.revision}`}
                </Badge>
              ) : (
                <Badge tone="neutral">Chưa có chỉ định hiển thị</Badge>
              )}
            </div>

            {plan && !plan.revoked ? (
              <>
                <p className="muted" style={{ margin: 0 }}>
                  Người đang giữ quyền thiết lập: <strong>{labelOf(plan.holderUserId).name}</strong>
                  . Người được chỉ định cần tự đăng nhập và bấm chấp nhận trước khi bản chỉ định có
                  thể dùng để mở hồ sơ chuyển giao.
                </p>

                <div className="api-succession-nominee-cards">
                  <div className="api-succession-nominee">
                    <div>
                      <small className="muted">Người kế nhiệm chính</small>
                      <strong>{labelOf(plan.primaryUserId).name}</strong>
                    </div>
                    <Badge tone={plan.primaryAccepted ? 'green' : 'gold'}>
                      {plan.primaryAccepted ? 'Đã chấp nhận' : 'Chờ người được chỉ định xác nhận'}
                    </Badge>
                  </div>

                  <div className="api-succession-nominee">
                    <div>
                      <small className="muted">Người kế nhiệm dự phòng</small>
                      <strong>
                        {plan.backupUserId
                          ? labelOf(plan.backupUserId).name
                          : 'Chưa chỉ định người dự phòng'}
                      </strong>
                    </div>
                    {plan.backupUserId ? (
                      <Badge tone={plan.backupAccepted ? 'green' : 'gold'}>
                        {plan.backupAccepted ? 'Đã chấp nhận' : 'Chờ người được chỉ định xác nhận'}
                      </Badge>
                    ) : (
                      <Badge tone="neutral">Không thiết lập</Badge>
                    )}
                  </div>
                </div>

                {myNomineeRole && (
                  <div className="api-succession-box">
                    <h3>
                      <UserCheck
                        size={17}
                        aria-hidden="true"
                        style={{ verticalAlign: 'text-bottom', marginRight: 6 }}
                      />
                      Phản hồi chỉ định dành cho bạn (
                      {myNomineeRole === 'PRIMARY'
                        ? 'Người kế nhiệm chính'
                        : 'Người kế nhiệm dự phòng'}
                      )
                    </h3>
                    <p className="muted" style={{ margin: 0 }}>
                      Chỉ đúng tài khoản được chỉ định mới có quyền tự chấp nhận hoặc rút lại. Mọi
                      thay đổi phản hồi chỉ định sẽ làm các hồ sơ chuyển giao đang mở cùng phạm vi
                      hết hiệu lực.
                    </p>
                    {respondMutation.isError && (
                      <WorkspaceProblem
                        error={respondMutation.error}
                        scope="phản hồi chỉ định"
                        compact
                      />
                    )}
                    <div className="api-succession-actions">
                      {!myNomineeAccepted ? (
                        <button
                          type="button"
                          className="button button-primary"
                          disabled={respondMutation.isPending}
                          onClick={() =>
                            respondMutation.mutate({ choice: myNomineeRole, accept: true })
                          }
                        >
                          <CheckCircle2 size={16} aria-hidden="true" />
                          {respondMutation.isPending ? 'Đang gửi…' : 'Chấp nhận chỉ định kế nhiệm'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={respondMutation.isPending}
                          onClick={() =>
                            respondMutation.mutate({ choice: myNomineeRole, accept: false })
                          }
                        >
                          {respondMutation.isPending ? 'Đang gửi…' : 'Rút lại chấp nhận chỉ định'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {(plan.primaryAccepted || plan.backupAccepted) && (
                  <div className="api-succession-actions">
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => onOpenRequestFromPlan(plan)}
                    >
                      <Plus size={16} aria-hidden="true" />
                      Mở hồ sơ chuyển giao theo chỉ định này
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p className="muted" style={{ margin: 0 }}>
                {plan?.revoked
                  ? 'Bản chỉ định trước đó đã bị thu hồi sau khi chuyển giao hoặc bổ nhiệm lại. Người giữ quyền hiện tại có thể cấu hình bản chỉ định mới.'
                  : canConfigure
                    ? 'Phạm vi này chưa thiết lập người kế nhiệm. Hãy chọn người kế nhiệm chính và (tùy chọn) người kế nhiệm dự phòng ở khung bên cạnh.'
                    : 'Chưa có bản chỉ định hiển thị cho tài khoản của bạn. Bản chỉ định chỉ hiển thị cho chủ dòng họ, người đang giữ chức danh, người được chỉ định và thành viên hội đồng đương nhiệm.'}
              </p>
            )}
          </section>

          {canConfigure ? (
            <ConfigureDesignationCard
              key={`${selectedBranchId ?? 'clan'}:${plan?.version ?? 0}:${plan?.revoked ? 'revoked' : 'live'}`}
              clanId={clanId}
              userId={userId}
              isOwner={isOwner}
              branchId={selectedBranchId}
              branchMissingHead={Boolean(branchMissingHead)}
              holderUserId={currentHolderId}
              plan={plan}
              options={options}
              onGoToBranches={onGoToBranches}
              onSaved={(savedPlan) =>
                onFeedback(
                  `Đã lưu chỉ định kế nhiệm (đợt #${savedPlan.revision}). Người được chỉ định cần đăng nhập để xác nhận chấp nhận.`,
                )
              }
            />
          ) : (
            <section className="card api-succession-surface">
              <h2>Quyền cấu hình người kế nhiệm</h2>
              <p className="muted" style={{ margin: 0 }}>
                {selectedBranch
                  ? 'Chỉ chủ dòng họ hoặc người đang giữ chức danh đứng đầu chi này mới cấu hình được người kế nhiệm cho chi.'
                  : 'Chỉ chủ dòng họ hiện tại mới cấu hình hoặc thay đổi người kế nhiệm chủ dòng họ.'}
              </p>
              <p className="muted" style={{ margin: 0 }}>
                Nếu người đang giữ quyền không thể tiếp tục đảm nhiệm và chưa kịp để lại bản chỉ
                định hợp lệ, thành viên đang hoạt động vẫn có thể bấm{' '}
                <strong>Mở hồ sơ chuyển giao</strong> để đề xuất ứng viên khôi phục qua hội đồng xét
                duyệt và thời hạn 14 ngày phản đối.
              </p>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function ConfigureDesignationCard({
  clanId,
  userId,
  isOwner,
  branchId,
  branchMissingHead,
  holderUserId,
  plan,
  options,
  onGoToBranches,
  onSaved,
}: {
  clanId: number;
  userId: string;
  isOwner: boolean;
  branchId: number | null;
  branchMissingHead: boolean;
  holderUserId: number | null;
  plan: SuccessionPlan | null;
  options: readonly KnownClanAccount[];
  onGoToBranches: () => void;
  onSaved: (plan: SuccessionPlan) => void;
}) {
  const client = useQueryClient();
  const [primaryUserId, setPrimaryUserId] = useState<number | null>(
    plan && !plan.revoked ? plan.primaryUserId : null,
  );
  const [backupUserId, setBackupUserId] = useState<number | null>(
    plan && !plan.revoked ? (plan.backupUserId ?? null) : null,
  );

  const expectedVersion = plan ? plan.version : 0;
  const excludePrimary = holderUserId ? [holderUserId] : [];
  const excludeBackup = [
    ...(holderUserId ? [holderUserId] : []),
    ...(primaryUserId ? [primaryUserId] : []),
  ];

  const duplicateConflict =
    Boolean(primaryUserId && backupUserId && primaryUserId === backupUserId) ||
    Boolean(holderUserId && (primaryUserId === holderUserId || backupUserId === holderUserId));

  const saveMutation = useMutation({
    mutationFn: () =>
      successionRepository.configureDesignation(clanId, {
        expectedVersion,
        branchId,
        primaryUserId: primaryUserId!,
        backupUserId,
      }),
    onSuccess: async (saved) => {
      client.setQueryData(successionKeys.designation(userId, clanId, branchId), saved);
      await client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) });
      onSaved(saved);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) {
        void client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) });
      }
    },
  });

  if (branchMissingHead) {
    return (
      <section className="card api-succession-surface">
        <h2>Cần bổ nhiệm chức danh chi ban đầu</h2>
        <p className="muted" style={{ margin: 0 }}>
          Chi này chưa có người giữ chức danh đứng đầu. Chủ dòng họ cần bổ nhiệm người đứng đầu chi
          ban đầu trước khi thiết lập người kế nhiệm cho chi.
        </p>
        {isOwner && (
          <div className="api-succession-actions">
            <button type="button" className="button button-primary" onClick={onGoToBranches}>
              Mở mục Chức danh các chi để bổ nhiệm
            </button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="card api-succession-surface">
      <h2>
        {plan && !plan.revoked ? 'Cập nhật chỉ định kế nhiệm' : 'Thiết lập chỉ định kế nhiệm'}
      </h2>
      <form
        className="api-succession-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (primaryUserId && !duplicateConflict) saveMutation.mutate();
        }}
      >
        <p className="muted" style={{ margin: 0 }}>
          Người đang giữ quyền, người kế nhiệm chính và người dự phòng phải là các thành viên đang
          hoạt động khác nhau (đã xác minh email). Lưu cấu hình mới sẽ yêu cầu người được chỉ định
          xác nhận lại và làm các hồ sơ đang mở cùng phạm vi hết hiệu lực.
        </p>

        <SuccessionAccountField
          clanId={clanId}
          label="Người kế nhiệm chính (bắt buộc)"
          value={primaryUserId}
          onChange={setPrimaryUserId}
          options={options}
          excludeUserIds={excludePrimary}
          canSearchByEmail={isOwner}
          disabled={saveMutation.isPending}
        />

        <SuccessionAccountField
          clanId={clanId}
          label="Người kế nhiệm dự phòng (không bắt buộc)"
          value={backupUserId}
          onChange={setBackupUserId}
          options={options}
          excludeUserIds={excludeBackup}
          optional
          emptyLabel="— Không thiết lập người dự phòng —"
          canSearchByEmail={isOwner}
          disabled={saveMutation.isPending}
          hint="Khi mở hồ sơ cho người dự phòng, hai thành viên hội đồng sẽ phải xác minh thêm lý do người kế nhiệm chính không thể tiếp nhận."
        />

        {duplicateConflict && (
          <small className="field-error" role="alert">
            Người đang giữ quyền, người kế nhiệm chính và người dự phòng phải là các tài khoản khác
            nhau.
          </small>
        )}

        {saveMutation.isError && (
          <WorkspaceProblem error={saveMutation.error} scope="lưu chỉ định kế nhiệm" compact />
        )}

        <div className="api-succession-actions">
          <button
            type="submit"
            className="button button-primary"
            disabled={!primaryUserId || duplicateConflict || saveMutation.isPending}
          >
            <KeyRound size={16} aria-hidden="true" />
            {saveMutation.isPending ? 'Đang lưu chỉ định…' : 'Lưu chỉ định kế nhiệm'}
          </button>
        </div>
      </form>
    </section>
  );
}

function BranchesSection({
  isOwner,
  branches,
  isPending,
  error,
  onRetry,
  labelOf,
  councilMembers,
  onAppoint,
  onViewDesignation,
  onOpenBranchRequest,
}: {
  isOwner: boolean;
  branches: readonly ClanBranchOption[];
  isPending: boolean;
  error: unknown;
  onRetry: () => void;
  labelOf: (userId?: number | null) => KnownClanAccount;
  councilMembers: readonly {
    userId: number;
    fullName: string;
    position: Parameters<typeof councilPositionText>[0];
    customPositionTitle: string | null;
  }[];
  onAppoint: (branch: ClanBranchOption) => void;
  onViewDesignation: (branchId: number) => void;
  onOpenBranchRequest: (branchId: number) => void;
}) {
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <section className="card api-succession-surface">
        <h2>Chức danh đứng đầu chi & Hội đồng xét duyệt</h2>
        <p className="muted" style={{ margin: 0 }}>
          Chức danh đứng đầu chi chỉ thể hiện vai trò đại diện của từng chi đang hoạt động trong gia
          phả; việc bổ nhiệm hay chuyển giao chức danh chi không thay đổi chủ dòng họ, vai trò quản
          trị tài khoản, quyền sửa cây hoặc thành viên hội đồng.
        </p>
        {councilMembers.length > 0 && (
          <div>
            <small className="muted" style={{ display: 'block', marginBottom: 6 }}>
              Thành viên hội đồng đương nhiệm đã liên kết tài khoản:
            </small>
            <div className="api-succession-actions">
              {councilMembers.map((member) => (
                <Badge key={member.userId} tone="green">
                  {member.fullName} ·{' '}
                  {councilPositionText(member.position, member.customPositionTitle)}
                </Badge>
              ))}
            </div>
          </div>
        )}
      </section>

      {isPending ? (
        <WorkspaceSkeleton rows={3} variant="cards" label="Đang tải danh sách chi…" />
      ) : error ? (
        <WorkspaceProblem error={error} scope="danh sách chi trong gia phả" retry={onRetry} />
      ) : branches.length === 0 ? (
        <section className="card api-succession-surface">
          <EmptyState
            title="Dòng họ chưa có chi đang hoạt động"
            description="Khi gia phả có thiết lập các chi đang hoạt động, chủ dòng họ có thể bổ nhiệm chức danh đứng đầu chi ban đầu và quản lý kế nhiệm riêng cho từng chi tại đây."
            action={
              <Link className="button button-secondary" to="/branches">
                <GitBranch size={16} aria-hidden="true" />
                Mở Quản lý chi
              </Link>
            }
          />
        </section>
      ) : (
        <div className="api-succession-branches-grid">
          {branches.map((branch) => (
            <article key={branch.id} className="card api-succession-branch-card">
              <div className="api-succession-card-top">
                <span className="api-succession-scope-tag">
                  <GitBranch size={15} aria-hidden="true" />
                  {branch.treeName}
                </span>
                <Badge tone={branch.headUserId ? 'green' : 'gold'}>
                  {branch.headUserId ? 'Đã có người giữ chức danh' : 'Chưa bổ nhiệm'}
                </Badge>
              </div>
              <h3>{branch.name}</h3>
              {branch.description && (
                <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
                  {branch.description}
                </p>
              )}
              <div className="api-succession-meta-grid" style={{ gridTemplateColumns: '1fr' }}>
                <span>
                  Người giữ chức danh hiện tại:{' '}
                  <strong>
                    {branch.headUserId ? labelOf(branch.headUserId).name : 'Chưa bổ nhiệm'}
                  </strong>
                </span>
              </div>
              <div className="api-succession-actions">
                <Link
                  className="button button-secondary"
                  to={`/tree?treeId=${branch.treeId}&view=branches&branchId=${branch.id}`}
                >
                  Xem trên phả đồ
                </Link>
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => onViewDesignation(branch.id)}
                >
                  Chỉ định kế nhiệm
                </button>
                {branch.headUserId && (
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => onOpenBranchRequest(branch.id)}
                  >
                    Mở hồ sơ chuyển giao
                  </button>
                )}
                {isOwner && (
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => onAppoint(branch)}
                  >
                    {branch.headUserId ? 'Bổ nhiệm lại' : 'Bổ nhiệm chức danh'}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function NoticesSection({
  clanId,
  userId,
  page,
  onPageChange,
  noticesQuery,
  onOpenTarget,
}: {
  clanId: number;
  userId: string;
  page: number;
  onPageChange: (page: number) => void;
  noticesQuery: ReturnType<typeof useSuccessionNotices>;
  onOpenTarget: (notice: SuccessionNotice) => void;
}) {
  const client = useQueryClient();
  const markRead = useMutation({
    mutationFn: (noticeId: number) => successionRepository.markNoticeRead(clanId, noticeId),
    onSuccess: () => client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) }),
  });

  if (noticesQuery.isPending) {
    return <WorkspaceSkeleton rows={4} label="Đang tải hộp thư kế nhiệm…" />;
  }
  if (noticesQuery.isError) {
    return (
      <WorkspaceProblem
        error={noticesQuery.error}
        scope="hộp thư thông báo kế nhiệm"
        retry={() => void noticesQuery.refetch()}
      />
    );
  }

  const items = noticesQuery.data?.content ?? [];

  return (
    <section className="card api-succession-surface">
      <div className="api-succession-card-top">
        <h2>Hộp thư thông báo kế nhiệm của bạn</h2>
        <span className="muted">{noticesQuery.data?.totalElements ?? 0} thông báo</span>
      </div>
      {markRead.isError && (
        <WorkspaceProblem error={markRead.error} scope="đánh dấu đã đọc thông báo" compact />
      )}
      {items.length === 0 ? (
        <EmptyState
          title="Chưa có thông báo kế nhiệm"
          description="Khi có cập nhật về bản chỉ định, hồ sơ chuyển giao, thời hạn phản đối 14 ngày hoặc kết quả chuyển giao liên quan tới bạn, thông báo trong ứng dụng sẽ xuất hiện tại đây."
        />
      ) : (
        <ul className="api-succession-notice-list">
          {items.map((item) => {
            const unread = item.status !== 'READ';
            return (
              <li
                key={item.id}
                className={`api-succession-notice-item ${unread ? 'is-unread' : ''}`}
              >
                <div className="api-succession-notice-main">
                  <div className="api-succession-scope-tag">
                    <Bell size={14} aria-hidden="true" />
                    <span>{noticeReferenceTexts[item.referenceType] ?? 'Kế nhiệm'}</span>
                    <span>·</span>
                    <span>#{item.referenceId}</span>
                    <span>·</span>
                    <span>{formatSuccessionAuditTime(item.createdAt)}</span>
                  </div>
                  <strong>{item.title}</strong>
                  <small className="muted">
                    {unread ? 'Chưa đọc' : 'Đã đọc'} · Không chờ từng người đọc thông báo mới tính
                    thời hạn phản đối 14 ngày
                  </small>
                </div>
                <div className="api-succession-actions">
                  <button
                    type="button"
                    className="button button-secondary"
                    disabled={markRead.isPending}
                    onClick={() => {
                      if (unread) markRead.mutate(item.id);
                      onOpenTarget(item);
                    }}
                  >
                    Xem đối tượng
                  </button>
                  {unread && (
                    <button
                      type="button"
                      className="button button-ghost"
                      disabled={markRead.isPending}
                      onClick={() => markRead.mutate(item.id)}
                    >
                      Đánh dấu đã đọc
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {noticesQuery.data && (page > 0 || !noticesQuery.data.last) && (
        <div className="api-succession-pagination">
          <button
            type="button"
            className="button button-secondary"
            disabled={page === 0}
            onClick={() => onPageChange(Math.max(0, page - 1))}
          >
            Trang trước
          </button>
          <span className="muted">
            Trang {page + 1} / {Math.max(1, noticesQuery.data.totalPages)}
          </span>
          <button
            type="button"
            className="button button-secondary"
            disabled={noticesQuery.data.last}
            onClick={() => onPageChange(page + 1)}
          >
            Trang tiếp
          </button>
        </div>
      )}
    </section>
  );
}

function OpenSuccessionRequestDialog({
  clanId,
  userId,
  me,
  isOwner,
  branches,
  initialBranchId,
  initialPlan,
  notifiedCandidateId,
  options,
  labelOf,
  onClose,
  onCreated,
}: {
  clanId: number;
  userId: string;
  me: number;
  isOwner: boolean;
  branches: readonly ClanBranchOption[];
  initialBranchId: number | null;
  initialPlan?: SuccessionPlan | null;
  notifiedCandidateId?: number;
  options: readonly KnownClanAccount[];
  labelOf: (userId?: number | null) => KnownClanAccount;
  onClose: () => void;
  onCreated: (request: SuccessionRequest) => void;
}) {
  const client = useQueryClient();
  const [branchId, setBranchId] = useState<number | null>(initialBranchId);
  const scopePlanQuery = useSuccessionDesignation(clanId, branchId);
  const activePlan =
    branchId === initialBranchId && initialPlan !== undefined
      ? initialPlan
      : (scopePlanQuery.data ?? null);
  const livePlan = activePlan && !activePlan.revoked ? activePlan : null;
  const hasAcceptedNominee = Boolean(
    livePlan && (livePlan.primaryAccepted || (livePlan.backupUserId && livePlan.backupAccepted)),
  );

  const [usePlanMode, setUsePlanMode] = useState<boolean>(true);
  const [manualPlanId, setManualPlanId] = useState<string>('');
  const [candidateUserId, setCandidateUserId] = useState<number | null>(
    notifiedCandidateId ?? null,
  );
  const [triggerType, setTriggerType] = useState<SuccessionTrigger>('UNREACHABLE');
  const [description, setDescription] = useState('');

  const effectiveUsePlan = hasAcceptedNominee || (usePlanMode && Boolean(livePlan));
  const selectedPlanNomineeId =
    livePlan && effectiveUsePlan
      ? candidateUserId === livePlan.primaryUserId ||
        (livePlan.backupUserId && candidateUserId === livePlan.backupUserId)
        ? candidateUserId
        : livePlan.primaryAccepted
          ? livePlan.primaryUserId
          : livePlan.backupUserId && livePlan.backupAccepted
            ? livePlan.backupUserId
            : livePlan.primaryUserId
      : null;

  const finalCandidateId = effectiveUsePlan && livePlan ? selectedPlanNomineeId : candidateUserId;
  const parsedManualPlanId = manualPlanId.trim() ? Number(manualPlanId.trim()) : null;
  const finalPlanId =
    effectiveUsePlan && livePlan
      ? livePlan.id
      : parsedManualPlanId && Number.isSafeInteger(parsedManualPlanId) && parsedManualPlanId > 0
        ? parsedManualPlanId
        : null;

  const selectedBranch = branchId ? branches.find((b) => b.id === branchId) : undefined;
  const holderToExclude =
    branchId === null
      ? livePlan?.holderUserId
        ? [livePlan.holderUserId]
        : isOwner
          ? [me]
          : []
      : selectedBranch?.headUserId
        ? [selectedBranch.headUserId]
        : [];

  const candidateOptions = useMemo(() => {
    const extra: KnownClanAccount[] = [];
    if (livePlan?.primaryUserId && !options.some((o) => o.userId === livePlan.primaryUserId)) {
      extra.push(labelOf(livePlan.primaryUserId));
    }
    if (livePlan?.backupUserId && !options.some((o) => o.userId === livePlan.backupUserId)) {
      extra.push(labelOf(livePlan.backupUserId));
    }
    return extra.length ? [...options, ...extra] : options;
  }, [livePlan, options, labelOf]);

  const createMutation = useMutation({
    mutationFn: () =>
      successionRepository.createRequest(clanId, {
        branchId,
        candidateUserId: finalCandidateId!,
        planId: finalPlanId,
        triggerType,
        description,
      }),
    onSuccess: async (created) => {
      client.setQueryData(successionKeys.request(userId, clanId, created.id), created);
      await client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) });
      onCreated(created);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) {
        void client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) });
      }
    },
  });

  return (
    <AdminDialog title="Yêu cầu khôi phục quyền quản lý" onClose={onClose}>
      <form
        className="api-succession-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (finalCandidateId && description.trim()) createMutation.mutate();
        }}
      >
        <label className="field">
          Phạm vi chuyển giao
          <select
            className="select"
            value={branchId === null ? 'clan' : String(branchId)}
            disabled={createMutation.isPending || notifiedCandidateId !== undefined}
            onChange={(event) => {
              const next = event.target.value === 'clan' ? null : Number(event.target.value);
              setBranchId(next);
              setCandidateUserId(null);
            }}
          >
            <option value="clan">Chủ dòng họ (toàn hệ thống)</option>
            {notifiedCandidateId !== undefined && branchId !== null && (
              <option value={branchId}>Chức danh đứng đầu chi được chỉ định</option>
            )}
            {branches
              .filter((b) => Boolean(b.headUserId))
              .map((branch) => (
                <option key={branch.id} value={branch.id}>
                  Chức danh đứng đầu chi: {branch.name} ({branch.treeName})
                </option>
              ))}
          </select>
        </label>

        {livePlan && hasAcceptedNominee ? (
          <div className="api-succession-box">
            <h3>Dẫn chiếu bản chỉ định đang hiệu lực (#{livePlan.id})</h3>
            <p className="muted" style={{ margin: 0 }}>
              Phạm vi này đang có bản chỉ định đã được người kế nhiệm chấp nhận nên hồ sơ bắt buộc
              dẫn chiếu theo bản chỉ định này (không thể bỏ qua bằng hồ sơ khôi phục tự do).
            </p>
            <label className="field">
              Chọn người kế nhiệm theo chỉ định
              <select
                className="select"
                value={selectedPlanNomineeId ?? ''}
                disabled={createMutation.isPending || notifiedCandidateId !== undefined}
                onChange={(event) => setCandidateUserId(Number(event.target.value))}
              >
                {livePlan.primaryAccepted && (
                  <option value={livePlan.primaryUserId}>
                    Người kế nhiệm chính: {labelOf(livePlan.primaryUserId).name} (Đã chấp nhận)
                  </option>
                )}
                {livePlan.backupUserId && livePlan.backupAccepted && (
                  <option value={livePlan.backupUserId}>
                    Người kế nhiệm dự phòng: {labelOf(livePlan.backupUserId).name} (Đã chấp nhận —
                    cần hội đồng xác minh thêm lý do kích hoạt dự phòng)
                  </option>
                )}
              </select>
            </label>
          </div>
        ) : (
          <>
            {livePlan && !hasAcceptedNominee && (
              <div className="api-succession-banner" role="status">
                <div className="api-succession-banner-body">
                  <AlertTriangle size={17} aria-hidden="true" />
                  <span>
                    Đã có bản chỉ định #{livePlan.id} nhưng người được chỉ định chưa bấm chấp nhận,
                    nên bạn có thể mở hồ sơ khôi phục nêu rõ ứng viên và lý do bên dưới.
                  </span>
                </div>
              </div>
            )}
            <SuccessionAccountField
              clanId={clanId}
              label="Ứng viên tiếp nhận quyền (thành viên đang hoạt động, đã xác minh email)"
              value={candidateUserId}
              onChange={(next) => {
                setUsePlanMode(false);
                setCandidateUserId(next);
              }}
              options={candidateOptions}
              excludeUserIds={holderToExclude}
              canSearchByEmail={isOwner}
              disabled={createMutation.isPending}
            />
            {!livePlan && (
              <label className="field">
                Mã bản chỉ định dẫn chiếu (chỉ điền nếu dòng họ đã có bản chỉ định hợp lệ mà bạn
                được thông báo)
                <input
                  type="text"
                  inputMode="numeric"
                  className="input"
                  value={manualPlanId}
                  disabled={createMutation.isPending}
                  placeholder="Để trống nếu mở hồ sơ khôi phục chưa có chỉ định"
                  onChange={(event) => setManualPlanId(event.target.value.replace(/[^\d]/g, ''))}
                />
              </label>
            )}
          </>
        )}

        <label className="field">
          Lý do khai báo
          <select
            className="select"
            value={triggerType}
            disabled={createMutation.isPending}
            onChange={(event) => setTriggerType(event.target.value as SuccessionTrigger)}
          >
            {successionTriggers.map((item) => (
              <option key={item} value={item}>
                {triggerTexts[item]}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          Mô tả chi tiết hoàn cảnh và căn cứ (bắt buộc, tối đa 4.000 ký tự)
          <textarea
            className="textarea"
            rows={4}
            maxLength={4000}
            required
            disabled={createMutation.isPending}
            value={description}
            placeholder="Trình bày rõ hoàn cảnh không thể tiếp tục đảm nhiệm của người giữ quyền và căn cứ đề xuất ứng viên…"
            onChange={(event) => setDescription(event.target.value)}
          />
          <small className="muted">
            Sau khi mở hồ sơ, bạn sẽ đính kèm tệp minh chứng riêng tư (JPEG, PNG hoặc PDF) ngay
            trong màn chi tiết hồ sơ.
          </small>
        </label>

        {createMutation.isError && (
          <WorkspaceProblem error={createMutation.error} scope="mở hồ sơ chuyển giao" compact />
        )}

        <div className="inline-actions">
          <button
            type="submit"
            className="button button-primary"
            disabled={!finalCandidateId || !description.trim() || createMutation.isPending}
          >
            {createMutation.isPending ? 'Đang tạo hồ sơ…' : 'Mở hồ sơ chuyển giao'}
          </button>
          <button
            type="button"
            className="button button-ghost"
            disabled={createMutation.isPending}
            onClick={onClose}
          >
            Đóng
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}

function AppointBranchHeadDialog({
  clanId,
  userId,
  branch,
  options,
  onClose,
  onAppointed,
}: {
  clanId: number;
  userId: string;
  branch: ClanBranchOption;
  options: readonly KnownClanAccount[];
  onClose: () => void;
  onAppointed: (branchName: string) => void;
}) {
  const client = useQueryClient();
  const [candidateUserId, setCandidateUserId] = useState<number | null>(branch.headUserId ?? null);

  const appointMutation = useMutation({
    mutationFn: () =>
      successionRepository.appointBranchHead(
        clanId,
        branch.id,
        branch.leadershipVersion,
        candidateUserId!,
      ),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: successionKeys.branches(userId, branch.treeId) });
      await client.invalidateQueries({ queryKey: successionKeys.all(userId, clanId) });
      onAppointed(branch.name);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) {
        void client.invalidateQueries({ queryKey: successionKeys.branches(userId, branch.treeId) });
      }
    },
  });

  return (
    <AdminDialog title={`Bổ nhiệm chức danh đứng đầu: ${branch.name}`} onClose={onClose}>
      <form
        className="api-succession-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (candidateUserId) appointMutation.mutate();
        }}
      >
        <p className="muted" style={{ margin: 0 }}>
          Chủ dòng họ bổ nhiệm thành viên đang hoạt động (đã xác minh email) giữ chức danh đứng đầu
          chi thuộc cây <strong>{branch.treeName}</strong>. Thao tác này cập nhật người giữ chức
          danh của chi, thu hồi bản chỉ định cũ và làm các hồ sơ chuyển giao đang mở của chi hết
          hiệu lực, nhưng không thay đổi chủ dòng họ hay quyền tài khoản hệ thống.
        </p>

        <SuccessionAccountField
          clanId={clanId}
          label="Thành viên nhận chức danh đứng đầu chi"
          value={candidateUserId}
          onChange={setCandidateUserId}
          options={options}
          canSearchByEmail
          disabled={appointMutation.isPending}
        />

        {appointMutation.isError && (
          <WorkspaceProblem error={appointMutation.error} scope="bổ nhiệm chức danh chi" compact />
        )}

        <div className="inline-actions">
          <button
            type="submit"
            className="button button-primary"
            disabled={!candidateUserId || appointMutation.isPending}
          >
            {appointMutation.isPending ? 'Đang bổ nhiệm…' : 'Xác nhận bổ nhiệm'}
          </button>
          <button
            type="button"
            className="button button-ghost"
            disabled={appointMutation.isPending}
            onClick={onClose}
          >
            Hủy
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
