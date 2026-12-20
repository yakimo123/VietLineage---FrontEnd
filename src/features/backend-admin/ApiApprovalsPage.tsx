import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  GitCompareArrows,
  History as HistoryIcon,
  RefreshCw,
  RotateCcw,
  Search,
  XCircle,
} from 'lucide-react';
import { Badge, EmptyState, SavedMark } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { useListMotion } from '@/shared/lib/list-motion';
import { ApiError } from '@/shared/api/client';
import { AdminDialog } from '@/features/administration/components';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { genealogyApi } from '@/features/backend-genealogy/queries';
import { genealogyRepository } from '@/features/backend-genealogy/repository';
import { proposalActionLabels, type NativeProposal } from '@/features/backend-genealogy/model';
import { useMemberProfile, useTreeFacts } from '@/features/backend-members/queries';
import { PersonPortrait } from '@/features/backend-members/PersonPortrait';
import { foldVietnamese } from '@/features/backend-members/MemberPicker';
import { partnershipTexts } from '@/features/backend-members/labels';
import { ApiAdminHeader, OwnerOnly } from './AdminFrame';
import { useAccountNames, useProposalDetail } from './queries';
import { AdminReportQueue } from '@/features/backend-reports/pages/AdminReportQueue';
import { useReportQueue } from '@/features/backend-reports/pages/queries';
import {
  fieldChanges,
  parsePayload,
  relationSentence,
  staleAgainst,
  type FieldChange,
} from './proposal-view';

type Tab = 'PENDING' | 'APPROVED' | 'REJECTED' | 'DRAFT';
type Decision = 'APPROVED' | 'REJECTED' | 'REQUEST_CHANGES';
type Chosen = { proposal: NativeProposal; decision: Decision; target: string; summary?: string };
const tabs: { value: Tab; label: string }[] = [
  { value: 'PENDING', label: 'Chờ duyệt' },
  { value: 'APPROVED', label: 'Đã duyệt' },
  { value: 'REJECTED', label: 'Từ chối' },
  { value: 'DRAFT', label: 'Cần bổ sung' },
];
const statusTexts: Record<string, string> = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Đã từ chối',
  DRAFT: 'Cần bổ sung',
  CANCELLED: 'Đã hủy',
};

export function ApiApprovalsPage() {
  const { userId, clanId, tree, isOwner } = useActiveClan();
  const [params] = useSearchParams();
  const section = params.get('section') === 'reports' ? 'reports' : 'proposals';
  if (section === 'reports' && isOwner === false) return <ManagerReports clanId={clanId} />;
  return (
    <OwnerOnly>
      {tree ? (
        <Approvals key={`${userId}:${clanId}:${tree.id}`} treeId={tree.id} section={section} />
      ) : (
        <div className="administration-page">
          <ApiAdminHeader
            title="Trung tâm xử lý"
            description="Tách rõ đề xuất thay đổi gia phả và phản ánh cần kiểm tra."
          />
          <EmptyState
            title="Dòng họ chưa có cây gia phả"
            description="Tạo cây gia phả trước để nhận đề xuất chỉnh sửa."
          />
        </div>
      )}
    </OwnerOnly>
  );
}

function ManagerReports({ clanId }: { clanId: number }) {
  const queue = useReportQueue(clanId, true);
  if (queue.isPending)
    return <WorkspaceSkeleton rows={3} label="Đang kiểm tra quyền xem phản ánh…" />;
  if (queue.isError)
    return queue.error instanceof ApiError && queue.error.status === 403 ? (
      <OwnerOnly>
        <></>
      </OwnerOnly>
    ) : (
      <WorkspaceProblem error={queue.error} scope="phản ánh" />
    );
  return (
    <div className="administration-page">
      <ApiAdminHeader title="Trung tâm xử lý" description="Phản ánh của thành viên dòng họ." />
      <AdminReportQueue />
    </div>
  );
}

