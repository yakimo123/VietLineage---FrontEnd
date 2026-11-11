import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { UseQueryResult } from '@tanstack/react-query';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpenText,
  CheckCheck,
  CircleAlert,
  ClipboardList,
  Clock3,
  FilePenLine,
  Flag,
  Globe2,
  Hourglass,
  LockKeyhole,
  Network,
  Plus,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Avatar, Badge, EmptyState, PageHeading, SavedMark } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { useListMotion } from '@/shared/lib/list-motion';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import { foldVietnamese } from '@/features/backend-members/MemberPicker';
import { useMemberProfile, useTreeFacts } from '@/features/backend-members/queries';
import { proposalActionLabels, type NativeProposal } from '@/features/backend-genealogy/model';
import { useProposalDetail } from '@/features/backend-admin/queries';
import {
  fieldChanges,
  parsePayload,
  relationSentence,
} from '@/features/backend-admin/proposal-view';
import type { ReportDetail } from '../model';
import { useMyReports, useReportDetails, useReportQueue, useTreeProposals } from './queries';
import {
  availabilityNote,
  isOpen,
  outcomeTexts,
  reasonTexts,
  statusTexts,
  statusTones,
  targetTexts,
  type Availability,
  type ReportStatus,
  type ReportTarget,
} from './report-text';
import { ReportDialog, ReviewDialog } from './ReportDialogs';
import '@/features/requests/requests.css';
import '@/features/backend-members/api-members.css';
import './api-requests.css';

type Tab = 'mine' | 'proposals' | 'queue';
type Facts = ReturnType<typeof useTreeFacts>['facts'];
type Receipt = {
  id: number;
  version: number;
  status: ReportStatus;
  submittedAt: string;
  updatedAt: string;
  reviewAvailability: Availability;
  outcomeCode?: string | null;
};

const proposalStatus: Record<string, { text: string; tone: 'gold' | 'green' | 'neutral' }> = {
  PENDING: { text: 'Chờ duyệt', tone: 'gold' },
  APPROVED: { text: 'Đã duyệt', tone: 'green' },
  REJECTED: { text: 'Chưa chấp nhận', tone: 'neutral' },
  DRAFT: { text: 'Cần bổ sung', tone: 'gold' },
  CANCELLED: { text: 'Đã hủy', tone: 'neutral' },
};
const proposalOutcome: Record<string, string> = {
  APPROVED: 'Quản trị viên đã duyệt; gia phả đã được cập nhật theo đề xuất.',
  REJECTED: 'Quản trị viên chưa chấp nhận đề xuất này.',
  DRAFT: 'Quản trị viên đề nghị bổ sung. Hãy gửi đề xuất mới với thông tin đầy đủ hơn.',
  CANCELLED: 'Đề xuất đã được hủy.',
};
const when = (value?: string | null) => formatServerDateTime(value) ?? 'chưa rõ thời gian';

/** Who or what a report is about, in words and with a link when the page exists. */
function subjectOf(target: ReportTarget | null | undefined, facts: Facts, treeId?: number) {
  if (!target) return { title: 'Nội dung đã gửi', icon: Flag, href: undefined, person: undefined };
  if (target.type === 'FAMILY_MEMBER') {
    const person = target.treeId === treeId ? facts?.byId.get(target.memberId) : undefined;
    return {
      title: person?.fullName ?? 'Hồ sơ trong gia phả',
      icon: Flag,
      href: person ? `/members/${target.memberId}` : undefined,
      person: person?.fullName,
    };
  }
  if (target.type === 'FAMILY_RELATIONSHIP') {
    const edge =
      target.treeId === treeId
        ? facts?.graph.edges.find((item) => item.id === target.relationshipId)
        : undefined;
    const title = edge
      ? relationSentence(
          {
            fromMemberId: edge.fromMemberId,
            toMemberId: edge.toMemberId,
            relationshipType: edge.type,
            parentRole: edge.role,
            parentageKind: edge.kind,
            partnershipState: edge.partnershipState,
          },
          (id) => facts?.byId.get(id)?.fullName ?? 'Người trong cây',
          (id) => facts?.byId.get(id)?.gender,
        )
      : 'Một quan hệ trong gia phả';
    return { title, icon: Network, href: '/relationships', person: undefined };
  }
  if (target.type === 'POST')
    return {
      title: 'Bài viết trên trang dòng họ',
      icon: BookOpenText,
      href: `/website?post=${encodeURIComponent(target.postSlug)}`,
      person: undefined,
    };
  return { title: 'Trang dòng họ', icon: Globe2, href: '/website', person: undefined };
}

