import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  FileCheck2,
  GitFork,
  Heart,
  History,
  Info,
  LockKeyhole,
  MapPin,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useSession } from '@/features/auth/session';
import { Avatar, Badge, EmptyState, PageHeading, PageLoading } from '@/shared/ui';
import { cycleDialogFocus } from '@/shared/lib/dialog-focus';
import { useUnsavedChanges } from '@/shared/lib/use-unsaved-changes';
import { nextTabIndex } from '@/shared/lib/tab-navigation';
import { useGlide } from '@/shared/lib/glide';
import { unknownDate } from './data';
import { familyRecordsRepository } from './repository';
import {
  applyFamilyChange,
  canReviewFamilyChange,
  familyTreeContexts,
  formatRecordedDate,
  type FamilyChange,
  type FamilyProposal,
  type FamilySnapshot,
  type RecordedDate,
  type RecordedPerson,
} from './model';
import './family-records.css';

type FormKind = FamilyChange['kind'];
const tabs = [
  { id: 'family', label: 'Hôn phối & cha mẹ' },
  { id: 'timeline', label: 'Dòng thời gian' },
  { id: 'proposals', label: 'Đề xuất & lịch sử' },
] as const;
const changeNames: Record<FormKind, string> = {
  union: 'Bổ sung hôn phối',
  event: 'Thêm sự kiện cuộc đời',
  correction: 'Đề xuất hiệu chỉnh',
};
const proposalNames = {
  pending: 'Chờ kiểm tra',
  approved: 'Đã duyệt',
  rejected: 'Cần bổ sung / từ chối',
};
function errorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'issues' in error && Array.isArray(error.issues))
    return error.issues
      .map((issue: { message?: string }) => issue.message)
      .filter(Boolean)
      .join(' ');
  return error instanceof Error ? error.message : 'Chưa hoàn tất thao tác. Hãy thử lại.';
}
function formatTimestamp(date: string) {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(date));
}