function ProcessingTabs({
  section,
  proposalCount,
  reportCount,
}: {
  section: 'proposals' | 'reports';
  proposalCount?: number | string;
  reportCount?: number | string;
}) {
  return (
    <div
      className="admin-status-tabs processing-center-tabs"
      role="tablist"
      aria-label="Loại xử lý"
    >
      <Link
        className={section === 'proposals' ? 'active' : ''}
        role="tab"
        aria-selected={section === 'proposals'}
        to="/administration/approvals"
      >
        Đề xuất thay đổi {proposalCount !== undefined && <span>{proposalCount}</span>}
      </Link>
      <Link
        className={section === 'reports' ? 'active' : ''}
        role="tab"
        aria-selected={section === 'reports'}
        to="/administration/approvals?section=reports"
      >
        Phản ánh {reportCount !== undefined && <span>{reportCount}</span>}
      </Link>
    </div>
  );
}

function Approvals({ treeId, section }: { treeId: number; section: 'proposals' | 'reports' }) {
  const { clanId } = useActiveClan();
  const reportQueue = useReportQueue(clanId, true);
  const reportCount = reportQueue.isError
    ? '—'
    : reportQueue.data?.pages
        .flatMap((page) => page.content)
        .filter((item) => item.status === 'PENDING' || item.status === 'REVIEWING').length;
  if (section === 'reports') {
    return (
      <div className="administration-page">
        <ApiAdminHeader
          title="Trung tâm xử lý"
          description="Kiểm tra và kết luận các phản ánh của thành viên về thông tin trong dòng họ."
        />
        <ProcessingTabs section="reports" reportCount={reportCount} />
        <AdminReportQueue />
      </div>
    );
  }
  return <ProposalApprovals treeId={treeId} reportCount={reportCount} />;
}