function Subject({
  target,
  facts,
  treeId,
  line,
  hidden = false,
}: {
  target: ReportTarget | null | undefined;
  facts: Facts;
  treeId?: number;
  line: string;
  /** The owner may not read this report: name nothing about its subject. */
  hidden?: boolean;
}) {
  const subject = hidden
    ? { title: 'Nội dung được giữ kín', icon: LockKeyhole, href: undefined, person: undefined }
    : subjectOf(target, facts, treeId);
  const Icon = subject.icon;
  return (
    <div className="requests-subject">
      {subject.person ? (
        <Avatar name={subject.person} />
      ) : (
        <span className="api-request-icon" aria-hidden="true">
          <Icon size={19} />
        </span>
      )}
      <div>
        <h3>{subject.href ? <Link to={subject.href}>{subject.title}</Link> : subject.title}</h3>
        <p>{line}</p>
      </div>
    </div>
  );
}

function WaitingNote({ text }: { text: string }) {
  return (
    <p className="api-request-waiting">
      <Hourglass size={15} aria-hidden="true" />
      <span>{text}</span>
    </p>
  );
}

function MyReportCard({
  report,
  detail,
  facts,
  treeId,
}: {
  report: Receipt;
  detail: UseQueryResult<ReportDetail> | undefined;
  facts: Facts;
  treeId?: number;
}) {
  const content = detail?.data?.submittedContent;
  const note = isOpen(report.status)
    ? availabilityNote(report.reviewAvailability, 'reporter')
    : null;
  return (
    <article className="card requests-report" data-list-key={`report:${report.id}`}>
      <div className="requests-card-top">
        <span className="requests-category">
          <Flag size={14} aria-hidden="true" />
          Phản ánh{content ? ` · ${targetTexts[content.target.type]}` : ''}
        </span>
        <Badge tone={statusTones[report.status]}>{statusTexts[report.status]}</Badge>
      </div>
      <Subject
        target={content?.target}
        facts={facts}
        treeId={treeId}
        line={`Bạn đã gửi · ${when(report.submittedAt)}`}
      />
      {detail?.isPending ? (
        <p className="requests-report-reason muted">Đang tải nội dung…</p>
      ) : content ? (
        <p className="requests-report-reason">
          <b>{reasonTexts[content.reasonCode] ?? 'Phản ánh'}.</b> {content.description}
        </p>
      ) : (
        <p className="requests-report-reason muted">
          Nội dung đã gửi không còn hiển thị vì phần được phản ánh đã thay đổi hoặc bị ẩn.
        </p>
      )}
      {report.outcomeCode && (
        <div className="requests-outcome">
          <CheckCheck size={18} aria-hidden="true" />
          <div>
            <strong>Kết quả xem xét</strong>
            <p>{outcomeTexts[report.outcomeCode] ?? 'Đã có kết quả.'}</p>
            <small>Cập nhật {when(report.updatedAt)}</small>
          </div>
        </div>
      )}
      {note && <WaitingNote text={note} />}
      <div className="requests-card-footer">
        <span>Chỉ bạn và người xem xét thấy nội dung phản ánh.</span>
      </div>
    </article>
  );
}

