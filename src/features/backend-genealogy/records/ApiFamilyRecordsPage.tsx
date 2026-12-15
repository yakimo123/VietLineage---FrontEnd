import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Clock3,
  Download,
  ExternalLink,
  FilePenLine,
  PenLine,
  GitFork,
  GitMerge,
  Heart,
  LockKeyhole,
  Paperclip,
  Pencil,
  Plus,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { Avatar, Badge, EmptyState, PageHeading, SavedMark } from '@/shared/ui';
import { useGlide } from '@/shared/lib/glide';
import { ApiError } from '@/shared/api/client';
import { nextTabIndex } from '@/shared/lib/tab-navigation';
import { useActiveClan } from '@/features/backend-workspace/clan-context';
import { WorkspaceProblem, WorkspaceSkeleton } from '@/features/backend-workspace/WorkspaceStates';
import type { BackendEdge, BackendNode } from '@/features/backend-workspace/model';
import { MemberPicker } from '@/features/backend-members/MemberPicker';
import {
  useMemberEvidence,
  useMemberProfile,
  useTreeFacts,
} from '@/features/backend-members/queries';
import { describeDate } from '@/features/backend-members/date-draft';
import {
  lifeStatusText,
  partnershipTexts,
  visibilityTexts,
} from '@/features/backend-members/labels';
import { sourceTypeLabel } from '@/features/backend-members/sources';
import { relationSentence } from '@/features/backend-admin/proposal-view';
import { useTreeProposals } from '@/features/backend-reports/pages/queries';
import { formatServerDateTime } from '@/features/backend-clan/model';
import { lifeYears } from '../lineage';
import { StoredRelationshipReview } from '../RelationshipReview';
import { OffTreeLinks, RelationshipDialog } from './RelationshipDialog';
import { useMyProfileLink } from '../queries';
import { genealogyRepository as repository } from '../repository';
import { proposalActionLabels } from '../model';
import { downloadEvidenceFile } from '../evidence-transfer';
import {
  childrenOf,
  describeBounds,
  parentsOf,
  privacyTexts,
  reviewTexts,
  signalTexts,
  timelineOf,
  unionsOf,
  warningTexts,
} from './record-facts';
import {
  useDuplicateCandidates,
  useDuplicateReviews,
  usePrivacyRequests,
  useSiblingOrders,
} from './queries';
import {
  DuplicateDialog,
  EvidenceDialog,
  PrivacyProcessDialog,
  PrivacyRequestDialog,
  SiblingDialog,
  attachFile,
  fileProblem,
  type RelationOption,
} from './RecordsDialogs';
import { useTimelineReveal } from './timeline-reveal';
import '@/features/family-records/family-records.css';
import '@/features/backend-members/api-members.css';
import './api-records.css';

type Facts = NonNullable<ReturnType<typeof useTreeFacts>['facts']>;
type Tab = 'family' | 'timeline' | 'sources' | 'changes' | 'privacy' | 'duplicates';
const recordsTitle = 'Quan hệ & tư liệu';
const recordsDescription =
  'Chọn một người để xem cha mẹ, vợ chồng, con cái, các mốc cuộc đời và tư liệu của họ.';
const tabs: { id: Tab; label: string; owner?: boolean }[] = [
  { id: 'family', label: 'Hôn phối & cha mẹ' },
  { id: 'timeline', label: 'Dòng thời gian' },
  { id: 'sources', label: 'Nguồn tư liệu' },
  { id: 'changes', label: 'Đề xuất' },
  { id: 'privacy', label: 'Quyền riêng tư' },
  { id: 'duplicates', label: 'Rà soát trùng', owner: true },
];
const proposalStatus: Record<string, { text: string; tone: 'gold' | 'green' | 'neutral' }> = {
  PENDING: { text: 'Chờ duyệt', tone: 'gold' },
  APPROVED: { text: 'Đã duyệt', tone: 'green' },
  REJECTED: { text: 'Chưa chấp nhận', tone: 'neutral' },
  DRAFT: { text: 'Cần bổ sung', tone: 'gold' },
  CANCELLED: { text: 'Đã hủy', tone: 'neutral' },
};

function edgeSentence(edge: BackendEdge, facts: Facts) {
  return relationSentence(
    {
      fromMemberId: edge.fromMemberId,
      toMemberId: edge.toMemberId,
      relationshipType: edge.type,
      parentRole: edge.role,
      parentageKind: edge.kind,
      partnershipState: edge.partnershipState,
    },
    (id) => facts.byId.get(id)?.fullName ?? 'Người trong cây',
    (id) => facts.byId.get(id)?.gender,
  );
}

function Heading({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="fr-section-heading">
      <div>
        <h2>
          {icon}
          {title}
        </h2>
        <p>{text}</p>
      </div>
      {action}
    </div>
  );
}

export function ApiFamilyRecordsPage() {
  const { tree, isOwner } = useActiveClan();
  if (!tree)
    return (
      <div className="family-records-page api-records-page">
        <PageHeading
          eyebrow="GIA PHẢ · HỒ SƠ MỞ RỘNG"
          title={recordsTitle}
          description={recordsDescription}
        />
        <div className="card">
          <EmptyState
            title="Dòng họ chưa có cây gia phả"
            description={
              isOwner
                ? 'Hãy tạo cây gia phả đầu tiên ở trang Cây gia phả.'
                : 'Quản trị viên dòng họ chưa tạo cây gia phả nào.'
            }
          />
        </div>
      </div>
    );
  return <Records key={tree.id} treeId={tree.id} />;
}