function ProposalApprovals({
  treeId,
  reportCount,
}: {
  treeId: number;
  reportCount?: number | string;
}) {
  const { userId, clanId, refresh } = useActiveClan();
  const [params] = useSearchParams();
  const requested = Number(params.get('proposal')) || null;
  const proposals = useInfiniteQuery({
    queryKey: ['api', userId, 'proposals-all', clanId, treeId],
    queryFn: async ({ pageParam, signal }) => {
      const result = await genealogyApi.proposals(treeId, pageParam, signal);
      if (result.content.some((item) => item.treeId !== treeId))
        throw new Error('Danh sách đề xuất không thuộc cây đang xem. Hãy tải lại.');
      return result;
    },
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.pageNumber + 1),
    retry: false,
    staleTime: 10_000,
  });
  const facts = useTreeFacts(treeId);
  const names = useAccountNames(clanId, treeId);
  const [tab, setTab] = useState<Tab>('PENDING');
  const tabGlide = useGlide<HTMLDivElement>(tab);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('all');
  const [sender, setSender] = useState('all');
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [feedback, setFeedback] = useState('');
  const [reviewed, setReviewed] = useState<{
    proposal: NativeProposal;
    revision: number;
  } | null>(null);
  const activeTab = useRef<HTMLButtonElement>(null);
  const all = useMemo(
    () => (proposals.isError ? [] : (proposals.data?.pages.flatMap((page) => page.content) ?? [])),
    [proposals.data, proposals.isError],
  );
  const nameOf = (id: number) => facts.facts?.byId.get(id)?.fullName ?? 'Hồ sơ trong cây';
  const genderOf = (id: number) => facts.facts?.byId.get(id)?.gender;
  const senders = [...new Set(all.map((item) => item.proposerId))];
  const words = foldVietnamese(search).split(/\s+/).filter(Boolean);
  // Waiting proposals are handled in the order they arrived; decided ones show the latest first.
  const filtered = all
    .filter(
      (item) =>
        item.status === tab &&
        (type === 'all' || item.action === type) &&
        (sender === 'all' || String(item.proposerId) === sender) &&
        (!words.length ||
          words.every((word) =>
            foldVietnamese(
              `${item.title} ${item.description ?? ''} ${item.action === 'PATCH_MEMBER' && item.targetId ? nameOf(item.targetId) : ''} ${names.nameOf(item.proposerId).name}`,
            ).includes(word),
          )),
    )
    .sort((a, b) => (tab === 'PENDING' ? a.id - b.id : b.id - a.id));
  const confirmed =
    reviewed &&
    !proposals.isFetching &&
    all.some(
      (item) =>
        item.id === reviewed.proposal.id &&
        item.status === reviewed.proposal.status &&
        item.version >= reviewed.proposal.version,
    )
      ? { key: String(reviewed.proposal.id), revision: reviewed.revision }
      : undefined;
  const listMotion = useListMotion<HTMLDivElement>({
    scopeKey: `${userId}:${clanId}:${treeId}`,
    revision: filtered.map((item) => String(item.id)).join(','),
    enabled: proposals.isSuccess,
    pending: proposals.isFetching,
    confirmed,
  });
  useEffect(() => {
    if (!reviewed) return;
    // The saved row can leave the pending tab. Focus a stable control after the dialog's
    // opener restoration, so a delayed list refresh cannot strand focus on the body.
    const frame = requestAnimationFrame(() => activeTab.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [reviewed]);
  useEffect(() => {
    if (!proposals.isError) return;
    setChosen(null);
    setFeedback('');
    setReviewed(null);
  }, [proposals.isError]);
  useEffect(() => {
    if (!requested || !all.length) return;
    const found = all.find((item) => item.id === requested);
    if (found && found.status !== 'CANCELLED') setTab(found.status as Tab);
    const timer = window.setTimeout(
      () =>
        document
          .getElementById(`proposal-${requested}`)
          ?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [requested, all]);
  const hasFilters = Boolean(search || type !== 'all' || sender !== 'all');
  return (
    <div className="administration-page">
      <ApiAdminHeader
        title="Trung tâm xử lý"
        description="Đối chiếu thông tin, quan hệ gia đình và lý do trước khi cập nhật vào gia phả."
      />
      <div className="api-approvals-bar">
        <ProcessingTabs
          section="proposals"
          proposalCount={
            proposals.isError ? '—' : all.filter((item) => item.status === 'PENDING').length
          }
          reportCount={reportCount}
        />
        <div
          ref={tabGlide.ref}
          className="admin-status-tabs api-approvals-status-tabs"
          role="tablist"
          aria-label="Trạng thái phê duyệt"
        >
          {tabs.map(({ value, label }) => (
            <button
              key={value}
              ref={tab === value ? activeTab : undefined}
              type="button"
              role="tab"
              aria-selected={tab === value}
              className={tab === value ? 'active' : ''}
              onClick={() => setTab(value)}
            >
              {label}
              <span>
                {proposals.isError ? '—' : all.filter((item) => item.status === value).length}
              </span>
            </button>
          ))}
          {tabGlide.pill}
        </div>
      </div>
      {feedback && !proposals.isError && (
        <p key={feedback} className="admin-feedback" role="status">
          <SavedMark size={18} /> {feedback}
        </p>
      )}
      <section className="card admin-filter-bar">
        <label className="admin-search">
          <Search size={18} />
          <input
            className="input"
            aria-label="Tìm đề xuất"
            placeholder="Tìm theo tên hồ sơ, người gửi hoặc nội dung…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <select
          className="select"
          aria-label="Loại đề xuất"
          value={type}
          onChange={(event) => setType(event.target.value)}
        >
          <option value="all">Loại: Tất cả</option>
          {Object.entries(proposalActionLabels).map(([key, value]) => (
            <option key={key} value={key}>
              {value}
            </option>
          ))}
        </select>
        <select
          className="select"
          aria-label="Người gửi"
          value={sender}
          onChange={(event) => setSender(event.target.value)}
        >
          <option value="all">Người gửi: Tất cả</option>
          {senders.map((id) => (
            <option key={id} value={id}>
              {names.nameOf(id).name}
            </option>
          ))}
        </select>
        <button
          className="button button-ghost"
          type="button"
          onClick={() => {
            setSearch('');
            setType('all');
            setSender('all');
          }}
        >
          Đặt lại
        </button>
      </section>
      <div
        ref={listMotion}
        className="admin-proposal-list"
        role="tabpanel"
        aria-busy={proposals.isFetching}
        data-approval-results
      >
        {proposals.isPending ? (
          <WorkspaceSkeleton rows={3} label="Đang tải đề xuất…" variant="cards" />
        ) : proposals.isError ? (
          <WorkspaceProblem
            error={proposals.error}
            scope="đề xuất"
            retry={() => void proposals.refetch()}
          />
        ) : filtered.length ? (
          filtered.map((proposal) => (
            <ProposalCard
              key={proposal.id}
              treeId={treeId}
              proposal={proposal}
              focused={proposal.id === requested}
              senderName={names.nameOf(proposal.proposerId).name}
              nameOf={nameOf}
              genderOf={genderOf}
              archived={(id) => facts.facts?.byId.get(id)?.archived === true}
              onDecide={setChosen}
            />
          ))
        ) : (
          <section className="card">
            <EmptyState
              title={
                hasFilters
                  ? 'Không có đề xuất phù hợp'
                  : tab === 'PENDING'
                    ? 'Không có đề xuất đang chờ'
                    : 'Chưa có đề xuất ở trạng thái này'
              }
              description={
                hasFilters
                  ? 'Thử từ khóa khác hoặc đặt lại bộ lọc.'
                  : 'Khi thành viên gửi đề xuất sửa hồ sơ hoặc thêm quan hệ, đề xuất sẽ xuất hiện ở đây.'
              }
              action={
                <Link className="button button-secondary" to="/members">
                  Xem thành viên
                </Link>
              }
            />
          </section>
        )}
        {proposals.hasNextPage && (
          <div className="inline-actions" style={{ justifyContent: 'center', marginTop: 12 }}>
            <button
              type="button"
              className="button button-secondary"
              disabled={proposals.isFetchingNextPage}
              onClick={() => void proposals.fetchNextPage()}
            >
              {proposals.isFetchingNextPage ? 'Đang tải thêm…' : 'Tải thêm đề xuất'}
            </button>
          </div>
        )}
      </div>
      {chosen && !proposals.isError && (
        <DecisionDialog
          treeId={treeId}
          chosen={chosen}
          onClose={() => setChosen(null)}
          onReload={() => {
            setChosen(null);
            void proposals.refetch();
            refresh();
          }}
          onDone={(result, text) => {
            setChosen(null);
            setFeedback(text);
            setReviewed((current) => ({
              proposal: result,
              revision: (current?.revision ?? 0) + 1,
            }));
            void proposals.refetch();
            refresh();
          }}
        />
      )}
    </div>
  );
}

function Comparison({ changes, current }: { changes: FieldChange[]; current: boolean }) {
  if (!changes.length) return null;
  if (!current)
    return (
      <div className="admin-comparison api-comparison-single">
        <section>
          <h3>
            <CheckCircle2 size={17} />
            Nội dung đề xuất
          </h3>
          {changes.map((field) => (
            <p key={field.key}>
              <span>{field.label}</span>
              <strong>{field.after}</strong>
            </p>
          ))}
        </section>
      </div>
    );
  return (
    <div className="admin-comparison">
      <section>
        <h3>
          <HistoryIcon size={17} />
          Thông tin hiện tại
        </h3>
        {changes.map((field) => (
          <p key={field.key}>
            <span>{field.label}</span>
            <strong>{field.before}</strong>
          </p>
        ))}
      </section>
      <section>
        <h3>
          <CheckCircle2 size={17} />
          Thông tin đề xuất
        </h3>
        {changes.map((field) => (
          <p key={field.key} className={field.changed ? 'admin-field-changed' : ''}>
            <span>{field.label}</span>
            <strong>{field.after}</strong>
          </p>
        ))}
      </section>
    </div>
  );
}

function RelationProposalDetails({
  sentence,
  facts,
  action,
  nameOf,
}: {
  sentence: string;
  facts: Record<string, unknown>;
  action: NativeProposal['action'];
  nameOf: (id: number) => string;
}) {
  const person = (value: unknown) => {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? nameOf(id) : 'Chưa xác định';
  };
  const relationshipType =
    facts.relationshipType === 'PARENT_CHILD'
      ? 'Cha/mẹ – con'
      : facts.relationshipType === 'SPOUSE'
        ? 'Vợ chồng'
        : facts.relationshipType === 'PARTNER'
          ? 'Bạn đời'
          : 'Quan hệ khác';
  const parentRole =
    facts.parentRole === 'MOTHER' ? 'Mẹ' : facts.parentRole === 'FATHER' ? 'Cha' : undefined;
  const parentageKind =
    facts.parentageKind === 'ADOPTIVE'
      ? 'Cha mẹ nuôi'
      : facts.parentageKind === 'LEGAL'
        ? 'Theo pháp lý'
        : facts.parentageKind === 'BIOLOGICAL'
          ? 'Ruột thịt'
          : undefined;
  const partnershipState = facts.partnershipState
    ? (partnershipTexts[String(facts.partnershipState)] ?? String(facts.partnershipState))
    : undefined;
  const rows = [
    ['Thao tác', action === 'CREATE_RELATIONSHIP' ? 'Thêm quan hệ' : 'Sửa quan hệ'],
    ['Người thứ nhất', person(facts.fromMemberId)],
    ['Người thứ hai', person(facts.toMemberId)],
    ['Loại quan hệ', relationshipType],
    ...(parentRole ? [['Vai trò', parentRole] as const] : []),
    ...(parentageKind ? [['Hình thức', parentageKind] as const] : []),
    ...(partnershipState ? [['Trạng thái', partnershipState] as const] : []),
    ...(facts.sourceNote ? [['Nguồn', String(facts.sourceNote)] as const] : []),
  ];
  return (
    <div className="api-relation-proposal" aria-label="Chi tiết thay đổi quan hệ">
      <strong>{sentence}</strong>
      <div className="api-relation-details">
        <h3>Chi tiết thay đổi</h3>
        <dl>
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

function ProposalCard({
  treeId,
  proposal,
  focused,
  senderName,
  nameOf,
  genderOf,
  archived,
  onDecide,
}: {
  treeId: number;
  proposal: NativeProposal;
  focused: boolean;
  senderName: string;
  nameOf: (id: number) => string;
  genderOf: (id: number) => string | null | undefined;
  archived: (id: number) => boolean;
  onDecide: (chosen: Chosen) => void;
}) {
  const { userId } = useActiveClan();
  const pending = proposal.status === 'PENDING';
  const detail = useProposalDetail(treeId, proposal);
  const payload = parsePayload(detail.data?.payloadJson);
  const memberTarget =
    proposal.action === 'PATCH_MEMBER' ? (proposal.targetId ?? undefined) : undefined;
  const member = useMemberProfile(treeId, pending ? memberTarget : undefined);
  const relationship = useQuery({
    queryKey: ['api', userId, 'relationship', treeId, proposal.targetId],
    queryFn: ({ signal }) => genealogyRepository.relationship(treeId, proposal.targetId!, signal),
    enabled: proposal.action === 'PATCH_RELATIONSHIP' && Boolean(proposal.targetId),
    retry: false,
  });
  const relation = proposal.action !== 'PATCH_MEMBER';
  const relationFacts =
    proposal.action === 'PATCH_RELATIONSHIP'
      ? relationship.data && { ...relationship.data, ...(payload ?? {}) }
      : proposal.action === 'CREATE_RELATIONSHIP'
        ? payload
        : null;
  const focusId =
    memberTarget ?? (relationFacts?.toMemberId ? Number(relationFacts.toMemberId) : undefined);
  const archivedTarget =
    member.data?.archived ||
    (memberTarget && archived(memberTarget)) ||
    (relationFacts &&
      [relationFacts.fromMemberId, relationFacts.toMemberId].some((id) => archived(Number(id))));
  const target = focusId ? nameOf(focusId) : proposal.title;
  const sentence = relationFacts ? relationSentence(relationFacts, nameOf, genderOf) : undefined;
  const changes = !payload
    ? []
    : proposal.action === 'PATCH_MEMBER'
      ? fieldChanges(pending ? member.data : undefined, payload)
      : proposal.action === 'PATCH_RELATIONSHIP'
        ? fieldChanges(pending ? relationship.data : undefined, payload)
        : [];
  const stale =
    pending &&
    staleAgainst(proposal.action === 'PATCH_MEMBER' ? member.data : relationship.data, payload);
  return (
    <article
      id={`proposal-${proposal.id}`}
      data-list-key={String(proposal.id)}
      className={`card admin-proposal ${focused ? 'admin-proposal-focused' : ''}`}
    >
      <header>
        {focusId ? (
          <PersonPortrait name={target} />
        ) : (
          <span className="api-proposal-icon" aria-hidden="true">
            <GitCompareArrows size={19} />
          </span>
        )}
        <div>
          <h2>{target}</h2>
          <div className="inline-actions">
            <Badge tone="neutral">{proposalActionLabels[proposal.action ?? ''] ?? 'Đề xuất'}</Badge>
            <Badge tone={relation ? 'gold' : 'neutral'}>
              {relation ? 'Ảnh hưởng cây gia phả' : 'Thông tin hồ sơ'}
            </Badge>
          </div>
          <p>
            {proposal.title} • Người gửi: {senderName}
          </p>
        </div>
        <Badge tone={pending ? 'gold' : proposal.status === 'APPROVED' ? 'green' : 'neutral'}>
          {statusTexts[proposal.status] ?? 'Đề xuất'}
        </Badge>
      </header>
      {proposal.description && (
        <p className="admin-proposal-description">“{proposal.description}”</p>
      )}
      {detail.isPending ? (
        <WorkspaceSkeleton rows={1} label="Đang tải nội dung đề xuất…" />
      ) : detail.isError ? (
        <WorkspaceProblem
          error={detail.error}
          scope="nội dung đề xuất"
          compact
          retry={() => void detail.refetch()}
        />
      ) : !payload ? (
        <p className="muted">Đề xuất này không kèm nội dung thay đổi.</p>
      ) : null}
      {relation && pending && (
        <div className="admin-warning">
          <GitCompareArrows size={18} />
          <p>
            Thay đổi này liên quan đến quan hệ trong cây. Hãy kiểm tra người liên quan và nguồn
            thông tin trước khi duyệt.
          </p>
        </div>
      )}
      {stale && (
        <div className="admin-warning api-stale-warning">
          <AlertTriangle size={18} />
          <p>
            {proposal.action === 'PATCH_MEMBER' ? 'Hồ sơ' : 'Quan hệ'} đã được sửa sau khi đề xuất
            này được gửi. Nếu không duyệt được, hãy chọn “Yêu cầu bổ sung” để người gửi cập nhật lại
            theo thông tin mới.
          </p>
        </div>
      )}
      {sentence && (
        <RelationProposalDetails
          sentence={sentence}
          facts={relationFacts ?? {}}
          action={proposal.action}
          nameOf={nameOf}
        />
      )}
      {proposal.action === 'PATCH_MEMBER' && pending && member.isError ? (
        <WorkspaceProblem
          error={member.error}
          scope="hồ sơ hiện tại"
          compact
          retry={() => void member.refetch()}
        />
      ) : (
        <Comparison changes={changes} current={pending} />
      )}
      <footer>
        <div>
          {focusId && (
            <Link className="text-link" to={`/members/${focusId}`}>
              Xem hồ sơ liên quan →
            </Link>
          )}
          {relation && focusId && (
            <Link className="text-link" to={`/tree?focus=${focusId}`}>
              Xem trên cây gia phả →
            </Link>
          )}
        </div>
        {pending ? (
          <div className="inline-actions">
            {Boolean(archivedTarget) && (
              <p role="status">Hồ sơ đã lưu trữ. Khôi phục hồ sơ trước khi phê duyệt.</p>
            )}
            <button
              className="button button-ghost"
              type="button"
              onClick={() =>
                onDecide({ proposal, decision: 'REQUEST_CHANGES', target, summary: sentence })
              }
            >
              <RotateCcw size={16} />
              Yêu cầu bổ sung
            </button>
            <button
              className="button admin-button-reject"
              type="button"
              onClick={() =>
                onDecide({ proposal, decision: 'REJECTED', target, summary: sentence })
              }
            >
              <XCircle size={17} />
              Từ chối
            </button>
            <button
              className="button button-primary"
              type="button"
              disabled={
                !detail.isSuccess ||
                Boolean(archivedTarget) ||
                Boolean(memberTarget && (!member.isSuccess || member.isFetching)) ||
                (proposal.action === 'PATCH_RELATIONSHIP' && !relationship.isSuccess)
              }
              onClick={() =>
                onDecide({ proposal, decision: 'APPROVED', target, summary: sentence })
              }
            >
              <Check size={17} />
              Phê duyệt
            </button>
          </div>
        ) : (
          <p className="admin-review-note">
            <strong>
              {proposal.status === 'APPROVED'
                ? 'Đã duyệt và áp dụng vào gia phả'
                : proposal.status === 'REJECTED'
                  ? 'Đã từ chối, gia phả giữ nguyên'
                  : proposal.status === 'DRAFT'
                    ? 'Đã trả lại để người gửi bổ sung'
                    : 'Đề xuất đã được hủy'}
            </strong>
          </p>
        )}
      </footer>
    </article>
  );
}

function DecisionDialog({
  treeId,
  chosen,
  onClose,
  onReload,
  onDone,
}: {
  treeId: number;
  chosen: Chosen;
  onClose: () => void;
  onReload: () => void;
  onDone: (result: NativeProposal, text: string) => void;
}) {
  const { proposal, decision, target, summary } = chosen;
  const [comment, setComment] = useState(
    decision === 'APPROVED' ? 'Đã đối chiếu và đồng ý cập nhật.' : '',
  );
  const [confirmed, setConfirmed] = useState(false);
  const review = useMutation({
    mutationFn: async () => {
      const result = await genealogyRepository.review(
        treeId,
        proposal.id,
        proposal.version,
        decision,
        comment.trim(),
      );
      const expectedStatus = decision === 'REQUEST_CHANGES' ? 'DRAFT' : decision;
      if (result.treeId !== treeId || result.id !== proposal.id || result.status !== expectedStatus)
        throw new Error('Kết quả xử lý chưa khớp đề xuất đang xem. Hãy tải lại danh sách.');
      return result;
    },
    onSuccess: (result) =>
      onDone(
        result,
        result.status === 'APPROVED'
          ? `Đã duyệt đề xuất cho ${target}; thay đổi đã được cập nhật vào gia phả.`
          : result.status === 'REJECTED'
            ? `Đã từ chối đề xuất cho ${target}. Gia phả giữ nguyên.`
            : `Đã trả lại đề xuất cho ${target} để người gửi bổ sung.`,
      ),
  });
  const minimum = decision === 'APPROVED' ? 1 : 10;
  const code = review.error instanceof ApiError ? review.error.errorCode : undefined;
  const conflict = Boolean(
    code && (code.endsWith('VERSION_CONFLICT') || code === 'PROPOSAL_NOT_PENDING'),
  );
  return (
    <AdminDialog
      busy={review.isPending}
      title={
        decision === 'APPROVED'
          ? 'Xác nhận phê duyệt'
          : decision === 'REJECTED'
            ? 'Từ chối đề xuất'
            : 'Yêu cầu bổ sung'
      }
      onClose={onClose}
    >
      <div className="api-decision-summary">
        <strong>{target}</strong>
        <span>{summary ?? proposal.title}</span>
      </div>
      <p className="muted">
        {decision === 'APPROVED'
          ? 'Khi duyệt, thay đổi được cập nhật ngay vào gia phả và ghi vào lịch sử hoạt động.'
          : decision === 'REJECTED'
            ? 'Đề xuất sẽ đóng lại; dữ liệu gia phả giữ nguyên.'
            : 'Đề xuất được trả lại người gửi; họ gửi một đề xuất mới sau khi bổ sung.'}
      </p>
      <form
        className="admin-form"
        onSubmit={(event) => {
          event.preventDefault();
          review.mutate();
        }}
      >
        {decision !== 'APPROVED' && (
          <div className="admin-reason-suggestions">
            {[
              'Thiếu nguồn minh chứng',
              'Thông tin chưa chính xác',
              'Có hồ sơ trùng',
              'Quan hệ chưa được xác nhận',
            ].map((suggestion) => (
              <button
                type="button"
                key={suggestion}
                disabled={review.isPending}
                onClick={() =>
                  setComment((current) =>
                    current ? `${current}; ${suggestion.toLocaleLowerCase('vi')}` : suggestion,
                  )
                }
              >
                + {suggestion}
              </button>
            ))}
          </div>
        )}
        <label className="field">
          {decision === 'APPROVED' ? 'Ghi chú đối chiếu' : `Lý do (ít nhất ${minimum} ký tự)`}
          <textarea
            className="textarea"
            value={comment}
            maxLength={2000}
            disabled={review.isPending}
            onChange={(event) => setComment(event.target.value)}
          />
        </label>
        {/* Round 7, P1-5: the server does not hand the review note back to the sender yet. */}
        {decision !== 'APPROVED' && (
          <p className="muted">Người gửi chưa xem được lý do này ở bản hiện tại.</p>
        )}
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={review.isPending}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          <span>Tôi đã xem nội dung đề xuất và đối chiếu với hồ sơ hiện tại.</span>
        </label>
        {review.isError && (
          <WorkspaceProblem
            error={review.error}
            scope="đề xuất"
            compact
            title={conflict ? 'Chưa thể áp dụng đề xuất' : undefined}
            description={
              code === 'PROPOSAL_NOT_PENDING'
                ? 'Đề xuất này vừa được xử lý. Hãy tải lại danh sách.'
                : conflict
                  ? 'Hồ sơ hoặc đề xuất đã thay đổi sau khi gửi. Hãy tải lại; nếu hồ sơ đã được sửa, chọn “Yêu cầu bổ sung” để người gửi cập nhật lại.'
                  : undefined
            }
          />
        )}
        <div className="admin-footer-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={review.isPending}
            onClick={onClose}
          >
            Hủy bỏ
          </button>
          {conflict ? (
            <button type="button" className="button button-primary" onClick={onReload}>
              <RefreshCw size={16} aria-hidden="true" />
              Tải lại danh sách
            </button>
          ) : (
            <button
              type="submit"
              className={`button ${decision === 'APPROVED' ? 'button-primary' : 'admin-button-reject'}`}
              disabled={review.isPending || !confirmed || comment.trim().length < minimum}
            >
              {review.isPending
                ? 'Đang xử lý…'
                : decision === 'APPROVED'
                  ? 'Xác nhận phê duyệt'
                  : decision === 'REJECTED'
                    ? 'Xác nhận từ chối'
                    : 'Trả lại để bổ sung'}
            </button>
          )}
        </div>
      </form>
    </AdminDialog>
  );
}