function QueueCard({
  item,
  detail,
  facts,
  treeId,
  userId,
  onReview,
}: {
  item: Receipt & {
    contentAvailable: boolean;
    target?: ReportTarget | null;
    reasonCode?: string | null;
  };
  detail: UseQueryResult<ReportDetail> | undefined;
  facts: Facts;
  treeId?: number;
  userId: string;
  onReview: (report: ReportDetail, mode: 'start' | 'conclude') => void;
}) {
  const note = availabilityNote(item.reviewAvailability, 'owner');
  const content = detail?.data?.submittedContent;
  const reviewer = detail?.data?.review?.reviewerId;
  return (
    <article className="card requests-report" data-list-key={`report:${item.id}`}>
      <div className="requests-card-top">
        <span className="requests-category">
          <ShieldCheck size={14} aria-hidden="true" />
          Phản ánh về dòng họ{item.target ? ` · ${targetTexts[item.target.type]}` : ''}
        </span>
        <Badge tone={statusTones[item.status]}>{statusTexts[item.status]}</Badge>
      </div>
      <Subject
        target={item.contentAvailable ? item.target : null}
        hidden={!item.contentAvailable}
        facts={facts}
        treeId={treeId}
        line={`Nhận lúc ${when(item.submittedAt)}`}
      />
      {item.contentAvailable && (
        <p className="requests-report-reason">
          <b>{reasonTexts[item.reasonCode ?? ''] ?? 'Phản ánh'}.</b>{' '}
          {content?.description ?? (detail?.isPending ? 'Đang tải nội dung…' : '')}
        </p>
      )}
      {item.outcomeCode && (
        <div className="requests-outcome">
          <CheckCheck size={18} aria-hidden="true" />
          <div>
            <strong>Kết luận</strong>
            <p>{outcomeTexts[item.outcomeCode] ?? 'Đã có kết luận.'}</p>
            {detail?.data?.review?.note && <small>{detail.data.review.note}</small>}
          </div>
        </div>
      )}
      {note && isOpen(item.status) && <WaitingNote text={note} />}
      <div className="requests-card-footer">
        <span>Cập nhật {when(item.updatedAt)}</span>
        {item.reviewAvailability === 'AVAILABLE' && detail?.data && (
          <div className="inline-actions">
            {item.status === 'PENDING' && (
              <button
                type="button"
                className="button button-primary"
                onClick={() => onReview(detail.data!, 'start')}
              >
                Nhận xem xét
              </button>
            )}
            {item.status === 'REVIEWING' && String(reviewer) === userId && (
              <button
                type="button"
                className="button button-primary"
                onClick={() => onReview(detail.data!, 'conclude')}
              >
                Kết luận
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

function ProposalCard({
  proposal,
  treeId,
  facts,
}: {
  proposal: NativeProposal;
  treeId: number;
  facts: Facts;
}) {
  const detail = useProposalDetail(treeId, proposal);
  const payload = parsePayload(detail.data?.payloadJson);
  const memberTarget =
    proposal.action === 'PATCH_MEMBER' ? (proposal.targetId ?? undefined) : undefined;
  const profile = useMemberProfile(
    proposal.status === 'PENDING' && memberTarget ? treeId : undefined,
    memberTarget,
  );
  const status = proposalStatus[proposal.status] ?? proposalStatus.PENDING!;
  const nameOf = (id: number) => facts?.byId.get(id)?.fullName ?? 'Người trong cây';
  const genderOf = (id: number) => facts?.byId.get(id)?.gender;
  const edge =
    proposal.action === 'PATCH_RELATIONSHIP'
      ? facts?.graph.edges.find((item) => item.id === proposal.targetId)
      : undefined;
  const subject =
    proposal.action === 'PATCH_MEMBER'
      ? nameOf(proposal.targetId ?? 0)
      : proposal.action === 'CREATE_RELATIONSHIP' && payload
        ? relationSentence(payload, nameOf, genderOf)
        : edge
          ? relationSentence(
              {
                fromMemberId: edge.fromMemberId,
                toMemberId: edge.toMemberId,
                relationshipType: edge.type,
                parentRole: edge.role,
                parentageKind: edge.kind,
                partnershipState: edge.partnershipState,
              },
              nameOf,
              genderOf,
            )
          : proposal.title;
  const pendingProfile = proposal.status === 'PENDING' && memberTarget;
  const rows = payload
    ? fieldChanges(pendingProfile ? profile.data : undefined, payload, nameOf).filter(
        (row) => !pendingProfile || row.changed || !profile.data,
      )
    : [];
  return (
    <article className="card requests-report" data-list-key={`proposal:${proposal.id}`}>
      <div className="requests-card-top">
        <span className="requests-category">
          <FilePenLine size={14} aria-hidden="true" />
          Đề xuất · {proposalActionLabels[proposal.action ?? ''] ?? 'Chỉnh sửa gia phả'}
        </span>
        <Badge tone={status.tone}>{status.text}</Badge>
      </div>
      <h3>{memberTarget ? <Link to={`/members/${memberTarget}`}>{subject}</Link> : subject}</h3>
      <p className="requests-proposal-date">{proposal.title}</p>
      {proposal.description && <p className="requests-report-reason">{proposal.description}</p>}
      {rows.length > 0 && (
        <details className="requests-proposal-diff">
          <summary>
            {pendingProfile ? 'Đối chiếu hiện tại và đề xuất' : 'Nội dung đã đề xuất'} (
            {rows.length} mục)
          </summary>
          <div className="requests-table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Thông tin</th>
                  {pendingProfile && <th scope="col">Hiện tại</th>}
                  <th scope="col">Đề xuất</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">{row.label}</th>
                    {pendingProfile && <td>{row.before}</td>}
                    <td>{row.after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {proposalOutcome[proposal.status] && (
        <div className="requests-outcome">
          <ShieldCheck size={18} aria-hidden="true" />
          <div>
            <strong>Kết quả</strong>
            <p>{proposalOutcome[proposal.status]}</p>
          </div>
        </div>
      )}
      <div className="requests-card-footer">
        <span>Chỉ bạn và quản trị viên dòng họ thấy đề xuất này.</span>
        {memberTarget && (
          <Link className="button button-secondary" to={`/members/${memberTarget}`}>
            Xem hồ sơ
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        )}
      </div>
    </article>
  );
}

export function ApiRequestsPage() {
  const { clanId, isOwner, userId, tree } = useActiveClan();
  const owner = isOwner === true;
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const memberParam = Number(params.get('member')) || null;
  // The tab lives in the address (?tab=proposals|queue) so links and reloads open the same view.
  const tabParam = params.get('tab');
  const tab: Tab = tabParam === 'proposals' || tabParam === 'queue' ? tabParam : 'mine';
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(Boolean(memberParam));
  const [review, setReview] = useState<{ report: ReportDetail; mode: 'start' | 'conclude' } | null>(
    null,
  );
  const [notice, setNotice] = useState('');
  const scopeKey = `${userId}:${clanId}:${tree?.id ?? ''}`;
  const [confirmed, setConfirmed] = useState<{
    key: string;
    revision: number;
    scopeKey: string;
    tab: Tab;
  }>();
  const [channelClosed, setChannelClosed] = useState(false);
  const facts = useTreeFacts(tree?.id).facts;
  const mine = useMyReports();
  const myReports = useMemo(
    () => mine.data?.pages.flatMap((page) => page.content) ?? [],
    [mine.data],
  );
  const myDetails = useReportDetails(myReports);
  const queue = useReportQueue(clanId, owner);
  const queueItems = useMemo(
    () => queue.data?.pages.flatMap((page) => page.content) ?? [],
    [queue.data],
  );
  const queueDetails = useReportDetails(
    owner ? queueItems.filter((item) => item.contentAvailable) : [],
    clanId,
  );
  const proposals = useTreeProposals(tree?.id);
  const myProposals = (proposals.data?.content ?? []).filter(
    (proposal) => String(proposal.proposerId) === userId,
  );
  const activeTab: Tab = tab === 'queue' && !owner ? 'mine' : tab;
  const tabGlide = useGlide<HTMLDivElement>(activeTab);

  const words = foldVietnamese(search);
  const matches = (text: string) => !words || foldVietnamese(text).includes(words);
  const textOfReport = (target: ReportTarget | null | undefined, description = '') =>
    `${subjectOf(target, facts, tree?.id).title} ${description}`;
  const shownMine = myReports.filter((report) => {
    const content = myDetails.get(report.id)?.data?.submittedContent;
    return (
      (status === 'all' || report.status === status) &&
      matches(textOfReport(content?.target, content?.description))
    );
  });
  const shownQueue = queueItems.filter(
    (item) =>
      (status === 'all' || item.status === status) &&
      matches(
        textOfReport(item.target, queueDetails.get(item.id)?.data?.submittedContent?.description),
      ),
  );
  const shownProposals = myProposals.filter(
    (proposal) =>
      (status === 'all' || proposal.status === status) &&
      matches(
        `${proposal.title} ${proposal.description ?? ''} ${facts?.byId.get(proposal.targetId ?? 0)?.fullName ?? ''}`,
      ),
  );
  const activeQuery = activeTab === 'mine' ? mine : activeTab === 'queue' ? queue : proposals;
  const shown =
    activeTab === 'mine' ? shownMine : activeTab === 'queue' ? shownQueue : shownProposals;
  const resultsRef = useListMotion<HTMLDivElement>({
    scopeKey,
    revision: shown.map((item) => item.id).join(','),
    layoutKey: `${activeTab}:${status}:${words}`,
    enabled: activeQuery.isSuccess && !activeQuery.isError,
    pending: activeQuery.isFetching,
    confirmed:
      confirmed?.scopeKey === scopeKey && confirmed.tab === activeTab ? confirmed : undefined,
  });
  const confirmReport = (reportId: number, resultTab: Tab) =>
    setConfirmed((current) => ({
      key: `report:${reportId}`,
      revision: (current?.revision ?? 0) + 1,
      scopeKey,
      tab: resultTab,
    }));

  const waitingMine =
    myReports.filter((report) => isOpen(report.status)).length +
    myProposals.filter((proposal) => proposal.status === 'PENDING').length;
  const answeredMine =
    myReports.filter((report) => !isOpen(report.status)).length +
    myProposals.filter((proposal) => proposal.status !== 'PENDING').length;
  const queueWaiting = queueItems.filter((item) => isOpen(item.status)).length;
  const metricsReady = mine.isSuccess && (!tree || proposals.isSuccess);

  const changeTab = (value: Tab) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === 'mine') next.delete('tab');
        else next.set('tab', value);
        return next;
      },
      { replace: true },
    );
    setStatus('all');
  };
  const closeCreate = () => {
    setCreating(false);
    if (memberParam)
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.delete('member');
          return next;
        },
        { replace: true },
      );
  };
  const refreshReports = () =>
    void queryClient.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === 'api' &&
        query.queryKey[1] === userId &&
        (query.queryKey[2] === 'reports' || query.queryKey[2] === 'report'),
    });

  const statusOptions =
    activeTab === 'proposals'
      ? Object.entries(proposalStatus).map(([value, item]) => [value, item.text] as const)
      : Object.entries(statusTexts);

  return (
    <div ref={resultsRef} className="requests-page api-requests-page">
      <PageHeading
        eyebrow="Cùng đối chiếu · Cùng gìn giữ"
        title="Yêu cầu & phản ánh"
        description="Theo dõi những đóng góp của bạn và kết quả xử lý, rõ người gửi và rõ người duyệt."
        actions={
          <button
            className="button button-primary"
            type="button"
            onClick={() => {
              setNotice('');
              setCreating(true);
            }}
          >
            <Plus size={18} aria-hidden="true" />
            Gửi phản ánh
          </button>
        }
      />
      {notice && (
        <div key={notice} className="api-request-notice" role="status">
          <SavedMark size={20} />
          <p>{notice}</p>
          <button
            type="button"
            className="button button-ghost"
            aria-label="Ẩn thông báo"
            onClick={() => setNotice('')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}
      <div className="requests-intro">
        <ShieldCheck size={23} aria-hidden="true" />
        <div>
          <strong>Hai cách đóng góp, hai luồng xử lý rõ ràng</strong>
          <p>
            <b>Phản ánh:</b> báo thông tin cần kiểm tra, không tự sửa hồ sơ.{' '}
            <b>Đề xuất chỉnh sửa:</b> có nội dung trước – sau, gia phả chỉ cập nhật khi quản trị
            viên duyệt.
          </p>
        </div>
      </div>
      <div className="requests-metrics">
        <div className="card" aria-busy={!metricsReady}>
          <span>
            <Clock3 size={19} aria-hidden="true" />
            Đóng góp đang chờ
          </span>
          <strong>{metricsReady ? waitingMine : '—'}</strong>
          <small>Phản ánh và đề xuất của bạn</small>
        </div>
        <div className="card" aria-busy={!metricsReady}>
          <span>
            <CheckCheck size={19} aria-hidden="true" />
            Đã có kết quả
          </span>
          <strong>{metricsReady ? answeredMine : '—'}</strong>
          <small>Xem kết quả trong từng mục</small>
        </div>
        <div
          className="card requests-metric-gold"
          aria-busy={owner ? queue.isPending : !metricsReady}
        >
          <span>
            <ClipboardList size={19} aria-hidden="true" />
            {owner ? 'Phản ánh về dòng họ' : 'Đề xuất của bạn'}
          </span>
          <strong>
            {owner
              ? queue.isSuccess
                ? queueWaiting
                : '—'
              : metricsReady
                ? myProposals.length
                : '—'}
          </strong>
          <small>
            {owner ? 'Đang chờ quản trị viên xem xét' : 'Gửi từ trang hồ sơ thành viên'}
          </small>
        </div>
      </div>
      <section className="card requests-workspace">
        <div ref={tabGlide.ref} className="requests-tabs" role="group" aria-label="Loại đóng góp">
          <button
            type="button"
            aria-pressed={activeTab === 'mine'}
            onClick={() => changeTab('mine')}
          >
            <Flag size={17} aria-hidden="true" />
            Phản ánh của tôi
          </button>
          <button
            type="button"
            aria-pressed={activeTab === 'proposals'}
            onClick={() => changeTab('proposals')}
          >
            <FilePenLine size={17} aria-hidden="true" />
            Đề xuất chỉnh sửa
          </button>
          {owner && (
            <button
              type="button"
              aria-pressed={activeTab === 'queue'}
              onClick={() => changeTab('queue')}
            >
              <ShieldCheck size={17} aria-hidden="true" />
              Phản ánh về dòng họ
            </button>
          )}
          {tabGlide.pill}
        </div>
        <div className="requests-toolbar">
          <label className="requests-search">
            <Search size={17} aria-hidden="true" />
            <input
              className="input"
              aria-label="Tìm trong danh sách"
              value={search}
              placeholder="Tìm theo tên hồ sơ hoặc nội dung…"
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <select
            className="select"
            aria-label="Lọc theo trạng thái"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="all">Tất cả trạng thái</option>
            {statusOptions.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {activeTab === 'mine' ? (
        mine.isPending ? (
          <WorkspaceSkeleton rows={2} variant="cards" label="Đang tải phản ánh của bạn…" />
        ) : mine.isError ? (
          <WorkspaceProblem
            error={mine.error}
            scope="phản ánh của bạn"
            retry={() => void mine.refetch()}
          />
        ) : shownMine.length ? (
          <div className="requests-results" data-request-results aria-busy={mine.isFetching}>
            {shownMine.map((report) => (
              <MyReportCard
                key={report.id}
                report={report}
                detail={myDetails.get(report.id)}
                facts={facts}
                treeId={tree?.id}
              />
            ))}
            {mine.hasNextPage && (
              <button
                type="button"
                className="button button-secondary api-request-more"
                disabled={mine.isFetchingNextPage}
                onClick={() => void mine.fetchNextPage()}
              >
                {mine.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm phản ánh cũ hơn'}
              </button>
            )}
          </div>
        ) : (
          <div className="card">
            <EmptyState
              title={
                search || status !== 'all' ? 'Không có phản ánh phù hợp' : 'Bạn chưa gửi phản ánh'
              }
              description="Nếu thấy thông tin chưa chính xác, hãy gửi phản ánh và theo dõi kết quả tại đây."
              action={
                (search || status !== 'all') && (
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => {
                      setSearch('');
                      setStatus('all');
                    }}
                  >
                    Xóa bộ lọc
                  </button>
                )
              }
            />
          </div>
        )
      ) : activeTab === 'proposals' ? (
        !tree ? (
          <div className="card">
            <EmptyState
              title="Dòng họ chưa có cây gia phả"
              description="Đề xuất chỉnh sửa được gửi từ hồ sơ trong cây gia phả."
            />
          </div>
        ) : proposals.isPending ? (
          <WorkspaceSkeleton rows={2} variant="cards" label="Đang tải đề xuất của bạn…" />
        ) : proposals.isError ? (
          <WorkspaceProblem
            error={proposals.error}
            scope="đề xuất của bạn"
            retry={() => void proposals.refetch()}
          />
        ) : shownProposals.length ? (
          <div className="requests-results" data-request-results aria-busy={proposals.isFetching}>
            {shownProposals.map((proposal) => (
              <ProposalCard key={proposal.id} proposal={proposal} treeId={tree.id} facts={facts} />
            ))}
          </div>
        ) : (
          <div className="card">
            <EmptyState
              title={
                search || status !== 'all'
                  ? 'Không có đề xuất phù hợp'
                  : 'Bạn chưa gửi đề xuất chỉnh sửa'
              }
              description="Mở hồ sơ thành viên và chọn “Đề xuất cập nhật” để soạn thay đổi có đối chiếu trước – sau."
              action={
                <Link className="button button-secondary" to="/members">
                  Mở danh sách thành viên
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              }
            />
          </div>
        )
      ) : queue.isPending ? (
        <WorkspaceSkeleton rows={2} variant="cards" label="Đang tải phản ánh về dòng họ…" />
      ) : queue.isError ? (
        <WorkspaceProblem
          error={queue.error}
          scope="phản ánh về dòng họ"
          retry={() => void queue.refetch()}
        />
      ) : shownQueue.length ? (
        <div className="requests-results" data-request-results aria-busy={queue.isFetching}>
          {shownQueue.map((item) => (
            <QueueCard
              key={item.id}
              item={item}
              detail={queueDetails.get(item.id)}
              facts={facts}
              treeId={tree?.id}
              userId={userId}
              onReview={(report, mode) => setReview({ report, mode })}
            />
          ))}
          {queue.hasNextPage && (
            <button
              type="button"
              className="button button-secondary api-request-more"
              disabled={queue.isFetchingNextPage}
              onClick={() => void queue.fetchNextPage()}
            >
              {queue.isFetchingNextPage ? 'Đang tải…' : 'Xem thêm'}
            </button>
          )}
        </div>
      ) : (
        <div className="card">
          <EmptyState
            title={
              search || status !== 'all'
                ? 'Không có phản ánh phù hợp'
                : 'Chưa có phản ánh nào về dòng họ'
            }
            description="Phản ánh mới của thành viên sẽ hiện ở đây để quản trị viên đối chiếu."
          />
        </div>
      )}
      <p className="requests-footnote">
        <CircleAlert size={16} aria-hidden="true" />
        Phản ánh chỉ để quản trị viên kiểm tra, không tự sửa dữ liệu. Mọi thay đổi gia phả đều qua
        đề xuất và được duyệt trước khi áp dụng.
      </p>
      {creating && (
        <ReportDialog
          initialMemberId={memberParam}
          knownClosed={channelClosed}
          onClose={closeCreate}
          onClosedChannel={() => setChannelClosed(true)}
          onSent={(text, reportId) => {
            // One address update: a second one in the same click would bring the first back.
            setCreating(false);
            setParams(
              (current) => {
                const next = new URLSearchParams(current);
                next.delete('member');
                next.delete('tab');
                return next;
              },
              { replace: true },
            );
            setStatus('all');
            setNotice(text);
            confirmReport(reportId, 'mine');
            refreshReports();
          }}
        />
      )}
      {review && (
        <ReviewDialog
          report={review.report}
          mode={review.mode}
          onChanged={refreshReports}
          onClose={() => setReview(null)}
          onDone={(text, reportId) => {
            setReview(null);
            setNotice(text);
            confirmReport(reportId, 'queue');
            refreshReports();
          }}
        />
      )}
    </div>
  );
}