export function FamilyRecordsPage() {
  const { session } = useSession();
  const [params, setParams] = useSearchParams();
  const contexts = familyTreeContexts(session?.user ?? null);
  const requestedTree = params.get('tree') ?? 'nguyen-main';
  const tree = contexts.find((item) => item.id === requestedTree);
  const treeId = tree?.id ?? requestedTree;
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['extended-family-records', treeId, session?.user.id],
    queryFn: () => familyRecordsRepository.read(treeId),
    retry: false,
  });
  const [form, setForm] = useState<FormKind | null>(null);
  const [feedback, setFeedback] = useState('');
  const [reviewing, setReviewing] = useState<FamilyProposal | null>(null);
  const tab = tabs.find((item) => item.id === params.get('tab'))?.id ?? 'family';
  const tabGlide = useGlide<HTMLDivElement>(tab);
  const record = query.data?.snapshot;
  const requestedPerson = params.get('person');
  const person = requestedPerson
    ? record?.people.find((item) => item.id === requestedPerson)
    : record?.people[0];
  const missingRequestedPerson = Boolean(record && requestedPerson && !person);
  const canReview = canReviewFamilyChange(session?.user ?? null, treeId);
  const proposals = query.data?.proposals ?? [];
  const personUnions =
    record?.unions.filter((union) => person && union.partners.includes(person.id)) ?? [];
  const children =
    record?.parentage.filter(
      (relation) => relation.fatherId === person?.id || relation.motherId === person?.id,
    ) ?? [];
  const events = record?.events.filter((event) => event.personId === person?.id) ?? [];
  function updateParams(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) =>
      value ? next.set(key, value) : next.delete(key),
    );
    setParams(next, { preventScrollReset: true });
    setFeedback('');
  }
  async function refresh(message?: string) {
    await queryClient.invalidateQueries({ queryKey: ['extended-family-records'] });
    if (message) setFeedback(message);
  }
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key?.endsWith('extended-family-records.v1'))
        void queryClient.invalidateQueries({ queryKey: ['extended-family-records'] });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [queryClient]);
  return (
    <div className="family-records-page">
      <PageHeading
        eyebrow="GIA PHẢ · HỒ SƠ MỞ RỘNG"
        title="Mỗi cuộc đời, một câu chuyện"
        description="Ghi nhận nhiều hôn phối, xác định đúng cha–mẹ và giữ nguyên độ chính xác của tư liệu."
        actions={
          <button
            className="button button-secondary"
            onClick={() => void refresh()}
            disabled={query.isFetching}
          >
            <RefreshCw size={16} className={query.isFetching ? 'spin' : ''} />
            Tải lại
          </button>
        }
      />
      <div className="fr-scope-notice">
        <Info size={19} />
        <p>
          <strong>Không gian dữ liệu minh họa trên trình duyệt.</strong> Hồ sơ mở rộng đang tách
          biệt cây hiện tại; bản ghi chỉ thay đổi sau duyệt. Các hôn phối bổ sung không tự sửa đường
          nối hoặc kết quả tra cứu của cây hiện tại.
        </p>
      </div>
      <section className="fr-contexts" aria-label="Các cây và quyền truy cập">
        {contexts.map((context) => (
          <button
            key={context.id}
            className={`fr-context ${treeId === context.id ? 'is-active' : ''}`}
            disabled={!context.access}
            onClick={() => updateParams({ tree: context.id, person: null, tab: null })}
          >
            <span className="fr-context-icon">
              {context.access ? <GitFork size={21} /> : <LockKeyhole size={21} />}
            </span>
            <span>
              <strong>{context.title}</strong>
              <small>{context.description}</small>
              <span className="fr-context-access">
                {context.access
                  ? context.canPropose
                    ? 'Được xem & gửi đề xuất'
                    : 'Chỉ được xem'
                  : 'Chưa có quyền truy cập'}
              </span>
            </span>
            {context.access && <ChevronRight size={17} />}
          </button>
        ))}
      </section>
      {feedback && (
        <p className="fr-success" role="status">
          <Check size={18} />
          {feedback}
        </p>
      )}
      {query.isPending ? (
        <PageLoading embedded />
      ) : query.isError || !record || !person ? (
        <EmptyState
          title={
            missingRequestedPerson
              ? 'Chưa có hồ sơ mở rộng cho thành viên này'
              : 'Chưa mở được hồ sơ'
          }
          description={
            query.isError
              ? errorMessage(query.error)
              : missingRequestedPerson
                ? 'Thành viên được chọn chưa có bản ghi mở rộng trong cây đang xem. Hồ sơ và cây hiện tại không bị thay đổi; hệ thống không tự mở hồ sơ của người khác thay thế.'
                : 'Cây này chưa có hồ sơ được cấp quyền.'
          }
          action={
            <button
              className="button button-secondary"
              onClick={() =>
                updateParams(
                  missingRequestedPerson ? { person: null } : { tree: 'nguyen-main', person: null },
                )
              }
            >
              {missingRequestedPerson ? 'Chọn hồ sơ có sẵn trong cây này' : 'Về cây chính'}
            </button>
          }
        />
      ) : (
        <>
          <section className="fr-person-hero card">
            <div className="fr-person-main">
              <Avatar name={person.name} size="lg" />
              <div>
                <div className="inline-actions">
                  <Badge tone="gold">
                    {person.supplemental ? 'Hồ sơ bổ sung minh họa' : 'Hồ sơ trong gia đình mẫu'}
                  </Badge>
                  <Badge tone="neutral">Phiên bản {record.version}</Badge>
                </div>
                <h2>{person.name}</h2>
                <p>
                  <CalendarDays size={16} />
                  {formatRecordedDate(person.birth)} <span>—</span>{' '}
                  {person.deceased ? formatRecordedDate(person.death) : 'Đang sống'}
                </p>
              </div>
            </div>
            <label className="fr-person-picker">
              Chọn hồ sơ trong cây này
              <select
                value={person.id}
                onChange={(event) => updateParams({ person: event.target.value })}
              >
                {record.people.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                    {item.supplemental ? ' · hồ sơ bổ sung' : ''}
                  </option>
                ))}
              </select>
            </label>
          </section>
          <div className="fr-metrics">
            <div>
              <Heart size={19} />
              <strong>{personUnions.length}</strong>
              <span>Quan hệ hôn phối được ghi</span>
            </div>
            <div>
              <Users size={19} />
              <strong>{children.length}</strong>
              <span>Hồ sơ con có cha–mẹ rõ</span>
            </div>
            <div>
              <BookOpen size={19} />
              <strong>{events.length}</strong>
              <span>Sự kiện cuộc đời bổ sung</span>
            </div>
            <div>
              <ShieldCheck size={19} />
              <strong>{tree?.canPropose ? 'Có thể đóng góp' : 'Chỉ xem'}</strong>
              <span>Quyền trong cây đang mở</span>
            </div>
          </div>
          <div
            ref={tabGlide.ref}
            className="fr-tabs"
            role="tablist"
            aria-label="Nội dung hồ sơ mở rộng"
          >
            {tabs.map((item, index) => (
              <button
                key={item.id}
                id={`fr-tab-${item.id}`}
                role="tab"
                aria-controls={`fr-panel-${item.id}`}
                aria-selected={tab === item.id}
                tabIndex={tab === item.id ? 0 : -1}
                onClick={() => updateParams({ tab: item.id })}
                onKeyDown={(event) => {
                  const next = nextTabIndex(event.key, index, tabs.length);
                  if (next !== null) {
                    event.preventDefault();
                    updateParams({ tab: tabs[next].id });
                    const controls =
                      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
                        '[role="tab"]',
                      );
                    controls?.item(next)?.focus();
                  }
                }}
              >
                {item.label}
                {item.id === 'proposals' &&
                  proposals.filter((proposal) => proposal.status === 'pending').length > 0 && (
                    <span>
                      {proposals.filter((proposal) => proposal.status === 'pending').length}
                    </span>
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
            >
              {tab === 'family' && (
                <>
                  <div className="fr-section-heading">
                    <div>
                      <h2>
                        <Heart size={22} />
                        Hôn phối & liên kết con
                      </h2>
                      <p>
                        Mỗi quan hệ có mã riêng. Không gộp các đời hôn phối vào một trường vợ/chồng.
                      </p>
                    </div>
                    {tree?.canPropose && (
                      <button className="button button-primary" onClick={() => setForm('union')}>
                        <Plus size={16} />
                        Bổ sung hôn phối
                      </button>
                    )}
                  </div>
                  {personUnions.length === 0 ? (
                    <EmptyState
                      title="Chưa có hôn phối được ghi nhận"
                      description="Không có bản ghi không đồng nghĩa chưa từng kết hôn. Cần đối chiếu tư liệu trước khi bổ sung."
                    />
                  ) : (
                    <div className="fr-unions">
                      {personUnions.map((union, index) => {
                        const partners = union.partners.map((id) =>
                          record.people.find((item) => item.id === id)!,
                        );
                        const unionChildren = record.parentage.filter(
                          (relation) => relation.unionId === union.id,
                        );
                        return (
                          <article key={union.id} className="fr-union card">
                            <div className="fr-union-heading">
                              <span className="fr-union-number">
                                {String(index + 1).padStart(2, '0')}
                              </span>
                              <div>
                                <h3>Quan hệ hôn phối {index + 1}</h3>
                                <p>
                                  {formatRecordedDate(union.start)} <span>→</span>{' '}
                                  {union.status === 'ongoing'
                                    ? 'Đang tiếp diễn'
                                    : formatRecordedDate(union.end)}
                                </p>
                              </div>
                              <Badge tone={union.status === 'ongoing' ? 'green' : 'neutral'}>
                                {union.status === 'ongoing'
                                  ? 'Đang tiếp diễn'
                                  : union.status === 'ended'
                                    ? 'Đã kết thúc'
                                    : 'Chưa rõ trạng thái'}
                              </Badge>
                            </div>
                            <div className="fr-union-people">
                              {partners.map((partner, partnerIndex) => (
                                <div className="fr-partner-wrap" key={partner.id}>
                                  {partnerIndex === 1 && (
                                    <span className="fr-union-link" aria-hidden="true">
                                      <Heart size={16} />
                                    </span>
                                  )}
                                  <div className="fr-partner">
                                    <Avatar name={partner.name} size="sm" />
                                    <div>
                                      <strong>{partner.name}</strong>
                                      <small>
                                        {formatRecordedDate(partner.birth)}
                                        {partner.supplemental ? ' · bổ sung' : ''}
                                      </small>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                            <div className="fr-union-children">
                              <p>
                                <GitFork size={15} />
                                Con được liên kết với quan hệ này
                              </p>
                              {unionChildren.length ? (
                                <div className="fr-child-list">
                                  {unionChildren.map((relation) => (
                                    <button
                                      className="fr-child"
                                      key={relation.childId}
                                      onClick={() => updateParams({ person: relation.childId })}
                                    >
                                      <Users size={16} />
                                      <span>
                                        {
                                          record.people.find((item) => item.id === relation.childId)
                                            ?.name
                                        }
                                      </span>
                                      <ArrowRight size={15} />
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <span className="muted">
                                  Chưa có hồ sơ con được đối chiếu cho quan hệ này.
                                </span>
                              )}
                            </div>
                            <p className="fr-record-note">{union.note}</p>
                            <footer>
                              <BookOpen size={14} />
                              <span>Nguồn minh họa: {union.source}</span>
                            </footer>
                          </article>
                        );
                      })}
                    </div>
                  )}
                  {children.length > 0 && (
                    <section className="fr-parentage card">
                      <h3>Đối chiếu cha–mẹ theo từng người con</h3>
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
                            {children.map((relation) => (
                              <tr key={relation.childId}>
                                <th scope="row">
                                  {record.people.find((item) => item.id === relation.childId)?.name}
                                </th>
                                <td>
                                  {
                                    record.people.find((item) => item.id === relation.fatherId)
                                      ?.name
                                  }
                                </td>
                                <td>
                                  {
                                    record.people.find((item) => item.id === relation.motherId)
                                      ?.name
                                  }
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <p className="muted small">
                        Nhãn cha/mẹ lấy từ ánh xạ của từng con, không suy ra từ hôn phối gần nhất.
                      </p>
                    </section>
                  )}
                </>
              )}
              {tab === 'timeline' && (
                <>
                  <div className="fr-section-heading">
                    <div>
                      <h2>
                        <Clock3 size={22} />
                        Dòng thời gian cuộc đời
                      </h2>
                      <p>
                        Tư liệu chỉ rõ năm được giữ ở độ chính xác năm; không tự thêm ngày/tháng.
                      </p>
                    </div>
                    {tree?.canPropose && (
                      <button className="button button-primary" onClick={() => setForm('event')}>
                        <Plus size={16} />
                        Thêm sự kiện
                      </button>
                    )}
                  </div>
                  <div className="fr-timeline card">
                    <TimelineItem date={person.birth} title="Sinh" description={person.note} />
                    {[...events]
                      .sort((first, second) =>
                        (first.date.precision === 'unknown'
                          ? '9999'
                          : first.date.value
                        ).localeCompare(
                          second.date.precision === 'unknown' ? '9999' : second.date.value,
                        ),
                      )
                      .map((event) => (
                        <TimelineItem
                          key={event.id}
                          date={event.date}
                          title={event.title}
                          description={event.description}
                          source={event.source}
                          place={event.place}
                        />
                      ))}
                    {person.deceased && (
                      <TimelineItem
                        date={person.death}
                        title="Qua đời"
                        description="Thời điểm mất được ghi theo độ chính xác của hồ sơ đã duyệt."
                      />
                    )}
                  </div>
                </>
              )}
              {tab === 'proposals' && (
                <>
                  <div className="fr-section-heading">
                    <div>
                      <h2>
                        <History size={22} />
                        Đề xuất & dấu vết thay đổi
                      </h2>
                      <p>
                        {canReview
                          ? 'Hàng đợi trong cây đang quản trị. Người gửi không thể tự duyệt.'
                          : 'Các đề xuất do tài khoản của bạn gửi trong cây này.'}
                      </p>
                    </div>
                  </div>
                  {proposals.length === 0 ? (
                    <EmptyState
                      title="Chưa có đề xuất trong phạm vi này"
                      description={
                        tree?.canPropose
                          ? 'Bạn có thể bổ sung hôn phối, sự kiện hoặc hiệu chỉnh. Hồ sơ đã công bố chỉ đổi sau khi người có quyền duyệt.'
                          : 'Cây chỉ cấp quyền xem; không có quyền gửi hoặc đọc hàng đợi nội bộ.'
                      }
                    />
                  ) : (
                    <div className="fr-proposal-list">
                      {proposals.map((proposal) => (
                        <article className="fr-proposal card" key={proposal.id}>
                          <div className="card-header">
                            <h3>{changeNames[proposal.change.kind]}</h3>
                            <Badge
                              tone={
                                proposal.status === 'pending'
                                  ? 'gold'
                                  : proposal.status === 'approved'
                                    ? 'green'
                                    : 'neutral'
                              }
                            >
                              {proposalNames[proposal.status]}
                            </Badge>
                          </div>
                          <p>{proposal.reason}</p>
                          <p className="muted small">
                            {proposal.actor.name} · {formatTimestamp(proposal.submittedAt)} · Bản
                            gốc v{proposal.baseVersion}
                          </p>
                          <ChangePreview change={proposal.change} snapshot={proposal.before} />
                          <div className="fr-proposal-footer">
                            {proposal.status === 'pending' ? (
                              <>
                                {record.version !== proposal.baseVersion && (
                                  <p className="fr-warning">
                                    Phiên bản hiện tại đã đổi. Không thể duyệt ghi đè; cần đối chiếu
                                    và gửi lại.
                                  </p>
                                )}
                                {canReview && proposal.actor.id !== session?.user.id ? (
                                  <button
                                    className="button button-secondary"
                                    onClick={() => setReviewing(proposal)}
                                  >
                                    <FileCheck2 size={16} />
                                    Kiểm tra đề xuất
                                  </button>
                                ) : (
                                  <p className="small muted">
                                    {proposal.actor.id === session?.user.id
                                      ? 'Đang chờ quản trị viên khác đối chiếu. Bạn không thể tự duyệt.'
                                      : 'Chỉ quản trị viên dòng họ được duyệt.'}
                                  </p>
                                )}
                              </>
                            ) : (
                              <>
                                <p>
                                  <strong>{proposal.reviewer?.name}</strong> ·{' '}
                                  {proposal.reviewedAt && formatTimestamp(proposal.reviewedAt)}
                                </p>
                                <p>{proposal.reviewNote}</p>
                                {proposal.after && (
                                  <details>
                                    <summary>Xem ảnh chụp dữ liệu trước / sau</summary>
                                    <dl className="fr-snapshot-diff">
                                      <div>
                                        <dt>Phiên bản</dt>
                                        <dd>
                                          {proposal.before.version} → {proposal.after.version}
                                        </dd>
                                      </div>
                                      <div>
                                        <dt>Hôn phối</dt>
                                        <dd>
                                          {proposal.before.unions.length} →{' '}
                                          {proposal.after.unions.length}
                                        </dd>
                                      </div>
                                      <div>
                                        <dt>Sự kiện</dt>
                                        <dd>
                                          {proposal.before.events.length} →{' '}
                                          {proposal.after.events.length}
                                        </dd>
                                      </div>
                                    </dl>
                                    <SnapshotContent
                                      label="Trước duyệt"
                                      change={proposal.change}
                                      snapshot={proposal.before}
                                    />
                                    <SnapshotContent
                                      label="Sau duyệt"
                                      change={proposal.change}
                                      snapshot={proposal.after}
                                    />
                                  </details>
                                )}
                              </>
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>
            <aside className="fr-sidebar">
              <section className="card fr-side-card">
                <span className="fr-side-icon">
                  <ShieldCheck size={23} />
                </span>
                <h3>Đóng góp có kiểm chứng</h3>
                <ol>
                  <li>Gửi đề xuất kèm lý do, nguồn tư liệu.</li>
                  <li>Quản trị viên khác kiểm tra.</li>
                  <li>Duyệt hoặc từ chối kèm kết quả.</li>
                  <li>Cập nhật bản ghi và giữ ảnh chụp trước/sau.</li>
                </ol>
                {tree?.canPropose && (
                  <button className="button button-secondary" onClick={() => setForm('correction')}>
                    Đề xuất hiệu chỉnh hồ sơ
                  </button>
                )}
              </section>
              <section className="card fr-side-card">
                <h3>
                  <CalendarDays size={19} />
                  Giữ nguyên điều chưa biết
                </h3>
                <p>
                  <strong>Ngày chính xác</strong> · Có đủ ngày/tháng/năm.
                </p>
                <p>
                  <strong>Chỉ biết năm</strong> · Không giả định 01/01.
                </p>
                <p>
                  <strong>Chưa rõ</strong> · Lưu riêng, chờ tư liệu bổ sung.
                </p>
              </section>
              <section className="fr-side-scope">
                <LockKeyhole size={19} />
                <h3>Quyền được xét theo từng cây</h3>
                <p>
                  Cùng một người có thể xuất hiện ở nhiều cây. Quyền quản trị cây chính không tự mở
                  tư liệu riêng của cây khác.
                </p>
                {!person.supplemental && treeId === 'nguyen-main' && (
                  <Link to={`/members/${person.id}`}>
                    Mở hồ sơ trên cây hiện tại <ArrowRight size={15} />
                  </Link>
                )}
              </section>
            </aside>
          </div>
          {form && (
            <ProposalDialog
              key={`${form}-${person.id}`}
              kind={form}
              record={record}
              person={person}
              onClose={() => setForm(null)}
              onSaved={() => {
                setForm(null);
                updateParams({ tab: 'proposals' });
                void refresh(
                  'Đã gửi đề xuất. Hồ sơ đã công bố chưa thay đổi và đang chờ người có quyền đối chiếu.',
                );
              }}
            />
          )}
          {reviewing && (
            <ReviewDialog
              proposal={reviewing}
              currentVersion={record.version}
              onClose={() => setReviewing(null)}
              onSaved={() => {
                setReviewing(null);
                void refresh('Đã lưu kết quả đối chiếu và lịch sử trên trình duyệt này.');
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

function TimelineItem({
  date,
  title,
  description,
  source,
  place,
}: {
  date: RecordedDate;
  title: string;
  description: string;
  source?: string;
  place?: string;
}) {
  return (
    <article className="fr-timeline-item">
      <span className="fr-timeline-dot" aria-hidden="true" />
      <div className="fr-timeline-date">
        {formatRecordedDate(date)}
        <small>
          {date.precision === 'exact'
            ? 'Ngày chính xác'
            : date.precision === 'year'
              ? 'Chỉ biết năm'
              : 'Cần bổ sung tư liệu'}
        </small>
      </div>
      <div>
        <h3>{title}</h3>
        <p>{description}</p>
        {place && (
          <small>
            <MapPin size={13} />
            {place}
          </small>
        )}
        {source && (
          <small>
            <BookOpen size={13} />
            Nguồn minh họa: {source}
          </small>
        )}
      </div>
    </article>
  );
}
function ChangePreview({ change, snapshot }: { change: FamilyChange; snapshot: FamilySnapshot }) {
  const name = (id: string) =>
    snapshot.people.find((person) => person.id === id)?.name ?? 'Hồ sơ chưa xác định';
  if (change.kind === 'event')
    return (
      <div className="fr-change-preview">
        <strong>{change.event.title}</strong>
        <span>
          {name(change.event.personId)} · {formatRecordedDate(change.event.date)}
        </span>
        <p>{change.event.description}</p>
        <small>Nguồn: {change.event.source}</small>
      </div>
    );
  if (change.kind === 'union')
    return (
      <div className="fr-change-preview">
        <strong>{change.union.partners.map(name).join(' ↔ ')}</strong>
        <span>
          {formatRecordedDate(change.union.start)} →{' '}
          {change.union.status === 'ongoing'
            ? 'Đang tiếp diễn'
            : formatRecordedDate(change.union.end)}
        </span>
        <p>{change.union.note}</p>
        {change.parentage && (
          <p>
            Con: {name(change.parentage.childId)} · Cha: {name(change.parentage.fatherId)} · Mẹ:{' '}
            {name(change.parentage.motherId)}
          </p>
        )}
        <small>Nguồn: {change.union.source}</small>
      </div>
    );
  const previous = snapshot.people.find((person) => person.id === change.personId);
  return (
    <div className="fr-change-preview">
      <strong>{name(change.personId)}</strong>
      <span>
        Sinh: {previous && formatRecordedDate(previous.birth)} → {formatRecordedDate(change.birth)}
      </span>
      <span>
        Trạng thái: {change.deceased ? `Đã mất · ${formatRecordedDate(change.death)}` : 'Đang sống'}
      </span>
      <p>{change.note}</p>
    </div>
  );
}
function SnapshotContent({
  label,
  change,
  snapshot,
}: {
  label: string;
  change: FamilyChange;
  snapshot: FamilySnapshot;
}) {
  const person =
    change.kind === 'correction'
      ? snapshot.people.find((item) => item.id === change.personId)
      : undefined;
  const event =
    change.kind === 'event'
      ? snapshot.events.find((item) => item.id === change.event.id)
      : undefined;
  const union =
    change.kind === 'union'
      ? snapshot.unions.find((item) => item.id === change.union.id)
      : undefined;
  return (
    <section className="fr-snapshot-content">
      <h4>
        {label} · v{snapshot.version}
      </h4>
      {person ? (
        <dl>
          <div>
            <dt>Sinh</dt>
            <dd>{formatRecordedDate(person.birth)}</dd>
          </div>
          <div>
            <dt>Trạng thái</dt>
            <dd>
              {person.deceased ? `Đã mất · ${formatRecordedDate(person.death)}` : 'Đang sống'}
            </dd>
          </div>
          <div>
            <dt>Ghi chú</dt>
            <dd>{person.note}</dd>
          </div>
        </dl>
      ) : event ? (
        <ChangePreview change={{ kind: 'event', event }} snapshot={snapshot} />
      ) : union ? (
        <ChangePreview
          change={{
            kind: 'union',
            union,
            parentage: snapshot.parentage.find((item) => item.unionId === union.id),
          }}
          snapshot={snapshot}
        />
      ) : (
        <p className="muted">Chưa có bản ghi bổ sung này trong phiên bản đã chụp.</p>
      )}
    </section>
  );
}
function DateFields({
  label,
  value,
  onChange,
}: {
  label: string;
  value: RecordedDate;
  onChange: (value: RecordedDate) => void;
}) {
  const id = useId();
  return (
    <fieldset className="fr-date-fields">
      <legend>{label}</legend>
      <div>
        <label className="sr-only" htmlFor={`${id}-precision`}>
          Độ chính xác {label.toLowerCase()}
        </label>
        <select
          id={`${id}-precision`}
          value={value.precision}
          onChange={(event) => {
            const precision = event.target.value as RecordedDate['precision'];
            onChange(precision === 'unknown' ? unknownDate : { precision, value: '' });
          }}
        >
          <option value="unknown">Chưa rõ</option>
          <option value="year">Chỉ biết năm</option>
          <option value="exact">Ngày chính xác</option>
        </select>
        {value.precision !== 'unknown' && (
          <>
            <label className="sr-only" htmlFor={`${id}-value`}>
              {label}
            </label>
            <input
              id={`${id}-value`}
              type={value.precision === 'exact' ? 'date' : 'text'}
              inputMode={value.precision === 'year' ? 'numeric' : undefined}
              placeholder={value.precision === 'year' ? 'Ví dụ: 1960' : undefined}
              maxLength={value.precision === 'year' ? 4 : undefined}
              required
              value={value.value}
              onChange={(event) =>
                onChange({ precision: value.precision, value: event.target.value })
              }
            />
          </>
        )}
      </div>
    </fieldset>
  );
}

function ProposalDialog({
  kind,
  record,
  person,
  onClose,
  onSaved,
}: {
  kind: FormKind;
  record: FamilySnapshot;
  person: RecordedPerson;
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [partnerId, setPartnerId] = useState('');
  const [childId, setChildId] = useState('');
  const [fatherId, setFatherId] = useState(person.id);
  const [start, setStart] = useState<RecordedDate>(unknownDate);
  const [end, setEnd] = useState<RecordedDate>(unknownDate);
  const [status, setStatus] = useState<'ongoing' | 'ended' | 'unknown'>('unknown');
  const [date, setDate] = useState<RecordedDate>(unknownDate);
  const [birth, setBirth] = useState(person.birth);
  const [death, setDeath] = useState(person.death);
  const [deceased, setDeceased] = useState(person.deceased);
  const [title, setTitle] = useState('');
  const [place, setPlace] = useState('');
  const [eventKind, setEventKind] = useState<
    'education' | 'career' | 'relocation' | 'memory' | 'other'
  >('memory');
  const [description, setDescription] = useState('');
  const [source, setSource] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [initial] = useState(() =>
    JSON.stringify({
      partnerId: '',
      childId: '',
      fatherId: person.id,
      start: unknownDate,
      end: unknownDate,
      status: 'unknown',
      date: unknownDate,
      birth: person.birth,
      death: person.death,
      deceased: person.deceased,
      title: '',
      place: '',
      eventKind: 'memory',
      description: '',
      source: '',
      reason: '',
    }),
  );
  const dirty =
    initial !==
    JSON.stringify({
      partnerId,
      childId,
      fatherId,
      start,
      end,
      status,
      date,
      birth,
      death,
      deceased,
      title,
      place,
      eventKind,
      description,
      source,
      reason,
    });
  const guard = useUnsavedChanges({
    dirty,
    pending,
    description: 'Đề xuất hồ sơ mở rộng chưa được gửi. Đóng bây giờ sẽ bỏ nội dung đang nhập.',
  });
  const close = () => guard.confirmDiscard(onClose);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    return () => {
      previous?.focus();
    };
  }, []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setPending(true);
    try {
      let change: FamilyChange;
      if (kind === 'union') {
        const id = crypto.randomUUID();
        change = {
          kind,
          union: {
            id,
            partners: [person.id, partnerId],
            start,
            end: status === 'ongoing' ? unknownDate : end,
            status,
            note: description,
            source,
          },
          ...(childId
            ? {
                parentage: {
                  childId,
                  fatherId,
                  motherId: fatherId === person.id ? partnerId : person.id,
                  unionId: id,
                },
              }
            : {}),
        };
      } else if (kind === 'event')
        change = {
          kind,
          event: {
            id: crypto.randomUUID(),
            personId: person.id,
            kind: eventKind,
            title,
            date,
            place,
            description,
            source,
          },
        };
      else
        change = {
          kind,
          personId: person.id,
          birth,
          death: deceased ? death : unknownDate,
          deceased,
          note: description,
        };
      applyFamilyChange(record, change);
      familyRecordsRepository.submit({
        treeId: record.treeId,
        baseVersion: record.version,
        change,
        reason,
      });
      guard.markClean();
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }
  return (
    <dialog
      ref={ref}
      className="fr-dialog"
      aria-labelledby="fr-proposal-title"
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <form onSubmit={submit}>
        <header>
          <div>
            <p className="eyebrow">ĐÓNG GÓP · BẢN GỐC V{record.version}</p>
            <h2 id="fr-proposal-title">{changeNames[kind]}</h2>
            <p>{person.name} · Cây chính Nguyễn Đình</p>
          </div>
          <button
            type="button"
            className="fr-icon-button"
            aria-label="Đóng đề xuất"
            onClick={close}
          >
            <X size={21} />
          </button>
        </header>
        <div className="fr-dialog-body">
          <p className="fr-form-note">
            <ShieldCheck size={17} />
            Nội dung gửi vào hàng đợi, chưa thay đổi bản ghi được công bố.
          </p>
          {kind === 'union' && (
            <>
              <label>
                Người có quan hệ hôn phối *
                <select
                  required
                  value={partnerId}
                  onChange={(event) => {
                    setPartnerId(event.target.value);
                    setChildId('');
                    setFatherId(person.id);
                  }}
                >
                  <option value="">Chọn một hồ sơ trong cây</option>
                  {record.people
                    .filter((item) => item.id !== person.id)
                    .map((item) => (
                      <option value={item.id} key={item.id}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </label>
              <div className="fr-form-grid">
                <DateFields label="Thời điểm bắt đầu" value={start} onChange={setStart} />
                <label>
                  Trạng thái quan hệ
                  <select
                    value={status}
                    onChange={(event) => setStatus(event.target.value as typeof status)}
                  >
                    <option value="unknown">Chưa rõ</option>
                    <option value="ongoing">Đang tiếp diễn</option>
                    <option value="ended">Đã kết thúc</option>
                  </select>
                </label>
              </div>
              {status !== 'ongoing' && (
                <DateFields label="Thời điểm kết thúc" value={end} onChange={setEnd} />
              )}
              <label>
                Liên kết người con (tùy chọn)
                <select
                  value={childId}
                  onChange={(event) => setChildId(event.target.value)}
                  disabled={!partnerId}
                >
                  <option value="">Chưa bổ sung người con</option>
                  {record.people
                    .filter(
                      (item) =>
                        item.id !== person.id &&
                        item.id !== partnerId &&
                        !record.parentage.some((relation) => relation.childId === item.id),
                    )
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </label>
              {childId && (
                <>
                  <label>
                    Người được ghi là cha
                    <select value={fatherId} onChange={(event) => setFatherId(event.target.value)}>
                      {[person.id, partnerId].map((id) => (
                        <option key={id} value={id}>
                          {record.people.find((item) => item.id === id)?.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="small muted">
                    Người mẹ được ghi:{' '}
                    {
                      record.people.find(
                        (item) => item.id === (fatherId === person.id ? partnerId : person.id),
                      )?.name
                    }
                    . Không suy từ hôn phối gần nhất.
                  </p>
                </>
              )}
            </>
          )}
          {kind === 'event' && (
            <>
              <label>
                Tiêu đề sự kiện *
                <input
                  required
                  minLength={3}
                  maxLength={120}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Ví dụ: Ghi chép cuốn gia phả đầu tiên"
                />
              </label>
              <div className="fr-form-grid">
                <label>
                  Loại sự kiện
                  <select
                    value={eventKind}
                    onChange={(event) => setEventKind(event.target.value as typeof eventKind)}
                  >
                    <option value="memory">Ký ức gia đình</option>
                    <option value="education">Học tập</option>
                    <option value="career">Sự nghiệp</option>
                    <option value="relocation">Thay đổi nơi ở</option>
                    <option value="other">Khác</option>
                  </select>
                </label>
                <label>
                  Địa điểm
                  <input
                    maxLength={160}
                    value={place}
                    onChange={(event) => setPlace(event.target.value)}
                  />
                </label>
              </div>
              <DateFields label="Thời điểm sự kiện" value={date} onChange={setDate} />
            </>
          )}
          {kind === 'correction' && (
            <>
              <DateFields label="Thời điểm sinh" value={birth} onChange={setBirth} />
              <label className="fr-checkbox">
                <input
                  type="checkbox"
                  checked={deceased}
                  onChange={(event) => setDeceased(event.target.checked)}
                />
                Hồ sơ đã mất
              </label>
              {deceased && <DateFields label="Thời điểm mất" value={death} onChange={setDeath} />}
            </>
          )}
          <label>
            {kind === 'union'
              ? 'Ghi chú quan hệ'
              : kind === 'event'
                ? 'Nội dung sự kiện'
                : 'Nội dung hiệu chỉnh & nguồn đối chiếu'}{' '}
            *
            <textarea
              required
              minLength={10}
              maxLength={1200}
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Ghi rõ điều đã biết, điều chưa rõ và căn cứ ghi nhận."
            />
          </label>
          {kind !== 'correction' && (
            <label>
              Nguồn đối chiếu *
              <input
                required
                minLength={5}
                maxLength={500}
                value={source}
                onChange={(event) => setSource(event.target.value)}
                placeholder="Ví dụ: Sổ tay gia đình, trang 12 (dữ liệu minh họa)"
              />
            </label>
          )}
          <label>
            Lý do gửi đề xuất *
            <textarea
              required
              minLength={10}
              maxLength={1200}
              rows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Giải thích vì sao cần bổ sung hoặc hiệu chỉnh."
            />
          </label>
          {error && (
            <p className="fr-error" role="alert">
              {error}
            </p>
          )}
        </div>
        <footer>
          <button
            className="button button-secondary"
            type="button"
            onClick={close}
            disabled={pending}
          >
            Hủy
          </button>
          <button className="button button-primary" type="submit" disabled={pending}>
            <FileCheck2 size={17} />
            {pending ? 'Đang gửi…' : 'Gửi đề xuất để duyệt'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

function ReviewDialog({
  proposal,
  currentVersion,
  onClose,
  onSaved,
}: {
  proposal: FamilyProposal;
  currentVersion: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState('');
  const [decision, setDecision] = useState<'approved' | 'rejected'>('approved');
  const [error, setError] = useState('');
  const guard = useUnsavedChanges({
    dirty: Boolean(note.trim()),
    description: 'Kết quả đối chiếu chưa được lưu.',
  });
  const close = () => guard.confirmDiscard(onClose);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.showModal();
    return () => {
      previous?.focus();
    };
  }, []);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      familyRecordsRepository.review({ id: proposal.id, decision, note });
      guard.markClean();
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }
  return (
    <dialog
      ref={ref}
      className="fr-dialog"
      aria-labelledby="fr-review-title"
      onKeyDown={cycleDialogFocus}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <form onSubmit={submit}>
        <header>
          <div>
            <p className="eyebrow">ĐỐI CHIẾU TRƯỚC KHI CẬP NHẬT</p>
            <h2 id="fr-review-title">Kiểm tra đề xuất</h2>
            <p>
              {proposal.actor.name} · Bản gốc v{proposal.baseVersion}
            </p>
          </div>
          <button
            type="button"
            className="fr-icon-button"
            aria-label="Đóng kiểm tra"
            onClick={close}
          >
            <X size={21} />
          </button>
        </header>
        <div className="fr-dialog-body">
          <p>
            <strong>Lý do gửi:</strong> {proposal.reason}
          </p>
          <ChangePreview change={proposal.change} snapshot={proposal.before} />
          {currentVersion !== proposal.baseVersion && (
            <p className="fr-warning" role="status">
              Bản hiện tại là v{currentVersion}. Không được duyệt ghi đè; hãy từ chối và yêu cầu đối
              chiếu lại.
            </p>
          )}
          <label>
            Kết quả kiểm tra
            <select
              value={decision}
              onChange={(event) => setDecision(event.target.value as typeof decision)}
            >
              <option value="approved" disabled={currentVersion !== proposal.baseVersion}>
                Duyệt và cập nhật bản ghi mở rộng
              </option>
              <option value="rejected">Từ chối / yêu cầu bổ sung</option>
            </select>
          </label>
          <label>
            Nhận xét & căn cứ quyết định *
            <textarea
              required
              minLength={5}
              maxLength={1200}
              rows={4}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Ghi rõ căn cứ đồng ý hoặc lý do cần bổ sung."
            />
          </label>
          {error && (
            <p className="fr-error" role="alert">
              {error}
            </p>
          )}
        </div>
        <footer>
          <button type="button" className="button button-secondary" onClick={close}>
            Hủy
          </button>
          <button
            type="submit"
            className="button button-primary"
            disabled={decision === 'approved' && currentVersion !== proposal.baseVersion}
          >
            <Check size={17} />
            Lưu kết quả kiểm tra
          </button>
        </footer>
      </form>
    </dialog>
  );
}