function Records({ treeId }: { treeId: number }) {
  const { trees, setTreeId, isOwner, userId } = useActiveClan();
  const owner = isOwner === true;
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const facts = useTreeFacts(treeId);
  const link = useMyProfileLink(treeId);
  const [notice, setNotice] = useState('');
  const people = useMemo(
    () => (facts.facts?.graph.nodes ?? []).filter((node) => !node.archived && !node.mergedIntoId),
    [facts.facts],
  );
  const requested = Number(params.get('member')) || null;
  const personId =
    requested ?? link.data?.memberId ?? facts.facts?.generations.founder?.id ?? people[0]?.id;
  const person = personId ? facts.facts?.byId.get(personId) : undefined;
  const tab = tabs.find((item) => item.id === params.get('tab') && (!item.owner || owner))?.id;
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes))
      if (value) next.set(key, value);
      else next.delete(key);
    setParams(next, { preventScrollReset: true });
    setNotice('');
  };
  const refresh = (text?: string) => {
    void queryClient.invalidateQueries({ queryKey: ['api', userId] });
    if (text) setNotice(text);
  };
  return (
    <div className="family-records-page api-records-page">
      <PageHeading
        eyebrow="GIA PHẢ · HỒ SƠ MỞ RỘNG"
        title={recordsTitle}
        description={recordsDescription}
        actions={
          <>
            <div className="api-records-tree">
              <GitFork size={19} aria-hidden="true" />
              {trees.length > 1 ? (
                <label>
                  <span>Cây gia phả</span>
                  <select
                    className="select"
                    value={treeId}
                    onChange={(event) => {
                      setTreeId(Number(event.target.value));
                      update({ member: null, tab: null });
                    }}
                  >
                    {trees.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span>
                  Cây đang xem <strong>{trees[0]?.name}</strong>
                </span>
              )}
            </div>
            {person && (
              <Link className="button button-secondary" to={`/members/${person.id}`}>
                Mở hồ sơ đầy đủ
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            )}
          </>
        }
      />
      {notice && (
        <p key={notice} className="fr-success" role="status">
          <SavedMark size={19} />
          <span>{notice}</span>
          <button
            type="button"
            className="fr-icon-button"
            aria-label="Ẩn thông báo"
            onClick={() => setNotice('')}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </p>
      )}
      {facts.isPending ? (
        <WorkspaceSkeleton rows={3} variant="cards" label="Đang tải hồ sơ gia phả…" />
      ) : facts.isError ? (
        <WorkspaceProblem
          error={facts.error}
          scope="cây gia phả"
          retry={() => void facts.refetch()}
        />
      ) : !person ? (
        <div className="card">
          <EmptyState
            title={requested ? 'Không tìm thấy hồ sơ này trong cây' : 'Cây gia phả chưa có hồ sơ'}
            description={
              requested
                ? 'Hồ sơ có thể đã được lưu trữ, gộp, hoặc bạn chưa có quyền xem.'
                : 'Thêm thành viên đầu tiên ở trang Thành viên gia phả.'
            }
            action={
              requested ? (
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => update({ member: null })}
                >
                  Chọn hồ sơ khác
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <PersonRecords
          key={person.id}
          treeId={treeId}
          person={person}
          people={people}
          facts={facts.facts!}
          owner={owner}
          mine={link.data?.memberId === person.id}
          tab={tab ?? 'family'}
          onTab={(next) => update({ tab: next === 'family' ? null : next })}
          onPerson={(id) => update({ member: String(id) })}
          refresh={refresh}
        />
      )}
    </div>
  );
}

function PersonRecords({
  treeId,
  person,
  people,
  facts,
  owner,
  mine,
  tab,
  onTab,
  onPerson,
  refresh,
}: {
  treeId: number;
  person: BackendNode;
  people: BackendNode[];
  facts: Facts;
  owner: boolean;
  mine: boolean;
  tab: Tab;
  onTab: (tab: Tab) => void;
  onPerson: (id: number) => void;
  refresh: (text?: string) => void;
}) {
  const { userId, clanId } = useActiveClan();
  const profile = useMemberProfile(treeId, person.id);
  const evidence = useMemberEvidence(treeId, person.id);
  const unions = unionsOf(facts.graph, person.id);
  const kids = childrenOf(facts.graph, person.id);
  const generation = facts.generations.of.get(person.id);
  const shown = tabs.filter((item) => !item.owner || owner);
  const tabGlide = useGlide<HTMLDivElement>(tab);
  const birth = describeDate(profile.data?.birthDate, profile.data?.dateOfBirth);
  const death = describeDate(profile.data?.deathDate, profile.data?.dateOfDeath);
  const story = useMemo(
    () => (profile.isError ? [] : timelineOf(person, profile.data, facts.graph)),
    [person, profile.data, profile.isError, facts.graph],
  );
  const timelineRef = useTimelineReveal(
    `${userId}:${clanId}:${treeId}:${person.id}`,
    story.map((entry) => entry.key).join(','),
    tab === 'timeline' && profile.isSuccess,
  );
  const relations: RelationOption[] = facts.graph.edges
    .filter((edge) => edge.fromMemberId === person.id || edge.toMemberId === person.id)
    .map((edge) => ({ id: edge.id, text: edgeSentence(edge, facts) }));
  return (
    <>
      <section className="fr-person-hero card">
        <div className="fr-person-main">
          <Avatar name={person.fullName} size="lg" />
          <div>
            <div className="inline-actions">
              {generation && <Badge tone="gold">Đời thứ {generation}</Badge>}
              {mine && <Badge tone="green">Hồ sơ của bạn</Badge>}
              {profile.data?.visibility === 'RESTRICTED' && (
                <Badge tone="neutral">Chỉ quản trị viên xem</Badge>
              )}
            </div>
            <h2>{person.fullName}</h2>
            <p>
              <CalendarDays size={16} aria-hidden="true" />
              {profile.isPending
                ? lifeYears(person) || 'Đang tải…'
                : `${birth || 'Chưa rõ năm sinh'} — ${
                    death ||
                    (profile.data?.lifeStatus === 'ALIVE'
                      ? 'Đang sống'
                      : lifeStatusText(profile.data?.lifeStatus ?? person.lifeStatus))
                  }`}
            </p>
          </div>
        </div>
        <div className="fr-person-picker">
          <MemberPicker
            label="Tìm người trong cây"
            value={person.id}
            onChange={(id) => id && onPerson(id)}
            people={people}
            generations={facts.generations.of}
          />
        </div>
      </section>
      <div className="fr-metrics">
        <div>
          <Heart size={19} aria-hidden="true" />
          <strong>{unions.length}</strong>
          <span>Quan hệ hôn phối được ghi</span>
        </div>
        <div>
          <Users size={19} aria-hidden="true" />
          <strong>{kids.length}</strong>
          <span>Người con được ghi nhận</span>
        </div>
        <div>
          <BookOpen size={19} aria-hidden="true" />
          <strong>{evidence.isSuccess ? evidence.data.totalElements : '—'}</strong>
          <span>Nguồn tư liệu</span>
        </div>
        <div>
          <ShieldCheck size={19} aria-hidden="true" />
          <strong>{owner ? 'Quản trị' : 'Xem & đề xuất'}</strong>
          <span>Quyền của bạn trong cây</span>
        </div>
      </div>
      <div
        ref={tabGlide.ref}
        className="fr-tabs"
        role="tablist"
        aria-label="Nội dung hồ sơ mở rộng"
      >
        {shown.map((item, index) => (
          <button
            key={item.id}
            type="button"
            id={`fr-tab-${item.id}`}
            role="tab"
            aria-controls={`fr-panel-${item.id}`}
            aria-selected={tab === item.id}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => onTab(item.id)}
            onKeyDown={(event) => {
              const next = nextTabIndex(event.key, index, shown.length);
              if (next === null) return;
              event.preventDefault();
              onTab(shown[next]!.id);
              event.currentTarget.parentElement
                ?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
                .item(next)
                ?.focus();
            }}
          >
            {item.label}
            {item.id === 'sources' && evidence.isSuccess && evidence.data.totalElements > 0 && (
              <span>{evidence.data.totalElements}</span>
            )}
          </button>
        ))}
        {tabGlide.pill}
      </div>
      <div className="fr-layout">
        <section
          id={`fr-panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`fr-tab-${tab}`}
          className="fr-main-panel"
          data-timeline-panel={tab === 'timeline' ? '' : undefined}
        >
          {tab === 'family' && (
            <FamilyTab
              treeId={treeId}
              person={person}
              facts={facts}
              owner={owner}
              onPerson={onPerson}
              refresh={refresh}
            />
          )}
          {tab === 'timeline' && (
            <>
              <Heading
                icon={<Clock3 size={22} aria-hidden="true" />}
                title="Dòng thời gian cuộc đời"
                text="Mốc chỉ biết năm được giữ ở mức năm; không tự thêm ngày hay tháng."
              />
              {profile.isPending ? (
                <WorkspaceSkeleton rows={3} label="Đang dựng dòng thời gian…" />
              ) : profile.isError ? (
                <WorkspaceProblem
                  error={profile.error}
                  scope="hồ sơ gia phả"
                  retry={() => void profile.refetch()}
                />
              ) : (
                <div className="fr-timeline card" ref={timelineRef}>
                  {story.map((entry) => (
                    <article
                      className="fr-timeline-item"
                      key={entry.key}
                      data-timeline-key={entry.key}
                    >
                      <span className="fr-timeline-dot" aria-hidden="true" />
                      <div className="fr-timeline-date">
                        {entry.when}
                        <small>{entry.note}</small>
                      </div>
                      <div>
                        <h3>{entry.title}</h3>
                        {entry.detail && <p>{entry.detail}</p>}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
          {tab === 'sources' && (
            <SourcesTab
              treeId={treeId}
              person={person}
              facts={facts}
              owner={owner}
              evidence={evidence}
              relations={relations}
              refresh={refresh}
            />
          )}
          {tab === 'changes' && (
            <ChangesTab treeId={treeId} person={person} facts={facts} owner={owner} />
          )}
          {tab === 'privacy' && (
            <PrivacyTab
              treeId={treeId}
              person={person}
              profile={profile.data}
              owner={owner}
              mine={mine}
              refresh={refresh}
            />
          )}
          {tab === 'duplicates' && owner && (
            <DuplicatesTab
              treeId={treeId}
              person={person}
              facts={facts}
              onPerson={onPerson}
              refresh={refresh}
            />
          )}
        </section>
        <aside className="fr-sidebar">
          <section className="card fr-side-card">
            <span className="fr-side-icon">
              <ShieldCheck size={23} aria-hidden="true" />
            </span>
            <h3>Bổ sung thông tin</h3>
            <p>
              {owner
                ? 'Bạn có thể cập nhật trực tiếp hồ sơ đang xem.'
                : 'Gửi đề xuất kèm nguồn tư liệu để quản trị viên xem xét.'}
            </p>
            <Link className="button button-secondary" to={`/members/${person.id}/edit`}>
              {owner ? 'Cập nhật hồ sơ' : 'Đề xuất hiệu chỉnh hồ sơ'}
            </Link>
          </section>
          <details className="card fr-side-card api-records-help">
            <summary>Cách ghi ngày và quyền xem</summary>
            <p>Chỉ biết năm thì ghi năm. Chưa rõ thì để trống để bổ sung sau.</p>
            <p>
              Mỗi cây gia phả có quyền xem riêng. Hồ sơ và nguồn “chỉ quản trị viên xem” không hiện
              với thành viên khác.
            </p>
          </details>
        </aside>
      </div>
    </>
  );
}

function PersonChip({
  id,
  facts,
  note,
  onPerson,
}: {
  id: number | undefined;
  facts: Facts;
  note?: string;
  onPerson: (id: number) => void;
}) {
  const node = id ? facts.byId.get(id) : undefined;
  if (!node) return <span className="muted">Chưa ghi nhận</span>;
  return (
    <button type="button" className="api-records-person-link" onClick={() => onPerson(node.id)}>
      <Avatar name={node.fullName} size="sm" />
      <span>
        <strong>{node.fullName}</strong>
        <small>{[note, lifeYears(node)].filter(Boolean).join(' · ') || 'Chưa rõ năm sinh'}</small>
      </span>
    </button>
  );
}

function FamilyTab({
  treeId,
  person,
  facts,
  owner,
  onPerson,
  refresh,
}: {
  treeId: number;
  person: BackendNode;
  facts: Facts;
  owner: boolean;
  onPerson: (id: number) => void;
  refresh: (text?: string) => void;
}) {
  const unions = unionsOf(facts.graph, person.id);
  const parents = parentsOf(facts.graph, person.id);
  const kids = childrenOf(facts.graph, person.id);
  const siblings = useSiblingOrders(treeId);
  const orders = (siblings.data?.content ?? []).filter((order) => order.parentId === person.id);
  const [ordering, setOrdering] = useState(false);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const editWord = owner ? 'Sửa' : 'Đề xuất sửa';
  const remove = useMutation({
    mutationFn: (order: { id: number; version: number }) =>
      repository.deleteSibling(treeId, order.id, order.version),
    onSuccess: () => {
      setConfirming(null);
      refresh('Đã bỏ thứ bậc đã ghi.');
    },
  });
  const kidNodes = kids
    .map((kid) => facts.byId.get(kid.childId))
    .filter((node): node is BackendNode => Boolean(node));
  const name = (id: number) => facts.byId.get(id)?.fullName ?? 'Người trong cây';
  return (
    <>
      <Heading
        icon={<Heart size={22} aria-hidden="true" />}
        title="Hôn phối & liên kết con"
        text="Mỗi quan hệ hôn phối được ghi riêng; không gộp các đời hôn phối vào một trường vợ/chồng."
        action={
          <Link className="button button-primary" to={`/members/${person.id}/edit`}>
            <Plus size={16} aria-hidden="true" />
            {owner ? 'Bổ sung quan hệ' : 'Đề xuất bổ sung'}
          </Link>
        }
      />
      <section className="card api-records-parents" aria-label={`Cha mẹ của ${person.fullName}`}>
        <h3>Cha mẹ của {person.fullName}</h3>
        {parents.length ? (
          <div>
            {parents.map((parent) => (
              <div key={parent.edge.id}>
                <span>{parent.word}</span>
                <PersonChip
                  id={parent.parentId}
                  facts={facts}
                  note={parent.kind ? `${parent.word.toLowerCase()} ${parent.kind}` : undefined}
                  onPerson={onPerson}
                />
                <button
                  type="button"
                  className="api-records-text-button api-records-edit-link"
                  aria-label={`${editWord} liên kết ${parent.word.toLowerCase()} của ${person.fullName} là ${name(parent.parentId)}`}
                  onClick={() => setEditing(parent.edge.id)}
                >
                  <PenLine size={14} aria-hidden="true" />
                  {editWord}
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="muted">Chưa ghi nhận cha mẹ trong cây.</p>
        )}
      </section>
      {unions.length === 0 ? (
        <div className="card">
          <EmptyState
            title="Chưa có hôn phối được ghi nhận"
            description="Không có bản ghi không có nghĩa là chưa từng kết hôn. Hãy đối chiếu tư liệu trước khi bổ sung."
          />
        </div>
      ) : (
        <div className="fr-unions">
          {unions.map((union, index) => {
            const partner = facts.byId.get(union.partnerId);
            const state = union.edge.partnershipState ?? 'UNKNOWN';
            const anyDeceased =
              person.lifeStatus === 'DECEASED' || partner?.lifeStatus === 'DECEASED';
            const activeLiving = state === 'ACTIVE' && !anyDeceased;
            const badgeText =
              state === 'ACTIVE' && anyDeceased
                ? union.edge.type === 'PARTNER'
                  ? 'Chung sống (đã khuất)'
                  : 'Vợ chồng (đã khuất)'
                : (partnershipTexts[state] ?? 'Chưa rõ');
            const start = describeBounds(union.edge.validFrom);
            const end = describeBounds(union.edge.validUntil);
            return (
              <article key={union.edge.id} className="fr-union card">
                <div className="fr-union-heading">
                  <span className="fr-union-number">{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    <h3>
                      {union.edge.type === 'PARTNER' ? 'Chung sống' : 'Quan hệ hôn phối'}{' '}
                      {index + 1}
                    </h3>
                    <p>
                      {start || 'Chưa rõ thời điểm'} <span>→</span>{' '}
                      {activeLiving
                        ? 'Đang tiếp diễn'
                        : end ||
                          (state === 'ACTIVE' && anyDeceased
                            ? 'Gắn bó trọn đời'
                            : partnershipTexts[state])}
                    </p>
                  </div>
                  <Badge tone={activeLiving ? 'green' : 'neutral'}>{badgeText}</Badge>
                </div>
                <div className="fr-union-people">
                  {[person, partner].map((member, place) => (
                    <div className="fr-partner-wrap" key={member?.id ?? place}>
                      {place === 1 && (
                        <span className="fr-union-link" aria-hidden="true">
                          <Heart size={16} />
                        </span>
                      )}
                      <div className="fr-partner">
                        <Avatar name={member?.fullName ?? '?'} size="sm" />
                        <div>
                          <strong>{member?.fullName ?? 'Người trong cây'}</strong>
                          <small>{member ? lifeYears(member) || 'Chưa rõ năm sinh' : ''}</small>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="fr-union-children">
                  <p>
                    <GitFork size={15} aria-hidden="true" />
                    Con chung được ghi nhận
                  </p>
                  {union.children.length ? (
                    <div className="fr-child-list">
                      {union.children.map((childId) => (
                        <button
                          type="button"
                          className="fr-child"
                          key={childId}
                          onClick={() => onPerson(childId)}
                        >
                          <Users size={16} aria-hidden="true" />
                          <span>{name(childId)}</span>
                          <ArrowRight size={15} aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="muted">Chưa ghi nhận con chung cho quan hệ này.</span>
                  )}
                </div>
                {owner && (
                  <StoredRelationshipReview treeId={treeId} relationshipId={union.edge.id} />
                )}
                <footer>
                  <button
                    type="button"
                    className="button button-secondary api-records-union-edit"
                    aria-label={`${owner ? 'Sửa quan hệ' : 'Đề xuất sửa quan hệ'} hôn phối ${index + 1} của ${person.fullName}`}
                    onClick={() => setEditing(union.edge.id)}
                  >
                    <PenLine size={15} aria-hidden="true" />
                    {owner ? 'Sửa quan hệ' : 'Đề xuất sửa'}
                  </button>
                  {partner && (
                    <button
                      type="button"
                      className="api-records-text-button"
                      onClick={() => onPerson(partner.id)}
                    >
                      Xem hồ sơ mở rộng của {partner.fullName}
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  )}
                </footer>
              </article>
            );
          })}
        </div>
      )}
      {kids.length > 0 && (
        <section className="fr-parentage card">
          <h3>Đối chiếu cha – mẹ theo từng người con</h3>
          <div className="fr-table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Người con</th>
                  <th scope="col">Cha được ghi</th>
                  <th scope="col">Mẹ được ghi</th>
                </tr>
              </thead>
              <tbody>
                {kids.map((kid) => (
                  <tr key={kid.childId}>
                    <th scope="row">
                      <button
                        type="button"
                        className="api-records-text-button"
                        onClick={() => onPerson(kid.childId)}
                      >
                        {name(kid.childId)}
                      </button>
                      {kid.note && <small> · {kid.note}</small>}
                    </th>
                    <td>{kid.father ? name(kid.father) : 'Chưa ghi nhận'}</td>
                    <td>{kid.mother ? name(kid.mother) : 'Chưa ghi nhận'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">
            Cha – mẹ lấy theo liên kết của từng người con, không suy ra từ hôn phối gần nhất.
          </p>
        </section>
      )}
      {kidNodes.length > 1 && (
        <section className="card api-records-orders" aria-labelledby="sibling-order-title">
          <div className="api-records-card-head">
            <h3 id="sibling-order-title">Thứ bậc giữa các con</h3>
            {owner && (
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setOrdering(true)}
              >
                <Plus size={15} aria-hidden="true" />
                Ghi thứ bậc
              </button>
            )}
          </div>
          {siblings.isPending ? (
            <WorkspaceSkeleton rows={1} label="Đang tải thứ bậc…" />
          ) : siblings.isError ? (
            <WorkspaceProblem error={siblings.error} scope="thứ bậc" compact />
          ) : orders.length ? (
            <ul>
              {orders.map((order) => (
                <li key={order.id}>
                  <div>
                    <strong>
                      {name(order.olderMemberId)} sinh trước {name(order.youngerMemberId)}
                    </strong>
                    {order.sourceNote && <small>Nguồn: {order.sourceNote}</small>}
                  </div>
                  {owner &&
                    (confirming === order.id ? (
                      <span className="api-records-inline-confirm">
                        Bỏ thứ bậc này?
                        <button
                          type="button"
                          className="api-records-text-button is-danger"
                          disabled={remove.isPending}
                          onClick={() => remove.mutate(order)}
                        >
                          Bỏ
                        </button>
                        <button
                          type="button"
                          className="api-records-text-button"
                          onClick={() => setConfirming(null)}
                        >
                          Giữ lại
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="api-records-text-button"
                        onClick={() => setConfirming(order.id)}
                      >
                        Bỏ
                      </button>
                    ))}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Chưa ghi thứ bậc. Thứ tự hiển thị đang theo năm sinh nếu có.</p>
          )}
          {remove.isError && <WorkspaceProblem error={remove.error} scope="thứ bậc" compact />}
        </section>
      )}
      {owner && (
        <OffTreeLinks
          treeId={treeId}
          person={person}
          people={facts.graph.nodes}
          onRestored={(text) => refresh(text)}
        />
      )}
      {ordering && (
        <SiblingDialog
          treeId={treeId}
          parent={person}
          kids={kidNodes}
          onClose={() => setOrdering(false)}
          onSaved={(text) => {
            setOrdering(false);
            refresh(text);
          }}
        />
      )}
      {editing !== null && (
        <RelationshipDialog
          treeId={treeId}
          linkId={editing}
          person={person}
          people={facts.graph.nodes}
          owner={owner}
          onClose={() => setEditing(null)}
          onDone={(text) => {
            setEditing(null);
            refresh(text);
          }}
        />
      )}
    </>
  );
}

type EvidenceQuery = ReturnType<typeof useMemberEvidence>;
type EvidenceItem = NonNullable<EvidenceQuery['data']>['content'][number];

function SourcesTab({
  treeId,
  person,
  facts,
  owner,
  evidence,
  relations,
  refresh,
}: {
  treeId: number;
  person: BackendNode;
  facts: Facts;
  owner: boolean;
  evidence: EvidenceQuery;
  relations: RelationOption[];
  refresh: (text?: string) => void;
}) {
  const [editing, setEditing] = useState<EvidenceItem | null | 'new'>(null);
  const [problem, setProblem] = useState<{ id: number; error: unknown } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<EvidenceItem | null>(null);
  const download = useMutation({
    mutationFn: async (item: EvidenceItem) =>
      downloadEvidenceFile(await repository.evidenceDownload(treeId, item.id)),
    onError: (error, item) => setProblem({ id: item.id, error }),
  });
  const upload = useMutation({
    mutationFn: ({ item, file }: { item: EvidenceItem; file: File }) =>
      attachFile(treeId, item, file),
    onSuccess: () => refresh('Đã đính kèm tệp cho nguồn tư liệu.'),
    onError: (error, { item }) => setProblem({ id: item.id, error }),
  });
  const edgeText = (id: number) => {
    const edge = facts.graph.edges.find((item) => item.id === id);
    return edge ? edgeSentence(edge, facts) : 'Một quan hệ trong cây';
  };
  const list = evidence.data?.content ?? [];
  return (
    <>
      <Heading
        icon={<BookOpen size={22} aria-hidden="true" />}
        title="Nguồn tư liệu"
        text="Gia phả, văn bia, giấy tờ, lời kể… làm căn cứ cho hồ sơ này."
        action={
          owner && (
            <button
              type="button"
              className="button button-primary"
              onClick={() => setEditing('new')}
            >
              <Plus size={16} aria-hidden="true" />
              Thêm nguồn tư liệu
            </button>
          )
        }
      />
      <input
        ref={picker}
        type="file"
        hidden
        accept="application/pdf,image/jpeg,image/png,image/webp"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file || !target) return;
          const text = fileProblem(file);
          if (text) return setProblem({ id: target.id, error: new Error(text) });
          setProblem(null);
          upload.mutate({ item: target, file });
        }}
      />
      {evidence.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang tải nguồn tư liệu…" />
      ) : evidence.isError ? (
        <WorkspaceProblem
          error={evidence.error}
          scope="nguồn tư liệu"
          retry={() => void evidence.refetch()}
        />
      ) : list.length ? (
        <div className="api-records-sources">
          {list.map((item) => (
            <article className="card api-source-card" key={item.id}>
              <div className="api-source-head">
                <span className="api-source-icon" aria-hidden="true">
                  <BookOpen size={18} />
                </span>
                <div>
                  <h3>{item.title}</h3>
                  <p>
                    {sourceTypeLabel(item.sourceType)}
                    {owner ? ` · ${visibilityTexts[item.visibility]}` : ''}
                  </p>
                </div>
                {owner && (
                  <button
                    type="button"
                    className="fr-icon-button"
                    aria-label={`Sửa nguồn ${item.title}`}
                    onClick={() => setEditing(item)}
                  >
                    <Pencil size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
              {item.description && <p className="api-source-text">{item.description}</p>}
              {item.relationshipIds.length > 0 && (
                <ul className="api-source-relations">
                  {item.relationshipIds.map((id) => (
                    <li key={id}>{edgeText(id)}</li>
                  ))}
                </ul>
              )}
              <div className="api-source-actions">
                {item.sourceUrl && (
                  <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink size={14} aria-hidden="true" />
                    Mở liên kết
                  </a>
                )}
                {item.fileState === 'VERIFIED' ? (
                  <button
                    type="button"
                    className="api-records-text-button"
                    disabled={download.isPending}
                    onClick={() => {
                      setProblem(null);
                      download.mutate(item);
                    }}
                  >
                    <Download size={14} aria-hidden="true" />
                    Tải tệp đính kèm
                  </button>
                ) : owner ? (
                  <button
                    type="button"
                    className="api-records-text-button"
                    disabled={upload.isPending}
                    onClick={() => {
                      setTarget(item);
                      picker.current?.click();
                    }}
                  >
                    <Paperclip size={14} aria-hidden="true" />
                    {upload.isPending && target?.id === item.id ? 'Đang tải lên…' : 'Đính kèm tệp'}
                  </button>
                ) : (
                  <span className="muted">Chưa có tệp đính kèm</span>
                )}
              </div>
              {problem?.id === item.id && (
                <WorkspaceProblem
                  error={problem.error}
                  scope="tệp đính kèm"
                  compact
                  title={
                    problem.error instanceof ApiError && problem.error.status === 503
                      ? 'Lưu tệp đính kèm đang hoàn thiện'
                      : undefined
                  }
                  description={
                    problem.error instanceof ApiError && problem.error.status === 503
                      ? 'Kho lưu tệp của VietLineage chưa sẵn sàng. Thông tin nguồn vẫn được giữ nguyên.'
                      : undefined
                  }
                />
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="card">
          <EmptyState
            title="Chưa có nguồn tư liệu cho hồ sơ này"
            description={
              owner
                ? 'Thêm gia phả, văn bia hay giấy tờ làm căn cứ để người sau đối chiếu được.'
                : 'Bạn có thể gửi đề xuất kèm nguồn tư liệu để quản trị viên bổ sung.'
            }
          />
        </div>
      )}
      {editing && (
        <EvidenceDialog
          treeId={treeId}
          person={person}
          evidence={editing === 'new' ? null : editing}
          relations={relations}
          onClose={() => setEditing(null)}
          onSaved={(text) => {
            setEditing(null);
            refresh(text);
          }}
        />
      )}
    </>
  );
}

function ChangesTab({
  treeId,
  person,
  facts,
  owner,
}: {
  treeId: number;
  person: BackendNode;
  facts: Facts;
  owner: boolean;
}) {
  const proposals = useTreeProposals(treeId);
  const edgeIds = new Set(
    facts.graph.edges
      .filter((edge) => edge.fromMemberId === person.id || edge.toMemberId === person.id)
      .map((edge) => edge.id),
  );
  const related = (proposals.data?.content ?? []).filter(
    (proposal) =>
      (proposal.action === 'PATCH_MEMBER' && proposal.targetId === person.id) ||
      (proposal.action === 'PATCH_RELATIONSHIP' && edgeIds.has(proposal.targetId ?? 0)),
  );
  return (
    <>
      <Heading
        icon={<FilePenLine size={22} aria-hidden="true" />}
        title="Đề xuất về hồ sơ này"
        text={
          owner
            ? 'Các đề xuất sửa hồ sơ và quan hệ của người này; duyệt ở trang Phê duyệt thay đổi.'
            : 'Các đề xuất bạn đã gửi cho hồ sơ này và kết quả xét duyệt.'
        }
        action={
          <Link
            className="button button-secondary"
            to={owner ? '/administration/approvals' : '/requests'}
          >
            {owner ? 'Mở trang phê duyệt' : 'Theo dõi đề xuất'}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        }
      />
      {proposals.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang tải đề xuất…" />
      ) : proposals.isError ? (
        <WorkspaceProblem
          error={proposals.error}
          scope="đề xuất"
          retry={() => void proposals.refetch()}
        />
      ) : related.length ? (
        <div className="fr-proposal-list">
          {related.map((proposal) => {
            const status = proposalStatus[proposal.status] ?? proposalStatus.PENDING!;
            return (
              <article className="fr-proposal card" key={proposal.id}>
                <div className="card-header">
                  <h3>{proposal.title}</h3>
                  <Badge tone={status.tone}>{status.text}</Badge>
                </div>
                <p>{proposal.description || 'Không có ghi chú kèm theo.'}</p>
                <p className="muted small">
                  {proposalActionLabels[proposal.action ?? ''] ?? 'Chỉnh sửa gia phả'}
                </p>
                {owner && proposal.status === 'PENDING' && (
                  <div className="fr-proposal-footer">
                    <Link
                      className="button button-secondary"
                      to={`/administration/approvals?proposal=${proposal.id}`}
                    >
                      Đối chiếu & duyệt
                    </Link>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card">
          <EmptyState
            title="Chưa có đề xuất cho hồ sơ này"
            description="Muốn sửa thông tin, hãy dùng “Đề xuất hiệu chỉnh hồ sơ” ở cột bên phải."
          />
        </div>
      )}
    </>
  );
}

type PrivacyItem = NonNullable<ReturnType<typeof usePrivacyRequests>['data']>['content'][number];

function PrivacyTab({
  treeId,
  person,
  profile,
  owner,
  mine,
  refresh,
}: {
  treeId: number;
  person: BackendNode;
  profile: Parameters<typeof PrivacyProcessDialog>[0]['profile'];
  owner: boolean;
  mine: boolean;
  refresh: (text?: string) => void;
}) {
  const requests = usePrivacyRequests(treeId);
  const [asking, setAsking] = useState(false);
  const [processing, setProcessing] = useState<PrivacyItem | null>(null);
  const list = (requests.data?.content ?? []).filter((item) => item.memberId === person.id);
  const open = list.some((item) => item.status !== 'COMPLETED');
  const canAsk = (owner || mine) && !open;
  const now = Date.now();
  return (
    <>
      <Heading
        icon={<LockKeyhole size={22} aria-hidden="true" />}
        title="Quyền riêng tư của hồ sơ"
        text="Khi được yêu cầu, quản trị viên có thể xóa thông tin định danh của một người khỏi gia phả."
        action={
          canAsk && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setAsking(true)}
            >
              Yêu cầu xóa thông tin
            </button>
          )
        }
      />
      <div className="card api-records-privacy">
        <p>
          Thông tin bị xóa gồm họ tên, ngày tháng, tiểu sử, nguồn tư liệu, ảnh và liên kết tài
          khoản. Sơ đồ quan hệ vẫn được giữ để cây không bị đứt đoạn nên không bảo đảm ẩn danh tuyệt
          đối. Việc xóa không thể hoàn tác.
        </p>
        {!owner && !mine && (
          <p className="muted">
            Chỉ chính người trong hồ sơ (đã liên kết tài khoản) hoặc quản trị viên dòng họ mới gửi
            được yêu cầu này.
          </p>
        )}
      </div>
      {requests.isPending ? (
        <WorkspaceSkeleton rows={1} label="Đang tải yêu cầu…" />
      ) : requests.isError ? (
        <WorkspaceProblem
          error={requests.error}
          scope="yêu cầu riêng tư"
          retry={() => void requests.refetch()}
        />
      ) : list.length ? (
        <div className="fr-proposal-list">
          {list.map((item) => {
            const status = privacyTexts[item.status] ?? privacyTexts.PENDING!;
            const waitUntil = item.purgeNotBefore ? Date.parse(item.purgeNotBefore) : 0;
            const ready = !waitUntil || waitUntil <= now;
            return (
              <article className="fr-proposal card" key={item.id}>
                <div className="card-header">
                  <h3>Yêu cầu xóa thông tin định danh</h3>
                  <Badge tone={status.tone}>{status.text}</Badge>
                </div>
                {item.status === 'COMPLETED' && (
                  <p>Đã hoàn tất {formatServerDateTime(item.completedAt, 'utc') ?? ''}.</p>
                )}
                {item.status === 'PROCESSING' && (
                  <p>
                    Tệp đính kèm đang được xóa khỏi kho lưu trữ.
                    {item.purgeNotBefore
                      ? ` Có thể hoàn tất từ ${formatServerDateTime(item.purgeNotBefore, 'utc')}.`
                      : ''}
                  </p>
                )}
                {item.status === 'REQUIRES_MANUAL_REVIEW' && (
                  <p>
                    Hồ sơ đã được ẩn nhưng chưa xóa hẳn vì còn bản sao bên ngoài hoặc dữ liệu liên
                    quan cần xem lại.
                  </p>
                )}
                {item.status === 'PENDING' && <p>Đang chờ quản trị viên dòng họ xem xét.</p>}
                {owner && item.status !== 'COMPLETED' && (
                  <div className="fr-proposal-footer">
                    <button
                      type="button"
                      className={`button ${item.status === 'PROCESSING' ? 'button-secondary' : 'button-danger'}`}
                      disabled={item.status === 'PROCESSING' && !ready}
                      onClick={() => setProcessing(item)}
                    >
                      {item.status === 'PROCESSING' ? 'Hoàn tất' : 'Xử lý yêu cầu'}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="muted api-records-quiet">Chưa có yêu cầu nào cho hồ sơ này.</p>
      )}
      {asking && (
        <PrivacyRequestDialog
          treeId={treeId}
          person={person}
          self={mine}
          onClose={() => setAsking(false)}
          onSaved={(text) => {
            setAsking(false);
            refresh(text);
          }}
        />
      )}
      {processing && (
        <PrivacyProcessDialog
          treeId={treeId}
          person={person}
          profile={profile}
          request={processing}
          onClose={() => setProcessing(null)}
          onSaved={(result) => {
            setProcessing(null);
            refresh(
              result.status === 'COMPLETED'
                ? 'Đã xóa thông tin định danh của hồ sơ.'
                : result.status === 'PROCESSING'
                  ? 'Đang xóa tệp đính kèm; hãy bấm “Hoàn tất” sau ít phút.'
                  : 'Hồ sơ đã được ẩn và chuyển sang cần xử lý thủ công.',
            );
          }}
        />
      )}
    </>
  );
}

function DuplicatesTab({
  treeId,
  person,
  facts,
  onPerson,
  refresh,
}: {
  treeId: number;
  person: BackendNode;
  facts: Facts;
  onPerson: (id: number) => void;
  refresh: (text?: string) => void;
}) {
  const candidates = useDuplicateCandidates(treeId, person.id, true);
  const reviews = useDuplicateReviews(treeId, true);
  const [other, setOther] = useState<BackendNode | null>(null);
  const reviewOf = (id: number) =>
    (reviews.data?.content ?? []).find(
      (review) =>
        (review.sourceMemberId === person.id && review.duplicateMemberId === id) ||
        (review.duplicateMemberId === person.id && review.sourceMemberId === id),
    );
  const list = candidates.data?.candidates ?? [];
  return (
    <>
      <Heading
        icon={<GitMerge size={22} aria-hidden="true" />}
        title="Rà soát hồ sơ trùng"
        text="Hệ thống gợi ý hồ sơ giống nhau theo họ tên, ngày sinh và người thân; mọi kết luận do bạn quyết định."
      />
      {candidates.isPending ? (
        <WorkspaceSkeleton rows={2} label="Đang tìm hồ sơ giống…" />
      ) : candidates.isError ? (
        <WorkspaceProblem
          error={candidates.error}
          scope="gợi ý trùng"
          retry={() => void candidates.refetch()}
        />
      ) : list.length ? (
        <div className="api-records-candidates">
          {list.map((candidate) => {
            const node =
              facts.byId.get(candidate.memberId) ??
              ({
                id: candidate.memberId,
                fullName: candidate.fullName,
                gender: 'UNKNOWN',
                lifeStatus: 'UNKNOWN',
                archived: false,
              } as BackendNode);
            const review = reviewOf(candidate.memberId);
            return (
              <article className="card api-candidate-card" key={candidate.memberId}>
                <div className="api-candidate-head">
                  <Avatar name={node.fullName} />
                  <div>
                    <h3>{node.fullName}</h3>
                    <p>{lifeYears(node) || 'Chưa rõ năm sinh'}</p>
                  </div>
                  {review && (
                    <Badge tone="neutral">{reviewTexts[review.status] ?? 'Đã xem xét'}</Badge>
                  )}
                </div>
                <div className="api-records-signals">
                  {candidate.signals.map((signal) => (
                    <span key={signal} className="is-match">
                      {signalTexts[signal] ?? 'Điểm giống khác'}
                    </span>
                  ))}
                  {candidate.warnings.map((warning) => (
                    <span key={warning} className="is-warning">
                      {warningTexts[warning] ?? 'Cần kiểm tra thêm'}
                    </span>
                  ))}
                </div>
                <div className="api-candidate-actions">
                  <button
                    type="button"
                    className="api-records-text-button"
                    onClick={() => onPerson(node.id)}
                  >
                    Xem hồ sơ này
                  </button>
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={() => setOther(node)}
                  >
                    Đối chiếu & kết luận
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="card">
          <EmptyState
            title={`Không thấy hồ sơ nào giống ${person.fullName}`}
            description="Các cặp bạn đã kết luận là hai người khác nhau sẽ không được gợi ý lại."
          />
        </div>
      )}
      <p className="api-records-quiet">
        <ShieldCheck size={15} aria-hidden="true" />
        Gộp hồ sơ không có nút hoàn tác; hồ sơ bị gộp được lưu trữ để khôi phục thủ công khi cần.
      </p>
      {other && (
        <DuplicateDialog
          treeId={treeId}
          person={person}
          other={other}
          onClose={() => setOther(null)}
          onDone={(text) => {
            setOther(null);
            refresh(text);
          }}
          onMerged={(targetId, text) => {
            setOther(null);
            // Move to the kept profile first; the notice set afterwards then stays visible.
            onPerson(targetId);
            refresh(text);
          }}
        />
      )}
    </>
  );
}
